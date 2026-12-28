import { describe, expect, it } from 'vitest'
import {
  countHiddenRateSheetMatches,
  filterAndSortRateSheets,
  isRateSheetExpired,
  matchesRateSheetFuzzy,
  type RateSheetSearchCandidate,
} from '@/lib/rateSheetFilter'

const SHEETS: RateSheetSearchCandidate[] = [
  {
    id: 'rs-1',
    contract_name: 'SAP Center 2026-2027',
    employer_id: 'emp-1',
    parent_contract_id: 'cba-1',
    contract_start_date: '2026-07-01',
    contract_end_date: '2027-06-30',
    is_active: true,
    pdf_file_name: 'sap_2026_rates.pdf',
  },
  {
    id: 'rs-2',
    contract_name: 'Mountain Winery 2024-2025',
    employer_id: 'emp-1',
    parent_contract_id: 'cba-2',
    contract_start_date: '2024-05-01',
    contract_end_date: '2025-04-30',
    is_active: true,
    pdf_file_name: 'mountain_winery_2024.pdf',
  },
  {
    id: 'rs-3',
    contract_name: 'Civic Auditorium 2026',
    employer_id: 'emp-2',
    parent_contract_id: null,
    contract_start_date: '2026-01-01',
    contract_end_date: '2026-12-31',
    is_active: false,
  },
]

const EMP_MAP = new Map([
  ['emp-1', 'AEG Presents'],
  ['emp-2', 'Team San Jose'],
])

const CBA_MAP = new Map([
  ['cba-1', 'AEG SAP Center Master CBA'],
  ['cba-2', 'AEG Mountain Winery Master CBA'],
])

const RATES_MAP = new Map([
  ['rs-1', ['46.50', '185.00']],
  ['rs-2', ['42.00']],
])

describe('rateSheetFilter', () => {
  it('detects expired rate sheets accurately', () => {
    expect(isRateSheetExpired('2025-04-30', '2026-12-26')).toBe(true)
    expect(isRateSheetExpired('2027-06-30', '2026-12-26')).toBe(false)
    expect(isRateSheetExpired(null, '2026-12-26')).toBe(false)
  })

  it('hides expired and inactive sheets by default unless toggled or selected', () => {
    const defaultList = filterAndSortRateSheets(SHEETS, {
      referenceIsoDate: '2026-12-26',
      employerNames: EMP_MAP,
      parentCbaTitles: CBA_MAP,
    })
    expect(defaultList.map((s) => s.id)).toEqual(['rs-1'])

    const withExpired = filterAndSortRateSheets(SHEETS, {
      showExpired: true,
      referenceIsoDate: '2026-12-26',
      employerNames: EMP_MAP,
      parentCbaTitles: CBA_MAP,
    })
    expect(withExpired.map((s) => s.id)).toEqual(['rs-2', 'rs-1'])

    const withBoth = filterAndSortRateSheets(SHEETS, {
      showExpired: true,
      showInactive: true,
      referenceIsoDate: '2026-12-26',
      employerNames: EMP_MAP,
      parentCbaTitles: CBA_MAP,
    })
    expect(withBoth.map((s) => s.id)).toEqual(['rs-3', 'rs-2', 'rs-1'])
  })

  it('fuzzy-matches across sheet name, employer, parent CBA, typo, and hourly rate', () => {
    expect(
      matchesRateSheetFuzzy(SHEETS[0], 'aeg 46.50', {
        employerName: EMP_MAP.get('emp-1'),
        parentCbaTitle: CBA_MAP.get('cba-1'),
        rateStrings: RATES_MAP.get('rs-1'),
      })
    ).toBe(true)

    expect(
      matchesRateSheetFuzzy(SHEETS[1], 'mountan winry', {
        employerName: EMP_MAP.get('emp-1'),
        parentCbaTitle: CBA_MAP.get('cba-2'),
      })
    ).toBe(true)

    expect(
      matchesRateSheetFuzzy(SHEETS[0], 'team san jose', {
        employerName: EMP_MAP.get('emp-1'),
      })
    ).toBe(false)
  })

  it('matches Live Nation across spaces, hyphens, concatenated names, linked employer, Master CBA, and effective year ranges', () => {
    const liveNationSheet: RateSheetSearchCandidate = {
      id: 'rs-ln',
      contract_name: 'Shoreline Amphitheatre Schedule',
      employer_id: 'emp-ln',
      parent_contract_id: 'cba-ln',
      contract_start_date: '2024-01-01',
      contract_end_date: '2026-12-31',
      is_active: false,
    }
    const lnEmpMap = new Map([['emp-ln', 'LiveNation Concerts']])
    const lnCbaMap = new Map([['cba-ln', 'Live-Nation Bay Area Master CBA']])

    for (const q of ['Live nation', 'live-nation', '  LIVE   NATION ', 'LiveNation', '2025', '2024', '2026']) {
      expect(
        matchesRateSheetFuzzy(liveNationSheet, q, {
          employerName: lnEmpMap.get('emp-ln'),
          parentCbaTitle: lnCbaMap.get('cba-ln'),
        })
      ).toBe(true)
    }

    // Hidden match counter detects inactive/expired matches when toggles are off
    const hidden = countHiddenRateSheetMatches([liveNationSheet, ...SHEETS], {
      query: 'Live nation',
      showInactive: false,
      showExpired: false,
      referenceIsoDate: '2026-06-01',
      employerNames: new Map([...EMP_MAP, ...lnEmpMap]),
      parentCbaTitles: new Map([...CBA_MAP, ...lnCbaMap]),
    })
    expect(hidden).toEqual({
      hiddenInactiveCount: 1,
      hiddenExpiredCount: 0,
      totalHiddenCount: 1,
    })

    const hiddenExpired = countHiddenRateSheetMatches(SHEETS, {
      query: 'Mountain Winery',
      showInactive: false,
      showExpired: false,
      referenceIsoDate: '2026-12-26',
      employerNames: EMP_MAP,
      parentCbaTitles: CBA_MAP,
    })
    expect(hiddenExpired).toEqual({
      hiddenInactiveCount: 0,
      hiddenExpiredCount: 1,
      totalHiddenCount: 1,
    })
  })
})
