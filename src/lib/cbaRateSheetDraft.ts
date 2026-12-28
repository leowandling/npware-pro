import type { RateSheetDraft } from '@/components/RateSheetAiImportBar'
import type { AnnualWageIncrease, BenefitRateFieldKey } from '@/lib/masterContracts'
import { normalizeFringeRate, type SanitizedLevelRate } from '@/lib/parserCore'
import { normalizeRoleKey, type DraftOverrideItem } from '@/lib/rateSheetOverrides'
import { buildFull30NormalizedLevels } from '@/lib/rateSheetParserNormalize'
import type { ExtractedContractRules } from '@/lib/rateSheetRules'

export const PENDING_CBA_RATESHEET_STORAGE_KEY = 'npware_pending_cba_ratesheet_draft_v1'

export type FringeBenefitFieldKey = BenefitRateFieldKey

export type FringeBenefitStatus = 'extracted' | 'inherited_from_cba' | 'missing'

export interface FringeBenefitFlag {
  field: FringeBenefitFieldKey
  label: string
  /** Decimal rate (e.g. 0.10 for 10%) or null when missing from the CBA. */
  rate: number | null
  /** Whole percentage (e.g. 10 for 10%) or null when missing from the CBA. */
  percent: number | null
  status: FringeBenefitStatus
  missing: boolean
}

export interface GeneratedRateSheetUnmatchedRole {
  raw_title: string
  suggested_level: number
  hourly_rate: number
}

export interface GeneratedRateSheetPositionMapping {
  title: string
  level_number: number
  hourly_rate: number | null
  position_id?: number | null
}

export interface GeneratedRateSheetFromCbaData {
  source_contract_id: string
  source_contract_title: string
  source_pdf_file_name: string | null
  contract_name: string
  detected_employer_name: string
  employer_name: string
  matched_employer_id: string | null
  matched_employer_name: string | null
  employer_match_confidence: string
  is_multi_employer: boolean
  matched_parent_contract_id: string
  matched_parent_contract_title: string
  contract_start_date: string | null
  contract_end_date: string | null
  detected_years: string[]
  selected_year: string
  target_year: string | null
  min_call_hours: number
  meal_penalty_trigger_hours: number
  turnaround_window_hours: number
  default_billing_mode: 'hourly' | 'show_call' | 'mixed'
  vac_plan_rate: number | null
  flex_plan_rate: number | null
  ret_plan_rate: number | null
  training_fund_rate: number | null
  dues_rate: number | null
  fringe_flags: Record<FringeBenefitFieldKey, FringeBenefitFlag>
  missing_fringe_fields: string[]
  rules_json: ExtractedContractRules
  explicit_rules_json: ExtractedContractRules
  parent_cba_seeded_fields: string[]
  levels: SanitizedLevelRate[]
  position_mappings: GeneratedRateSheetPositionMapping[]
  unmatched_roles: GeneratedRateSheetUnmatchedRole[]
  scheduled_cola: AnnualWageIncrease | null
  multi_year_warning: string | null
  wage_schedule_found: boolean
  notes: string
  warnings: string[]
}

export interface GenerateRateSheetFromCbaResponse {
  ok?: boolean
  data?: GeneratedRateSheetFromCbaData
  error?: string
}

export const FRINGE_FIELD_META: ReadonlyArray<{
  key: FringeBenefitFieldKey
  label: string
}> = [
  { key: 'vac_plan_rate', label: 'Vacation %' },
  { key: 'flex_plan_rate', label: 'Flex / H&W %' },
  { key: 'ret_plan_rate', label: '401(k) / Retirement %' },
  { key: 'training_fund_rate', label: 'Training Fund %' },
  { key: 'dues_rate', label: 'Working Dues %' },
]

/**
 * Builds fringe decimal rates and explicit null/missing status flags for each benefit field.
 * Values absent from both the CBA PDF extraction and saved Master CBA defaults remain `null`
 * with `missing: true` so Admins can verify them before saving.
 */
export function buildFringeBenefitFlags(params: {
  extractedRates: Partial<Record<FringeBenefitFieldKey, unknown>>
  parentCbaBenefits?: Partial<Record<FringeBenefitFieldKey, number>> | null
}): {
  rates: Record<FringeBenefitFieldKey, number | null>
  fringeFlags: Record<FringeBenefitFieldKey, FringeBenefitFlag>
  missingFringeFields: string[]
  seededBenefitKeys: FringeBenefitFieldKey[]
} {
  const { extractedRates, parentCbaBenefits } = params
  const rates = {} as Record<FringeBenefitFieldKey, number | null>
  const fringeFlags = {} as Record<FringeBenefitFieldKey, FringeBenefitFlag>
  const missingFringeFields: string[] = []
  const seededBenefitKeys: FringeBenefitFieldKey[] = []

  for (const { key, label } of FRINGE_FIELD_META) {
    const parsedDec = normalizeFringeRate(extractedRates[key])
    const parentDec =
      parentCbaBenefits && parentCbaBenefits[key] != null
        ? normalizeFringeRate(parentCbaBenefits[key])
        : 0

    if (parsedDec > 0) {
      rates[key] = parsedDec
      fringeFlags[key] = {
        field: key,
        label,
        rate: parsedDec,
        percent: Number((parsedDec * 100).toFixed(3)),
        status: 'extracted',
        missing: false,
      }
    } else if (parentDec > 0) {
      rates[key] = parentDec
      seededBenefitKeys.push(key)
      fringeFlags[key] = {
        field: key,
        label,
        rate: parentDec,
        percent: Number((parentDec * 100).toFixed(3)),
        status: 'inherited_from_cba',
        missing: false,
      }
    } else {
      rates[key] = null
      missingFringeFields.push(label)
      fringeFlags[key] = {
        field: key,
        label,
        rate: null,
        percent: null,
        status: 'missing',
        missing: true,
      }
    }
  }

  return { rates, fringeFlags, missingFringeFields, seededBenefitKeys }
}

/**
 * Produces a clean, descriptive Rate Sheet title derived from extracted title / Master CBA title / year.
 */
export function buildSuggestedRateSheetTitle(params: {
  extractedTitle?: string | null
  cbaTitle?: string | null
  employerName?: string | null
  targetYear?: string | null
  effectiveStartDate?: string | null
}): string {
  const cleanExtracted = String(params.extractedTitle || '').trim()
  const yearToken =
    String(params.targetYear || '').trim().match(/^(20\d{2})$/)?.[1] ||
    String(params.effectiveStartDate || '').trim().match(/^(20\d{2})/)?.[1] ||
    ''

  const isGeneric = /^(local\s+agreement|collective\s+bargaining\s+agreement|master\s+cba|cba|rate\s+sheet|wage\s+schedule)$/i.test(
    cleanExtracted
  )

  if (cleanExtracted && !isGeneric) {
    if (yearToken && !cleanExtracted.includes(yearToken)) {
      return `${cleanExtracted} ${yearToken}`.trim()
    }
    return cleanExtracted
  }

  const baseName = String(params.cbaTitle || params.employerName || 'Rate Sheet')
    .replace(/\b(master\s+cba|collective\s+bargaining\s+agreement|master\s+contract|cba)\b/gi, '')
    .replace(/\b20\d{2}\s*[-–—/]\s*20\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:\s]+|[-–—:\s]+$/g, '')
    .trim()

  const prefix = baseName || String(params.employerName || params.cbaTitle || 'Draft').trim()
  return `${prefix} Rate Sheet${yearToken ? ` ${yearToken}` : ''}`.trim()
}

/**
 * Converts the API draft response into a `RateSheetDraft` ready for `RateSheetBuilderForm`
 * and `RateSheetLevelBoard` without writing anything to the database.
 */
export function buildDraftFromCbaGeneration(
  data: GeneratedRateSheetFromCbaData,
  baseDraft: RateSheetDraft
): RateSheetDraft & { id: null; contract_name: string } {
  const otMult = Number(data.rules_json?.ot_multiplier || 1.5)
  const dtMult = Number(data.rules_json?.dt_multiplier || 2)
  const draftLevels = buildFull30NormalizedLevels(data.levels, {
    otMultiplier: otMult,
    dtMultiplier: dtMult,
  })
  const parsedLevelNumbers = draftLevels
    .filter((l) => l.base_pay_rate > 0 || l.show_call_rate > 0)
    .map((l) => l.level_number)

  const draftMappings: DraftOverrideItem[] = Array.isArray(data.position_mappings)
    ? data.position_mappings.map((pm) => ({
        title: pm.title,
        position_title: pm.title,
        level_number: Number(pm.level_number || 1),
        hourly_rate: pm.hourly_rate != null ? Number(pm.hourly_rate) : null,
        position_id: pm.position_id ?? null,
      }))
    : []
  const parsedOverrideKeys = draftMappings
    .map((pm) => normalizeRoleKey(pm.title || pm.position_title || ''))
    .filter(Boolean)

  const explicitRuleKeys = Object.keys(data.explicit_rules_json || {})
  const allRuleKeys = Object.keys(data.rules_json || {})
  const seededRuleKeys = allRuleKeys.filter((k) => !explicitRuleKeys.includes(k))

  return {
    ...baseDraft,
    id: null,
    contract_name: String(data.contract_name || '').trim(),
    employer_id: data.matched_employer_id || null,
    parent_contract_id: data.matched_parent_contract_id || data.source_contract_id || null,
    is_active: true,
    contract_start_date: data.contract_start_date || baseDraft.contract_start_date || null,
    contract_end_date: data.contract_end_date || baseDraft.contract_end_date || null,
    min_call_hours: Number(data.min_call_hours ?? data.rules_json?.min_call_hours ?? 4),
    meal_penalty_trigger_hours: Number(
      data.meal_penalty_trigger_hours ?? data.rules_json?.meal_penalty_after_hours ?? 5
    ),
    turnaround_window_hours: Number(
      data.turnaround_window_hours ?? data.rules_json?.turnaround_hours ?? 8
    ),
    default_billing_mode: data.default_billing_mode || 'hourly',
    vac_plan_rate: data.vac_plan_rate,
    flex_plan_rate: data.flex_plan_rate,
    ret_plan_rate: data.ret_plan_rate,
    training_fund_rate: data.training_fund_rate,
    dues_rate: data.dues_rate,
    rules_json: data.rules_json || {},
    parsing_rules: data.rules_json || {},
    notes: data.notes || '',
    _draftLevels: draftLevels,
    _draftMappings: draftMappings,
    _parsedLevelNumbers: parsedLevelNumbers,
    _modifiedLevelNumbers: [],
    _parsedOverrideKeys: parsedOverrideKeys,
    _detectedEmployerName: data.detected_employer_name || '',
    _employerMatchConfidence: data.employer_match_confidence || 'none',
    _isMultiEmployer: Boolean(data.is_multi_employer),
    _autoMatchedEmployer: Boolean(data.matched_employer_id),
    _isDefaultDates: !data.contract_start_date && !data.contract_end_date,
    _seededFromParentCbaId: data.matched_parent_contract_id || data.source_contract_id || null,
    _seededFieldKeys: Array.isArray(data.parent_cba_seeded_fields)
      ? data.parent_cba_seeded_fields
      : [],
    _seededRuleKeys: seededRuleKeys,
    _explicitRuleKeys: explicitRuleKeys,
    _matchedParentCbaTitle:
      data.matched_parent_contract_title || data.source_contract_title || null,
    _autoMatchedParentCba: false,
    _preColaLevels: null,
    _appliedScheduledColaPct: null,
  }
}

export function savePendingCbaRateSheetDraft(data: GeneratedRateSheetFromCbaData): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(
      PENDING_CBA_RATESHEET_STORAGE_KEY,
      JSON.stringify({ savedAt: Date.now(), data })
    )
  } catch {
    // Ignore storage quota errors
  }
}

export function consumePendingCbaRateSheetDraft(): GeneratedRateSheetFromCbaData | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(PENDING_CBA_RATESHEET_STORAGE_KEY)
    if (!raw) return null
    window.sessionStorage.removeItem(PENDING_CBA_RATESHEET_STORAGE_KEY)
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: GeneratedRateSheetFromCbaData }
    if (!parsed?.data || typeof parsed.data !== 'object') return null
    // Discard stale drafts older than 30 minutes
    if (parsed.savedAt && Date.now() - parsed.savedAt > 30 * 60 * 1000) return null
    return parsed.data
  } catch {
    return null
  }
}
