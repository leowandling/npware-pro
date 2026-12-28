import { describe, expect, it } from 'vitest'
import {
  filterAndSortVenues,
  formatVenueOptionLabel,
  matchesVenueFuzzy,
  sortVenuesAlpha,
  type VenueOption,
} from '@/lib/venueFilter'

const VENUES: VenueOption[] = [
  {
    id: 'v-3',
    venue_name: 'SAP Center',
    address: '525 W Santa Clara St, San Jose, CA 95113',
  },
  {
    id: 'v-1',
    venue_name: 'civic auditorium',
    address: '135 W San Carlos St, San Jose, CA 95113',
  },
  {
    id: 'v-2',
    venue_name: 'Mountain Winery',
    address: '14831 Pierce Rd, Saratoga, CA 95070',
  },
  {
    id: 'v-4',
    venue_name: 'Center for the Performing Arts',
    address: '255 S Almaden Blvd, San Jose, CA 95113',
  },
]

describe('venueFilter', () => {
  it('sorts venues strictly A-Z case-insensitively', () => {
    const sorted = sortVenuesAlpha(VENUES)
    expect(sorted.map((v) => v.venue_name)).toEqual([
      'Center for the Performing Arts',
      'civic auditorium',
      'Mountain Winery',
      'SAP Center',
    ])
  })

  it('fuzzy-matches by venue name, city, zip, and minor typos', () => {
    expect(matchesVenueFuzzy(VENUES[2], 'saratoga')).toBe(true)
    expect(matchesVenueFuzzy(VENUES[2], 'Mountan Winry')).toBe(true)
    expect(matchesVenueFuzzy(VENUES[0], 'sap 95113')).toBe(true)
    expect(matchesVenueFuzzy(VENUES[0], 'saratoga')).toBe(false)
  })

  it('filters and returns sorted matching venues', () => {
    const sj = filterAndSortVenues(VENUES, 'san jose')
    expect(sj.map((v) => v.venue_name)).toEqual([
      'Center for the Performing Arts',
      'civic auditorium',
      'SAP Center',
    ])
  })

  it('formats option labels cleanly with address preview', () => {
    expect(formatVenueOptionLabel({ venue_name: 'SAP Center', address: '525 W Santa Clara St' })).toBe(
      'SAP Center — 525 W Santa Clara St'
    )
    expect(formatVenueOptionLabel({ venue_name: 'Venue Only', address: '' })).toBe('Venue Only')
  })
})
