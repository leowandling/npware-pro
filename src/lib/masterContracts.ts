import type { ExtractedContractRules } from '@/lib/rateSheetRules'

export interface ContractClause {
  article: string
  section?: string
  heading: string
  text: string
  category?: string
  page?: number | null
}

export type ColaCpiMode = 'FIXED' | 'CPI_PREVIOUS' | 'CPI_LATEST'

export interface AnnualWageIncrease {
  effective_date: string
  year_label: string
  percent: number | null
  cpi_mode?: ColaCpiMode
  notes?: string
}

export interface MasterContractRecord {
  id: string
  local_id?: string | null
  employer_id?: string | null
  title: string
  contract_start_date?: string | null
  contract_end_date?: string | null
  clauses_json: ContractClause[]
  default_rules_json: ExtractedContractRules
  annual_increases_json?: AnnualWageIncrease[]
  notes?: string | null
  raw_text?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  is_test: boolean
  created_at?: string
  updated_at?: string
}

export interface ContractCitation {
  article: string
  section?: string
  heading: string
  excerpt: string
  page?: number | null
}

export function normalizeClauses(raw: unknown): ContractClause[] {
  if (!Array.isArray(raw)) return []
  const out: ContractClause[] = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null
    if (!item || typeof item !== 'object') continue
    const text = String(item.text || item.body || item.content || '').trim()
    const heading = String(item.heading || item.title || '').trim()
    const article = String(item.article || item.article_number || `Article ${i + 1}`).trim()
    const section = String(item.section || item.section_number || '').trim()
    const category = String(item.category || '').trim()
    const rawPage = Number(item.page ?? item.page_number ?? item.pageNumber)
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.round(rawPage) : undefined
    if (!text && !heading) continue
    out.push({
      article,
      ...(section ? { section } : {}),
      heading: heading || article,
      text: text || heading,
      ...(category ? { category } : {}),
      ...(page ? { page } : {}),
    })
  }
  return out
}

function parsePercentValue(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null
    return Number(raw.toFixed(3))
  }
  const cleaned = String(raw).replace(/[%\s+]/g, '').trim()
  if (!cleaned) return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? Number(n.toFixed(3)) : null
}

function normalizeCpiMode(raw: unknown, notes = ''): ColaCpiMode {
  const s = String(raw || '').trim().toUpperCase()
  if (s === 'CPI_PREVIOUS' || s === 'PREVIOUS') return 'CPI_PREVIOUS'
  if (s === 'CPI_LATEST' || s === 'LATEST') return 'CPI_LATEST'
  if (s === 'FIXED') return 'FIXED'
  const lower = notes.toLowerCase()
  if (/\bcpi\b|consumer\s+price/i.test(lower)) {
    return /\b(prior|previous|preceding)\b/i.test(lower) ? 'CPI_PREVIOUS' : 'CPI_LATEST'
  }
  return 'FIXED'
}

const NON_COLA_BENEFIT_RE =
  /\b(flex(?:\s*(?:plan|benefit|fund|contribution|rate))?|health\s*(?:&|and)?\s*welfare|h\s*&\s*w|health(?:\s+(?:plan|fund|insurance|benefit|contribution|care))?|medical|dental|vision|401\s*\(?k\)?|working\s*dues|union\s*dues|dues|annuity|pension|retirement|vacation(?:\s*(?:pay|plan|fund|contribution))?|training\s*(?:&|and)?\s*(?:education\s*)?fund|welfare\s*fund|fringe(?:\s*benefits?)?|benefit\s*(?:plan|fund|contribution|package|rate))\b/i

const EXPLICIT_WAGE_COLA_RE =
  /\b(wage\s*(?:increase|raise|bump|adjustment|escalation)|general\s*(?:wage\s*)?increase|\bgwi\b|\bcola\b|cost\s+of\s+living|\bcpi\b|hourly\s*(?:wage\s*|rate\s*)?(?:increase|raise)|pay\s*(?:increase|raise)|rate\s*(?:increase|raise)|scale\s*(?:increase|raise)|base\s*(?:wage|rate)\s*(?:increase|raise)|across[- ]the[- ]board)\b/i

/**
 * Returns true when an extracted percentage row clearly refers to a benefit/fringe
 * contribution (e.g. Flex Plan, Health & Welfare, 401k, Dues) rather than a wage/COLA increase.
 */
export function isNonColaBenefitNote(text: string): boolean {
  const clean = String(text || '').trim()
  if (!clean) return false
  return NON_COLA_BENEFIT_RE.test(clean) && !EXPLICIT_WAGE_COLA_RE.test(clean)
}

export function normalizeAnnualIncreases(raw: unknown): AnnualWageIncrease[] {
  if (!Array.isArray(raw)) return []
  const out: AnnualWageIncrease[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const effRaw = String(rec.effective_date || rec.date || '').trim()
    const effMatch = effRaw.match(/\b(20\d{2}-\d{2}-\d{2})\b/)
    const effective_date = effMatch ? effMatch[1] : ''
    const notes = String(rec.notes || rec.description || rec.rule || '').trim()
    const year_label =
      String(rec.year_label || rec.year || '').trim() ||
      (effective_date ? effective_date.slice(0, 4) : '')
    const percent = parsePercentValue(rec.percent ?? rec.cola_pct ?? rec.increase_pct)
    const cpi_mode = normalizeCpiMode(rec.cpi_mode, notes)

    if (!effective_date && !year_label && percent === null && !notes) continue
    if (isNonColaBenefitNote(`${notes} ${year_label}`)) continue
    out.push({
      effective_date,
      year_label: year_label || 'Annual',
      percent,
      cpi_mode,
      ...(notes ? { notes } : {}),
    })
  }
  return out.sort((a, b) =>
    (a.effective_date || a.year_label).localeCompare(b.effective_date || b.year_label)
  )
}

const MONTH_NAME_MAP: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
}

/**
 * Deterministic fallback extractor for annual wage / COLA increases in plain CBA text.
 */
export function extractAnnualIncreasesFromText(rawText: string): AnnualWageIncrease[] {
  const lines = String(rawText || '').split(/\r?\n/)
  const out: AnnualWageIncrease[] = []
  const seen = new Set<string>()

  for (const rawLine of lines) {
    const ln = rawLine.trim()
    if (!ln) continue
    if (isNonColaBenefitNote(ln)) continue
    const pctMatch = ln.match(/(\d+(?:\.\d+)?)\s*%/)
    const hasWageContext = /\b(increase|wage|cola|raise|cpi|bump|effective|year\s*\d|20\d{2})\b/i.test(ln)
    if (!pctMatch || !hasWageContext) continue

    const pct = Number(pctMatch[1])
    if (!Number.isFinite(pct) || pct <= 0 || pct > 25) continue

    let effective_date = ''
    let year_label = ''

    const isoMatch = ln.match(/\b(20\d{2}-\d{2}-\d{2})\b/)
    if (isoMatch) {
      effective_date = isoMatch[1]
      year_label = isoMatch[1].slice(0, 4)
    } else {
      const mdyMatch = ln.match(
        /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i
      )
      if (mdyMatch) {
        const mm = MONTH_NAME_MAP[mdyMatch[1].toLowerCase()] || '01'
        const dd = mdyMatch[2].padStart(2, '0')
        effective_date = `${mdyMatch[3]}-${mm}-${dd}`
        year_label = mdyMatch[3]
      } else {
        const yrMatch = ln.match(/\b(20\d{2})\b/)
        if (yrMatch) year_label = yrMatch[1]
      }
    }

    if (!effective_date && !year_label) continue
    const dedup = `${effective_date || year_label}|${pct}`
    if (seen.has(dedup)) continue
    seen.add(dedup)

    out.push({
      effective_date,
      year_label: year_label || effective_date.slice(0, 4),
      percent: pct,
      cpi_mode: normalizeCpiMode(undefined, ln),
      notes: ln.slice(0, 140),
    })
  }

  return normalizeAnnualIncreases(out)
}

/**
 * Finds the best matching annual increase entry from a Parent CBA's `annual_increases_json`
 * for a target Rate Sheet effective start date (e.g., "2027-01-01").
 */
export function findMatchingAnnualIncrease(
  increases: AnnualWageIncrease[] | null | undefined,
  targetStartDate?: string | null
): AnnualWageIncrease | null {
  const list = normalizeAnnualIncreases(increases)
  if (list.length === 0) return null

  const cleanDate = String(targetStartDate || '').slice(0, 10)
  const targetYear = cleanDate.match(/^(20\d{2})/)?.[1] || ''

  // 1. Exact effective_date match
  if (cleanDate) {
    const exact = list.find((x) => x.effective_date === cleanDate)
    if (exact) return exact
  }

  // 2. Same calendar year match on effective_date or year_label
  if (targetYear) {
    const sameYearByDate = list.find((x) => x.effective_date.startsWith(`${targetYear}-`))
    if (sameYearByDate) return sameYearByDate

    const sameYearByLabel = list.find((x) =>
      String(x.year_label || '').includes(targetYear)
    )
    if (sameYearByLabel) return sameYearByLabel
  }

  return null
}

export interface MasterContractSummaryRef {
  id: string | number
  title?: string | null
  employer_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  default_rules_json?: Record<string, unknown> | unknown | null
  annual_increases_json?: AnnualWageIncrease[] | unknown | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  is_test?: boolean | null
}

export type BenefitRateFieldKey =
  | 'vac_plan_rate'
  | 'flex_plan_rate'
  | 'ret_plan_rate'
  | 'training_fund_rate'
  | 'dues_rate'

export type ParentCbaBenefits = Partial<Record<BenefitRateFieldKey, number>>

export interface ParentCbaExtractedDefaults {
  rules: Record<string, unknown>
  benefits: ParentCbaBenefits
  min_call_hours?: number
  meal_penalty_trigger_hours?: number
  turnaround_window_hours?: number
  employer_id: string | null
  contract_start_date: string | null
  contract_end_date: string | null
}

const BENEFIT_KEY_ALIASES: Record<BenefitRateFieldKey, readonly string[]> = {
  vac_plan_rate: ['vac_plan_rate', 'vacation_pct', 'vac_rate', 'vacation_rate', 'vac_pct', 'vac', 'vacation'],
  flex_plan_rate: [
    'flex_plan_rate',
    'flex_pct',
    'flex_rate',
    'hw_rate',
    'h_w_rate',
    'health_welfare_rate',
    'hw_pct',
    'flex',
  ],
  ret_plan_rate: [
    'ret_plan_rate',
    'ret_401k_pct',
    'retirement_rate',
    'ret_rate',
    'pension_rate',
    '401k_rate',
    'k401_rate',
    'ret_pct',
    '401k_pct',
    '401k',
  ],
  training_fund_rate: ['training_fund_rate', 'training_fund', 'training_rate', 'training_pct', 'training'],
  dues_rate: ['dues_rate', 'dues_pct', 'working_dues_rate', 'working_dues', 'dues'],
}

const ALL_BENEFIT_ALIAS_KEYS = new Set<string>(
  Object.values(BENEFIT_KEY_ALIASES).flatMap((aliases) => aliases)
)

const NON_RULE_META_KEYS = new Set<string>([
  ...ALL_BENEFIT_ALIAS_KEYS,
  'benefits',
  'employer_id',
  'contract_start_date',
  'contract_end_date',
])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function normalizePositiveFringeDecimal(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const cleaned = String(raw).replace(/[%\s]/g, '').trim()
  if (!cleaned) return null
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n <= 0) return null
  return n > 1 ? Number((n / 100).toFixed(6)) : Number(n.toFixed(6))
}

function parseIsoDateOrNull(raw: unknown): string | null {
  const s = String(raw || '').trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

/**
 * Extracts initial baseline rules_json, benefit percentages (Vac, Flex, 401k, Training, Dues),
 * employer_id, and CBA term dates from a Parent Master Contract record (`master_contracts`).
 */
export function extractParentCbaDefaults(
  parentCba: MasterContractSummaryRef | null | undefined
): ParentCbaExtractedDefaults {
  if (!parentCba) {
    return {
      rules: {},
      benefits: {},
      employer_id: null,
      contract_start_date: null,
      contract_end_date: null,
    }
  }

  const rawDefaults = isPlainObject(parentCba.default_rules_json)
    ? parentCba.default_rules_json
    : {}
  const nestedBenefits = isPlainObject(rawDefaults.benefits) ? rawDefaults.benefits : {}

  const rules: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(rawDefaults)) {
    if (NON_RULE_META_KEYS.has(key)) continue
    if (val === undefined || val === null || val === '') continue
    rules[key] = val
  }

  const benefits: ParentCbaBenefits = {}
  for (const field of Object.keys(BENEFIT_KEY_ALIASES) as BenefitRateFieldKey[]) {
    for (const alias of BENEFIT_KEY_ALIASES[field]) {
      const candidate =
        rawDefaults[alias] !== undefined ? rawDefaults[alias] : nestedBenefits[alias]
      const normalized = normalizePositiveFringeDecimal(candidate)
      if (normalized !== null) {
        benefits[field] = normalized
        break
      }
    }
  }

  const minCall = Number(rules.min_call_hours)
  const mealHrs = Number(rules.meal_penalty_after_hours)
  const taHrs = Number(rules.turnaround_hours)

  const employerIdRaw = parentCba.employer_id ?? rawDefaults.employer_id ?? null
  const employer_id = employerIdRaw ? String(employerIdRaw).trim() || null : null
  const contract_start_date =
    parseIsoDateOrNull(parentCba.contract_start_date) ||
    parseIsoDateOrNull(rawDefaults.contract_start_date)
  const contract_end_date =
    parseIsoDateOrNull(parentCba.contract_end_date) ||
    parseIsoDateOrNull(rawDefaults.contract_end_date)

  return {
    rules,
    benefits,
    ...(Number.isFinite(minCall) && minCall > 0 ? { min_call_hours: minCall } : {}),
    ...(Number.isFinite(mealHrs) && mealHrs > 0 ? { meal_penalty_trigger_hours: mealHrs } : {}),
    ...(Number.isFinite(taHrs) && taHrs > 0 ? { turnaround_window_hours: taHrs } : {}),
    employer_id,
    contract_start_date,
    contract_end_date,
  }
}

const CBA_TITLE_STOP_WORDS = new Set([
  'master',
  'cba',
  'contract',
  'agreement',
  'collective',
  'bargaining',
  'rate',
  'rates',
  'sheet',
  'schedule',
  'wage',
  'wages',
  'addendum',
  'class',
  'tier',
  'production',
  'standard',
  'local',
  'union',
  'iatse',
  'the',
  'and',
  'for',
  'of',
  'inc',
  'llc',
  'corp',
  'ltd',
  'company',
  'co',
])

function normalizeCbaMatchTokens(raw?: string | null): string[] {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !CBA_TITLE_STOP_WORDS.has(t))
}

function dateWithinRange(
  targetIso?: string | null,
  startIso?: string | null,
  endIso?: string | null
): boolean {
  const target = parseIsoDateOrNull(targetIso)
  if (!target) return false
  const start = parseIsoDateOrNull(startIso)
  const end = parseIsoDateOrNull(endIso)
  if (start && target < start) return false
  if (end && target > end) return false
  return Boolean(start || end)
}

export type ParentCbaMatchConfidence = 'explicit' | 'employer' | 'title' | 'none'

export interface ParentCbaMatchResult<T extends MasterContractSummaryRef = MasterContractSummaryRef> {
  matched: T | null
  confidence: ParentCbaMatchConfidence
}

/**
 * Matches a rate sheet to its Parent Master CBA (`master_contracts`) via:
 * 1. Explicit `parent_contract_id` (highest priority)
 * 2. Employer ID (`employer_id`), preferring active term overlap / title similarity if multiple CBAs exist
 * 3. Unambiguous title / detected employer name token similarity
 */
export function matchMasterContract<T extends MasterContractSummaryRef>(params: {
  masterContracts: T[]
  explicitParentContractId?: string | number | null
  matchedEmployerId?: string | null
  detectedEmployerName?: string | null
  contractName?: string | null
  effectiveStartDate?: string | null
}): ParentCbaMatchResult<T> {
  const list = Array.isArray(params.masterContracts) ? params.masterContracts : []
  if (list.length === 0) return { matched: null, confidence: 'none' }

  if (params.explicitParentContractId != null && String(params.explicitParentContractId).trim()) {
    const explicitHit = list.find(
      (mc) => String(mc.id) === String(params.explicitParentContractId).trim()
    )
    if (explicitHit) return { matched: explicitHit, confidence: 'explicit' }
  }

  // Exclude test CBAs from automatic employer/title matching
  const candidates = list.filter((mc) => !mc.is_test && !/^zz/i.test(String(mc.title || '').trim()))
  if (candidates.length === 0) return { matched: null, confidence: 'none' }

  const queryTitleTokens = normalizeCbaMatchTokens(params.contractName)
  const queryEmpTokens = normalizeCbaMatchTokens(params.detectedEmployerName)
  const combinedQueryTokens = Array.from(new Set([...queryTitleTokens, ...queryEmpTokens]))

  const titleOverlapScore = (mc: T): number => {
    const mcTokens = normalizeCbaMatchTokens(mc.title)
    if (mcTokens.length === 0 || combinedQueryTokens.length === 0) return 0
    const mcNorm = mcTokens.join(' ')
    const qTitleNorm = queryTitleTokens.join(' ')
    const qEmpNorm = queryEmpTokens.join(' ')

    if (qTitleNorm && (mcNorm === qTitleNorm || (mcNorm.length >= 4 && ` ${qTitleNorm} `.includes(` ${mcNorm} `)))) {
      return 0.96
    }
    if (qEmpNorm && mcNorm.length >= 4 && (` ${mcNorm} `.includes(` ${qEmpNorm} `) || ` ${qEmpNorm} `.includes(` ${mcNorm} `))) {
      return 0.9
    }

    const mcSet = new Set(mcTokens)
    const overlap = combinedQueryTokens.filter((t) => mcSet.has(t)).length
    if (overlap === 0) return 0
    const minLen = Math.min(mcTokens.length, combinedQueryTokens.length)
    const unionLen = new Set([...mcTokens, ...combinedQueryTokens]).size
    const containment = overlap / minLen
    const jaccard = overlap / unionLen
    if ((containment >= 0.75 && jaccard >= 0.45) || (overlap >= 2 && containment >= 0.65 && jaccard >= 0.45)) {
      return 0.78 + jaccard * 0.16
    }
    return 0
  }

  // Priority 2: Direct employer_id match
  if (params.matchedEmployerId) {
    const empMatches = candidates.filter(
      (mc) => mc.employer_id && String(mc.employer_id) === String(params.matchedEmployerId)
    )
    if (empMatches.length === 1) {
      return { matched: empMatches[0], confidence: 'employer' }
    }
    if (empMatches.length > 1) {
      const ranked = [...empMatches].sort((a, b) => {
        const aInRange = dateWithinRange(
          params.effectiveStartDate,
          a.contract_start_date,
          a.contract_end_date
        )
          ? 1
          : 0
        const bInRange = dateWithinRange(
          params.effectiveStartDate,
          b.contract_start_date,
          b.contract_end_date
        )
          ? 1
          : 0
        if (bInRange !== aInRange) return bInRange - aInRange
        const scoreDiff = titleOverlapScore(b) - titleOverlapScore(a)
        if (Math.abs(scoreDiff) > 0.01) return scoreDiff
        return String(b.contract_end_date || '').localeCompare(String(a.contract_end_date || ''))
      })
      return { matched: ranked[0], confidence: 'employer' }
    }
  }

  // Priority 3: Title / employer-name similarity
  if (combinedQueryTokens.length > 0) {
    const scored = candidates
      .map((mc) => ({
        mc,
        score: titleOverlapScore(mc),
        inRange: dateWithinRange(
          params.effectiveStartDate,
          mc.contract_start_date,
          mc.contract_end_date
        )
          ? 1
          : 0,
      }))
      .filter((x) => x.score >= 0.82)
      .sort((a, b) => b.score - a.score || b.inRange - a.inRange)

    if (scored.length === 1) {
      return { matched: scored[0].mc, confidence: 'title' }
    }
    if (scored.length > 1) {
      const [top, runnerUp] = scored
      if (top.score - runnerUp.score >= 0.06 || top.inRange > runnerUp.inRange) {
        return { matched: top.mc, confidence: 'title' }
      }
    }
  }

  return { matched: null, confidence: 'none' }
}

/**
 * Finds the matching scheduled COLA entry from a linked Parent CBA for a rate sheet's
 * effective start date (falling back to a 4-digit year in contract_name or end date).
 */
export function findScheduledColaForRateSheet(
  parentCba: MasterContractSummaryRef | null | undefined,
  params: {
    contract_start_date?: string | null
    contract_end_date?: string | null
    contract_name?: string | null
  }
): AnnualWageIncrease | null {
  if (!parentCba) return null
  const increases = normalizeAnnualIncreases(parentCba.annual_increases_json)
  if (increases.length === 0) return null

  if (params.contract_start_date) {
    const byStart = findMatchingAnnualIncrease(increases, params.contract_start_date)
    if (byStart) return byStart
  }

  const nameYear = String(params.contract_name || '').match(/\b(20\d{2})\b/)?.[1]
  if (nameYear) {
    const byNameYear = findMatchingAnnualIncrease(increases, `${nameYear}-01-01`)
    if (byNameYear) return byNameYear
  }

  if (params.contract_end_date) {
    const byEnd = findMatchingAnnualIncrease(increases, params.contract_end_date)
    if (byEnd) return byEnd
  }

  return null
}

export interface RateSheetSeedableDraft {
  employer_id?: string | null
  parent_contract_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  min_call_hours?: number | null
  meal_penalty_trigger_hours?: number | null
  turnaround_window_hours?: number | null
  vac_plan_rate?: number | string | null
  flex_plan_rate?: number | string | null
  ret_plan_rate?: number | string | null
  training_fund_rate?: number | string | null
  dues_rate?: number | string | null
  rules_json?: Record<string, unknown> | unknown | null
  parsing_rules?: Record<string, unknown> | unknown | null
  _isDefaultDates?: boolean
  _seededFromParentCbaId?: string | null
  _seededFieldKeys?: string[]
  _seededRuleKeys?: string[]
  _explicitRuleKeys?: string[]
}

/**
 * Seeds a rate sheet draft with initial baseline rules, benefit percentages, employer_id,
 * and term dates from a selected Parent CBA while letting explicitly parsed/edited values win.
 */
export function applyParentCbaSeedToDraft<T extends RateSheetSeedableDraft>(
  sheet: T,
  parentCba: MasterContractSummaryRef | null | undefined
): { nextSheet: T; seededLabels: string[] } {
  if (!parentCba) {
    return {
      nextSheet: {
        ...sheet,
        parent_contract_id: null,
        _seededFromParentCbaId: null,
        _seededFieldKeys: [],
        _seededRuleKeys: [],
      },
      seededLabels: [],
    }
  }

  const defaults = extractParentCbaDefaults(parentCba)
  const prevSeededFields = new Set(sheet._seededFieldKeys || [])
  const prevSeededRules = new Set(sheet._seededRuleKeys || [])
  const explicitRules = new Set(sheet._explicitRuleKeys || [])

  const existingRulesRaw = isPlainObject(sheet.rules_json)
    ? sheet.rules_json
    : isPlainObject(sheet.parsing_rules)
      ? sheet.parsing_rules
      : {}

  // Retain all rules that were NOT merely auto-seeded by a previously selected Parent CBA
  const retainedRules: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(existingRulesRaw)) {
    if (explicitRules.has(k) || !prevSeededRules.has(k)) {
      retainedRules[k] = v
    }
  }

  const nextRules: Record<string, unknown> = { ...retainedRules }
  const nextSeededRuleKeys: string[] = []
  for (const [k, v] of Object.entries(defaults.rules)) {
    if (!Object.prototype.hasOwnProperty.call(retainedRules, k)) {
      nextRules[k] = v
      nextSeededRuleKeys.push(k)
    }
  }

  const nextSeededFieldKeys: string[] = []
  const seededLabels: string[] = []
  if (nextSeededRuleKeys.length > 0) {
    seededLabels.push(`${nextSeededRuleKeys.length} rule${nextSeededRuleKeys.length === 1 ? '' : 's'}`)
  }

  const nextPatch: Partial<RateSheetSeedableDraft> = {
    parent_contract_id: String(parentCba.id),
    rules_json: nextRules,
    parsing_rules: nextRules,
  }

  // Min call / meal / turnaround top-level mirrors
  const canSeedField = (fieldKey: string, currentVal: unknown, isEmptyOrDefault: boolean) =>
    isEmptyOrDefault || prevSeededFields.has(fieldKey)

  if (
    defaults.min_call_hours != null &&
    canSeedField(
      'min_call_hours',
      sheet.min_call_hours,
      sheet.min_call_hours == null || !explicitRules.has('min_call_hours')
    )
  ) {
    if (
      sheet.min_call_hours == null ||
      prevSeededFields.has('min_call_hours') ||
      !Object.prototype.hasOwnProperty.call(retainedRules, 'min_call_hours')
    ) {
      nextPatch.min_call_hours = defaults.min_call_hours
      nextSeededFieldKeys.push('min_call_hours')
    }
  }

  if (
    defaults.meal_penalty_trigger_hours != null &&
    (sheet.meal_penalty_trigger_hours == null ||
      prevSeededFields.has('meal_penalty_trigger_hours') ||
      !Object.prototype.hasOwnProperty.call(retainedRules, 'meal_penalty_after_hours'))
  ) {
    nextPatch.meal_penalty_trigger_hours = defaults.meal_penalty_trigger_hours
    nextSeededFieldKeys.push('meal_penalty_trigger_hours')
  }

  if (
    defaults.turnaround_window_hours != null &&
    (sheet.turnaround_window_hours == null ||
      prevSeededFields.has('turnaround_window_hours') ||
      !Object.prototype.hasOwnProperty.call(retainedRules, 'turnaround_hours'))
  ) {
    nextPatch.turnaround_window_hours = defaults.turnaround_window_hours
    nextSeededFieldKeys.push('turnaround_window_hours')
  }

  // Benefit percentages (Vac, Flex, 401k, Training, Dues)
  const seededBenefitCount: string[] = []
  for (const field of Object.keys(BENEFIT_KEY_ALIASES) as BenefitRateFieldKey[]) {
    const parentVal = defaults.benefits[field]
    if (parentVal == null) continue
    const curVal = sheet[field]
    const isUnset =
      curVal === null || curVal === undefined || curVal === '' || Number(curVal) <= 0
    if (canSeedField(field, curVal, isUnset)) {
      nextPatch[field] = parentVal
      nextSeededFieldKeys.push(field)
      seededBenefitCount.push(field)
    }
  }
  if (seededBenefitCount.length > 0) {
    seededLabels.push(
      `${seededBenefitCount.length} benefit rate${seededBenefitCount.length === 1 ? '' : 's'}`
    )
  }

  // Employer ID
  if (
    defaults.employer_id &&
    canSeedField('employer_id', sheet.employer_id, !sheet.employer_id)
  ) {
    nextPatch.employer_id = defaults.employer_id
    nextSeededFieldKeys.push('employer_id')
    seededLabels.push('employer')
  }

  // Parent CBA term dates (seed if empty, still default draft dates, or previously seeded from another CBA)
  let seededDates = false
  if (
    defaults.contract_start_date &&
    canSeedField(
      'contract_start_date',
      sheet.contract_start_date,
      !sheet.contract_start_date || Boolean(sheet._isDefaultDates)
    )
  ) {
    nextPatch.contract_start_date = defaults.contract_start_date
    nextSeededFieldKeys.push('contract_start_date')
    seededDates = true
  }
  if (
    defaults.contract_end_date &&
    canSeedField(
      'contract_end_date',
      sheet.contract_end_date,
      !sheet.contract_end_date || Boolean(sheet._isDefaultDates)
    )
  ) {
    nextPatch.contract_end_date = defaults.contract_end_date
    nextSeededFieldKeys.push('contract_end_date')
    seededDates = true
  }
  if (seededDates) {
    nextPatch._isDefaultDates = false
    seededLabels.push('CBA term dates')
  }

  return {
    nextSheet: {
      ...sheet,
      ...nextPatch,
      _seededFromParentCbaId: String(parentCba.id),
      _seededFieldKeys: nextSeededFieldKeys,
      _seededRuleKeys: nextSeededRuleKeys,
    },
    seededLabels,
  }
}

export function daysUntilContractExpiry(endDate?: string | null): number | null {
  if (!endDate) return null
  const t = new Date(`${String(endDate).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(t.getTime())) return null
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  return Math.round((t.getTime() - now.getTime()) / 86400000)
}

export function formatClauseCitation(clause: Pick<ContractClause, 'article' | 'section' | 'heading' | 'page'>): string {
  const parts = [clause.article]
  if (clause.section) parts.push(clause.section)
  const pageSuffix = clause.page && clause.page > 0 ? ` (p. ${clause.page})` : ''
  const ref = `${parts.filter(Boolean).join(', ')}${pageSuffix}`
  return clause.heading && clause.heading.toLowerCase() !== parts.filter(Boolean).join(', ').toLowerCase()
    ? `${ref} — ${clause.heading}`
    : ref
}

const QUESTION_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'what',
  'when',
  'does',
  'this',
  'that',
  'from',
  'have',
  'about',
  'under',
  'contract',
  'cba',
  'rate',
  'sheet',
  'how',
  'many',
  'much',
  'are',
  'our',
  'can',
  'get',
  'pay',
  'paid',
  'work',
  'hours',
  'hour',
])

const SYNONYM_MAP: Record<string, string[]> = {
  meal: ['meal', 'meals', 'lunch', 'dinner', 'break', 'breaks', 'penalty', 'penalties', 'mp', 'walk-away', 'walkaway'],
  turnaround: ['turnaround', 'rest', 'rest period', 'between shifts', 'between calls', 'invaded', 'invasion', 'short turnaround'],
  overtime: ['overtime', 'ot', '1.5', '1.5x', 'time and a half', 'time and one-half', 'time and one half', 'eighth', 'after 8', 'over 8', '40 hours', 'weekly'],
  double: ['double', 'double time', 'double-time', 'dt', '2x', '2.0x', 'midnight', 'overnight', 'after 12', 'over 12', 'seventh', '7th'],
  holiday: ['holiday', 'holidays', 'hdr', 'hdt', '2.5', '2.5x', 'triple', 'christmas', 'thanksgiving', 'memorial', 'labor day', 'new year', 'independence'],
  minimum: ['minimum', 'minimums', 'min', 'four', '4-hour', 'call', 'cancel', 'cancellation', 'cancelled', 'canceled', 'notice'],
  sixth: [
    'sixth',
    '6th',
    'six',
    '6',
    'sixth day',
    '6th day',
    'sixth consecutive',
    '6th consecutive',
    'consecutive',
    'consecutive day',
    'consecutive days',
    'consecutive workday',
    'consecutive workdays',
    'workweek',
    'work week',
    'saturday',
    'sunday',
    'seventh',
    '7th',
    'seven',
    '7',
    'seventh day',
    '7th day',
    'seventh consecutive',
    '7th consecutive',
    'days in a row',
    'days straight',
  ],
  show: ['show', 'show call', 'performance', 'curtain', 'extended', 'dress rehearsal'],
  steward: ['steward', 'jurisdiction', 'grievance', 'discipline', 'safety', 'crew chief', 'department head'],
  benefits: ['vacation', 'vac', 'pto', 'flex', 'health', 'welfare', 'h&w', '401k', '401(k)', 'pension', 'annuity', 'retirement', 'dues', 'training', 'fringe', 'benefits'],
  cola: ['cola', 'increase', 'increases', 'raise', 'wage increase', 'general wage', 'cpi', 'annual'],
}

export function expandQueryTokens(question: string): string[] {
  const cleanLower = String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9.\s/-]/g, ' ')
  const base = cleanLower
    .split(/\s+/)
    .filter((w) => (w.length >= 2 || /^[1-9]$/.test(w)) && !QUESTION_STOP_WORDS.has(w))
  const expanded = new Set<string>(base)
  for (const tok of base) {
    for (const group of Object.values(SYNONYM_MAP)) {
      if (
        group.some(
          (g) =>
            g === tok ||
            (tok.length >= 3 && g.includes(tok)) ||
            (g.length >= 3 && tok.includes(g))
        )
      ) {
        group.forEach((g) => expanded.add(g))
      }
    }
  }
  return Array.from(expanded)
}

export interface RawContractPage {
  page: number | null
  text: string
}

export interface RawTextMatch {
  page: number | null
  headingHint: string
  score: number
  matchedTerms: string[]
  text: string
}

/**
 * Parses `master_contracts.raw_text` into page-indexed blocks supporting both
 * `[Page X]` and legacy `--- PAGE X ---` markers.
 */
export function parseRawTextPages(rawText?: string | null): RawContractPage[] {
  const clean = String(rawText || '').replace(/\r\n/g, '\n').trim()
  if (!clean) return []

  const markerRe = /^(?:\[Page\s+(\d+)\]|---\s*PAGE\s+(\d+)\s*---)\s*$/gim
  const matches = Array.from(clean.matchAll(markerRe))
  if (matches.length === 0) {
    return [{ page: 1, text: clean }]
  }

  const pages: RawContractPage[] = []
  // Capture any preamble before first page marker
  if ((matches[0].index ?? 0) > 0) {
    const pre = clean.slice(0, matches[0].index).trim()
    if (pre) pages.push({ page: 1, text: pre })
  }

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const pageNum = Number(m[1] || m[2])
    const start = (m.index ?? 0) + m[0].length
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? clean.length) : clean.length
    const body = clean.slice(start, end).trim()
    if (body) {
      pages.push({
        page: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : i + 1,
        text: body,
      })
    }
  }
  return pages
}

function extractHeadingHint(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const headingLine = lines.find((l) =>
    /^(?:ARTICLE|SECTION|CLAUSE|APPENDIX|EXHIBIT|SCHEDULE|SIDE\s+LETTER)\s+[A-Z0-9IVXLCDM.\-]+/i.test(l)
  )
  return (headingLine || lines[0] || 'CBA Text').slice(0, 110)
}

/**
 * Searches full untruncated `raw_text` using synonym expansion (e.g. 6th/sixth, 7th/seventh,
 * consecutive, turnaround, meal) and returns the highest-scoring pages/sections with exact
 * page numbers and nearby Article/Section heading hints.
 */
export function searchRawContractText(
  rawText: string | null | undefined,
  question: string,
  maxMatches = 16
): RawTextMatch[] {
  const pages = parseRawTextPages(rawText)
  if (pages.length === 0) return []

  const expandedTokens = expandQueryTokens(question)
  if (expandedTokens.length === 0) return []

  const rawQuestionTokens = String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => (w.length >= 2 || /^[1-9]$/.test(w)) && !QUESTION_STOP_WORDS.has(w))
  const exactTokenSet = new Set(rawQuestionTokens)

  const segments: Array<{ page: number | null; headingHint: string; text: string }> = []
  for (const p of pages) {
    if (p.text.length <= 3600) {
      segments.push({ page: p.page, headingHint: extractHeadingHint(p.text), text: p.text })
      continue
    }
    // Split oversized pages into overlapping ~2400-char windows preserving paragraph boundaries
    const paragraphs = p.text.split(/\n{2,}/)
    let cur = ''
    let lastHeading = extractHeadingHint(p.text)
    for (const para of paragraphs) {
      const maybeHeading = extractHeadingHint(para)
      if (/^(?:ARTICLE|SECTION|CLAUSE|APPENDIX|EXHIBIT|SCHEDULE|SIDE\s+LETTER)\s+/i.test(maybeHeading)) {
        lastHeading = maybeHeading
      }
      if (cur.length + para.length + 2 > 2600 && cur.length > 0) {
        segments.push({ page: p.page, headingHint: lastHeading, text: cur.trim() })
        cur = para
      } else {
        cur = cur ? `${cur}\n\n${para}` : para
      }
    }
    if (cur.trim()) {
      segments.push({ page: p.page, headingHint: lastHeading, text: cur.trim() })
    }
  }

  const scored: RawTextMatch[] = []
  for (const seg of segments) {
    const lower = seg.text.toLowerCase()
    let score = 0
    const matchedTerms: string[] = []

    for (const term of expandedTokens) {
      if (!term) continue
      // Avoid noisy single-digit matches unless paired with day/consecutive context
      if (/^[1-9]$/.test(term)) {
        const dayRe = new RegExp(`\\b${term}(?:st|nd|rd|th)?\\s+(?:consecutive\\s+)?(?:day|workday|days)\\b`, 'i')
        if (dayRe.test(lower)) {
          score += 6
          matchedTerms.push(`${term} day`)
        }
        continue
      }
      const isPhrase = term.includes(' ')
      const hit = isPhrase
        ? lower.includes(term)
        : new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(lower)
      if (hit) {
        score += exactTokenSet.has(term) ? 5 : isPhrase ? 4 : 2
        matchedTerms.push(term)
      }
    }

    if (score > 0) {
      scored.push({
        page: seg.page,
        headingHint: seg.headingHint,
        score,
        matchedTerms: Array.from(new Set(matchedTerms)).slice(0, 8),
        text: seg.text,
      })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || (a.page ?? 9999) - (b.page ?? 9999))
    .slice(0, maxMatches)
}

export function scoreClauseRelevance(clause: ContractClause, question: string): number {
  const tokens = expandQueryTokens(question)
  if (tokens.length === 0) return 0
  const headingLower = `${clause.article} ${clause.section || ''} ${clause.heading} ${clause.category || ''}`.toLowerCase()
  const textLower = String(clause.text || '').toLowerCase()
  let score = 0
  for (const tok of tokens) {
    if (/^[1-9]$/.test(tok)) continue
    if (headingLower.includes(tok)) score += 4
    if (textLower.includes(tok)) score += 2
  }
  return score
}

export function selectRelevantClauses(
  clauses: ContractClause[],
  question: string,
  maxClauses = 12
): ContractClause[] {
  if (!Array.isArray(clauses) || clauses.length === 0) return []
  const scored = clauses.map((c, idx) => ({
    clause: c,
    score: scoreClauseRelevance(c, question),
    idx,
  }))
  const hits = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.idx - b.idx)
  if (hits.length > 0) return hits.slice(0, maxClauses).map((h) => h.clause)
  return clauses.slice(0, maxClauses)
}

/**
 * Deterministic fallback when AI API is unavailable: returns matched clauses, full raw_text hits,
 * and rules_json summary with exact Article/Section and Page citations.
 */
export function buildLocalCitedFallbackAnswer(params: {
  question: string
  clauses: ContractClause[]
  rawText?: string | null
  rulesJson?: Record<string, unknown> | null
  contractTitle?: string
}): { answer: string; citations: ContractCitation[] } {
  const { question, clauses, rawText, rulesJson, contractTitle } = params
  const top = selectRelevantClauses(clauses, question, 4)
  const rawHits = searchRawContractText(rawText, question, 3)

  const citations: ContractCitation[] = top.map((c) => ({
    article: c.article,
    section: c.section,
    heading: c.heading,
    ...(c.page ? { page: c.page } : {}),
    excerpt: c.text.slice(0, 260),
  }))

  for (const rh of rawHits) {
    const dup = citations.some((c) => c.page && rh.page && c.page === rh.page)
    if (!dup) {
      citations.push({
        article: rh.page ? `Page ${rh.page}` : 'CBA Full Text',
        heading: rh.headingHint,
        ...(rh.page ? { page: rh.page } : {}),
        excerpt: rh.text.slice(0, 260),
      })
    }
  }

  const ruleNotes: string[] = []
  if (rulesJson && typeof rulesJson === 'object') {
    if (rulesJson.min_call_hours) ruleNotes.push(`Min call: ${String(rulesJson.min_call_hours)}h`)
    if (rulesJson.daily_ot_after_hours) ruleNotes.push(`Daily OT after: ${String(rulesJson.daily_ot_after_hours)}h`)
    if (rulesJson.weekly_ot_after_hours) ruleNotes.push(`Weekly OT after: ${String(rulesJson.weekly_ot_after_hours)}h`)
    if (rulesJson.daily_dt_after_hours) ruleNotes.push(`Daily DT after: ${String(rulesJson.daily_dt_after_hours)}h`)
    if (rulesJson.meal_penalty_after_hours) ruleNotes.push(`Meal window: ${String(rulesJson.meal_penalty_after_hours)}h`)
    if (rulesJson.turnaround_hours) ruleNotes.push(`Turnaround: ${String(rulesJson.turnaround_hours)}h`)
    if (rulesJson.overnight_dt_start && rulesJson.overnight_dt_end) {
      ruleNotes.push(`Overnight DT: ${String(rulesJson.overnight_dt_start)}–${String(rulesJson.overnight_dt_end)}`)
    }
  }

  if (citations.length === 0) {
    return {
      answer:
        ruleNotes.length > 0
          ? `No matching clauses or raw text passages were found in ${contractTitle || 'this CBA'}. Configured Rate Sheet rules_json: ${ruleNotes.join(' • ')}.`
          : `No matching CBA clauses, raw text, or structured rules were found for "${question}". Upload or link a Parent CBA in Admin -> Master CBAs.`,
      citations: [],
    }
  }

  const lines = citations.slice(0, 4).map(
    (c) => `• [${formatClauseCitation(c)}]: ${c.excerpt.slice(0, 240)}${c.excerpt.length >= 240 ? '…' : ''}`
  )
  const summary = [
    `Relevant provisions from ${contractTitle || 'Linked CBA'}:`,
    ...lines,
    ...(ruleNotes.length ? [`Rate Sheet rules_json: ${ruleNotes.join(' • ')}`] : []),
  ].join('\n')

  return { answer: summary, citations: citations.slice(0, 6) }
}

export interface DuplicateMasterContractMatch {
  contract: MasterContractRecord
  reason: string
}

const DUPLICATE_TITLE_BOILERPLATE = new Set([
  'collective',
  'bargaining',
  'agreement',
  'between',
  'and',
  'the',
  'for',
  'of',
  'with',
  'by',
  'at',
  'in',
  'to',
  'iatse',
  'local',
  'union',
  'cba',
  'master',
  'contract',
  'executed',
  'signed',
  'final',
  'copy',
  'pdf',
  'inc',
  'llc',
  'corp',
  'ltd',
  'co',
  'company',
])

export function extractDistinctiveTitleTokens(raw?: string | null): Set<string> {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/\blocal\s*(?:no\.?\s*|#\s*)?\d+\b/gi, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b\d{2}\s*[-–/]\s*\d{2}\b/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')

  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !DUPLICATE_TITLE_BOILERPLATE.has(t))

  return new Set(tokens)
}

export function computeTitleJaccardSimilarity(
  titleA?: string | null,
  titleB?: string | null
): number {
  const setA = extractDistinctiveTitleTokens(titleA)
  const setB = extractDistinctiveTitleTokens(titleB)
  if (setA.size === 0 || setB.size === 0) return 0

  let intersection = 0
  for (const tok of setA) {
    if (setB.has(tok)) intersection++
  }
  const union = setA.size + setB.size - intersection
  return union > 0 ? intersection / union : 0
}

/**
 * Checks whether a candidate new Master CBA duplicates an existing Master CBA on:
 * a) Exact normalized title (`title.trim().toLowerCase()`), OR
 * b) Same `employer_id` + same `contract_start_date` and `contract_end_date`
 *    ONLY when the normalized contract titles also overlap significantly
 *    (Jaccard token similarity >= 0.6 after stripping boilerplate), OR
 * c) Same `pdf_file_name` (when dates match or are empty).
 */
export function findDuplicateMasterContract(
  existingContracts: MasterContractRecord[],
  candidate: {
    titles: Array<string | null | undefined>
    employerId?: string | null
    startDate?: string | null
    endDate?: string | null
    pdfFileName?: string | null
  }
): DuplicateMasterContractMatch | null {
  const normalizedTitles = Array.from(
    new Set(
      candidate.titles
        .map((t) => String(t || '').trim().toLowerCase())
        .filter(Boolean)
    )
  )
  const normalizedEmployerId = String(candidate.employerId || '').trim() || null
  const startDate = parseIsoDateOrNull(candidate.startDate)
  const endDate = parseIsoDateOrNull(candidate.endDate)
  const candidatePdfName = String(candidate.pdfFileName || '').trim().toLowerCase()

  for (const existing of existingContracts) {
    const existingTitle = String(existing.title || '').trim().toLowerCase()
    const existingEmpId = String(existing.employer_id || '').trim() || null
    const existingStart = parseIsoDateOrNull(existing.contract_start_date)
    const existingEnd = parseIsoDateOrNull(existing.contract_end_date)
    const existingPdfName = String(existing.pdf_file_name || '').trim().toLowerCase()

    if (existingTitle && normalizedTitles.includes(existingTitle)) {
      return { contract: existing, reason: 'identical title' }
    }

    if (
      normalizedEmployerId &&
      startDate &&
      endDate &&
      existingEmpId === normalizedEmployerId &&
      existingStart === startDate &&
      existingEnd === endDate
    ) {
      const hasSignificantTitleOverlap = candidate.titles.some(
        (t) => computeTitleJaccardSimilarity(t, existing.title) >= 0.6
      )
      if (hasSignificantTitleOverlap) {
        return {
          contract: existing,
          reason: 'same employer, contract term dates, and matching title',
        }
      }
    }

    const datesMatchOrEmpty =
      (!startDate || !existingStart || existingStart === startDate) &&
      (!endDate || !existingEnd || existingEnd === endDate)
    if (
      candidatePdfName &&
      existingPdfName &&
      candidatePdfName === existingPdfName &&
      datesMatchOrEmpty
    ) {
      return {
        contract: existing,
        reason: `same PDF filename "${existing.pdf_file_name}"`,
      }
    }
  }

  return null
}

/**
 * Attaches newly parsed draft clauses, baseline rules, annual COLA schedule, notes, raw text,
 * dates, employer, and staged PDF filename onto an existing Master CBA record so saving updates
 * the existing row instead of creating a duplicate.
 */
export function mergeParsedDraftIntoExistingContract(
  existing: MasterContractRecord,
  draft: MasterContractRecord,
  stagedPdfFileName?: string | null
): MasterContractRecord {
  const nonEmptyDraftRules = Object.fromEntries(
    Object.entries(draft.default_rules_json || {}).filter(
      ([, v]) => v !== null && v !== undefined && v !== ''
    )
  ) as ExtractedContractRules

  const draftClauses = normalizeClauses(draft.clauses_json)
  const draftIncreases = normalizeAnnualIncreases(draft.annual_increases_json)

  return {
    ...existing,
    employer_id: draft.employer_id || existing.employer_id || null,
    contract_start_date:
      parseIsoDateOrNull(draft.contract_start_date) || existing.contract_start_date || null,
    contract_end_date:
      parseIsoDateOrNull(draft.contract_end_date) || existing.contract_end_date || null,
    clauses_json: draftClauses.length > 0 ? draftClauses : existing.clauses_json,
    annual_increases_json:
      draftIncreases.length > 0 ? draftIncreases : existing.annual_increases_json || [],
    default_rules_json: {
      ...(existing.default_rules_json || {}),
      ...nonEmptyDraftRules,
    },
    notes: String(draft.notes || '').trim() ? draft.notes : existing.notes || '',
    raw_text: String(draft.raw_text || '').trim() ? draft.raw_text : existing.raw_text || null,
    pdf_file_name:
      stagedPdfFileName || draft.pdf_file_name || existing.pdf_file_name || null,
  }
}
