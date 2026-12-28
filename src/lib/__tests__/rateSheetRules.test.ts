import { describe, it, expect } from 'vitest'
import {
  applyAllHandsModeToCalls,
  crossCheckCallRows,
  extractBenefitsFromText,
  extractRulesFromText,
  formatConsecutiveDayScopeLabel,
  isAllHandsExceptionRole,
  isRateSheetAllHandsDefault,
  normalizeContractBenefits,
  normalizeExtractedRules,
  resolveCallLinePay,
} from '@/lib/rateSheetRules'

describe('Rule Extraction into rules_json (#3)', () => {
  it('extracts overnight DT window, meal rules, turnaround, minimums, OT/DT thresholds, and 6th/7th day alerts from notes', () => {
    const notes =
      '4 hour minimum call. Overtime after 8 hours, Double time after 12 hours. Overnight double time 12:00 AM - 8:00 AM. Meal penalty after 5 hours. 10-hour turnaround. Half-hour increments. 6th consecutive day OT and 7th day DT apply.'
    const rules = extractRulesFromText(notes)
    expect(rules.min_call_hours).toBe(4)
    expect(rules.daily_ot_after_hours).toBe(8)
    expect(rules.daily_dt_after_hours).toBe(12)
    expect(rules.overnight_dt_start).toBe('00:00')
    expect(rules.overnight_dt_end).toBe('08:00')
    expect(rules.meal_penalty_after_hours).toBe(5)
    expect(rules.turnaround_hours).toBe(10)
    expect(rules.hour_increment).toBe(0.5)
    expect(rules.alert_6th_day).toBe(true)
    expect(rules.alert_7th_day).toBe(true)
  })

  it('merges AI-provided rules_json over text fallback and strips invalid values', () => {
    const merged = normalizeExtractedRules(
      {
        overnight_dt_start: '00:00',
        overnight_dt_end: '07:00',
        meal_penalty_after_hours: 6,
        daily_ot_after_hours: -3, // invalid, should be ignored
      },
      'OT after 8 hrs. 8-hour turnaround.'
    )
    expect(merged.overnight_dt_end).toBe('07:00')
    expect(merged.meal_penalty_after_hours).toBe(6)
    expect(merged.daily_ot_after_hours).toBe(8)
    expect(merged.turnaround_hours).toBe(8)
  })

  it('extracts expanded CBA rules (show_call_hours, weekly_ot_after_hours, multipliers) and benefit percentages', () => {
    const cbaText = `
      Article 5 - Hours & Overtime:
      4 hour minimum call. 3.5-hour show call minimum.
      Overtime at time and one-half (1.5x) after 8 hours per day or after 40 hours per week.
      Double time (2x) after 12 hours and midnight to 8:00 AM.
      Appendix B - Benefits & Fringes:
      Vacation: 10% of subtotal. Health & Welfare (Flex Plan): 12.5%. 401(k) Annuity: 6%. Working Dues: 4%. Training Fund: 1.5%.
    `
    const rules = extractRulesFromText(cbaText)
    expect(rules.min_call_hours).toBe(4)
    expect(rules.show_call_hours).toBe(3.5)
    expect(rules.daily_ot_after_hours).toBe(8)
    expect(rules.weekly_ot_after_hours).toBe(40)
    expect(rules.ot_multiplier).toBe(1.5)
    expect(rules.dt_multiplier).toBe(2)

    const benefits = extractBenefitsFromText(cbaText)
    expect(benefits).toEqual({
      vacation_pct: 10,
      flex_pct: 12.5,
      ret_401k_pct: 6,
      dues_pct: 4,
      training_fund: 1.5,
    })

    const normalized = normalizeContractBenefits({ vac_plan_rate: 0.08, dues_pct: '4.5%' }, cbaText)
    expect(normalized.vacation_pct).toBe(8)
    expect(normalized.dues_pct).toBe(4.5)
    expect(normalized.flex_pct).toBe(12.5)
  })

  it('formats consecutive-day tracking scope into plain-English summary labels', () => {
    expect(formatConsecutiveDayScopeLabel('BOTH')).toBe('Employer & Similar Event Names')
    expect(formatConsecutiveDayScopeLabel('EMPLOYER')).toBe('Employer-Wide')
    expect(formatConsecutiveDayScopeLabel('NAMED_EVENT')).toBe('Matching / Similar Event Names')
    expect(formatConsecutiveDayScopeLabel('OFF')).toBe('Off')
    expect(formatConsecutiveDayScopeLabel('BOTH', 'BOTH', false, false)).toBe('Off')
  })

  it('resolves all_hands_default from rules_json and converts standard crew calls while preserving Steward/Head Rigger exceptions', () => {
    expect(isRateSheetAllHandsDefault({ rules_json: { all_hands_default: true } })).toBe(true)
    expect(
      isRateSheetAllHandsDefault({
        rules_json: { all_hands_default: false },
        collapse_l2_to_all_hands: true,
      })
    ).toBe(false)
    expect(isRateSheetAllHandsDefault({ collapse_l2_to_all_hands: true })).toBe(true)

    expect(isAllHandsExceptionRole('Steward')).toBe(true)
    expect(isAllHandsExceptionRole('Head Rigger')).toBe(true)
    expect(isAllHandsExceptionRole('Electrician')).toBe(false)

    const allPositions = [
      { id: 1, position_title: 'Hand', level_number: 1 },
      { id: 2, position_title: 'Electrician', level_number: 2 },
      { id: 3, position_title: 'Steward', level_number: 2 },
      { id: 4, position_title: 'Head Rigger', level_number: 4 },
    ]
    const allLevelRates = [
      { contract_id: 'rs-ah', level_number: 1, base_pay_rate: 38, show_call_rate: 0 },
      { contract_id: 'rs-ah', level_number: 2, base_pay_rate: 44, show_call_rate: 0 },
      { contract_id: 'rs-ah', level_number: 4, base_pay_rate: 56, show_call_rate: 0 },
    ]

    const converted = applyAllHandsModeToCalls({
      enabled: true,
      rateSheetId: 'rs-ah',
      positions: allPositions,
      overrides: [],
      levelRates: allLevelRates,
      calls: [
        { position_id: '2', role_name: 'Electrician', notes: '' },
        { position_id: '3', role_name: 'Steward', notes: '' },
        { position_id: '4', role_name: 'Head Rigger', notes: '' },
      ],
    })

    expect(converted.convertedCount).toBe(1)
    expect(converted.preservedExceptionCount).toBe(2)
    expect(converted.unifiedHourlyRate).toBe(38)
    expect(converted.calls[0].position_id).toBe('1')
    expect(converted.calls[0].level_override).toBe(1)
    expect(converted.calls[1].position_id).toBe('3')
    expect(converted.calls[2].position_id).toBe('4')

    // Toggling OFF restores original position & level override
    const restored = applyAllHandsModeToCalls({
      enabled: false,
      rateSheetId: 'rs-ah',
      positions: allPositions,
      overrides: [],
      levelRates: allLevelRates,
      calls: converted.calls,
    })
    expect(restored.calls[0].position_id).toBe('2')
    expect(restored.calls[0].level_override).toBeNull()
  })
})

describe('Automatic Rate-Sheet Cross-Checking (#2)', () => {
  const positions = [
    { id: 1, position_title: 'Hand', level_number: 1 },
    { id: 2, position_title: 'Audio A1', level_number: 3 },
    { id: 3, position_title: 'ETCP Rigger', level_number: 15 },
  ]
  const overrides = [
    { rate_sheet_id: 'rs-1', position_id: 2, override_level: 4, override_hourly_rate: 58.5 },
  ]
  const levelRates = [
    { contract_id: 'rs-1', level_number: 1, base_pay_rate: 38.0, show_call_rate: 0 },
    { contract_id: 'rs-1', level_number: 4, base_pay_rate: 52.0, show_call_rate: 210 },
    { contract_id: 'rs-1', level_number: 15, base_pay_rate: 0, show_call_rate: 0 },
  ]

  it('flags verified roles, unmapped skills for + Add & Map, and $0.00 PayLevels (including Levels 13-30)', () => {
    const summary = crossCheckCallRows({
      rateSheetId: 'rs-1',
      positions,
      overrides,
      levelRates,
      calls: [
        { role_name: 'Stagehand', position_id: '1', qty: 4 },
        { role_name: 'A1', position_id: '2', qty: 1 },
        { role_name: 'ETCP Rigger', position_id: '3', qty: 2 },
        { role_name: 'Laser Tech', position_id: '', qty: 1 },
        { role_name: 'Laser Tech', position_id: '', qty: 2 },
      ],
    })

    expect(summary.totalRows).toBe(5)
    expect(summary.totalHeadcount).toBe(10)
    expect(summary.verifiedCount).toBe(2)
    expect(summary.zeroRateCount).toBe(1)
    expect(summary.zeroRateLevels).toEqual([15])
    expect(summary.unmappedCount).toBe(2)
    expect(summary.unmappedUniqueRoles).toEqual([
      { roleName: 'Laser Tech', sampleIndex: 3, rowCount: 2 },
    ])
    expect(summary.isClean).toBe(false)

    // Override hourly rate takes precedence
    expect(summary.items[1].levelNumber).toBe(4)
    expect(summary.items[1].hourlyRate).toBe(58.5)
    expect(summary.items[1].showCallRate).toBe(210)
    expect(summary.items[1].isOverride).toBe(true)
  })

  it('resolves base_pay_rate and show_call_rate with dispatcher/steward level overrides (1–30)', () => {
    const manualUpgrade = resolveCallLinePay({
      position: positions[0], // Hand (default L1 -> $38/hr, $0 show)
      override: null,
      levelRates,
      rateSheetId: 'rs-1',
      manualLevelOverride: 4, // Upgraded to L4 -> $52/hr, $210 show
    })
    expect(manualUpgrade).toEqual({
      levelNumber: 4,
      basePayRate: 52,
      showCallRate: 210,
      isOverride: true,
      isManualLevelOverride: true,
    })

    // Cross-check honors per-row level_override to clear $0.00 warnings
    const upgradedSummary = crossCheckCallRows({
      rateSheetId: 'rs-1',
      positions,
      overrides,
      levelRates,
      calls: [{ role_name: 'ETCP Rigger', position_id: '3', level_override: 4, qty: 2 }],
    })
    expect(upgradedSummary.isClean).toBe(true)
    expect(upgradedSummary.zeroRateCount).toBe(0)
    expect(upgradedSummary.items[0].levelNumber).toBe(4)
    expect(upgradedSummary.items[0].hourlyRate).toBe(52)
    expect(upgradedSummary.items[0].showCallRate).toBe(210)
  })
})
