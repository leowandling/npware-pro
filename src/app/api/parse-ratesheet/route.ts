import { NextRequest, NextResponse } from 'next/server'
import { matchEmployerByName } from '@/lib/employerMatch'
import { loadGlobalParserContext } from '@/lib/globalParserContext'
import {
  extractParentCbaDefaults,
  findScheduledColaForRateSheet,
  matchMasterContract,
  type BenefitRateFieldKey,
} from '@/lib/masterContracts'
import {
  parseDollarAmount,
  normalizeFringeRate,
} from '@/lib/parserCore'
import {
  synthesizeRateSheetLevelsAndOverrides,
  type GlobalPositionAnchor,
} from '@/lib/rateSheetParserNormalize'
import { normalizeExtractedRules } from '@/lib/rateSheetRules'
import { isConsolidateInShowOutCrew } from '@/lib/crewContinuity'
import { extractWorkbookBlocks } from '@/lib/excelSheetExtractor'

const EXCEL_EXT = /\.(xlsx|xls|xlsm|ods)$/i
const MAX_SHEET_TEXT_CHARS = 120000

function parseSelectedSheets(raw: unknown): string[] | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  try {
    const v = JSON.parse(s)
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  } catch {}
  const list = s.split(',').map((x) => x.trim()).filter(Boolean)
  return list.length ? list : null
}

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']

type GeminiContentPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }

function cleanIsoDate(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''
}

export async function POST(req: NextRequest) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return NextResponse.json({ error: 'Missing GEMINI_API_KEY in .env.local' }, { status: 500 })

  const fd = await req.formData()
  const text = String(fd.get('text') || '')
  const file = fd.get('file') as File | null
  const explicitParentContractId = String(fd.get('parent_contract_id') || '').trim() || null
  let clientPositions: Array<{ title: string; level: number }> = []
  try {
    clientPositions = JSON.parse(String(fd.get('positions') || '[]'))
  } catch {}

  const ctx = await loadGlobalParserContext()
  const mergedPosMap = new Map<string, GlobalPositionAnchor>()
  for (const s of ctx.skills) {
    if (s.skill_name) {
      const title = String(s.skill_name).trim()
      mergedPosMap.set(title.toLowerCase(), {
        id: null,
        title,
        level: Number(s.level_number || 1),
      })
    }
  }
  for (const p of ctx.positions) {
    if (p.position_title) {
      const title = String(p.position_title).trim()
      mergedPosMap.set(title.toLowerCase(), {
        id: Number(p.id),
        title,
        level: Number(p.level_number || 1),
      })
    }
  }
  for (const cp of clientPositions) {
    if (cp?.title) {
      const title = String(cp.title).trim()
      const existing = mergedPosMap.get(title.toLowerCase())
      mergedPosMap.set(title.toLowerCase(), {
        id: existing?.id ?? null,
        title,
        level: Number(cp.level || existing?.level || 1),
      })
    }
  }

  const globalPositionsList = Array.from(mergedPosMap.values())

  const globalAnchorText = globalPositionsList.length
    ? '\nGlobal Skills & Position Default Levels (ANCHOR THESE FIRST):\n' +
      globalPositionsList.map((p) => `- ${p.title}: Default Level ${p.level}`).join('\n')
    : ''

  const aliasPromptText = ctx.aliases.length
    ? '\nCanonical Skill Alias Dictionary (ALWAYS normalize to canonical name with ZERO venue/employer prefixes):\n' +
      ctx.aliases
        .slice(0, 60)
        .map((a) => `- "${a.alias_text}" -> "${a.canonical_skill_name}"`)
        .join('\n')
    : ''

  const todayIso = new Date().toISOString().slice(0, 10)

  const prompt = `Extract union / stagehand CBA wage schedule or rate sheet into strict JSON:
{"contract_name":"","detected_employer_name":"","employer_name":"","contract_start_date":null,"contract_end_date":null,"detected_years":[],"selected_year":"","min_call_hours":null,"default_billing_mode":"hourly","vac_plan_rate":null,"flex_plan_rate":null,"ret_plan_rate":null,"training_fund_rate":null,"dues_rate":null,"rules_json":{},"notes":"","levels":[{"level_number":1,"label":"","base_pay_rate":0,"show_call_rate":0}],"position_mappings":[{"title":"","level_number":1,"hourly_rate":null}],"unmatched_roles":[{"raw_title":"","suggested_level":1,"hourly_rate":0}]}
Rules:
- Today's date is ${todayIso}.
- For contract_name, NEVER use a generic union header (e.g. 'Local Agreement'). Instead, use the specific Employer, Venue, or Schedule title + effective year (e.g. 'Convention Center Class A 2026').
- EMPLOYER EXTRACTION: Extract the specific signatory Employer / Company / Venue Operator name from the document header or text into detected_employer_name (and mirror into employer_name). If the schedule is a multi-employer or area-wide agreement covering multiple employers, set detected_employer_name to "Multi-Employer / Area Agreement". Leave empty if no employer is stated.
- ANCHORING RULE (CRITICAL): Match standard roles on the sheet against the Global Skills & Position Default Levels and Canonical Skill Alias Dictionary below FIRST. If the sheet lists department or job titles (e.g., Stagehand, Dept Head, Steward, Rigger, Loader, Audio, Electrics) instead of "Level 1/2/3", map each title to its matching Global Default Level AND populate the corresponding row in levels (1-30) so levels is NEVER blank. Place any additional or specialized columns/tiers onto unused levels (Levels 1 through 30). Put straight-time hourly rate in base_pay_rate, overtime rate in ot_rate (if printed), double-time rate in dt_rate (if printed), and flat performance/show call rate (if any) in show_call_rate.
- CLEAN CANONICAL NAMES (CRITICAL): Strip ALL venue, building, show, or employer prefixes from role titles (e.g. use "Steward", NOT "SAP Steward"; use "Audio A1", NOT "Encore Audio A1").
- EXPLICIT VALUES ONLY (CRITICAL): Only populate vac_plan_rate, flex_plan_rate, ret_plan_rate, training_fund_rate, dues_rate, min_call_hours, contract_start_date, contract_end_date, and keys inside rules_json when EXPLICITLY stated in the uploaded rate sheet. Leave omitted/null for any field not explicitly printed on the document so linked Parent Master CBA defaults are preserved.
- Convert explicitly printed fringe/dues percentages into decimals (e.g. 10% = 0.10, 4% dues = 0.04).
- RULE EXTRACTION INTO rules_json: Extract ONLY structured contract rules explicitly mentioned in the document into rules_json: overnight_dt_start / overnight_dt_end (24h HH:MM), daily_ot_after_hours, daily_dt_after_hours, meal_penalty_after_hours, turnaround_hours, min_call_hours, hour_increment (0.5 or 1), alert_6th_day, alert_7th_day, consolidate_in_show_out_crew (true when the SAME crew works Load-In, Show and Load-Out/Strike as one daily call; false ONLY when the document says Load-Out/Strike is staffed by a separate or replacement crew).
- ONLY include a role in position_mappings when its contract level on this sheet DIFFERS from its Global Position Default Level or has a custom hourly_rate override.
- MULTI-YEAR CBA RULE (CRITICAL): If the document has multiple date/year columns side-by-side (e.g. 2025, 2026, 2027), list ALL detected year headers in detected_years, pick ONLY the single currently effective column for today (${todayIso}) (or latest effective column if all are past/future), set selected_year, contract_start_date, and contract_end_date to that exact column's effective period, and summarize upcoming/other year increases in notes. NEVER mix rates from two different years into the same level table.
- UNMATCHED ROLES RULE: If the rate sheet lists a job title that does NOT match any title in Global Skills or the Skill Alias Dictionary, include it in unmatched_roles with clean canonical raw_title (no venue/employer prefix), suggested_level (1-30), and hourly_rate.
- Return valid JSON only.${aliasPromptText}${globalAnchorText}`

  const parts: GeminiContentPart[] = [{ text: prompt }]
  let excelSheets: string[] = []
  let parsedSheets: string[] = []
  if (text.trim()) parts.push({ text })
  if (file && file.size > 0) {
    const buf = Buffer.from(await file.arrayBuffer())
    const name = file.name.toLowerCase()
    const mime =
      name.endsWith('.pdf') || buf.subarray(0, 5).toString('ascii') === '%PDF-'
        ? 'application/pdf'
        : /\.(jpe?g)$/i.test(name)
          ? 'image/jpeg'
          : name.endsWith('.webp')
            ? 'image/webp'
            : file.type && file.type !== 'application/octet-stream'
              ? file.type
              : 'image/png'
    if (EXCEL_EXT.test(name)) {
      const blocks = extractWorkbookBlocks(buf)
      excelSheets = blocks.map((b) => b.sheetName)
      const selected = parseSelectedSheets(fd.get('selected_sheets'))
      const chosen = selected ? blocks.filter((b) => selected.includes(b.sheetName)) : blocks
      if (chosen.length === 0) {
        return NextResponse.json(
          { error: 'None of the selected tabs have readable data.', excel_sheets: excelSheets },
          { status: 400 }
        )
      }
      parsedSheets = chosen.map((b) => b.sheetName)
      parts.push({ text: chosen.map((b) => b.text).join('\n\n').slice(0, MAX_SHEET_TEXT_CHARS) })
    } else if (/\.(csv|txt|tsv)$/i.test(name)) parts.push({ text: buf.toString('utf8') })
    else parts.push({ inline_data: { mime_type: mime, data: buf.toString('base64') } })
  }

  let lastErr = 'Gemini rate sheet parse failed'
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
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 8192,
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        lastErr = `${model}: ${json?.error?.message || res.status}`
        continue
      }
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const parsed = JSON.parse(out.replace(/^```json\s*|\s*```$/g, '').trim())

      // 1. Match Employer & Parent Master CBA (master_contracts) via explicit ID, employer, or title
      const rawDetectedEmployer = String(
        parsed.detected_employer_name || parsed.employer_name || ''
      ).trim()
      const employerMatch = matchEmployerByName(rawDetectedEmployer, ctx.employers)

      const parsedStartDate = cleanIsoDate(parsed.contract_start_date)
      const parsedEndDate = cleanIsoDate(parsed.contract_end_date)

      const cbaMatch = matchMasterContract({
        masterContracts: ctx.masterContracts,
        explicitParentContractId,
        matchedEmployerId: employerMatch.matched_employer_id,
        detectedEmployerName: rawDetectedEmployer,
        contractName: String(parsed.contract_name || ''),
        effectiveStartDate: parsedStartDate || null,
      })
      const matchedCba = cbaMatch.matched
      const parentDefaults = extractParentCbaDefaults(matchedCba)

      // 2. Merge baseline rules & benefits: Global Defaults < Parent CBA Defaults < Explicit PDF Parsed Values
      const extractedRules = normalizeExtractedRules(parsed.rules_json, parsed.notes)
      const rules_json = {
        ...ctx.globalSettings.default_rules_json,
        ...parentDefaults.rules,
        ...extractedRules,
      }
      rules_json.consolidate_in_show_out_crew = isConsolidateInShowOutCrew(
        extractedRules,
        parentDefaults.rules,
        ctx.globalSettings.default_rules_json
      )

      const explicitBenefitKeys: BenefitRateFieldKey[] = []
      const seededFields: string[] = []
      const resolveBenefitRate = (field: BenefitRateFieldKey): number => {
        const parsedRate = normalizeFringeRate(parsed[field])
        if (parsedRate > 0) {
          explicitBenefitKeys.push(field)
          return parsedRate
        }
        const parentRate = parentDefaults.benefits[field]
        if (parentRate != null && parentRate > 0) {
          seededFields.push(field)
          return parentRate
        }
        return 0
      }

      const vac_plan_rate = resolveBenefitRate('vac_plan_rate')
      const flex_plan_rate = resolveBenefitRate('flex_plan_rate')
      const ret_plan_rate = resolveBenefitRate('ret_plan_rate')
      const training_fund_rate = resolveBenefitRate('training_fund_rate')
      const dues_rate = resolveBenefitRate('dues_rate')

      const seededRuleKeys = Object.keys(parentDefaults.rules).filter(
        (k) => !Object.prototype.hasOwnProperty.call(extractedRules, k)
      )
      if (seededRuleKeys.length > 0) seededFields.push('rules_json')

      const resolvedEmployerId =
        employerMatch.matched_employer_id ||
        (!employerMatch.is_multi_employer ? parentDefaults.employer_id : null)
      if (!employerMatch.matched_employer_id && resolvedEmployerId) {
        seededFields.push('employer_id')
      }

      const resolvedStartDate = parsedStartDate || parentDefaults.contract_start_date || ''
      const resolvedEndDate = parsedEndDate || parentDefaults.contract_end_date || ''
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

      // 3. Synthesize full Levels 1-30 (base/OT/DT/show) + canonical position overrides (zero prefixes)
      const stripEnabled = ctx.globalSettings.strip_venue_prefixes !== false
      const extraPrefixes = [
        ...ctx.knownPrefixes,
        ...(rawDetectedEmployer && !employerMatch.is_multi_employer ? [rawDetectedEmployer] : []),
      ]

      const rawMappingsCombined = [
        ...(Array.isArray(parsed.position_mappings) ? parsed.position_mappings : []),
        ...(Array.isArray(parsed.department_rates) ? parsed.department_rates : []),
        ...(Array.isArray(parsed.roles) ? parsed.roles : []),
      ]

      const synthesized = synthesizeRateSheetLevelsAndOverrides({
        rawLevels: parsed.levels,
        rawPositionMappings: rawMappingsCombined,
        rawUnmatchedRoles: parsed.unmatched_roles,
        globalPositions: globalPositionsList,
        aliases: ctx.aliases,
        knownPrefixes: extraPrefixes,
        stripPrefixes: stripEnabled,
        otMultiplier: Number(rules_json.ot_multiplier || 1.5),
        dtMultiplier: Number(rules_json.dt_multiplier || 2),
      })

      const levels = synthesized.levels
      const sanitizedMappings = synthesized.position_mappings
      const sanitizedUnmatched = synthesized.unmatched_roles
      const parsedLevelNumbers = synthesized.parsed_level_numbers

      // 5. Multi-year detection & Parent CBA Scheduled COLA metadata
      const detectedYears = Array.isArray(parsed.detected_years)
        ? parsed.detected_years.map((y: unknown) => String(y).trim()).filter(Boolean)
        : []
      const selectedYear = String(
        parsed.selected_year ||
          (resolvedStartDate ? resolvedStartDate.slice(0, 4) : '')
      ).trim()

      const multiYearWarning =
        detectedYears.length > 1
          ? `Multi-year schedule detected (${detectedYears.join(', ')}). Extracted ${selectedYear || 'active'} column only — verify Effective Start/End dates before saving.`
          : null

      const scheduledCola = findScheduledColaForRateSheet(matchedCba, {
        contract_start_date: resolvedStartDate || null,
        contract_end_date: resolvedEndDate || null,
        contract_name: String(parsed.contract_name || ''),
      })

      return NextResponse.json({
        ok: true,
        model,
        excel_sheets: excelSheets,
        parsed_sheets: parsedSheets,
        data: {
          ...parsed,
          contract_start_date: resolvedStartDate,
          contract_end_date: resolvedEndDate,
          employer_name: employerMatch.detected_employer_name,
          detected_employer_name: employerMatch.detected_employer_name,
          matched_employer_id: resolvedEmployerId,
          matched_employer_name: employerMatch.matched_employer_name,
          employer_match_confidence: employerMatch.confidence,
          is_multi_employer: employerMatch.is_multi_employer,
          matched_parent_contract_id: matchedCba?.id ?? null,
          matched_parent_contract_title: matchedCba?.title ?? null,
          parent_contract_match_confidence: cbaMatch.confidence,
          parent_cba_seeded_fields: seededFields,
          explicit_rules_json: extractedRules,
          explicit_benefit_keys: explicitBenefitKeys,
          explicit_dates: {
            start: Boolean(parsedStartDate),
            end: Boolean(parsedEndDate),
          },
          scheduled_cola: scheduledCola,
          min_call_hours: resolvedMinCall,
          meal_penalty_trigger_hours: resolvedMealPenalty,
          turnaround_window_hours: resolvedTurnaround,
          vac_plan_rate,
          flex_plan_rate,
          ret_plan_rate,
          training_fund_rate,
          dues_rate,
          rules_json,
          levels,
          parsed_level_numbers: parsedLevelNumbers,
          backfilled_from_roles: synthesized.backfilled_from_roles,
          position_mappings: sanitizedMappings,
          unmatched_roles: sanitizedUnmatched,
          detected_years: detectedYears,
          selected_year: selectedYear,
          multi_year_warning: multiYearWarning,
        },
      })
    } catch (e: unknown) {
      const isAbort = e instanceof Error && e.name === 'AbortError'
      const msg = e instanceof Error ? e.message : String(e || 'Error')
      lastErr = `${model}: ${isAbort ? 'Timed out after 40s' : msg}`
    } finally {
      clearTimeout(timer)
    }
  }

  return NextResponse.json({ error: lastErr }, { status: 502 })
}
