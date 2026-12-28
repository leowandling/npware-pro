import {
  buildDynamicPrefixList,
  normalizeAliasKey,
  stripVenueEmployerPrefixes,
} from '@/lib/parserCore'

export interface SkillPrefixWarning {
  matchedPrefix: string
  suggestedCleanName: string
}

export interface SkillFilterRow {
  id: number
  position_title: string
  position_code?: string | null
  department?: string | null
  level_number?: number | null
  default_level?: number | null
  skill_id?: number | null
}

export type SkillLevelFilter = 'all' | 'unassigned' | number
export type SkillSortMode = 'title' | 'dept' | 'level_asc' | 'level_desc'

export function buildCanonicalSkillCode(title: string): string {
  return String(title || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)
}

export function resolveEffectiveSkillLevel(
  row: Pick<SkillFilterRow, 'level_number' | 'default_level'>
): number | null {
  const primary = Number(row.level_number)
  if (Number.isFinite(primary) && primary >= 1 && primary <= 30) {
    return Math.round(primary)
  }
  const fallback = Number(row.default_level)
  if (Number.isFinite(fallback) && fallback >= 1 && fallback <= 30) {
    return Math.round(fallback)
  }
  return null
}

export function isUnassignedSkillLevel(
  row: Pick<SkillFilterRow, 'level_number' | 'default_level'>
): boolean {
  return resolveEffectiveSkillLevel(row) === null
}

/**
 * Checks whether a skill or position name starts with a known venue or employer prefix
 * (e.g., "SAP Steward" -> suggestedCleanName: "Steward") so the UI can show a gentle,
 * non-blocking reminder to keep global skill names canonical and use Rate Sheet overrides.
 */
export function detectSkillPrefixWarning(
  rawTitle: string,
  knownPrefixes: string[]
): SkillPrefixWarning | null {
  const trimmed = String(rawTitle || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (trimmed.length < 3 || knownPrefixes.length === 0) return null

  const cleaned = stripVenueEmployerPrefixes(trimmed, knownPrefixes)
  if (
    !cleaned ||
    cleaned.length < 2 ||
    normalizeAliasKey(cleaned) === normalizeAliasKey(trimmed)
  ) {
    return null
  }

  const lowerTrimmed = trimmed.toLowerCase()
  const matchedPrefix =
    knownPrefixes.find((p) => {
      const lp = p.toLowerCase()
      return (
        lowerTrimmed.startsWith(`${lp} `) ||
        lowerTrimmed.startsWith(`${lp}-`) ||
        lowerTrimmed.startsWith(`${lp}:`) ||
        lowerTrimmed.startsWith(`[${lp}]`) ||
        lowerTrimmed.startsWith(`(${lp})`)
      )
    }) || trimmed.slice(0, Math.max(2, trimmed.length - cleaned.length)).replace(/[-:[\]()\s]+$/g, '').trim()

  const formattedClean = cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  return {
    matchedPrefix: matchedPrefix || 'a venue or employer name',
    suggestedCleanName: formattedClean,
  }
}

export function buildVenueEmployerPrefixList(
  venueNames: string[],
  employerNames: string[],
  configuredPrefixes: string[] = []
): string[] {
  return buildDynamicPrefixList(venueNames, employerNames, configuredPrefixes)
}

function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false

  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
    } else {
      edits += 1
      if (edits > 1) return false
      if (a.length > b.length) i += 1
      else if (b.length > a.length) j += 1
      else {
        i += 1
        j += 1
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1
  return edits <= 1
}

export function matchesSkillFuzzy(
  row: SkillFilterRow,
  rawQuery: string,
  aliases: readonly string[] = []
): boolean {
  const queryNorm = normalizeAliasKey(rawQuery)
  if (!queryNorm) return true

  const lvl = resolveEffectiveSkillLevel(row)
  const hayParts = [
    row.position_title || '',
    row.department || '',
    row.position_code || '',
    lvl != null ? `level ${lvl} l${lvl}` : 'unassigned',
    ...aliases,
  ]
  const haystack = normalizeAliasKey(hayParts.join(' '))
  if (!haystack) return false
  if (haystack.includes(queryNorm)) return true

  const compactHay = haystack.replace(/\s+/g, '')
  const words = haystack.split(' ').filter(Boolean)
  const initials = words.map((w) => w[0] || '').join('')
  const tokens = queryNorm.split(' ').filter(Boolean)

  return tokens.every((tok) => {
    if (haystack.includes(tok) || compactHay.includes(tok)) return true
    if (tok.length >= 2 && initials.includes(tok)) return true
    if (tok.length >= 4) {
      for (const word of words) {
        if (word.startsWith(tok)) return true
        const prefix = word.slice(0, tok.length)
        if (withinOneEdit(tok, prefix) || withinOneEdit(tok, word)) return true
      }
    }
    let pos = 0
    for (let i = 0; i < compactHay.length && pos < tok.length; i += 1) {
      if (compactHay[i] === tok[pos]) pos += 1
    }
    return pos === tok.length && tok.length >= 3
  })
}

export function filterAndSortSkills<T extends SkillFilterRow>(
  rows: readonly T[],
  options: {
    query?: string
    levelFilter?: SkillLevelFilter
    sortBy?: SkillSortMode
    aliasesByPositionId?: ReadonlyMap<number, string[]>
    aliasesByNormTitle?: ReadonlyMap<string, string[]>
  } = {}
): T[] {
  const {
    query = '',
    levelFilter = 'all',
    sortBy = 'title',
    aliasesByPositionId,
    aliasesByNormTitle,
  } = options

  return [...rows]
    .filter((row) => {
      const lvl = resolveEffectiveSkillLevel(row)
      if (levelFilter === 'unassigned') {
        if (lvl !== null) return false
      } else if (typeof levelFilter === 'number') {
        if (lvl !== levelFilter) return false
      }

      if (!query.trim()) return true
      const byId = aliasesByPositionId?.get(row.id) || []
      const byTitle = aliasesByNormTitle?.get(normalizeAliasKey(row.position_title)) || []
      const aliases = byId.length || byTitle.length ? [...byId, ...byTitle] : []
      return matchesSkillFuzzy(row, query, aliases)
    })
    .sort((a, b) => {
      const aTitle = String(a.position_title || '')
      const bTitle = String(b.position_title || '')
      const aLvl = resolveEffectiveSkillLevel(a) ?? 999
      const bLvl = resolveEffectiveSkillLevel(b) ?? 999

      if (sortBy === 'level_asc') {
        return aLvl - bLvl || aTitle.localeCompare(bTitle, undefined, { sensitivity: 'base' })
      }
      if (sortBy === 'level_desc') {
        return bLvl - aLvl || aTitle.localeCompare(bTitle, undefined, { sensitivity: 'base' })
      }
      if (sortBy === 'dept') {
        return (
          String(a.department || '').localeCompare(String(b.department || ''), undefined, {
            sensitivity: 'base',
          }) || aTitle.localeCompare(bTitle, undefined, { sensitivity: 'base' })
        )
      }
      return aTitle.localeCompare(bTitle, undefined, { sensitivity: 'base' })
    })
}
