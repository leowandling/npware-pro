export interface StewardCandidate {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  phone?: string | null
  sen_number?: string | number | null
  role?: string | null
  is_steward?: boolean | null
  active?: boolean | null
}

export function formatStewardLabel(member: StewardCandidate | null | undefined): string {
  if (!member) return ''
  const last = String(member.last_name || '').trim()
  const first = String(member.first_name || '').trim()
  if (last && first) return `${last}, ${first}`
  if (last) return last
  if (first) return first
  return String(member.full_name || '').trim()
}

export function formatStewardDisplayName(member: StewardCandidate | null | undefined): string {
  if (!member) return ''
  const first = String(member.first_name || '').trim()
  const last = String(member.last_name || '').trim()
  if (first && last) return `${first} ${last}`
  return String(member.full_name || last || first || '').trim()
}

export function isStewardSkillName(skillName?: string | null): boolean {
  const clean = String(skillName || '').trim().toLowerCase()
  if (!clean) return false
  return /\bsteward\b/i.test(clean)
}

export function isStewardQualified(
  member: StewardCandidate,
  stewardSkillEmployeeIds: ReadonlySet<string>
): boolean {
  if (member.is_steward === true) return true
  if (String(member.role || '').toLowerCase().includes('steward')) return true
  if (stewardSkillEmployeeIds.has(String(member.id))) return true
  return false
}

function withinEditDistance(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr.push(val)
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return false
    prev = curr
  }
  return prev[b.length] <= maxDist
}

/**
 * Multi-token fuzzy search matching steward name (First/Last or Last, First),
 * phone digits, and member/seniority number — resilient to minor typos and prefixes.
 */
export function matchesStewardFuzzy(member: StewardCandidate, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true

  const tokens = q.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true

  const fullText = [
    member.first_name,
    member.last_name,
    member.full_name,
    member.phone,
    member.sen_number != null ? String(member.sen_number) : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const compactAlphaNum = fullText.replace(/[^a-z0-9]/g, '')
  const phoneDigits = String(member.phone || '').replace(/\D/g, '')
  const senStr = member.sen_number != null ? String(member.sen_number).trim().toLowerCase() : ''
  const words = fullText.split(/[^a-z0-9]+/).filter(Boolean)
  const nameWords = [member.first_name, member.last_name, member.full_name]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const initials = nameWords.map((w) => w[0]).join('')

  return tokens.every((rawToken) => {
    const tokenNoHash = rawToken.replace(/^#/, '')
    if (!tokenNoHash) return true

    if (fullText.includes(tokenNoHash)) return true

    const cleanAlphaNum = tokenNoHash.replace(/[^a-z0-9]/g, '')
    if (!cleanAlphaNum) return true

    if (compactAlphaNum.includes(cleanAlphaNum)) return true

    const digitsOnly = tokenNoHash.replace(/\D/g, '')
    if (digitsOnly.length >= 2) {
      if (phoneDigits && phoneDigits.includes(digitsOnly)) return true
      if (senStr && senStr.includes(digitsOnly)) return true
    }

    if (cleanAlphaNum.length >= 2 && initials.includes(cleanAlphaNum)) return true

    if (words.some((w) => w.startsWith(cleanAlphaNum))) return true

    if (cleanAlphaNum.length >= 4) {
      const maxDist = cleanAlphaNum.length >= 7 ? 2 : 1
      if (
        nameWords.some(
          (w) =>
            withinEditDistance(cleanAlphaNum, w, maxDist) ||
            (w.length > cleanAlphaNum.length &&
              withinEditDistance(cleanAlphaNum, w.slice(0, cleanAlphaNum.length), 1))
        )
      ) {
        return true
      }
    }

    return false
  })
}

export function filterAndSortStewards(params: {
  crew: StewardCandidate[]
  stewardSkillEmployeeIds: ReadonlySet<string>
  showAllCrew: boolean
  searchQuery: string
  currentStewardId?: string | null
}): StewardCandidate[] {
  const { crew, stewardSkillEmployeeIds, showAllCrew, searchQuery, currentStewardId } = params
  const pinnedId = currentStewardId ? String(currentStewardId) : ''

  const deduped = Array.from(new Map(crew.map((c) => [String(c.id), c])).values())

  const eligible = deduped.filter((member) => {
    const isPinned = Boolean(pinnedId && String(member.id) === pinnedId)
    if (member.active === false && !isPinned) return false
    if (showAllCrew) return true
    return isStewardQualified(member, stewardSkillEmployeeIds) || isPinned
  })

  const matched = searchQuery.trim()
    ? eligible.filter((member) => matchesStewardFuzzy(member, searchQuery))
    : eligible

  return matched.sort((a, b) =>
    formatStewardLabel(a).localeCompare(formatStewardLabel(b), undefined, {
      sensitivity: 'base',
    })
  )
}
