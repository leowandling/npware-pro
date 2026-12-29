import { describe, expect, it } from 'vitest'
import {
  buildDynamicPrefixList,
  chunkLargeCallSheetText,
  enforceDefaultEndTime,
  localParseCallSheetText,
  normalizeAliasKey,
  normalizeFringeRate,
  normalizeHHMM,
  parseDollarAmount,
  resolveCanonicalSkillName,
  sanitizeRateSheetLevels,
  stripVenueEmployerPrefixes,
  type SkillAliasRecord,
} from '../parserCore'

describe('parserCore — dynamic venue/employer prefix stripping & skill aliases', () => {
  it('builds dynamic prefix list from venues, employers, and configured prefixes without hardcoding', () => {
    const prefixes = buildDynamicPrefixList(
      ['SAP Center', 'San Jose Convention Center'],
      ['Encore Global LLC', 'Rhino Staging Inc.'],
      ['Arena']
    )
    expect(prefixes).toContain('SAP Center')
    expect(prefixes).toContain('SAP')
    expect(prefixes).toContain('SJCC')
    expect(prefixes).toContain('Encore Global')
    expect(prefixes).toContain('Encore')
    expect(prefixes).toContain('Arena')
  })

  it('strictly strips venue and employer prefixes from canonical skill names', () => {
    const prefixes = buildDynamicPrefixList(
      ['SAP Center', 'San Jose Convention Center'],
      ['Encore Global']
    )
    expect(stripVenueEmployerPrefixes('SAP Steward', prefixes)).toBe('Steward')
    expect(stripVenueEmployerPrefixes('[SJCC] Rigging Lead', prefixes)).toBe('Rigging Lead')
    expect(stripVenueEmployerPrefixes('Encore - Audio A1', prefixes)).toBe('Audio A1')
    expect(stripVenueEmployerPrefixes('(SAP Center) Forklift Operator', prefixes)).toBe(
      'Forklift Operator'
    )
    // Never erases the entire name
    expect(stripVenueEmployerPrefixes('SAP', prefixes)).toBe('SAP')
  })

  it('resolves aliases after prefix stripping via shared skill_aliases dictionary', () => {
    const aliases: SkillAliasRecord[] = [
      {
        alias_text: 'FOH',
        alias_normalized: 'foh',
        canonical_skill_name: 'Audio A1',
        position_id: 12,
      },
      {
        alias_text: 'Carp',
        alias_normalized: 'carp',
        canonical_skill_name: 'Carpenter',
        position_id: 5,
      },
    ]
    const prefixes = buildDynamicPrefixList(['SAP Center'], ['Encore'])

    const res1 = resolveCanonicalSkillName({
      rawRole: 'SAP FOH',
      aliases,
      knownPrefixes: prefixes,
    })
    expect(res1.stripped).toBe('FOH')
    expect(res1.canonical).toBe('Audio A1')
    expect(res1.matchedAlias?.position_id).toBe(12)

    const res2 = resolveCanonicalSkillName({
      rawRole: 'Encore - Carp',
      aliases,
      knownPrefixes: prefixes,
    })
    expect(res2.canonical).toBe('Carpenter')
    expect(normalizeAliasKey('Dept. Heads!')).toBe('dept heads')
  })
})

describe('parserCore — rate sheet dollar & Levels 1-30 sanitization', () => {
  it('parses formatted dollar strings and fringe percentages safely', () => {
    expect(parseDollarAmount('$54.75/hr')).toBe(54.75)
    expect(parseDollarAmount('1,250.00')).toBe(1250)
    expect(parseDollarAmount(-10)).toBe(0)
    expect(parseDollarAmount('N/A')).toBe(0)

    expect(normalizeFringeRate('10%')).toBe(0.1)
    expect(normalizeFringeRate(4)).toBe(0.04)
    expect(normalizeFringeRate(0.085)).toBe(0.085)
  })

  it('clamps levels to 1..30, deduplicates keeping highest non-zero rate, and sorts ascending', () => {
    const sanitized = sanitizeRateSheetLevels([
      { level_number: 0, label: 'Invalid Low', base_pay_rate: 10 },
      { level_number: 31, label: 'Invalid High', base_pay_rate: 99 },
      { level_number: 15, label: 'Level 15', base_pay_rate: '$68.50', show_call_rate: '$240' },
      { level_number: 1, label: 'Head', base_pay_rate: '$55.00', show_call_rate: 0 },
      { level_number: 1, label: 'Head (duplicate 0)', base_pay_rate: 0, show_call_rate: 0 },
      { level_number: 30, label: 'Tier 30', base_pay_rate: 82.25, show_call_rate: 310 },
    ])
    expect(sanitized.map((l) => l.level_number)).toEqual([1, 15, 30])
    expect(sanitized[0].base_pay_rate).toBe(55)
    expect(sanitized[1].base_pay_rate).toBe(68.5)
    expect(sanitized[1].show_call_rate).toBe(240)
    expect(sanitized[2].base_pay_rate).toBe(82.25)
  })
})

describe('parserCore — call sheet time locking, batching, and local fallback', () => {
  it('enforces 23:59 default end-time lock unless an explicit distinct end time is provided', () => {
    expect(normalizeHHMM('8:00 AM')).toBe('08:00')
    expect(normalizeHHMM('5:30 pm')).toBe('17:30')
    expect(enforceDefaultEndTime('08:00', '')).toBe('23:59')
    expect(enforceDefaultEndTime('08:00', '08:00')).toBe('23:59')
    expect(enforceDefaultEndTime('08:00', '16:00')).toBe('16:00')
    expect(enforceDefaultEndTime('08:00', null, '23:59')).toBe('23:59')
  })

  it('chunks large call sheet text without dropping lines', () => {
    const line = '2026-08-10 08:00 4x Stagehand Load In'
    const big = Array.from({ length: 120 }, (_, i) => `${line} #${i}`).join('\n')
    const chunks = chunkLargeCallSheetText(big, 1000)
    expect(chunks.length).toBeGreaterThan(3)
    expect(chunks.join('\n')).toBe(big)
  })

  it('localParseCallSheetText extracts dates, room/silos, aliases, and locks end_time to 23:59', () => {
    const sample = [
      'Tech Summit 2026',
      'Room: Grand Ballroom',
      '2026-09-14',
      '08:00 2x SAP FOH',
      '09:00 - 17:00 4x Encore Carp',
      'Hall B',
      'Strike 2026-09-15',
      '18:00 6x Loaders',
    ].join('\n')

    const aliases: SkillAliasRecord[] = [
      { alias_text: 'FOH', alias_normalized: 'foh', canonical_skill_name: 'Audio A1' },
      { alias_text: 'Carp', alias_normalized: 'carp', canonical_skill_name: 'Carpenter' },
      { alias_text: 'Loaders', alias_normalized: 'loaders', canonical_skill_name: 'Loader' },
    ]
    const prefixes = buildDynamicPrefixList(['SAP Center'], ['Encore'])

    const parsed = localParseCallSheetText(sample, {
      defaultEndTime: '23:59',
      aliases,
      knownPrefixes: prefixes,
    })

    expect(parsed.project_name).toBe('Tech Summit 2026')
    expect(parsed.start_date).toBe('2026-09-14')
    expect(parsed.end_date).toBe('2026-09-15')
    expect(parsed.calls).toHaveLength(3)

    expect(parsed.calls[0]).toMatchObject({
      date: '2026-09-14',
      start_time: '08:00',
      end_time: '23:59',
      role_name: 'Audio A1',
      qty: 2,
      silo: 'Grand Ballroom',
      phase: 'LOAD_IN',
    })
    expect(parsed.calls[1]).toMatchObject({
      date: '2026-09-14',
      start_time: '09:00',
      end_time: '17:00',
      role_name: 'Carpenter',
      qty: 4,
      silo: 'Grand Ballroom',
    })
    expect(parsed.calls[2]).toMatchObject({
      date: '2026-09-15',
      start_time: '18:00',
      end_time: '23:59',
      role_name: 'Loader',
      qty: 6,
      silo: 'Hall B',
      phase: 'STRIKE',
    })
  })

  it('preserves explicit midnight/overnight end times while defaulting unstated end times to 23:59', () => {
    const text = [
      'Overnight Show 2026',
      '2026-10-01',
      '20:00 - 12:00 AM 4x Riggers',
      '20:00 - 00:00 2x Ground Riggers',
      '22:00 6x Hands',
    ].join('\n')

    const res = localParseCallSheetText(text, {
      defaultEndTime: '23:59',
    })

    expect(res.calls).toHaveLength(3)
    // Explicit 12:00 AM -> 00:00
    expect(res.calls[0].end_time).toBe('00:00')
    // Explicit 00:00 -> 00:00
    expect(res.calls[1].end_time).toBe('00:00')
    // Unstated end time -> 23:59
    expect(res.calls[2].end_time).toBe('23:59')
  })
})
