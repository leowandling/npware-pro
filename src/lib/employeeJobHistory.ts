import { addDaysIso } from '@/lib/consecutiveHistory'
import { calcAccessOtRate, calcDtRate, calcHdtRate } from '@/lib/payrollMath'
import { extractCallStartHHMM, formatCompactDateMMDDYY } from '@/lib/stewardTime'

export type JobHistoryDaysFilter = 10 | 30 | 90 | 0

export interface RawJobHistoryVenue {
  venue_name?: string | null
  name?: string | null
}

export interface RawJobHistoryEmployer {
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

export interface RawJobHistoryShow {
  id?: string | null
  project_name?: string | null
  title?: string | null
  job_number?: string | null
  status?: string | null
  pipeline_stage?: string | null
  payroll_status?: string | null
  venues?: RawJobHistoryVenue | RawJobHistoryVenue[] | null
  employers?: RawJobHistoryEmployer | RawJobHistoryEmployer[] | null
}

export interface RawJobHistoryPosition {
  position_title?: string | null
}

export interface RawStewardJobHistoryRow {
  id: string
  show_id?: string | null
  date_worked?: string | null
  position_id?: number | null
  level_number?: number | null
  base_rate?: number | string | null
  show_call_rate?: number | string | null
  start_time?: string | null
  end_time?: string | null
  st_hours?: number | string | null
  ot_hours?: number | string | null
  dt_hours?: number | string | null
  hdr_hours?: number | string | null
  mp_hours?: number | string | null
  num_show_calls?: number | string | null
  meals?: number | string | null
  reconciled?: boolean | null
  archived_position_title?: string | null
  positions?: RawJobHistoryPosition | RawJobHistoryPosition[] | null
  shows?: RawJobHistoryShow | RawJobHistoryShow[] | null
}

export interface RawLaborCallAssignmentHistoryRow {
  id: string
  status?: string | null
  labor_calls?:
    | {
        id?: string | null
        show_id?: string | null
        position_id?: number | null
        resolved_level?: number | null
        base_pay_rate?: number | string | null
        call_start?: string | null
        call_end?: string | null
        start_time?: string | null
        end_time?: string | null
        cancelled_at?: string | null
        archived_position_title?: string | null
        positions?: RawJobHistoryPosition | RawJobHistoryPosition[] | null
        shows?: RawJobHistoryShow | RawJobHistoryShow[] | null
      }
    | Array<{
        id?: string | null
        show_id?: string | null
        position_id?: number | null
        resolved_level?: number | null
        base_pay_rate?: number | string | null
        call_start?: string | null
        call_end?: string | null
        start_time?: string | null
        end_time?: string | null
        cancelled_at?: string | null
        archived_position_title?: string | null
        positions?: RawJobHistoryPosition | RawJobHistoryPosition[] | null
        shows?: RawJobHistoryShow | RawJobHistoryShow[] | null
      }>
    | null
}

export interface EmployeeJobHistoryItem {
  id: string
  source: 'STEWARD' | 'CALL'
  reconciled: boolean
  showId: string
  showTitle: string
  jobNumber: string
  employerName: string
  venueName: string
  payrollStatus: string
  isPayrollLocked: boolean
  dateIso: string
  dateDisplay: string
  startTime: string
  endTime: string
  positionTitle: string
  skillLevel: number | null
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  mpHours: number
  numShowCalls: number
  totalHours: number
  meals: number | null
  rate: number
  showCallRate: number
  subtotal: number
  assignmentStatus: string
  /** Consecutive worked-day count ending on this date (1, 2, ... 6, 7+). */
  consecutiveDayNumber: number
  /** True when this shift falls within a rolling 10-day consecutive streak window (>= 2 consecutive days, or any shift in the active 10-day streak window). */
  inRolling10DayStreak: boolean
  /** True when this shift is Day 6 or Day 7+ of a consecutive worked streak. */
  isSixthOrSeventhDay: boolean
}

export interface EmployeeJobHistorySummary {
  shiftCount: number
  totalHours: number
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  mealsCount: number
  subtotalAmount: number
  maxConsecutiveStreak: number
  rolling10DayStreakCount: number
}

const CONFIRMED_ASSIGNMENT_STATUSES = new Set(['CONFIRMED', 'ACCEPTED'])

const LOCKED_PAYROLL_STATES = new Set([
  'COMPLETED',
  'COMPLETE',
  'LOCKED',
  'CLOSED',
  'PAID',
  'PAYROLL_COMPLETE',
  'PAYROLL_LOCKED',
  'FINALIZED',
  'ARCHIVED',
  'DELETED',
])

function unwrapRel<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? val[0] || null : val
}

export function isShowPayrollLocked(show?: {
  status?: string | null
  pipeline_stage?: string | null
  payroll_status?: string | null
} | null): boolean {
  if (!show) return false
  const candidates = [show.payroll_status, show.pipeline_stage, show.status]
  return candidates.some((val) => {
    const norm = String(val || '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_')
    return LOCKED_PAYROLL_STATES.has(norm)
  })
}

function resolvePayrollStatusLabel(show?: RawJobHistoryShow | null): string {
  const raw = String(show?.payroll_status || show?.status || show?.pipeline_stage || 'open').trim()
  return raw || 'open'
}

function resolveEmployerName(emp?: RawJobHistoryEmployer | null): string {
  if (!emp) return '—'
  return String(emp.legal_name || emp.company_name || emp.name || '').trim() || '—'
}

function resolveVenueName(ven?: RawJobHistoryVenue | null): string {
  if (!ven) return '—'
  return String(ven.venue_name || ven.name || '').trim() || '—'
}

function toLocalDateIso(raw?: string | null): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s.slice(0, 10)
  return d.toLocaleDateString('en-CA')
}

function extractEndHHMM(rawEnd?: string | null, rawEndIso?: string | null): string {
  if (rawEnd && String(rawEnd).trim()) return String(rawEnd).trim().slice(0, 5)
  if (!rawEndIso) return ''
  const d = new Date(rawEndIso)
  if (Number.isNaN(d.getTime())) return ''
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return hhmm === '23:59' ? '' : hhmm
}

function computeRowSubtotal(params: {
  rate: number
  showCallRate: number
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  mpHours: number
  numShowCalls: number
}): number {
  const { rate, showCallRate, stHours, otHours, dtHours, hdrHours, mpHours, numShowCalls } = params
  if (rate <= 0 && showCallRate <= 0) return 0
  const otRate = calcAccessOtRate(rate, 1.5)
  const dtRate = calcDtRate(rate, 2)
  const hdtRate = calcHdtRate(rate, 2.5)
  return (
    stHours * rate +
    otHours * otRate +
    dtHours * dtRate +
    hdrHours * hdtRate +
    mpHours * rate +
    numShowCalls * showCallRate
  )
}

/**
 * Merges worked shifts from `steward_time_entries` and confirmed assignments from
 * `call_assignments` -> `labor_calls`, deduplicating by `show_id + date` (with
 * steward time entries overriding raw labor calls), computing rolling 10-day
 * consecutive streak metadata, and sorting newest-first.
 */
export function buildEmployeeJobHistory(params: {
  stewardEntries: RawStewardJobHistoryRow[]
  callAssignments: RawLaborCallAssignmentHistoryRow[]
  referenceDateIso?: string | null
}): EmployeeJobHistoryItem[] {
  const { stewardEntries, callAssignments, referenceDateIso } = params

  const byShowDate = new Map<string, EmployeeJobHistoryItem>()

  // 1) Process steward_time_entries first (authoritative worked shifts)
  for (const row of stewardEntries || []) {
    const dateIso = toLocalDateIso(row.date_worked)
    if (!dateIso) continue

    const sh = unwrapRel<RawJobHistoryShow>(row.shows)
    const ven = unwrapRel<RawJobHistoryVenue>(sh?.venues)
    const emp = unwrapRel<RawJobHistoryEmployer>(sh?.employers)
    const pos = unwrapRel<RawJobHistoryPosition>(row.positions)

    const showId = String(row.show_id || sh?.id || '')
    const dedupKey = `${showId}|${dateIso}`

    const stHours = Number(row.st_hours || 0)
    const otHours = Number(row.ot_hours || 0)
    const dtHours = Number(row.dt_hours || 0)
    const hdrHours = Number(row.hdr_hours || 0)
    const mpHours = Number(row.mp_hours || 0)
    const numShowCalls = Number(row.num_show_calls || 0)
    const rate = Number(row.base_rate || 0)
    const showCallRate = Number(row.show_call_rate || 0)
    const meals = row.meals == null || row.meals === '' ? null : Number(row.meals)

    const item: EmployeeJobHistoryItem = {
      id: `steward-${row.id}`,
      source: 'STEWARD',
      reconciled: Boolean(row.reconciled),
      showId,
      showTitle: String(sh?.project_name || sh?.title || 'Show').trim(),
      jobNumber: String(sh?.job_number || '').trim(),
      employerName: resolveEmployerName(emp),
      venueName: resolveVenueName(ven),
      payrollStatus: resolvePayrollStatusLabel(sh),
      isPayrollLocked: isShowPayrollLocked(sh),
      dateIso,
      dateDisplay: formatCompactDateMMDDYY(dateIso),
      startTime: String(row.start_time || '').trim(),
      endTime: String(row.end_time || '').trim(),
      positionTitle: String(pos?.position_title || row.archived_position_title || 'Position').trim(),
      skillLevel: row.level_number != null ? Number(row.level_number) : null,
      stHours,
      otHours,
      dtHours,
      hdrHours,
      mpHours,
      numShowCalls,
      totalHours: Number((stHours + otHours + dtHours + hdrHours).toFixed(2)),
      meals: Number.isFinite(meals as number) ? meals : null,
      rate,
      showCallRate,
      subtotal: computeRowSubtotal({
        rate,
        showCallRate,
        stHours,
        otHours,
        dtHours,
        hdrHours,
        mpHours,
        numShowCalls,
      }),
      assignmentStatus: row.reconciled ? 'reconciled' : 'logged',
      consecutiveDayNumber: 1,
      inRolling10DayStreak: false,
      isSixthOrSeventhDay: false,
    }

    const existing = byShowDate.get(dedupKey)
    if (!existing) {
      byShowDate.set(dedupKey, item)
    } else if (item.reconciled && !existing.reconciled) {
      byShowDate.set(dedupKey, item)
    } else if (item.reconciled === existing.reconciled) {
      // Combine multiple steward rows for the same show+date (e.g. double shift on same show)
      const combinedSt = existing.stHours + item.stHours
      const combinedOt = existing.otHours + item.otHours
      const combinedDt = existing.dtHours + item.dtHours
      const combinedHdr = existing.hdrHours + item.hdrHours
      const combinedMp = existing.mpHours + item.mpHours
      const combinedSho = existing.numShowCalls + item.numShowCalls
      const combinedMeals =
        existing.meals == null && item.meals == null
          ? null
          : Number(existing.meals || 0) + Number(item.meals || 0)
      byShowDate.set(dedupKey, {
        ...existing,
        stHours: combinedSt,
        otHours: combinedOt,
        dtHours: combinedDt,
        hdrHours: combinedHdr,
        mpHours: combinedMp,
        numShowCalls: combinedSho,
        totalHours: Number((combinedSt + combinedOt + combinedDt + combinedHdr).toFixed(2)),
        meals: combinedMeals,
        subtotal: existing.subtotal + item.subtotal,
        positionTitle:
          existing.positionTitle === item.positionTitle
            ? existing.positionTitle
            : `${existing.positionTitle} / ${item.positionTitle}`,
      })
    }
  }

  // 2) Process confirmed labor_calls assignments ONLY when no steward entry exists for show_id + date
  for (const asg of callAssignments || []) {
    const statusUpper = String(asg.status || '').trim().toUpperCase()
    if (!CONFIRMED_ASSIGNMENT_STATUSES.has(statusUpper)) continue

    const lc = unwrapRel(asg.labor_calls)
    if (!lc || lc.cancelled_at) continue

    const dateIso = toLocalDateIso(lc.call_start)
    if (!dateIso) continue

    const sh = unwrapRel<RawJobHistoryShow>(lc.shows)
    const ven = unwrapRel<RawJobHistoryVenue>(sh?.venues)
    const emp = unwrapRel<RawJobHistoryEmployer>(sh?.employers)
    const pos = unwrapRel<RawJobHistoryPosition>(lc.positions)

    const showId = String(lc.show_id || sh?.id || '')
    const dedupKey = `${showId}|${dateIso}`
    if (byShowDate.has(dedupKey)) continue

    const rate = Number(lc.base_pay_rate || 0)
    byShowDate.set(dedupKey, {
      id: `call-${asg.id}`,
      source: 'CALL',
      reconciled: false,
      showId,
      showTitle: String(sh?.project_name || sh?.title || 'Show').trim(),
      jobNumber: String(sh?.job_number || '').trim(),
      employerName: resolveEmployerName(emp),
      venueName: resolveVenueName(ven),
      payrollStatus: resolvePayrollStatusLabel(sh),
      isPayrollLocked: isShowPayrollLocked(sh),
      dateIso,
      dateDisplay: formatCompactDateMMDDYY(dateIso),
      startTime: extractCallStartHHMM({ start_time: lc.start_time, call_start: lc.call_start }),
      endTime: extractEndHHMM(lc.end_time, lc.call_end),
      positionTitle: String(pos?.position_title || lc.archived_position_title || 'Position').trim(),
      skillLevel: lc.resolved_level != null ? Number(lc.resolved_level) : null,
      stHours: 0,
      otHours: 0,
      dtHours: 0,
      hdrHours: 0,
      mpHours: 0,
      numShowCalls: 0,
      totalHours: 0,
      meals: null,
      rate,
      showCallRate: 0,
      subtotal: 0,
      assignmentStatus: statusUpper.toLowerCase(),
      consecutiveDayNumber: 1,
      inRolling10DayStreak: false,
      isSixthOrSeventhDay: false,
    })
  }

  const items = Array.from(byShowDate.values())

  // 3) Compute consecutive day streaks across all distinct worked dates chronologically
  const uniqueDatesAsc = Array.from(new Set(items.map((i) => i.dateIso))).sort((a, b) =>
    a.localeCompare(b)
  )
  const streakByDate = new Map<string, number>()
  const runLengthByDate = new Map<string, number>()

  let runStartIdx = 0
  for (let i = 0; i < uniqueDatesAsc.length; i++) {
    const d = uniqueDatesAsc[i]
    const prev = i > 0 ? uniqueDatesAsc[i - 1] : null
    const isConsecutive = prev !== null && addDaysIso(prev, 1) === d
    const streak = isConsecutive ? (streakByDate.get(prev) || 1) + 1 : 1
    streakByDate.set(d, streak)

    if (!isConsecutive) {
      // Backfill total run length for the previous streak segment
      const prevLen = i - runStartIdx
      for (let j = runStartIdx; j < i; j++) {
        runLengthByDate.set(uniqueDatesAsc[j], prevLen)
      }
      runStartIdx = i
    }
  }
  const finalLen = uniqueDatesAsc.length - runStartIdx
  for (let j = runStartIdx; j < uniqueDatesAsc.length; j++) {
    runLengthByDate.set(uniqueDatesAsc[j], finalLen)
  }

  // Rolling 10-day window anchor: explicit referenceDateIso (e.g. Steward flagged date) or today
  const anchorIso =
    referenceDateIso && /^\d{4}-\d{2}-\d{2}/.test(referenceDateIso)
      ? referenceDateIso.slice(0, 10)
      : new Date().toLocaleDateString('en-CA')
  const rolling10Start = addDaysIso(anchorIso, -9)

  for (const item of items) {
    const dayStreak = streakByDate.get(item.dateIso) || 1
    const fullRunLen = runLengthByDate.get(item.dateIso) || 1
    item.consecutiveDayNumber = dayStreak
    item.isSixthOrSeventhDay = dayStreak >= 6
    // Highlight if within the rolling 10-day window AND part of a consecutive run (>= 2 days), OR any Day 6+ shift
    const insideRolling10 = item.dateIso >= rolling10Start && item.dateIso <= anchorIso
    item.inRolling10DayStreak = (insideRolling10 && fullRunLen >= 2) || dayStreak >= 6
  }

  // 4) Sort strictly newest-first
  return items.sort(
    (a, b) =>
      b.dateIso.localeCompare(a.dateIso) ||
      b.startTime.localeCompare(a.startTime) ||
      a.showTitle.localeCompare(b.showTitle)
  )
}

/**
 * Filters job history rows by `daysFilter` (`10 | 30 | 90 | 0`, where `0` = All History).
 * When `anchorDateIso` is provided (e.g., clicking a past/future show's 6th/7th-day badge),
 * the rolling window ends on `anchorDateIso`; otherwise it ends on today's local date (plus
 * any upcoming confirmed shifts when viewing All or future-anchored windows).
 */
export function filterJobHistoryByDays(
  items: EmployeeJobHistoryItem[],
  daysFilter: JobHistoryDaysFilter,
  anchorDateIso?: string | null
): EmployeeJobHistoryItem[] {
  if (daysFilter === 0) return items

  const todayIso = new Date().toLocaleDateString('en-CA')
  const endIso =
    anchorDateIso && /^\d{4}-\d{2}-\d{2}/.test(anchorDateIso)
      ? anchorDateIso.slice(0, 10)
      : todayIso
  const startIso = addDaysIso(endIso, -(daysFilter - 1))

  if (anchorDateIso) {
    return items.filter((item) => item.dateIso >= startIso && item.dateIso <= endIso)
  }

  // Without an explicit anchor date, include shifts from the rolling lookback window through upcoming confirmed calls
  return items.filter((item) => item.dateIso >= startIso)
}

export function summarizeEmployeeJobHistory(
  items: EmployeeJobHistoryItem[]
): EmployeeJobHistorySummary {
  let totalHours = 0
  let stHours = 0
  let otHours = 0
  let dtHours = 0
  let hdrHours = 0
  let mealsCount = 0
  let subtotalAmount = 0
  let maxConsecutiveStreak = 0
  let rolling10DayStreakCount = 0

  for (const item of items) {
    totalHours += item.totalHours
    stHours += item.stHours
    otHours += item.otHours
    dtHours += item.dtHours
    hdrHours += item.hdrHours
    if (item.meals != null && Number.isFinite(item.meals)) mealsCount += item.meals
    subtotalAmount += item.subtotal
    if (item.consecutiveDayNumber > maxConsecutiveStreak) {
      maxConsecutiveStreak = item.consecutiveDayNumber
    }
    if (item.inRolling10DayStreak) rolling10DayStreakCount += 1
  }

  return {
    shiftCount: items.length,
    totalHours: Number(totalHours.toFixed(2)),
    stHours: Number(stHours.toFixed(2)),
    otHours: Number(otHours.toFixed(2)),
    dtHours: Number(dtHours.toFixed(2)),
    hdrHours: Number(hdrHours.toFixed(2)),
    mealsCount,
    subtotalAmount: Number(subtotalAmount.toFixed(2)),
    maxConsecutiveStreak,
    rolling10DayStreakCount,
  }
}
