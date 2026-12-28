import { describe, expect, it } from 'vitest'
import {
  buildConsecutiveHistoryDays,
  buildRollingTenDayDates,
  getDayOfWeekShort,
} from '../consecutiveHistory'

describe('consecutiveHistory — 10-day rolling streak verification (ANTI-09)', () => {
  it('builds a chronological 10-day window ending on the flagged date across month boundaries', () => {
    const dates = buildRollingTenDayDates('2026-10-03')
    expect(dates).toHaveLength(10)
    expect(dates[0]).toBe('2026-09-24')
    expect(dates[9]).toBe('2026-10-03')
    expect(getDayOfWeekShort('2026-10-03')).toBe('Sat')
  })

  it('merges steward entries + confirmed dispatch calls, deduplicates, ignores cancelled/declined, and computes Day 1..Day 7+ streaks with Off/Gap resets', () => {
    const activeShow = {
      id: 'show-b',
      project_name: 'Summit Expo Hall',
      event_series: 'SUMMIT-2026',
      employer_id: 'emp-1',
      venue_name: 'Convention Center',
    }

    const stewardEntries = [
      // Earlier shift before a gap (Day 1 on Sept 24, then Off on Sept 25 & 26)
      {
        id: 'e0',
        show_id: 'show-other',
        date_worked: '2026-09-24',
        start_time: '08:00',
        end_time: '16:00',
        st_hours: 8,
        positions: { position_title: 'Stagehand' },
        shows: {
          id: 'show-other',
          project_name: 'Other Concert',
          employer_id: 'emp-2',
          venues: { venue_name: 'Arena' },
          employers: { legal_name: 'Other Co' },
        },
      },
      // Consecutive 7-day run: Sept 27 (Day 1) .. Oct 3 (Day 7) across 2 venues in SUMMIT-2026
      ...['2026-09-27', '2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02'].map(
        (d, i) => ({
          id: `e-${i + 1}`,
          show_id: i < 3 ? 'show-a' : 'show-b',
          date_worked: d,
          start_time: '08:00',
          end_time: '18:00',
          st_hours: 8,
          ot_hours: 2,
          positions: { position_title: 'Audio A1' },
          shows: {
            id: i < 3 ? 'show-a' : 'show-b',
            project_name: i < 3 ? 'Summit Keynote' : 'Summit Expo Hall',
            event_series: 'SUMMIT-2026',
            employer_id: 'emp-1',
            venues: { venue_name: i < 3 ? 'SAP Center' : 'Convention Center' },
            employers: { legal_name: 'Prod Co' },
          },
        })
      ),
    ]

    const callAssignments = [
      // Duplicate of Sept 30 steward entry -> must be deduplicated
      {
        id: 'asg-dup',
        status: 'confirmed',
        labor_calls: {
          id: 'lc-dup',
          show_id: 'show-b',
          call_start: '2026-09-30T08:00:00',
          positions: { position_title: 'Audio A1' },
          shows: {
            id: 'show-b',
            project_name: 'Summit Expo Hall',
            event_series: 'SUMMIT-2026',
            employer_id: 'emp-1',
            venues: { venue_name: 'Convention Center' },
            employers: { legal_name: 'Prod Co' },
          },
        },
      },
      // Declined call on Sept 26 -> must NOT break the Off/Gap
      {
        id: 'asg-declined',
        status: 'declined',
        labor_calls: {
          id: 'lc-dec',
          show_id: 'show-a',
          call_start: '2026-09-26T08:00:00',
          positions: { position_title: 'Audio A1' },
          shows: { id: 'show-a', project_name: 'Summit Keynote', employer_id: 'emp-1' },
        },
      },
      // Confirmed dispatch call on Oct 3 (Day 7) with no steward hours entered yet -> MUST appear
      {
        id: 'asg-day7',
        status: 'confirmed',
        labor_calls: {
          id: 'lc-day7',
          show_id: 'show-b',
          call_start: '2026-10-03T07:30:00',
          positions: { position_title: 'Audio A1' },
          shows: {
            id: 'show-b',
            project_name: 'Summit Expo Hall',
            event_series: 'SUMMIT-2026',
            employer_id: 'emp-1',
            venues: { venue_name: 'Convention Center' },
            employers: { legal_name: 'Prod Co' },
          },
        },
      },
    ]

    const days = buildConsecutiveHistoryDays({
      targetDateIso: '2026-10-03',
      activeShow,
      stewardEntries,
      callAssignments,
    })

    expect(days).toHaveLength(10)
    // Sept 24 worked (other employer/event)
    expect(days[0]).toMatchObject({ date: '2026-09-24', isGap: false, overallStreak: 1, eventStreak: 0, employerStreak: 0 })
    // Sept 25 & 26 are Off / Gap (declined call ignored)
    expect(days[1]).toMatchObject({ date: '2026-09-25', isGap: true, overallStreak: 0 })
    expect(days[2]).toMatchObject({ date: '2026-09-26', isGap: true, overallStreak: 0 })
    // Sept 30 deduplicated (only 1 shift, from STEWARD)
    const sept30 = days.find((d) => d.date === '2026-09-30')!
    expect(sept30.shifts).toHaveLength(1)
    expect(sept30.shifts[0].source).toBe('STEWARD')
    expect(sept30.eventStreak).toBe(4)
    // Oct 2 is Day 6
    expect(days[8]).toMatchObject({ date: '2026-10-02', overallStreak: 6, eventStreak: 6, employerStreak: 6 })
    // Oct 3 is Day 7 (from confirmed DISPATCH call) and marked isTargetDate
    expect(days[9]).toMatchObject({
      date: '2026-10-03',
      isTargetDate: true,
      overallStreak: 7,
      eventStreak: 7,
      employerStreak: 7,
    })
    expect(days[9].shifts[0]).toMatchObject({
      source: 'DISPATCH',
      startTime: '07:30',
      venueName: 'Convention Center',
      eventSeries: 'SUMMIT-2026',
    })
  })
})
