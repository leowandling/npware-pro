export type CandidateStatusKind =
  | 'AVAILABLE'
  | 'PASSED'
  | 'DECLINED'
  | 'VACATION'
  | 'BOOKED'

export type ContactChannelKind = 'WEB_PUSH' | 'EMAIL' | 'PHONE_SMS' | 'NONE'

export interface CandidateStatusBadgeInfo {
  kind: CandidateStatusKind
  lastCallLabel?: string
  nextCallLabel?: string
  shortTurnaround?: boolean
  label: string
  detail?: string
  showName?: string
  jobNumber?: string
  hasVacationBlock?: boolean
  conflictStatus?: string
}

export interface ContactChannelInfo {
  kind: ContactChannelKind
  label: string
  shortLabel: string
  compactLabel: string
  /** High-contrast badge text rendered in CallAssignDrawer (`App Push`, `SMS`, `Call`, or `Email`; defaults to `SMS`). */
  pillLabel: 'App Push' | 'SMS' | 'Call' | 'Email'
  detail?: string
}

export interface CrewMemberRecord {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: number | null
  is_overhire?: boolean | null
  roster_classification?: string | null
  home_local_code?: string | null
  phone?: string | null
  email?: string | null
  city?: string | null
  postal_code?: string | null
  cs_notes?: string | null
  active?: boolean | null
  notify_enabled?: boolean | null
  auth_user_id?: string | null
  available_911?: boolean | null
  // Optional/future explicit contact preference columns
  preferred_contact_method?: string | null
  preferred_dispatch_channel?: string | null
  contact_preference?: string | null
  dispatch_channel?: string | null
  web_push_enabled?: boolean | null
  push_enabled?: boolean | null
  [key: string]: unknown
}

export interface EmployeeSkillRecord {
  employee_id: string | number
  skill_id: string | number
  priority_tier?: number | null
}

export interface ShowRef {
  project_name?: string | null
  job_number?: string | null
}

export interface LaborCallRecord {
  id: string | number
  show_id?: string | number
  position_id?: string | number | null
  required_skill_id?: string | number | null
  _resolved_skill_id?: string | number | null
  call_phase?: string | null
  call_start: string
  call_end?: string | null
  cancelled_at?: string | null
  headcount_needed?: number | null
  resolved_level?: number | null
  base_pay_rate?: number | null
  call_instructions?: string | null
  archived_position_title?: string | null
  _origHeadcount?: number | null
  _slotIndex?: number
  _slotLabel?: string
  _groupedCallIds?: string[]
  _groupedCalls?: LaborCallRecord[]
  pos_title?: string
  skill_name?: string
  shows?: ShowRef | ShowRef[] | null
}

export interface CallAssignmentRecord {
  id: string | number
  call_id: string | number
  employee_id: string | number
  status?: string | null
  response_code?: number | string | null
  notes?: string | null
  needs_reconfirmation?: boolean | null
  reconfirmation_sent_at?: string | null
  offered_at?: string | null
  responded_at?: string | null
}

export interface DispatchNotificationRecord {
  id?: string | number
  show_id: string | number
  call_id?: string | number | null
  employee_id: string | number
  channel: 'push' | 'sms' | 'email' | string
  notification_type: string
  recipient_address?: string | null
  message_body?: string | null
  delivery_status: string
  created_at?: string
  sent_by?: string | null
}

export interface DispatchActionLogEntry {
  id: string
  timestamp: string
  action: string
  summary: string
  tone?: 'info' | 'success' | 'warning' | 'error'
}

export interface EmployeeBlackoutRecord {
  id?: string | number
  employee_id: string | number
  start_at?: string | null
  end_at?: string | null
  reason?: string | null
}

export interface EmployeeUnavailabilityRecord {
  id?: string | number
  employee_id: string | number
  unavailable_date?: string | null
  reason?: string | null
}

export interface LabelListRecord {
  id: string | number
  name: string
  sort_priority?: number | null
  is_default?: boolean | null
}

export interface LabelMemberRecord {
  list_id: string | number
  employee_id: string | number
}

const ACTIVE_BOOKED_STATUSES = new Set(['OFFERED', 'CONFIRMED', 'ACCEPTED'])

function parseTimeOfDay(hhmm?: string | null): { hours: number; minutes: number } {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return { hours: 23, minutes: 59 }
  const hours = Math.min(23, Math.max(0, Number(m[1])))
  const minutes = Math.min(59, Math.max(0, Number(m[2])))
  return { hours, minutes }
}

export function toLocalDateKey(isoOrDate?: string | null): string {
  if (!isoOrDate) return ''
  const trimmed = String(isoOrDate).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return trimmed.slice(0, 10)
  return d.toLocaleDateString('en-CA')
}

/**
 * Resolves a labor call's [startMs, endMs] window.
 * When `call_end` is absent/invalid, applies `defaultCallEndTime` (default `23:59`)
 * on the call's local date so same-day double-bookings are reliably blocked.
 */
export function resolveCallWindow(
  callStart?: string | null,
  callEnd?: string | null,
  defaultCallEndTime = '23:59'
): { startMs: number; endMs: number; dateKey: string } {
  const startDate = callStart ? new Date(callStart) : new Date(NaN)
  const startMs = startDate.getTime()
  const dateKey = toLocalDateKey(callStart)

  if (Number.isNaN(startMs)) {
    return { startMs: 0, endMs: 0, dateKey: '' }
  }

  if (callEnd) {
    const parsedEnd = new Date(callEnd).getTime()
    if (!Number.isNaN(parsedEnd) && parsedEnd > startMs) {
      return { startMs, endMs: parsedEnd, dateKey }
    }
  }

  const { hours, minutes } = parseTimeOfDay(defaultCallEndTime)
  const fallbackEnd = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
    hours,
    minutes,
    59,
    999
  ).getTime()

  return {
    startMs,
    endMs: fallbackEnd > startMs ? fallbackEnd : startMs + 60_000,
    dateKey,
  }
}

function getShowRef(call?: LaborCallRecord | null): ShowRef | null {
  if (!call?.shows) return null
  return Array.isArray(call.shows) ? call.shows[0] || null : call.shows
}

function parseBoundaryMs(val?: string | null, isEnd = false): number {
  if (!val) return NaN
  const trimmed = String(val).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number)
    return isEnd
      ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
      : new Date(y, m - 1, d, 0, 0, 0, 0).getTime()
  }
  return new Date(trimmed).getTime()
}

export function findVacationBlock(
  employeeId: string,
  targetWindow: { startMs: number; endMs: number; dateKey: string },
  blackouts: EmployeeBlackoutRecord[],
  unavailabilities: EmployeeUnavailabilityRecord[]
): { reason: string } | null {
  for (const u of unavailabilities) {
    if (String(u.employee_id) !== employeeId) continue
    if (toLocalDateKey(u.unavailable_date) === targetWindow.dateKey) {
      return { reason: String(u.reason || 'Vacation / Day Off').trim() }
    }
  }

  for (const b of blackouts) {
    if (String(b.employee_id) !== employeeId) continue
    const bStart = parseBoundaryMs(b.start_at, false)
    const bEnd = b.end_at ? parseBoundaryMs(b.end_at, true) : NaN
    if (!Number.isNaN(bStart) && !Number.isNaN(bEnd)) {
      if (bStart < targetWindow.endMs && bEnd > targetWindow.startMs) {
        return { reason: String(b.reason || 'Vacation / Day Off').trim() }
      }
    } else if (toLocalDateKey(b.start_at) === targetWindow.dateKey) {
      return { reason: String(b.reason || 'Vacation / Day Off').trim() }
    }
  }

  return null
}

export function findDoubleBooking(
  employeeId: string,
  targetCallId: string,
  targetWindow: { startMs: number; endMs: number; dateKey: string },
  allAssignments: CallAssignmentRecord[],
  callById: Map<string, LaborCallRecord>,
  defaultCallEndTime = '23:59',
  targetCallIds?: Iterable<string>,
  fallbackShowName?: string | null,
  currentShowId?: string | number | null
): { showName: string; jobNumber?: string; status: string; timeRange?: string } | null {
  const excludedCallIds = new Set<string>([targetCallId])
  if (targetCallIds) {
    for (const id of targetCallIds) excludedCallIds.add(String(id))
  }

  for (const a of allAssignments) {
    if (String(a.employee_id) !== employeeId) continue
    if (excludedCallIds.has(String(a.call_id))) continue
    const st = String(a.status || '').toUpperCase()
    if (!ACTIVE_BOOKED_STATUSES.has(st)) continue

    const otherCall = callById.get(String(a.call_id))
    if (!otherCall || otherCall.cancelled_at) continue

    const otherWin = resolveCallWindow(otherCall.call_start, otherCall.call_end, defaultCallEndTime)
    if (otherWin.startMs < targetWindow.endMs && otherWin.endMs > targetWindow.startMs) {
      const sh = getShowRef(otherCall)
      const sameShowFallback =
        fallbackShowName &&
        currentShowId != null &&
        otherCall.show_id != null &&
        String(otherCall.show_id) === String(currentShowId)
          ? fallbackShowName
          : null
      const fmtT = (iso?: string | null) => {
        if (!iso) return ''
        const d = new Date(iso)
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      }
      const sT = fmtT(otherCall.call_start)
      const eT = fmtT(otherCall.call_end) || defaultCallEndTime
      return {
        showName: String(sh?.project_name || sh?.job_number || sameShowFallback || 'Other Show').trim(),
        jobNumber: sh?.job_number ? String(sh.job_number) : undefined,
        status: st.toLowerCase(),
        timeRange: sT ? `${sT} - ${eT}` : undefined,
      }
    }
  }
  return null
}

export function resolveCandidateStatus(params: {
  employeeId: string
  callId: string
  targetCallIds?: Iterable<string>
  currentShowId?: string | number | null
  currentShowName?: string | null
  targetWindow: { startMs: number; endMs: number; dateKey: string }
  assignments: CallAssignmentRecord[]
  allAssignments: CallAssignmentRecord[]
  callById: Map<string, LaborCallRecord>
  blackouts: EmployeeBlackoutRecord[]
  unavailabilities: EmployeeUnavailabilityRecord[]
  defaultCallEndTime?: string
}): CandidateStatusBadgeInfo {
  const {
    employeeId,
    callId,
    targetCallIds,
    currentShowId,
    currentShowName,
    targetWindow,
    assignments,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime = '23:59',
  } = params

  const callIdSet = new Set<string>([callId])
  if (targetCallIds) {
    for (const id of targetCallIds) callIdSet.add(String(id))
  }

  const booked = findDoubleBooking(
    employeeId,
    callId,
    targetWindow,
    allAssignments,
    callById,
    defaultCallEndTime,
    callIdSet,
    currentShowName,
    currentShowId
  )
  const vacation = findVacationBlock(employeeId, targetWindow, blackouts, unavailabilities)

  const isDeclinedStatus = (st?: string | null) => {
    const up = String(st || '').toUpperCase()
    return up === 'DECLINED' || up === 'DAY_OFF'
  }

  const declinedOnThisCall = assignments.some(
    (a) =>
      callIdSet.has(String(a.call_id)) &&
      String(a.employee_id) === employeeId &&
      isDeclinedStatus(a.status)
  )

  const declinedOnThisShow = !declinedOnThisCall
    ? assignments.some(
        (a) =>
          String(a.employee_id) === employeeId &&
          isDeclinedStatus(a.status)
      )
    : false

  const declinedSameDay = !declinedOnThisCall && !declinedOnThisShow
    ? allAssignments.find((a) => {
        if (String(a.employee_id) !== employeeId) return false
        if (!isDeclinedStatus(a.status)) return false
        const oc = callById.get(String(a.call_id))
        return Boolean(oc && !oc.cancelled_at && toLocalDateKey(oc.call_start) === targetWindow.dateKey)
      })
    : null

  const passedThisCall = assignments.some(
    (a) =>
      callIdSet.has(String(a.call_id)) &&
      String(a.employee_id) === employeeId &&
      String(a.status || '').toUpperCase() === 'PASSED'
  )

  const passedThisShow = !passedThisCall
    ? assignments.some(
        (a) =>
          String(a.employee_id) === employeeId &&
          String(a.status || '').toUpperCase() === 'PASSED'
      )
    : false

  if (booked) {
    const code = booked.status === 'confirmed' ? '[C]' : '[O]'
    const jobPrefix = booked.jobNumber ? `${code} ${booked.jobNumber} - ` : `${code} `
    const showTitle = booked.jobNumber ? `${booked.showName} (#${booked.jobNumber})` : booked.showName
    return {
      kind: 'BOOKED',
      label: `${jobPrefix}${booked.showName}`,
      showName: booked.showName,
      jobNumber: booked.jobNumber,
      hasVacationBlock: Boolean(vacation),
      conflictStatus: booked.status,
      detail: booked.timeRange
        ? `${booked.timeRange}${vacation ? ` • Also: ${vacation.reason}` : ''}`
        : vacation
          ? `Booked on ${showTitle} (${booked.status}) • Also blocked: ${vacation.reason}`
          : `Booked on ${showTitle} (${booked.status})`,
    }
  }

  if (vacation) {
    return {
      kind: 'VACATION',
      label: 'Vacation / Day Off',
      hasVacationBlock: true,
      detail: vacation.reason,
    }
  }

  if (declinedOnThisCall || declinedOnThisShow || declinedSameDay) {
    const oc = declinedSameDay ? callById.get(String(declinedSameDay.call_id)) : null
    const sh = getShowRef(oc)
    const shName = sh?.project_name || sh?.job_number
    return {
      kind: 'DECLINED',
      label: 'Declined',
      detail: declinedOnThisCall
        ? 'Declined this call'
        : declinedOnThisShow
          ? 'Declined call on this show'
          : shName
            ? `Declined same-day call (${shName})`
            : 'Declined call on this date',
    }
  }

  if (passedThisCall || passedThisShow) {
    return {
      kind: 'PASSED',
      label: 'Passed',
      detail: passedThisCall
        ? 'Passed this call (remains available for other calls)'
        : 'Passed on this show (remains available for other calls)',
    }
  }

  return {
    kind: 'AVAILABLE',
    label: 'Available',
    detail: 'No conflicting calls or vacation blocks on this date',
  }
}

/**
 * Resolves a candidate's preferred dispatch contact channel from explicit profile
 * preferences when present, falling back to active profile channels in `crew_members`.
 */
export function resolvePreferredContactChannel(w: CrewMemberRecord): ContactChannelInfo {
  const rawPref = String(
    w.preferred_contact_method ??
      w.preferred_dispatch_channel ??
      w.contact_preference ??
      w.dispatch_channel ??
      ''
  )
    .trim()
    .toLowerCase()

  if (rawPref) {
    if (/(push|web|instant|app|pwa)/.test(rawPref)) {
      return {
        kind: 'WEB_PUSH',
        label: 'Instant Work Call Web Push',
        shortLabel: 'Web Push',
        compactLabel: 'Push',
        pillLabel: 'App Push',
        detail: 'Preferred channel: App Push (Instant Work Call)',
      }
    }
    if (/mail/.test(rawPref)) {
      return {
        kind: 'EMAIL',
        label: 'Email',
        shortLabel: 'Email',
        compactLabel: 'Email',
        pillLabel: 'Email',
        detail: w.email ? `Preferred channel: Email (${w.email})` : 'Preferred channel: Email',
      }
    }
    if (/(^|[^a-z])(call|voice|telephone)([^a-z]|$)/.test(rawPref) && !/(sms|text)/.test(rawPref)) {
      return {
        kind: 'PHONE_SMS',
        label: 'Phone/SMS',
        shortLabel: 'Call',
        compactLabel: 'Call',
        pillLabel: 'Call',
        detail: w.phone ? `Preferred channel: Phone Call (${w.phone})` : 'Preferred channel: Phone Call',
      }
    }
    if (/(sms|text|phone|cell|call)/.test(rawPref)) {
      return {
        kind: 'PHONE_SMS',
        label: 'Phone/SMS',
        shortLabel: 'Phone/SMS',
        compactLabel: 'SMS',
        pillLabel: 'SMS',
        detail: w.phone ? `Preferred channel: SMS (${w.phone})` : 'Preferred channel: SMS',
      }
    }
  }

  if (w.web_push_enabled === true || w.push_enabled === true || (w.auth_user_id && w.notify_enabled !== false)) {
    return {
      kind: 'WEB_PUSH',
      label: 'Instant Work Call Web Push',
      shortLabel: 'Web Push',
      compactLabel: 'Push',
      pillLabel: 'App Push',
      detail: 'Portal-linked crew member with App Push enabled',
    }
  }

  if (w.phone && w.notify_enabled !== false) {
    return {
      kind: 'PHONE_SMS',
      label: 'Phone/SMS',
      shortLabel: 'Phone/SMS',
      compactLabel: 'SMS',
      pillLabel: 'SMS',
      detail: `SMS: ${w.phone}`,
    }
  }

  if (w.email) {
    return {
      kind: 'EMAIL',
      label: 'Email',
      shortLabel: 'Email',
      compactLabel: 'Email',
      pillLabel: 'Email',
      detail: `Email: ${w.email}`,
    }
  }

  if (w.phone) {
    return {
      kind: 'PHONE_SMS',
      label: 'Phone/SMS',
      shortLabel: 'Phone/SMS',
      compactLabel: 'SMS',
      pillLabel: 'SMS',
      detail: `SMS: ${w.phone}`,
    }
  }

  return {
    kind: 'NONE',
    label: 'SMS (Default)',
    shortLabel: 'SMS',
    compactLabel: 'SMS',
    pillLabel: 'SMS',
    detail: 'No preferred contact channel saved on profile — defaults to SMS',
  }
}

/**
 * Referral list tier rank: primary list (Members) -> Overhire/WR, then skill priority tier, then seniority.
 */
export function getReferralListRank(w: CrewMemberRecord): number {
  if (!w.is_overhire) return 0
  return 1
}

export function compareByReferralTierAndSeniority(
  a: CrewMemberRecord & { tier: number },
  b: CrewMemberRecord & { tier: number }
): number {
  const rankDiff = getReferralListRank(a) - getReferralListRank(b)
  if (rankDiff !== 0) return rankDiff
  if (a.tier !== b.tier) return a.tier - b.tier
  const senA = a.sen_number ?? 99999
  const senB = b.sen_number ?? 99999
  if (senA !== senB) return senA - senB
  return String(a.last_name || '').localeCompare(String(b.last_name || ''))
}

export function isActiveAssignmentStatus(status?: string | null): boolean {
  const st = String(status || '').toUpperCase()
  return st === 'OFFERED' || st === 'CONFIRMED' || st === 'ACCEPTED'
}

export function isAssignmentNeedingReconfirmation(a?: CallAssignmentRecord | null): boolean {
  if (!a || !isActiveAssignmentStatus(a.status)) return false
  return a.needs_reconfirmation === true && !a.reconfirmation_sent_at
}

export function isAssignmentReconfirmSent(a?: CallAssignmentRecord | null): boolean {
  if (!a || !isActiveAssignmentStatus(a.status)) return false
  return a.needs_reconfirmation === true && Boolean(a.reconfirmation_sent_at)
}

export function toLocalHHMM(iso?: string | null, fallback = ''): string {
  if (!iso) return fallback
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return fallback
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function formatTimeDisplay(iso?: string | null, fallbackHHMM = '23:59'): string {
  if (iso) {
    const d = new Date(iso)
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  }
  const { hours, minutes } = parseTimeOfDay(fallbackHHMM)
  const sample = new Date(2000, 0, 1, hours, minutes)
  return sample.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function buildIsoFromDateAndTime(
  dateStr: string,
  startHHMM: string,
  endHHMM?: string | null,
  defaultCallEndTime = '23:59'
): { callStartIso: string; callEndIso: string; effectiveEndHHMM: string } {
  const startParts = parseTimeOfDay(startHHMM || '08:00')
  const [y, m, d] = dateStr.split('-').map(Number)
  const startDate = new Date(y, (m || 1) - 1, d || 1, startParts.hours, startParts.minutes, 0, 0)

  const effectiveEndHHMM = endHHMM && /^\d{1,2}:\d{2}/.test(endHHMM.trim())
    ? endHHMM.trim().slice(0, 5)
    : defaultCallEndTime
  const endParts = parseTimeOfDay(effectiveEndHHMM)
  const endDate = new Date(y, (m || 1) - 1, d || 1, endParts.hours, endParts.minutes, 0, 0)
  if (endDate.getTime() <= startDate.getTime()) {
    endDate.setDate(endDate.getDate() + 1)
  }

  return {
    callStartIso: startDate.toISOString(),
    callEndIso: endDate.toISOString(),
    effectiveEndHHMM,
  }
}

export interface ConsolidatedCallGroup extends LaborCallRecord {
  _rowKey: string
  _dayKey: string
  _groupedCalls: LaborCallRecord[]
  _groupedCallIds: string[]
  _origHeadcount: number
  _activeAssignments: CallAssignmentRecord[]
  _confirmedCount: number
  _reconfirmPendingCount: number
}

/**
 * Consolidates labor calls sharing the same local date, start time, effective end time,
 * and position/skill into grouped bulk rows while preserving all underlying call IDs.
 */
export function buildConsolidatedCallGroups(
  calls: LaborCallRecord[],
  assignments: CallAssignmentRecord[],
  resolvePositionLabel: (c: LaborCallRecord) => string,
  sortMode: 'DATE' | 'POSITION' | 'DISPATCH',
  defaultCallEndTime = '23:59',
  assignmentsByCallId?: Map<string, CallAssignmentRecord[]>
): ConsolidatedCallGroup[] {
  const groups = new Map<string, LaborCallRecord[]>()

  for (const c of calls) {
    if (c.cancelled_at) continue
    const dayKey = toLocalDateKey(c.call_start) || 'UNSCHEDULED'
    const startKey = toLocalHHMM(c.call_start, '00:00')
    const endKey = toLocalHHMM(c.call_end, defaultCallEndTime)
    const posKey =
      c.position_id != null
        ? `pos:${c.position_id}`
        : c.required_skill_id != null
          ? `sk:${c.required_skill_id}`
          : `lbl:${resolvePositionLabel(c).toLowerCase()}`
    const groupKey = `${dayKey}|${startKey}|${endKey}|${posKey}`
    const arr = groups.get(groupKey) || []
    arr.push(c)
    groups.set(groupKey, arr)
  }

  const asgMap =
    assignmentsByCallId ||
    (() => {
      const m = new Map<string, CallAssignmentRecord[]>()
      for (const a of assignments) {
        if (!isActiveAssignmentStatus(a.status)) continue
        const k = String(a.call_id)
        const b = m.get(k)
        if (b) b.push(a)
        else m.set(k, [a])
      }
      return m
    })()

  const out: ConsolidatedCallGroup[] = []
  for (const [groupKey, list] of groups.entries()) {
    const primary = list[0]
    const callIds = list.map((x) => String(x.id))
    const totalHeadcount = list.reduce((sum, x) => sum + Math.max(1, Number(x.headcount_needed) || 1), 0)
    const activeAsg: CallAssignmentRecord[] = []
    for (const cid of callIds) {
      const listForCall = asgMap.get(cid)
      if (listForCall) {
        for (const a of listForCall) {
          if (isActiveAssignmentStatus(a.status)) {
            activeAsg.push(a)
          }
        }
      }
    }
    const confirmedCount = activeAsg.filter((a) =>
      ['CONFIRMED', 'ACCEPTED'].includes(String(a.status || '').toUpperCase())
    ).length
    const reconfirmPendingCount = activeAsg.filter((a) => isAssignmentNeedingReconfirmation(a)).length
    const mergedNotes = Array.from(
      new Set(list.map((x) => String(x.call_instructions || '').trim()).filter(Boolean))
    ).join(' | ')

    out.push({
      ...primary,
      headcount_needed: totalHeadcount,
      call_instructions: mergedNotes || primary.call_instructions || null,
      _rowKey: `grp:${groupKey}`,
      _dayKey: toLocalDateKey(primary.call_start) || 'UNSCHEDULED',
      _groupedCalls: list,
      _groupedCallIds: callIds,
      _origHeadcount: totalHeadcount,
      _activeAssignments: activeAsg,
      _confirmedCount: confirmedCount,
      _reconfirmPendingCount: reconfirmPendingCount,
    })
  }

  const getAsgSen = (asg: CallAssignmentRecord) => {
    const rawCm = (asg as { crew_members?: { sen_number?: number | string | null } | Array<{ sen_number?: number | string | null }> | null }).crew_members; const cm = Array.isArray(rawCm) ? rawCm[0] : rawCm
    return cm?.sen_number != null && Number.isFinite(Number(cm.sen_number)) ? Number(cm.sen_number) : Number.POSITIVE_INFINITY
  }
  if (sortMode === 'DISPATCH') {
    for (const g of out) g._activeAssignments.sort((a, b) => getAsgSen(a) - getAsgSen(b))
  }
  return out.sort((a, b) => {
    const aL = resolvePositionLabel(a)
    const bL = resolvePositionLabel(b)
    if (sortMode === 'POSITION') {
      return aL.localeCompare(bL) || String(a.call_start || '').localeCompare(String(b.call_start || ''))
    }
    if (sortMode === 'DISPATCH') {
      const sa = a._activeAssignments.length > 0 ? getAsgSen(a._activeAssignments[0]) : Number.POSITIVE_INFINITY
      const sb = b._activeAssignments.length > 0 ? getAsgSen(b._activeAssignments[0]) : Number.POSITIVE_INFINITY
      if (sa !== sb) return sa - sb
    }
    return String(a.call_start || '').localeCompare(String(b.call_start || '')) || aL.localeCompare(bL)
  })
}

/**
 * Distributes new assignments across one or more grouped underlying `labor_calls`
 * based on remaining headcount capacity per call.
 */
export function distributeAssignmentsToCalls(
  employeeIds: string[],
  targetCalls: LaborCallRecord[],
  existingAssignments: CallAssignmentRecord[]
): Array<{ call_id: string | number; employee_id: string }> {
  const remainingByCall = targetCalls.map((c) => {
    const filled = existingAssignments.filter(
      (a) => String(a.call_id) === String(c.id) && isActiveAssignmentStatus(a.status)
    ).length
    const needed = Math.max(1, Number(c.headcount_needed) || 1)
    return { call_id: c.id, open: Math.max(0, needed - filled) }
  })

  const out: Array<{ call_id: string | number; employee_id: string }> = []
  for (const empId of employeeIds) {
    const slot = remainingByCall.find((x) => x.open > 0) || remainingByCall[0]
    if (!slot) break
    out.push({ call_id: slot.call_id, employee_id: empId })
    if (slot.open > 0) slot.open--
  }
  return out
}

/**
 * Picks top qualified, AVAILABLE-only candidates in Referral Tier -> Seniority order
 * for Autofill (AF), strictly excluding Booked, Vacation, Declined, Passed, and already-assigned crew.
 */
export function pickAutofillCandidates(params: {
  targetCalls: LaborCallRecord[]
  requiredSkillId: string | number | null
  neededCount: number
  crew: CrewMemberRecord[]
  empSkills: EmployeeSkillRecord[]
  assignments: CallAssignmentRecord[]
  allAssignments: CallAssignmentRecord[]
  callById: Map<string, LaborCallRecord>
  blackouts: EmployeeBlackoutRecord[]
  unavailabilities: EmployeeUnavailabilityRecord[]
  defaultCallEndTime?: string
  alreadyPickedEmpIds?: Set<string>
}): CrewMemberRecord[] {
  const {
    targetCalls,
    requiredSkillId,
    neededCount,
    crew,
    empSkills,
    assignments,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime = '23:59',
    alreadyPickedEmpIds = new Set<string>(),
  } = params

  if (neededCount <= 0 || !targetCalls.length) return []
  const primaryCall = targetCalls[0]
  const targetCallIds = new Set(targetCalls.map((c) => String(c.id)))
  const targetWindow = resolveCallWindow(primaryCall.call_start, primaryCall.call_end, defaultCallEndTime)

  const skillTierMap = new Map<string, number>()
  if (requiredSkillId != null) {
    for (const es of empSkills) {
      if (String(es.skill_id) === String(requiredSkillId)) {
        skillTierMap.set(String(es.employee_id), Number(es.priority_tier || 1))
      }
    }
  }

  const assignedOnTarget = new Set(
    assignments
      .filter((a) => targetCallIds.has(String(a.call_id)) && isActiveAssignmentStatus(a.status))
      .map((a) => String(a.employee_id))
  )

  const uniqCrew = Array.from(new Map(crew.map((x) => [String(x.id), x])).values())

  const eligible = uniqCrew
    .filter((w) => {
      const wid = String(w.id)
      if (w.active === false) return false
      if (assignedOnTarget.has(wid) || alreadyPickedEmpIds.has(wid)) return false
      if (requiredSkillId != null && !skillTierMap.has(wid)) return false
      const st = resolveCandidateStatus({
        employeeId: wid,
        callId: String(primaryCall.id),
        targetWindow,
        assignments,
        allAssignments,
        callById,
        blackouts,
        unavailabilities,
        defaultCallEndTime,
      })
      return st.kind === 'AVAILABLE'
    })
    .map((w) => ({ ...w, tier: skillTierMap.get(String(w.id)) || 1 }))
    .sort(compareByReferralTierAndSeniority)

  return eligible.slice(0, neededCount)
}

export function mapContactChannelToDbChannel(kind: ContactChannelKind): 'push' | 'sms' | 'email' {
  if (kind === 'WEB_PUSH') return 'push'
  if (kind === 'EMAIL') return 'email'
  return 'sms'
}

