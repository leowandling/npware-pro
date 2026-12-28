export interface RateSheetSearchCandidate {
  id: string | number
  contract_name?: string | null
  name?: string | null
  title?: string | null
  employer_id?: string | number | null
  parent_contract_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_active?: boolean | null
  notes?: string | null
  pdf_file_name?: string | null
}

export interface RateSheetSearchMeta {
  employerName?: string | null
  parentCbaTitle?: string | null
  parentCbaEmployerName?: string | null
  rateStrings?: string[]
}

export interface RateSheetFilterOptions {
  query?: string
  showExpired?: boolean
  showInactive?: boolean
  selectedId?: string | number | null
  referenceIsoDate?: string
  employerNames?: ReadonlyMap<string, string>
  parentCbaTitles?: ReadonlyMap<string, string>
  parentCbaEmployerNames?: ReadonlyMap<string, string>
  rateStringsBySheetId?: ReadonlyMap<string, string[]>
}

export interface HiddenRateSheetMatchCounts {
  hiddenInactiveCount: number
  hiddenExpiredCount: number
  totalHiddenCount: number
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function expandDateRangeYears(startDate?: string | null, endDate?: string | null): string[] {
  const sYear = Number(String(startDate || '').slice(0, 4))
  const eYear = Number(String(endDate || '').slice(0, 4))
  const years = new Set<string>()
  if (Number.isFinite(sYear) && sYear >= 1990 && sYear <= 2100) years.add(String(sYear))
  if (Number.isFinite(eYear) && eYear >= 1990 && eYear <= 2100) years.add(String(eYear))
  if (
    Number.isFinite(sYear) &&
    Number.isFinite(eYear) &&
    sYear >= 1990 &&
    eYear <= 2100 &&
    eYear >= sYear &&
    eYear - sYear <= 15
  ) {
    for (let y = sYear; y <= eYear; y += 1) years.add(String(y))
  }
  return Array.from(years)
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

export function isRateSheetExpired(
  endDate?: string | null,
  referenceIsoDate?: string
): boolean {
  const clean = String(endDate || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false
  const todayIso = referenceIsoDate || new Date().toISOString().slice(0, 10)
  return clean < todayIso
}

export function matchesRateSheetFuzzy(
  sheet: RateSheetSearchCandidate,
  rawQuery: string,
  meta: RateSheetSearchMeta = {}
): boolean {
  const queryNorm = normalizeText(rawQuery)
  if (!queryNorm) return true

  const rangeYears = expandDateRangeYears(sheet.contract_start_date, sheet.contract_end_date)
  const haystack = normalizeText(
    [
      sheet.contract_name || '',
      sheet.name || '',
      sheet.title || '',
      meta.employerName || '',
      meta.parentCbaTitle || '',
      meta.parentCbaEmployerName || '',
      sheet.contract_start_date || '',
      sheet.contract_end_date || '',
      ...rangeYears,
      sheet.pdf_file_name || '',
      sheet.notes || '',
      ...(meta.rateStrings || []),
    ].join(' ')
  )
  if (!haystack) return false
  if (haystack.includes(queryNorm)) return true

  // Space- and hyphen-collapsed check so "Live nation" <-> "LiveNation" <-> "Live-Nation" always match
  const queryCompact = queryNorm.replace(/\s+/g, '')
  const haystackCompact = haystack.replace(/\s+/g, '')
  if (queryCompact.length >= 2 && haystackCompact.includes(queryCompact)) return true

  const tokens = queryNorm.split(' ').filter(Boolean)
  const words = haystack.split(' ').filter(Boolean)
  const initials = words.map((w) => w[0] || '').join('')

  return tokens.every((tok) => {
    if (haystack.includes(tok) || haystackCompact.includes(tok)) return true
    if (tok.length >= 2 && initials.includes(tok)) return true
    if (tok.length >= 4) {
      for (const word of words) {
        if (word.startsWith(tok)) return true
        const prefix = word.slice(0, tok.length)
        if (withinOneEdit(tok, prefix) || withinOneEdit(tok, word)) return true
      }
    }
    return false
  })
}

function buildSheetSearchMeta(
  sheet: RateSheetSearchCandidate,
  options: Pick<
    RateSheetFilterOptions,
    'employerNames' | 'parentCbaTitles' | 'parentCbaEmployerNames' | 'rateStringsBySheetId'
  >
): RateSheetSearchMeta {
  const idStr = String(sheet.id)
  const parentIdStr = sheet.parent_contract_id ? String(sheet.parent_contract_id) : ''
  return {
    employerName: sheet.employer_id ? options.employerNames?.get(String(sheet.employer_id)) : '',
    parentCbaTitle: parentIdStr ? options.parentCbaTitles?.get(parentIdStr) : '',
    parentCbaEmployerName: parentIdStr ? options.parentCbaEmployerNames?.get(parentIdStr) : '',
    rateStrings: options.rateStringsBySheetId?.get(idStr) || [],
  }
}

export function filterAndSortRateSheets<T extends RateSheetSearchCandidate>(
  sheets: readonly T[],
  options: RateSheetFilterOptions = {}
): T[] {
  const {
    query = '',
    showExpired = false,
    showInactive = false,
    selectedId = null,
    referenceIsoDate,
  } = options

  const selectedStr = selectedId != null && selectedId !== '' ? String(selectedId) : ''

  return [...sheets]
    .filter((sheet) => {
      const idStr = String(sheet.id)
      const isSelected = Boolean(selectedStr && idStr === selectedStr)
      if (!showInactive && sheet.is_active === false && !isSelected) {
        return false
      }
      if (!showExpired && isRateSheetExpired(sheet.contract_end_date, referenceIsoDate) && !isSelected) {
        return false
      }
      if (!query.trim()) return true
      return matchesRateSheetFuzzy(sheet, query, buildSheetSearchMeta(sheet, options))
    })
    .sort((a, b) =>
      String(a.contract_name || a.name || a.title || '').localeCompare(
        String(b.contract_name || b.name || b.title || ''),
        undefined,
        { sensitivity: 'base' }
      )
    )
}

/**
 * Counts rate sheets that match `query` across all fields but are currently hidden
 * because `showInactive` or `showExpired` is unchecked.
 */
export function countHiddenRateSheetMatches<T extends RateSheetSearchCandidate>(
  sheets: readonly T[],
  options: RateSheetFilterOptions = {}
): HiddenRateSheetMatchCounts {
  const {
    query = '',
    showExpired = false,
    showInactive = false,
    selectedId = null,
    referenceIsoDate,
  } = options

  if (!query.trim() || (showExpired && showInactive)) {
    return { hiddenInactiveCount: 0, hiddenExpiredCount: 0, totalHiddenCount: 0 }
  }

  const selectedStr = selectedId != null && selectedId !== '' ? String(selectedId) : ''
  let hiddenInactiveCount = 0
  let hiddenExpiredCount = 0
  let totalHiddenCount = 0

  for (const sheet of sheets) {
    const idStr = String(sheet.id)
    if (selectedStr && idStr === selectedStr) continue

    const hiddenByInactive = !showInactive && sheet.is_active === false
    const hiddenByExpired =
      !showExpired && isRateSheetExpired(sheet.contract_end_date, referenceIsoDate)
    if (!hiddenByInactive && !hiddenByExpired) continue

    if (!matchesRateSheetFuzzy(sheet, query, buildSheetSearchMeta(sheet, options))) continue

    totalHiddenCount += 1
    if (hiddenByInactive) hiddenInactiveCount += 1
    if (hiddenByExpired) hiddenExpiredCount += 1
  }

  return { hiddenInactiveCount, hiddenExpiredCount, totalHiddenCount }
}
