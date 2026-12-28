import { describe, expect, it } from 'vitest'
import {
  buildAbiBatchCsv,
  buildAbiQuickEntryRows,
  getActivePayrollPeriod,
  hydratePayrollPeriods,
  isDateInPayrollPeriod,
  serializePayrollPeriodsPatch,
  type AbiQuickEntryCrewRecord,
  type AbiQuickEntryPositionRecord,
  type PayrollPeriodBlock,
} from '../abiQuickEntry'

describe('abiQuickEntry — Payroll Blocks & A-Z ABI Quick-Entry', () => {
  it('hydrates from legacy pay_start_1..2 fields and syncs back to both JSONB and legacy columns', () => {
    const legacyHydrated = hydratePayrollPeriods({
      pay_start_1: '2026-10-01',
      pay_end_1: '2026-10-07',
      event_id_p1: 'ABI-101',
      pay_start_2: '2026-10-08',
      pay_end_2: '2026-10-14',
      event_id_p2: 'ABI-102',
    })
    expect(legacyHydrated).toEqual([
      { id: 1, start: '2026-10-01', end: '2026-10-07', event_id: 'ABI-101', active: false },
      { id: 2, start: '2026-10-08', end: '2026-10-14', event_id: 'ABI-102', active: false },
    ])

    // Enforces at most 1 active block
    const jsonbHydrated = hydratePayrollPeriods({
      payroll_periods: [
        { id: 1, start: '2026-10-01', end: '2026-10-07', event_id: 'ABI-101', active: true },
        { id: 2, start: '2026-10-08', end: '2026-10-14', event_id: 'ABI-102', active: true },
        { id: 3, start: '2026-10-15', end: '2026-10-21', event_id: 'ABI-103', active: false },
      ],
    })
    expect(jsonbHydrated[0].active).toBe(true)
    expect(jsonbHydrated[1].active).toBe(false)
    expect(jsonbHydrated).toHaveLength(3)

    const patch = serializePayrollPeriodsPatch(jsonbHydrated)
    expect(patch.pay_start_1).toBe('2026-10-01')
    expect(patch.event_id_p1).toBe('ABI-101')
    expect(patch.event_id_p2).toBe('ABI-102')
    expect(patch.payroll_periods).toHaveLength(3)
  })

  it('filters dates strictly within the active Payroll Block range', () => {
    const p1: PayrollPeriodBlock = {
      id: 1,
      start: '2026-10-01',
      end: '2026-10-07',
      event_id: 'ABI-101',
      active: true,
    }
    expect(getActivePayrollPeriod([p1])).toEqual(p1)
    expect(isDateInPayrollPeriod('2026-10-01', p1)).toBe(true)
    expect(isDateInPayrollPeriod('2026-10-07', p1)).toBe(true)
    expect(isDateInPayrollPeriod('2026-09-30', p1)).toBe(false)
    expect(isDateInPayrollPeriod('2026-10-08', p1)).toBe(false)
    expect(isDateInPayrollPeriod('2026-10-08', null)).toBe(true)
  })

  it('aggregates A-Z employee rows with L4 masked SSN, isolated MP, period-scoped Vac, and generates ABI Batch CSV', () => {
    const activePeriod: PayrollPeriodBlock = {
      id: 1,
      start: '2026-10-01',
      end: '2026-10-07',
      event_id: 'EVT-9901',
      active: true,
    }

    const crewMap = new Map<string, AbiQuickEntryCrewRecord & { id: string }>([
      ['e-z', { id: 'e-z', first_name: 'Zoe', last_name: 'Zimmerman', sen_number: 12, last4_ssn: '4321' }],
      ['e-a', { id: 'e-a', first_name: 'Alex', last_name: 'Adams', sen_number: 5, ssn: '123456789' }],
    ])
    const posMap = new Map<number, AbiQuickEntryPositionRecord & { id: number }>([
      [1, { id: 1, position_title: 'Audio A1' }],
      [2, { id: 2, position_title: 'Rigger' }],
    ])

    const gridRows = [
      { employee_id: 'e-z', position_id: 1, date_worked: '2026-10-02', base_rate: 50, st_hours: 8, ot_hours: 2, dt_hours: 0, mp_hours: 1, num_show_calls: 0 },
      { employee_id: 'e-a', position_id: 2, date_worked: '2026-10-02', base_rate: 60, st_hours: 8, ot_hours: 0, dt_hours: 1, mp_hours: 0, num_show_calls: 0 },
      { employee_id: 'e-a', position_id: 2, date_worked: '2026-10-03', base_rate: 60, st_hours: 4, ot_hours: 0, dt_hours: 0, mp_hours: 1, num_show_calls: 0 },
    ]

    const calcRow = (r: (typeof gridRows)[number]) => {
      const sub =
        r.st_hours * r.base_rate +
        r.ot_hours * r.base_rate * 1.5 +
        r.dt_hours * r.base_rate * 2 +
        r.mp_hours * r.base_rate
      const vac = sub * 0.1
      const gross = sub + vac
      return { sub, vac, gross, flex: gross * 0.1, ret: gross * 0.05, dues: gross * 0.04 }
    }

    const rows = buildAbiQuickEntryRows({
      gridRows,
      crewMap,
      posMap,
      calcRow,
      activePeriod,
    })

    // Strictly A-Z by Last Name, First Name
    expect(rows.map((r) => r.displayName)).toEqual(['Adams, Alex', 'Zimmerman, Zoe'])

    // Full 9-digit SSN is strictly masked to L4
    expect(rows[0].maskedSsn).toBe('***-**-6789')
    expect(rows[1].maskedSsn).toBe('***-**-4321')

    // Multi-day aggregation + isolated MP + period-scoped Vac
    expect(rows[0]).toMatchObject({
      eventAbiId: 'EVT-9901',
      shiftCount: 2,
      stHours: 12,
      dtHours: 1,
      mpHours: 1,
      subTotal: 900, // (8*60 + 1*120) + (4*60 + 1*60) = 600 + 300
      vac: 90,
      gross: 990,
    })

    const csv = buildAbiBatchCsv({
      show: { id: 's1', job_number: '2610001', project_name: 'Tech Summit' },
      employerName: 'Prod Co',
      activePeriod,
      rows,
    })
    const lines = csv.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('PayrollBlock,Event_ABI_ID,PeriodStart,PeriodEnd')
    expect(lines[1]).toContain('Payroll 1,EVT-9901,2026-10-01,2026-10-07')
    expect(lines[1]).toContain('***-**-6789')
  })
})
