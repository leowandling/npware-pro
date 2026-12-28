import type { CustomBenefitDefinition } from '@/lib/payrollMath'

export type PrintTemplateStyle = 'level_schedule' | 'department_performance'

export interface OrgReportTemplateSource {
  org_id?: string | null
  org_name?: string | null
  local_code?: string | null
  badge_monogram?: string | null
  logo_url?: string | null
  office_address?: string | null
  office_phone?: string | null
  officer_title?: string | null
  officer_name?: string | null
  cover_sheet_certification_text?: string | null
  cover_sheet_payment_instruction?: string | null
  local_holidays?: string[] | null
  default_rules_json?: Record<string, unknown> | unknown | null
  default_custom_benefits?: CustomBenefitDefinition[] | unknown | null
}

export interface RateSheetReportTemplateSource {
  id?: string | number | null
  contract_name?: string | null
  name?: string | null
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
  custom_benefits?: CustomBenefitDefinition[] | unknown | null
  cover_sheet_certification_text?: string | null
  cover_sheet_payment_instruction?: string | null
  print_template_style?: string | null
  rules_json?: Record<string, unknown> | unknown | null
  parsing_rules?: Record<string, unknown> | unknown | null
  notes?: string | null
}

export interface PrintableLevelRateRef {
  level_number: number | string
  label?: string | null
  level_name?: string | null
  base_pay_rate?: number | string | null
  show_call_rate?: number | string | null
}

export interface PrintablePositionRef {
  id: number | string
  position_title?: string | null
  department?: string | null
  level_number?: number | null
}

export interface PrintableOverrideRef {
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  position_id?: string | number | null
  title?: string | null
  position_title?: string | null
  override_level?: number | null
  level_number?: number | null
  override_hourly_rate?: number | null
  hourly_rate?: number | null
}

export const PRINT_TEMPLATE_STYLE_OPTIONS: ReadonlyArray<{
  value: PrintTemplateStyle
  label: string
  description: string
}> = [
  {
    value: 'level_schedule',
    label: 'Level-Based Schedule (Levels 1–3 + Head Rigger)',
    description:
      'Single-page hourly rate grid for Levels 1–3 & ETCP Head Rigger with Level 1 / 2 / 3 job title columns.',
  },
  {
    value: 'department_performance',
    label: 'Department & Performance Call Schedule',
    description:
      'Single-page grid organized by Department columns with Hourly and Performance / Show Call rows.',
  },
]

export const DEFAULT_LOCAL_HOLIDAYS: readonly string[] = [
  "New Year's Day",
  'Martin Luther King Jr. Day',
  "Presidents' Day",
  'Memorial Day',
  'Juneteenth',
  'Independence Day',
  'Labor Day',
  'Veterans Day',
  'Thanksgiving Day',
  'Day After Thanksgiving',
  'Christmas Eve',
  'Christmas Day',
]

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function normalizePrintTemplateStyle(raw: unknown): PrintTemplateStyle {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  if (s === 'department_performance') return 'department_performance'
  return 'level_schedule'
}

export const COVER_SHEET_TOKENS: ReadonlyArray<{
  token: string
  label: string
}> = [
  { token: '{{org_name}}', label: 'Organization Name' },
  { token: '{{org_address}}', label: 'Office Address' },
  { token: '{{business_agent}}', label: 'Business Agent / Officer' },
  { token: '{{office_phone}}', label: 'Office Phone' },
]

export const STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE = [
  "The undersigned {{org_name}} representative hereby certifies that the information contained in this invoice is true and correct to the best of their knowledge. The Employer remains solely responsible for paying all wages and benefits due and owing for all hours worked by Employees and the signature below does not waive any Employee's rights to wages and benefits for all hours worked. Health / Flex Plan and 401(k) / Retirement Plan amounts are additional employer contributions and are not to be deducted from any Employee's pay. These amounts are to be remitted by separate check to the designated Trust Funds.",
  "Payments of contributions to the Trusts as herein provided shall be due the first day of each month for the previous month, shall be paid no later than the 15th day of each month, and shall be deemed delinquent thereafter. Working Dues, if applicable, are to be deducted from each employee's gross pay and remitted to {{org_name}} by separate check. All wages owing are due and payable no later than 15 (Fifteen) days from the last day worked.",
].join('\n\n')

export const STANDARD_COVER_SHEET_PAYMENT_TEMPLATE =
  'Within 15 days, each Employee shall be payrolled individually with all Federal, State, and Local taxes withheld. Paychecks shall be sent to the address of record (per W-4 / I-9) for each employee. Additional checks shall be remitted to the designated Health / Flex Plan and 401(k) / Retirement Trust Funds in the amounts shown in the Employer Contribution Worksheet totals, accompanied by two copies of the worksheet (one with each check). Working Dues withheld (if any) shall be remitted to {{org_name}} by separate check at {{org_address}}. If you have any questions or problems, please contact your Job Steward or {{business_agent}} at {{office_phone}}. Thank you.'

/**
 * Replaces supported organization tokens (`{{org_name}}`, `{{org_address}}`,
 * `{{business_agent}}`, `{{office_phone}}`, `{{local_code}}`) using live
 * `org_settings` fields so zero organization-specific text is ever hardcoded.
 */
export function interpolateCoverSheetTokens(
  template: string,
  org?: OrgReportTemplateSource | null
): string {
  const orgName = String(org?.org_name || org?.local_code || 'the Organization').trim()
  const localCode = String(org?.local_code || org?.org_name || 'the Local').trim()
  const orgAddress = String(org?.office_address || 'the office address on file').trim()
  const officerTitle = String(org?.officer_title || '').trim()
  const officerName = String(org?.officer_name || '').trim()
  const businessAgent = officerName
    ? officerTitle
      ? `${officerTitle} ${officerName}`
      : officerName
    : officerTitle || 'the Local Office'
  const officePhone = String(org?.office_phone || 'the Local office').trim()

  return String(template || '')
    .replace(/\{\{\s*org_name\s*\}\}/gi, orgName)
    .replace(/\{\{\s*local_code\s*\}\}/gi, localCode)
    .replace(/\{\{\s*org_address\s*\}\}/gi, orgAddress)
    .replace(/\{\{\s*business_agent\s*\}\}/gi, businessAgent)
    .replace(/\{\{\s*office_phone\s*\}\}/gi, officePhone)
}

export function buildDefaultCoverSheetCertificationText(
  org?: OrgReportTemplateSource | null
): string {
  return interpolateCoverSheetTokens(STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE, org)
}

export function buildDefaultCoverSheetPaymentInstruction(
  org?: OrgReportTemplateSource | null
): string {
  return interpolateCoverSheetTokens(STANDARD_COVER_SHEET_PAYMENT_TEMPLATE, org)
}

export type TextResolutionSource = 'rate_sheet' | 'org_default' | 'system_default'

export interface ResolvedCoverSheetTexts {
  certificationText: string
  paymentInstruction: string
  rawCertificationText: string
  rawPaymentInstruction: string
  certificationSource: TextResolutionSource
  paymentInstructionSource: TextResolutionSource
}

export function resolveCoverSheetTexts(params: {
  org?: OrgReportTemplateSource | null
  rateSheet?: RateSheetReportTemplateSource | null
}): ResolvedCoverSheetTexts {
  const { org, rateSheet } = params
  const sheetRules = asRecord(rateSheet?.rules_json)
  const orgRules = asRecord(org?.default_rules_json)

  const sheetCert = String(
    rateSheet?.cover_sheet_certification_text ??
      sheetRules.cover_sheet_certification_text ??
      ''
  ).trim()
  const orgCert = String(
    org?.cover_sheet_certification_text ?? orgRules.cover_sheet_certification_text ?? ''
  ).trim()

  const sheetPay = String(
    rateSheet?.cover_sheet_payment_instruction ??
      sheetRules.cover_sheet_payment_instruction ??
      ''
  ).trim()
  const orgPay = String(
    org?.cover_sheet_payment_instruction ?? orgRules.cover_sheet_payment_instruction ?? ''
  ).trim()

  const rawCertificationText =
    sheetCert || orgCert || STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE
  const certificationSource: TextResolutionSource = sheetCert
    ? 'rate_sheet'
    : orgCert
      ? 'org_default'
      : 'system_default'

  const rawPaymentInstruction =
    sheetPay || orgPay || STANDARD_COVER_SHEET_PAYMENT_TEMPLATE
  const paymentInstructionSource: TextResolutionSource = sheetPay
    ? 'rate_sheet'
    : orgPay
      ? 'org_default'
      : 'system_default'

  return {
    certificationText: interpolateCoverSheetTokens(rawCertificationText, org),
    paymentInstruction: interpolateCoverSheetTokens(rawPaymentInstruction, org),
    rawCertificationText,
    rawPaymentInstruction,
    certificationSource,
    paymentInstructionSource,
  }
}

export function parseHolidayListInput(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item || '').trim())
      .filter(Boolean)
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

export function resolveLocalHolidays(params: {
  org?: OrgReportTemplateSource | null
  rateSheet?: RateSheetReportTemplateSource | null
}): string[] {
  const sheetRules = asRecord(params.rateSheet?.rules_json)
  const orgRules = asRecord(params.org?.default_rules_json)

  const fromSheet = parseHolidayListInput(sheetRules.local_holidays)
  if (fromSheet.length > 0) return fromSheet

  const fromOrgCol = parseHolidayListInput(params.org?.local_holidays)
  if (fromOrgCol.length > 0) return fromOrgCol

  const fromOrgRules = parseHolidayListInput(orgRules.local_holidays)
  if (fromOrgRules.length > 0) return fromOrgRules

  return [...DEFAULT_LOCAL_HOLIDAYS]
}

export interface PrintableAssignedSkill {
  id: string
  title: string
  department: string
  levelNumber: number
  hourlyRate: number
  showCallRate: number
  isCustomHourlyOverride: boolean
}

export function resolvePrintableAssignedSkills(params: {
  positions: readonly PrintablePositionRef[]
  overrides: readonly PrintableOverrideRef[]
  levels: readonly PrintableLevelRateRef[]
  sheetId?: string | number | null
}): PrintableAssignedSkill[] {
  const { positions, overrides, levels, sheetId } = params
  const levelMap = new Map<number, { base: number; show: number }>()
  for (const lr of levels) {
    const n = Number(lr.level_number)
    if (Number.isFinite(n) && n >= 1 && n <= 30) {
      levelMap.set(n, {
        base: Number(lr.base_pay_rate || 0),
        show: Number(lr.show_call_rate || 0),
      })
    }
  }

  const sheetOverrides = overrides.filter((o) => {
    if (!sheetId) return true
    const oid = o.rate_sheet_id ?? o.contract_id
    return oid == null || String(oid) === String(sheetId)
  })

  const ovByPosId = new Map<string, PrintableOverrideRef>()
  const ovByNormTitle = new Map<string, PrintableOverrideRef>()
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/s$/, '')

  for (const o of sheetOverrides) {
    if (o.position_id != null && String(o.position_id).trim() !== '') {
      ovByPosId.set(String(o.position_id), o)
    }
    const t = String(o.title || o.position_title || '').trim()
    if (t) ovByNormTitle.set(norm(t), o)
  }

  const seen = new Set<string>()
  const result: PrintableAssignedSkill[] = []

  for (const p of positions) {
    const title = String(p.position_title || '').trim()
    if (!title) continue
    const key = norm(title)
    if (seen.has(key)) continue
    seen.add(key)

    const ov = ovByPosId.get(String(p.id)) || ovByNormTitle.get(key) || null
    const effLevel = Math.min(
      30,
      Math.max(
        1,
        Math.round(
          Number(ov?.override_level ?? ov?.level_number ?? p.level_number ?? 1) || 1
        )
      )
    )
    const lr = levelMap.get(effLevel)
    const customHr = Number(ov?.override_hourly_rate ?? ov?.hourly_rate ?? 0)
    const isCustomHourlyOverride = Number.isFinite(customHr) && customHr > 0
    const hourlyRate = isCustomHourlyOverride ? customHr : Number(lr?.base || 0)
    const showCallRate = Number(lr?.show || 0)

    result.push({
      id: String(p.id),
      title,
      department: String(p.department || 'General').trim() || 'General',
      levelNumber: effLevel,
      hourlyRate,
      showCallRate,
      isCustomHourlyOverride,
    })
  }

  // Include draft overrides that don't yet have a matching position row
  for (const ov of sheetOverrides) {
    const title = String(ov.title || ov.position_title || '').trim()
    if (!title) continue
    const key = norm(title)
    if (seen.has(key)) continue
    seen.add(key)

    const effLevel = Math.min(
      30,
      Math.max(1, Math.round(Number(ov.override_level ?? ov.level_number ?? 1) || 1))
    )
    const lr = levelMap.get(effLevel)
    const customHr = Number(ov.override_hourly_rate ?? ov.hourly_rate ?? 0)
    const isCustomHourlyOverride = Number.isFinite(customHr) && customHr > 0

    result.push({
      id: `ov-${key}`,
      title,
      department: 'General',
      levelNumber: effLevel,
      hourlyRate: isCustomHourlyOverride ? customHr : Number(lr?.base || 0),
      showCallRate: Number(lr?.show || 0),
      isCustomHourlyOverride,
    })
  }

  return result.sort(
    (a, b) => a.levelNumber - b.levelNumber || a.title.localeCompare(b.title)
  )
}

export interface PrintableDepartmentColumn {
  department: string
  hourlyRate: number
  showCallRate: number
  roles: string[]
}

/**
 * Groups assigned positions & overrides into Department columns for the
 * Schedule A (`department_performance`) printable rate sheet layout.
 * Falls back to priced Level columns if no positions carry department tags.
 */
export function buildDepartmentPerformanceColumns(params: {
  assignedSkills: readonly PrintableAssignedSkill[]
  levels: readonly PrintableLevelRateRef[]
}): PrintableDepartmentColumn[] {
  const { assignedSkills, levels } = params
  const byDept = new Map<
    string,
    { maxHourly: number; maxShow: number; roles: string[] }
  >()

  for (const skill of assignedSkills) {
    const dept = skill.department || 'General'
    const entry = byDept.get(dept) || { maxHourly: 0, maxShow: 0, roles: [] }
    if (skill.hourlyRate > entry.maxHourly) entry.maxHourly = skill.hourlyRate
    if (skill.showCallRate > entry.maxShow) entry.maxShow = skill.showCallRate
    if (!entry.roles.includes(skill.title)) entry.roles.push(skill.title)
    byDept.set(dept, entry)
  }

  const deptCols: PrintableDepartmentColumn[] = Array.from(byDept.entries())
    .filter(([, v]) => v.maxHourly > 0 || v.maxShow > 0 || v.roles.length > 0)
    .map(([department, v]) => ({
      department,
      hourlyRate: v.maxHourly,
      showCallRate: v.maxShow,
      roles: v.roles,
    }))
    .sort((a, b) => a.department.localeCompare(b.department))

  if (deptCols.length > 0) return deptCols

  // Fallback: render priced levels as columns if no positions exist yet
  return levels
    .filter(
      (l) => Number(l.base_pay_rate || 0) > 0 || Number(l.show_call_rate || 0) > 0
    )
    .sort((a, b) => Number(a.level_number) - Number(b.level_number))
    .map((l) => ({
      department: String(l.label || l.level_name || `Level ${l.level_number}`).trim(),
      hourlyRate: Number(l.base_pay_rate || 0),
      showCallRate: Number(l.show_call_rate || 0),
      roles: [],
    }))
}

export function resolveEtcpHeadRiggerRate(params: {
  assignedSkills: readonly PrintableAssignedSkill[]
  levels: readonly PrintableLevelRateRef[]
}): { label: string; hourlyRate: number; showCallRate: number } | null {
  const { assignedSkills, levels } = params
  const headRigger = assignedSkills.find((s) =>
    /\b(etcp\b|head\s*rigger|lead\s*rigger|high\s*rigger|up\s*rigger)\b/i.test(s.title)
  )
  if (headRigger && (headRigger.hourlyRate > 0 || headRigger.showCallRate > 0)) {
    return {
      label: /\betcp\b/i.test(headRigger.title)
        ? headRigger.title
        : `ETCP / ${headRigger.title}`,
      hourlyRate: headRigger.hourlyRate,
      showCallRate: headRigger.showCallRate,
    }
  }

  const level4 = levels.find((l) => Number(l.level_number) === 4)
  if (level4 && (Number(level4.base_pay_rate || 0) > 0 || Number(level4.show_call_rate || 0) > 0)) {
    return {
      label: String(level4.label || level4.level_name || 'ETCP Head Rigger').trim(),
      hourlyRate: Number(level4.base_pay_rate || 0),
      showCallRate: Number(level4.show_call_rate || 0),
    }
  }

  return null
}
