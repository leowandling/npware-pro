import { describe, it, expect } from 'vitest'
import {
  filterAndSortStewards,
  formatStewardLabel,
  isStewardQualified,
  matchesStewardFuzzy,
  type StewardCandidate,
} from '@/lib/stewardFilter'

describe('Steward Filtering, A-Z Sorting, and Fuzzy Search', () => {
  const sampleCrew: StewardCandidate[] = [
    {
      id: 'c-zoe',
      first_name: 'Zoe',
      last_name: 'Alvarez',
      phone: '(408) 555-0192',
      sen_number: 104,
      role: 'CREW',
      active: true,
    },
    {
      id: 'c-marcus',
      first_name: 'Marcus',
      last_name: 'Bennett',
      phone: '408-555-0144',
      sen_number: 22,
      role: 'STEWARD',
      active: true,
    },
    {
      id: 'c-elena',
      first_name: 'Elena',
      last_name: 'Chavez',
      phone: '650-555-0881',
      sen_number: 512,
      role: 'CREW',
      is_steward: true,
      active: true,
    },
    {
      id: 'c-regular',
      first_name: 'Derek',
      last_name: 'Miller',
      phone: '415-555-0999',
      sen_number: 300,
      role: 'CREW',
      active: true,
    },
    {
      id: 'c-inactive',
      first_name: 'Sam',
      last_name: 'Adams',
      phone: '408-555-0000',
      sen_number: 5,
      role: 'STEWARD',
      active: false,
    },
  ]

  const stewardSkillIds = new Set<string>(['c-zoe'])

  it('filters to Steward-qualified active crew only by default and sorts alphabetically A-Z', () => {
    expect(isStewardQualified(sampleCrew[0], stewardSkillIds)).toBe(true)
    expect(isStewardQualified(sampleCrew[1], stewardSkillIds)).toBe(true)
    expect(isStewardQualified(sampleCrew[2], stewardSkillIds)).toBe(true)
    expect(isStewardQualified(sampleCrew[3], stewardSkillIds)).toBe(false)

    const result = filterAndSortStewards({
      crew: sampleCrew,
      stewardSkillEmployeeIds: stewardSkillIds,
      showAllCrew: false,
      searchQuery: '',
    })

    expect(result.map((c) => formatStewardLabel(c))).toEqual([
      'Alvarez, Zoe',
      'Bennett, Marcus',
      'Chavez, Elena',
    ])
  })

  it('includes all active crew sorted A-Z when Show all crew is enabled', () => {
    const result = filterAndSortStewards({
      crew: sampleCrew,
      stewardSkillEmployeeIds: stewardSkillIds,
      showAllCrew: true,
      searchQuery: '',
    })

    expect(result.map((c) => formatStewardLabel(c))).toEqual([
      'Alvarez, Zoe',
      'Bennett, Marcus',
      'Chavez, Elena',
      'Miller, Derek',
    ])
  })

  it('fuzzy-matches by name with minor typos, phone digits, and member/seniority #', () => {
    // Minor typo in surname ("Alvares" -> "Alvarez")
    expect(matchesStewardFuzzy(sampleCrew[0], 'zoe alvares')).toBe(true)
    // Phone digits without punctuation
    expect(matchesStewardFuzzy(sampleCrew[0], '4085550192')).toBe(true)
    expect(matchesStewardFuzzy(sampleCrew[1], '0144')).toBe(true)
    // Member / seniority number with or without #
    expect(matchesStewardFuzzy(sampleCrew[2], '#512')).toBe(true)
    expect(matchesStewardFuzzy(sampleCrew[1], '22')).toBe(true)
    // Non-matching query
    expect(matchesStewardFuzzy(sampleCrew[0], 'chavez')).toBe(false)
  })
})
