import type { SupabaseClient } from '@supabase/supabase-js'
import {
  toLocalDateKey,
  type CallAssignmentRecord,
  type LaborCallRecord,
} from '@/lib/dispatchCandidates'
import {
  extractCallStartHHMM,
  normalizeCompactTimeInput,
} from '@/lib/stewardTime'
import {
  resolveCallLinePay,
  type RateEnginePositionRef,
  type RateEngineOverrideRef,
  type RateEngineLevelRateRef,
} from '@/lib/rateSheetRules'

export interface StewardTimeEntryRow {
  id: string
  show_id?: string | null
  employee_id?: string | null
  position_id?: number | null
  archived_position_title?: string | null
  date_worked: string
  start_time?: string | null
  end_time?: string | null
  level_number?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  meals?: number | null
  mp_hours?: number | null
  hdr_hours?: number | null
  num_show_calls?: number | null
  [key: string]: unknown
}

export interface StewardEntryInsert {
  show_id: string
  employee_id: string
  position_id: number | null
  archived_position_title: string | null
  date_worked: string
  start_time: string | null
  end_time: null
  level_number: number
  base_rate: number
  show_call_rate: number
  st_hours: number
  ot_hours: number
  dt_hours: number
  hdr_hours: number
  meals: null
  mp_hours: number
  num_show_calls: number
  attendance_status: string
  reconciled: boolean
}

export interface StewardEntryUpdate {
  id: string
  patch: {
    start_time?: string
    position_id?: number
    archived_position_title?: string
    base_rate?: number
    show_call_rate?: number
    level_number?: number
  }
}

export interface StewardSyncPlan {
  toInsert: StewardEntryInsert[]
  toUpdate: StewardEntryUpdate[]
  matchedExistingCount: number
  preservedHoursCount: number
  summary: string
}

export interface StewardSyncInput {
  showId: string
  showStartDate?: string | null
  rateSheetId?: string | number | null
  calls: readonly LaborCallRecord[]
  assignments: readonly CallAssignmentRecord[]
  existingEntries: readonly StewardTimeEntryRow[]
  positions?: Map<number, RateEnginePositionRef> | readonly RateEnginePositionRef[]
  overrides?: readonly RateEngineOverrideRef[]
  levelRates?: readonly RateEngineLevelRateRef[]
  targetAssignmentIds?: readonly (string | number)[]
  onlyConfirmed?: boolean
}

export const INACTIVE_ASSIGNMENT_STATUSES = new Set([
  'DECLINED',
  'DAY_OFF',
  'PASSED',
  'CANCELLED',
  'WITHDRAWN',
  'SKIPPED',
  'DISMISSED',
  'CALLED_OUT',
])

/**
 * Checks whether an assignment status represents a confirmed/accepted booking.
 */
export function isConfirmedStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase()
  return s === 'confirmed' || s === 'accepted'
}

/**
 * Checks whether an assignment represents an unconfirmed assigned/offered tech
 * that should be confirmed when the user clicks 'Confirm All Assigned'.
 */
export function isUnconfirmedAssigned(
  a?: { employee_id?: string | number | null; status?: string | null } | null
): boolean {
  if (!a || !a.employee_id) return false
  const raw = String(a.status || '').trim()
  if (!raw) return true // Assigned with blank or pending status
  const upper = raw.toUpperCase()
  if (INACTIVE_ASSIGNMENT_STATUSES.has(upper)) return false
  return !isConfirmedStatus(raw)
}

/**
 * Pure calculation function that determines what rows to insert and backfill
 * in `steward_time_entries` for confirmed dispatch assignments.
 *
 * CRITICAL GUARDRAIL:
 * NEVER overwrites `st_hours`, `ot_hours`, `dt_hours`, `hdr_hours`, `meals`,
 * `mp_hours`, or `end_time` that a steward has already entered.
 */
export function computeStewardTimeEntriesSync(input: StewardSyncInput): StewardSyncPlan {
  const {
    showId,
    showStartDate,
    rateSheetId,
    calls,
    assignments,
    existingEntries,
    positions,
    overrides,
    levelRates = [],
    targetAssignmentIds,
    onlyConfirmed = true,
  } = input

  const posMap = new Map<number, RateEnginePositionRef>()
  if (positions instanceof Map) {
    positions.forEach((v, k) => posMap.set(k, v))
  } else if (Array.isArray(positions)) {
    positions.forEach((p) => {
      if (p.id != null) posMap.set(Number(p.id), p)
    })
  }

  const callMap = new Map<string, LaborCallRecord>()
  calls.forEach((c) => callMap.set(String(c.id), c))

  const targetIdSet = targetAssignmentIds
    ? new Set(targetAssignmentIds.map((id) => String(id)))
    : null

  // Filter assignments to eligible bookings
  const eligibleAssignments = assignments.filter((a) => {
    if (!a.employee_id) return false
    if (targetIdSet && !targetIdSet.has(String(a.id))) return false
    if (onlyConfirmed && !isConfirmedStatus(a.status)) return false
    return true
  })

  const usedEntryIds = new Set<string>()
  const toInsert: StewardEntryInsert[] = []
  const toUpdate: StewardEntryUpdate[] = []
  let matchedExistingCount = 0
  let preservedHoursCount = 0

  for (const a of eligibleAssignments) {
    const call = callMap.get(String(a.call_id))
    if (!call) continue

    const empId = String(a.employee_id)
    const callDate =
      (call.call_start
        ? toLocalDateKey(call.call_start)
        : showStartDate
          ? toLocalDateKey(showStartDate)
          : '') || new Date().toLocaleDateString('en-CA')

    const rawStartTime = extractCallStartHHMM(call) || '08:00'
    const normStart = normalizeCompactTimeInput(rawStartTime)
    const callStartTime = normStart.valid && normStart.normalized ? normStart.normalized : '08:00'

    let callPosId = call.position_id != null ? Number(call.position_id) : null
    let pos = callPosId != null ? (posMap.get(callPosId) ?? null) : null

    // Fallback: If position_id is null on labor_call, resolve by required_skill_id or title
    if (!pos && posMap.size > 0) {
      if (call.required_skill_id != null) {
        for (const p of posMap.values()) {
          if (p.skill_id != null && String(p.skill_id) === String(call.required_skill_id)) {
            pos = p
            callPosId = Number(p.id)
            break
          }
        }
      }
      if (!pos && call.archived_position_title) {
        const titleLower = call.archived_position_title.trim().toLowerCase()
        for (const p of posMap.values()) {
          if (p.position_title && p.position_title.trim().toLowerCase() === titleLower) {
            pos = p
            callPosId = Number(p.id)
            break
          }
        }
      }
    }

    const ovr =
      callPosId != null && overrides
        ? overrides.find((o) => Number(o.position_id) === callPosId) ?? null
        : null

    const resolvedPay = resolveCallLinePay({
      position: pos,
      override: ovr,
      levelRates,
      rateSheetId: rateSheetId || null,
      manualLevelOverride: call.resolved_level ?? null,
    })

    const levelNumber = resolvedPay.levelNumber || 1
    const baseRate =
      resolvedPay.basePayRate > 0 ? resolvedPay.basePayRate : Number(call.base_pay_rate || 0)
    const showCallRate = resolvedPay.showCallRate || 0
    const posTitle = call.archived_position_title || pos?.position_title || null

    // Look for matching unused existing entries for this employee and date
    const candidates = existingEntries.filter(
      (e) =>
        !usedEntryIds.has(String(e.id)) &&
        String(e.employee_id || '') === empId &&
        String(e.date_worked || '').slice(0, 10) === callDate
    )

    let match: StewardTimeEntryRow | null = null

    if (candidates.length === 1) {
      match = candidates[0]
    } else if (candidates.length > 1) {
      // 1. Both position and start time match
      match =
        candidates.find(
          (e) =>
            (callPosId != null && Number(e.position_id) === callPosId) &&
            Boolean(e.start_time && e.start_time === callStartTime)
        ) ||
        // 2. Position matches
        candidates.find((e) => callPosId != null && Number(e.position_id) === callPosId) ||
        // 3. Start time matches
        candidates.find((e) => Boolean(e.start_time && e.start_time === callStartTime)) ||
        // 4. Fallback to first available
        candidates[0]
    }

    if (match) {
      usedEntryIds.add(String(match.id))
      matchedExistingCount++

      const hasStewardHours =
        Number(match.st_hours || 0) > 0 ||
        Number(match.ot_hours || 0) > 0 ||
        Number(match.dt_hours || 0) > 0 ||
        Number(match.hdr_hours || 0) > 0 ||
        Number(match.mp_hours || 0) > 0 ||
        match.end_time != null ||
        match.meals != null

      if (hasStewardHours) {
        preservedHoursCount++
      }

      // Safe non-destructive backfill for missing metadata only
      // (NEVER touch st_hours, ot_hours, dt_hours, end_time, meals, mp_hours)
      const patch: StewardEntryUpdate['patch'] = {}
      if (!match.start_time && callStartTime) {
        patch.start_time = callStartTime
      }
      if (match.position_id == null && callPosId != null) {
        patch.position_id = callPosId
        if (!match.archived_position_title && posTitle) {
          patch.archived_position_title = posTitle
        }
      }
      if ((match.base_rate == null || Number(match.base_rate) === 0) && baseRate > 0) {
        patch.base_rate = baseRate
      }
      if (match.show_call_rate == null && showCallRate > 0) {
        patch.show_call_rate = showCallRate
      }
      if (match.level_number == null && levelNumber > 1) {
        patch.level_number = levelNumber
      }

      if (Object.keys(patch).length > 0) {
        toUpdate.push({ id: String(match.id), patch })
      }
    } else {
      toInsert.push({
        show_id: showId,
        employee_id: empId,
        position_id: callPosId,
        archived_position_title: posTitle,
        date_worked: callDate,
        start_time: callStartTime,
        end_time: null, // Left null for steward to enter
        level_number: levelNumber,
        base_rate: baseRate,
        show_call_rate: showCallRate,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        hdr_hours: 0,
        meals: null,
        mp_hours: 0,
        num_show_calls: 0,
        attendance_status: 'ON_TIME',
        reconciled: false,
      })
    }
  }

  // Generate plain-English summary
  let summary = ''
  if (toInsert.length > 0) {
    summary = `Seeded ${toInsert.length} steward time entr${toInsert.length === 1 ? 'y' : 'ies'} with call start times and pay rates.`
    if (preservedHoursCount > 0) {
      summary += ` Preserved ${preservedHoursCount} existing steward logged hour record${preservedHoursCount === 1 ? '' : 's'}.`
    }
  } else if (matchedExistingCount > 0) {
    summary = `Steward grid is already up to date (${matchedExistingCount} confirmed assignment${matchedExistingCount === 1 ? '' : 's'} verified${preservedHoursCount > 0 ? `, ${preservedHoursCount} with logged hours preserved` : ''}).`
  } else {
    summary = 'No confirmed assignments needed steward synchronization.'
  }

  return {
    toInsert,
    toUpdate,
    matchedExistingCount,
    preservedHoursCount,
    summary,
  }
}

/**
 * Executes a calculated StewardSyncPlan against the database using Supabase.
 */
export async function executeStewardEntriesSync(
  supabase: SupabaseClient,
  plan: StewardSyncPlan
): Promise<{ success: boolean; insertedCount: number; updatedCount: number; error?: string }> {
  try {
    if (plan.toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('steward_time_entries')
        .insert(plan.toInsert)
      if (insErr) {
        return {
          success: false,
          insertedCount: 0,
          updatedCount: 0,
          error: `Error inserting steward time entries: ${insErr.message}`,
        }
      }
    }

    if (plan.toUpdate.length > 0) {
      for (const item of plan.toUpdate) {
        const { error: updErr } = await supabase
          .from('steward_time_entries')
          .update(item.patch)
          .eq('id', item.id)
        if (updErr) {
          // Log but continue with other updates
          console.warn(`[stewardSync] Update warning for entry ${item.id}:`, updErr.message)
        }
      }
    }

    return {
      success: true,
      insertedCount: plan.toInsert.length,
      updatedCount: plan.toUpdate.length,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      insertedCount: 0,
      updatedCount: 0,
      error: `Sync execution failure: ${msg}`,
    }
  }
}

/**
 * Full end-to-end sync for confirmed assignments on a show.
 * Fetches existing steward_time_entries for the show, runs `computeStewardTimeEntriesSync`,
 * and executes inserts/updates while preserving all steward hours.
 */
export async function syncConfirmedAssignmentsToSteward(params: {
  supabase: SupabaseClient
  showId: string
  showStartDate?: string | null
  rateSheetId?: string | number | null
  calls: readonly LaborCallRecord[]
  assignments: readonly CallAssignmentRecord[]
  positions?: Map<number, RateEnginePositionRef> | readonly RateEnginePositionRef[]
  overrides?: readonly RateEngineOverrideRef[]
  levelRates?: readonly RateEngineLevelRateRef[]
  targetAssignmentIds?: readonly (string | number)[]
}): Promise<{
  success: boolean
  plan: StewardSyncPlan
  summary: string
  error?: string
}> {
  const { supabase, showId } = params

  const { data: existingRows, error: fetchErr } = await supabase
    .from('steward_time_entries')
    .select(
      'id, show_id, employee_id, position_id, archived_position_title, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, mp_hours, hdr_hours, num_show_calls'
    )
    .eq('show_id', showId)

  if (fetchErr) {
    return {
      success: false,
      plan: {
        toInsert: [],
        toUpdate: [],
        matchedExistingCount: 0,
        preservedHoursCount: 0,
        summary: `Failed to read steward entries: ${fetchErr.message}`,
      },
      summary: `Failed to read steward entries: ${fetchErr.message}`,
      error: fetchErr.message,
    }
  }

  const existingEntries = (existingRows || []) as StewardTimeEntryRow[]

  const plan = computeStewardTimeEntriesSync({
    showId,
    showStartDate: params.showStartDate,
    rateSheetId: params.rateSheetId,
    calls: params.calls,
    assignments: params.assignments,
    existingEntries,
    positions: params.positions,
    overrides: params.overrides,
    levelRates: params.levelRates,
    targetAssignmentIds: params.targetAssignmentIds,
    onlyConfirmed: true,
  })

  const execRes = await executeStewardEntriesSync(supabase, plan)
  if (!execRes.success) {
    return {
      success: false,
      plan,
      summary: execRes.error || 'Failed to sync steward entries',
      error: execRes.error,
    }
  }

  return {
    success: true,
    plan,
    summary: plan.summary,
  }
}

/**
 * Updates matching steward_time_entries for call(s) when position / pay rate changes in dispatch,
 * while strictly preserving all steward entered hours (st_hours, ot_hours, dt_hours, meals, mp_hours, end_time, etc.).
 */
export async function updateStewardEntriesForPositionChange(params: {
  supabase: SupabaseClient
  showId: string
  callIds: readonly (string | number)[]
  calls: readonly LaborCallRecord[]
  assignments: readonly CallAssignmentRecord[]
  newPositionId: number
  newPositionTitle: string
  newLevelNumber: number
  newBaseRate: number
  newShowCallRate?: number
}): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  const {
    supabase,
    showId,
    callIds,
    calls,
    assignments,
    newPositionId,
    newPositionTitle,
    newLevelNumber,
    newBaseRate,
    newShowCallRate = 0,
  } = params

  try {
    const callIdSet = new Set(callIds.map((id) => String(id)))
    const targetAssignments = assignments.filter(
      (a) => callIdSet.has(String(a.call_id)) && Boolean(a.employee_id)
    )

    if (targetAssignments.length === 0) {
      return { success: true, updatedCount: 0 }
    }

    const targetEmpIds = Array.from(
      new Set(targetAssignments.map((a) => String(a.employee_id)))
    )

    const { data: existingRows, error: fetchErr } = await supabase
      .from('steward_time_entries')
      .select('id, employee_id, date_worked, position_id, start_time')
      .eq('show_id', showId)
      .in('employee_id', targetEmpIds)

    if (fetchErr) {
      return { success: false, updatedCount: 0, error: fetchErr.message }
    }

    const existingEntries = (existingRows || []) as StewardTimeEntryRow[]
    if (existingEntries.length === 0) {
      return { success: true, updatedCount: 0 }
    }

    const callMap = new Map<string, LaborCallRecord>()
    calls.forEach((c) => callMap.set(String(c.id), c))

    const matchedEntryIds = new Set<string>()

    for (const a of targetAssignments) {
      const call = callMap.get(String(a.call_id))
      const callDate = call?.call_start ? toLocalDateKey(call.call_start) : ''
      const rawStartTime = call ? extractCallStartHHMM(call) : null
      const normStart = rawStartTime ? normalizeCompactTimeInput(rawStartTime) : null
      const callStartTime = normStart?.valid && normStart.normalized ? normStart.normalized : null

      const candidates = existingEntries.filter(
        (e) =>
          !matchedEntryIds.has(String(e.id)) &&
          String(e.employee_id || '') === String(a.employee_id) &&
          (!callDate || String(e.date_worked || '').slice(0, 10) === callDate)
      )

      if (candidates.length === 1) {
        matchedEntryIds.add(String(candidates[0].id))
      } else if (candidates.length > 1) {
        // Try to match start time if multiple
        const match =
          (callStartTime && candidates.find((e) => e.start_time === callStartTime)) ||
          candidates[0]
        matchedEntryIds.add(String(match.id))
      }
    }

    if (matchedEntryIds.size === 0) {
      return { success: true, updatedCount: 0 }
    }

    const patch = {
      position_id: newPositionId,
      archived_position_title: newPositionTitle,
      level_number: newLevelNumber,
      base_rate: newBaseRate,
      show_call_rate: newShowCallRate,
    }

    const idList = Array.from(matchedEntryIds)
    const { error: updErr } = await supabase
      .from('steward_time_entries')
      .update(patch)
      .in('id', idList)

    if (updErr) {
      return { success: false, updatedCount: 0, error: updErr.message }
    }

    return { success: true, updatedCount: idList.length }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, updatedCount: 0, error: msg }
  }
}
