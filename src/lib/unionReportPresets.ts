export type UnionDatePreset =
  | 'CURRENT_MONTH'
  | 'LAST_QUARTER'
  | 'YTD'
  | 'LAST_12_MONTHS'

export interface DateRangePresetResult {
  preset: UnionDatePreset
  label: string
  startDate: string
  endDate: string
}

/**
 * Calculates start and end ISO dates for standard union reporting windows:
 * - Current Month: 1st of month to last calendar day of month
 * - Last Quarter: prior calendar quarter (Q1-Q4)
 * - Year-to-Date (YTD): Jan 1 of current year to current date
 * - Last 12 Months: 1 year ago to current date
 */
export function getUnionDateRangePreset(
  preset: UnionDatePreset,
  baseDate = new Date()
): DateRangePresetResult {
  const yyyy = baseDate.getFullYear()
  const mIdx = baseDate.getMonth() // 0-based: 0 = Jan, 11 = Dec
  const pad = (n: number) => String(n).padStart(2, '0')
  const toIso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

  if (preset === 'CURRENT_MONTH') {
    const lastDay = new Date(yyyy, mIdx + 1, 0).getDate()
    return {
      preset,
      label: 'Current Month',
      startDate: toIso(yyyy, mIdx + 1, 1),
      endDate: toIso(yyyy, mIdx + 1, lastDay),
    }
  }

  if (preset === 'LAST_QUARTER') {
    const q = Math.floor(mIdx / 3) // 0: Jan-Mar, 1: Apr-Jun, 2: Jul-Sep, 3: Oct-Dec
    if (q === 0) {
      return {
        preset,
        label: 'Last Quarter (Q4)',
        startDate: toIso(yyyy - 1, 10, 1),
        endDate: toIso(yyyy - 1, 12, 31),
      }
    }
    const qStartMonth = (q - 1) * 3 + 1
    const qEndMonth = qStartMonth + 2
    const lastDay = new Date(yyyy, qEndMonth, 0).getDate()
    return {
      preset,
      label: `Last Quarter (Q${q})`,
      startDate: toIso(yyyy, qStartMonth, 1),
      endDate: toIso(yyyy, qEndMonth, lastDay),
    }
  }

  if (preset === 'YTD') {
    return {
      preset,
      label: 'Year-to-Date',
      startDate: toIso(yyyy, 1, 1),
      endDate: toIso(yyyy, mIdx + 1, baseDate.getDate()),
    }
  }

  // LAST_12_MONTHS
  const past = new Date(baseDate)
  past.setFullYear(past.getFullYear() - 1)
  return {
    preset,
    label: 'Last 12 Months',
    startDate: toIso(past.getFullYear(), past.getMonth() + 1, past.getDate()),
    endDate: toIso(yyyy, mIdx + 1, baseDate.getDate()),
  }
}
