import { describe, it, expect } from 'vitest'
import {
  computeStewardTimeEntriesSync,
  isConfirmedStatus,
  isUnconfirmedAssigned,
  updateStewardEntriesForPositionChange,
  INACTIVE_ASSIGNMENT_STATUSES,
  type StewardTimeEntryRow,
} from '@/lib/dispatchConfirmStewardSync'
import type { CallAssignmentRecord, LaborCallRecord } from '@/lib/dispatchCandidates'
import type {
  RateEngineLevelRateRef,
  RateEngineOverrideRef,
  RateEnginePositionRef,
} from '@/lib/rateSheetRules'

describe('Dispatch Confirm & Steward Grid Sync Engine', () => {
  const showId = 'test-show-123'
  const showStartDate = '2026-10-09'

  const mockPositions: RateEnginePositionRef[] = [
    { id: 101, position_title: 'Audio Lead (A1)', level_number: 5 },
    { id: 102, position_title: 'Lighting Tech (L2)', level_number: 3 },
    { id: 103, position_title: 'Video Wall Tech', level_number: 4 },
  ]

  const mockLevelRates: RateEngineLevelRateRef[] = [
    { contract_id: 'rs-1', level_number: 3, base_pay_rate: 38.5, show_call_rate: 154.0 },
    { contract_id: 'rs-1', level_number: 4, base_pay_rate: 42.0, show_call_rate: 168.0 },
    { contract_id: 'rs-1', level_number: 5, base_pay_rate: 48.0, show_call_rate: 192.0 },
  ]

  const mockOverrides: RateEngineOverrideRef[] = [
    { rate_sheet_id: 'rs-1', position_id: 103, override_level: 5, override_hourly_rate: 50.0 },
  ]

  const mockCalls: LaborCallRecord[] = [
    {
      id: 'call-1',
      show_id: showId,
      position_id: 101,
      call_start: '2026-10-09T08:00:00',
      call_end: '2026-10-09T16:00:00',
      headcount_needed: 1,
    },
    {
      id: 'call-2',
      show_id: showId,
      position_id: 102,
      call_start: '2026-10-09T09:30:00',
      call_end: '2026-10-09T17:30:00',
      headcount_needed: 1,
    },
    {
      id: 'call-3',
      show_id: showId,
      position_id: 103,
      call_start: '2026-10-10T12:00:00',
      call_end: '2026-10-10T20:00:00',
      headcount_needed: 1,
    },
  ]

  it('detects confirmed status correctly regardless of casing', () => {
    expect(isConfirmedStatus('confirmed')).toBe(true)
    expect(isConfirmedStatus('CONFIRMED')).toBe(true)
    expect(isConfirmedStatus('accepted')).toBe(true)
    expect(isConfirmedStatus('ACCEPTED')).toBe(true)
    expect(isConfirmedStatus('offered')).toBe(false)
    expect(isConfirmedStatus('passed')).toBe(false)
    expect(isConfirmedStatus('day_off')).toBe(false)
    expect(isConfirmedStatus(null)).toBe(false)
    expect(isConfirmedStatus(undefined)).toBe(false)
  })

  it('seeds steward_time_entries for confirmed assignments with start_time, rate, and null end_time', () => {
    const assignments: CallAssignmentRecord[] = [
      { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' },
      { id: 'asg-2', call_id: 'call-2', employee_id: 'emp-20', status: 'confirmed' },
    ]

    const plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments,
      existingEntries: [],
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    expect(plan.toInsert).toHaveLength(2)
    expect(plan.toUpdate).toHaveLength(0)
    expect(plan.matchedExistingCount).toBe(0)
    expect(plan.preservedHoursCount).toBe(0)

    // Call 1 check: Audio Lead L5 ($48.00/hr)
    const row1 = plan.toInsert.find((r) => r.employee_id === 'emp-10')!
    expect(row1).toBeDefined()
    expect(row1.show_id).toBe(showId)
    expect(row1.position_id).toBe(101)
    expect(row1.date_worked).toBe('2026-10-09')
    expect(row1.start_time).toBe('08:00')
    expect(row1.end_time).toBeNull() // Critical: steward must enter end_time manually
    expect(row1.base_rate).toBe(48.0)
    expect(row1.level_number).toBe(5)
    expect(row1.st_hours).toBe(0)
    expect(row1.ot_hours).toBe(0)
    expect(row1.dt_hours).toBe(0)
    expect(row1.meals).toBeNull()

    // Call 2 check: Lighting Tech L3 ($38.50/hr)
    const row2 = plan.toInsert.find((r) => r.employee_id === 'emp-20')!
    expect(row2).toBeDefined()
    expect(row2.position_id).toBe(102)
    expect(row2.date_worked).toBe('2026-10-09')
    expect(row2.start_time).toBe('09:30')
    expect(row2.end_time).toBeNull()
    expect(row2.base_rate).toBe(38.5)
    expect(row2.level_number).toBe(3)
    expect(row2.st_hours).toBe(0)

    expect(plan.summary).toContain('Seeded 2 steward time entries')
  })

  it('is completely idempotent when executed repeatedly (zero duplicate inserts or updates)', () => {
    const assignments: CallAssignmentRecord[] = [
      { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' },
      { id: 'asg-2', call_id: 'call-2', employee_id: 'emp-20', status: 'confirmed' },
    ]

    // Simulate entries that were inserted previously
    const existingEntries: StewardTimeEntryRow[] = [
      {
        id: 'ste-1',
        show_id: showId,
        employee_id: 'emp-10',
        position_id: 101,
        date_worked: '2026-10-09',
        start_time: '08:00',
        end_time: null,
        level_number: 5,
        base_rate: 48.0,
        show_call_rate: 192.0,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        meals: null,
      },
      {
        id: 'ste-2',
        show_id: showId,
        employee_id: 'emp-20',
        position_id: 102,
        date_worked: '2026-10-09',
        start_time: '09:30',
        end_time: null,
        level_number: 3,
        base_rate: 38.5,
        show_call_rate: 154.0,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        meals: null,
      },
    ]

    const plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments,
      existingEntries,
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    expect(plan.toInsert).toHaveLength(0)
    expect(plan.toUpdate).toHaveLength(0)
    expect(plan.matchedExistingCount).toBe(2)
    expect(plan.preservedHoursCount).toBe(0)
    expect(plan.summary).toContain('Steward grid is already up to date')
  })

  it('strictly preserves existing steward logged hours, end_time, and meal penalties without overwriting', () => {
    const assignments: CallAssignmentRecord[] = [
      { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' },
    ]

    // The steward has already logged shift details into the grid!
    const existingEntries: StewardTimeEntryRow[] = [
      {
        id: 'ste-1',
        show_id: showId,
        employee_id: 'emp-10',
        position_id: 101,
        date_worked: '2026-10-09',
        start_time: '07:45', // Steward manually adjusted start
        end_time: '19:15', // Steward entered actual end time
        level_number: 5,
        base_rate: 48.0,
        show_call_rate: 192.0,
        st_hours: 8,
        ot_hours: 2.5,
        dt_hours: 1,
        hdr_hours: 0,
        meals: 2,
        mp_hours: 1.5,
      },
    ]

    const plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments,
      existingEntries,
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    expect(plan.toInsert).toHaveLength(0)
    // toUpdate must NEVER contain hours or end_time
    expect(plan.toUpdate).toHaveLength(0)
    expect(plan.matchedExistingCount).toBe(1)
    expect(plan.preservedHoursCount).toBe(1)
    expect(plan.summary).toContain('1 with logged hours preserved')
  })

  it('handles incremental confirmation: preserves existing hours on confirmed calls while seeding newly confirmed ones', () => {
    const assignments: CallAssignmentRecord[] = [
      { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' }, // existing
      { id: 'asg-2', call_id: 'call-2', employee_id: 'emp-20', status: 'offered' }, // offered -> ignored by confirmed sync
      { id: 'asg-3', call_id: 'call-3', employee_id: 'emp-30', status: 'confirmed' }, // newly confirmed!
    ]

    const existingEntries: StewardTimeEntryRow[] = [
      {
        id: 'ste-1',
        show_id: showId,
        employee_id: 'emp-10',
        position_id: 101,
        date_worked: '2026-10-09',
        start_time: '08:00',
        end_time: '16:30',
        level_number: 5,
        base_rate: 48.0,
        st_hours: 8,
        ot_hours: 0.5,
        meals: 1,
      },
    ]

    const plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments,
      existingEntries,
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    // Only Call 3 for emp-30 should be seeded
    expect(plan.toInsert).toHaveLength(1)
    expect(plan.toInsert[0].employee_id).toBe('emp-30')
    expect(plan.toInsert[0].position_id).toBe(103)
    expect(plan.toInsert[0].date_worked).toBe('2026-10-10')
    expect(plan.toInsert[0].start_time).toBe('12:00')
    expect(plan.toInsert[0].end_time).toBeNull()
    expect(plan.toInsert[0].st_hours).toBe(0)
    // Custom hourly override check from mockOverrides: $50.00/hr
    expect(plan.toInsert[0].base_rate).toBe(50.0)

    expect(plan.matchedExistingCount).toBe(1)
    expect(plan.preservedHoursCount).toBe(1)
    expect(plan.summary).toContain('Seeded 1 steward time entry')
    expect(plan.summary).toContain('Preserved 1 existing steward logged hour record')
  })

  it('safely handles multiple calls on the same day for the same technician without collisions', () => {
    const multiCalls: LaborCallRecord[] = [
      {
        id: 'call-load-in',
        show_id: showId,
        position_id: 101,
        call_start: '2026-10-09T08:00:00',
        call_end: '2026-10-09T12:00:00',
      },
      {
        id: 'call-show',
        show_id: showId,
        position_id: 102,
        call_start: '2026-10-09T18:00:00',
        call_end: '2026-10-09T23:00:00',
      },
    ]

    const assignments: CallAssignmentRecord[] = [
      { id: 'asg-a', call_id: 'call-load-in', employee_id: 'emp-99', status: 'confirmed' },
      { id: 'asg-b', call_id: 'call-show', employee_id: 'emp-99', status: 'confirmed' },
    ]

    // Step 1: Initial sync seeds 2 entries for the same employee on the same date
    const initialPlan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: multiCalls,
      assignments,
      existingEntries: [],
      positions: mockPositions,
      levelRates: mockLevelRates,
    })

    expect(initialPlan.toInsert).toHaveLength(2)
    expect(initialPlan.toInsert[0].start_time).toBe('08:00')
    expect(initialPlan.toInsert[1].start_time).toBe('18:00')

    // Step 2: Simulate steward entering hours on the first shift
    const simulatedSaved: StewardTimeEntryRow[] = [
      {
        id: 'ste-shift-1',
        show_id: showId,
        employee_id: 'emp-99',
        position_id: 101,
        date_worked: '2026-10-09',
        start_time: '08:00',
        end_time: '12:00',
        level_number: 5,
        base_rate: 48.0,
        show_call_rate: 192.0,
        st_hours: 4,
      },
      {
        id: 'ste-shift-2',
        show_id: showId,
        employee_id: 'emp-99',
        position_id: 102,
        date_worked: '2026-10-09',
        start_time: '18:00',
        end_time: null,
        level_number: 3,
        base_rate: 38.5,
        show_call_rate: 154.0,
        st_hours: 0,
      },
    ]

    // Step 3: Re-running sync preserves shift 1 hours and produces zero duplicate inserts
    const repeatPlan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: multiCalls,
      assignments,
      existingEntries: simulatedSaved,
      positions: mockPositions,
      levelRates: mockLevelRates,
    })

    expect(repeatPlan.toInsert).toHaveLength(0)
    expect(repeatPlan.toUpdate).toHaveLength(0)
    expect(repeatPlan.matchedExistingCount).toBe(2)
    expect(repeatPlan.preservedHoursCount).toBe(1)
  })

  it('correctly identifies unconfirmed assigned crew using isUnconfirmedAssigned', () => {
    // Eligible unconfirmed assignments
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'offered' })).toBe(true)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'OFFERED' })).toBe(true)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'assigned' })).toBe(true)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'pending' })).toBe(true)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: '' })).toBe(true)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: null })).toBe(true)

    // Already confirmed
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'confirmed' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'CONFIRMED' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'accepted' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'ACCEPTED' })).toBe(false)

    // Inactive statuses
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'passed' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'declined' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'day_off' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'cancelled' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: 'emp-1', status: 'withdrawn' })).toBe(false)

    // Missing employee_id
    expect(isUnconfirmedAssigned({ employee_id: null, status: 'offered' })).toBe(false)
    expect(isUnconfirmedAssigned({ employee_id: '', status: 'offered' })).toBe(false)
    expect(isUnconfirmedAssigned(null)).toBe(false)
  })

  it('idempotent steward_time_entries seeding: preserves existing steward hours while seeding new confirmed assignments', () => {
    // Scenario:
    // Tech 1 (emp-10) is confirmed; steward already entered 8.0 ST, 2.5 OT, 1.0 DT, 2 meals, and 1.5 MP hours with end_time '19:30'
    // Tech 2 (emp-20) was 'offered' and is now confirmed via "Confirm All Assigned"
    // Tech 3 (emp-30) is also confirmed
    const existingStewardRow: StewardTimeEntryRow = {
      id: 'steward-row-10',
      show_id: showId,
      employee_id: 'emp-10',
      position_id: 101,
      archived_position_title: 'Audio Lead (A1)',
      date_worked: '2026-10-09',
      start_time: '08:00',
      end_time: '19:30',
      level_number: 5,
      base_rate: 48.0,
      show_call_rate: 192.0,
      st_hours: 8.0,
      ot_hours: 2.5,
      dt_hours: 1.0,
      hdr_hours: 0,
      meals: 2,
      mp_hours: 1.5,
      num_show_calls: 0,
    }

    const allConfirmedAssignments: CallAssignmentRecord[] = [
      { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' },
      { id: 'asg-2', call_id: 'call-2', employee_id: 'emp-20', status: 'confirmed' },
      { id: 'asg-3', call_id: 'call-3', employee_id: 'emp-30', status: 'confirmed' },
    ]

    // Step 1: Execute sync with existing steward row for Tech 1 and newly confirmed Tech 2 & Tech 3
    const step1Plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments: allConfirmedAssignments,
      existingEntries: [existingStewardRow],
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    // Assertions for Step 1:
    // Exactly 2 new rows inserted (for emp-20 and emp-30)
    expect(step1Plan.toInsert).toHaveLength(2)
    expect(step1Plan.matchedExistingCount).toBe(1)
    expect(step1Plan.preservedHoursCount).toBe(1)
    expect(step1Plan.toUpdate).toHaveLength(0) // Zero updates because emp-10's metadata is already intact

    // Verify Tech 2 (emp-20) inserted correctly
    const insertedTech2 = step1Plan.toInsert.find((r) => r.employee_id === 'emp-20')!
    expect(insertedTech2).toBeDefined()
    expect(insertedTech2.position_id).toBe(102)
    expect(insertedTech2.date_worked).toBe('2026-10-09')
    expect(insertedTech2.start_time).toBe('09:30')
    expect(insertedTech2.end_time).toBeNull() // Left for steward to enter
    expect(insertedTech2.base_rate).toBe(38.5)
    expect(insertedTech2.level_number).toBe(3)
    expect(insertedTech2.st_hours).toBe(0)
    expect(insertedTech2.ot_hours).toBe(0)
    expect(insertedTech2.dt_hours).toBe(0)
    expect(insertedTech2.meals).toBeNull()

    // Verify Tech 3 (emp-30) inserted correctly with custom rate override ($50/hr)
    const insertedTech3 = step1Plan.toInsert.find((r) => r.employee_id === 'emp-30')!
    expect(insertedTech3).toBeDefined()
    expect(insertedTech3.position_id).toBe(103)
    expect(insertedTech3.date_worked).toBe('2026-10-10')
    expect(insertedTech3.start_time).toBe('12:00')
    expect(insertedTech3.end_time).toBeNull()
    expect(insertedTech3.base_rate).toBe(50.0)
    expect(insertedTech3.st_hours).toBe(0)

    // Verify plain-English summary describes newly seeded rows and preserved records
    expect(step1Plan.summary).toBe(
      'Seeded 2 steward time entries with call start times and pay rates. Preserved 1 existing steward logged hour record.'
    )

    // Step 2: Idempotency Verification
    // Simulate that all 3 rows now exist in the database (with simulated IDs)
    const simulatedDatabaseEntries: StewardTimeEntryRow[] = [
      existingStewardRow,
      {
        id: 'steward-row-20',
        show_id: showId,
        employee_id: 'emp-20',
        position_id: 102,
        date_worked: '2026-10-09',
        start_time: '09:30',
        end_time: null,
        level_number: 3,
        base_rate: 38.5,
        show_call_rate: 154.0,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        meals: null,
      },
      {
        id: 'steward-row-30',
        show_id: showId,
        employee_id: 'emp-30',
        position_id: 103,
        date_worked: '2026-10-10',
        start_time: '12:00',
        end_time: null,
        level_number: 5,
        base_rate: 50.0,
        show_call_rate: 192.0,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        meals: null,
      },
    ]

    // Re-run sync with identical confirmed assignments
    const step2Plan = computeStewardTimeEntriesSync({
      showId,
      showStartDate,
      rateSheetId: 'rs-1',
      calls: mockCalls,
      assignments: allConfirmedAssignments,
      existingEntries: simulatedDatabaseEntries,
      positions: mockPositions,
      overrides: mockOverrides,
      levelRates: mockLevelRates,
    })

    // Zero new inserts, zero updates, all 3 matched, tech 1's hours still preserved
    expect(step2Plan.toInsert).toHaveLength(0)
    expect(step2Plan.toUpdate).toHaveLength(0)
    expect(step2Plan.matchedExistingCount).toBe(3)
    expect(step2Plan.preservedHoursCount).toBe(1)
    expect(step2Plan.summary).toBe(
      'Steward grid is already up to date (3 confirmed assignments verified, 1 with logged hours preserved).'
    )
  })

  describe('updateStewardEntriesForPositionChange', () => {
    it('returns updatedCount 0 when no target assignments are present', async () => {
      const mockSupabase = {} as any
      const res = await updateStewardEntriesForPositionChange({
        supabase: mockSupabase,
        showId: 'show-1',
        callIds: ['call-999'],
        calls: [],
        assignments: [],
        newPositionId: 200,
        newPositionTitle: 'A1 Audio',
        newLevelNumber: 6,
        newBaseRate: 55.0,
      })
      expect(res.success).toBe(true)
      expect(res.updatedCount).toBe(0)
    })

    it('updates matching steward_time_entries with new position and pay rate without touching hours', async () => {
      let updatedPayload: any = null
      let updatedIds: any = null

      const mockSupabase = {
        from: (table: string) => {
          if (table === 'steward_time_entries') {
            return {
              select: () => ({
                eq: () => ({
                  in: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'entry-1',
                          employee_id: 'emp-10',
                          date_worked: '2026-10-09',
                          position_id: 101,
                          start_time: '08:00',
                          st_hours: 8,
                          ot_hours: 2,
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
              update: (patch: any) => {
                updatedPayload = patch
                return {
                  in: (_col: string, ids: string[]) => {
                    updatedIds = ids
                    return Promise.resolve({ error: null })
                  },
                }
              },
            }
          }
          return {}
        },
      } as any

      const calls: LaborCallRecord[] = [
        {
          id: 'call-1',
          show_id: 'show-1',
          position_id: 101,
          call_start: '2026-10-09T08:00:00',
          headcount_needed: 1,
        },
      ]
      const assignments: CallAssignmentRecord[] = [
        { id: 'asg-1', call_id: 'call-1', employee_id: 'emp-10', status: 'confirmed' },
      ]

      const res = await updateStewardEntriesForPositionChange({
        supabase: mockSupabase,
        showId: 'show-1',
        callIds: ['call-1'],
        calls,
        assignments,
        newPositionId: 105,
        newPositionTitle: 'Technical Director',
        newLevelNumber: 7,
        newBaseRate: 62.5,
        newShowCallRate: 250.0,
      })

      expect(res.success).toBe(true)
      expect(res.updatedCount).toBe(1)
      expect(updatedIds).toEqual(['entry-1'])
      expect(updatedPayload).toEqual({
        position_id: 105,
        archived_position_title: 'Technical Director',
        level_number: 7,
        base_rate: 62.5,
        show_call_rate: 250.0,
      })
      // Notice: entered hours (st_hours, ot_hours, etc.) were NOT passed in updatedPayload!
      expect(updatedPayload.st_hours).toBeUndefined()
      expect(updatedPayload.ot_hours).toBeUndefined()
    })
  })
})
