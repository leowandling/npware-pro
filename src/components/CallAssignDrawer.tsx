'use client'
import { useState, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'
import { AlertTriangle, Ban, BellRing, CheckCircle2, Clock, Lock, Mail, MessageSquare, Phone, Sparkles, Trash2 } from 'lucide-react'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { HelpBubble } from '@/components/HelpBubble'
import {
  type CallAssignmentRecord,
  type CandidateStatusBadgeInfo,
  type CandidateStatusKind,
  type ContactChannelInfo,
  type CrewMemberRecord,
  type EmployeeBlackoutRecord,
  type EmployeeSkillRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
  type LabelListRecord,
  type LabelMemberRecord,
  compareByReferralTierAndSeniority,
  distributeAssignmentsToCalls,
  resolveCallWindow,
  resolveCandidateStatus,
  resolvePreferredContactChannel,
} from '@/lib/dispatchCandidates'
import {
  compareBestFitCandidates,
  matchesNaturalDispatchQuery,
  parseNaturalDispatchQuery,
  scoreBestFitCandidate,
  type WishlistStatus,
} from '@/lib/dispatchRanking'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface CallAssignDrawerProps {
  call: LaborCallRecord
  show?: Record<string, unknown> | null
  employerName?: string | null
  venueName?: string | null
  crew: CrewMemberRecord[]
  empSkills: EmployeeSkillRecord[]
  assignments: CallAssignmentRecord[]
  allShowCalls: LaborCallRecord[]
  allAssignments: CallAssignmentRecord[]
  blackouts: EmployeeBlackoutRecord[]
  unavailabilities?: EmployeeUnavailabilityRecord[]
  defaultCallEndTime?: string
  memberLabel?: string
  overhireLabel?: string
  labelLists?: LabelListRecord[]
  labelMembers?: LabelMemberRecord[]
  wishlistByCrewId?: Record<string, WishlistStatus>
  venueShiftCounts?: Record<string, number>
  workedVenuesByCrewId?: Record<string, string[]>
  onListsChanged?: (
    newList: LabelListRecord | null,
    memberChange: { action: 'add' | 'remove'; list_id: string; employee_id: string } | null
  ) => void
  onInspectEmployee?: (employeeId: string) => void
  onClose?: () => void
  onAssigned: (status?: string, added?: CallAssignmentRecord[], replaceId?: string) => void
}

const STATUS_BADGE_STYLES: Record<
  CandidateStatusKind,
  { badge: string; dot: string; filterActive: string; shortLabel: string }
> = {
  AVAILABLE: {
    badge: 'bg-emerald-950 border-emerald-500 text-emerald-200 font-bold',
    dot: 'bg-emerald-400',
    filterActive: 'border-emerald-400 bg-emerald-950 text-emerald-200',
    shortLabel: 'Available',
  },
  BOOKED: {
    badge: 'bg-rose-950 border-rose-500 text-rose-200 font-bold',
    dot: 'bg-rose-400',
    filterActive: 'border-rose-400 bg-rose-950 text-rose-200',
    shortLabel: 'Booked',
  },
  VACATION: {
    badge: 'bg-amber-950 border-amber-500 text-amber-200 font-bold',
    dot: 'bg-amber-400',
    filterActive: 'border-amber-400 bg-amber-950 text-amber-200',
    shortLabel: 'Vacation / Day Off',
  },
  PASSED: {
    badge: 'bg-slate-900 border-yellow-500/80 text-yellow-200 font-semibold',
    dot: 'bg-yellow-400',
    filterActive: 'border-yellow-400 bg-slate-900 text-yellow-200',
    shortLabel: 'Passed',
  },
  DECLINED: {
    badge: 'bg-slate-900/90 border-red-900/70 text-red-300/80 font-semibold',
    dot: 'bg-red-400/80',
    filterActive: 'border-red-900/80 bg-slate-900 text-red-300',
    shortLabel: 'Declined',
  },
}

const STATUS_FILTER_ORDER: CandidateStatusKind[] = [
  'AVAILABLE',
  'BOOKED',
  'VACATION',
  'DECLINED',
  'PASSED',
]

function CandidateStatusBadge({ status }: { status: CandidateStatusBadgeInfo }) {
  const style = STATUS_BADGE_STYLES[status.kind]
  const showReasonSubtitle =
    status.kind === 'VACATION' &&
    Boolean(status.detail) &&
    status.detail!.toLowerCase() !== 'vacation / day off'

  return (
    <div
      title={status.detail || status.label}
      className={`flex w-full items-center justify-between gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${style.badge}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {status.kind === 'BOOKED' ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
        ) : status.kind === 'VACATION' ? (
          <Ban className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        ) : (
          <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
        )}
        <span className="truncate">{status.label}</span>
      </div>
      {status.kind === 'BOOKED' && (
        <div
          className="flex shrink-0 items-center gap-1"
          onClick={(ev) => ev.stopPropagation()}
        >
          <span className="rounded border border-rose-400/50 bg-rose-900/90 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-rose-100">
            {status.hasVacationBlock ? 'Blocked' : 'Conflict'}
          </span>
          <HelpBubble
            title="Double-Booking Soft Conflict"
            align="right"
            text={`${status.detail || status.label}. Standard dispatch blocks same-day double-bookings; use the row Override button only if the show times are approved to overlap.`}
          />
        </div>
      )}
      {showReasonSubtitle && (
        <span className="max-w-[90px] shrink-0 truncate text-[10px] font-medium text-amber-200/90">
          {status.detail}
        </span>
      )}
    </div>
  )
}

function ContactChannelPill({ channel }: { channel: ContactChannelInfo }) {
  const label =
    channel.kind === 'WEB_PUSH'
      ? 'Instant Work Call Web Push'
      : channel.kind === 'EMAIL'
        ? 'Email'
        : 'Phone/SMS'

  return (
    <span
      title={channel.detail || channel.label}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-500/50 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-cyan-200"
    >
      {channel.kind === 'WEB_PUSH' ? (
        <BellRing className="h-3 w-3 shrink-0 text-cyan-300" />
      ) : channel.kind === 'EMAIL' ? (
        <Mail className="h-3 w-3 shrink-0 text-cyan-300" />
      ) : channel.pillLabel === 'Call' ? (
        <Phone className="h-3 w-3 shrink-0 text-cyan-300" />
      ) : (
        <MessageSquare className="h-3 w-3 shrink-0 text-cyan-300" />
      )}
      <span className="truncate">{label}</span>
    </span>
  )
}

export function CallAssignDrawer({
  call,
  show,
  employerName,
  venueName,
  crew,
  empSkills,
  assignments,
  allShowCalls,
  allAssignments,
  blackouts,
  unavailabilities = [],
  defaultCallEndTime = '23:59',
  memberLabel = 'Member',
  overhireLabel = 'Overhire',
  labelLists = [],
  labelMembers = [],
  wishlistByCrewId = {},
  venueShiftCounts = {},
  workedVenuesByCrewId = {},
  onListsChanged,
  onInspectEmployee,
  onClose,
  onAssigned,
}: CallAssignDrawerProps) {
  const callScopeKey = `${call?.id ?? ''}-${call?._slotIndex ?? ''}`
  const [listFilter, setListFilter] = useState('ALL')
  const [statusFilterState, setStatusFilterState] = useState<{
    scope: string
    value: 'ALL' | CandidateStatusKind
  }>({ scope: callScopeKey, value: 'ALL' })
  const [floatListId, setFloatListId] = useState('')
  const [newListName, setNewListName] = useState('')
  const [showNewList, setShowNewList] = useState(false)
  const [sortBy, setSortBy] = useState<'TIER' | 'BEST_FIT' | 'SEN' | 'NAME' | 'PART'>('TIER')
  const [search, setSearch] = useState('')
  const [selectedState, setSelectedState] = useState<{
    scope: string
    ids: Set<string>
  }>({ scope: callScopeKey, ids: new Set() })
  const [saving, setSaving] = useState(false)

  const statusFilter: 'ALL' | CandidateStatusKind =
    statusFilterState.scope === callScopeKey ? statusFilterState.value : 'ALL'
  const setStatusFilter = (value: 'ALL' | CandidateStatusKind) =>
    setStatusFilterState({ scope: callScopeKey, value })

  const selectedIds = useMemo(
    () => (selectedState.scope === callScopeKey ? selectedState.ids : new Set<string>()),
    [selectedState, callScopeKey]
  )
  const setSelectedIds = (ids: Set<string>) =>
    setSelectedState({ scope: callScopeKey, ids })

  const callIdStr = String(call.id)
  const targetCalls = useMemo(
    () => (Array.isArray(call._groupedCalls) && call._groupedCalls.length > 0 ? call._groupedCalls : [call]),
    [call]
  )
  const targetCallIdSet = useMemo(
    () => new Set(targetCalls.map((c) => String(c.id))),
    [targetCalls]
  )
  const requiredSkillId = call.required_skill_id ?? call._resolved_skill_id ?? null

  const currentAssigned = useMemo(
    () =>
      assignments.filter(
        (a) =>
          targetCallIdSet.has(String(a.call_id)) &&
          !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED'].includes(
            String(a.status || '').toUpperCase()
          )
      ),
    [assignments, targetCallIdSet]
  )
  const neededRemaining = Math.max(
    0,
    Number(call._origHeadcount || call.headcount_needed || 1) - currentAssigned.length
  )
  const assignedEmpSet = useMemo(
    () => new Set(currentAssigned.map((a) => String(a.employee_id))),
    [currentAssigned]
  )

  const skillTierMap = useMemo(() => {
    const m = new Map<string, number>()
    if (!requiredSkillId) return m
    empSkills
      .filter((es) => String(es.skill_id) === String(requiredSkillId))
      .forEach((es) => m.set(String(es.employee_id), Number(es.priority_tier || 1)))
    return m
  }, [empSkills, requiredSkillId])

  const callById = useMemo(
    () => new Map(allShowCalls.map((c) => [String(c.id), c])),
    [allShowCalls]
  )

  const targetWindow = useMemo(
    () => resolveCallWindow(call.call_start, call.call_end, defaultCallEndTime),
    [call.call_start, call.call_end, defaultCallEndTime]
  )

  const parsedSearch = useMemo(
    () => parseNaturalDispatchQuery(search, venueName),
    [search, venueName]
  )

  const currentShowName =
    show && typeof show.project_name === 'string' ? show.project_name : null

  // Base qualified candidates (locked to required skill/position when defined)
  const qualifiedCandidates = useMemo(() => {
    const enforceSkill = Boolean(requiredSkillId)
    const uniqCrew = Array.from(new Map(crew.map((x) => [String(x.id), x])).values())

    return uniqCrew
      .filter(
        (w) =>
          w.active !== false &&
          (!enforceSkill || skillTierMap.has(String(w.id))) &&
          !assignedEmpSet.has(String(w.id))
      )
      .filter((w) => {
        if (listFilter === 'MEMBER') return !w.is_overhire
        if (listFilter === 'OVERHIRE') return Boolean(w.is_overhire)
        if (listFilter !== 'ALL') {
          return labelMembers.some(
            (lm) => String(lm.list_id) === String(listFilter) && String(lm.employee_id) === String(w.id)
          )
        }
        return true
      })
      .map((w) => {
        const wid = String(w.id)
        const statusInfo = resolveCandidateStatus({
          employeeId: wid,
          callId: callIdStr,
          targetCallIds: targetCallIdSet,
          currentShowId: call.show_id,
          currentShowName,
          targetWindow,
          assignments,
          allAssignments,
          callById,
          blackouts,
          unavailabilities,
          defaultCallEndTime,
        })
        const contactChannel = resolvePreferredContactChannel(w)
        const noteUpper = String(w.cs_notes || '').toUpperCase()
        const isDnd =
          noteUpper.includes('DND') &&
          ((Boolean(employerName) && noteUpper.includes(String(employerName).toUpperCase().slice(0, 6))) ||
            (Boolean(venueName) && noteUpper.includes(String(venueName).toUpperCase().slice(0, 6))))

        const empHist = allAssignments.filter((a) => String(a.employee_id) === wid)
        const yesCnt = empHist.filter((a) =>
          ['CONFIRMED', 'ACCEPTED'].includes(String(a.status || '').toUpperCase())
        ).length
        const totCnt = empHist.filter((a) =>
          ['CONFIRMED', 'ACCEPTED', 'PASSED', 'DECLINED', 'DAY_OFF'].includes(String(a.status || '').toUpperCase())
        ).length
        const partPct = totCnt > 0 ? Math.round((yesCnt / totCnt) * 10000) / 100 : null
        const wishlistStatus: WishlistStatus = wishlistByCrewId[wid] ?? null
        const venueShiftCount = Number(venueShiftCounts[wid] || 0)
        const workedVenueNames = workedVenuesByCrewId[wid] || []
        const tier = skillTierMap.get(wid) || 1
        const bestFit = scoreBestFitCandidate({
          is_overhire: w.is_overhire,
          tier,
          sen_number: w.sen_number,
          statusKind: statusInfo.kind,
          wishlistStatus,
          venueShiftCount,
          partPct,
          isDnd,
        })

        return {
          ...w,
          tier,
          statusInfo,
          contactChannel,
          isDnd,
          partPct,
          wishlistStatus,
          venueShiftCount,
          workedVenueNames,
          bestFitScore: bestFit.score,
          bestFitReasons: bestFit.reasons,
        }
      })
      .filter((w) => matchesNaturalDispatchQuery(w, parsedSearch))
      .sort((a, b) => {
        if (floatListId) {
          const aIn = labelMembers.some(
            (lm) => String(lm.list_id) === String(floatListId) && String(lm.employee_id) === String(a.id)
          )
          const bIn = labelMembers.some(
            (lm) => String(lm.list_id) === String(floatListId) && String(lm.employee_id) === String(b.id)
          )
          if (aIn !== bIn) return aIn ? -1 : 1
        }
        if (sortBy === 'BEST_FIT') return compareBestFitCandidates(a, b)
        if (sortBy === 'NAME') return String(a.last_name || '').localeCompare(String(b.last_name || ''))
        if (sortBy === 'PART' && (a.partPct ?? -1) !== (b.partPct ?? -1)) {
          return (b.partPct ?? -1) - (a.partPct ?? -1)
        }
        if (sortBy === 'SEN') {
          const senDiff = (a.sen_number ?? 99999) - (b.sen_number ?? 99999)
          if (senDiff !== 0) return senDiff
          return compareByReferralTierAndSeniority(a, b)
        }
        return compareByReferralTierAndSeniority(a, b)
      })
  }, [
    crew,
    requiredSkillId,
    skillTierMap,
    assignedEmpSet,
    listFilter,
    parsedSearch,
    sortBy,
    callIdStr,
    targetCallIdSet,
    call.show_id,
    currentShowName,
    targetWindow,
    assignments,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime,
    labelMembers,
    floatListId,
    employerName,
    venueName,
    wishlistByCrewId,
    venueShiftCounts,
    workedVenuesByCrewId,
  ])

  const statusCounts = useMemo(() => {
    const counts: Record<CandidateStatusKind, number> = {
      AVAILABLE: 0,
      PASSED: 0,
      DECLINED: 0,
      VACATION: 0,
      BOOKED: 0,
    }
    for (const c of qualifiedCandidates) {
      counts[c.statusInfo.kind]++
    }
    return counts
  }, [qualifiedCandidates])

  const candidates = useMemo(
    () =>
      statusFilter === 'ALL'
        ? qualifiedCandidates
        : qualifiedCandidates.filter((c) => c.statusInfo.kind === statusFilter),
    [qualifiedCandidates, statusFilter]
  )

  const candidateById = useMemo(
    () => new Map(qualifiedCandidates.map((c) => [String(c.id), c])),
    [qualifiedCandidates]
  )

  async function createSpecialList() {
    const nm = newListName.trim()
    if (!nm) return
    const { data, error } = await supabase
      .from('crew_label_lists')
      .insert([{ name: nm, sort_priority: (labelLists?.length || 0) + 1 }])
      .select('id, name, sort_priority')
      .single()
    if (error) {
      alert('List error: ' + error.message)
      return
    }
    setNewListName('')
    setShowNewList(false)
    if (data?.id) {
      setFloatListId(String(data.id))
      onListsChanged?.(data, null)
    }
  }

  async function toggleListMember(empId: string, targetListId: string) {
    if (!targetListId) return
    const exists = labelMembers.find(
      (lm) => String(lm.list_id) === String(targetListId) && String(lm.employee_id) === String(empId)
    )
    if (exists) {
      onListsChanged?.(null, { action: 'remove', list_id: targetListId, employee_id: empId })
      const { error } = await supabase
        .from('crew_label_members')
        .delete()
        .eq('list_id', targetListId)
        .eq('employee_id', empId)
      if (error) {
        onListsChanged?.(null, { action: 'add', list_id: targetListId, employee_id: empId })
        alert('Remove list member error: ' + error.message)
      }
    } else {
      onListsChanged?.(null, { action: 'add', list_id: targetListId, employee_id: empId })
      const { error } = await supabase
        .from('crew_label_members')
        .insert([{ list_id: targetListId, employee_id: empId }])
      if (error) {
        onListsChanged?.(null, { action: 'remove', list_id: targetListId, employee_id: empId })
        alert('Add list member error: ' + error.message)
      }
    }
  }

  function togglePick(id: string) {
    const candidate = candidateById.get(id)
    if (
      candidate &&
      (candidate.statusInfo.kind === 'VACATION' ||
        candidate.statusInfo.hasVacationBlock ||
        candidate.statusInfo.kind === 'BOOKED')
    ) {
      return
    }
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  async function recordOne(empId: string, st: 'offered' | 'confirmed' | 'passed' | 'day_off') {
    const candidate = candidateById.get(empId)
    const isAssignAction = st === 'offered' || st === 'confirmed'
    let overrideReason: string | null = null

    if (isAssignAction && candidate) {
      if (candidate.statusInfo.kind === 'VACATION' || candidate.statusInfo.hasVacationBlock) {
        appToast(
          `Blocked: ${candidate.first_name || ''} ${candidate.last_name || ''} has an active Vacation / Day Off block.`
        )
        return
      }
      if (candidate.statusInfo.kind === 'BOOKED') {
        const displayName = `${candidate.first_name || ''} ${candidate.last_name || ''}`.trim() || 'Candidate'
        const ok = await appConfirm(
          `${displayName} is already ${candidate.statusInfo.label} during an overlapping call window on this date (${candidate.statusInfo.detail || 'same-day conflict'}). Override double-booking and mark as ${st}?`,
          'Double-Booking Conflict Override',
          `Override & ${st === 'confirmed' ? 'Confirm' : 'Offer'}`
        )
        if (!ok) return
        overrideReason = `Dispatcher double-booking override (${candidate.statusInfo.label})`
      }
    }

    const allocated = distributeAssignmentsToCalls([empId], targetCalls, assignments)[0]
    const targetCallId = allocated?.call_id ?? call.id
    const nowIso = new Date().toISOString()
    const responseCode = st === 'confirmed' ? 1 : st === 'passed' ? 2 : st === 'day_off' ? 3 : null
    const existingRow = assignments.find(
      (a) => String(a.call_id) === String(targetCallId) && String(a.employee_id) === String(empId)
    )
    const tempId = existingRow ? String(existingRow.id) : `temp-${Date.now()}-${empId}`
    onAssigned(
      st,
      [{ id: tempId, call_id: targetCallId, employee_id: empId, status: st, response_code: responseCode, offered_at: nowIso }],
      tempId
    )
    if (overrideReason) {
      // Dispatcher Shield audit trail (who / when / why) for double-booking overrides
      const { error: auditErr } = await supabase.rpc('log_dispatch_skip_or_override', {
        p_call_id: String(targetCallId),
        p_employee_id: String(empId),
        p_action: 'override_assign',
        p_reason: overrideReason,
      })
      if (auditErr) appToast('Override audit log warning: ' + auditErr.message)
    }
    const { data: ins, error } = await supabase
      .from('call_assignments')
      .upsert(
        [
          {
            call_id: targetCallId,
            employee_id: empId,
            status: st,
            response_code: responseCode,
            offered_at: nowIso,
            responded_at: st === 'offered' ? null : nowIso,
            ...(overrideReason ? { override_at: nowIso, override_reason: overrideReason } : {}),
          },
        ],
        { onConflict: 'call_id,employee_id' }
      )
      .select('id, call_id, employee_id, status, response_code, offered_at, responded_at')
    if (error) {
      appToast('Status error: ' + error.message)
      onAssigned(st, existingRow ? [existingRow] : [], tempId)
    } else if (ins?.length) {
      onAssigned(st, ins, tempId)
    }
  }

  async function assignSelected(status: 'offered' | 'confirmed') {
    const eligibleIds = [...selectedIds].filter((id) => {
      const c = candidateById.get(id)
      if (!c) return false
      return (
        c.statusInfo.kind !== 'VACATION' &&
        !c.statusInfo.hasVacationBlock &&
        c.statusInfo.kind !== 'BOOKED'
      )
    })
    if (eligibleIds.length === 0) {
      setSelectedIds(new Set())
      return
    }
    setSaving(true)
    const distributed = distributeAssignmentsToCalls(eligibleIds, targetCalls, assignments)
    const nowIso = new Date().toISOString()
    const responseCode = status === 'confirmed' ? 1 : null
    const rows = distributed.map((d) => ({
      call_id: d.call_id,
      employee_id: d.employee_id,
      status,
      response_code: responseCode,
      offered_at: nowIso,
      responded_at: status === 'confirmed' ? nowIso : null,
    }))
    const { data: ins, error } = await supabase
      .from('call_assignments')
      .upsert(rows, { onConflict: 'call_id,employee_id' })
      .select('id, call_id, employee_id, status, response_code, offered_at, responded_at')
    if (error) appToast('Assign/Confirm error: ' + error.message)
    setSaving(false)
    setSelectedIds(new Set())
    onAssigned(status, ins || [])
  }

  async function clearCurrentAssignment(asg: CallAssignmentRecord) {
    const candidate = crew.find((c) => String(c.id) === String(asg.employee_id))
    const displayName = candidate ? `${candidate.first_name || ''} ${candidate.last_name || ''}`.trim() : 'Candidate'
    const isConf = ['CONFIRMED', 'ACCEPTED'].includes(String(asg.status || '').toUpperCase())
    if (isConf && !(await appConfirm(`Move confirmed assignment for ${displayName} back to Pending / Offered?`, 'Clear Assignment', 'Move to Pending'))) return
    setSaving(true)
    const { data: updated, error } = await supabase
      .from('call_assignments')
      .update({
        status: 'offered',
        responded_at: null,
        response_code: null,
      })
      .eq('id', asg.id)
      .select('id, call_id, employee_id, status, response_code, offered_at, responded_at')
    setSaving(false)
    if (error) {
      appToast('Clear error: ' + error.message)
      return
    }
    appToast(`Cleared ${displayName} — moved to Pending / Offered`)
    onAssigned('offered', updated || [{ ...asg, status: 'offered', responded_at: null, response_code: null }], String(asg.id))
  }

  async function removeCurrentAssignment(asg: CallAssignmentRecord) {
    const candidate = crew.find((c) => String(c.id) === String(asg.employee_id))
    const displayName = candidate ? `${candidate.first_name || ''} ${candidate.last_name || ''}`.trim() : 'Candidate'
    const ok = await appConfirm(
      `Permanently delete assignment record for ${displayName}?`,
      'Remove Completely',
      'Remove Completely'
    )
    if (!ok) return
    setSaving(true)
    const { error } = await supabase.from('call_assignments').delete().eq('id', asg.id)
    setSaving(false)
    if (error) {
      appToast('Remove error: ' + error.message)
      return
    }
    appToast(`Removed ${displayName} completely`)
    onAssigned('removed', [], String(asg.id))
  }

  const normalizedMemberLabel = memberLabel.toUpperCase()
  const normalizedOverhireLabel = overhireLabel.toUpperCase()

  return (
    <div className="flex h-[calc(100vh-90px)] flex-col rounded-lg border border-cyan-500/40 bg-[#0B1220] p-3 text-xs text-white shadow-xl">
      <div className="flex items-start justify-between border-b border-slate-800 pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-cyan-300">
            <span>{call.pos_title || call.skill_name}</span>
            {call._slotLabel && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                {call._slotLabel}
              </span>
            )}
            {targetCalls.length > 1 && (
              <span className="rounded bg-indigo-950/90 border border-indigo-500/50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                Bulk Block • {targetCalls.length} calls
              </span>
            )}
            {requiredSkillId && (
              <span
                title="Candidate list is locked to crew qualified for this call's skill/position"
                className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-950/80 px-2 py-0.5 text-[10px] font-semibold text-cyan-200"
              >
                <Lock className="h-2.5 w-2.5" />
                Qualified Only
              </span>
            )}
            <HelpBubble
              title="Candidate Status & Preferred Contact Badges"
              align="left"
              text="Status priority: Available (Emerald), Booked: [Show Name] (Rose — overlapping shift or 23:59 same-day block; soft conflict override), Vacation / Day Off (Amber — active time-off block), Passed (Slate/Yellow — passed on this call/show while retaining list priority), and Declined (Gray/Red-Muted — declined this call/show). Each candidate displays their Preferred Contact pill (Instant Work Call Web Push, Email, or Phone/SMS) next to their contact details."
            />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {new Date(call.call_start).toLocaleDateString()} &bull;{' '}
            {new Date(call.call_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {call.call_end
              ? `–${new Date(call.call_end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : `–${defaultCallEndTime}`}
            {' '}&bull; <span className="font-bold text-amber-300">{neededRemaining} open</span> &bull;{' '}
            {candidates.length} of {qualifiedCandidates.length} qualified
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 px-2 py-1 text-slate-300 hover:text-white"
          >
            ✕
          </button>
        )}
      </div>

      {/* Currently Assigned / Pending Crew on this Call */}
      {currentAssigned.length > 0 && (
        <div className="my-2 rounded-lg border border-slate-700/80 bg-slate-900/90 p-2 text-xs">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span>Currently Assigned / Pending ({currentAssigned.length}):</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {currentAssigned.map((asg) => {
              const worker = crew.find((c) => String(c.id) === String(asg.employee_id))
              const isConf = ['CONFIRMED', 'ACCEPTED'].includes(String(asg.status || '').toUpperCase())
              return (
                <div
                  key={String(asg.id)}
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 ${
                    isConf
                      ? 'border-emerald-600/60 bg-emerald-950/40 text-emerald-200'
                      : 'border-amber-500/60 bg-amber-950/40 text-amber-200'
                  }`}
                >
                  <span className="font-mono text-[10px] text-amber-400">
                    #{worker?.sen_number ?? '-'}
                  </span>
                  <span className="font-semibold text-white">
                    {worker ? `${worker.last_name}, ${worker.first_name}` : 'Tech'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.2 text-[9px] font-bold ${
                      isConf
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {isConf ? (
                      <>
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        <span>Confirmed</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-2.5 w-2.5" />
                        <span>Pending</span>
                      </>
                    )}
                  </span>
                  {isConf && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void clearCurrentAssignment(asg)}
                      title="Clear to Pending — moves assignment to Pending / Offered in Notify Shelf"
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 hover:bg-slate-700 transition"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void removeCurrentAssignment(asg)}
                    title="Remove Completely — permanently delete assignment record"
                    className="inline-flex items-center gap-1 rounded border border-rose-700/60 bg-rose-950/60 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-900 transition"
                  >
                    <Trash2 className="h-2.5 w-2.5 text-rose-400" />
                    <span>Remove Completely</span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="my-2 flex flex-wrap items-center gap-1.5">
        <select
          value={listFilter}
          onChange={(e) => setListFilter(e.target.value)}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
        >
          <option value="ALL">All Referral Lists</option>
          <option value="MEMBER">{memberLabel}s</option>
          <option value="OVERHIRE">{overhireLabel}</option>
          {labelLists.map((l) => (
            <option key={String(l.id)} value={String(l.id)}>
              {l.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'TIER' | 'BEST_FIT' | 'SEN' | 'NAME' | 'PART')}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
        >
          <option value="TIER">Referral Tier &rarr; Sen #</option>
          <option value="BEST_FIT">Best-Fit Rank (Wishlist + Venue)</option>
          <option value="SEN">Sen #</option>
          <option value="NAME">Last Name</option>
          <option value="PART">Participation %</option>
        </select>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder='Ask in English (e.g. "Available members worked SJCC", "Wished top 100") or search name...'
          className="min-w-[220px] flex-1 rounded border border-cyan-500/40 bg-slate-900 px-2.5 py-1 text-[11px] text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
          >
            Clear
          </button>
        )}

        <select
          value={floatListId}
          onChange={(e) => setFloatListId(e.target.value)}
          title="Float Special List to Top"
          className="rounded border border-amber-500/50 bg-slate-900 px-2 py-1 text-[11px] text-amber-200"
        >
          <option value="">Float List...</option>
          {labelLists.map((l) => (
            <option key={String(l.id)} value={String(l.id)}>
              Float: {l.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setShowNewList(!showNewList)}
          className="rounded border border-cyan-500/50 bg-slate-900 px-2 py-1 text-[11px] font-bold text-cyan-300 hover:bg-slate-800"
        >
          + List
        </button>

        {showNewList && (
          <div className="flex w-full items-center gap-1.5 pt-1">
            <input
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  createSpecialList()
                }
              }}
              placeholder="New special list name (e.g. Go-To Audio)..."
              className="flex-1 rounded border border-cyan-500/50 bg-slate-950 px-2 py-1 text-[11px] text-white"
            />
            <button
              type="button"
              onClick={createSpecialList}
              className="rounded bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
            >
              Create
            </button>
          </div>
        )}
      </div>

      {/* Natural-Language Dispatch Search Chips (#7) */}
      {parsedSearch.appliedChips.length > 0 && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="inline-flex items-center gap-1 font-bold text-cyan-300">
            <Sparkles className="h-3 w-3" />
            NL Filters Active:
          </span>
          {parsedSearch.appliedChips.map((chip) => (
            <span
              key={chip}
              className="rounded-full border border-cyan-500/50 bg-cyan-950/70 px-2 py-0.5 font-semibold text-cyan-200"
            >
              {chip}
            </span>
          ))}
        </div>
      )}

      {/* 5-Status Summary / Quick-Filter Strip */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 pb-2 text-[10px]">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`rounded-full border px-2 py-0.5 font-semibold transition ${
            statusFilter === 'ALL'
              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          All ({qualifiedCandidates.length})
        </button>
        {STATUS_FILTER_ORDER.map((kind) => {
          const st = STATUS_BADGE_STYLES[kind]
          const isActive = statusFilter === kind
          return (
            <button
              key={kind}
              type="button"
              onClick={() => setStatusFilter(isActive ? 'ALL' : kind)}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold transition ${
                isActive
                  ? st.filterActive
                  : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
              <span>{st.shortLabel}</span>
              <span className="font-mono text-slate-400">({statusCounts[kind]})</span>
            </button>
          )
        })}
      </div>

      {/* Broadcast Console Column Header (Dispatching Window Reference Layout) */}
      <div className="mb-1 grid grid-cols-12 items-center gap-2 rounded border border-slate-800 bg-slate-950/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <div className="col-span-2">List / Sen #</div>
        <div className="col-span-4">Candidate, Contact &amp; Actions</div>
        <div className="col-span-3">Notes / Location / Part %</div>
        <div className="col-span-3 text-right">Availability &amp; Conflicts</div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
        {candidates.length === 0 ? (
          <div className="rounded border border-dashed border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
            No qualified candidates match the current filters.
          </div>
        ) : (
          candidates.map((w) => {
            const wid = String(w.id)
            const picked = selectedIds.has(wid)
            const isVacationBlocked =
              w.statusInfo.kind === 'VACATION' || Boolean(w.statusInfo.hasVacationBlock)
            const isBookedConflict = w.statusInfo.kind === 'BOOKED' && !isVacationBlocked
            const canBulkSelect = !isVacationBlocked && !isBookedConflict
            const tierBadgeLabel =
              w.roster_classification ||
              (!w.is_overhire ? normalizedMemberLabel : normalizedOverhireLabel)
            const activeSpecialListId =
              floatListId ||
              (listFilter !== 'ALL' && listFilter !== 'MEMBER' && listFilter !== 'OVERHIRE'
                ? listFilter
                : '')
            const inActiveList = activeSpecialListId
              ? labelMembers.some(
                  (lm) =>
                    String(lm.list_id) === String(activeSpecialListId) &&
                    String(lm.employee_id) === wid
                )
              : false

            return (
              <div
                key={wid}
                onClick={() => {
                  if (canBulkSelect) togglePick(wid)
                }}
                className={`grid grid-cols-12 items-center gap-2 rounded border p-2 transition ${
                  picked
                    ? 'cursor-pointer border-cyan-400 bg-cyan-950/60'
                    : isVacationBlocked
                      ? 'cursor-not-allowed border-amber-500/50 bg-slate-950/75 opacity-85'
                      : isBookedConflict
                        ? 'border-rose-500/50 bg-slate-900/75 hover:border-rose-400/70'
                        : 'cursor-pointer border-slate-800 bg-slate-900/90 hover:border-slate-700'
                }`}
              >
                {/* List Tier, Checkbox & Seniority */}
                <div className="col-span-2 flex items-center gap-1.5 font-mono text-[11px]">
                  <input
                    type="checkbox"
                    checked={picked}
                    disabled={!canBulkSelect}
                    title={
                      isVacationBlocked
                        ? 'Blocked: Active Vacation / Day Off'
                        : isBookedConflict
                          ? 'Booked on overlapping call — use row Confirm/Offer to explicitly override'
                          : 'Select for bulk Offer/Confirm'
                    }
                    onChange={() => {}}
                    className="disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  {activeSpecialListId && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        toggleListMember(wid, String(activeSpecialListId))
                      }}
                      title="Toggle on active special list"
                      className={`rounded px-1 text-[11px] font-bold ${
                        inActiveList ? 'text-amber-400' : 'text-slate-600 hover:text-amber-300'
                      }`}
                    >
                      {inActiveList ? '★' : '☆'}
                    </button>
                  )}
                  <div className="min-w-0 leading-tight">
                    <div className="font-bold text-amber-400">#{w.sen_number ?? '—'}</div>
                    <div
                      className="truncate text-[9px] font-semibold text-cyan-300/90"
                      title={`${tierBadgeLabel} · Tier ${w.tier}`}
                    >
                      {tierBadgeLabel} &bull; T{w.tier}
                    </div>
                  </div>
                </div>

                {/* Candidate Identity + Preferred Contact Pill + Quick Actions */}
                <div className="col-span-4 flex min-w-0 items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {onInspectEmployee ? (
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation()
                            onInspectEmployee(wid)
                          }}
                          title="View / Edit Employee"
                          className="truncate text-left font-bold text-white underline-offset-2 transition hover:text-cyan-300 hover:underline focus:outline-none focus:underline"
                        >
                          {w.last_name}, {w.first_name}
                        </button>
                      ) : (
                        <span className="truncate font-bold text-white">
                          {w.last_name}, {w.first_name}
                        </span>
                      )}
                    </div>
                    {/* Preferred Contact method pill displayed next to candidate contact details */}
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <ContactChannelPill channel={w.contactChannel} />
                      {(w.phone || w.email) && (
                        <span
                          className="font-mono text-[10px] text-slate-300 truncate max-w-[140px]"
                          title={[w.phone, w.email].filter(Boolean).join(' • ')}
                        >
                          {w.contactChannel.kind === 'EMAIL' && w.email
                            ? w.email
                            : (w.phone || w.email)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                      {w.wishlistStatus === 'wished' && (
                        <span className="rounded bg-emerald-500/20 border border-emerald-400/50 px-1 font-bold text-emerald-300">
                          ★ Wished
                        </span>
                      )}
                      {w.wishlistStatus === 'ignored' && (
                        <span className="rounded bg-slate-800 border border-slate-600 px-1 text-slate-400">
                          Ignored
                        </span>
                      )}
                      {w.venueShiftCount > 0 && (
                        <span className="rounded bg-indigo-950/80 border border-indigo-400/50 px-1 font-semibold text-indigo-200">
                          Venue {w.venueShiftCount}x
                        </span>
                      )}
                      {sortBy === 'BEST_FIT' && (
                        <span className="rounded bg-cyan-950/90 border border-cyan-500/40 px-1 font-mono font-bold text-cyan-300">
                          Fit {w.bestFitScore}
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={saving || isVacationBlocked}
                      onClick={() => void recordOne(wid, 'confirmed')}
                      title={
                        isVacationBlocked
                          ? `Blocked: ${w.statusInfo.detail || 'Vacation / Day Off'}`
                          : isBookedConflict
                            ? `${w.statusInfo.label} — click to override double-booking`
                            : 'Confirm candidate on this call'
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-35 ${
                        isBookedConflict
                          ? 'border border-rose-400/80 bg-rose-950 text-rose-200 hover:bg-rose-900'
                          : 'bg-emerald-600 text-white hover:bg-emerald-500'
                      }`}
                    >
                      {isBookedConflict ? 'Override' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      disabled={saving || isVacationBlocked}
                      onClick={() => void recordOne(wid, 'offered')}
                      title={
                        isVacationBlocked
                          ? `Blocked: ${w.statusInfo.detail || 'Vacation / Day Off'}`
                          : isBookedConflict
                            ? `${w.statusInfo.label} — click to override & offer`
                            : 'Send work call offer'
                      }
                      className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      Offer
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void recordOne(wid, 'passed')}
                      className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-yellow-200 hover:bg-slate-600 disabled:opacity-40"
                    >
                      Pass
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void recordOne(wid, 'day_off')}
                      className="rounded border border-rose-900/70 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-rose-300/85 hover:bg-rose-950/80 disabled:opacity-40"
                    >
                      Decline
                    </button>
                  </div>
                </div>

                {/* Notes, Location & Participation */}
                <div className="col-span-3 min-w-0">
                  <div
                    className={`truncate text-[11px] ${w.isDnd ? 'font-bold text-rose-400' : 'text-amber-200'}`}
                    title={String(w.cs_notes || '')}
                  >
                    {w.cs_notes || '-'}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 truncate font-mono text-[10px]">
                    <span className="truncate text-cyan-200">
                      {[w.city, w.postal_code].filter(Boolean).join(' ') || 'No City'}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1 font-bold ${
                        w.partPct == null
                          ? 'bg-slate-800 text-slate-400'
                          : w.partPct >= 75
                            ? 'bg-emerald-950 text-emerald-300'
                            : w.partPct >= 40
                              ? 'bg-amber-950 text-amber-300'
                              : 'bg-rose-950 text-rose-300'
                      }`}
                    >
                      {w.partPct == null ? 'Part: -' : `${w.partPct}%`}
                    </span>
                  </div>
                </div>

                {/* 5-State Color-Coded Candidate Status Badge */}
                <div className="col-span-3 flex min-w-0 items-center justify-end">
                  <CandidateStatusBadge status={w.statusInfo} />
                </div>
              </div>
            )
          })
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/50 bg-slate-900 px-3 py-2">
          <div className="text-[11px] font-bold text-cyan-200">
            {selectedIds.size} selected{' '}
            <span className="font-normal text-slate-400">({neededRemaining} slots open)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void assignSelected('offered')}
              className="rounded bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
            >
              Offer Selected ({selectedIds.size})
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void assignSelected('confirmed')}
              className="rounded bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              Confirm Selected ({selectedIds.size})
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
