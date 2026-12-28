import { describe, expect, it } from 'vitest'
import {
  buildVenueEmployerPrefixList,
  detectSkillPrefixWarning,
  filterAndSortSkills,
  isUnassignedSkillLevel,
  matchesSkillFuzzy,
  type SkillFilterRow,
} from '@/lib/skillGovernance'

const SKILLS: SkillFilterRow[] = [
  { id: 1, position_title: 'Steward', department: 'Steward', level_number: 5, default_level: 5 },
  { id: 2, position_title: 'audio A1', department: 'Audio', level_number: 4, default_level: 4 },
  { id: 3, position_title: 'Rigger - Up', department: 'Rigging', level_number: 6, default_level: 6 },
  { id: 4, position_title: 'General Hand', department: 'Stagehand', level_number: 0, default_level: 0 },
]

describe('skillGovernance', () => {
  it('detects venue and employer prefixes and suggests canonical clean names', () => {
    const prefixes = buildVenueEmployerPrefixList(
      ['SAP Center', 'San Jose Convention Center'],
      ['AEG Presents', 'Encore Global']
    )

    const sapWarn = detectSkillPrefixWarning('SAP Steward', prefixes)
    expect(sapWarn).not.toBeNull()
    expect(sapWarn?.suggestedCleanName).toBe('Steward')

    const encoreWarn = detectSkillPrefixWarning('Encore - Audio A1', prefixes)
    expect(encoreWarn).not.toBeNull()
    expect(encoreWarn?.suggestedCleanName).toBe('Audio A1')

    expect(detectSkillPrefixWarning('Audio A1', prefixes)).toBeNull()
    expect(detectSkillPrefixWarning('Rigger - Up', prefixes)).toBeNull()
  })

  it('sorts skills alphabetically A-Z by default and filters by level or unassigned', () => {
    const allSorted = filterAndSortSkills(SKILLS)
    expect(allSorted.map((s) => s.position_title)).toEqual([
      'audio A1',
      'General Hand',
      'Rigger - Up',
      'Steward',
    ])

    const unassigned = filterAndSortSkills(SKILLS, { levelFilter: 'unassigned' })
    expect(unassigned.map((s) => s.id)).toEqual([4])
    expect(isUnassignedSkillLevel(SKILLS[3])).toBe(true)

    const lvl5 = filterAndSortSkills(SKILLS, { levelFilter: 5 })
    expect(lvl5.map((s) => s.id)).toEqual([1])
  })

  it('fuzzy-matches skill names, typos, and call-sheet aliases', () => {
    const aliasMap = new Map<number, string[]>([[2, ['FOH Sound', 'Head Audio']]])
    const foundByAlias = filterAndSortSkills(SKILLS, {
      query: 'FOH Sound',
      aliasesByPositionId: aliasMap,
    })
    expect(foundByAlias.map((s) => s.id)).toEqual([2])

    expect(matchesSkillFuzzy(SKILLS[2], 'Riger Up')).toBe(true)
    expect(matchesSkillFuzzy(SKILLS[0], 'Stewrd')).toBe(true)
  })
})
