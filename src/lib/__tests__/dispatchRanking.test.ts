import { describe, it, expect } from 'vitest'
import {
  compareBestFitCandidates,
  matchesNaturalDispatchQuery,
  parseNaturalDispatchQuery,
  scoreBestFitCandidate,
} from '@/lib/dispatchRanking'

describe('Best-Fit Candidate Ranking (#5)', () => {
  it('boosts Wished + Venue Familiar + Member candidates and penalizes Ignored / DND / Booked', () => {
    const wishedPro = scoreBestFitCandidate({
      is_overhire: false,
      tier: 1,
      sen_number: 15,
      statusKind: 'AVAILABLE',
      wishlistStatus: 'wished',
      venueShiftCount: 4,
      partPct: 92,
      isDnd: false,
    })

    const overhireNew = scoreBestFitCandidate({
      is_overhire: true,
      tier: 2,
      sen_number: 300,
      statusKind: 'AVAILABLE',
      wishlistStatus: null,
      venueShiftCount: 0,
      partPct: 50,
      isDnd: false,
    })

    const dndMember = scoreBestFitCandidate({
      is_overhire: false,
      tier: 1,
      sen_number: 5,
      statusKind: 'AVAILABLE',
      wishlistStatus: null,
      venueShiftCount: 2,
      partPct: 80,
      isDnd: true,
    })

    expect(wishedPro.score).toBeGreaterThan(overhireNew.score)
    expect(wishedPro.reasons).toContain('Wished')
    expect(wishedPro.reasons).toContain('Venue Familiar (4x)')
    expect(dndMember.score).toBeLessThan(overhireNew.score)
    expect(dndMember.reasons).toContain('DND Flag')

    const ranked = [
      { id: 'oh', is_overhire: true, tier: 2, sen_number: 300, bestFitScore: overhireNew.score, statusInfo: { kind: 'AVAILABLE' as const } },
      { id: 'dnd', is_overhire: false, tier: 1, sen_number: 5, bestFitScore: dndMember.score, statusInfo: { kind: 'AVAILABLE' as const } },
      { id: 'pro', is_overhire: false, tier: 1, sen_number: 15, bestFitScore: wishedPro.score, statusInfo: { kind: 'AVAILABLE' as const } },
    ].sort(compareBestFitCandidates)

    expect(ranked.map((r) => r.id)).toEqual(['pro', 'oh', 'dnd'])
  })
})

describe('Natural-Language Dispatch Search (#7)', () => {
  it('parses plain-English dispatch queries into structured filters and matches candidates accurately', () => {
    const q1 = parseNaturalDispatchQuery('Available members who worked SJCC last month under sen 100')
    expect(q1.onlyAvailable).toBe(true)
    expect(q1.onlyMembers).toBe(true)
    expect(q1.venueKeyword).toBe('SJCC')
    expect(q1.maxSeniority).toBe(100)

    const hit = {
      id: '1',
      first_name: 'Alex',
      last_name: 'Rivera',
      is_overhire: false,
      sen_number: 42,
      city: 'San Jose',
      statusInfo: { kind: 'AVAILABLE' as const },
      wishlistStatus: 'wished' as const,
      venueShiftCount: 3,
      workedVenueNames: ['SJCC Convention Center'],
      partPct: 90,
    }

    const missVenue = {
      ...hit,
      id: '2',
      workedVenueNames: ['Civic Auditorium'],
    }

    const missSen = {
      ...hit,
      id: '3',
      sen_number: 180,
    }

    expect(matchesNaturalDispatchQuery(hit, q1)).toBe(true)
    expect(matchesNaturalDispatchQuery(missVenue, q1)).toBe(false)
    expect(matchesNaturalDispatchQuery(missSen, q1)).toBe(false)

    const q2 = parseNaturalDispatchQuery('Wished reliable crew near San Jose')
    expect(q2.onlyWished).toBe(true)
    expect(q2.minPartPct).toBe(75)
    expect(q2.cityKeyword).toBe('San Jose')
    expect(matchesNaturalDispatchQuery(hit, q2)).toBe(true)
    expect(matchesNaturalDispatchQuery({ ...hit, city: 'Oakland' }, q2)).toBe(false)
  })
})
