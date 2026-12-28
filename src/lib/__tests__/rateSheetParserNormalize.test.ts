import { describe, expect, it } from 'vitest'
import {
  buildFull30NormalizedLevels,
  synthesizeRateSheetLevelsAndOverrides,
} from '@/lib/rateSheetParserNormalize'

describe('rateSheetParserNormalize', () => {
  it('always produces normalized Levels 1-30 with base, OT, DT, and show call rates', () => {
    const levels = buildFull30NormalizedLevels(
      [
        { level_number: 1, label: 'Level 1', base_pay_rate: 44, show_call_rate: 180 },
        { level_number: 2, label: 'Level 2', base_pay_rate: 50, ot_rate: 76, dt_rate: 100 },
      ],
      { otMultiplier: 1.5, dtMultiplier: 2 }
    )

    expect(levels).toHaveLength(30)
    expect(levels[0]).toMatchObject({
      level_number: 1,
      base_pay_rate: 44,
      ot_rate: 66,
      dt_rate: 88,
      show_call_rate: 180,
    })
    expect(levels[1]).toMatchObject({
      level_number: 2,
      base_pay_rate: 50,
      ot_rate: 76,
      dt_rate: 100,
    })
    expect(levels[29]).toMatchObject({
      level_number: 30,
      base_pay_rate: 0,
      ot_rate: 0,
      dt_rate: 0,
      show_call_rate: 0,
    })
  })

  it('backfills Level rows from department titles (Stagehand, Loader, Dept Head, Steward, Rigger) and strips venue prefixes', () => {
    const globalPositions = [
      { id: 1, title: 'Stagehand', level: 1 },
      { id: 2, title: 'Loader', level: 2 },
      { id: 3, title: 'Department Head', level: 3 },
      { id: 4, title: 'Steward', level: 3 },
      { id: 5, title: 'Head Rigger', level: 4 },
    ]

    const res = synthesizeRateSheetLevelsAndOverrides({
      rawLevels: [],
      rawPositionMappings: [
        { title: 'SAP Stagehand', hourly_rate: 45, show_call_rate: 175 },
        { title: 'SAP Truck Loader', hourly_rate: 49 },
        { title: 'SAP Dept Head', hourly_rate: 55 },
        { title: 'SAP Steward', hourly_rate: 59 },
        { title: 'SAP Head Rigger', hourly_rate: 66 },
      ],
      rawUnmatchedRoles: [],
      globalPositions,
      knownPrefixes: ['SAP', 'SAP Center'],
      stripPrefixes: true,
      otMultiplier: 1.5,
      dtMultiplier: 2,
    })

    expect(res.backfilled_from_roles).toBe(true)
    expect(res.levels).toHaveLength(30)
    expect(res.levels[0]).toMatchObject({
      level_number: 1,
      base_pay_rate: 45,
      ot_rate: 67.5,
      dt_rate: 90,
      show_call_rate: 175,
    })
    expect(res.levels[1]).toMatchObject({ level_number: 2, base_pay_rate: 49 })
    expect(res.levels[2]).toMatchObject({ level_number: 3, base_pay_rate: 55 })
    expect(res.levels[3]).toMatchObject({ level_number: 4, base_pay_rate: 66 })
    expect(res.parsed_level_numbers).toEqual([1, 2, 3, 4])

    // Steward ($59) differs from Level 3 ($55), so it becomes a clean canonical override with ZERO venue prefix
    expect(res.position_mappings).toEqual([
      {
        title: 'Steward',
        level_number: 3,
        hourly_rate: 59,
        position_id: 4,
      },
    ])
  })
})
