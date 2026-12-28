import { describe, expect, it } from 'vitest'
import {
  appendOrIncrementRole,
  matchPosition,
  parseQuickCallLine,
  type DynamicPositionRef,
} from '@/lib/quickCallLineParser'

describe('quickCallLineParser', () => {
  const mockPositions: DynamicPositionRef[] = [
    { id: 101, position_title: 'Rigger', level_number: 3, skill_id: 11 },
    { id: 102, position_title: 'Stagehand', level_number: 2, skill_id: 12 },
    { id: 103, position_title: 'Truck Loader', level_number: 1, skill_id: 13 },
    { id: 104, position_title: 'Audio A1', level_number: 5, skill_id: 14 },
    { id: 105, position_title: 'Video V1', level_number: 5, skill_id: 15 },
    { id: 106, position_title: 'Spot Operator', level_number: 2, skill_id: 16, aliases: ['Spot Op'] },
    { id: 107, position_title: 'Carpenter', level_number: 2, skill_id: 17 },
  ]

  const mockLevelRates = [
    { level_number: 1, base_pay_rate: 35.0 },
    { level_number: 2, base_pay_rate: 40.0 },
    { level_number: 3, base_pay_rate: 45.0 },
    { level_number: 5, base_pay_rate: 55.0 },
  ]

  it('parses comma-separated shorthand with plural role names ("8 riggers, 24 hands, 8 loaders")', () => {
    const res = parseQuickCallLine(
      '8 riggers, 24 hands, 8 loaders',
      mockPositions,
      { levelRates: mockLevelRates }
    )

    expect(res.unmatched).toHaveLength(0)
    expect(res.matched).toHaveLength(3)

    expect(res.matched[0]).toEqual({
      position_id: 101,
      role_name: 'Rigger',
      headcount: 8,
      level: 3,
      base_pay_rate: 45.0,
      skill_id: 11,
      matched_token: 'riggers',
    })

    expect(res.matched[1]).toEqual({
      position_id: 102,
      role_name: 'Stagehand',
      headcount: 24,
      level: 2,
      base_pay_rate: 40.0,
      skill_id: 12,
      matched_token: 'hands',
    })

    expect(res.matched[2]).toEqual({
      position_id: 103,
      role_name: 'Truck Loader',
      headcount: 8,
      level: 1,
      base_pay_rate: 35.0,
      skill_id: 13,
      matched_token: 'loaders',
    })
  })

  it('parses "4 x Audio A1, 2 V1" with exact / compound match and multiplier syntax', () => {
    const res = parseQuickCallLine(
      '4 x Audio A1, 2 V1',
      mockPositions,
      { levelRates: mockLevelRates }
    )

    expect(res.unmatched).toHaveLength(0)
    expect(res.matched).toHaveLength(2)

    expect(res.matched[0]).toMatchObject({
      position_id: 104,
      role_name: 'Audio A1',
      headcount: 4,
      level: 5,
      base_pay_rate: 55.0,
    })

    expect(res.matched[1]).toMatchObject({
      position_id: 105,
      role_name: 'Video V1',
      headcount: 2,
      level: 5,
      base_pay_rate: 55.0,
    })
  })

  it('parses newline and semicolon separated entries', () => {
    const text = '12 Stagehands; 2 Audio A1\n1 Video V1'
    const res = parseQuickCallLine(text, mockPositions, { levelRates: mockLevelRates })

    expect(res.unmatched).toHaveLength(0)
    expect(res.matched).toHaveLength(3)
    expect(res.matched[0].headcount).toBe(12)
    expect(res.matched[1].headcount).toBe(2)
    expect(res.matched[2].headcount).toBe(1)
  })

  it('matches role aliases dynamically (Spot Op -> Spot Operator)', () => {
    const res = parseQuickCallLine('4 spot ops', mockPositions, { levelRates: mockLevelRates })
    expect(res.matched).toHaveLength(1)
    expect(res.matched[0].role_name).toBe('Spot Operator')
    expect(res.matched[0].headcount).toBe(4)
  })

  it('returns unmatched tokens so the UI can warn in plain English', () => {
    const res = parseQuickCallLine(
      '8 riggers, 3 laser_technicians, 1 Carpenter',
      mockPositions,
      { levelRates: mockLevelRates }
    )

    expect(res.matched).toHaveLength(2)
    expect(res.matched[0].role_name).toBe('Rigger')
    expect(res.matched[1].role_name).toBe('Carpenter')

    expect(res.unmatched).toHaveLength(1)
    expect(res.unmatched[0]).toEqual({
      token: 'laser_technicians',
      raw: '3 laser_technicians',
      headcount: 3,
    })
  })

  it('resolves override rates from rate_sheet_position_overrides when present', () => {
    const overrides = [
      {
        rate_sheet_id: 'sheet-1',
        position_id: '101',
        override_hourly_rate: 49.5,
        override_level: 4,
      },
    ]

    const res = parseQuickCallLine('2 riggers', mockPositions, {
      rateSheetId: 'sheet-1',
      levelRates: mockLevelRates,
      overrides,
    })

    expect(res.matched).toHaveLength(1)
    expect(res.matched[0].base_pay_rate).toBe(49.5)
    expect(res.matched[0].level).toBe(4)
  })

  describe('appendOrIncrementRole (Role Quick-Chips)', () => {
    it('sets "1 [Role]" when shorthand is currently empty', () => {
      const res = appendOrIncrementRole('', 'Rigger', mockPositions)
      expect(res).toBe('1 Rigger')
    })

    it('increments headcount when role already exists in shorthand', () => {
      const step1 = appendOrIncrementRole('8 riggers', 'Rigger', mockPositions)
      expect(step1).toBe('9 riggers')

      const step2 = appendOrIncrementRole('8 riggers, 24 hands', 'Rigger', mockPositions)
      expect(step2).toBe('9 riggers, 24 hands')
    })

    it('appends with comma when role is not yet in shorthand', () => {
      const res = appendOrIncrementRole('8 riggers, 24 hands', 'Truck Loader', mockPositions)
      expect(res).toBe('8 riggers, 24 hands, 1 Truck Loader')
    })

    it('parses multi-role batch shorthand suitable for Fast Call Builder', () => {
      const parsed = parseQuickCallLine('8 riggers, 24 hands, 8 loaders, 2 A1', mockPositions, {
        levelRates: mockLevelRates,
      })
      expect(parsed.matched).toHaveLength(4)
      expect(parsed.unmatched).toHaveLength(0)
      const totalHeadcount = parsed.matched.reduce((sum, item) => sum + item.headcount, 0)
      expect(totalHeadcount).toBe(42)
    })
  })
})
