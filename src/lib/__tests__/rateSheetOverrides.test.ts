import { describe, expect, it } from 'vitest'
import {
  computeEffectivePositionPay,
  formatLevelOptionLabel,
  resolveActiveOverrides,
  upsertDraftMappingLevel,
  type DraftLevelRate,
  type DraftOverrideItem,
  type PositionRef,
} from '../rateSheetOverrides'

const draftLevels: DraftLevelRate[] = [
  { level_number: 1, base_pay_rate: 45, show_call_rate: 0 },
  { level_number: 2, base_pay_rate: 52.5, show_call_rate: 210 },
  { level_number: 15, base_pay_rate: 74, show_call_rate: 310 },
  { level_number: 30, base_pay_rate: 95, show_call_rate: 0 },
]

const globalPositions: PositionRef[] = [
  { id: 10, position_title: 'Stagehand', level_number: 1 },
  { id: 20, position_title: 'Audio A1', level_number: 2 },
  { id: 30, position_title: 'Rigger', level_number: 2 },
]

describe('rateSheetOverrides — Levels 1-30 interactive dropdown & live effective pay', () => {
  it('formats Level 1-30 option labels with live draft hourly and show call rates', () => {
    expect(formatLevelOptionLabel(1, draftLevels)).toBe('Level 1 — $45.00/hr')
    expect(formatLevelOptionLabel(2, draftLevels)).toBe('Level 2 — $52.50/hr · Show $210.00')
    expect(formatLevelOptionLabel(15, draftLevels)).toBe('Level 15 — $74.00/hr · Show $310.00')
    expect(formatLevelOptionLabel(30, draftLevels)).toBe('Level 30 — $95.00/hr')
    expect(formatLevelOptionLabel(9, draftLevels)).toBe('Level 9 — $0.00/hr')
  })

  it('updates draft overrides cleanly, recalculates Effective Pay live, and resets to default without mutating global positions', () => {
    // Unsaved parser review mode starts with AI parsed mapping for Audio A1 -> L15
    let mappings: DraftOverrideItem[] = [{ title: 'Audio A1', level_number: 15, hourly_rate: null }]

    let active = resolveActiveOverrides({
      sheetId: null,
      draftMappings: mappings,
      positions: globalPositions,
    })

    // Audio A1 overrides global L2 -> L15 ($74/hr), while Rigger stays at default L2 ($52.50/hr)
    expect(
      computeEffectivePositionPay({
        position: globalPositions[1],
        activeOverrides: active,
        levelRates: draftLevels,
      })
    ).toMatchObject({ effectiveLevel: 15, hourlyRate: 74, showCallRate: 310, isManualOverride: true })

    expect(
      computeEffectivePositionPay({
        position: globalPositions[2],
        activeOverrides: active,
        levelRates: draftLevels,
      })
    ).toMatchObject({ effectiveLevel: 2, hourlyRate: 52.5, isManualOverride: false })

    // Admin switches Audio A1 from L15 to L30 in the interactive dropdown
    mappings = upsertDraftMappingLevel({
      currentMappings: mappings,
      position: globalPositions[1],
      nextLevel: 30,
    })
    active = resolveActiveOverrides({
      sheetId: null,
      draftMappings: mappings,
      positions: globalPositions,
    })
    expect(
      computeEffectivePositionPay({
        position: globalPositions[1],
        activeOverrides: active,
        levelRates: draftLevels,
      })
    ).toMatchObject({ effectiveLevel: 30, hourlyRate: 95, isManualOverride: true })

    // Global position object itself is untouched
    expect(globalPositions[1].level_number).toBe(2)

    // Switching back to global default level (2) or null cleanly removes the override
    mappings = upsertDraftMappingLevel({
      currentMappings: mappings,
      position: globalPositions[1],
      nextLevel: 2,
    })
    expect(mappings).toHaveLength(0)
  })
})
