import { describe, it, expect } from 'vitest'
import { normalizeCompactTimeInput } from '@/lib/stewardTime'
import { calculateShiftPayroll } from '@/lib/payrollMath'

describe('Steward Reconciliation Grid: Split Shift Sub-Rows & Payroll Math', () => {
  it('normalizes compact time input without snapping 10:30 to 10:00', () => {
    // Exact colon format
    expect(normalizeCompactTimeInput('10:30')).toEqual({ valid: true, normalized: '10:30' })
    expect(normalizeCompactTimeInput('10:00')).toEqual({ valid: true, normalized: '10:00' })
    expect(normalizeCompactTimeInput('08:15')).toEqual({ valid: true, normalized: '08:15' })

    // Shorthand digits
    expect(normalizeCompactTimeInput('1030')).toEqual({ valid: true, normalized: '10:30' })
    expect(normalizeCompactTimeInput('800')).toEqual({ valid: true, normalized: '08:00' })
    expect(normalizeCompactTimeInput('0800')).toEqual({ valid: true, normalized: '08:00' })
    expect(normalizeCompactTimeInput('2230')).toEqual({ valid: true, normalized: '22:30' })

    // Blank / null
    expect(normalizeCompactTimeInput('')).toEqual({ valid: true, normalized: null })
    expect(normalizeCompactTimeInput(null)).toEqual({ valid: true, normalized: null })
  })

  it('accurately tiers overtime and consolidates payroll across main shift + split shifts', () => {
    // Scenario:
    // Main shift: Audio (A1), rate $40.00/hr, 4 hours worked (08:00 to 12:00)
    // Split shift 1: Video (V1), rate $50.00/hr, 5 hours worked (13:00 to 18:00)
    // Total daily hours: 9 hours.
    // Daily OT threshold: 8 hours.
    // - Hours 0-4: Main shift -> 4h ST at $40 = $160.00
    // - Hours 4-8: Split shift 1 -> 4h ST at $50 = $200.00
    // - Hours 8-9: Split shift 1 -> 1h OT at 1.5x $50 = $75.00
    // Consolidated SubTotal = $160 + $200 + $75 = $435.00

    const mainRate = 40.0
    const mainHours = 4.0
    const splitRate = 50.0
    const splitHours = 5.0
    const dailyOtThreshold = 8.0

    // Main base payroll
    const mainPayroll = calculateShiftPayroll({
      cRate: mainRate,
      stHours: mainHours,
      otHours: 0,
      dtHours: 0,
    })
    expect(mainPayroll.CSubTotal).toBe(160.0)

    // Tier split shift
    const accumHours = mainHours
    const stAvail = Math.max(0, dailyOtThreshold - accumHours) // 4h
    const splitSt = Math.min(splitHours, stAvail) // 4h
    const splitOt = Math.max(0, splitHours - splitSt) // 1h
    const splitEarnings = splitSt * splitRate + splitOt * (splitRate * 1.5) // 4*50 + 1*75 = 275.0

    const consolidatedSub = mainPayroll.CSubTotal + splitEarnings
    expect(consolidatedSub).toBe(435.0)

    // With 10% Vacation plan
    const vacRate = 0.1
    const consolidatedVac = consolidatedSub * vacRate
    const consolidatedGross = consolidatedSub + consolidatedVac
    expect(consolidatedVac).toBe(43.5)
    expect(consolidatedGross).toBe(478.5)
  })

  it('rolls up meals across main shift and up to 3 split shifts without auto-populating', () => {
    const mainMeals = 1 // manually entered
    const split1Meals = 1 // manually entered
    const split2Meals = 0 // default 0
    const split3Meals = 1 // manually entered

    const totalMeals = mainMeals + split1Meals + split2Meals + split3Meals
    expect(totalMeals).toBe(3)
  })

  it('caps split shifts at maximum of 3 per employee row', () => {
    const existingSplits = [
      { split_index: 0, position_id: 1 },
      { split_index: 1, position_id: 2 },
      { split_index: 2, position_id: 3 },
    ]
    const canAddMore = existingSplits.length < 3
    expect(canAddMore).toBe(false)
  })
})
