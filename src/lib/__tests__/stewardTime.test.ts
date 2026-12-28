import { describe, expect, it } from 'vitest'
import {
  extractCallStartHHMM,
  formatCompactDateMMDDYY,
  normalizeCompactTimeInput,
  resolveStewardRowTimes,
} from '../stewardTime'

describe('stewardTime — compact HH:MM normalization & inheritance (ANTI-08)', () => {
  it('normalizes fast numeric and colon shorthands to 24-hour HH:MM', () => {
    expect(normalizeCompactTimeInput('800')).toEqual({ valid: true, normalized: '08:00' })
    expect(normalizeCompactTimeInput('0800')).toEqual({ valid: true, normalized: '08:00' })
    expect(normalizeCompactTimeInput('2230')).toEqual({ valid: true, normalized: '22:30' })
    expect(normalizeCompactTimeInput('830')).toEqual({ valid: true, normalized: '08:30' })
    expect(normalizeCompactTimeInput('0000')).toEqual({ valid: true, normalized: '00:00' })
    expect(normalizeCompactTimeInput('8')).toEqual({ valid: true, normalized: '08:00' })
    expect(normalizeCompactTimeInput('14')).toEqual({ valid: true, normalized: '14:00' })
    expect(normalizeCompactTimeInput('8:05')).toEqual({ valid: true, normalized: '08:05' })
    expect(normalizeCompactTimeInput('2:30pm')).toEqual({ valid: true, normalized: '14:30' })
    expect(normalizeCompactTimeInput('12am')).toEqual({ valid: true, normalized: '00:00' })
    expect(normalizeCompactTimeInput('12pm')).toEqual({ valid: true, normalized: '12:00' })
  })

  it('normalizes blank strings to null and rejects out-of-range values', () => {
    expect(normalizeCompactTimeInput('')).toEqual({ valid: true, normalized: null })
    expect(normalizeCompactTimeInput('   ')).toEqual({ valid: true, normalized: null })
    expect(normalizeCompactTimeInput(null)).toEqual({ valid: true, normalized: null })

    expect(normalizeCompactTimeInput('2599').valid).toBe(false)
    expect(normalizeCompactTimeInput('24:00').valid).toBe(false)
    expect(normalizeCompactTimeInput('12:60').valid).toBe(false)
    expect(normalizeCompactTimeInput('abc').valid).toBe(false)
  })

  it('pre-fills Start from labor_calls while leaving End blank (never inheriting 23:59)', () => {
    expect(extractCallStartHHMM({ call_start: '2026-09-14T08:00:00' })).toBe('08:00')
    expect(extractCallStartHHMM({ start_time: '730', call_start: '2026-09-14T08:00:00' })).toBe('07:30')

    // Default row before steward edits: Start inherits from call_start, End is blank
    const inherited = resolveStewardRowTimes({
      savedStart: null,
      savedEnd: null,
      callStart: '2026-09-14T08:00:00',
    })
    expect(inherited).toEqual({ start_time: '08:00', end_time: '' })

    // Steward overrides Start and enters explicit End
    const edited = resolveStewardRowTimes({
      savedStart: '07:30',
      savedEnd: '18:00',
      callStart: '2026-09-14T08:00:00',
    })
    expect(edited).toEqual({ start_time: '07:30', end_time: '18:00' })
  })

  it('formats YYYY-MM-DD strings directly as zero-padded MM-DD-YY without timezone day shifts (ANTI-10)', () => {
    expect(formatCompactDateMMDDYY('2026-10-09')).toBe('10-09-26')
    expect(formatCompactDateMMDDYY('2026-01-05')).toBe('01-05-26')
    expect(formatCompactDateMMDDYY('2026-12-31')).toBe('12-31-26')
    expect(formatCompactDateMMDDYY('2026-07-04T00:00:00Z')).toBe('07-04-26')
    expect(formatCompactDateMMDDYY('')).toBe('')
    expect(formatCompactDateMMDDYY(null)).toBe('')
  })
})
