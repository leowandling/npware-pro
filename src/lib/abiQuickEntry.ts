import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'

export interface PayrollPeriodBlock {
  id: number
  start: string
  end: string
  event_id: string
  active: boolean
}

export interface RowPayrollCalc {
  sub: number
  vac: number
  gross: number
  flex: number
  ret: number
  dues: number
}

export interface AbiQuickEntryRow {
  employeeId: string
  lastName: string
  firstName: string
  displayName: string
  senNumber: string
  maskedSsn: string
  eventAbiId: string
  shiftCount: number
  positionsLabel: string
  rateLabel: string
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  mpHours: number
  showCalls: number
  subTotal: number
  vac: number
  gross: number
  flex: number
  ret401k: number
  dues: number
}

export function createDefaultPayrollPeriods(): PayrollPeriodBlock[] {
  return [
    { id: 1, start: '', end: '', event_id: '', active: false },
    { id: 2, start: '', end: '', event_id: '', active: false },
  ]
}

export interface RawPayrollPeriodInput {
  id?: number | string | null
  start?: string | null
  end?: string | null
  event_id?: string | null
  active?: boolean | null
}

export interface ShowPayrollPeriodsSource {
  payroll_periods?: unknown
  pay_start_1?: string | null
  pay_end_1?: string | null
  event_id_p1?: string | null
  pay_start_2?: string | null
  pay_end_2?: string | null
  event_id_p2?: string | null
}

export interface AbiQuickEntryGridRow {
  employee_id?: string | number | null
  position_id?: number | string | null
  archived_position_title?: string | null
  base_rate?: number | string | null
  st_hours?: number | string | null
  ot_hours?: number | string | null
  dt_hours?: number | string | null
  hdr_hours?: number | string | null
  mp_hours?: number | string | null
  num_show_calls?: number | string | null
}

export interface AbiQuickEntryCrewRecord {
  first_name?: string | null
  last_name?: string | null
  sen_number?: number | string | null
  full_ssn?: string | number | null
  ssn?: string | number | null
  last4_ssn?: string | number | null
  ssn_last4?: string | number | null
}

export interface AbiQuickEntryPositionRecord {
  position_title?: string | null
}

/**
 * Hydrates numbered Payroll Blocks from `shows.payroll_periods` JSONB (falling back to
 * legacy `pay_start_1`/`pay_end_1`/`event_id_p1` and `pay_start_2`/`pay_end_2`/`event_id_p2`).
 * Guarantees at least 2 blocks and at most 1 active block at a time.
 */
export function hydratePayrollPeriods(show: ShowPayrollPeriodsSource | null | undefined): PayrollPeriodBlock[] {
  const rawArr = Array.isArray(show?.payroll_periods) ? show.payroll_periods : []
  let sawActive = false

  if (rawArr.length > 0) {
    const normalized: PayrollPeriodBlock[] = rawArr.map((item: unknown, idx: number) => {
      const p = (item && typeof item === 'object' ? item : {}) as RawPayrollPeriodInput
      const wantsActive = Boolean(p?.active) && !sawActive
      if (wantsActive) sawActive = true
      return {
        id: Number(p?.id) || idx + 1,
        start: String(p?.start || '').slice(0, 10),
        end: String(p?.end || '').slice(0, 10),
        event_id: String(p?.event_id || '').trim(),
        active: wantsActive,
      }
    })
    while (normalized.length < 2) {
      normalized.push({
        id: normalized.length + 1,
        start: '',
        end: '',
        event_id: '',
        active: false,
      })
    }
    return normalized
  }

  return [
    {
      id: 1,
      start: String(show?.pay_start_1 || '').slice(0, 10),
      end: String(show?.pay_end_1 || '').slice(0, 10),
      event_id: String(show?.event_id_p1 || '').trim(),
      active: false,
    },
    {
      id: 2,
      start: String(show?.pay_start_2 || '').slice(0, 10),
      end: String(show?.pay_end_2 || '').slice(0, 10),
      event_id: String(show?.event_id_p2 || '').trim(),
      active: false,
    },
  ]
}

/**
 * Serializes Payroll Blocks into a Supabase `shows` update payload that keeps both
 * `payroll_periods` JSONB and legacy `pay_start_1..2` / `pay_end_1..2` / `event_id_p1..2` in sync.
 */
export function serializePayrollPeriodsPatch(periods: PayrollPeriodBlock[]) {
  const clean = periods.map((p, idx) => ({
    id: idx + 1,
    start: String(p.start || '').slice(0, 10),
    end: String(p.end || '').slice(0, 10),
    event_id: String(p.event_id || '').trim(),
    active: Boolean(p.active),
  }))

  const p1 = clean[0]
  const p2 = clean[1]

  return {
    payroll_periods: clean,
    pay_start_1: p1?.start || null,
    pay_end_1: p1?.end || null,
    event_id_p1: p1?.event_id || null,
    pay_start_2: p2?.start || null,
    pay_end_2: p2?.end || null,
    event_id_p2: p2?.event_id || null,
  }
}

export function getActivePayrollPeriod(
  periods: PayrollPeriodBlock[]
): PayrollPeriodBlock | null {
  return periods.find((p) => p.active) || null
}

/**
 * Checks whether an ISO YYYY-MM-DD row date falls inside the active Payroll Block's
 * Start Date - End Date window (inclusive). If no active block or both dates blank, returns true.
 */
export function isDateInPayrollPeriod(
  dateWorked: string | null | undefined,
  activePeriod: PayrollPeriodBlock | null
): boolean {
  if (!activePeriod || (!activePeriod.start && !activePeriod.end)) return true
  const d = String(dateWorked || '').slice(0, 10)
  if (!d) return false
  if (activePeriod.start && d < activePeriod.start) return false
  if (activePeriod.end && d > activePeriod.end) return false
  return true
}

/**
 * Aggregates period-scoped Steward Grid rows by employee into an A-Z ABI Quick-Entry list
 * sorted strictly alphabetically by Last Name, First Name.
 * SSNs are ALWAYS masked to L4 (***-**-1234).
 */
export function buildAbiQuickEntryRows<TRow extends AbiQuickEntryGridRow = AbiQuickEntryGridRow>(params: {
  gridRows: TRow[]
  crewMap: Map<string, AbiQuickEntryCrewRecord>
  posMap: Map<number, AbiQuickEntryPositionRecord>
  calcRow: (row: TRow) => RowPayrollCalc
  activePeriod: PayrollPeriodBlock | null
  fallbackEventId?: string | null
}): AbiQuickEntryRow[] {
  const { gridRows, crewMap, posMap, calcRow, activePeriod, fallbackEventId } = params
  const eventAbiId = String(activePeriod?.event_id || fallbackEventId || '').trim()

  const byEmp = new Map<
    string,
    {
      employeeId: string
      lastName: string
      firstName: string
      senNumber: string
      maskedSsn: string
      positions: Set<string>
      rates: Set<string>
      shiftCount: number
      stHours: number
      otHours: number
      dtHours: number
      hdrHours: number
      mpHours: number
      showCalls: number
      subTotal: number
      vac: number
      gross: number
      flex: number
      ret401k: number
      dues: number
    }
  >()

  for (const r of gridRows) {
    if (!r?.employee_id) continue
    const empId = String(r.employee_id)
    const w = crewMap.get(empId)
    const c = calcRow(r)
    const posTitle =
      posMap.get(Number(r.position_id))?.position_title ||
      r.archived_position_title ||
      'Position'

    let acc = byEmp.get(empId)
    if (!acc) {
      const lastName = String(w?.last_name || '').trim()
      const firstName = String(w?.first_name || '').trim()
      acc = {
        employeeId: empId,
        lastName,
        firstName,
        senNumber: w?.sen_number != null ? String(w.sen_number) : '',
        maskedSsn: formatMaskedSsn(extractRawSsn(w), {
          canViewFullSsn: false,
          maskDefault: true,
        }),
        positions: new Set<string>(),
        rates: new Set<string>(),
        shiftCount: 0,
        stHours: 0,
        otHours: 0,
        dtHours: 0,
        hdrHours: 0,
        mpHours: 0,
        showCalls: 0,
        subTotal: 0,
        vac: 0,
        gross: 0,
        flex: 0,
        ret401k: 0,
        dues: 0,
      }
      byEmp.set(empId, acc)
    }

    acc.shiftCount += 1
    acc.positions.add(posTitle)
    acc.rates.add(Number(r.base_rate || 0).toFixed(2))
    acc.stHours += Number(r.st_hours || 0)
    acc.otHours += Number(r.ot_hours || 0)
    acc.dtHours += Number(r.dt_hours || 0)
    acc.hdrHours += Number(r.hdr_hours || 0)
    acc.mpHours += Number(r.mp_hours || 0)
    acc.showCalls += Number(r.num_show_calls || 0)
    acc.subTotal += c.sub
    acc.vac += c.vac
    acc.gross += c.gross
    acc.flex += c.flex
    acc.ret401k += c.ret
    acc.dues += c.dues
  }

  return Array.from(byEmp.values())
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, undefined, { sensitivity: 'base' }) ||
        a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' })
    )
    .map((acc) => {
      const posArr = Array.from(acc.positions)
      const rateArr = Array.from(acc.rates)
      return {
        employeeId: acc.employeeId,
        lastName: acc.lastName,
        firstName: acc.firstName,
        displayName:
          acc.lastName || acc.firstName
            ? `${acc.lastName}, ${acc.firstName}`.replace(/^,\s*|,\s*$/g, '')
            : acc.employeeId.slice(0, 8),
        senNumber: acc.senNumber,
        maskedSsn: acc.maskedSsn,
        eventAbiId,
        shiftCount: acc.shiftCount,
        positionsLabel:
          posArr.length <= 2 ? posArr.join(' / ') : `${posArr[0]} +${posArr.length - 1}`,
        rateLabel:
          rateArr.length === 1 ? `$${rateArr[0]}` : `Multi (${rateArr.length})`,
        stHours: Number(acc.stHours.toFixed(2)),
        otHours: Number(acc.otHours.toFixed(2)),
        dtHours: Number(acc.dtHours.toFixed(2)),
        hdrHours: Number(acc.hdrHours.toFixed(2)),
        mpHours: Number(acc.mpHours.toFixed(2)),
        showCalls: Number(acc.showCalls.toFixed(2)),
        subTotal: acc.subTotal,
        vac: acc.vac,
        gross: acc.gross,
        flex: acc.flex,
        ret401k: acc.ret401k,
        dues: acc.dues,
      }
    })
}

function csvEscape(val: string | number | null | undefined): string {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/**
 * Generates an ABI Batch CSV string scoped strictly to the active Payroll Block (when selected),
 * sorted A-Z by Last Name, First Name with L4-masked SSNs and isolated MP hours.
 */
export function buildAbiBatchCsv(params: {
  show: { id?: string; job_number?: string | null; project_name?: string | null }
  employerName?: string | null
  activePeriod: PayrollPeriodBlock | null
  rows: AbiQuickEntryRow[]
}): string {
  const { show, employerName, activePeriod, rows } = params
  const periodLabel = activePeriod ? `Payroll ${activePeriod.id}` : 'All Dates'
  const periodStart = activePeriod?.start || ''
  const periodEnd = activePeriod?.end || ''

  const header = [
    'Job#',
    'Show',
    'Employer',
    'PayrollBlock',
    'Event_ABI_ID',
    'PeriodStart',
    'PeriodEnd',
    'Sen#',
    'LastName',
    'FirstName',
    'L4_SSN',
    'Shifts',
    'Position',
    'BaseRate',
    'ST',
    'OT',
    'DT',
    'HDR',
    'MP_Hours',
    'Sho#',
    'SubTotal',
    'Vac',
    'Gross',
    'Flex',
    '401k',
    'Dues',
  ]

  const lines = rows.map((r) =>
    [
      show.job_number || '',
      show.project_name || '',
      employerName || '',
      periodLabel,
      r.eventAbiId,
      periodStart,
      periodEnd,
      r.senNumber,
      r.lastName,
      r.firstName,
      r.maskedSsn,
      r.shiftCount,
      r.positionsLabel,
      r.rateLabel,
      r.stHours,
      r.otHours,
      r.dtHours,
      r.hdrHours,
      r.mpHours,
      r.showCalls,
      r.subTotal.toFixed(2),
      r.vac.toFixed(2),
      r.gross.toFixed(2),
      r.flex.toFixed(2),
      r.ret401k.toFixed(2),
      r.dues.toFixed(2),
    ]
      .map(csvEscape)
      .join(',')
  )

  return [header.join(','), ...lines].join('\n')
}
