import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { extractSupabaseAccessToken, resolveServerCbaAccess } from '@/lib/cbaAccessServer'
import {
  buildFringeBenefitFlags,
  buildSuggestedRateSheetTitle,
  type GeneratedRateSheetFromCbaData,
  type GeneratedRateSheetPositionMapping,
  type GeneratedRateSheetUnmatchedRole,
} from '@/lib/cbaRateSheetDraft'
import { CONTRACT_PDF_BUCKET } from '@/lib/contractPdfStorage'
import { matchEmployerByName } from '@/lib/employerMatch'
import { loadGlobalParserContext } from '@/lib/globalParserContext'
import {
  extractParentCbaDefaults,
  findScheduledColaForRateSheet,
  normalizeAnnualIncreases,
  normalizeClauses,
  type MasterContractSummaryRef,
} from '@/lib/masterContracts'
import {
  normalizeAliasKey,
  parseDollarAmount,
  resolveCanonicalSkillName,
  sanitizeRateSheetLevels,
} from '@/lib/parserCore'
import {
  extractBenefitsFromText,
  normalizeConsecutiveDayScope,
  normalizeExtractedRules,
  type ExtractedContractRules,
} from '@/lib/rateSheetRules'

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']
const MAX_PROMPT_TEXT_CHARS = 135000

type ContentPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }

interface MasterContractDbRow {
  id: string
  local_id: string | null
  employer_id: string | null
  title: string
  contract_start_date: string | null
  contract_end_date: string | null
  clauses_json: unknown
  default_rules_json: unknown
  annual_increases_json: unknown
  notes: string | null
  raw_text: string | null
  pdf_storage_path: string | null
  pdf_file_name: string | null
  is_test: boolean | null
}

function createServerSupabase(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = serviceKey || anonKey
  if (!url || !key) {
    throw new Error('Missing Supabase server configuration.')
  }
  const authHeader = !serviceKey ? req.headers.get('authorization') : null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(authHeader ? { global: { headers: { Authorization: authHeader } } } : {}),
  })
}

function cleanIsoDate(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''
}

function cleanTargetYear(raw: unknown): string | null {
  if (raw == null) return null
  const m = String(raw).trim().match(/^(20\d{2})$/)
  return m ? m[1] : null
}

async function extractPdfTextPages(buf: Buffer): Promise<{
  pages: string[]
  formattedText: string
  totalChars: number
}> {
  try {
    const { extractText } = await import('unpdf')
    const result = await extractText(new Uint8Array(buf), { mergePages: false })
    const rawPages = Array.isArray(result?.text)
      ? result.text.map((p) => String(p || '').trim())
      : [String(result?.text || '').trim()]
    const pages = rawPages.map((p) => p.replace(/\r\n/g, '\n').trim())
    const totalChars = pages.reduce((sum, p) => sum + p.length, 0)
    const formattedText = pages
      .map((pageText, idx) => `[Page ${idx + 1}]\n${pageText}`)
      .join('\n\n')
    return { pages, formattedText, totalChars }
  } catch {
    return { pages: [], formattedText: '', totalChars: 0 }
  }
}

const HIGH_SIGNAL_PAGE_RE =
  /\b(wage|wages|rate|rates|scale|schedule|appendix|exhibit|classification|hourly|performance|show\s*call|all[- ]hands|fringe|benefit|vacation|flex|health\s*(?:&|and)\s*welfare|401\s*\(?k\)?|annuity|pension|retirement|training\s*fund|working\s*dues|dues|overtime|double\s*time|overnight|midnight|meal|turnaround|minimum\s*call|min\.?\s*call|6th|sixth|7th|seventh|consecutive|holiday|cola|cpi|\$\s*\d{2,3}(?:\.\d{2})?)\b/i

function selectRelevantContractText(pages: string[], fullText: string): string {
  if (fullText.length <= MAX_PROMPT_TEXT_CHARS) return fullText
  if (pages.length === 0) return fullText.slice(0, MAX_PROMPT_TEXT_CHARS)

  const pickedIndices = new Set<number>()
  let budget = 0
  const addPage = (idx: number): boolean => {
    if (idx < 0 || idx >= pages.length || pickedIndices.has(idx)) return true
    const blockLen = pages[idx].length + 20
    if (budget + blockLen > MAX_PROMPT_TEXT_CHARS) return false
    pickedIndices.add(idx)
    budget += blockLen
    return true
  }

  // Always include first 4 pages (cover, parties, term, recognition)
  for (let i = 0; i < Math.min(4, pages.length); i++) addPage(i)

  // Prioritize pages containing wage scales, dollar figures, appendices, fringe rates, and work rules
  for (let i = 0; i < pages.length; i++) {
    if (pickedIndices.has(i)) continue
    if (/\$\s*\d{2,3}(?:\.\d{2})?/.test(pages[i]) || /appendix|exhibit|wage\s+(?:scale|schedule|rate)/i.test(pages[i])) {
      if (!addPage(i)) break
    }
  }
  for (let i = 0; i < pages.length; i++) {
    if (pickedIndices.has(i)) continue
    if (HIGH_SIGNAL_PAGE_RE.test(pages[i])) {
      if (!addPage(i)) break
    }
  }

  return Array.from(pickedIndices)
    .sort((a, b) => a - b)
    .map((idx) => `[Page ${idx + 1}]\n${pages[idx]}`)
    .join('\n\n')
}

async function resolveCallerLocalId(
  req: NextRequest,
  sb: ReturnType<typeof createServerSupabase>
): Promise<string | null> {
  const token = extractSupabaseAccessToken(req)
  if (token) {
    try {
      const { data } = await sb.auth.getUser(token)
      const user = data?.user
      const metaLocal =
        (typeof user?.app_metadata?.local_id === 'string' && user.app_metadata.local_id.trim()) ||
        (typeof user?.app_metadata?.org_id === 'string' && user.app_metadata.org_id.trim()) ||
        (typeof user?.user_metadata?.local_id === 'string' && user.user_metadata.local_id.trim()) ||
        null
      if (metaLocal) return metaLocal
    } catch {
      // Fall through to org_settings
    }
  }

  const { data: orgRow } = await sb
    .from('org_settings')
    .select('org_id')
    .limit(1)
    .maybeSingle()
  const orgId = typeof orgRow?.org_id === 'string' ? orgRow.org_id.trim() : ''
  return orgId || null
}

function buildFallbackTextFromMasterContract(contract: MasterContractDbRow): string {
  const parts: string[] = []
  if (contract.title) parts.push(`Title: ${contract.title}`)
  if (contract.notes) parts.push(`Notes:\n${contract.notes}`)
  if (contract.raw_text && contract.raw_text.trim()) {
    parts.push(contract.raw_text.trim())
  } else {
    const clauses = normalizeClauses(contract.clauses_json)
    if (clauses.length > 0) {
      parts.push(
        clauses
          .map(
            (c) =>
              `${c.article}${c.section ? ` ${c.section}` : ''}${c.page ? ` [Page ${c.page}]` : ''}: ${c.heading}\n${c.text}`
          )
          .join('\n\n')
      )
    }
  }
  return parts.join('\n\n').trim()
}

export async function POST(req: NextRequest) {
  try {
    // 1. Admin-only access guard
    const access = await resolveServerCbaAccess(req)
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error || 'Authentication required.' },
        { status: access.status }
      )
    }
    if (!access.decision.isAdmin) {
      return NextResponse.json(
        { error: 'Admin access is required to generate Rate Sheets from Master CBAs.' },
        { status: 403 }
      )
    }

    // 2. Parse & validate request body
    const body = (await req.json().catch(() => null)) as {
      contractId?: unknown
      targetYear?: unknown
    } | null
    const contractId = String(body?.contractId || '').trim()
    const targetYear = cleanTargetYear(body?.targetYear)
    if (!contractId) {
      return NextResponse.json({ error: 'Missing required contractId.' }, { status: 400 })
    }

    const sb = createServerSupabase(req)
    const callerLocalId = await resolveCallerLocalId(req, sb)

    // 3. Load Master CBA row scoped to user's local_id
    const { data: contractData, error: contractErr } = await sb
      .from('master_contracts')
      .select(
        'id, local_id, employer_id, title, contract_start_date, contract_end_date, clauses_json, default_rules_json, annual_increases_json, notes, raw_text, pdf_storage_path, pdf_file_name, is_test'
      )
      .eq('id', contractId)
      .maybeSingle()

    if (contractErr) {
      return NextResponse.json(
        { error: `Failed to load Master CBA: ${contractErr.message}` },
        { status: 500 }
      )
    }
    if (!contractData) {
      return NextResponse.json({ error: 'Master CBA not found.' }, { status: 404 })
    }

    const contract = contractData as unknown as MasterContractDbRow
    if (
      callerLocalId &&
      contract.local_id &&
      String(contract.local_id).trim() !== callerLocalId
    ) {
      return NextResponse.json(
        { error: 'You do not have permission to generate a Rate Sheet from this Master CBA.' },
        { status: 403 }
      )
    }

    // 4. Download Master CBA PDF from Supabase Storage (pdf_storage_path)
    const warnings: string[] = []
    let pdfBuffer: Buffer | null = null
    let extractedPages: string[] = []
    let extractedText = ''
    const storagePath = String(contract.pdf_storage_path || '').trim()

    if (storagePath) {
      const { data: pdfBlob, error: dlErr } = await sb.storage
        .from(CONTRACT_PDF_BUCKET)
        .download(storagePath)

      if (dlErr || !pdfBlob) {
        return NextResponse.json(
          {
            error: `Stored Master CBA PDF could not be loaded from storage: ${dlErr?.message || 'File not found'}`,
          },
          { status: 404 }
        )
      }

      pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer())
      if (pdfBuffer.length === 0) {
        return NextResponse.json(
          { error: 'The attached Master CBA PDF file is empty.' },
          { status: 400 }
        )
      }

      const paged = await extractPdfTextPages(pdfBuffer)
      extractedPages = paged.pages
      extractedText = paged.formattedText
    } else {
      const fallbackText = buildFallbackTextFromMasterContract(contract)
      if (!fallbackText) {
        return NextResponse.json(
          {
            error: `No PDF is attached to "${contract.title}". Attach the signed CBA PDF first, then generate a Rate Sheet.`,
          },
          { status: 400 }
        )
      }
      extractedText = fallbackText
      warnings.push(
        'No PDF file is attached to this Master CBA — drafted from saved contract text and clauses.'
      )
    }

    // 5. Load global parser context (positions, skills, aliases, employers, prefixes, default rules)
    const ctx = await loadGlobalParserContext()
    const mergedPosMap = new Map<string, number>()
    for (const s of ctx.skills) {
      if (s.skill_name) mergedPosMap.set(String(s.skill_name).trim(), Number(s.level_number || 1))
    }
    for (const p of ctx.positions) {
      if (p.position_title) {
        mergedPosMap.set(String(p.position_title).trim(), Number(p.level_number || 1))
      }
    }

    const globalPositionsList = Array.from(mergedPosMap.entries()).map(([title, level]) => ({
      title,
      level,
    }))
    const posByNorm = new Map<string, { title: string; level: number }>()
    for (const gp of globalPositionsList) {
      posByNorm.set(normalizeAliasKey(gp.title), gp)
    }

    const globalAnchorText = globalPositionsList.length
      ? '\nGlobal Skills & Position Default Levels (ANCHOR THESE FIRST — NEVER modify global defaults):\n' +
        globalPositionsList.map((p) => `- ${p.title}: Default Level ${p.level}`).join('\n')
      : ''

    const aliasPromptText = ctx.aliases.length
      ? '\nCanonical Skill Alias Dictionary (ALWAYS normalize to canonical name with ZERO venue/employer prefixes):\n' +
        ctx.aliases
          .slice(0, 80)
          .map((a) => `- "${a.alias_text}" -> "${a.canonical_skill_name}"`)
          .join('\n')
      : ''

    const todayIso = new Date().toISOString().slice(0, 10)
    const activeTargetYear = targetYear || todayIso.slice(0, 4)

    const linkedEmployer = contract.employer_id
      ? ctx.employers.find((e) => String(e.id) === String(contract.employer_id)) || null
      : null

    const prompt = `You are drafting a Union Rate Sheet directly from a saved Master Collective Bargaining Agreement (CBA).
Return strict JSON matching this exact schema:
{
  "contract_name": "",
  "detected_employer_name": "",
  "employer_name": "",
  "contract_start_date": null,
  "contract_end_date": null,
  "detected_years": [],
  "selected_year": "",
  "default_billing_mode": "hourly",
  "min_call_hours": null,
  "vac_plan_rate": null,
  "flex_plan_rate": null,
  "ret_plan_rate": null,
  "training_fund_rate": null,
  "dues_rate": null,
  "rules_json": {
    "min_call_hours": null,
    "show_call_hours": null,
    "daily_ot_after_hours": null,
    "weekly_ot_after_hours": null,
    "daily_dt_after_hours": null,
    "ot_multiplier": null,
    "dt_multiplier": null,
    "hdt_multiplier": null,
    "overnight_dt_start": null,
    "overnight_dt_end": null,
    "meal_penalty_after_hours": null,
    "turnaround_hours": null,
    "hour_increment": null,
    "alert_6th_day": null,
    "alert_7th_day": null,
    "consecutive_day_scope": null,
    "all_hands_default": null
  },
  "notes": "",
  "levels": [
    { "level_number": 1, "label": "", "base_pay_rate": 0, "show_call_rate": 0 }
  ],
  "position_mappings": [
    { "title": "", "level_number": 1, "hourly_rate": null }
  ],
  "unmatched_roles": [
    { "raw_title": "", "suggested_level": 1, "hourly_rate": 0 }
  ]
}

Master CBA Metadata:
- Master CBA Title: ${contract.title}
- Linked Employer: ${linkedEmployer?.legal_name || 'Not specified'}
- CBA Term: ${contract.contract_start_date || '?'} to ${contract.contract_end_date || '?'}
- Target Year for Rate Sheet: ${targetYear ? `${targetYear} (explicitly requested)` : `${activeTargetYear} (current active year; today is ${todayIso})`}

Rules:
1. SUGGESTED TITLE: Set contract_name to a clear Rate Sheet title combining the specific Employer / Venue / Schedule name and the selected effective year (e.g., "Convention Center Rate Sheet ${activeTargetYear}"). Never use a generic union header.
2. EMPLOYER: Extract the contracting Employer / Company / Venue Operator name into detected_employer_name (and employer_name). Use "Multi-Employer / Area Agreement" only if genuinely multi-employer.
3. MULTI-YEAR SCHEDULE SELECTION (CRITICAL): If the CBA contains multi-year wage schedules (e.g. 2025, 2026, 2027), list ALL years in detected_years, pick ONLY the column matching ${targetYear ? `target year ${targetYear}` : `today (${todayIso})`} (or the closest effective year if not listed), set selected_year, contract_start_date, and contract_end_date to that exact schedule period, and NEVER mix dollar rates from two different years.
4. CONTRACT RULES INTO rules_json: Extract ONLY rules explicitly stated in the CBA into rules_json:
   - min_call_hours, show_call_hours, daily_ot_after_hours, weekly_ot_after_hours, daily_dt_after_hours
   - ot_multiplier (e.g. 1.5), dt_multiplier (e.g. 2), hdt_multiplier (e.g. 2.5)
   - overnight_dt_start & overnight_dt_end in 24-hour HH:MM (e.g. "00:00", "07:00")
   - meal_penalty_after_hours, turnaround_hours, hour_increment (0.5 or 1)
   - alert_6th_day (boolean), alert_7th_day (boolean)
   - consecutive_day_scope: "OFF", "EMPLOYER" (employer-wide), "NAMED_EVENT" (same event/show/series only), or "BOTH" (when both apply). Leave null if unspecified.
   - all_hands_default: true ONLY if the CBA explicitly designates an All-Hands single-rate contract by default; otherwise null/false.
5. FRINGE & DUES PERCENTAGES (EXPLICIT OR NULL):
   - Convert explicitly stated percentages into decimals (e.g., 10% -> 0.10, 4.5% -> 0.045):
     * vac_plan_rate (Vacation / Holiday / PTO)
     * flex_plan_rate (Health & Welfare / Flex Plan)
     * ret_plan_rate (401k / Retirement / Annuity / Pension)
     * training_fund_rate (Training & Education Fund)
     * dues_rate (Working Dues / Check-off)
   - Leave strictly null for any fringe or dues percentage NOT stated in the CBA (do NOT guess or invent defaults).
6. WAGE SCHEDULES (LEVELS 1–30 & CANONICAL POSITION OVERRIDES):
   - Extract any hourly (base_pay_rate) and performance/show call (show_call_rate) wage schedules found anywhere in the CBA or its appendices/exhibits.
   - ANCHORING RULE: Match standard roles against the Global Skills & Position Default Levels and Canonical Skill Alias Dictionary FIRST. Place additional tiers/classifications onto unused Levels 1–30.
   - CLEAN CANONICAL NAMES (CRITICAL): Strip ALL venue, building, show, or employer prefixes from role titles (e.g. use "Steward", NOT "SAP Steward"; use "Audio A1", NOT "Encore Audio A1").
   - ONLY include a role in position_mappings when its contract level on this CBA DIFFERS from its Global Default Level or has a custom hourly_rate override.
   - If a role does not match any Global Skill or Alias, place it in unmatched_roles with clean canonical raw_title (no venue/employer prefix), suggested_level (1–30), and hourly_rate.
   - If the CBA contains no numeric dollar wage table, return levels: [] and explain briefly in notes.
   - Set default_billing_mode to "show_call" if performance/show call flat rates are the primary pay basis, "mixed" if both hourly and show call rates are used, or "hourly" otherwise.
7. Return valid JSON only.${aliasPromptText}${globalAnchorText}`

    const parts: ContentPart[] = [{ text: prompt }]
    const trimmedText = extractedText.trim()
    if (trimmedText.length >= 200) {
      const relevantText = selectRelevantContractText(extractedPages, trimmedText)
      parts.push({ text: relevantText })
    } else if (pdfBuffer && pdfBuffer.length > 0) {
      parts.push({
        inline_data: {
          mime_type: 'application/pdf',
          data: pdfBuffer.toString('base64'),
        },
      })
    } else if (trimmedText.length > 0) {
      parts.push({ text: trimmedText })
    }

    // 6. Run document extraction (with graceful deterministic fallback if API key unavailable)
    let parsed: Record<string, unknown> = {}
    const apiKey = process.env.GEMINI_API_KEY
    let extractionSucceeded = false
    let lastExtractErr = 'Document extraction service unavailable.'

    if (apiKey) {
      for (const model of MODELS) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 55000)
        try {
          const res = await fetch(url, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
                maxOutputTokens: 12288,
              },
            }),
          })
          const json = await res.json().catch(() => ({}))
          if (!res.ok) {
            lastExtractErr = `Extraction failed (${res.status}).`
            continue
          }
          const out = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
          const cleaned = out.replace(/^```json\s*|\s*```$/g, '').trim()
          const obj = JSON.parse(cleaned)
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            parsed = obj as Record<string, unknown>
            extractionSucceeded = true
            break
          }
        } catch (e: unknown) {
          const isAbort = e instanceof Error && e.name === 'AbortError'
          lastExtractErr = isAbort
            ? 'Document extraction timed out. Please try again.'
            : 'Unable to read structured data from the CBA document.'
        } finally {
          clearTimeout(timer)
        }
      }
    }

    if (!extractionSucceeded) {
      if (trimmedText.length > 0) {
        warnings.push(
          'Automated schedule reader was unavailable — drafted rules and benefits from contract text; please review and enter wage levels manually.'
        )
      } else {
        return NextResponse.json({ error: lastExtractErr }, { status: 502 })
      }
    }

    // 7. Sanitize levels (1-30) and detect wage schedule presence
    const levels = sanitizeRateSheetLevels(parsed.levels)
    const wageScheduleFound = levels.some(
      (l) => Number(l.base_pay_rate || 0) > 0 || Number(l.show_call_rate || 0) > 0
    )
    if (!wageScheduleFound) {
      warnings.push(
        'No numeric dollar wage table was found in this CBA PDF — rules, dates, and fringe rates were pre-filled so you can enter Level 1–30 wages below.'
      )
    }

    // 8. Parent CBA defaults & Employer match
    const parentSummaryRef: MasterContractSummaryRef = {
      id: contract.id,
      title: contract.title,
      employer_id: contract.employer_id,
      contract_start_date: contract.contract_start_date,
      contract_end_date: contract.contract_end_date,
      default_rules_json: contract.default_rules_json,
      annual_increases_json: normalizeAnnualIncreases(contract.annual_increases_json),
      pdf_storage_path: contract.pdf_storage_path,
      pdf_file_name: contract.pdf_file_name,
      is_test: contract.is_test,
    }
    const parentDefaults = extractParentCbaDefaults(parentSummaryRef)

    const rawDetectedEmployer = String(
      parsed.detected_employer_name || parsed.employer_name || linkedEmployer?.legal_name || ''
    ).trim()
    const employerMatch = matchEmployerByName(rawDetectedEmployer, ctx.employers)
    const resolvedEmployerId =
      contract.employer_id ||
      (!employerMatch.is_multi_employer ? employerMatch.matched_employer_id : null)
    const resolvedEmployerName =
      (resolvedEmployerId
        ? ctx.employers.find((e) => String(e.id) === String(resolvedEmployerId))?.legal_name
        : null) ||
      employerMatch.matched_employer_name ||
      null

    // 9. Effective dates & targetYear resolution
    const parsedStartDate = cleanIsoDate(parsed.contract_start_date)
    const parsedEndDate = cleanIsoDate(parsed.contract_end_date)
    const resolvedStartDate =
      parsedStartDate ||
      (targetYear ? `${targetYear}-01-01` : '') ||
      parentDefaults.contract_start_date ||
      null
    const resolvedEndDate =
      parsedEndDate ||
      (targetYear ? `${targetYear}-12-31` : '') ||
      parentDefaults.contract_end_date ||
      null

    // 10. Contract rules mapped cleanly into rules_json
    const combinedFallbackText = [String(parsed.notes || ''), trimmedText.slice(0, 45000)]
      .filter(Boolean)
      .join('\n')
    const rawParsedRules =
      parsed.rules_json && typeof parsed.rules_json === 'object' && !Array.isArray(parsed.rules_json)
        ? (parsed.rules_json as Record<string, unknown>)
        : {}
    const extractedRules = normalizeExtractedRules(rawParsedRules, combinedFallbackText)

    // Normalize consecutive_day_scope if provided in rawParsedRules
    if (rawParsedRules.consecutive_day_scope != null && String(rawParsedRules.consecutive_day_scope).trim()) {
      extractedRules.consecutive_day_scope = normalizeConsecutiveDayScope(
        rawParsedRules.consecutive_day_scope,
        'BOTH'
      )
    }

    const rules_json: ExtractedContractRules = {
      ...ctx.globalSettings.default_rules_json,
      ...parentDefaults.rules,
      ...extractedRules,
    }
    if (rules_json.consecutive_day_scope != null) {
      rules_json.consecutive_day_scope = normalizeConsecutiveDayScope(
        rules_json.consecutive_day_scope,
        'BOTH'
      )
    }

    // 11. Fringe & dues percentages with explicit null / missing flags
    const textBenefits = extractBenefitsFromText(combinedFallbackText)
    const fringeResult = buildFringeBenefitFlags({
      extractedRates: {
        vac_plan_rate: parsed.vac_plan_rate ?? textBenefits.vacation_pct ?? null,
        flex_plan_rate: parsed.flex_plan_rate ?? textBenefits.flex_pct ?? null,
        ret_plan_rate: parsed.ret_plan_rate ?? textBenefits.ret_401k_pct ?? null,
        training_fund_rate: parsed.training_fund_rate ?? textBenefits.training_fund ?? null,
        dues_rate: parsed.dues_rate ?? textBenefits.dues_pct ?? null,
      },
      parentCbaBenefits: parentDefaults.benefits,
    })

    const seededFields: string[] = [...fringeResult.seededBenefitKeys]
    const seededRuleKeys = Object.keys(parentDefaults.rules).filter(
      (k) => !Object.prototype.hasOwnProperty.call(extractedRules, k)
    )
    if (seededRuleKeys.length > 0) seededFields.push('rules_json')
    if (contract.employer_id && !employerMatch.matched_employer_id) seededFields.push('employer_id')
    if (!parsedStartDate && parentDefaults.contract_start_date) {
      seededFields.push('contract_start_date')
    }
    if (!parsedEndDate && parentDefaults.contract_end_date) {
      seededFields.push('contract_end_date')
    }

    const parsedMinCall = parseDollarAmount(parsed.min_call_hours)
    const resolvedMinCall =
      parsedMinCall ||
      extractedRules.min_call_hours ||
      parentDefaults.min_call_hours ||
      Number(rules_json.min_call_hours || 4) ||
      4
    const resolvedMealPenalty =
      extractedRules.meal_penalty_after_hours ||
      parentDefaults.meal_penalty_trigger_hours ||
      Number(rules_json.meal_penalty_after_hours || 5) ||
      5
    const resolvedTurnaround =
      extractedRules.turnaround_hours ||
      parentDefaults.turnaround_window_hours ||
      Number(rules_json.turnaround_hours || 8) ||
      8

    // 12. Canonical position overrides & unmatched roles (ZERO venue/employer prefixes, NEVER mutates global positions/skills)
    const stripEnabled = ctx.globalSettings.strip_venue_prefixes !== false
    const extraPrefixes = [
      ...ctx.knownPrefixes,
      ...(rawDetectedEmployer && !employerMatch.is_multi_employer ? [rawDetectedEmployer] : []),
      ...(resolvedEmployerName ? [resolvedEmployerName] : []),
    ]

    const sanitizedMappings: GeneratedRateSheetPositionMapping[] = []
    const seenMapTitles = new Set<string>()
    for (const pm of Array.isArray(parsed.position_mappings) ? parsed.position_mappings : []) {
      const rawTitle = String(pm?.title || pm?.position_title || '').trim()
      if (!rawTitle) continue
      const resolved = resolveCanonicalSkillName({
        rawRole: rawTitle,
        aliases: ctx.aliases,
        knownPrefixes: extraPrefixes,
        stripPrefixes: stripEnabled,
      })
      const cleanTitle = resolved.canonical
      const normKey = normalizeAliasKey(cleanTitle)
      if (!normKey || seenMapTitles.has(normKey)) continue

      const lvl = Math.min(30, Math.max(1, Math.round(Number(pm?.level_number || 1))))
      const hr =
        pm?.hourly_rate != null && pm.hourly_rate !== ''
          ? parseDollarAmount(pm.hourly_rate)
          : null
      const existingGlobal = posByNorm.get(normKey)

      // Skip entries that match global default level with no hourly override
      if (existingGlobal && existingGlobal.level === lvl && !(hr && hr > 0)) continue

      seenMapTitles.add(normKey)
      sanitizedMappings.push({
        title: existingGlobal ? existingGlobal.title : cleanTitle,
        level_number: lvl,
        hourly_rate: hr && hr > 0 ? hr : null,
        position_id: resolved.matchedAlias?.position_id ?? null,
      })
    }

    const sanitizedUnmatched: GeneratedRateSheetUnmatchedRole[] = []
    const seenUnmatched = new Set<string>()
    for (const u of Array.isArray(parsed.unmatched_roles) ? parsed.unmatched_roles : []) {
      const raw = String(u?.raw_title || '').trim()
      if (!raw) continue
      const resolved = resolveCanonicalSkillName({
        rawRole: raw,
        aliases: ctx.aliases,
        knownPrefixes: extraPrefixes,
        stripPrefixes: stripEnabled,
      })
      const cleanTitle = resolved.canonical
      const normKey = normalizeAliasKey(cleanTitle)
      if (!normKey || seenUnmatched.has(normKey)) continue

      const existingGlobal = posByNorm.get(normKey)
      const sugLvl = Math.min(30, Math.max(1, Math.round(Number(u?.suggested_level || 1))))
      const hr = parseDollarAmount(u?.hourly_rate)
      if (existingGlobal) {
        if ((sugLvl !== existingGlobal.level || hr > 0) && !seenMapTitles.has(normKey)) {
          seenMapTitles.add(normKey)
          sanitizedMappings.push({
            title: existingGlobal.title,
            level_number: sugLvl,
            hourly_rate: hr > 0 ? hr : null,
            position_id: resolved.matchedAlias?.position_id ?? null,
          })
        }
        continue
      }

      seenUnmatched.add(normKey)
      sanitizedUnmatched.push({
        raw_title: cleanTitle,
        suggested_level: sugLvl,
        hourly_rate: hr,
      })
    }

    // 13. Suggested title, multi-year metadata, billing mode, scheduled COLA
    const detectedYears = Array.isArray(parsed.detected_years)
      ? parsed.detected_years.map((y: unknown) => String(y).trim()).filter(Boolean)
      : []
    const selectedYear = String(
      parsed.selected_year ||
        targetYear ||
        (resolvedStartDate ? resolvedStartDate.slice(0, 4) : '')
    ).trim()

    const contractName = buildSuggestedRateSheetTitle({
      extractedTitle: typeof parsed.contract_name === 'string' ? parsed.contract_name : '',
      cbaTitle: contract.title,
      employerName: resolvedEmployerName || rawDetectedEmployer,
      targetYear: selectedYear || targetYear,
      effectiveStartDate: resolvedStartDate,
    })

    const multiYearWarning =
      detectedYears.length > 1
        ? `Multi-year schedule detected (${detectedYears.join(', ')}). Drafted ${selectedYear || 'active'} period — verify Effective Start/End dates before saving.`
        : null

    const rawBillingMode = String(parsed.default_billing_mode || '').trim().toLowerCase()
    const hasShowRates = levels.some((l) => Number(l.show_call_rate || 0) > 0)
    const hasHourlyRates = levels.some((l) => Number(l.base_pay_rate || 0) > 0)
    const defaultBillingMode: 'hourly' | 'show_call' | 'mixed' =
      rawBillingMode === 'show_call' || rawBillingMode === 'mixed' || rawBillingMode === 'hourly'
        ? rawBillingMode
        : hasShowRates && hasHourlyRates
          ? 'mixed'
          : hasShowRates
            ? 'show_call'
            : 'hourly'

    const scheduledCola = findScheduledColaForRateSheet(parentSummaryRef, {
      contract_start_date: resolvedStartDate,
      contract_end_date: resolvedEndDate,
      contract_name: contractName,
    })

    const data: GeneratedRateSheetFromCbaData = {
      source_contract_id: contract.id,
      source_contract_title: contract.title,
      source_pdf_file_name: contract.pdf_file_name || null,
      contract_name: contractName,
      detected_employer_name: employerMatch.detected_employer_name || rawDetectedEmployer,
      employer_name: employerMatch.detected_employer_name || rawDetectedEmployer,
      matched_employer_id: resolvedEmployerId,
      matched_employer_name: resolvedEmployerName,
      employer_match_confidence: contract.employer_id
        ? 'exact'
        : employerMatch.confidence,
      is_multi_employer: !contract.employer_id && employerMatch.is_multi_employer,
      matched_parent_contract_id: contract.id,
      matched_parent_contract_title: contract.title,
      contract_start_date: resolvedStartDate,
      contract_end_date: resolvedEndDate,
      detected_years: detectedYears,
      selected_year: selectedYear,
      target_year: targetYear,
      min_call_hours: resolvedMinCall,
      meal_penalty_trigger_hours: resolvedMealPenalty,
      turnaround_window_hours: resolvedTurnaround,
      default_billing_mode: defaultBillingMode,
      vac_plan_rate: fringeResult.rates.vac_plan_rate,
      flex_plan_rate: fringeResult.rates.flex_plan_rate,
      ret_plan_rate: fringeResult.rates.ret_plan_rate,
      training_fund_rate: fringeResult.rates.training_fund_rate,
      dues_rate: fringeResult.rates.dues_rate,
      fringe_flags: fringeResult.fringeFlags,
      missing_fringe_fields: fringeResult.missingFringeFields,
      rules_json,
      explicit_rules_json: extractedRules,
      parent_cba_seeded_fields: seededFields,
      levels,
      position_mappings: sanitizedMappings,
      unmatched_roles: sanitizedUnmatched,
      scheduled_cola: scheduledCola,
      multi_year_warning: multiYearWarning,
      wage_schedule_found: wageScheduleFound,
      notes: String(parsed.notes || contract.notes || '').trim(),
      warnings,
    }

    // Strictly return draft JSON without inserting into contracts
    return NextResponse.json({ ok: true, data })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Unexpected error generating Rate Sheet draft.'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
