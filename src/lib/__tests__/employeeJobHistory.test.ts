import { describe, it, expect } from 'vitest'
import {
  buildEmployeeJobHistory,
  filterJobHistoryByDays,
  isShowPayrollLocked,
  summarizeEmployeeJobHistory,
  type RawLaborCallAssignmentHistoryRow,
  type RawStewardJobHistoryRow,
} from '@/lib/employeeJobHistory'

describe('employeeJobHistory', () => {
  it('deduplicates by show_id + date with reconciled steward_time_entries overriding raw labor_calls and sorts newest-first with MM-DD-YY dates', () => {
    const stewardEntries: RawStewardJobHistoryRow[] = [
      {
        id: 'st-1',
        show_id: 'show-1',
        date_worked: '2026-12-20',
        level_number: 2,
        base_rate: 47.45,
        show_call_rate: 0,
        start_time: '08:00',
        end_time: '18:00',
        st_hours: 8,
        ot_hours: 2,
        dt_hours: 0,
        meals: 1,
        reconciled: true,
        positions: { position_title: 'Camera Op' },
        shows: {
          id: 'show-1',
          project_name: 'Winter Keynote',
          job_number: '2026-101',
          status: 'open',
          venues: { venue_name: 'SAP Center' },
          employers: { legal_name: 'Team San Jose' },
        },
      },
    ]

    const callAssignments: RawLaborCallAssignmentHistoryRow[] = [
      // Duplicate of show-1 on 2026-12-20 -> MUST be overridden by steward entry
      {
        id: 'asg-dup',
        status: 'confirmed',
        labor_calls: {
          id: 'lc-dup',
          show_id: 'show-1',
          resolved_level: 2,
          base_pay_rate: 47.45,
          call_start: '2026-12-20T16:00:00Z',
          call_end: '2026-12-21T07:59:00Z',
          positions: { position_title: 'Camera Op' },
          shows: {
            id: 'show-1',
            project_name: 'Winter Keynote',
            job_number: '2026-101',
            status: 'open',
            venues: { venue_name: 'SAP Center' },
            employers: { legal_name: 'Team San Jose' },
          },
        },
      },
      // Separate confirmed upcoming show -> MUST be kept and sorted newest-first
      {
        id: 'asg-2',
        status: 'confirmed',
        labor_calls: {
          id: 'lc-2',
          show_id: 'show-2',
          resolved_level: 1,
          base_pay_rate: 40.56,
          call_start: '2026-12-22T17:00:00Z',
          call_end: '2026-12-23T07:59:00Z',
          positions: { position_title: 'Carpenter' },
          shows: {
            id: 'show-2',
            project_name: 'Holiday Concert',
            job_number: '2026-102',
            status: 'completed',
            venues: { venue_name: 'Civic Auditorium' },
            employers: { legal_name: 'AEG Live' },
          },
        },
      },
      // Declined / passed assignment -> MUST be excluded
      {
        id: 'asg-declined',
        status: 'day_off',
        labor_calls: {
          id: 'lc-3',
          show_id: 'show-3',
          call_start: '2026-12-21T17:00:00Z',
          shows: { id: 'show-3', project_name: 'Should Not Appear' },
        },
      },
    ]

    const rows = buildEmployeeJobHistory({
      stewardEntries,
      callAssignments,
      referenceDateIso: '2026-12-26',
    })

    expect(rows).toHaveLength(2)
    // Newest-first
    expect(rows[0].showId).toBe('show-2')
    expect(rows[0].dateDisplay).toBe('12-22-26')
    expect(rows[0].source).toBe('CALL')
    expect(rows[0].isPayrollLocked).toBe(true)

    expect(rows[1].showId).toBe('show-1')
    expect(rows[1].dateDisplay).toBe('12-20-26')
    expect(rows[1].source).toBe('STEWARD')
    expect(rows[1].reconciled).toBe(true)
    expect(rows[1].totalHours).toBe(10)
    // Access OT_RATE ceiling on $47.45 = $71.18 -> 8*47.45 + 2*71.18 = 521.96
    expect(Number(rows[1].subtotal.toFixed(2))).toBe(521.96)
    expect(rows[1].isPayrollLocked).toBe(false)
  })

  it('highlights shifts inside a rolling 10-day consecutive streak and flags Day 6/7+', () => {
    const dates = [
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ]
    const stewardEntries: RawStewardJobHistoryRow[] = dates.map((d, idx) => ({
      id: `s-${idx}`,
      show_id: 'show-streak',
      date_worked: d,
      st_hours: 8,
      base_rate: 40,
      reconciled: true,
      shows: { id: 'show-streak', project_name: '7-Day Festival', status: 'open' },
    }))

    const rows = buildEmployeeJobHistory({
      stewardEntries,
      callAssignments: [],
      referenceDateIso: '2026-12-23',
    })

    // Sorted newest-first -> rows[0] is Day 7 (2026-12-23), rows[1] is Day 6 (2026-12-22)
    expect(rows[0].consecutiveDayNumber).toBe(7)
    expect(rows[0].isSixthOrSeventhDay).toBe(true)
    expect(rows[0].inRolling10DayStreak).toBe(true)

    expect(rows[1].consecutiveDayNumber).toBe(6)
    expect(rows[1].isSixthOrSeventhDay).toBe(true)
    expect(rows[1].inRolling10DayStreak).toBe(true)

    expect(rows[6].consecutiveDayNumber).toBe(1)
    expect(rows[6].isSixthOrSeventhDay).toBe(false)
    expect(rows[6].inRolling10DayStreak).toBe(true)

    const summary = summarizeEmployeeJobHistory(rows)
    expect(summary.shiftCount).toBe(7)
    expect(summary.totalHours).toBe(56)
    expect(summary.maxConsecutiveStreak).toBe(7)
    expect(summary.rolling10DayStreakCount).toBe(7)
  })

  it('filters correctly by 10, 30, 90, and 0 (All) days and locks completed/locked shows', () => {
    const stewardEntries: RawStewardJobHistoryRow[] = [
      { id: '1', show_id: 's1', date_worked: '2026-12-24', st_hours: 8, shows: { id: 's1', project_name: 'Recent' } },
      { id: '2', show_id: 's2', date_worked: '2026-12-05', st_hours: 6, shows: { id: 's2', project_name: 'Mid' } },
      { id: '3', show_id: 's3', date_worked: '2026-10-15', st_hours: 4, shows: { id: 's3', project_name: 'Old' } },
      { id: '4', show_id: 's4', date_worked: '2026-01-10', st_hours: 8, shows: { id: 's4', project_name: 'Ancient' } },
    ]

    const all = buildEmployeeJobHistory({
      stewardEntries,
      callAssignments: [],
      referenceDateIso: '2026-12-26',
    })

    expect(filterJobHistoryByDays(all, 10, '2026-12-26')).toHaveLength(1)
    expect(filterJobHistoryByDays(all, 30, '2026-12-26')).toHaveLength(2)
    expect(filterJobHistoryByDays(all, 90, '2026-12-26')).toHaveLength(3)
    expect(filterJobHistoryByDays(all, 0, '2026-12-26')).toHaveLength(4)

    expect(isShowPayrollLocked({ status: 'completed' })).toBe(true)
    expect(isShowPayrollLocked({ pipeline_stage: 'locked' })).toBe(true)
    expect(isShowPayrollLocked({ payroll_status: 'paid' })).toBe(true)
    expect(isShowPayrollLocked({ status: 'open', pipeline_stage: 'dispatched' })).toBe(false)
  })
})
