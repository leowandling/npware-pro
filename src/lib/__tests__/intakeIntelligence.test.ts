import { describe, it, expect } from 'vitest'
import {
  buildEmployerFormatPromptHint,
  learnEmployerFormatMemory,
  matchEmployerRememberedPosition,
  predictCallSheetSkillGaps,
} from '@/lib/intakeIntelligence'

describe('Employer Format Memory (#1)', () => {
  const positions = [
    { id: 10, position_title: 'Audio A1', skill_id: 100 },
    { id: 11, position_title: 'Hand', skill_id: 101 },
  ]

  it('learns role aliases, silos, and typical start times from confirmed call sheets and matches them on future intakes', () => {
    const learned = learnEmployerFormatMemory({
      existing: {},
      positions,
      rawHeaderSnippet: 'ACME PRODUCTIONS CALL SHEET\nMain Ballroom',
      calls: [
        { role_name: 'FOH Eng', position_id: '10', silo: 'Grand Ballroom', start_time: '07:00' },
        { role_name: 'Gen Labor', position_id: '11', silo: 'Grand Ballroom', start_time: '07:00' },
      ],
    })

    expect(learned.sampleCount).toBe(1)
    expect(learned.defaultSilos).toEqual(['Grand Ballroom'])
    expect(learned.layoutSignature?.typicalStartTime).toBe('07:00')
    expect(learned.layoutSignature?.prefersRoomSilo).toBe(true)

    expect(matchEmployerRememberedPosition('FOH Eng.', learned, positions)).toBe('10')
    expect(matchEmployerRememberedPosition('gen   labor', learned, positions)).toBe('11')
    expect(matchEmployerRememberedPosition('Unknown Role', learned, positions)).toBe('')

    const hint = buildEmployerFormatPromptHint(learned)
    expect(hint).toContain('Audio A1')
    expect(hint).toContain('Grand Ballroom')
    expect(hint).toContain('07:00')
  })
})

describe('Crew Headcount & Skill Gap Prediction (#4)', () => {
  it('flags CRITICAL shortfall, TIGHT supply, and HEALTHY coverage accounting for overlapping bookings and vacations', () => {
    const positions = [
      { id: 1, position_title: 'Audio A1', skill_id: 10 },
      { id: 2, position_title: 'Hand', skill_id: 20 },
    ]
    const skills = [
      { id: 10, skill_name: 'Audio A1' },
      { id: 20, skill_name: 'Hand' },
    ]
    const crew = [
      { id: 'c1', active: true },
      { id: 'c2', active: true },
      { id: 'c3', active: true },
      { id: 'c4', active: true },
      { id: 'c5', active: true },
      { id: 'c6', active: true },
      { id: 'c7', active: true },
    ]
    const empSkills = [
      // 3 qualified Audio A1s: c1 (booked), c2 (vacation), c3 (available)
      { employee_id: 'c1', skill_id: 10 },
      { employee_id: 'c2', skill_id: 10 },
      { employee_id: 'c3', skill_id: 10 },
      // 5 qualified Hands: c3, c4, c5, c6, c7 (all available)
      { employee_id: 'c3', skill_id: 20 },
      { employee_id: 'c4', skill_id: 20 },
      { employee_id: 'c5', skill_id: 20 },
      { employee_id: 'c6', skill_id: 20 },
      { employee_id: 'c7', skill_id: 20 },
    ]
    const existingCalls = [
      { id: 'call-ex', call_start: '2026-09-10T08:00:00', call_end: null },
    ]
    const existingAssignments = [
      { id: 'asg-1', call_id: 'call-ex', employee_id: 'c1', status: 'confirmed' },
    ]
    const unavailabilities = [
      { employee_id: 'c2', unavailable_date: '2026-09-10', reason: 'Vacation' },
    ]

    const forecast = predictCallSheetSkillGaps({
      calls: [
        { date: '2026-09-10', start_time: '09:00', end_time: '23:59', qty: 2, position_id: '1' },
        { date: '2026-09-10', start_time: '09:00', end_time: '23:59', qty: 2, position_id: '2' },
      ],
      positions,
      skills,
      crew,
      empSkills,
      existingCalls,
      existingAssignments,
      blackouts: [],
      unavailabilities,
    })

    expect(forecast.criticalCount).toBe(1)
    expect(forecast.totalShortfall).toBe(1)
    expect(forecast.healthyCount).toBe(1)

    // Sorted CRITICAL first
    const a1Row = forecast.rows[0]
    expect(a1Row.positionTitle).toBe('Audio A1')
    expect(a1Row.totalQualified).toBe(3)
    expect(a1Row.bookedCount).toBe(1)
    expect(a1Row.vacationCount).toBe(1)
    expect(a1Row.availableCount).toBe(1)
    expect(a1Row.shortfall).toBe(1)
    expect(a1Row.severity).toBe('CRITICAL')

    const handRow = forecast.rows[1]
    expect(handRow.positionTitle).toBe('Hand')
    expect(handRow.availableCount).toBe(5)
    expect(handRow.severity).toBe('HEALTHY')
  })
})
