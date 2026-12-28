import { describe, it, expect } from 'vitest'
import {
  applyColaBump,
  calculateCustomBenefits,
  calculateShiftPayroll,
  resolveContractRules,
  type CustomBenefitDefinition,
} from '@/lib/payrollMath'
import {
  extractRawSsn,
  formatMaskedSsn,
  isElevatedRole,
  normalizeRole,
} from '@/lib/ssnGovernance'

describe('SSN Governance & Role Helpers (#19)', () => {
  it('masks SSNs to ***-**-1234 in standard views regardless of 4-digit or 9-digit input', () => {
    expect(formatMaskedSsn('123456789')).toBe('***-**-6789')
    expect(formatMaskedSsn('123-45-6789', { canViewFullSsn: false, showFull: true })).toBe('***-**-6789')
    expect(formatMaskedSsn('6789', { canViewFullSsn: true, showFull: true })).toBe('***-**-6789')
    expect(formatMaskedSsn('')).toBe('—')
  })

  it('reveals full SSN ONLY when canViewFullSsn is granted AND showFull is enabled (or maskDefault is false)', () => {
    expect(formatMaskedSsn('123456789', { canViewFullSsn: true, showFull: false, maskDefault: true })).toBe('***-**-6789')
    expect(formatMaskedSsn('123456789', { canViewFullSsn: true, showFull: true, maskDefault: true })).toBe('123-45-6789')
    expect(formatMaskedSsn('123-45-6789', { canViewFullSsn: true, maskDefault: false })).toBe('123-45-6789')
  })

  it('extracts SSN across aliases and normalizes elevated roles', () => {
    expect(extractRawSsn({ last4_ssn: '4321' })).toBe('4321')
    expect(extractRawSsn({ ssn: '987654321', last4_ssn: '4321' })).toBe('987654321')
    expect(normalizeRole('admin')).toBe('ADMIN')
    expect(normalizeRole('Business_Agent')).toBe('ADMIN')
    expect(normalizeRole('dispatcher')).toBe('DISPATCHER')
    expect(normalizeRole('steward')).toBe('STEWARD')
    expect(normalizeRole('tech')).toBe('CREW')
    expect(isElevatedRole('ADMIN')).toBe(true)
    expect(isElevatedRole('DISPATCHER')).toBe(true)
    expect(isElevatedRole('STEWARD')).toBe(true)
    expect(isElevatedRole('CREW')).toBe(false)
  })
})

describe('Configurable Benefits, Global Defaults & COLA Clone (#20)', () => {
  it('computes all 4 custom benefit calculation modes and skips inactive funds', () => {
    const funds: CustomBenefitDefinition[] = [
      { id: '1', name: 'Pension', calcMode: 'pct_gross', rate: 8, taxable: false, active: true },
      { id: '2', name: 'Annuity ST', calcMode: 'pct_st', rate: 0.05, taxable: false, active: true },
      { id: '3', name: 'Health Flat', calcMode: 'flat_per_hr', rate: 3.5, taxable: false, active: true },
      { id: '4', name: 'Per-Call Stipend', calcMode: 'flat_per_call', rate: 15, taxable: true, active: true },
      { id: '5', name: 'Disabled Fund', calcMode: 'pct_gross', rate: 10, taxable: false, active: false },
    ]

    const res = calculateShiftPayroll(
      { cRate: 40, stHours: 8, otHours: 2, numShowCalls: 2, showCallRate: 150 },
      { vacPlanRate: 0.1, customBenefits: funds }
    )
    // Hrs = 8*40 + 2*60 = 440; Show = 2*150 = 300; CSubTotal = 740; Vac = 74; Gross = 814
    expect(res.Gross).toBeCloseTo(814, 4)
    expect(res.customBenefits).toHaveLength(4)
    // Pension: 814 * 0.08 = 65.12
    expect(res.customBenefits[0].amount).toBeCloseTo(65.12, 4)
    // Annuity ST: (8*40=320) * 0.05 = 16.00
    expect(res.customBenefits[1].amount).toBeCloseTo(16, 4)
    // Health Flat: (8+2=10) * 3.50 = 35.00
    expect(res.customBenefits[2].amount).toBeCloseTo(35, 4)
    // Per-Call Stipend: 2 * 15 = 30.00 (taxable)
    expect(res.customBenefits[3].amount).toBeCloseTo(30, 4)
    expect(res.customBenefits[3].taxable).toBe(true)
    expect(res.CustomBenefitsTotal).toBeCloseTo(65.12 + 16 + 35 + 30, 4)
  })

  it('defaults flat_per_call to 1 call when worked hours > 0 and numShowCalls is 0', () => {
    const out = calculateCustomBenefits(
      { cRate: 50, stHours: 4, numShowCalls: 0 },
      200,
      [{ id: 'f1', name: 'Parking', calcMode: 'flat_per_call', rate: 20, active: true }]
    )
    expect(out.total).toBe(20)
  })

  it('applies annual COLA % bumps accurately with cent rounding', () => {
    expect(applyColaBump(40, 0)).toBe(40)
    expect(applyColaBump(40, 3.5)).toBe(41.4)
    expect(applyColaBump(38.41, 3)).toBe(39.56)
    expect(applyColaBump(0, 5)).toBe(0)
  })

  it('merges org global default_rules_json with legacy parsing_rules and contract rules_json overrides', () => {
    const merged = resolveContractRules(
      { overnight_dt_end: '08:00' },
      { hour_increment: 0.5, overnight_dt_end: '07:30' },
      { overnight_dt_start: '00:00', overnight_dt_end: '07:00', hour_increment: 1, alert_6th_day: true }
    )
    expect(merged).toEqual({
      overnight_dt_start: '00:00',
      overnight_dt_end: '08:00',
      hour_increment: 0.5,
      alert_6th_day: true,
    })
  })
})
