import { NextRequest, NextResponse } from 'next/server'
import { canAccessMasterContract } from '@/lib/cbaAccess'
import { resolveServerCbaAccess } from '@/lib/cbaAccessServer'
import {
  buildLocalCitedFallbackAnswer,
  formatClauseCitation,
  normalizeClauses,
  searchRawContractText,
  selectRelevantClauses,
  type ContractCitation,
  type ContractClause,
} from '@/lib/masterContracts'

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']
const FULL_RAW_TEXT_INLINE_LIMIT = 180000

interface AskContractHistoryItem {
  role?: string
  text?: unknown
}

interface AskContractRequestBody {
  question?: unknown
  masterContractId?: unknown
  clauses?: unknown
  rawText?: unknown
  rateSheetName?: unknown
  rateSheetNotes?: unknown
  rateSheetRules?: Record<string, unknown> | null
  masterContractTitle?: unknown
  masterContractDates?: { start?: string; end?: string } | null
  history?: AskContractHistoryItem[]
}

interface RawGeminiCitation {
  article?: unknown
  section?: unknown
  heading?: unknown
  page?: unknown
  excerpt?: unknown
}

interface RawAskContractResponse {
  answer?: unknown
  citations?: RawGeminiCitation[]
  manual_override_note?: unknown
}

async function loadMasterContractFromDb(masterContractId: string): Promise<{
  title?: string
  contract_start_date?: string | null
  contract_end_date?: string | null
  clauses_json?: unknown
  default_rules_json?: Record<string, unknown> | null
  raw_text?: string | null
  notes?: string | null
} | null> {
  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!sbUrl || !sbKey || !masterContractId.trim()) return null

  try {
    const res = await fetch(
      `${sbUrl}/rest/v1/master_contracts?id=eq.${encodeURIComponent(masterContractId.trim())}&select=title,contract_start_date,contract_end_date,clauses_json,default_rules_json,raw_text,notes&limit=1`,
      {
        headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
      }
    )
    if (!res.ok) return null
    const rows = await res.json().catch(() => [])
    return Array.isArray(rows) && rows[0] ? rows[0] : null
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  const access = await resolveServerCbaAccess(req)
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error || 'Authentication required to use Ask Your CBA.' },
      { status: access.status }
    )
  }
  if (!access.decision.canViewAnyCba) {
    return NextResponse.json(
      {
        error:
          access.decision.reason ||
          'You do not have permission to use Ask Your CBA.',
      },
      { status: 403 }
    )
  }

  let body: AskContractRequestBody = {}
  try {
    body = (await req.json()) as AskContractRequestBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 })
  }

  const question = String(body?.question || '').trim()
  if (!question) {
    return NextResponse.json({ error: 'Please enter or speak a contract question.' }, { status: 400 })
  }

  const masterContractId = String(body?.masterContractId || '').trim()

  if (access.decision.scope === 'STEWARD_ASSIGNED') {
    if (!masterContractId) {
      return NextResponse.json(
        { error: 'Steward contract queries must target an assigned show Master CBA.' },
        { status: 403 }
      )
    }
    if (!canAccessMasterContract(access.decision, masterContractId)) {
      return NextResponse.json(
        {
          error:
            access.decision.reason ||
            'You are only permitted to query Master CBAs attached to your assigned Steward shows.',
        },
        { status: 403 }
      )
    }
  } else if (masterContractId && !canAccessMasterContract(access.decision, masterContractId)) {
    return NextResponse.json(
      {
        error:
          access.decision.reason ||
          'You do not have permission to query this Master CBA.',
      },
      { status: 403 }
    )
  }

  const isScopedSteward = access.decision.scope === 'STEWARD_ASSIGNED'
  let allClauses: ContractClause[] = isScopedSteward ? [] : normalizeClauses(body?.clauses)
  let rawText = !isScopedSteward && typeof body?.rawText === 'string' ? body.rawText.trim() : ''
  let masterContractTitle = String(body?.masterContractTitle || '').trim()
  let masterDates = body?.masterContractDates || {}
  const rateSheetName = String(body?.rateSheetName || '').trim()
  const rateSheetNotes = String(body?.rateSheetNotes || '').trim()
  let rateSheetRules =
    body?.rateSheetRules && typeof body.rateSheetRules === 'object' ? body.rateSheetRules : {}
  const history = Array.isArray(body?.history) ? body.history.slice(-6) : []

  // Server-side hydrate full untruncated raw_text & clauses_json from master_contracts if not passed
  // (always hydrate authoritatively for Steward-scoped requests so untrusted client text cannot be injected)
  if (masterContractId && (isScopedSteward || !rawText || allClauses.length === 0)) {
    const dbRecord = await loadMasterContractFromDb(masterContractId)
    if (dbRecord) {
      if (!rawText && typeof dbRecord.raw_text === 'string') {
        rawText = dbRecord.raw_text.trim()
      }
      if (allClauses.length === 0 && dbRecord.clauses_json) {
        allClauses = normalizeClauses(dbRecord.clauses_json)
      }
      if (!masterContractTitle && dbRecord.title) {
        masterContractTitle = String(dbRecord.title).trim()
      }
      if (!masterDates?.start && !masterDates?.end) {
        masterDates = {
          start: dbRecord.contract_start_date || undefined,
          end: dbRecord.contract_end_date || undefined,
        }
      }
      if (dbRecord.default_rules_json && typeof dbRecord.default_rules_json === 'object') {
        rateSheetRules = { ...dbRecord.default_rules_json, ...rateSheetRules }
      }
    }
  }

  // Pull both synonym-matched structured clauses AND synonym-matched raw_text pages/sections
  const relevantClauses =
    allClauses.length <= 40 ? allClauses : selectRelevantClauses(allClauses, question, 24)
  const rawTextMatches = searchRawContractText(rawText, question, 16)

  const key = process.env.GEMINI_API_KEY
  if (!key) {
    const fb = buildLocalCitedFallbackAnswer({
      question,
      clauses: allClauses,
      rawText,
      rulesJson: rateSheetRules,
      contractTitle: masterContractTitle || rateSheetName,
    })
    return NextResponse.json({
      ok: true,
      model: 'local-citation-fallback',
      answer: fb.answer,
      citations: fb.citations,
    })
  }

  const clauseBlock = relevantClauses.length
    ? relevantClauses
        .map((c, i) => `[Clause ${i + 1}] ${formatClauseCitation(c)}\n${c.text}`)
        .join('\n\n')
    : '(No structured Parent CBA clauses parsed yet.)'

  const rawMatchBlock = rawTextMatches.length
    ? rawTextMatches
        .map(
          (m, i) =>
            `[Match ${i + 1}${m.page ? ` | Page ${m.page}` : ''} | ${m.headingHint} | Terms: ${m.matchedTerms.join(', ')}]\n${m.text}`
        )
        .join('\n\n')
    : ''

  // Pass the complete untruncated raw_text whenever it fits comfortably within context,
  // guaranteeing zero false negatives even if a clause uses unexpected wording.
  const includeFullRawText = rawText.length > 0 && rawText.length <= FULL_RAW_TEXT_INLINE_LIMIT
  const fullTextBlock = includeFullRawText
    ? `\nCOMPLETE FULL CBA TEXT (${rawText.length.toLocaleString()} chars across all pages — check ALL of this before concluding anything is absent):\n${rawText}\n`
    : rawText.length > FULL_RAW_TEXT_INLINE_LIMIT
      ? `\nNOTE: Full CBA text is ${rawText.length.toLocaleString()} chars; all ${rawTextMatches.length} highest-scoring synonym-matched pages/sections from across the entire document are provided above.\n`
      : ''

  const historyBlock = history.length
    ? '\nRecent Q&A History:\n' +
      history
        .map(
          (h: AskContractHistoryItem) =>
            `${h.role === 'user' ? 'Steward' : 'Assistant'}: ${String(h.text || '').slice(0, 400)}`
        )
        .join('\n')
    : ''

  const prompt = `You are NPware Pro's Union Steward Contract Copilot ("Ask Your CBA").
Answer the steward's question thoroughly and accurately using the Active Rate Sheet rules_json, Rate Sheet notes, Parent Master CBA clauses, synonym-matched raw CBA pages, and complete full CBA text below.

Return STRICT JSON with this shape:
{
  "answer": "Concise, actionable 2-6 sentence answer for a show-floor steward quoting exact rules, conditions, and pay multipliers (e.g. 1.5x, 2x, 2.5x).",
  "citations": [
    {
      "article": "Article X",
      "section": "Section X.Y",
      "heading": "Clause Heading",
      "page": 12,
      "excerpt": "Short verbatim quote from the CBA text showing the rule/multiplier (<= 240 chars)"
    }
  ],
  "manual_override_note": ""
}

Strict Grounding & Anti-False-Negative Rules (CRITICAL):
1. SEARCH EVERYTHING: Read ALL provided sections (SYNONYM-MATCHED RAW CBA PAGES, STRUCTURED CBA CLAUSES, COMPLETE FULL CBA TEXT, and ACTIVE RATE SHEET rules_json) before answering.
2. SYNONYMS & CONSECUTIVE DAYS: Always recognize equivalent terminology such as "6th day" / "sixth day" / "sixth consecutive day" / "6 consecutive workdays", "7th day" / "seventh day" / "seventh consecutive day", "meal penalty" / "missed meal" / "meal break", "turnaround" / "rest period between shifts", "time and one-half" / "1.5x", "double time" / "2x".
3. NO FALSE NEGATIVES: NEVER claim a rule, consecutive-day provision, multiplier, or clause is missing, silent, or not addressed in the CBA unless you have checked the ENTIRE provided CBA text and confirmed zero references exist anywhere in it.
4. VERBATIM CITATIONS & MULTIPLIERS: Quote exact Article/Section numbers, exact integer Page numbers (from [Page X] markers or clause page), and exact pay multipliers/thresholds verbatim from the CBA text in your answer and citations.
5. RATE SHEET OVERRIDES: If Active Rate Sheet rules_json specifies a threshold (e.g., overnight_dt_start/end, meal_penalty_after_hours, turnaround_hours, min_call_hours, daily_ot_after_hours, weekly_ot_after_hours), note it clearly alongside the CBA text.
6. NEVER INVENT: Never invent clauses, dollar amounts, or percentages not present in the provided context.
7. MANUAL STEWARD ENTRY: If the question involves Meal Penalties (MP) or Overnight Double-Time, add a brief manual_override_note reminding the steward that NPware Pro requires manual entry in the Steward Grid (never auto-populated).
8. Return valid JSON only.

ACTIVE RATE SHEET: ${rateSheetName || 'Unspecified'}
ACTIVE RATE SHEET rules_json: ${JSON.stringify(rateSheetRules)}
${rateSheetNotes ? `ACTIVE RATE SHEET NOTES: ${rateSheetNotes}\n` : ''}
PARENT MASTER CBA: ${masterContractTitle || 'None / One-Off'}${masterDates?.start || masterDates?.end ? ` (${masterDates.start || '?'} to ${masterDates.end || '?'})` : ''}

${rawMatchBlock ? `SYNONYM-MATCHED RAW CBA PAGES/SECTIONS (${rawTextMatches.length} hits):\n${rawMatchBlock}\n\n` : ''}STRUCTURED CBA CLAUSES (${relevantClauses.length} of ${allClauses.length} total):
${clauseBlock}
${fullTextBlock}${historyBlock}

STEWARD QUESTION: ${question}`

  let lastErr = 'Gemini contract Q&A failed'
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 40000)
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        lastErr = `${model}: ${json?.error?.message || res.status}`
        continue
      }
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const parsed = JSON.parse(out.replace(/^```json\s*|\s*```$/g, '').trim()) as RawAskContractResponse
      const citations: ContractCitation[] = Array.isArray(parsed.citations)
        ? parsed.citations
            .filter((c: RawGeminiCitation) => Boolean(c && (c.article || c.heading || c.excerpt)))
            .map((c: RawGeminiCitation) => {
              const rawPage = Number(c.page)
              const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.round(rawPage) : undefined
              return {
                article: String(c.article || (page ? `Page ${page}` : 'CBA')).trim(),
                section: c.section ? String(c.section).trim() : undefined,
                heading: String(c.heading || c.article || '').trim(),
                ...(page ? { page } : {}),
                excerpt: String(c.excerpt || '').trim().slice(0, 280),
              }
            })
        : []

      return NextResponse.json({
        ok: true,
        model,
        answer: String(parsed.answer || '').trim() || 'No answer returned.',
        citations,
        manual_override_note: String(parsed.manual_override_note || '').trim() || undefined,
      })
    } catch (e: unknown) {
      const isAbort = e instanceof Error && e.name === 'AbortError'
      const msg = e instanceof Error ? e.message : String(e || 'Error')
      lastErr = `${model}: ${isAbort ? 'Timed out after 40s' : msg}`
    } finally {
      clearTimeout(timer)
    }
  }

  // Graceful cited fallback if cloud models fail
  const fb = buildLocalCitedFallbackAnswer({
    question,
    clauses: allClauses,
    rawText,
    rulesJson: rateSheetRules,
    contractTitle: masterContractTitle || rateSheetName,
  })
  return NextResponse.json({
    ok: true,
    model: 'local-citation-fallback',
    warning: lastErr,
    answer: fb.answer,
    citations: fb.citations,
  })
}
