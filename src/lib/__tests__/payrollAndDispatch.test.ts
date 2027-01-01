import { describe, it, expect } from 'vitest'
import {
  calcAccessOtRate,
  calcDtRate,
  calcHdtRate,
  calculateShiftPayroll,
  normalizePlanRate,
  roundCurrency,
} from '@/lib/payrollMath'
import {
  buildConsolidatedCallGroups,
  buildIsoFromDateAndTime,
  compareByReferralTierAndSeniority,
  distributeAssignmentsToCalls,
  findVacationBlock,
  isAssignmentNeedingReconfirmation,
  isAssignmentReconfirmSent,
  mapContactChannelToDbChannel,
  pickAutofillCandidates,
  resolveCallWindow,
  resolveCandidateStatus,
  resolvePreferredContactChannel,
  type CallAssignmentRecord,
  type CrewMemberRecord,
  type LaborCallRecord,
} from '@/lib/dispatchCandidates'

describe('Access-ported Payroll Math Formulas', () => {
  it('computes OT_RATE = Int(-100 * (cRate * 1.5) * 1) / -100 rounding half-cents up without float drift', () => {
    // Odd-cent rates where cRate * 1.5 produces .xx5 -> must round UP to next cent
    expect(calcAccessOtRate(38.41)).toBe(57.62) // 57.615 -> 57.62
    expect(calcAccessOtRate(48.21)).toBe(72.32) // 72.315 -> 72.32
    expect(calcAccessOtRate(19.99)).toBe(29.99) // 29.985 -> 29.99

    // Even-cent rates where cRate * 1.5 is exact -> must NOT falsely round up due to IEEE-754 drift
    expect(calcAccessOtRate(40.0)).toBe(60.0)
    expect(calcAccessOtRate(20.02)).toBe(30.03)
    expect(calcAccessOtRate(38.42)).toBe(57.63)
    expect(calcAccessOtRate(0)).toBe(0)
  })

  it('computes DT_RATE = cRate * 2 and HDT_RATE = cRate * 2.5 (and honors custom multipliers)', () => {
    expect(calcDtRate(40)).toBe(80)
    expect(calcDtRate(38.41)).toBe(76.82)
    expect(calcHdtRate(40)).toBe(100)
    expect(calcHdtRate(38.41)).toBe(96.025)

    // Configurable multiplier override (zero hardcoding)
    expect(calcHdtRate(40, 3.0)).toBe(120)
  })

  it('normalizes benefit plan percentages whether stored as decimal or whole percent', () => {
    expect(normalizePlanRate(0.1)).toBe(0.1)
    expect(normalizePlanRate(10)).toBe(0.1)
    expect(normalizePlanRate(0.04)).toBe(0.04)
    expect(normalizePlanRate(4)).toBe(0.04)
    expect(normalizePlanRate(null)).toBe(0)
    expect(normalizePlanRate(-5)).toBe(0)
  })

  it('calculates HrsSubToT, MP_TOT, REC_TOT, ShCallSubToT, TA_SubToT, SPEC_R_TOT, CSubTotal, VacTot, Gross, Flex, 401k, and Dues', () => {
    const result = calculateShiftPayroll(
      {
        cRate: 38.41,
        showCallRate: 195.0,
        stHours: 8,
        otHours: 2,
        dtHours: 1,
        hdtHours: 2,
        mpHours: 1,
        recPremHours: 1,
        recSpecRate: 25,
        numShowCalls: 1,
        numExtShows: 1,
        showCallSpecAmount: 15,
        spSho1Hours: 1,
        spSho1Rate: 50,
        spSho2Hours: 1,
        spSho2Rate: 30,
        taRate1: 45,
        taRate1Hours: 2,
        taRateSpec: 20,
        specialRate: 55,
        specialRateHours: 2,
        specialRate2: 60,
        specialRate2Hours: 1,
      },
      {
        vacPlanRate: 0.1,
        flexPlanRate: 0.12,
        retPlanRate: 0.06,
        trainingFundRate: 0.01,
        duesRate: 0.04,
      }
    )

    // Base derived rates
    expect(result.OT_RATE).toBe(57.62)
    expect(result.DT_RATE).toBe(76.82)
    expect(result.HDT_RATE).toBe(96.025)

    // Component subtotals
    const expectedHrs = 8 * 38.41 + 2 * 57.62 + 1 * 76.82 + 2 * 96.025
    expect(result.HrsSubToT).toBeCloseTo(expectedHrs, 4)

    const expectedMp = 1 * 38.41
    expect(result.MP_TOT).toBeCloseTo(expectedMp, 4)

    const expectedRec = 1 * 38.41 + 25
    expect(result.REC_TOT).toBeCloseTo(expectedRec, 4)

    const expectedShCall = 1 * 195 + 1 * 57.62 + 15 + 50 + 30
    expect(result.ShCallSubToT).toBeCloseTo(expectedShCall, 4)

    const expectedTa = 2 * 45 + 20
    expect(result.TA_SubToT).toBeCloseTo(expectedTa, 4)

    const expectedSpec = 2 * 55 + 1 * 60
    expect(result.SPEC_R_TOT).toBeCloseTo(expectedSpec, 4)

    // CSubTotal -> VacTot -> Gross -> Benefits & Dues
    const expectedCSubTotal =
      expectedHrs + expectedMp + expectedRec + expectedShCall + expectedTa + expectedSpec
    expect(result.CSubTotal).toBeCloseTo(expectedCSubTotal, 4)

    const expectedVac = expectedCSubTotal * 0.1
    expect(result.VacTot).toBeCloseTo(expectedVac, 4)

    const expectedGross = expectedCSubTotal + expectedVac
    expect(result.Gross).toBeCloseTo(expectedGross, 4)

    expect(result.Flex).toBeCloseTo(expectedGross * 0.12, 4)
    expect(result.Ret401k).toBeCloseTo(expectedGross * 0.06, 4)
    expect(result.TrainingFund).toBeCloseTo(expectedGross * 0.01, 4)
    expect(result.Dues).toBeCloseTo(expectedGross * 0.04, 4)
    expect(roundCurrency(result.Gross)).toBe(roundCurrency(expectedGross))
  })

  it('keeps # Meals count strictly excluded from SubTot/Gross math and separate from paid MP (1.0 hr x Base Rate)', () => {
    const withoutMeals = calculateShiftPayroll(
      { cRate: 50, stHours: 8, otHours: 2, dtHours: 1, meals: null, mpHours: 0 },
      { vacPlanRate: 0.1 }
    )
    const withMealsCount = calculateShiftPayroll(
      { cRate: 50, stHours: 8, otHours: 2, dtHours: 1, meals: 2.5, mpHours: 0 },
      { vacPlanRate: 0.1 }
    )
    const withPaidMp = calculateShiftPayroll(
      { cRate: 50, stHours: 8, otHours: 2, dtHours: 1, meals: 2.5, mpHours: 1 },
      { vacPlanRate: 0.1 }
    )

    expect(withMealsCount.CSubTotal).toBe(withoutMeals.CSubTotal)
    expect(withMealsCount.Gross).toBe(withoutMeals.Gross)
    expect(withMealsCount.MP_TOT).toBe(0)

    expect(withPaidMp.MP_TOT).toBe(50) // 1.0 hr x Base Rate
    expect(withPaidMp.CSubTotal).toBe(withoutMeals.CSubTotal + 50)
  })
})

describe('Dispatch Candidate Helpers (src/lib/dispatchCandidates.ts)', () => {
  const targetCall: LaborCallRecord = {
    id: 'call-target',
    position_id: 10,
    call_start: '2026-08-10T14:00:00',
    call_end: null, // defaults to 23:59
    headcount_needed: 2,
  }

  const morningOpenEndCall: LaborCallRecord = {
    id: 'call-morning-open',
    position_id: 11,
    call_start: '2026-08-10T08:00:00',
    call_end: null, // defaults to 23:59 -> overlaps 14:00 call!
    shows: { project_name: 'Arena Rock Tour', job_number: '2608001' },
  }

  const morningExplicitEndCall: LaborCallRecord = {
    id: 'call-morning-closed',
    position_id: 12,
    call_start: '2026-08-10T08:00:00',
    call_end: '2026-08-10T12:00:00', // finishes before 14:00 -> no overlap
    shows: { project_name: 'Morning Load-In', job_number: '2608002' },
  }

  const cancelledOverlapCall: LaborCallRecord = {
    id: 'call-cancelled',
    position_id: 13,
    call_start: '2026-08-10T13:00:00',
    call_end: '2026-08-10T22:00:00',
    cancelled_at: '2026-08-09T10:00:00Z',
    shows: { project_name: 'Cancelled Show', job_number: '2608099' },
  }

  const callById = new Map<string, LaborCallRecord>([
    ['call-target', targetCall],
    ['call-morning-open', morningOpenEndCall],
    ['call-morning-closed', morningExplicitEndCall],
    ['call-cancelled', cancelledOverlapCall],
  ])

  const targetWindow = resolveCallWindow(targetCall.call_start, targetCall.call_end, '23:59')

  it('resolves all 5 candidate status states and respects 23:59 default end-time double-booking blocks', () => {
    // 1. Booked: [Show Name] via 23:59 default call end-time block
    const booked = resolveCandidateStatus({
      employeeId: 'e-booked',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [
        { id: 'a1', call_id: 'call-morning-open', employee_id: 'e-booked', status: 'confirmed' },
      ],
      callById,
      blackouts: [],
      unavailabilities: [],
      defaultCallEndTime: '23:59',
    })
    expect(booked.kind).toBe('BOOKED')
    expect(booked.label).toBe('[C] 2608001 - Arena Rock Tour')
    expect(booked.showName).toBe('Arena Rock Tour')

    // Non-overlapping explicit end-time call -> Available
    const nonOverlap = resolveCandidateStatus({
      employeeId: 'e-open',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [
        { id: 'a2', call_id: 'call-morning-closed', employee_id: 'e-open', status: 'confirmed' },
      ],
      callById,
      blackouts: [],
      unavailabilities: [],
      defaultCallEndTime: '23:59',
    })
    expect(nonOverlap.kind).toBe('AVAILABLE')
    expect(nonOverlap.label).toBe('Available')

    // Cancelled conflicting call is ignored -> Available
    const cancelledCheck = resolveCandidateStatus({
      employeeId: 'e-canc',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [
        { id: 'a-canc', call_id: 'call-cancelled', employee_id: 'e-canc', status: 'confirmed' },
      ],
      callById,
      blackouts: [],
      unavailabilities: [],
      defaultCallEndTime: '23:59',
    })
    expect(cancelledCheck.kind).toBe('AVAILABLE')

    // 2. Vacation / Day Off via employee_unavailability
    const vacUnavail = resolveCandidateStatus({
      employeeId: 'e-vac1',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [],
      callById,
      blackouts: [],
      unavailabilities: [{ employee_id: 'e-vac1', unavailable_date: '2026-08-10', reason: 'PTO' }],
    })
    expect(vacUnavail.kind).toBe('VACATION')
    expect(vacUnavail.label).toBe('Vacation / Day Off')
    expect(vacUnavail.detail).toBe('PTO')

    // 3. Declined (supports both live DB 'day_off' and legacy 'declined')
    const declined = resolveCandidateStatus({
      employeeId: 'e-dec',
      callId: 'call-target',
      targetWindow,
      assignments: [{ id: 'a3', call_id: 'call-target', employee_id: 'e-dec', status: 'day_off' }],
      allAssignments: [{ id: 'a3', call_id: 'call-target', employee_id: 'e-dec', status: 'day_off' }],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(declined.kind).toBe('DECLINED')
    expect(declined.label).toBe('Declined')

    // 4. Passed (only for this call)
    const passed = resolveCandidateStatus({
      employeeId: 'e-pass',
      callId: 'call-target',
      targetWindow,
      assignments: [{ id: 'a4', call_id: 'call-target', employee_id: 'e-pass', status: 'passed' }],
      allAssignments: [{ id: 'a4', call_id: 'call-target', employee_id: 'e-pass', status: 'passed' }],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(passed.kind).toBe('PASSED')
    expect(passed.label).toBe('Passed')

    // Passed on this show (different call on same show)
    const passedShow = resolveCandidateStatus({
      employeeId: 'e-pass-show',
      callId: 'call-target',
      targetWindow,
      assignments: [{ id: 'a4b', call_id: 'call-other', employee_id: 'e-pass-show', status: 'passed' }],
      allAssignments: [{ id: 'a4b', call_id: 'call-other', employee_id: 'e-pass-show', status: 'passed' }],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(passedShow.kind).toBe('PASSED')
    expect(passedShow.label).toBe('Passed')
    expect(passedShow.detail).toBe('Passed on this show (remains available for other calls)')

    // Declined on this show (different call on same show)
    const declinedShow = resolveCandidateStatus({
      employeeId: 'e-dec-show',
      callId: 'call-target',
      targetWindow,
      assignments: [{ id: 'a3b', call_id: 'call-other', employee_id: 'e-dec-show', status: 'day_off' }],
      allAssignments: [{ id: 'a3b', call_id: 'call-other', employee_id: 'e-dec-show', status: 'day_off' }],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(declinedShow.kind).toBe('DECLINED')
    expect(declinedShow.label).toBe('Declined')
    expect(declinedShow.detail).toBe('Declined call on this show')

    // 5. Available
    const avail = resolveCandidateStatus({
      employeeId: 'e-avail',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(avail.kind).toBe('AVAILABLE')
    expect(avail.label).toBe('Available')

    // 6. Grouped/bulk block detects Passed on sibling call ID and sets hasVacationBlock when booked + vacation overlap
    const groupedPassed = resolveCandidateStatus({
      employeeId: 'e-grp-pass',
      callId: 'call-target',
      targetCallIds: ['call-target', 'call-sibling'],
      targetWindow,
      assignments: [{ id: 'a5', call_id: 'call-sibling', employee_id: 'e-grp-pass', status: 'passed' }],
      allAssignments: [{ id: 'a5', call_id: 'call-sibling', employee_id: 'e-grp-pass', status: 'passed' }],
      callById,
      blackouts: [],
      unavailabilities: [],
    })
    expect(groupedPassed.kind).toBe('PASSED')

    const bookedWithVacation = resolveCandidateStatus({
      employeeId: 'e-both',
      callId: 'call-target',
      targetWindow,
      assignments: [],
      allAssignments: [
        { id: 'a6', call_id: 'call-morning-open', employee_id: 'e-both', status: 'offered' },
      ],
      callById,
      blackouts: [],
      unavailabilities: [{ employee_id: 'e-both', unavailable_date: '2026-08-10', reason: 'Vacation' }],
    })
    expect(bookedWithVacation.kind).toBe('BOOKED')
    expect(bookedWithVacation.hasVacationBlock).toBe(true)
    expect(bookedWithVacation.conflictStatus).toBe('offered')
  })

  it('detects vacation blocks from both multi-day employee_blackouts and single-day employee_unavailability', () => {
    const blkHit = findVacationBlock(
      'e1',
      targetWindow,
      [{ employee_id: 'e1', start_at: '2026-08-09', end_at: '2026-08-12', reason: 'Out of State' }],
      []
    )
    expect(blkHit?.reason).toBe('Out of State')

    const blkMiss = findVacationBlock(
      'e1',
      targetWindow,
      [{ employee_id: 'e1', start_at: '2026-08-12', end_at: '2026-08-15', reason: 'Later Trip' }],
      []
    )
    expect(blkMiss).toBeNull()
  })

  it('sorts candidates strictly by Referral List Tier (Member -> Overhire), Skill Priority Tier, Seniority #, then Last Name', () => {
    const roster: Array<CrewMemberRecord & { tier: number }> = [
      { id: 'oh-1', is_overhire: true, tier: 1, sen_number: 2, last_name: 'Aaron' },
      { id: 'mem-t2', is_overhire: false, tier: 2, sen_number: 1, last_name: 'Baker' },
      { id: 'mem-t1-sen20', is_overhire: false, tier: 1, sen_number: 20, last_name: 'Clark' },
      { id: 'mem-t1-sen10-z', is_overhire: false, tier: 1, sen_number: 10, last_name: 'Zeta' },
      { id: 'mem-t1-sen10-a', is_overhire: false, tier: 1, sen_number: 10, last_name: 'Alpha' },
    ]
    const sorted = [...roster].sort(compareByReferralTierAndSeniority)
    expect(sorted.map((x) => x.id)).toEqual([
      'mem-t1-sen10-a',
      'mem-t1-sen10-z',
      'mem-t1-sen20',
      'mem-t2',
      'oh-1',
    ])
  })

  it('consolidates matching group calls, distributes bulk assignments by remaining capacity, and autofills qualified Available crew only', () => {
    const c1: LaborCallRecord = {
      id: 'grp-1',
      position_id: 10,
      call_start: '2026-08-10T15:00:00Z',
      call_end: '2026-08-11T00:00:00Z',
      headcount_needed: 2,
    }
    const c2: LaborCallRecord = {
      id: 'grp-2',
      position_id: 10,
      call_start: '2026-08-10T15:00:00Z',
      call_end: '2026-08-11T00:00:00Z',
      headcount_needed: 3,
    }
    const existingAssigns: CallAssignmentRecord[] = [
      {
        id: 'a1',
        call_id: 'grp-1',
        employee_id: 'e1',
        status: 'confirmed',
        needs_reconfirmation: true,
        reconfirmation_sent_at: null,
      },
      {
        id: 'a2',
        call_id: 'grp-2',
        employee_id: 'e2',
        status: 'offered',
        needs_reconfirmation: true,
        reconfirmation_sent_at: '2026-08-10T09:00:00Z',
      },
    ]

    const groups = buildConsolidatedCallGroups(
      [c1, c2],
      existingAssigns,
      () => 'Audio A1',
      'DATE',
      '23:59'
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]._groupedCallIds).toEqual(['grp-1', 'grp-2'])
    expect(groups[0].headcount_needed).toBe(5)
    expect(groups[0]._activeAssignments).toHaveLength(2)
    expect(groups[0]._reconfirmPendingCount).toBe(1)
    expect(isAssignmentNeedingReconfirmation(existingAssigns[0])).toBe(true)
    expect(isAssignmentReconfirmSent(existingAssigns[1])).toBe(true)

    // Distribution fills remaining 1 slot on grp-1 first, then remaining 2 slots on grp-2
    const dist = distributeAssignmentsToCalls(['e3', 'e4', 'e5'], [c1, c2], existingAssigns)
    expect(dist).toEqual([
      { call_id: 'grp-1', employee_id: 'e3' },
      { call_id: 'grp-2', employee_id: 'e4' },
      { call_id: 'grp-2', employee_id: 'e5' },
    ])

    // Autofill strictly filters to qualified + AVAILABLE crew sorted by tier & seniority
    const picks = pickAutofillCandidates({
      targetCalls: [c1, c2],
      requiredSkillId: 10,
      neededCount: 2,
      crew: [
        { id: 'e1', is_overhire: false, sen_number: 1, active: true, last_name: 'Assigned' },
        { id: 'e-unqual', is_overhire: false, sen_number: 2, active: true, last_name: 'Unqualified' },
        { id: 'e-vac', is_overhire: false, sen_number: 3, active: true, last_name: 'Vacation' },
        { id: 'e-oh', is_overhire: true, sen_number: 4, active: true, last_name: 'Overhire' },
        { id: 'e-mem', is_overhire: false, sen_number: 12, active: true, last_name: 'Member' },
      ],
      empSkills: [
        { employee_id: 'e1', skill_id: 10, priority_tier: 1 },
        { employee_id: 'e-vac', skill_id: 10, priority_tier: 1 },
        { employee_id: 'e-oh', skill_id: 10, priority_tier: 1 },
        { employee_id: 'e-mem', skill_id: 10, priority_tier: 1 },
      ],
      assignments: existingAssigns,
      allAssignments: existingAssigns,
      callById: new Map([
        ['grp-1', c1],
        ['grp-2', c2],
      ]),
      blackouts: [],
      unavailabilities: [{ employee_id: 'e-vac', unavailable_date: '2026-08-10', reason: 'Off' }],
      defaultCallEndTime: '23:59',
    })
    expect(picks.map((p) => p.id)).toEqual(['e-mem', 'e-oh'])
  })

  it('resolves preferred contact channels and maps them to Postgres check-constraint values', () => {
    const push = resolvePreferredContactChannel({ id: '1', preferred_contact_method: 'web_push' })
    expect(push.label).toBe('Instant Work Call Web Push')
    expect(push.compactLabel).toBe('Push')
    expect(push.pillLabel).toBe('App Push')
    expect(mapContactChannelToDbChannel(push.kind)).toBe('push')

    const email = resolvePreferredContactChannel({ id: '2', preferred_contact_method: 'email', email: 'a@b.com' })
    expect(email.label).toBe('Email')
    expect(email.compactLabel).toBe('Email')
    expect(email.pillLabel).toBe('Email')
    expect(mapContactChannelToDbChannel(email.kind)).toBe('email')

    const callOnly = resolvePreferredContactChannel({ id: '2b', preferred_contact_method: 'call', phone: '555-9999' })
    expect(callOnly.label).toBe('Phone/SMS')
    expect(callOnly.pillLabel).toBe('Call')
    expect(mapContactChannelToDbChannel(callOnly.kind)).toBe('sms')

    const sms = resolvePreferredContactChannel({ id: '3', phone: '555-1234', notify_enabled: true })
    expect(sms.label).toBe('Phone/SMS')
    expect(sms.compactLabel).toBe('SMS')
    expect(sms.pillLabel).toBe('SMS')
    expect(mapContactChannelToDbChannel(sms.kind)).toBe('sms')

    const unset = resolvePreferredContactChannel({ id: '4' })
    expect(unset.pillLabel).toBe('SMS')

    const iso = buildIsoFromDateAndTime('2026-08-10', '08:00', '', '23:59')
    expect(iso.effectiveEndHHMM).toBe('23:59')
    expect(new Date(iso.callEndIso).getTime()).toBeGreaterThan(new Date(iso.callStartIso).getTime())

    const explicitEnd = buildIsoFromDateAndTime('2026-08-10', '08:00', '16:30', '23:59')
    expect(explicitEnd.effectiveEndHHMM).toBe('16:30')
    expect(new Date(explicitEnd.callEndIso).getTime()).toBeGreaterThan(
      new Date(explicitEnd.callStartIso).getTime()
    )
  })
})
