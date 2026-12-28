import { describe, it, expect } from 'vitest'
import {
  auditStewardPayroll,
  computeMultiVenueExposureRadar,
  isSameEventShow,
} from '@/lib/stewardAudit'

describe('Multi-Venue 6th/7th-Day Exposure Radar (#10)', () => {
  it('matches multi-venue shows by explicit event_series OR fuzzy event title tokens', () => {
    expect(
      isSameEventShow(
        { id: '1', project_name: 'Tech Expo Hall A', event_series: 'GTC-2026' },
        { id: '2', project_name: 'Arena Keynote', event_series: 'gtc-2026' }
      )
    ).toBe(true)

    expect(
      isSameEventShow(
        { id: '1', project_name: 'NVIDIA Keynote 2026', event_series: null },
        { id: '2', project_name: 'NVIDIA Breakouts Hall B', event_series: null }
      )
    ).toBe(true)

    expect(
      isSameEventShow(
        { id: '1', project_name: 'NVIDIA Keynote', event_series: null },
        { id: '2', project_name: 'Symphony Gala', event_series: null }
      )
    ).toBe(false)
  })

  it('produces flashy Event alerts across multiple venues and muted Employer alerts across unrelated employer shows', () => {
    const crewMap = new Map([
      ['e1', { first_name: 'Sam', last_name: 'EventTech' }],
      ['e2', { first_name: 'Pat', last_name: 'EmployerTech' }],
    ])

    const activeShow = {
      id: 'show-cur',
      project_name: 'NVIDIA Keynote',
      event_series: 'NVIDIA-2026',
      employer_id: 'emp-1',
      venue_name: 'SAP Center',
    }

    // e1 worked 5 prior consecutive days on NVIDIA Breakouts at SJCC (different venue, same event_series!)
    // e2 worked 5 prior consecutive days on unrelated Employer 1 shows (different event, same employer_id!)
    const historyRows = [
      ...['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'].map((d) => ({
        employee_id: 'e1',
        date_worked: d,
        show_id: 'show-prev-evt',
        shows: {
          id: 'show-prev-evt',
          employer_id: 'emp-2',
          project_name: 'NVIDIA Expo',
          event_series: 'NVIDIA-2026',
          venue_name: 'SJCC',
        },
      })),
      ...['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'].map((d) => ({
        employee_id: 'e2',
        date_worked: d,
        show_id: 'show-prev-emp',
        shows: {
          id: 'show-prev-emp',
          employer_id: 'emp-1',
          project_name: 'Civic Symphony',
          event_series: null,
          venue_name: 'Civic Auditorium',
        },
      })),
    ]

    const radar = computeMultiVenueExposureRadar({
      show: activeShow,
      gridRows: [
        { employee_id: 'e1', date_worked: '2026-03-15' },
        { employee_id: 'e2', date_worked: '2026-03-15' },
      ],
      historyRows,
      crewMap,
    })

    expect(radar.totalExposedWorkers).toBe(2)
    expect(radar.eventAlerts).toHaveLength(1)
    expect(radar.eventAlerts[0].employeeId).toBe('e1')
    expect(radar.eventAlerts[0].streak).toBe(6)
    expect(radar.eventAlerts[0].venuesOrShows).toEqual(expect.arrayContaining(['SJCC', 'SAP Center']))

    expect(radar.employerAlerts).toHaveLength(1)
    expect(radar.employerAlerts[0].employeeId).toBe('e2')
    expect(radar.employerAlerts[0].streak).toBe(6)
  })

  it('respects consecutiveDayScope modes: OFF, EMPLOYER, NAMED_EVENT, and BOTH', () => {
    const crewMap = new Map([
      ['e1', { first_name: 'Sam', last_name: 'EventTech' }],
      ['e2', { first_name: 'Pat', last_name: 'EmployerTech' }],
    ])

    const activeShow = {
      id: 'show-cur',
      project_name: 'NVIDIA Keynote',
      event_series: 'NVIDIA-2026',
      employer_id: 'emp-1',
      venue_name: 'SAP Center',
    }

    const historyRows = [
      ...['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'].map((d) => ({
        employee_id: 'e1',
        date_worked: d,
        show_id: 'show-prev-evt',
        shows: {
          id: 'show-prev-evt',
          employer_id: 'emp-2',
          project_name: 'NVIDIA Expo',
          event_series: 'NVIDIA-2026',
          venue_name: 'SJCC',
        },
      })),
      ...['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'].map((d) => ({
        employee_id: 'e2',
        date_worked: d,
        show_id: 'show-prev-emp',
        shows: {
          id: 'show-prev-emp',
          employer_id: 'emp-1',
          project_name: 'Civic Symphony',
          event_series: null,
          venue_name: 'Civic Auditorium',
        },
      })),
    ]

    const baseArgs = {
      show: activeShow,
      gridRows: [
        { employee_id: 'e1', date_worked: '2026-03-15' },
        { employee_id: 'e2', date_worked: '2026-03-15' },
      ],
      historyRows,
      crewMap,
    }

    const offRadar = computeMultiVenueExposureRadar({
      ...baseArgs,
      rules: { consecutiveDayScope: 'OFF' },
    })
    expect(offRadar.totalExposedWorkers).toBe(0)
    expect(offRadar.eventAlerts).toHaveLength(0)
    expect(offRadar.employerAlerts).toHaveLength(0)

    const empOnly = computeMultiVenueExposureRadar({
      ...baseArgs,
      rules: { consecutiveDayScope: 'EMPLOYER' },
    })
    expect(empOnly.eventAlerts).toHaveLength(0)
    expect(empOnly.employerAlerts).toHaveLength(1)
    expect(empOnly.employerAlerts[0].employeeId).toBe('e2')

    const evtOnly = computeMultiVenueExposureRadar({
      ...baseArgs,
      rules: { consecutiveDayScope: 'NAMED_EVENT' },
    })
    expect(evtOnly.eventAlerts).toHaveLength(1)
    expect(evtOnly.eventAlerts[0].employeeId).toBe('e1')
    expect(evtOnly.employerAlerts).toHaveLength(0)

    const both = computeMultiVenueExposureRadar({
      ...baseArgs,
      rules: { consecutiveDayScope: 'BOTH' },
    })
    expect(both.eventAlerts).toHaveLength(1)
    expect(both.employerAlerts).toHaveLength(1)
    expect(both.totalExposedWorkers).toBe(2)
  })
})

describe('Pre-Payroll Anomaly Audit (#9)', () => {
  it('flags $0 rates, meal window review, overnight DT window, unverified walk-ins, and OT spikes without mutating hours', () => {
    const crewMap = new Map([
      ['e1', { first_name: 'Alex', last_name: 'Rivera' }],
      ['e2', { first_name: 'Jamie', last_name: 'Lee' }],
    ])

    const calls = [
      { id: 'c-night', call_start: '2026-04-01T02:00:00' },
      { id: 'c-day', call_start: '2026-04-01T09:00:00' },
    ]

    const audit = auditStewardPayroll({
      calls,
      crewMap,
      adpDone: new Set<string>(),
      rules: {
        mealPenaltyAfterHours: 5,
        overnightDtStart: '00:00',
        overnightDtEnd: '07:00',
      },
      gridRows: [
        {
          rowKey: 'r1',
          callId: 'c-night',
          employee_id: 'e1',
          asgStatus: 'CONFIRMED',
          date_worked: '2026-04-01',
          base_rate: 0, // triggers ZERO_RATE
          st_hours: 6, // > 5h with mp=0 triggers MISSING_MEAL_REVIEW + OVERNIGHT_DT_WINDOW
          ot_hours: 0,
          dt_hours: 0,
          hdr_hours: 0,
          mp_hours: 0,
          num_show_calls: 0,
        },
        {
          rowKey: 'r2',
          callId: 'c-day',
          employee_id: 'e2',
          asgStatus: 'WALK-IN', // triggers UNVERIFIED_WALK_IN
          date_worked: '2026-04-01',
          base_rate: 45,
          st_hours: 8,
          ot_hours: 7, // >= 6 premium hours & 15 total -> triggers OT_SPIKE
          dt_hours: 0,
          hdr_hours: 0,
          mp_hours: 1, // meal penalty entered -> no MISSING_MEAL_REVIEW
          num_show_calls: 0,
        },
      ],
    })

    expect(audit.isClean).toBe(false)
    expect(audit.criticalCount).toBe(1)
    expect(audit.countsByCode.ZERO_RATE).toBe(1)
    expect(audit.countsByCode.MISSING_MEAL_REVIEW).toBe(1)
    expect(audit.countsByCode.OVERNIGHT_DT_WINDOW).toBe(1)
    expect(audit.countsByCode.UNVERIFIED_WALK_IN).toBe(1)
    expect(audit.countsByCode.OT_SPIKE).toBe(1)
  })
})
