import type { ExtractedContractRules } from '@/lib/rateSheetRules'

export interface PayrollMultipliers {
  otMultiplier?: number
  dtMultiplier?: number
  hdtMultiplier?: number
}

export type CustomBenefitCalcMode = 'pct_gross' | 'pct_st' | 'flat_per_hr' | 'flat_per_call'

export interface CustomBenefitDefinition {
  id: string
  name: string
  calcMode: CustomBenefitCalcMode
  rate: number
  taxable?: boolean
  active?: boolean
}

export interface CustomBenefitResult {
  id: string
  name: string
  calcMode: CustomBenefitCalcMode
  amount: number
  taxable: boolean
}

export interface PayrollBenefitPlan {
  vacPlanRate?: number | null
  flexPlanRate?: number | null
  retPlanRate?: number | null
  trainingFundRate?: number | null
  duesRate?: number | null
  customBenefits?: CustomBenefitDefinition[] | null
}

export interface PayrollShiftInput {
  cRate: number
  showCallRate?: number
  stHours?: number
  otHours?: number
  dtHours?: number
  /** Meal count tracker (# Meals) — informational only; excluded from CSubTotal math (separate from paid mpHours). */
  meals?: number | null
  hdtHours?: number
  mpHours?: number
  recPremHours?: number
  recSpecRate?: number
  numShowCalls?: number
  numExtShows?: number
  showCallSpecAmount?: number
  spSho1Hours?: number
  spSho1Rate?: number
  spSho2Hours?: number
  spSho2Rate?: number
  taRate1?: number
  taRate1Hours?: number
  taRateSpec?: number
  specialRate?: number
  specialRateHours?: number
  specialRate2?: number
  specialRate2Hours?: number
}

export interface PayrollBreakdown {
  cRate: number
  OT_RATE: number
  DT_RATE: number
  HDT_RATE: number
  HrsSubToT: number
  MP_TOT: number
  REC_TOT: number
  ShCallSubToT: number
  TA_SubToT: number
  SPEC_R_TOT: number
  CSubTotal: number
  VacTot: number
  Gross: number
  Flex: number
  Ret401k: number
  TrainingFund: number
  Dues: number
  customBenefits: CustomBenefitResult[]
  CustomBenefitsTotal: number
}

/**
 * Normalizes rate percentages: accepts either decimals (0.10) or whole percents (10 -> 0.10).
 */
export function normalizePlanRate(rate?: number | null): number {
  const n = Number(rate || 0)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 1 ? n / 100 : n
}

/**
 * MS Access parity formula: `Int(-100 * (cRate * 1.5) * 1) / -100`
 * In VBA, `Int(x)` is floor toward -Infinity, so for positive dollar amounts this rounds
 * fractional cents strictly UP to the next cent (e.g. $38.41 * 1.5 = $57.615 -> $57.62),
 * while avoiding IEEE-754 binary noise on exact cents (e.g. $20.02 * 1.5 = $30.03).
 */
export function calcAccessOtRate(cRate: number, otMultiplier = 1.5): number {
  const scaled = Number((-100 * (Number(cRate || 0) * otMultiplier) * 1).toFixed(8))
  const result = Math.floor(scaled) / -100
  return Object.is(result, -0) ? 0 : result
}

export function calcDtRate(cRate: number, dtMultiplier = 2): number {
  return Number((Number(cRate || 0) * dtMultiplier).toFixed(6))
}

export function calcHdtRate(cRate: number, hdtMultiplier = 2.5): number {
  return Number((Number(cRate || 0) * hdtMultiplier).toFixed(6))
}

export function roundCurrency(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100
}

/**
 * Applies an optional annual COLA percentage bump to a dollar rate (rounded to nearest cent).
 * Example: applyColaBump(40.00, 3.5) -> 41.40.
 */
export function applyColaBump(rate: number, colaPct: number): number {
  const base = Number(rate || 0)
  const pct = Number(colaPct || 0)
  if (!Number.isFinite(base) || base <= 0) return 0
  if (!Number.isFinite(pct) || pct === 0) return roundCurrency(base)
  return roundCurrency(base * (1 + pct / 100))
}

/**
 * Merges Admin Global default rules (org_settings.default_rules_json) with
 * contract-level overrides (contracts.rules_json with fallback to legacy parsing_rules).
 */
export function resolveContractRules<T extends Record<string, unknown> = ExtractedContractRules>(
  contractRulesJson?: Record<string, unknown> | null,
  legacyParsingRules?: Record<string, unknown> | null,
  orgDefaultRulesJson?: Record<string, unknown> | null
): T {
  const defaults = orgDefaultRulesJson && typeof orgDefaultRulesJson === 'object' ? orgDefaultRulesJson : {}
  const legacy = legacyParsingRules && typeof legacyParsingRules === 'object' ? legacyParsingRules : {}
  const rules = contractRulesJson && typeof contractRulesJson === 'object' ? contractRulesJson : {}
  return {
    ...defaults,
    ...legacy,
    ...rules,
  } as T
}

/**
 * Computes custom configurable benefit funds (% Gross, % Straight-Time, Flat $/Hr, Flat $/Call).
 */
export function calculateCustomBenefits(
  input: PayrollShiftInput,
  gross: number,
  definitions?: CustomBenefitDefinition[] | null
): { items: CustomBenefitResult[]; total: number } {
  if (!Array.isArray(definitions) || definitions.length === 0) {
    return { items: [], total: 0 }
  }

  const cRate = Number(input.cRate || 0)
  const stHours = Number(input.stHours || 0)
  const totalWorkedHours =
    stHours + Number(input.otHours || 0) + Number(input.dtHours || 0) + Number(input.hdtHours || 0)
  const stPay = stHours * cRate
  const callCount =
    Number(input.numShowCalls || 0) > 0
      ? Number(input.numShowCalls || 0)
      : totalWorkedHours > 0
        ? 1
        : 0

  const items: CustomBenefitResult[] = []
  let total = 0

  for (const def of definitions) {
    if (!def || def.active === false) continue
    const rate = Number(def.rate || 0)
    if (!Number.isFinite(rate) || rate <= 0) continue

    let amount = 0
    switch (def.calcMode) {
      case 'pct_gross':
        amount = gross * normalizePlanRate(rate)
        break
      case 'pct_st':
        amount = stPay * normalizePlanRate(rate)
        break
      case 'flat_per_hr':
        amount = totalWorkedHours * rate
        break
      case 'flat_per_call':
        amount = callCount * rate
        break
      default:
        amount = 0
    }

    total += amount
    items.push({
      id: def.id,
      name: def.name,
      calcMode: def.calcMode,
      amount,
      taxable: Boolean(def.taxable),
    })
  }

  return { items, total }
}

/**
 * Computes full Access-ported shift payroll breakdown using configurable contract
 * benefit rates, custom benefit funds, and overtime multipliers (zero hardcoded union/CBA constants).
 */
export function calculateShiftPayroll(
  input: PayrollShiftInput,
  plan: PayrollBenefitPlan = {},
  multipliers: PayrollMultipliers = {}
): PayrollBreakdown {
  const cRate = Number(input.cRate || 0)
  const otMult = multipliers.otMultiplier ?? 1.5
  const dtMult = multipliers.dtMultiplier ?? 2
  const hdtMult = multipliers.hdtMultiplier ?? 2.5

  const OT_RATE = calcAccessOtRate(cRate, otMult)
  const DT_RATE = calcDtRate(cRate, dtMult)
  const HDT_RATE = calcHdtRate(cRate, hdtMult)

  const HrsSubToT =
    Number(input.stHours || 0) * cRate +
    Number(input.otHours || 0) * OT_RATE +
    Number(input.dtHours || 0) * DT_RATE +
    Number(input.hdtHours || 0) * HDT_RATE

  const MP_TOT = Number(input.mpHours || 0) * cRate

  const REC_TOT =
    Number(input.recPremHours || 0) * cRate + Number(input.recSpecRate || 0)

  const ShCallSubToT =
    Number(input.numShowCalls || 0) * Number(input.showCallRate || 0) +
    Number(input.numExtShows || 0) * OT_RATE +
    Number(input.showCallSpecAmount || 0) +
    Number(input.spSho1Hours || 0) * Number(input.spSho1Rate || 0) +
    Number(input.spSho2Hours || 0) * Number(input.spSho2Rate || 0)

  const TA_SubToT =
    Number(input.taRate1Hours || 0) * Number(input.taRate1 || 0) +
    Number(input.taRateSpec || 0)

  const SPEC_R_TOT =
    Number(input.specialRateHours || 0) * Number(input.specialRate || 0) +
    Number(input.specialRate2Hours || 0) * Number(input.specialRate2 || 0)

  const CSubTotal = HrsSubToT + MP_TOT + REC_TOT + ShCallSubToT + TA_SubToT + SPEC_R_TOT

  const VacTot = CSubTotal * normalizePlanRate(plan.vacPlanRate)
  const Gross = CSubTotal + VacTot
  const Flex = Gross * normalizePlanRate(plan.flexPlanRate)
  const Ret401k = Gross * normalizePlanRate(plan.retPlanRate)
  const TrainingFund = Gross * normalizePlanRate(plan.trainingFundRate)
  const Dues = Gross * normalizePlanRate(plan.duesRate)

  const custom = calculateCustomBenefits(input, Gross, plan.customBenefits)

  return {
    cRate,
    OT_RATE,
    DT_RATE,
    HDT_RATE,
    HrsSubToT,
    MP_TOT,
    REC_TOT,
    ShCallSubToT,
    TA_SubToT,
    SPEC_R_TOT,
    CSubTotal,
    VacTot,
    Gross,
    Flex,
    Ret401k,
    TrainingFund,
    Dues,
    customBenefits: custom.items,
    CustomBenefitsTotal: custom.total,
  }
}
