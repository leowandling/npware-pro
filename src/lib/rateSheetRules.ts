import { detectConsolidateInShowOutFromText } from '@/lib/crewContinuity'

export type ConsecutiveDayScope = 'OFF' | 'EMPLOYER' | 'NAMED_EVENT' | 'BOTH'

export function normalizeConsecutiveDayScope(
  raw: unknown,
  fallback: ConsecutiveDayScope = 'BOTH'
): ConsecutiveDayScope {
  const norm = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
  if (norm === 'OFF' || norm === 'NONE' || norm === 'DISABLED') return 'OFF'
  if (norm === 'EMPLOYER' || norm === 'EMPLOYER_WIDE') return 'EMPLOYER'
  if (norm === 'NAMED_EVENT' || norm === 'EVENT' || norm === 'EVENT_SERIES') return 'NAMED_EVENT'
  if (norm === 'BOTH' || norm === 'ALL') return 'BOTH'
  return fallback
}

export function formatConsecutiveDayScopeLabel(
  raw: unknown,
  fallback: ConsecutiveDayScope = 'BOTH',
  alert6thDay?: boolean,
  alert7thDay?: boolean
): string {
  if (alert6thDay === false && alert7thDay === false) return 'Off'
  const scope = normalizeConsecutiveDayScope(raw, fallback)
  switch (scope) {
    case 'OFF':
      return 'Off'
    case 'EMPLOYER':
      return 'Employer-Wide'
    case 'NAMED_EVENT':
      return 'Matching / Similar Event Names'
    case 'BOTH':
      return 'Employer & Similar Event Names'
  }
}

export interface ExtractedContractRules {
  overnight_dt_start?: string
  overnight_dt_end?: string
  daily_ot_after_hours?: number
  weekly_ot_after_hours?: number
  daily_dt_after_hours?: number
  meal_penalty_after_hours?: number
  turnaround_hours?: number
  min_call_hours?: number
  show_call_hours?: number
  hour_increment?: number
  ot_multiplier?: number
  dt_multiplier?: number
  hdt_multiplier?: number
  alert_6th_day?: boolean
  alert_7th_day?: boolean
  consecutive_day_scope?: ConsecutiveDayScope
  all_hands_default?: boolean
  same_crew_in_out?: boolean
  consolidate_in_show_out_crew?: boolean
  expand_shorthand?: boolean
  vac_plan_rate?: number
  flex_plan_rate?: number
  ret_plan_rate?: number
  training_fund_rate?: number
  dues_rate?: number
  vacation_pct?: number
  flex_pct?: number
  ret_401k_pct?: number
  dues_pct?: number
  training_fund?: number
  [key: string]: unknown
}

export interface ExtractedContractBenefits {
  vacation_pct?: number | null
  flex_pct?: number | null
  ret_401k_pct?: number | null
  dues_pct?: number | null
  training_fund?: number | null
}

function toHHMM(hourStr: string, minStr?: string, meridiem?: string): string {
  let h = parseInt(hourStr, 10)
  const m = minStr ? minStr.padStart(2, '0') : '00'
  const ap = (meridiem || '').toLowerCase()
  if (ap.startsWith('p') && h < 12) h += 12
  if (ap.startsWith('a') && h === 12) h = 0
  if (h === 24) h = 0
  if (!Number.isFinite(h) || h < 0 || h > 23) return '00:00'
  return `${String(h).padStart(2, '0')}:${m}`
}

/**
 * Deterministic fallback extractor that reads rate-sheet / CBA notes or raw text
 * and populates structured rules_json fields (overtime windows, meal rules,
 * turnaround, minimums, hour increments, and 6th/7th day alerts).
 */
export function extractRulesFromText(rawText?: string | null): ExtractedContractRules {
  const txt = String(rawText || '')
  if (!txt.trim()) return {}

  const out: ExtractedContractRules = {}

  // Overnight / midnight double-time window (e.g. "12:00 AM - 7:00 AM", "midnight to 8am", "00:00-08:00")
  const overnightMatch =
    txt.match(
      /(?:midnight|12(?::00)?\s*a\.?m\.?|00:00)\s*(?:to|-|–|—|through|thru)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|am)?/i
    ) ||
    txt.match(
      /overnight[\s\S]{0,40}?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:to|-|–|—)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i
    )
  if (overnightMatch) {
    if (overnightMatch.length === 4) {
      out.overnight_dt_start = '00:00'
      out.overnight_dt_end = toHHMM(overnightMatch[1], overnightMatch[2], overnightMatch[3] || 'am')
    } else if (overnightMatch.length >= 7) {
      out.overnight_dt_start = toHHMM(overnightMatch[1], overnightMatch[2], overnightMatch[3])
      out.overnight_dt_end = toHHMM(overnightMatch[4], overnightMatch[5], overnightMatch[6] || 'am')
    }
  }

  // Meal penalty window (e.g. "meal penalty after 5 hours", "5-hour meal window")
  const mealMatch =
    txt.match(/meal(?:\s+penalty|\s+break|\s+window)?[\s\w]{0,20}?(?:after|every|>)\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/i) ||
    txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:hr|hour)\s+meal/i)
  if (mealMatch) {
    const val = Number(mealMatch[1])
    if (val >= 3 && val <= 8) out.meal_penalty_after_hours = val
  }

  // Turnaround window (e.g. "8-hour turnaround", "turnaround of 10 hours")
  const taMatch =
    txt.match(/turnaround[\s\w]{0,20}?(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/i) ||
    txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:hr|hour)\s+turnaround/i)
  if (taMatch) {
    const val = Number(taMatch[1])
    if (val >= 6 && val <= 14) out.turnaround_hours = val
  }

  // Minimum call hours (e.g. "4 hour minimum", "minimum call: 4 hrs")
  const minMatch =
    txt.match(/min(?:imum)?\s*(?:call)?[\s:a-z]{0,12}?(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/i) ||
    txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:hr|hour)\s+min(?:imum)?/i)
  if (minMatch) {
    const val = Number(minMatch[1])
    if (val >= 2 && val <= 10) out.min_call_hours = val
  }

  // Show call hours (e.g. "3-hour show call", "performance call of 3.5 hours")
  const showCallMatch =
    txt.match(/(?:show|performance)\s+call[\s\w]{0,20}?(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/i) ||
    txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:hr|hour)\s+(?:show|performance)\s+call/i)
  if (showCallMatch) {
    const val = Number(showCallMatch[1])
    if (val >= 1 && val <= 8) out.show_call_hours = val
  }

  // Daily OT threshold (e.g. "OT after 8 hours", "overtime at time and one-half (1.5x) after 8 hours per day")
  const otMatch = txt.match(/(?:\bot\b|overtime|1\.5x)[\s\w()\-.,/]{0,40}?after\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)(?!\s*(?:per\s*week|weekly|in\s*a\s*(?:work\s*)?week))/i)
  if (otMatch) {
    const val = Number(otMatch[1])
    if (val >= 6 && val <= 12) out.daily_ot_after_hours = val
  }

  // Weekly OT threshold (e.g. "overtime after 40 hours per week", "40-hour workweek")
  const weeklyOtMatch =
    txt.match(/(?:weekly\s+(?:ot|overtime)|overtime[\s\w()\-.,/]{0,60}?after|or\s+after)\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\s*(?:per\s*week|in\s*a\s*(?:work\s*)?week|weekly)/i) ||
    txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:hr|hour)\s+(?:work\s*week|weekly\s+(?:straight[\s-]?time|threshold))/i)
  if (weeklyOtMatch) {
    const val = Number(weeklyOtMatch[1])
    if (val >= 30 && val <= 60) out.weekly_ot_after_hours = val
  }

  // Daily DT threshold (e.g. "DT after 12 hours", "double time (2x) after 12 hrs")
  const dtMatch = txt.match(/(?:\bdt\b|double\s*time|2x)[\s\w()\-.,/]{0,40}?after\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/i)
  if (dtMatch) {
    const val = Number(dtMatch[1])
    if (val >= 8 && val <= 16) out.daily_dt_after_hours = val
  }

  // Multipliers (1.5x / time and one-half, 2x / double time)
  if (/time\s+and\s+(?:one[\s-])?half|1\.5\s*x\b/i.test(txt)) {
    out.ot_multiplier = 1.5
  }
  if (/double[\s-]?time|2(?:\.0)?\s*x\b/i.test(txt)) {
    out.dt_multiplier = 2
  }

  // Half-hour vs full-hour increment
  if (/half[\s-]?hour|0\.5\s*(?:hr|hour)|30[\s-]?min(?:ute)?\s+increment/i.test(txt)) {
    out.hour_increment = 0.5
  } else if (/full[\s-]?hour|1(?:\.0)?\s*(?:hr|hour)\s+increment/i.test(txt)) {
    out.hour_increment = 1
  }

  // Crew continuity (same crew In / Show / Out vs. separate Out crew)
  const continuity = detectConsolidateInShowOutFromText(txt)
  if (continuity !== undefined) out.consolidate_in_show_out_crew = continuity

  // 6th / 7th consecutive day mentions
  if (/6th\s*(?:consecutive\s*)?day|sixth\s+(?:consecutive\s+)?day/i.test(txt)) out.alert_6th_day = true
  if (/7th\s*(?:consecutive\s*)?day|seventh\s+(?:consecutive\s+)?day/i.test(txt)) out.alert_7th_day = true

  return out
}

function parseBenefitPctValue(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const cleaned = String(raw).replace(/[%\s+]/g, '').trim()
  if (!cleaned) return null
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n <= 0 || n > 100) return null
  // Convert decimals like 0.08 -> 8% so benefit pct fields stay consistently in percent units (e.g. 8 = 8%)
  if (n > 0 && n < 1) return Number((n * 100).toFixed(3))
  return Number(n.toFixed(3))
}

/**
 * Deterministic fallback extractor for benefit/fringe percentages in CBA text
 * (returns whole percentages, e.g. 10 for 10%, 4.5 for 4.5%).
 */
export function extractBenefitsFromText(rawText?: string | null): ExtractedContractBenefits {
  const txt = String(rawText || '')
  if (!txt.trim()) return {}
  const out: ExtractedContractBenefits = {}

  const matchPct = (patterns: RegExp[]): number | null => {
    for (const re of patterns) {
      const m = txt.match(re)
      if (m?.[1]) {
        const val = Number(m[1])
        if (Number.isFinite(val) && val > 0 && val <= 40) return Number(val.toFixed(3))
      }
    }
    return null
  }

  const vac = matchPct([
    /vacation(?:\s*(?:&|and|\/)\s*(?:pto|holiday|pay|plan|fund))?[\s:a-z()\/\-&]{0,32}?(\d+(?:\.\d+)?)\s*%/i,
    /(\d+(?:\.\d+)?)\s*%\s*(?:vacation|pto)\b/i,
  ])
  if (vac !== null) out.vacation_pct = vac

  const flex = matchPct([
    /(?:flex(?:\s+plan)?|health\s*(?:&|and)\s*welfare|h\s*&\s*w|welfare\s+fund)[\s:a-z()\/\-&]{0,32}?(\d+(?:\.\d+)?)\s*%/i,
    /(\d+(?:\.\d+)?)\s*%\s*(?:flex|health\s*(?:&|and)\s*welfare|h\s*&\s*w)\b/i,
  ])
  if (flex !== null) out.flex_pct = flex

  const ret = matchPct([
    /(?:401\s*\(?k\)?|annuity|retirement|pension)(?:\s*(?:plan|fund|contribution))?[\s:a-z()\/\-&]{0,32}?(\d+(?:\.\d+)?)\s*%/i,
    /(\d+(?:\.\d+)?)\s*%\s*(?:401\s*\(?k\)?|annuity|retirement|pension)\b/i,
  ])
  if (ret !== null) out.ret_401k_pct = ret

  const dues = matchPct([
    /(?:working\s+dues|union\s+dues|dues\s+check[\s-]?off|dues\s+deduction)[\s:a-z()\/\-&]{0,32}?(\d+(?:\.\d+)?)\s*%/i,
    /(\d+(?:\.\d+)?)\s*%\s*(?:working\s+)?dues\b/i,
  ])
  if (dues !== null) out.dues_pct = dues

  const training = matchPct([
    /(?:training\s+fund|education\s*(?:&|and)\s*training|training\s+trust)[\s:a-z()\/\-&]{0,32}?(\d+(?:\.\d+)?)\s*%/i,
    /(\d+(?:\.\d+)?)\s*%\s*(?:training\s+fund|education\s*(?:&|and)\s*training)\b/i,
  ])
  if (training !== null) out.training_fund = training

  return out
}

export function normalizeContractBenefits(
  aiBenefits?: Record<string, unknown> | null,
  fallbackText?: string | null
): ExtractedContractBenefits {
  const fromText = extractBenefitsFromText(fallbackText)
  const raw = aiBenefits && typeof aiBenefits === 'object' ? aiBenefits : {}
  const out: ExtractedContractBenefits = { ...fromText }

  const mapField = (target: keyof ExtractedContractBenefits, aliases: string[]) => {
    for (const k of aliases) {
      const parsed = parseBenefitPctValue(raw[k])
      if (parsed !== null) {
        out[target] = parsed
        return
      }
    }
  }

  mapField('vacation_pct', ['vacation_pct', 'vac_plan_rate', 'vac_pct', 'vac_rate', 'vacation_rate'])
  mapField('flex_pct', ['flex_pct', 'flex_plan_rate', 'hw_pct', 'health_welfare_pct', 'flex_rate'])
  mapField('ret_401k_pct', ['ret_401k_pct', 'ret_plan_rate', '401k_pct', 'retirement_pct', 'pension_pct', 'annuity_pct'])
  mapField('dues_pct', ['dues_pct', 'dues_rate', 'working_dues_pct', 'working_dues_rate'])
  mapField('training_fund', ['training_fund', 'training_fund_rate', 'training_pct', 'training_rate'])

  return out
}

/**
 * Normalizes AI-extracted rules_json and merges deterministic fallback extractions from notes.
 */
export function normalizeExtractedRules(
  aiRules?: Record<string, unknown> | null,
  notesText?: string | null
): ExtractedContractRules {
  const fromText = extractRulesFromText(notesText)
  const raw = aiRules && typeof aiRules === 'object' ? aiRules : {}
  const cleaned: ExtractedContractRules = { ...fromText }

  if (typeof raw.overnight_dt_start === 'string' && /^\d{2}:\d{2}$/.test(raw.overnight_dt_start)) {
    cleaned.overnight_dt_start = raw.overnight_dt_start
  }
  if (typeof raw.overnight_dt_end === 'string' && /^\d{2}:\d{2}$/.test(raw.overnight_dt_end)) {
    cleaned.overnight_dt_end = raw.overnight_dt_end
  }
  for (const numKey of [
    'daily_ot_after_hours',
    'weekly_ot_after_hours',
    'daily_dt_after_hours',
    'meal_penalty_after_hours',
    'turnaround_hours',
    'min_call_hours',
    'show_call_hours',
    'hour_increment',
    'ot_multiplier',
    'dt_multiplier',
    'hdt_multiplier',
  ] as const) {
    const n = Number(raw[numKey])
    if (Number.isFinite(n) && n > 0) cleaned[numKey] = n
  }
  if (typeof raw.alert_6th_day === 'boolean') cleaned.alert_6th_day = raw.alert_6th_day
  if (typeof raw.alert_7th_day === 'boolean') cleaned.alert_7th_day = raw.alert_7th_day
  if (typeof raw.all_hands_default === 'boolean') cleaned.all_hands_default = raw.all_hands_default
  if (typeof raw.consolidate_in_show_out_crew === 'boolean') {
    cleaned.consolidate_in_show_out_crew = raw.consolidate_in_show_out_crew
  }
  if (
    raw.consecutive_day_scope === 'OFF' ||
    raw.consecutive_day_scope === 'EMPLOYER' ||
    raw.consecutive_day_scope === 'NAMED_EVENT' ||
    raw.consecutive_day_scope === 'BOTH'
  ) {
    cleaned.consecutive_day_scope = raw.consecutive_day_scope
  }

  return cleaned
}

export type CallCrossCheckStatus = 'VERIFIED' | 'UNMAPPED_SKILL' | 'ZERO_RATE'

export interface CallCrossCheckItem {
  index: number
  roleName: string
  qty: number
  positionId: string
  positionTitle: string
  levelNumber: number
  hourlyRate: number
  showCallRate: number
  isOverride: boolean
  status: CallCrossCheckStatus
  message: string
}

export interface CallCrossCheckSummary {
  items: CallCrossCheckItem[]
  totalRows: number
  totalHeadcount: number
  verifiedCount: number
  unmappedCount: number
  zeroRateCount: number
  unmappedUniqueRoles: Array<{ roleName: string; sampleIndex: number; rowCount: number }>
  zeroRateLevels: number[]
  isClean: boolean
}

/**
 * Cross-checks parsed call sheet rows against active Rate Sheet PayLevels (1-30),
 * contract position overrides, and configured dollar rates before saving.
 */
export interface RateEnginePositionRef {
  id: string | number
  position_title?: string | null
  level_number?: number | null
  default_level?: number | null
  skill_id?: number | string | null
}

export interface RateEngineOverrideRef {
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  position_id?: string | number | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

export interface RateEngineLevelRateRef {
  contract_id?: string | number | null
  level_number?: number | null
  base_pay_rate?: number | null
  show_call_rate?: number | null
}

export interface ResolvedCallLinePay {
  levelNumber: number
  basePayRate: number
  showCallRate: number
  isOverride: boolean
  isManualLevelOverride: boolean
}

/**
 * Resolves a single call line's effective Pay Level (1–30), straight-time `base_pay_rate`,
 * and flat `show_call_rate` from `contract_level_rates` + `rate_sheet_position_overrides`
 * with optional dispatcher/steward `manualLevelOverride`.
 */
export function resolveCallLinePay(params: {
  position?: RateEnginePositionRef | null
  override?: RateEngineOverrideRef | null
  levelRates: readonly RateEngineLevelRateRef[]
  rateSheetId?: string | number | null
  manualLevelOverride?: number | string | null
}): ResolvedCallLinePay {
  const { position, override, levelRates, rateSheetId, manualLevelOverride } = params
  const manualNum = Number(manualLevelOverride)
  const hasManualLevel =
    manualLevelOverride != null &&
    String(manualLevelOverride).trim() !== '' &&
    Number.isFinite(manualNum) &&
    manualNum >= 1 &&
    manualNum <= 30

  const baseDefaultLevel = Number(position?.level_number ?? position?.default_level ?? 1)
  const overrideLevel =
    override?.override_level != null && Number(override.override_level) >= 1
      ? Math.min(30, Math.round(Number(override.override_level)))
      : null

  const levelNumber = hasManualLevel
    ? Math.round(manualNum)
    : overrideLevel ?? Math.min(30, Math.max(1, Math.round(baseDefaultLevel || 1)))

  const sheetKey = rateSheetId != null && rateSheetId !== '' ? String(rateSheetId) : null
  const lr = levelRates.find(
    (r) =>
      (sheetKey === null || String(r.contract_id || '') === sheetKey) &&
      Number(r.level_number) === levelNumber
  )

  const useCustomHourlyOverride =
    override?.override_hourly_rate != null &&
    Number(override.override_hourly_rate) > 0 &&
    (!hasManualLevel || overrideLevel === levelNumber)

  const basePayRate = useCustomHourlyOverride
    ? Number(override!.override_hourly_rate)
    : Number(lr?.base_pay_rate || 0)
  const showCallRate = Number(lr?.show_call_rate || 0)

  return {
    levelNumber,
    basePayRate,
    showCallRate,
    isOverride: Boolean(hasManualLevel || override),
    isManualLevelOverride: hasManualLevel,
  }
}

export function crossCheckCallRows(params: {
  calls: Array<{
    role_name?: string
    position_id?: string | number | null
    level_override?: number | string | null
    qty?: number | string
    notes?: string
  }>
  rateSheetId?: string | number | null
  positions: RateEnginePositionRef[]
  overrides: RateEngineOverrideRef[]
  levelRates: RateEngineLevelRateRef[]
}): CallCrossCheckSummary {
  const { calls, rateSheetId, positions, overrides, levelRates } = params
  const posById = new Map(positions.map((p) => [String(p.id), p]))
  const sheetKey = String(rateSheetId || '')
  const sheetOverrides = new Map<string, (typeof overrides)[number]>()
  for (const o of overrides) {
    if (String(o.rate_sheet_id || o.contract_id || '') === sheetKey && o.position_id != null) {
      sheetOverrides.set(String(o.position_id), o)
    }
  }
  const sheetRates = new Map<number, (typeof levelRates)[number]>()
  for (const lr of levelRates) {
    if (String(lr.contract_id || '') === sheetKey && lr.level_number != null) {
      sheetRates.set(Number(lr.level_number), lr)
    }
  }

  const items: CallCrossCheckItem[] = []
  const unmappedMap = new Map<string, { roleName: string; sampleIndex: number; rowCount: number }>()
  const zeroLevels = new Set<number>()
  let totalHeadcount = 0
  let verifiedCount = 0
  let unmappedCount = 0
  let zeroRateCount = 0

  calls.forEach((c, index) => {
    const qty = Math.max(0, Number(c.qty || 0))
    totalHeadcount += qty
    const roleName =
      String(c.role_name || '')
        .trim() ||
      String(c.notes || '')
        .replace(/^\[|\]$/g, '')
        .split('|')[0]
        ?.trim() ||
      `Row ${index + 1}`

    const posId = String(c.position_id || '').trim()
    const pos = posId ? posById.get(posId) : undefined

    if (!pos) {
      unmappedCount++
      const key = roleName.toLowerCase()
      const existing = unmappedMap.get(key)
      if (existing) existing.rowCount++
      else unmappedMap.set(key, { roleName, sampleIndex: index, rowCount: 1 })

      items.push({
        index,
        roleName,
        qty,
        positionId: '',
        positionTitle: '',
        levelNumber: 0,
        hourlyRate: 0,
        showCallRate: 0,
        isOverride: false,
        status: 'UNMAPPED_SKILL',
        message: `Unmapped role "${roleName}" — click + Add & Map`,
      })
      return
    }

    const ovr = sheetOverrides.get(String(pos.id))
    const resolved = resolveCallLinePay({
      position: pos,
      override: ovr,
      levelRates: Array.from(sheetRates.values()),
      rateSheetId: null,
      manualLevelOverride: c.level_override ?? null,
    })
    const { levelNumber, basePayRate: hourlyRate, showCallRate, isOverride } = resolved

    if (hourlyRate <= 0 && showCallRate <= 0) {
      zeroRateCount++
      zeroLevels.add(levelNumber)
      items.push({
        index,
        roleName,
        qty,
        positionId: String(pos.id),
        positionTitle: String(pos.position_title || ''),
        levelNumber,
        hourlyRate: 0,
        showCallRate: 0,
        isOverride,
        status: 'ZERO_RATE',
        message: `${pos.position_title} maps to Level ${levelNumber}, which has $0.00 rate on this contract`,
      })
      return
    }

    verifiedCount++
    items.push({
      index,
      roleName,
      qty,
      positionId: String(pos.id),
      positionTitle: String(pos.position_title || ''),
      levelNumber,
      hourlyRate,
      showCallRate,
      isOverride,
      status: 'VERIFIED',
      message: `Verified L${levelNumber}${isOverride ? '*' : ''} · $${hourlyRate.toFixed(2)}/hr${showCallRate > 0 ? ` · Show $${showCallRate.toFixed(2)}` : ''}`,
    })
  })

  return {
    items,
    totalRows: calls.length,
    totalHeadcount,
    verifiedCount,
    unmappedCount,
    zeroRateCount,
    unmappedUniqueRoles: Array.from(unmappedMap.values()),
    zeroRateLevels: Array.from(zeroLevels).sort((a, b) => a - b),
    isClean: unmappedCount === 0 && zeroRateCount === 0,
  }
}

const ALL_HANDS_EXCEPTION_ROLE_RE =
  /\b(stewards?|head\s+riggers?|lead\s+riggers?|high\s+riggers?|up\s+riggers?|down\s+riggers?|riggers?(?:\s*[-–]?\s*up)?|department\s+heads?|dept\.?\s*heads?|crew\s+chiefs?|loaders?|fork\s*ops?|forklifts?)\b/i

/**
 * Resolves whether a Rate Sheet defaults to All-Hands mode based on `rules_json.all_hands_default`
 * (falling back to `parsing_rules.all_hands_default` and legacy `collapse_l2_to_all_hands`).
 */
export function isRateSheetAllHandsDefault(sheet?: {
  rules_json?: Record<string, unknown> | null
  parsing_rules?: Record<string, unknown> | null
  collapse_l2_to_all_hands?: boolean | null
} | null): boolean {
  if (!sheet) return false
  if (sheet.rules_json && typeof sheet.rules_json.all_hands_default === 'boolean') {
    return sheet.rules_json.all_hands_default
  }
  if (sheet.parsing_rules && typeof sheet.parsing_rules.all_hands_default === 'boolean') {
    return sheet.parsing_rules.all_hands_default
  }
  return Boolean(sheet.collapse_l2_to_all_hands)
}

/**
 * Returns true for explicit leadership/specialty exception roles (Steward, Head Rigger, etc.)
 * that must NOT be collapsed into the unified All-Hands / Level 1 rate.
 */
export function isAllHandsExceptionRole(
  positionTitle?: string | null,
  roleName?: string | null
): boolean {
  const combined = `${String(positionTitle || '')} ${String(roleName || '')}`.trim()
  if (!combined) return false
  return ALL_HANDS_EXCEPTION_ROLE_RE.test(combined)
}

/**
 * Finds the unified All-Hands base position for a Rate Sheet (explicit `all_hands_position_id`,
 * else a "Hand" / "Stagehand" / "All-Hands" position, else the first Level 1 position).
 */
export function resolveAllHandsBasePosition<T extends RateEnginePositionRef>(
  positions: readonly T[],
  allHandsPositionId?: string | number | null
): T | null {
  if (!positions || positions.length === 0) return null
  if (allHandsPositionId != null && String(allHandsPositionId).trim() !== '') {
    const explicit = positions.find((p) => String(p.id) === String(allHandsPositionId))
    if (explicit) return explicit
  }
  const exactHand = positions.find((p) =>
    /^(hand|all[\s-]?hands|general\s+stagehand|stagehand)$/i.test(
      String(p.position_title || '').trim()
    )
  )
  if (exactHand) return exactHand
  const levelOne = positions.find(
    (p) => Number(p.level_number ?? p.default_level ?? 0) === 1
  )
  return levelOne || null
}

export interface AllHandsConvertibleCallRow {
  position_id: string
  role_name?: string
  level_override?: number | null
  notes?: string
  _preAllHandsPositionId?: string | null
  _preAllHandsLevelOverride?: number | null
}

export interface AllHandsConversionResult<T extends AllHandsConvertibleCallRow> {
  calls: Array<T & AllHandsConvertibleCallRow>
  convertedCount: number
  preservedExceptionCount: number
  basePositionId: string | null
  basePositionTitle: string
  unifiedLevel: number
  unifiedHourlyRate: number
}

/**
 * Converts standard crew calls to the Rate Sheet's unified All-Hands / Level 1 position & rate
 * while preserving explicit Steward / Head Rigger exceptions and higher-level/override roles.
 * Toggling `enabled = false` restores previously converted calls to their original positions.
 */
export function applyAllHandsModeToCalls<T extends AllHandsConvertibleCallRow>(params: {
  calls: readonly T[]
  enabled: boolean
  positions: readonly RateEnginePositionRef[]
  rateSheetRules?: Record<string, unknown> | null
  overrides: readonly RateEngineOverrideRef[]
  levelRates: readonly RateEngineLevelRateRef[]
  rateSheetId?: string | number | null
  allHandsPositionId?: string | number | null
  allHandsLevel?: number | null
}): AllHandsConversionResult<T> {
  const {
    calls,
    enabled,
    positions,
    overrides,
    levelRates,
    rateSheetId,
    allHandsPositionId,
    allHandsLevel,
  } = params

  const basePos = resolveAllHandsBasePosition(positions, allHandsPositionId)
  const targetLevel = Math.min(30, Math.max(1, Math.round(Number(allHandsLevel || 1))))
  const basePay = resolveCallLinePay({
    position: basePos,
    override: null,
    levelRates,
    rateSheetId,
    manualLevelOverride: targetLevel,
  })
  const basePosId = basePos ? String(basePos.id) : null
  const basePositionTitle = String(basePos?.position_title || 'Hand')

  if (!enabled) {
    let restoredCount = 0
    const restoredCalls = calls.map((row) => {
      if (row._preAllHandsPositionId === undefined && row._preAllHandsLevelOverride === undefined) {
        return row
      }
      restoredCount += 1
      return {
        ...row,
        position_id: row._preAllHandsPositionId ?? row.position_id,
        level_override: row._preAllHandsLevelOverride ?? null,
        _preAllHandsPositionId: undefined,
        _preAllHandsLevelOverride: undefined,
      }
    })
    return {
      calls: restoredCalls,
      convertedCount: restoredCount,
      preservedExceptionCount: 0,
      basePositionId: basePosId,
      basePositionTitle,
      unifiedLevel: targetLevel,
      unifiedHourlyRate: basePay.basePayRate,
    }
  }

  const sheetKey = rateSheetId != null && rateSheetId !== '' ? String(rateSheetId) : ''
  const posById = new Map(positions.map((p) => [String(p.id), p]))
  const sheetOvrByPos = new Map<string, RateEngineOverrideRef>()
  for (const ov of overrides) {
    if (
      (!sheetKey || String(ov.rate_sheet_id || ov.contract_id || '') === sheetKey) &&
      ov.position_id != null
    ) {
      sheetOvrByPos.set(String(ov.position_id), ov)
    }
  }

  let convertedCount = 0
  let preservedExceptionCount = 0

  const nextCalls = calls.map((row) => {
    const pos = row.position_id ? posById.get(String(row.position_id)) : undefined
    const posTitle = String(pos?.position_title || '')
    const ovr = pos ? sheetOvrByPos.get(String(pos.id)) : undefined

    const rawExempt = Array.isArray(params.rateSheetRules?.all_hands_exempt_position_ids)
      ? (params.rateSheetRules?.all_hands_exempt_position_ids as Array<string | number>).map(String)
      : null
    const isExplicitException = (rawExempt && rawExempt.length > 0)
      ? (Boolean(row.position_id) && rawExempt.includes(String(row.position_id)))
      : isAllHandsExceptionRole(posTitle, row.role_name || row.notes)
    const effectiveLevel =
      row.level_override != null
        ? Number(row.level_override)
        : ovr?.override_level != null
          ? Number(ovr.override_level)
          : Number(pos?.level_number ?? pos?.default_level ?? 1)

    // Preserve explicit Steward / Head Rigger exceptions and custom rate-sheet exception levels (>2)
    if (isExplicitException || (Boolean(ovr) && effectiveLevel > 2) || effectiveLevel >= 3) {
      preservedExceptionCount += 1
      return row
    }

    const originalRoleLabel = String(row.role_name || posTitle || '').trim()
    const existingNotes = String(row.notes || '').trim()
    const taggedNotes =
      originalRoleLabel &&
      basePosId &&
      String(row.position_id) !== basePosId &&
      !existingNotes.toLowerCase().includes(originalRoleLabel.toLowerCase())
        ? `[${originalRoleLabel}] ${existingNotes}`.trim()
        : existingNotes

    convertedCount += 1
    return {
      ...row,
      _preAllHandsPositionId:
        row._preAllHandsPositionId !== undefined ? row._preAllHandsPositionId : row.position_id,
      _preAllHandsLevelOverride:
        row._preAllHandsLevelOverride !== undefined
          ? row._preAllHandsLevelOverride
          : (row.level_override ?? null),
      position_id: basePosId ?? row.position_id,
      level_override: targetLevel,
      notes: taggedNotes,
    }
  })

  return {
    calls: nextCalls,
    convertedCount,
    preservedExceptionCount,
    basePositionId: basePosId,
    basePositionTitle,
    unifiedLevel: targetLevel,
    unifiedHourlyRate: basePay.basePayRate,
  }
}
