import {
  buildCandidateStatusIndex,
  compareByReferralTierAndSeniority,
  resolveCandidateStatus,
  resolvePreferredContactChannel,
  type CallAssignmentRecord,
  type CandidateStatusBadgeInfo,
  type CandidateStatusIndex,
  type CandidateStatusKind,
  type ContactChannelInfo,
  type CrewMemberRecord,
  type EmployeeBlackoutRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
} from '@/lib/dispatchCandidates'

export type WishlistStatus = 'wished' | 'ignored' | null

export interface BestFitInput {
  is_overhire?: boolean | null
  tier: number
  sen_number?: number | null
  statusKind: CandidateStatusKind
  wishlistStatus?: WishlistStatus
  venueShiftCount?: number
  partPct?: number | null
  isDnd?: boolean
}

export interface BestFitResult {
  score: number
  reasons: string[]
}

/**
 * Scores an eligible dispatch candidate for Best-Fit Ranking (#5):
 * - Referral list tier (Members > Overhire) & skill priority tier
 * - Seniority #
 * - Wishlist match ("wished" boosted, "ignored" deprioritized)
 * - Venue familiarity (prior worked shifts at this venue)
 * - Historical confirmation reliability (participation %)
 *
 * Strictly adheres to Dispatch guardrails: NO 6th/7th-day or turnaround payroll metrics.
 */
export function scoreBestFitCandidate(input: BestFitInput): BestFitResult {
  let score = 50
  const reasons: string[] = []

  // Availability weighting
  if (input.statusKind === 'AVAILABLE') {
    score += 30
  } else if (input.statusKind === 'PASSED') {
    score -= 10
  } else if (input.statusKind === 'DECLINED') {
    score -= 35
  } else {
    // BOOKED or VACATION
    score -= 60
  }

  // Referral list tier & skill priority
  if (!input.is_overhire) {
    score += 18
    reasons.push(`Member T${input.tier || 1}`)
  } else {
    score += 4
  }
  score += Math.max(0, 6 - (Number(input.tier || 1) - 1) * 3)

  // Seniority bonus (higher seniority = smaller sen_number)
  if (input.sen_number != null && Number.isFinite(Number(input.sen_number)) && Number(input.sen_number) > 0) {
    const senBonus = Math.max(0, 12 - Math.log10(Math.max(1, Number(input.sen_number))) * 4)
    score += Math.round(senBonus)
  }

  // Wishlist match
  if (input.wishlistStatus === 'wished') {
    score += 16
    reasons.push('Wished')
  } else if (input.wishlistStatus === 'ignored') {
    score -= 18
    reasons.push('Ignored')
  }

  // Venue familiarity
  const venueCnt = Math.max(0, Number(input.venueShiftCount || 0))
  if (venueCnt > 0) {
    const famBonus = Math.min(14, 4 + venueCnt * 2)
    score += famBonus
    reasons.push(`Venue Familiar (${venueCnt}x)`)
  }

  // Participation / reliability
  if (input.partPct != null && Number.isFinite(input.partPct)) {
    if (input.partPct >= 80) {
      score += 8
      reasons.push(`${Math.round(input.partPct)}% Rel`)
    } else if (input.partPct >= 50) {
      score += 3
    } else if (input.partPct < 25) {
      score -= 6
    }
  }

  // DND warning penalty
  if (input.isDnd) {
    score -= 80
    reasons.push('DND Flag')
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons,
  }
}

export function compareBestFitCandidates<
  T extends CrewMemberRecord & { tier: number; bestFitScore: number; statusInfo: { kind: CandidateStatusKind } }
>(a: T, b: T): number {
  const aAvail = a.statusInfo.kind === 'AVAILABLE' ? 0 : 1
  const bAvail = b.statusInfo.kind === 'AVAILABLE' ? 0 : 1
  if (aAvail !== bAvail) return aAvail - bAvail
  if (b.bestFitScore !== a.bestFitScore) return b.bestFitScore - a.bestFitScore
  return compareByReferralTierAndSeniority(a, b)
}

export interface ParsedDispatchQuery {
  rawQuery: string
  onlyAvailable: boolean
  onlyMembers: boolean
  onlyOverhire: boolean
  onlyWished: boolean
  only911: boolean
  onlyVenueFamiliar: boolean
  venueKeyword: string | null
  cityKeyword: string | null
  maxSeniority: number | null
  minPartPct: number | null
  freeTextTokens: string[]
  appliedChips: string[]
}

const STOP_WORDS = new Set([
  'available',
  'avail',
  'open',
  'free',
  'member',
  'members',
  'union',
  'overhire',
  'overhires',
  'wr',
  'wished',
  'wishlist',
  'wish',
  '911',
  'standby',
  'emergency',
  'who',
  'worked',
  'at',
  'in',
  'from',
  'near',
  'with',
  'for',
  'last',
  'month',
  'week',
  'year',
  'this',
  'venue',
  'familiar',
  'experienced',
  'crew',
  'tech',
  'techs',
  'stagehand',
  'stagehands',
  'show',
  'only',
  'and',
  'or',
  'the',
  'top',
  'sen',
  'seniority',
  'under',
  'below',
  'reliable',
  'high',
])

/**
 * Natural-Language Dispatch Search parser (#7):
 * Translates plain-English queries like:
 *   "Available members who worked SJCC last month"
 *   "Wished 911 crew near San Jose under sen 150"
 *   "Reliable overhires familiar with this venue"
 * into structured candidate filters + remaining free-text tokens.
 */
export function parseNaturalDispatchQuery(
  rawQuery: string,
  activeVenueName?: string | null
): ParsedDispatchQuery {
  const raw = String(rawQuery || '').trim()
  const lower = raw.toLowerCase()
  const appliedChips: string[] = []

  const onlyAvailable = /\b(available|avail|open|free)\b/.test(lower)
  if (onlyAvailable) appliedChips.push('Available Only')

  const onlyMembers = /\b(members?|union)\b/.test(lower) && !/\boverhires?\b/.test(lower)
  if (onlyMembers) appliedChips.push('Members Only')

  const onlyOverhire = /\b(overhires?|wr\s*list)\b/.test(lower)
  if (onlyOverhire) appliedChips.push('Overhire Only')

  const onlyWished = /\b(wished|wishlist|wish)\b/.test(lower)
  if (onlyWished) appliedChips.push('Wished Only')

  const only911 = /\b(911|standby|emergency)\b/.test(lower)
  if (only911) appliedChips.push('911 Standby')

  let onlyVenueFamiliar = /\b(venue\s+familiar|familiar\s+with\s+(?:this\s+)?venue|worked\s+(?:here|this\s+venue))\b/.test(
    lower
  )

  // Extract venue phrase after "worked (at)? ..."
  let venueKeyword: string | null = null
  const workedMatch = raw.match(
    /\bworked(?:\s+at)?\s+([a-z0-9&\-\s]{2,36}?)(?=\s+(?:last|this|in|near|under|with|who|and|for)\b|$)/i
  )
  if (workedMatch?.[1]) {
    const candidateVenue = workedMatch[1].trim()
    if (!/^(here|this\s+venue|recently|last\s+month)$/i.test(candidateVenue)) {
      venueKeyword = candidateVenue
      onlyVenueFamiliar = true
      appliedChips.push(`Worked: ${candidateVenue}`)
    } else {
      onlyVenueFamiliar = true
    }
  }
  if (onlyVenueFamiliar && !venueKeyword) {
    appliedChips.push(activeVenueName ? `Venue Familiar (${activeVenueName})` : 'Venue Familiar')
  }

  // Extract city/location phrase after "in / near / from <city>"
  let cityKeyword: string | null = null
  const cityMatch = raw.match(
    /\b(?:near|from|in)\s+([a-z][a-z\s]{1,24}?)(?=\s+(?:who|worked|under|below|with|and|last|this|only|911|sen|seniority)\b|$)/i
  )
  if (cityMatch?.[1]) {
    const cleanCity = cityMatch[1].trim()
    if (!STOP_WORDS.has(cleanCity.toLowerCase())) {
      cityKeyword = cleanCity
      appliedChips.push(`Location: ${cleanCity}`)
    }
  }

  // Extract seniority ceiling: "top 100", "sen <= 150", "under sen 200", "seniority under 50"
  let maxSeniority: number | null = null
  const senMatch =
    lower.match(/\b(?:top|under\s+sen(?:iority)?|below\s+sen(?:iority)?|sen(?:iority)?\s*(?:<=|<|under|below))\s*#?(\d{1,4})\b/) ||
    lower.match(/\b#(\d{1,4})\s+or\s+better\b/)
  if (senMatch?.[1]) {
    const n = Number(senMatch[1])
    if (Number.isFinite(n) && n > 0) {
      maxSeniority = n
      appliedChips.push(`Sen <= #${n}`)
    }
  }

  // Extract reliability threshold: "reliable", ">= 80%"
  let minPartPct: number | null = null
  const pctMatch = lower.match(/(?:>=|over|above|min)?\s*(\d{2,3})\s*%/)
  if (pctMatch?.[1]) {
    minPartPct = Math.min(100, Number(pctMatch[1]))
    appliedChips.push(`Rel >= ${minPartPct}%`)
  } else if (/\breliable\b/.test(lower)) {
    minPartPct = 75
    appliedChips.push('Reliable (>=75%)')
  }

  // Remaining free-text tokens (exclude already-matched city/venue words and stopwords)
  const usedWords = new Set<string>()
  if (cityKeyword) cityKeyword.toLowerCase().split(/\s+/).forEach((w) => usedWords.add(w))
  if (venueKeyword) venueKeyword.toLowerCase().split(/\s+/).forEach((w) => usedWords.add(w))

  const stripped = lower
    .replace(/\b(?:top|under\s+sen(?:iority)?|below\s+sen(?:iority)?|sen(?:iority)?\s*(?:<=|<|under|below))\s*#?\d{1,4}\b/g, ' ')
    .replace(/(?:>=|over|above|min)?\s*\d{2,3}\s*%/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')

  const freeTextTokens = stripped
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !usedWords.has(t))

  return {
    rawQuery: raw,
    onlyAvailable,
    onlyMembers,
    onlyOverhire,
    onlyWished,
    only911,
    onlyVenueFamiliar,
    venueKeyword,
    cityKeyword,
    maxSeniority,
    minPartPct,
    freeTextTokens,
    appliedChips,
  }
}

export function matchesNaturalDispatchQuery(
  candidate: CrewMemberRecord & {
    statusInfo: { kind: CandidateStatusKind }
    wishlistStatus?: WishlistStatus
    venueShiftCount?: number
    workedVenueNames?: string[]
    partPct?: number | null
  },
  parsed: ParsedDispatchQuery
): boolean {
  if (!parsed.rawQuery) return true
  if (parsed.onlyAvailable && candidate.statusInfo.kind !== 'AVAILABLE') return false
  if (parsed.onlyMembers && candidate.is_overhire) return false
  if (parsed.onlyOverhire && !candidate.is_overhire) return false
  if (parsed.onlyWished && candidate.wishlistStatus !== 'wished') return false
  if (parsed.only911 && !candidate.available_911) return false
  if (parsed.maxSeniority != null) {
    if (candidate.sen_number == null || Number(candidate.sen_number) > parsed.maxSeniority) {
      return false
    }
  }
  if (parsed.minPartPct != null) {
    if (candidate.partPct == null || candidate.partPct < parsed.minPartPct) return false
  }
  if (parsed.onlyVenueFamiliar) {
    if (parsed.venueKeyword) {
      const needle = parsed.venueKeyword.toLowerCase()
      const workedList = candidate.workedVenueNames || []
      const hitNamed = workedList.some((vn) => vn.toLowerCase().includes(needle))
      if (!hitNamed && Number(candidate.venueShiftCount || 0) <= 0) return false
      if (workedList.length > 0 && !hitNamed) return false
    } else if (Number(candidate.venueShiftCount || 0) <= 0) {
      return false
    }
  }
  if (parsed.cityKeyword) {
    const loc = `${candidate.city || ''} ${candidate.postal_code || ''}`.toLowerCase()
    if (!loc.includes(parsed.cityKeyword.toLowerCase())) return false
  }

  if (parsed.freeTextTokens.length > 0) {
    const hay = `${candidate.last_name || ''} ${candidate.first_name || ''} ${candidate.full_name || ''} ${candidate.city || ''} ${candidate.postal_code || ''} ${candidate.cs_notes || ''} ${candidate.sen_number ?? ''}`.toLowerCase()
    for (const tok of parsed.freeTextTokens) {
      if (!hay.includes(tok)) return false
    }
  }

  return true
}

export type DispatchCandidateSortKey =
  | 'TIER'
  | 'BEST_FIT'
  | 'SEN'
  | 'NAME'
  | 'NOTES'
  | 'WISHLIST'
  | 'LOCATION'
  | 'PART'

export interface DispatchCandidateRow extends CrewMemberRecord {
  tier: number
  statusInfo: CandidateStatusBadgeInfo
  contactChannel: ContactChannelInfo
  isDnd: boolean
  partPct: number | null
  wishlistStatus: WishlistStatus
  venueShiftCount: number
  workedVenueNames: string[]
  bestFitScore: number
  bestFitReasons: string[]
}

export interface BuildDispatchCandidatesParams {
  crew: CrewMemberRecord[]
  requiredSkillId: string | number | null
  showOverhires?: boolean
  skillToEmpMap: Map<string, Set<string>>
  skillTierMap: Map<string, number>
  assignedEmpSet: Set<string>
  callId: string
  targetCallIdSet: Set<string>
  currentShowId?: string | number | null
  currentShowName?: string | null
  targetWindow: { startMs: number; endMs: number; dateKey: string }
  assignments: CallAssignmentRecord[]
  allShowCalls: LaborCallRecord[]
  allAssignments: CallAssignmentRecord[]
  callById: Map<string, LaborCallRecord>
  blackouts: EmployeeBlackoutRecord[]
  unavailabilities: EmployeeUnavailabilityRecord[]
  defaultCallEndTime?: string
  employerName?: string | null
  venueName?: string | null
  wishlistByCrewId?: Record<string, WishlistStatus>
  venueShiftCounts?: Record<string, number>
  workedVenuesByCrewId?: Record<string, string[]>
  preindexed?: CandidateStatusIndex
}

/**
 * Builds the full eligibility, availability status, contact channel, participation %,
 * and Best-Fit score rows for all skill-qualified crew members on a target call.
 * Uses O(1) pre-indexed maps so opening the drawer on a 1,500+ crew / 780+ call show
 * completes in a few milliseconds instead of scanning assignments per crew member.
 */
export function buildDispatchCandidates(
  params: BuildDispatchCandidatesParams
): DispatchCandidateRow[] {
  const {
    crew,
    requiredSkillId,
    showOverhires = true,
    skillToEmpMap,
    skillTierMap,
    assignedEmpSet,
    callId,
    targetCallIdSet,
    currentShowId,
    currentShowName,
    targetWindow,
    assignments,
    allShowCalls,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime = '23:59',
    employerName,
    venueName,
    wishlistByCrewId = {},
    venueShiftCounts = {},
    workedVenuesByCrewId = {},
  } = params

  const preindexed =
    params.preindexed ??
    buildCandidateStatusIndex({
      allShowCalls,
      allAssignments,
      assignments,
      blackouts,
      unavailabilities,
      defaultCallEndTime,
    })

  const enforceSkill = Boolean(requiredSkillId)
  const requiredEmpSet = enforceSkill ? skillToEmpMap.get(String(requiredSkillId)) : null
  const empNeedle = employerName ? String(employerName).toUpperCase().slice(0, 6) : ''
  const venNeedle = venueName ? String(venueName).toUpperCase().slice(0, 6) : ''
  const out: DispatchCandidateRow[] = []

  for (let i = 0; i < crew.length; i++) {
    const w = crew[i]
    if (w.active === false) continue
    if (!showOverhires && Boolean(w.is_overhire)) continue
    const wid = String(w.id)
    if (enforceSkill && !requiredEmpSet?.has(wid)) continue
    if (assignedEmpSet.has(wid)) continue

    const statusInfo = resolveCandidateStatus({
      employeeId: wid,
      callId,
      targetCallIdSet,
      currentShowId,
      currentShowName,
      targetWindow,
      assignments,
      allAssignments,
      callById,
      blackouts,
      unavailabilities,
      defaultCallEndTime,
      preindexed,
    })

    const contactChannel = resolvePreferredContactChannel(w)
    const noteUpper = w.cs_notes ? String(w.cs_notes).toUpperCase() : ''
    const isDnd =
      Boolean(noteUpper) &&
      noteUpper.includes('DND') &&
      ((Boolean(empNeedle) && noteUpper.includes(empNeedle)) ||
        (Boolean(venNeedle) && noteUpper.includes(venNeedle)))

    const empHist = preindexed.allAssignmentsByEmpId.get(wid)
    let yesCnt = 0
    let totCnt = 0
    if (empHist) {
      for (let j = 0; j < empHist.length; j++) {
        const up = String(empHist[j].status || '').toUpperCase()
        if (up === 'CONFIRMED' || up === 'ACCEPTED') {
          yesCnt++
          totCnt++
        } else if (up === 'PASSED' || up === 'DECLINED' || up === 'DAY_OFF') {
          totCnt++
        }
      }
    }
    const partPct = totCnt > 0 ? Math.round((yesCnt / totCnt) * 10000) / 100 : null
    const wishlistStatus: WishlistStatus = wishlistByCrewId[wid] ?? null
    const venueShiftCount = Number(venueShiftCounts[wid] || 0)
    const workedVenueNames = workedVenuesByCrewId[wid] || []
    const tier = skillTierMap.get(wid) || 1
    const bestFit = scoreBestFitCandidate({
      is_overhire: w.is_overhire,
      tier,
      sen_number: w.sen_number,
      statusKind: statusInfo.kind,
      wishlistStatus,
      venueShiftCount,
      partPct,
      isDnd,
    })

    out.push({
      ...w,
      tier,
      statusInfo,
      contactChannel,
      isDnd,
      partPct,
      wishlistStatus,
      venueShiftCount,
      workedVenueNames,
      bestFitScore: bestFit.score,
      bestFitReasons: bestFit.reasons,
    })
  }

  return out
}

export interface RankDispatchCandidatesParams {
  listFilter: string
  listToEmpSetMap: Map<string, Set<string>>
  floatListId?: string
  parsedSearch: ParsedDispatchQuery
  sortBy: DispatchCandidateSortKey
  sortDir: 'ASC' | 'DESC'
  dispatchSortMode?: 'SENIORITY' | 'CALL_LIST' | string
}

/**
 * Filters and ranks already-eligible candidates by referral list, natural-language query,
 * and sort mode without recomputing eligibility, double-bookings, or Best-Fit scores.
 */
export function rankDispatchCandidates(
  baseCandidates: DispatchCandidateRow[],
  params: RankDispatchCandidatesParams
): DispatchCandidateRow[] {
  const {
    listFilter,
    listToEmpSetMap,
    floatListId,
    parsedSearch,
    sortBy,
    sortDir,
    dispatchSortMode = 'SENIORITY',
  } = params

  const activeListEmpSet =
    listFilter !== 'ALL' && listFilter !== 'MEMBER' && listFilter !== 'OVERHIRE'
      ? listToEmpSetMap.get(String(listFilter)) ?? new Set<string>()
      : null
  const floatListEmpSet = floatListId ? listToEmpSetMap.get(String(floatListId)) ?? null : null
  const hasSearch = Boolean(parsedSearch.rawQuery)

  const filtered: DispatchCandidateRow[] = []
  for (let i = 0; i < baseCandidates.length; i++) {
    const w = baseCandidates[i]
    if (listFilter === 'MEMBER' && w.is_overhire) continue
    if (listFilter === 'OVERHIRE' && !w.is_overhire) continue
    if (activeListEmpSet && !activeListEmpSet.has(String(w.id))) continue
    if (hasSearch && !matchesNaturalDispatchQuery(w, parsedSearch)) continue
    filtered.push(w)
  }

  const mult = sortDir === 'ASC' ? 1 : -1
  filtered.sort((a, b) => {
    if (floatListEmpSet) {
      const aIn = floatListEmpSet.has(String(a.id))
      const bIn = floatListEmpSet.has(String(b.id))
      if (aIn !== bIn) return aIn ? -1 : 1
    }
    if (sortBy === 'BEST_FIT') return compareBestFitCandidates(a, b)
    if (sortBy === 'NAME') {
      const d = `${a.last_name || ''} ${a.first_name || ''}`.localeCompare(
        `${b.last_name || ''} ${b.first_name || ''}`
      )
      return d !== 0 ? d * mult : compareByReferralTierAndSeniority(a, b)
    }
    if (sortBy === 'NOTES') {
      const an = String(a.cs_notes || '').trim()
      const bn = String(b.cs_notes || '').trim()
      if (Boolean(an) !== Boolean(bn)) return an ? -1 : 1
      const d = an.localeCompare(bn)
      return d !== 0 ? d * mult : compareByReferralTierAndSeniority(a, b)
    }
    if (sortBy === 'WISHLIST') {
      const rank = (s: WishlistStatus) => (s === 'wished' ? 0 : s === 'ignored' ? 2 : 1)
      const d = rank(a.wishlistStatus) - rank(b.wishlistStatus)
      return d !== 0 ? d * mult : compareByReferralTierAndSeniority(a, b)
    }
    if (sortBy === 'LOCATION') {
      const al = `${a.city || ''} ${a.postal_code || ''}`.trim()
      const bl = `${b.city || ''} ${b.postal_code || ''}`.trim()
      if (Boolean(al) !== Boolean(bl)) return al ? -1 : 1
      const d = al.localeCompare(bl)
      return d !== 0 ? d * mult : compareByReferralTierAndSeniority(a, b)
    }
    if (sortBy === 'PART') {
      const ap = a.partPct ?? -1
      const bp = b.partPct ?? -1
      if (ap !== bp) return (ap - bp) * mult
      return compareByReferralTierAndSeniority(a, b)
    }
    if (sortBy === 'SEN') {
      const senDiff = ((a.sen_number ?? 99999) - (b.sen_number ?? 99999)) * mult
      return senDiff !== 0 ? senDiff : compareByReferralTierAndSeniority(a, b)
    }
    if (dispatchSortMode === 'CALL_LIST') {
      const tierDiff = (a.tier || 1) - (b.tier || 1)
      if (tierDiff !== 0) return tierDiff
      const nameDiff = `${a.last_name || ''} ${a.first_name || ''}`.localeCompare(
        `${b.last_name || ''} ${b.first_name || ''}`
      )
      if (nameDiff !== 0) return nameDiff
    }
    return compareByReferralTierAndSeniority(a, b)
  })

  return filtered
}
