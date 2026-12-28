import {
  normalizeConsecutiveDayScope,
  type ConsecutiveDayScope,
} from '@/lib/rateSheetRules'

export type AnomalyCode =
  | 'ZERO_RATE'
  | 'MISSING_MEAL_REVIEW'
  | 'OVERNIGHT_DT_WINDOW'
  | 'UNVERIFIED_WALK_IN'
  | 'OT_SPIKE'

export type AnomalySeverity = 'critical' | 'warning'

export interface StewardAnomaly {
  id: string
  rowKey: string
  employeeId: string
  employeeName: string
  dateWorked: string
  code: AnomalyCode
  severity: AnomalySeverity
  badge: string
  message: string
}

export interface StewardAuditRules {
  mealPenaltyAfterHours?: number
  overnightDtStart?: string
  overnightDtEnd?: string
  dailyOtAfterHours?: number
  alert6thDay?: boolean
  alert7thDay?: boolean
  consecutiveDayScope?: ConsecutiveDayScope
}

export interface StewardAuditSummary {
  anomalies: StewardAnomaly[]
  criticalCount: number
  warningCount: number
  countsByCode: Record<AnomalyCode, number>
  rowAnomalies: Map<string, StewardAnomaly[]>
  isClean: boolean
}

const EVENT_NOISE_WORDS = new Set([
  'the',
  'and',
  'for',
  'show',
  'event',
  'live',
  'tour',
  'load',
  'setup',
  'strike',
  'day',
  'main',
  'stage',
  'hall',
  'ballroom',
  'keynote',
  'breakout',
  'breakouts',
  'expo',
  'general',
  'session',
  'concert',
  'arena',
  'center',
  'convention',
  'annual',
])

function tokenizeEventName(name?: string | null): string[] {
  return String(name || '')
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !EVENT_NOISE_WORDS.has(w))
}

/**
 * Determines whether two shows belong to the same multi-venue event:
 * 1. Exact case-insensitive match on `event_series` when present on both shows.
 * 2. Fuzzy event match on project_name tokens (e.g., "NVIDIA GTC Keynote" & "NVIDIA GTC Expo").
 */
export function isSameEventShow(
  targetShow: { id?: string; project_name?: string | null; event_series?: string | null } | null,
  otherShow: { id?: string; project_name?: string | null; event_series?: string | null } | null
): boolean {
  if (!targetShow || !otherShow) return false
  if (targetShow.id && otherShow.id && String(targetShow.id) === String(otherShow.id)) {
    return true
  }

  const s1 = String(targetShow.event_series || '').trim().toLowerCase()
  const s2 = String(otherShow.event_series || '').trim().toLowerCase()
  if (s1 && s2) return s1 === s2

  const t1 = tokenizeEventName(targetShow.project_name)
  const t2 = tokenizeEventName(otherShow.project_name)
  if (t1.length === 0 || t2.length === 0) return false

  // Strong primary event brand prefix match (e.g. "nvidia", "coachella", "dreamforce")
  if (t1[0] === t2[0] && t1[0].length >= 4) return true

  // Or >= 2 overlapping meaningful event tokens
  const set2 = new Set(t2)
  const overlap = t1.filter((tok) => set2.has(tok))
  return overlap.length >= 2
}

export interface ExposureCellInfo {
  eventStreak: number
  employerStreak: number
  eventVenues: string[]
  employerShows: string[]
}

export interface ExposureWorkerAlert {
  employeeId: string
  employeeName: string
  dateWorked: string
  kind: 'EVENT' | 'EMPLOYER'
  streak: number
  venuesOrShows: string[]
}

export interface MultiVenueExposureSummary {
  byEmpDate: Map<string, ExposureCellInfo>
  eventAlerts: ExposureWorkerAlert[]
  employerAlerts: ExposureWorkerAlert[]
  totalExposedWorkers: number
}

function computeStreakForDate(dates: Set<string>, dateStr: string): number {
  let streak = 1
  const cur = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(cur.getTime())) return 1
  while (true) {
    cur.setDate(cur.getDate() - 1)
    const prev = cur.toISOString().slice(0, 10)
    if (dates.has(prev)) streak++
    else break
  }
  return streak
}

/**
 * Multi-Venue 6th/7th-Day Exposure Radar (#10):
 * Simultaneously tracks:
 * - Event consecutive-day streaks across multi-venue shows (event_series + fuzzy event match)
 * - Employer-wide consecutive-day streaks across all shows under the active employer
 * Produces flashy Event alerts and muted Employer alerts for manual Steward verification.
 */
export function computeMultiVenueExposureRadar(params: {
  show: {
    id: string
    project_name?: string | null
    event_series?: string | null
    employer_id?: string | null
    venue_name?: string | null
  } | null
  gridRows: Array<{ employee_id?: string | null; date_worked?: string | null }>
  historyRows: Array<{
    employee_id?: string | null
    date_worked?: string | null
    show_id?: string | null
    shows?: {
      id?: string
      employer_id?: string | null
      project_name?: string | null
      event_series?: string | null
      venue_name?: string | null
    } | null
  }>
  crewMap: Map<string, { first_name?: string | null; last_name?: string | null }>
  rules?: StewardAuditRules
}): MultiVenueExposureSummary {
  const { show, gridRows, historyRows, crewMap, rules } = params
  const byEmpDate = new Map<string, ExposureCellInfo>()
  const eventAlerts: ExposureWorkerAlert[] = []
  const employerAlerts: ExposureWorkerAlert[] = []
  const exposedWorkerIds = new Set<string>()

  if (!show) {
    return { byEmpDate, eventAlerts, employerAlerts, totalExposedWorkers: 0 }
  }

  const scope = normalizeConsecutiveDayScope(rules?.consecutiveDayScope, 'BOTH')
  if (scope === 'OFF') {
    return { byEmpDate, eventAlerts, employerAlerts, totalExposedWorkers: 0 }
  }

  const allowEvent = scope === 'NAMED_EVENT' || scope === 'BOTH'
  const allowEmployer = scope === 'EMPLOYER' || scope === 'BOTH'
  const alert6 = rules?.alert6thDay !== false
  const alert7 = rules?.alert7thDay !== false
  const targetEmpId = show.employer_id ? String(show.employer_id) : ''

  const eventDatesByEmp = new Map<string, Set<string>>()
  const eventVenuesByEmp = new Map<string, Set<string>>()
  const employerDatesByEmp = new Map<string, Set<string>>()
  const employerShowsByEmp = new Map<string, Set<string>>()

  const record = (
    empIdRaw: string | null | undefined,
    dateRaw: string | null | undefined,
    rowShow: {
      id?: string
      employer_id?: string | null
      project_name?: string | null
      event_series?: string | null
      venue_name?: string | null
    } | null
  ) => {
    const empId = String(empIdRaw || '').trim()
    const dStr = String(dateRaw || '').slice(0, 10)
    if (!empId || !/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return

    if (isSameEventShow(show, rowShow)) {
      if (!eventDatesByEmp.has(empId)) eventDatesByEmp.set(empId, new Set())
      eventDatesByEmp.get(empId)!.add(dStr)
      const label = String(rowShow?.venue_name || rowShow?.project_name || '').trim()
      if (label) {
        if (!eventVenuesByEmp.has(empId)) eventVenuesByEmp.set(empId, new Set())
        eventVenuesByEmp.get(empId)!.add(label)
      }
    }

    if (targetEmpId && rowShow?.employer_id && String(rowShow.employer_id) === targetEmpId) {
      if (!employerDatesByEmp.has(empId)) employerDatesByEmp.set(empId, new Set())
      employerDatesByEmp.get(empId)!.add(dStr)
      const shLabel = String(rowShow?.project_name || '').trim()
      if (shLabel) {
        if (!employerShowsByEmp.has(empId)) employerShowsByEmp.set(empId, new Set())
        employerShowsByEmp.get(empId)!.add(shLabel)
      }
    }
  }

  for (const h of historyRows) {
    record(h.employee_id, h.date_worked, h.shows || null)
  }
  for (const r of gridRows) {
    if (r.employee_id) record(r.employee_id, r.date_worked, show)
  }

  // Evaluate streaks for every unique (employee_id, date_worked) on the active show grid
  const seenKeys = new Set<string>()
  for (const r of gridRows) {
    const empId = String(r.employee_id || '').trim()
    const dStr = String(r.date_worked || '').slice(0, 10)
    if (!empId || !/^\d{4}-\d{2}-\d{2}$/.test(dStr)) continue
    const key = `${empId}_${dStr}`
    if (seenKeys.has(key)) continue
    seenKeys.add(key)

    const evtDates = eventDatesByEmp.get(empId)
    const empDates = employerDatesByEmp.get(empId)
    const eventStreak = evtDates?.has(dStr) ? computeStreakForDate(evtDates, dStr) : 0
    const employerStreak = empDates?.has(dStr) ? computeStreakForDate(empDates, dStr) : 0

    const eventVenues = Array.from(eventVenuesByEmp.get(empId) || [])
    const employerShows = Array.from(employerShowsByEmp.get(empId) || [])

    byEmpDate.set(key, {
      eventStreak,
      employerStreak,
      eventVenues,
      employerShows,
    })

    const w = crewMap.get(empId)
    const empName = w ? `${w.last_name || ''}, ${w.first_name || ''}`.trim() : empId.slice(0, 8)

    const hitEvent = allowEvent && ((eventStreak === 6 && alert6) || (eventStreak >= 7 && alert7))
    const hitEmployer =
      allowEmployer && ((employerStreak === 6 && alert6) || (employerStreak >= 7 && alert7))

    if (hitEvent) {
      exposedWorkerIds.add(empId)
      eventAlerts.push({
        employeeId: empId,
        employeeName: empName,
        dateWorked: dStr,
        kind: 'EVENT',
        streak: eventStreak,
        venuesOrShows: eventVenues,
      })
    } else if (hitEmployer) {
      exposedWorkerIds.add(empId)
      employerAlerts.push({
        employeeId: empId,
        employeeName: empName,
        dateWorked: dStr,
        kind: 'EMPLOYER',
        streak: employerStreak,
        venuesOrShows: employerShows,
      })
    }
  }

  eventAlerts.sort((a, b) => b.streak - a.streak || a.employeeName.localeCompare(b.employeeName))
  employerAlerts.sort((a, b) => b.streak - a.streak || a.employeeName.localeCompare(b.employeeName))

  return {
    byEmpDate,
    eventAlerts,
    employerAlerts,
    totalExposedWorkers: exposedWorkerIds.size,
  }
}

function parseMinutesOfDay(hhmm?: string | null, fallbackMinutes = 0): number {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return fallbackMinutes
  return Number(m[1]) * 60 + Number(m[2])
}

function isCallInOvernightWindow(
  callStartIso?: string | null,
  overnightStart = '00:00',
  overnightEnd = '07:00'
): boolean {
  if (!callStartIso) return false
  const d = new Date(callStartIso)
  if (Number.isNaN(d.getTime())) return false
  const mins = d.getHours() * 60 + d.getMinutes()
  const winStart = parseMinutesOfDay(overnightStart, 0)
  const winEnd = parseMinutesOfDay(overnightEnd, 7 * 60)
  if (winStart <= winEnd) {
    return mins >= winStart && mins < winEnd
  }
  return mins >= winStart || mins < winEnd
}

/**
 * Pre-Payroll Anomaly Audit (#9):
 * Flags $0 rates, missing meal-penalty reviews, overnight DT window reviews,
 * unverified walk-ins, and unexpected OT/DT spikes prior to ABI/ADP export.
 * Strictly visual alerts — NEVER auto-populates MP or overnight DT fields.
 */
export function auditStewardPayroll(params: {
  gridRows: Array<{
    rowKey: string
    callId?: string | null
    employee_id?: string | null
    asgStatus?: string | null
    date_worked?: string | null
    base_rate?: number | string | null
    show_call_rate?: number | string | null
    st_hours?: number | string | null
    ot_hours?: number | string | null
    dt_hours?: number | string | null
    hdr_hours?: number | string | null
    mp_hours?: number | string | null
    num_show_calls?: number | string | null
  }>
  calls: Array<{ id: string | number; call_start?: string | null }>
  crewMap: Map<string, { first_name?: string | null; last_name?: string | null }>
  adpDone: Set<string>
  rules?: StewardAuditRules
}): StewardAuditSummary {
  const { gridRows, calls, crewMap, adpDone, rules } = params
  const mealThreshold = Number(rules?.mealPenaltyAfterHours || 5)
  const overnightStart = rules?.overnightDtStart || '00:00'
  const overnightEnd = rules?.overnightDtEnd || '07:00'

  const callById = new Map(calls.map((c) => [String(c.id), c]))
  const anomalies: StewardAnomaly[] = []
  const rowAnomalies = new Map<string, StewardAnomaly[]>()
  const countsByCode: Record<AnomalyCode, number> = {
    ZERO_RATE: 0,
    MISSING_MEAL_REVIEW: 0,
    OVERNIGHT_DT_WINDOW: 0,
    UNVERIFIED_WALK_IN: 0,
    OT_SPIKE: 0,
  }

  const push = (a: StewardAnomaly) => {
    anomalies.push(a)
    countsByCode[a.code]++
    const list = rowAnomalies.get(a.rowKey) || []
    list.push(a)
    rowAnomalies.set(a.rowKey, list)
  }

  for (const r of gridRows) {
    if (!r.employee_id) continue
    const empId = String(r.employee_id)
    const w = crewMap.get(empId)
    const empName = w ? `${w.last_name || ''}, ${w.first_name || ''}`.trim() : empId.slice(0, 8)
    const dateWorked = String(r.date_worked || '').slice(0, 10)

    const st = Number(r.st_hours || 0)
    const ot = Number(r.ot_hours || 0)
    const dt = Number(r.dt_hours || 0)
    const hdr = Number(r.hdr_hours || 0)
    const mp = Number(r.mp_hours || 0)
    const sho = Number(r.num_show_calls || 0)
    const baseRate = Number(r.base_rate || 0)
    const showRate = Number(r.show_call_rate || 0)
    const totalHours = st + ot + dt + hdr

    // 1. $0.00 Rate Check
    if ((totalHours > 0 && baseRate <= 0) || (sho > 0 && showRate <= 0)) {
      push({
        id: `${r.rowKey}-ZERO_RATE`,
        rowKey: r.rowKey,
        employeeId: empId,
        employeeName: empName,
        dateWorked,
        code: 'ZERO_RATE',
        severity: 'critical',
        badge: '$0 Rate',
        message:
          totalHours > 0 && baseRate <= 0
            ? `${empName} (${dateWorked}) has ${totalHours}h entered at $0.00/hr.`
            : `${empName} (${dateWorked}) has ${sho} show call(s) at $0.00 show rate.`,
      })
    }

    // 2. Missing Meal Penalty Visual Window Check (manual steward override required)
    if (totalHours > mealThreshold && mp <= 0) {
      push({
        id: `${r.rowKey}-MEAL`,
        rowKey: r.rowKey,
        employeeId: empId,
        employeeName: empName,
        dateWorked,
        code: 'MISSING_MEAL_REVIEW',
        severity: 'warning',
        badge: 'Meal?',
        message: `${empName} (${dateWorked}) worked ${totalHours}h (>${mealThreshold}h meal window) with 0 MP — verify meal break or enter MP manually.`,
      })
    }

    // 3. Overnight Double-Time Window Visual Alert (manual steward override required)
    const linkedCall = r.callId ? callById.get(String(r.callId)) : undefined
    if (
      totalHours > 0 &&
      dt <= 0 &&
      linkedCall?.call_start &&
      isCallInOvernightWindow(linkedCall.call_start, overnightStart, overnightEnd)
    ) {
      push({
        id: `${r.rowKey}-NIGHT`,
        rowKey: r.rowKey,
        employeeId: empId,
        employeeName: empName,
        dateWorked,
        code: 'OVERNIGHT_DT_WINDOW',
        severity: 'warning',
        badge: 'Night DT?',
        message: `${empName} (${dateWorked}) started inside overnight window (${overnightStart}–${overnightEnd}) with 0 DT — verify & enter overnight DT manually.`,
      })
    }

    // 4. Unverified Walk-In
    if (String(r.asgStatus || '').toUpperCase() === 'WALK-IN' && !adpDone.has(r.rowKey)) {
      push({
        id: `${r.rowKey}-WALKIN`,
        rowKey: r.rowKey,
        employeeId: empId,
        employeeName: empName,
        dateWorked,
        code: 'UNVERIFIED_WALK_IN',
        severity: 'warning',
        badge: 'Walk-In',
        message: `${empName} (${dateWorked}) is an unverified Walk-In (check ADP box once steward-verified).`,
      })
    }

    // 5. Unexpected OT / DT Spike
    const premiumHours = ot + dt + hdr
    if (premiumHours >= 6 || totalHours >= 14 || (st > 0 && ot > st)) {
      push({
        id: `${r.rowKey}-OT`,
        rowKey: r.rowKey,
        employeeId: empId,
        employeeName: empName,
        dateWorked,
        code: 'OT_SPIKE',
        severity: 'warning',
        badge: 'OT Spike',
        message: `${empName} (${dateWorked}) has elevated hours (${st} ST / ${ot} OT / ${dt} DT / ${hdr} HDR = ${totalHours}h total) — double-check before export.`,
      })
    }
  }

  const criticalCount = anomalies.filter((a) => a.severity === 'critical').length
  const warningCount = anomalies.filter((a) => a.severity === 'warning').length

  return {
    anomalies,
    criticalCount,
    warningCount,
    countsByCode,
    rowAnomalies,
    isClean: anomalies.length === 0,
  }
}
