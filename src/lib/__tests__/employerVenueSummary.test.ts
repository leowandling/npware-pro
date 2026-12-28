import { describe, expect, it } from 'vitest'
import { getUnionDateRangePreset } from '@/lib/unionReportPresets'

describe('EmployerVenueSummaryReport logic & presets', () => {
  const baseDate = new Date(2026, 11, 28) // Dec 28, 2026

  it('calculates CURRENT_MONTH correctly', () => {
    const res = getUnionDateRangePreset('CURRENT_MONTH', baseDate)
    expect(res.startDate).toBe('2026-12-01')
    expect(res.endDate).toBe('2026-12-31')
  })

  it('calculates LAST_MONTH correctly', () => {
    const res = getUnionDateRangePreset('LAST_MONTH', baseDate)
    expect(res.startDate).toBe('2026-11-01')
    expect(res.endDate).toBe('2026-11-30')

    // Test January edge case
    const janDate = new Date(2026, 0, 15) // Jan 15, 2026
    const janRes = getUnionDateRangePreset('LAST_MONTH', janDate)
    expect(janRes.startDate).toBe('2025-12-01')
    expect(janRes.endDate).toBe('2025-12-31')
  })

  it('calculates CURRENT_QUARTER correctly', () => {
    const res = getUnionDateRangePreset('CURRENT_QUARTER', baseDate)
    // Dec is Q4
    expect(res.label).toContain('Q4')
    expect(res.startDate).toBe('2026-10-01')
    expect(res.endDate).toBe('2026-12-31')

    // Test Q1
    const febDate = new Date(2026, 1, 10)
    const q1Res = getUnionDateRangePreset('CURRENT_QUARTER', febDate)
    expect(q1Res.startDate).toBe('2026-01-01')
    expect(q1Res.endDate).toBe('2026-03-31')
  })

  it('calculates LAST_QUARTER correctly', () => {
    const res = getUnionDateRangePreset('LAST_QUARTER', baseDate)
    // Prior to Q4 is Q3 (Jul - Sep)
    expect(res.label).toContain('Q3')
    expect(res.startDate).toBe('2026-07-01')
    expect(res.endDate).toBe('2026-09-30')
  })

  it('calculates YTD correctly', () => {
    const res = getUnionDateRangePreset('YTD', baseDate)
    expect(res.startDate).toBe('2026-01-01')
    expect(res.endDate).toBe('2026-12-28')
  })

  it('calculates LAST_YEAR correctly', () => {
    const res = getUnionDateRangePreset('LAST_YEAR', baseDate)
    expect(res.startDate).toBe('2025-01-01')
    expect(res.endDate).toBe('2025-12-31')
  })

  it('calculates LAST_12_MONTHS correctly', () => {
    const res = getUnionDateRangePreset('LAST_12_MONTHS', baseDate)
    expect(res.startDate).toBe('2025-12-28')
    expect(res.endDate).toBe('2026-12-28')
  })
})
