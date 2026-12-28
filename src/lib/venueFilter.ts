import type { VenueMapRecord } from '@/components/VenueMapField'

export interface VenueOption extends VenueMapRecord {
  id: string
  venue_name: string
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  const lenDiff = Math.abs(a.length - b.length)
  if (lenDiff > 1) return false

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
      if (a.length > b.length) {
        i += 1
      } else if (b.length > a.length) {
        j += 1
      } else {
        i += 1
        j += 1
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1
  return edits <= 1
}

function isOrderedSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true
  let pos = 0
  for (let i = 0; i < haystack.length && pos < needle.length; i += 1) {
    if (haystack[i] === needle[pos]) pos += 1
  }
  return pos === needle.length
}

export function sortVenuesAlpha<T extends { venue_name?: string | null }>(
  venues: readonly T[]
): T[] {
  return [...venues].sort((a, b) =>
    String(a.venue_name || '').localeCompare(String(b.venue_name || ''), undefined, {
      sensitivity: 'base',
    })
  )
}

export function matchesVenueFuzzy(
  venue: Pick<VenueMapRecord, 'venue_name' | 'address' | 'phone'>,
  rawQuery: string
): boolean {
  const queryNorm = normalizeText(rawQuery)
  if (!queryNorm) return true

  const haystack = normalizeText(
    [venue.venue_name || '', venue.address || '', venue.phone || ''].join(' ')
  )
  if (!haystack) return false
  if (haystack.includes(queryNorm)) return true

  const queryTokens = queryNorm.split(' ').filter(Boolean)
  const hayWords = haystack.split(' ').filter(Boolean)
  const initials = hayWords.map((w) => w[0] || '').join('')

  return queryTokens.every((tok) => {
    if (haystack.includes(tok)) return true
    if (tok.length >= 2 && initials.includes(tok)) return true
    if (tok.length >= 4) {
      for (const word of hayWords) {
        if (word.startsWith(tok)) return true
        const prefix = word.slice(0, tok.length)
        if (withinOneEdit(tok, prefix) || withinOneEdit(tok, word)) return true
      }
      if (isOrderedSubsequence(tok, haystack.replace(/\s+/g, ''))) return true
    }
    return false
  })
}

export function filterAndSortVenues<T extends VenueOption>(
  venues: readonly T[],
  query: string
): T[] {
  const filtered = venues.filter((v) => matchesVenueFuzzy(v, query))
  return sortVenuesAlpha(filtered)
}

export function formatVenueOptionLabel(
  venue: Pick<VenueMapRecord, 'venue_name' | 'address'>
): string {
  const name = String(venue.venue_name || 'Unnamed Venue').trim()
  const addr = String(venue.address || '').trim()
  if (!addr) return name
  const shortAddr = addr.length > 52 ? `${addr.slice(0, 49)}...` : addr
  return `${name} — ${shortAddr}`
}
