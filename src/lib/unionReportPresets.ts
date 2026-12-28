export type UnionDatePreset =
  | 'CURRENT_MONTH'
  | 'LAST_MONTH'
  | 'CURRENT_QUARTER'
  | 'LAST_QUARTER'
  | 'YTD'
  | 'LAST_YEAR'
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
 * - Last Month: 1st of previous month to last calendar day of previous month
 * - Current Quarter: 1st of current quarter to last calendar day of current quarter
 * - Last Quarter: prior calendar quarter (Q1-Q4)
 * - Year-to-Date (YTD): Jan 1 of current year to current date
 * - Last Year: Jan 1 of prior year to Dec 31 of prior year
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

  if (preset === 'LAST_MONTH') {
    if (mIdx === 0) {
      return {
        preset,
        label: 'Last Month',
        startDate: toIso(yyyy - 1, 12, 1),
        endDate: toIso(yyyy - 1, 12, 31),
      }
    }
    const lastDay = new Date(yyyy, mIdx, 0).getDate()
    return {
      preset,
      label: 'Last Month',
      startDate: toIso(yyyy, mIdx, 1),
      endDate: toIso(yyyy, mIdx, lastDay),
    }
  }

  if (preset === 'CURRENT_QUARTER') {
    const q = Math.floor(mIdx / 3) + 1 // 1..4
    const qStartMonth = (q - 1) * 3 + 1
    const qEndMonth = qStartMonth + 2
    const lastDay = new Date(yyyy, qEndMonth, 0).getDate()
    return {
      preset,
      label: `Current Quarter (Q${q})`,
      startDate: toIso(yyyy, qStartMonth, 1),
      endDate: toIso(yyyy, qEndMonth, lastDay),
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

  if (preset === 'LAST_YEAR') {
    return {
      preset,
      label: `Last Year (${yyyy - 1})`,
      startDate: toIso(yyyy - 1, 1, 1),
      endDate: toIso(yyyy - 1, 12, 31),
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
