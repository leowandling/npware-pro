import { isSameEventShow } from '@/lib/stewardAudit'
import { extractCallStartHHMM } from '@/lib/stewardTime'

export interface ConsecutiveHistoryShowRef {
  id: string
  project_name?: string | null
  job_number?: string | null
  event_series?: string | null
  employer_id?: string | null
  venue_name?: string | null
}

export interface ConsecutiveHistoryShift {
  id: string
  source: 'STEWARD' | 'DISPATCH'
  dateWorked: string
  showId: string
  showName: string
  jobNumber: string
  eventSeries: string
  employerId: string
  employerName: string
  venueName: string
  positionTitle: string
  startTime: string
  endTime: string
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  numShowCalls: number
  meals: number | null
  isSameEvent: boolean
  isSameEmployer: boolean
}

export interface ConsecutiveHistoryDay {
  date: string
  dayOfWeek: string
  isTargetDate: boolean
  isGap: boolean
  overallStreak: number
  eventStreak: number
  employerStreak: number
  shifts: ConsecutiveHistoryShift[]
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function parseIsoUtcParts(dateIso: string): [number, number, number] | null {
  const m = String(dateIso || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

/**
 * Adds `deltaDays` to an ISO YYYY-MM-DD date string using UTC calendar math (DST-safe).
 */
export function addDaysIso(dateIso: string, deltaDays: number): string {
  const parts = parseIsoUtcParts(dateIso)
  if (!parts) return dateIso
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays))
  return d.toISOString().slice(0, 10)
}

/**
 * Builds the 10-day rolling calendar window ending on `endDateIso` (inclusive),
 * ordered chronologically from oldest (`endDate - 9`) to `endDate`.
 */
export function buildRollingTenDayDates(endDateIso: string, windowDays = 10): string[] {
  const count = Math.max(1, Math.min(31, Math.round(windowDays)))
  const parts = parseIsoUtcParts(endDateIso)
  if (!parts) return []
  const out: string[] = []
  for (let offset = -(count - 1); offset <= 0; offset++) {
    out.push(addDaysIso(endDateIso, offset))
  }
  return out
}

export function getDayOfWeekShort(dateIso: string): string {
  const parts = parseIsoUtcParts(dateIso)
  if (!parts) return ''
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  return WEEKDAYS[d.getUTCDay()] || ''
}

function unwrapRel<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? val[0] || null : val
}

export interface RawConsecutiveEmployer {
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

export interface RawConsecutiveVenue {
  venue_name?: string | null
}

export interface RawConsecutivePosition {
  position_title?: string | null
}

export interface RawConsecutiveShow {
  id?: string
  project_name?: string | null
  job_number?: string | null
  event_series?: string | null
  employer_id?: string | null
  venues?: RawConsecutiveVenue | RawConsecutiveVenue[] | null
  employers?: RawConsecutiveEmployer | RawConsecutiveEmployer[] | null
}

export interface RawConsecutiveLaborCall {
  id?: string
  show_id?: string | null
  call_start?: string | null
  start_time?: string | null
  cancelled_at?: string | null
  archived_position_title?: string | null
  positions?: RawConsecutivePosition | RawConsecutivePosition[] | null
  shows?: RawConsecutiveShow | RawConsecutiveShow[] | null
}

function resolveEmployerName(empObj: RawConsecutiveEmployer | null | undefined): string {
  if (!empObj) return ''
  return String(empObj.legal_name || empObj.company_name || empObj.name || '').trim()
}

export interface RawStewardHistoryEntry {
  id: string
  show_id?: string | null
  date_worked?: string | null
  position_id?: number | null
  start_time?: string | null
  end_time?: string | null
  st_hours?: number | string | null
  ot_hours?: number | string | null
  dt_hours?: number | string | null
  hdr_hours?: number | string | null
  num_show_calls?: number | string | null
  meals?: number | string | null
  archived_position_title?: string | null
  positions?: RawConsecutivePosition | RawConsecutivePosition[] | null
  shows?: RawConsecutiveShow | RawConsecutiveShow[] | null
}

export interface RawDispatchAssignmentEntry {
  id: string
  status?: string | null
  labor_calls?: RawConsecutiveLaborCall | RawConsecutiveLaborCall[] | null
}

const EXCLUDED_ASSIGNMENT_STATUSES = new Set([
  'DECLINED',
  'PASSED',
  'CANCELLED',
  'CANCELED',
  'DAY_OFF',
  'NO_SHOW',
])

/**
 * Merges `steward_time_entries` and confirmed `call_assignments` over a 10-day rolling window
 * ending on `targetDateIso`, deduplicating dispatch calls already backed by a steward entry on the
 * same date+show+position, and computes chronological Day 1..Day 7+ streak counters.
 */
export function buildConsecutiveHistoryDays(params: {
  targetDateIso: string
  activeShow: ConsecutiveHistoryShowRef | null
  stewardEntries: RawStewardHistoryEntry[]
  callAssignments: RawDispatchAssignmentEntry[]
  windowDays?: number
}): ConsecutiveHistoryDay[] {
  const { targetDateIso, activeShow, stewardEntries, callAssignments, windowDays = 10 } = params
  const dates = buildRollingTenDayDates(targetDateIso, windowDays)
  if (dates.length === 0) return []

  const dateSet = new Set(dates)
  const targetEmployerId = activeShow?.employer_id ? String(activeShow.employer_id) : ''
  const shiftsByDate = new Map<string, ConsecutiveHistoryShift[]>()
  const stewardDedupKeys = new Set<string>()

  const pushShift = (shift: ConsecutiveHistoryShift) => {
    if (!dateSet.has(shift.dateWorked)) return
    const list = shiftsByDate.get(shift.dateWorked) || []
    list.push(shift)
    shiftsByDate.set(shift.dateWorked, list)
  }

  for (const e of stewardEntries || []) {
    const dStr = String(e.date_worked || '').slice(0, 10)
    if (!dateSet.has(dStr)) continue
    const sh = unwrapRel<RawConsecutiveShow>(e.shows)
    const ven = unwrapRel<RawConsecutiveVenue>(sh?.venues)
    const emp = unwrapRel<RawConsecutiveEmployer>(sh?.employers)
    const pos = unwrapRel<RawConsecutivePosition>(e.positions)

    const showId = String(e.show_id || sh?.id || '')
    const posTitle = String(pos?.position_title || e.archived_position_title || 'Position').trim()
    const empId = String(sh?.employer_id || '')

    const sameEvent = isSameEventShow(activeShow, sh)
    const sameEmployer = Boolean(targetEmployerId && empId && empId === targetEmployerId)

    stewardDedupKeys.add(`${dStr}|${showId}|${posTitle.toLowerCase()}`)
    stewardDedupKeys.add(`${dStr}|${showId}`)

    pushShift({
      id: `steward-${e.id}`,
      source: 'STEWARD',
      dateWorked: dStr,
      showId,
      showName: String(sh?.project_name || 'Show'),
      jobNumber: String(sh?.job_number || ''),
      eventSeries: String(sh?.event_series || '').trim(),
      employerId: empId,
      employerName: resolveEmployerName(emp) || '—',
      venueName: String(ven?.venue_name || '').trim() || '—',
      positionTitle: posTitle,
      startTime: String(e.start_time || '').trim(),
      endTime: String(e.end_time || '').trim(),
      stHours: Number(e.st_hours || 0),
      otHours: Number(e.ot_hours || 0),
      dtHours: Number(e.dt_hours || 0),
      hdrHours: Number(e.hdr_hours || 0),
      numShowCalls: Number(e.num_show_calls || 0),
      meals: e.meals == null || e.meals === '' ? null : Number(e.meals),
      isSameEvent: sameEvent,
      isSameEmployer: sameEmployer,
    })
  }

  for (const a of callAssignments || []) {
    const statusUpper = String(a.status || '').toUpperCase()
    if (EXCLUDED_ASSIGNMENT_STATUSES.has(statusUpper)) continue
    const lc = unwrapRel<RawConsecutiveLaborCall>(a.labor_calls)
    if (!lc || lc.cancelled_at) continue

    const dStr = lc.call_start
      ? new Date(lc.call_start).toLocaleDateString('en-CA')
      : ''
    if (!dateSet.has(dStr)) continue

    const sh = unwrapRel<RawConsecutiveShow>(lc.shows)
    const ven = unwrapRel<RawConsecutiveVenue>(sh?.venues)
    const emp = unwrapRel<RawConsecutiveEmployer>(sh?.employers)
    const pos = unwrapRel<RawConsecutivePosition>(lc.positions)

    const showId = String(lc.show_id || sh?.id || '')
    const posTitle = String(pos?.position_title || lc.archived_position_title || 'Position').trim()

    // Skip if already represented by a steward_time_entries row on this date+show
    if (
      stewardDedupKeys.has(`${dStr}|${showId}|${posTitle.toLowerCase()}`) ||
      stewardDedupKeys.has(`${dStr}|${showId}`)
    ) {
      continue
    }

    const empId = String(sh?.employer_id || '')
    const sameEvent = isSameEventShow(activeShow, sh)
    const sameEmployer = Boolean(targetEmployerId && empId && empId === targetEmployerId)

    pushShift({
      id: `asg-${a.id}`,
      source: 'DISPATCH',
      dateWorked: dStr,
      showId,
      showName: String(sh?.project_name || 'Show'),
      jobNumber: String(sh?.job_number || ''),
      eventSeries: String(sh?.event_series || '').trim(),
      employerId: empId,
      employerName: resolveEmployerName(emp) || '—',
      venueName: String(ven?.venue_name || '').trim() || '—',
      positionTitle: posTitle,
      startTime: extractCallStartHHMM(lc),
      endTime: '',
      stHours: 0,
      otHours: 0,
      dtHours: 0,
      hdrHours: 0,
      numShowCalls: 0,
      meals: null,
      isSameEvent: sameEvent,
      isSameEmployer: sameEmployer,
    })
  }

  let runningOverall = 0
  let runningEvent = 0
  let runningEmployer = 0

  return dates.map((dStr) => {
    const shifts = (shiftsByDate.get(dStr) || []).sort(
      (a, b) => a.startTime.localeCompare(b.startTime) || a.showName.localeCompare(b.showName)
    )
    const isGap = shifts.length === 0
    const hasEvent = shifts.some((s) => s.isSameEvent)
    const hasEmployer = shifts.some((s) => s.isSameEmployer)

    runningOverall = isGap ? 0 : runningOverall + 1
    runningEvent = hasEvent ? runningEvent + 1 : 0
    runningEmployer = hasEmployer ? runningEmployer + 1 : 0

    return {
      date: dStr,
      dayOfWeek: getDayOfWeekShort(dStr),
      isTargetDate: dStr === targetDateIso,
      isGap,
      overallStreak: runningOverall,
      eventStreak: runningEvent,
      employerStreak: runningEmployer,
      shifts,
    }
  })
}
