import { describe, expect, it } from 'vitest'
import {
  buildDraftFromCbaGeneration,
  buildFringeBenefitFlags,
  buildSuggestedRateSheetTitle,
  type GeneratedRateSheetFromCbaData,
} from '@/lib/cbaRateSheetDraft'

describe('cbaRateSheetDraft helpers', () => {
  it('marks missing fringe & dues rates as null with missing=true flags', () => {
    const res = buildFringeBenefitFlags({
      extractedRates: {
        vac_plan_rate: '10%',
        flex_plan_rate: 0.14,
        ret_plan_rate: null,
        training_fund_rate: null,
        dues_rate: undefined,
      },
      parentCbaBenefits: {
        ret_plan_rate: 0.08,
      },
    })

    expect(res.rates.vac_plan_rate).toBe(0.1)
    expect(res.fringeFlags.vac_plan_rate.status).toBe('extracted')
    expect(res.fringeFlags.vac_plan_rate.missing).toBe(false)

    expect(res.rates.flex_plan_rate).toBe(0.14)
    expect(res.fringeFlags.flex_plan_rate.status).toBe('extracted')

    expect(res.rates.ret_plan_rate).toBe(0.08)
    expect(res.fringeFlags.ret_plan_rate.status).toBe('inherited_from_cba')
    expect(res.seededBenefitKeys).toEqual(['ret_plan_rate'])

    expect(res.rates.training_fund_rate).toBeNull()
    expect(res.fringeFlags.training_fund_rate.status).toBe('missing')
    expect(res.fringeFlags.training_fund_rate.missing).toBe(true)

    expect(res.rates.dues_rate).toBeNull()
    expect(res.fringeFlags.dues_rate.status).toBe('missing')
    expect(res.fringeFlags.dues_rate.missing).toBe(true)

    expect(res.missingFringeFields).toEqual(['Training Fund %', 'Working Dues %'])
  })

  it('builds a clean suggested rate sheet title without generic CBA headers', () => {
    expect(
      buildSuggestedRateSheetTitle({
        extractedTitle: 'Local Agreement',
        cbaTitle: 'Convention Center Master CBA 2025-2028',
        employerName: 'Convention Center LLC',
        targetYear: '2026',
      })
    ).toBe('Convention Center Rate Sheet 2026')

    expect(
      buildSuggestedRateSheetTitle({
        extractedTitle: 'Civic Auditorium Class A Schedule',
        cbaTitle: 'Civic Master CBA',
        targetYear: '2027',
      })
    ).toBe('Civic Auditorium Class A Schedule 2027')
  })

  it('maps generated CBA draft payload into RateSheetDraft without auto-saving id', () => {
    const fringe = buildFringeBenefitFlags({
      extractedRates: { vac_plan_rate: 0.1, flex_plan_rate: 0.12 },
    })

    const generated: GeneratedRateSheetFromCbaData = {
      source_contract_id: 'cba-123',
      source_contract_title: 'SAP Arena Master CBA 2026-2029',
      source_pdf_file_name: 'sap_cba.pdf',
      contract_name: 'SAP Arena Rate Sheet 2026',
      detected_employer_name: 'SAP Arena LLC',
      employer_name: 'SAP Arena LLC',
      matched_employer_id: 'emp-42',
      matched_employer_name: 'SAP Arena LLC',
      employer_match_confidence: 'exact',
      is_multi_employer: false,
      matched_parent_contract_id: 'cba-123',
      matched_parent_contract_title: 'SAP Arena Master CBA 2026-2029',
      contract_start_date: '2026-01-01',
      contract_end_date: '2026-12-31',
      detected_years: ['2026', '2027'],
      selected_year: '2026',
      target_year: '2026',
      min_call_hours: 4,
      meal_penalty_trigger_hours: 5,
      turnaround_window_hours: 8,
      default_billing_mode: 'hourly',
      ...fringe.rates,
      fringe_flags: fringe.fringeFlags,
      missing_fringe_fields: fringe.missingFringeFields,
      rules_json: {
        min_call_hours: 4,
        daily_ot_after_hours: 8,
        ot_multiplier: 1.5,
        dt_multiplier: 2,
        overnight_dt_start: '00:00',
        overnight_dt_end: '07:00',
        meal_penalty_after_hours: 5,
        turnaround_hours: 8,
        consecutive_day_scope: 'BOTH',
      },
      explicit_rules_json: {
        min_call_hours: 4,
        consecutive_day_scope: 'BOTH',
      },
      parent_cba_seeded_fields: ['rules_json'],
      levels: [
        { level_number: 1, label: 'Stagehand', base_pay_rate: 45, show_call_rate: 180 },
        { level_number: 3, label: 'Steward', base_pay_rate: 55, show_call_rate: 220 },
      ],
      position_mappings: [
        { title: 'Steward', level_number: 3, hourly_rate: null, position_id: 9 },
      ],
      unmatched_roles: [],
      scheduled_cola: null,
      multi_year_warning: null,
      wage_schedule_found: true,
      notes: 'Extracted from Appendix A',
      warnings: [],
    }

    const draft = buildDraftFromCbaGeneration(generated, {
      id: null,
      contract_name: '',
      employer_id: '',
      is_active: true,
    })

    expect(draft.id).toBeNull()
    expect(draft.contract_name).toBe('SAP Arena Rate Sheet 2026')
    expect(draft.employer_id).toBe('emp-42')
    expect(draft.parent_contract_id).toBe('cba-123')
    expect(draft.vac_plan_rate).toBe(0.1)
    expect(draft.dues_rate).toBeNull()
    expect(draft._draftLevels).toHaveLength(30)
    expect(draft._parsedLevelNumbers).toEqual([1, 3])
    expect(draft._draftMappings?.[0]?.title).toBe('Steward')
    expect((draft.rules_json as Record<string, unknown>).consecutive_day_scope).toBe('BOTH')
  })
})
