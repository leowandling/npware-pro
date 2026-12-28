import { describe, expect, it } from 'vitest'
import {
  detectEmployerFromPlainText,
  isMultiEmployerOrAreaName,
  matchEmployerByName,
  normalizeEmployerName,
  type EmployerCandidate,
} from '../employerMatch'

const employers: EmployerCandidate[] = [
  { id: 'emp-1', legal_name: 'Encore Event Technologies LLC' },
  { id: 'emp-2', legal_name: 'Live Nation Entertainment, Inc.' },
  { id: 'emp-3', legal_name: 'Sharks Sports & Entertainment' },
  { id: 'emp-4', legal_name: 'Team San Jose' },
]

describe('employerMatch — fuzzy matching & multi-employer guard', () => {
  it('normalizes corporate suffixes and matches exact & high-confidence variants', () => {
    expect(normalizeEmployerName('Live Nation Entertainment, Inc.')).toBe(
      'live nation entertainment'
    )

    const exact = matchEmployerByName('live nation entertainment inc', employers)
    expect(exact).toMatchObject({
      matched_employer_id: 'emp-2',
      matched_employer_name: 'Live Nation Entertainment, Inc.',
      confidence: 'exact',
      is_multi_employer: false,
    })

    const fuzzy = matchEmployerByName('Live Nation', employers)
    expect(fuzzy).toMatchObject({
      matched_employer_id: 'emp-2',
      confidence: 'high',
      is_multi_employer: false,
    })

    const amp = matchEmployerByName('Sharks Sports and Entertainment LLC', employers)
    expect(amp).toMatchObject({
      matched_employer_id: 'emp-3',
      confidence: 'exact',
      is_multi_employer: false,
    })
  })

  it('flags multi-employer and area agreements without auto-selecting a single employer', () => {
    expect(isMultiEmployerOrAreaName('Multi-Employer / Area Agreement')).toBe(true)
    expect(isMultiEmployerOrAreaName('Area Standards Agreement 2026')).toBe(true)

    const res = matchEmployerByName('Multi-Employer / Area Agreement', employers)
    expect(res).toEqual({
      detected_employer_name: 'Multi-Employer / Area Agreement',
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: true,
    })
  })

  it('returns none for unknown employers so UI shows Detected badge + 1-click Add Employer', () => {
    const unknown = matchEmployerByName('Pacific Arena Production Group', employers)
    expect(unknown).toEqual({
      detected_employer_name: 'Pacific Arena Production Group',
      matched_employer_id: null,
      matched_employer_name: null,
      confidence: 'none',
      is_multi_employer: false,
    })
  })

  it('extracts employer name from plain-text CBA headers for offline parsing', () => {
    const text1 = 'AGREEMENT\nThis Agreement is entered into between Team San Jose and Local 134\nArticle 1...'
    expect(detectEmployerFromPlainText(text1, employers)).toBe('Team San Jose')

    const text2 = 'Wage Addendum\nEmployer: Encore Event Technologies\n2026-01-01'
    expect(detectEmployerFromPlainText(text2, employers)).toBe('Encore Event Technologies')
  })
})
