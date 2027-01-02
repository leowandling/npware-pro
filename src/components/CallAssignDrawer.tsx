'use client'
import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { createClient } from '@supabase/supabase-js'
import type { DispatchSortMode } from '@/lib/swrCache'
import { Ban, BellRing, CheckCircle2, Clock, Lock, Mail, MessageSquare, Phone, Sparkles, Trash2 } from 'lucide-react'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { HelpBubble } from '@/components/HelpBubble'
import {
  type CallAssignmentRecord,
  type CandidateStatusBadgeInfo,
  type CandidateStatusIndex,
  type CandidateStatusKind,
  type ContactChannelInfo,
  type CrewMemberRecord,
  type EmployeeBlackoutRecord,
  type EmployeeSkillRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
  type LabelListRecord,
  type LabelMemberRecord,
  buildCandidateStatusIndex,
  distributeAssignmentsToCalls,
  resolveCallWindow,
} from '@/lib/dispatchCandidates'
import {
  buildDispatchCandidates,
  parseNaturalDispatchQuery,
  rankDispatchCandidates,
  type DispatchCandidateRow,
  type DispatchCandidateSortKey,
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
  dispatchSortMode?: DispatchSortMode
  labelLists?: LabelListRecord[]
  labelMembers?: LabelMemberRecord[]
  labelListsLoaded?: boolean
  preindexedStatus?: CandidateStatusIndex
  baseCandidatesCacheRef?: MutableRefObject<Map<string, DispatchCandidateRow[]>>
  externalCrewVersion?: number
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
    badge: 'bg-slate-800/95 border-slate-500/70 text-slate-200 font-semibold',
    dot: 'bg-slate-400',
    filterActive: 'border-slate-400 bg-slate-800 text-slate-100',
    shortLabel: 'Vacation',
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

const CandidateStatusBadge = memo(function CandidateStatusBadge({ status }: { status: CandidateStatusBadgeInfo }) {
  const style = STATUS_BADGE_STYLES[status.kind]
  if (status.kind === 'AVAILABLE' && status.lastCallLabel && status.nextCallLabel) {
    return (
      <div
        title={status.detail || status.label}
        className={`flex w-full max-w-[205px] flex-col items-center justify-center rounded-md border px-2 py-1 text-center text-[10.5px] leading-tight ${
          status.shortTurnaround
            ? 'border-amber-500/80 bg-amber-950/80 text-amber-100 font-semibold'
            : style.badge
        }`}
      >
        <span className="truncate">{status.lastCallLabel}</span>
        <span className="truncate opacity-90">{status.nextCallLabel}</span>
      </div>
    )
  }
  if (status.kind === 'BOOKED') {
    return (
      <div
        title={`${status.label}${status.detail ? ` (${status.detail})` : ''}`}
        className="flex w-full max-w-[205px] flex-col items-center justify-center rounded-md border border-orange-400/80 bg-[#ea580c] px-2 py-1 text-center text-white shadow-sm"
      >
        <span className="w-full truncate text-[11px] font-extrabold leading-tight">
          {status.label}
        </span>
        {status.detail && (
          <span className="mt-0.5 w-full truncate font-mono text-[10px] font-bold text-orange-100 leading-tight">
            {status.detail}
          </span>
        )}
      </div>
    )
  }
  return (
    <div
      title={status.detail || status.label}
      className={`flex w-full max-w-[205px] truncate items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-center text-[11px] font-bold ${style.badge}`}
    >
      {status.kind === 'VACATION' && <Ban className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
      <span className="truncate">{status.label}</span>
    </div>
  )
})

const ContactChannelPill = memo(function ContactChannelPill({ channel }: { channel: ContactChannelInfo }) {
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
})

const CANDIDATE_ROW_HEIGHT = 78
const CANDIDATE_ROW_GAP = 6
const CANDIDATE_NOTE_EDIT_HEIGHT = 132

interface CandidateVirtualRowProps {
  w: DispatchCandidateRow
  wid: string
  picked: boolean
  isVacationBlocked: boolean
  isBookedConflict: boolean
  slotsFull: boolean
  canBulkSelect: boolean
  neededRemaining: number
  tierBadgeLabel: string
  activeSpecialListId: string
  inActiveList: boolean
  sortBy: DispatchCandidateSortKey
  saving: boolean
  isEditingNote: boolean
  noteDraft: string
  isSavingNote: boolean
  displayNote: string
  onTogglePick: (id: string) => void
  onToggleListMember: (empId: string, listId: string) => void
  onInspectEmployee?: (empId: string) => void
  onRecordOne: (empId: string, st: 'offered' | 'confirmed' | 'passed' | 'day_off') => void
  onStartEditNote: (wid: string, initialText: string) => void
  onChangeNoteDraft: (val: string) => void
  onSaveCsNote: (wid: string) => void
  onCancelEditNote: () => void
}

const CandidateVirtualRow = memo(function CandidateVirtualRow({
  w,
  wid,
  picked,
  isVacationBlocked,
  isBookedConflict,
  slotsFull,
  canBulkSelect,
  neededRemaining,
  tierBadgeLabel,
  activeSpecialListId,
  inActiveList,
  sortBy,
  saving,
  isEditingNote,
  noteDraft,
  isSavingNote,
  displayNote,
  onTogglePick,
  onToggleListMember,
  onInspectEmployee,
  onRecordOne,
  onStartEditNote,
  onChangeNoteDraft,
  onSaveCsNote,
  onCancelEditNote,
}: CandidateVirtualRowProps) {
  return (
    <div
      onClick={() => {
        if (canBulkSelect) onTogglePick(wid)
      }}
      className={`grid h-full grid-cols-12 items-center gap-2 rounded border px-2 py-1.5 transition ${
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
                : slotsFull
                  ? `All ${neededRemaining} open slot(s) selected`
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
              onToggleListMember(wid, activeSpecialListId)
            }}
            title="Toggle on active special list"
            className={`rounded px-1 text-[11px] font-bold ${
              inActiveList ? 'text-amber-400' : 'text-slate-600 hover:text-amber-300'
            }`}
          >
            {inActiveList ? '\u2605' : '\u2606'}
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
      <div className="col-span-4 flex min-w-0 items-center justify-between gap-3 pr-2">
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
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <ContactChannelPill channel={w.contactChannel} />
            {(w.phone || w.email) && (
              <span
                className="max-w-[140px] truncate font-mono text-[10px] text-slate-300"
                title={[w.phone, w.email].filter(Boolean).join(' • ')}
              >
                {w.contactChannel.kind === 'EMAIL' && w.email
                  ? w.email
                  : (w.phone || w.email)}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
            {w.venueShiftCount > 0 && (
              <span className="rounded border border-indigo-400/50 bg-indigo-950/80 px-1 font-semibold text-indigo-200">
                Venue {w.venueShiftCount}x
              </span>
            )}
            {sortBy === 'BEST_FIT' && (
              <span className="rounded border border-cyan-500/40 bg-cyan-950/90 px-1 font-mono font-bold text-cyan-300">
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
            disabled={saving || isVacationBlocked || neededRemaining <= 0}
            onClick={() => onRecordOne(wid, 'confirmed')}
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
            disabled={saving || isVacationBlocked || neededRemaining <= 0}
            onClick={() => onRecordOne(wid, 'offered')}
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
            onClick={() => onRecordOne(wid, 'passed')}
            className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-yellow-200 hover:bg-slate-600 disabled:opacity-40"
          >
            Pass
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onRecordOne(wid, 'day_off')}
            className="rounded border border-rose-900/70 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-rose-300/85 hover:bg-rose-950/80 disabled:opacity-40"
          >
            Decline
          </button>
        </div>
      </div>

      {/* Notes, Location & Participation Aligned Columns */}
      <div className="col-span-4 grid min-w-0 grid-cols-12 items-start gap-1">
        <div className="col-span-2 flex justify-center pt-0.5">
          {w.wishlistStatus === 'wished' ? (
            <span title="On Show Wishlist" className="rounded border border-emerald-400/60 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">WL</span>
          ) : w.wishlistStatus === 'ignored' ? (
            <span title="Ignored on Wishlist" className="rounded border border-slate-600 bg-slate-800 px-1 py-0.5 text-[9px] font-bold text-slate-400">IGN</span>
          ) : (
            <span className="text-[10px] text-slate-600">&mdash;</span>
          )}
        </div>
        {isEditingNote ? (
          <div className="col-span-4 flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
            <textarea
              rows={3}
              autoFocus
              value={noteDraft}
              disabled={isSavingNote}
              onChange={(e) => onChangeNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  onSaveCsNote(wid)
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  onCancelEditNote()
                }
              }}
              className="w-full rounded border border-amber-500/70 bg-slate-950 px-1.5 py-1 text-[11px] leading-snug text-amber-100 focus:outline-none"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isSavingNote}
                onClick={() => onSaveCsNote(wid)}
                className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {isSavingNote ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                disabled={isSavingNote}
                onClick={onCancelEditNote}
                className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-600"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onStartEditNote(wid, displayNote)
            }}
            title={displayNote || 'Click to edit employee note'}
            className={`col-span-4 line-clamp-2 cursor-pointer rounded px-1 py-0.5 text-left text-[11px] leading-snug whitespace-normal break-words hover:bg-slate-800/90 ${
              w.isDnd ? 'font-bold text-rose-400' : 'text-amber-200'
            }`}
          >
            {displayNote || <span className="italic text-slate-500">+ Add note</span>}
          </button>
        )}
        <div
          className="col-span-4 truncate font-mono text-[10px] text-cyan-200"
          title={[w.city, w.postal_code].filter(Boolean).join(' ')}
        >
          {[w.city, w.postal_code].filter(Boolean).join(' ') || 'No City'}
        </div>
        <div className="col-span-2 flex justify-end font-mono text-[10px]">
          <span
            className={`rounded px-1.5 py-0.5 font-bold ${
              w.partPct == null
                ? 'bg-slate-800 text-slate-400'
                : w.partPct >= 75
                  ? 'bg-emerald-950 text-emerald-300'
                  : w.partPct >= 40
                    ? 'bg-amber-950 text-amber-300'
                    : 'bg-rose-950 text-rose-300'
            }`}
          >
            {w.partPct == null ? '?' : `${w.partPct}%`}
          </span>
        </div>
      </div>

      {/* 5-State Color-Coded Candidate Status Badge */}
      <div className="col-span-2 flex min-w-0 items-center justify-end">
        <CandidateStatusBadge status={w.statusInfo} />
      </div>
    </div>
  )
})

export const CallAssignDrawer = memo(function CallAssignDrawer({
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
  dispatchSortMode = 'SENIORITY',
  labelLists = [],
  labelMembers = [],
  labelListsLoaded = false,
  preindexedStatus: preindexedStatusProp,
  baseCandidatesCacheRef,
  externalCrewVersion,
  wishlistByCrewId = {},
  venueShiftCounts = {},
  workedVenuesByCrewId = {},
  onListsChanged,
  onInspectEmployee,
  onClose,
  onAssigned,
}: CallAssignDrawerProps) {
  const callScopeKey = `${call?.id ?? ''}-${call?._slotIndex ?? ''}`
  const [autoLists, setAutoLists] = useState<LabelListRecord[]>([])
  const [autoMembers, setAutoMembers] = useState<LabelMemberRecord[]>([])
  useEffect(() => {
    if (labelListsLoaded || labelLists.length > 0) return
    let active = true
    ;(async () => {
      const { data: lists } = await supabase.from('crew_label_lists').select('id, name, sort_priority, is_default').eq('active', true).order('sort_priority')
      const allM: LabelMemberRecord[] = []
      for (let from = 0; ; from += 1000) {
        const { data: m } = await supabase.from('crew_label_members').select('list_id, employee_id').range(from, from + 999)
        if (!m?.length) break
        allM.push(...m)
        if (m.length < 1000) break
      }
      if (active) { setAutoLists(lists || []); setAutoMembers(allM) }
    })()
    return () => { active = false }
  }, [labelListsLoaded, labelLists.length])
  const effectiveLabelLists = useMemo(
    () =>
      [...(labelLists.length > 0 ? labelLists : autoLists)].sort(
        (a, b) =>
          Number(a.sort_priority ?? 999) - Number(b.sort_priority ?? 999) ||
          String(a.name).localeCompare(String(b.name))
      ),
    [labelLists, autoLists]
  )
  const effectiveLabelMembers = useMemo(
    () => (labelMembers.length > 0 ? labelMembers : autoMembers),
    [labelMembers, autoMembers]
  )
  const [listFilter, setListFilter] = useState('ALL')
  const [appliedDefaultList, setAppliedDefaultList] = useState(false)
  useEffect(() => {
    if (appliedDefaultList || effectiveLabelLists.length === 0) return
    const def = effectiveLabelLists.find((l) => l.is_default) || effectiveLabelLists.find((l) => l.name.trim().toLowerCase() === 'wr list')
    if (def) setListFilter(String(def.id))
    setAppliedDefaultList(true)
  }, [appliedDefaultList, effectiveLabelLists])
  const [statusFilterState, setStatusFilterState] = useState<{
    scope: string
    value: 'ALL' | CandidateStatusKind
  }>({ scope: callScopeKey, value: 'ALL' })
  const [floatListId] = useState('')
  const [newListName, setNewListName] = useState('')
  const [showNewList, setShowNewList] = useState(false)
  const [sortBy, setSortBy] = useState<DispatchCandidateSortKey>('TIER')
  const [sortDir, setSortDir] = useState<'ASC' | 'DESC'>('ASC')
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteSavingId, setNoteSavingId] = useState<string | null>(null)
  const [localNotesById, setLocalNotesById] = useState<Record<string, string>>({})
  const noteDraftRef = useRef(noteDraft)
  noteDraftRef.current = noteDraft
  const saveCsNote = useCallback(async (crewId: string) => {
    const trimmed = noteDraftRef.current.trim()
    setNoteSavingId(crewId)
    const { error } = await supabase.from('crew_members').update({ cs_notes: trimmed || null }).eq('id', crewId)
    setNoteSavingId(null)
    if (error) {
      appToast('Could not save employee note. Please check your connection and try again.')
      return
    }
    setLocalNotesById((prev) => ({ ...prev, [crewId]: trimmed }))
    setEditingNoteId(null)
    appToast('Employee note saved.')
  }, [])
  const toggleColSort = (key: DispatchCandidateSortKey, defaultDir: 'ASC' | 'DESC' = 'ASC') => {
    startTransition(() => {
      if (sortBy === key) setSortDir((d) => (d === 'ASC' ? 'DESC' : 'ASC'))
      else { setSortBy(key); setSortDir(defaultDir) }
    })
  }
  const [search, setSearch] = useState('')
  const [selectedState, setSelectedState] = useState<{
    scope: string
    ids: Set<string>
  }>({ scope: callScopeKey, ids: new Set() })
  const [saving, setSaving] = useState(false)

  const statusFilter: 'ALL' | CandidateStatusKind =
    statusFilterState.scope === callScopeKey ? statusFilterState.value : 'ALL'
  const setStatusFilter = useCallback(
    (value: 'ALL' | CandidateStatusKind) =>
      startTransition(() => setStatusFilterState({ scope: callScopeKey, value })),
    [callScopeKey]
  )

  const selectedIds = useMemo(
    () => (selectedState.scope === callScopeKey ? selectedState.ids : new Set<string>()),
    [selectedState, callScopeKey]
  )
  const setSelectedIds = useCallback(
    (ids: Set<string>) => startTransition(() => setSelectedState({ scope: callScopeKey, ids })),
    [callScopeKey]
  )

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

  // Pre-indexed O(1) crew deduplication & lookup map
  const { uniqCrew, crewByIdMap } = useMemo(() => {
    const map = new Map<string, CrewMemberRecord>()
    for (let i = 0; i < crew.length; i++) {
      const c = crew[i]
      map.set(String(c.id), c)
    }
    return { uniqCrew: Array.from(map.values()), crewByIdMap: map }
  }, [crew])

  // Pre-indexed O(1) bidirectional skill lookup maps + tier map
  const { skillToEmpMap, empToSkillMap, skillTierMap } = useMemo(() => {
    const s2e = new Map<string, Set<string>>()
    const e2s = new Map<string, Set<string>>()
    const tiers = new Map<string, number>()
    const reqKey = requiredSkillId != null ? String(requiredSkillId) : null
    for (const es of empSkills) {
      const sid = String(es.skill_id)
      const eid = String(es.employee_id)
      let empSet = s2e.get(sid)
      if (!empSet) {
        empSet = new Set<string>()
        s2e.set(sid, empSet)
      }
      empSet.add(eid)
      let skSet = e2s.get(eid)
      if (!skSet) {
        skSet = new Set<string>()
        e2s.set(eid, skSet)
      }
      skSet.add(sid)
      if (reqKey && sid === reqKey) {
        tiers.set(eid, Number(es.priority_tier || 1))
      }
    }
    return { skillToEmpMap: s2e, empToSkillMap: e2s, skillTierMap: tiers }
  }, [empSkills, requiredSkillId])

  // Pre-indexed O(1) referral list membership map (eliminates O(N*M) scans)
  const listToEmpSetMap = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const lm of effectiveLabelMembers) {
      const lid = String(lm.list_id)
      let set = m.get(lid)
      if (!set) {
        set = new Set<string>()
        m.set(lid, set)
      }
      set.add(String(lm.employee_id))
    }
    return m
  }, [effectiveLabelMembers])

  // Keep empToSkillMap referenced for future multi-skill diagnostics without lint warnings
  void empToSkillMap

  const callById = useMemo(
    () => new Map(allShowCalls.map((c) => [String(c.id), c])),
    [allShowCalls]
  )

  const preindexedStatus = useMemo(
    () =>
      preindexedStatusProp ??
      buildCandidateStatusIndex({
        allShowCalls,
        allAssignments,
        assignments,
        blackouts,
        unavailabilities,
        defaultCallEndTime,
      }),
    [preindexedStatusProp, allShowCalls, allAssignments, assignments, blackouts, unavailabilities, defaultCallEndTime]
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

  // Monotonic crewVersion key incremented strictly when roster/eligibility data changes
  const crewVersionRef = useRef(0)
  const prevCrewInputsRef = useRef<unknown[] | null>(null)
  const currentCrewInputs = [
    uniqCrew,
    skillToEmpMap,
    skillTierMap,
    assignedEmpSet,
    preindexedStatus,
    callById,
    targetWindow.startMs,
    targetWindow.endMs,
    targetWindow.dateKey,
    defaultCallEndTime,
    employerName,
    venueName,
    wishlistByCrewId,
    venueShiftCounts,
    workedVenuesByCrewId,
    currentShowName,
  ]
  if (
    !prevCrewInputsRef.current ||
    prevCrewInputsRef.current.length !== currentCrewInputs.length ||
    currentCrewInputs.some((v, idx) => !Object.is(v, prevCrewInputsRef.current![idx]))
  ) {
    crewVersionRef.current += 1
    prevCrewInputsRef.current = currentCrewInputs
  }
  const crewVersion = externalCrewVersion ?? crewVersionRef.current
  const targetCallKey = callScopeKey
  const activeSkillFilter = requiredSkillId != null ? String(requiredSkillId) : ''
  const showOverhires = listFilter !== 'MEMBER'

  const eligibilityInputsRef = useRef({
    uniqCrew,
    requiredSkillId,
    skillToEmpMap,
    skillTierMap,
    assignedEmpSet,
    callIdStr,
    targetCallIdSet,
    showId: call.show_id,
    currentShowName,
    targetWindow,
    assignments,
    allShowCalls,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime,
    employerName,
    venueName,
    wishlistByCrewId,
    venueShiftCounts,
    workedVenuesByCrewId,
    preindexedStatus,
  })
  eligibilityInputsRef.current = {
    uniqCrew,
    requiredSkillId,
    skillToEmpMap,
    skillTierMap,
    assignedEmpSet,
    callIdStr,
    targetCallIdSet,
    showId: call.show_id,
    currentShowName,
    targetWindow,
    assignments,
    allShowCalls,
    allAssignments,
    callById,
    blackouts,
    unavailabilities,
    defaultCallEndTime,
    employerName,
    venueName,
    wishlistByCrewId,
    venueShiftCounts,
    workedVenuesByCrewId,
    preindexedStatus,
  }

  // Persistent cache keyed strictly on (targetCallKey, activeSkillFilter, showOverhires, crewVersion)
  // Uses parent-lifted Map ref when provided so entries survive drawer close/reopen
  const localEligibilityCacheRef = useRef<Map<string, DispatchCandidateRow[]>>(new Map())
  const eligibilityCacheRef = baseCandidatesCacheRef ?? localEligibilityCacheRef

  const baseCandidates = useMemo(() => {
    const cacheKey = `${targetCallKey}|${activeSkillFilter}|${showOverhires ? '1' : '0'}|${crewVersion}`
    const cached = eligibilityCacheRef.current.get(cacheKey)
    if (cached) return cached

    const t0 = performance.now()
    const inp = eligibilityInputsRef.current
    const built = buildDispatchCandidates({
      crew: inp.uniqCrew,
      requiredSkillId: inp.requiredSkillId,
      showOverhires,
      skillToEmpMap: inp.skillToEmpMap,
      skillTierMap: inp.skillTierMap,
      assignedEmpSet: inp.assignedEmpSet,
      callId: inp.callIdStr,
      targetCallIdSet: inp.targetCallIdSet,
      currentShowId: inp.showId,
      currentShowName: inp.currentShowName,
      targetWindow: inp.targetWindow,
      assignments: inp.assignments,
      allShowCalls: inp.allShowCalls,
      allAssignments: inp.allAssignments,
      callById: inp.callById,
      blackouts: inp.blackouts,
      unavailabilities: inp.unavailabilities,
      defaultCallEndTime: inp.defaultCallEndTime,
      employerName: inp.employerName,
      venueName: inp.venueName,
      wishlistByCrewId: inp.wishlistByCrewId,
      venueShiftCounts: inp.venueShiftCounts,
      workedVenuesByCrewId: inp.workedVenuesByCrewId,
      preindexed: inp.preindexedStatus,
    })
    if (eligibilityCacheRef.current.size >= 64) {
      const oldestKey = eligibilityCacheRef.current.keys().next().value
      if (oldestKey !== undefined) eligibilityCacheRef.current.delete(oldestKey)
    }
    eligibilityCacheRef.current.set(cacheKey, built)
    console.info(
      `[CallAssignDrawer] buildDispatchCandidates key=${targetCallKey} crew=${inp.uniqCrew.length} -> ${built.length} eligible in ${(performance.now() - t0).toFixed(2)}ms`
    )
    return built
  }, [eligibilityCacheRef, targetCallKey, activeSkillFilter, showOverhires, crewVersion])

  // Fast ranking/filtering pass (zero eligibility or double-booking recomputation on list/tab/sort/search changes)
  const qualifiedCandidates = useMemo(
    () =>
      rankDispatchCandidates(baseCandidates, {
        listFilter,
        listToEmpSetMap,
        floatListId,
        parsedSearch,
        sortBy,
        sortDir,
        dispatchSortMode,
      }),
    [
      baseCandidates,
      listFilter,
      listToEmpSetMap,
      floatListId,
      parsedSearch,
      sortBy,
      sortDir,
      dispatchSortMode,
    ]
  )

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

  const listScrollRef = useRef<HTMLDivElement | null>(null)
  const rowVirtualizer = useVirtualizer({
    count: candidates.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: (index) => {
      const c = candidates[index]
      return c && editingNoteId === String(c.id)
        ? CANDIDATE_NOTE_EDIT_HEIGHT + CANDIDATE_ROW_GAP
        : CANDIDATE_ROW_HEIGHT + CANDIDATE_ROW_GAP
    },
    overscan: 10,
  })

  useEffect(() => {
    rowVirtualizer.measure()
  }, [editingNoteId, rowVirtualizer])

  const handleStartEditNote = useCallback((wid: string, initialText: string) => {
    setEditingNoteId(wid)
    setNoteDraft(initialText)
  }, [])

  const handleCancelEditNote = useCallback(() => {
    setEditingNoteId(null)
  }, [])

  async function createSpecialList() {
    const nm = newListName.trim()
    if (!nm) return
    const { data, error } = await supabase
      .from('crew_label_lists')
      .insert([{ name: nm, sort_priority: (effectiveLabelLists?.length || 0) + 1 }])
      .select('id, name, sort_priority, is_default')
      .single()
    if (error) {
      alert('List error: ' + error.message)
      return
    }
    setNewListName('')
    setShowNewList(false)
    if (data?.id) {
      setListFilter(String(data.id))
      onListsChanged?.(data, null)
    }
  }

  async function toggleListMember(empId: string, targetListId: string) {
    if (!targetListId) return
    const exists = effectiveLabelMembers.find(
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
    if (neededRemaining <= 0) return
    const next = new Set<string>(selectedIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      if (next.size >= neededRemaining) {
        appToast(`All ${neededRemaining} open slot(s) for this group are already selected.`)
        return
      }
      next.add(id)
    }
    setSelectedIds(next)
  }

  async function recordOne(empId: string, st: 'offered' | 'confirmed' | 'passed' | 'day_off') {
    const candidate = candidateById.get(empId)
    const isAssignAction = st === 'offered' || st === 'confirmed'
    let overrideReason: string | null = null

    if (isAssignAction && neededRemaining <= 0) {
      appToast('All positions for this call are already filled. Clear an existing assignment first.')
      return
    }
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
    if (neededRemaining <= 0) {
      appToast('All positions for this call are already filled.')
      setSelectedIds(new Set())
      return
    }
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
    const batchIds = eligibleIds.slice(0, neededRemaining)
    const distributed = distributeAssignmentsToCalls(batchIds, targetCalls, assignments)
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
    const candidate = crewByIdMap.get(String(asg.employee_id))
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
    const candidate = crewByIdMap.get(String(asg.employee_id))
    const displayName = candidate ? `${candidate.first_name || ''} ${candidate.last_name || ''}`.trim() : 'Candidate'
    const ok = await appConfirm(
      `Clear ${displayName} from this call?`,
      'Clear Employee',
      'Clear'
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

  const rowActionsRef = useRef({ togglePick, toggleListMember, recordOne })
  rowActionsRef.current = { togglePick, toggleListMember, recordOne }
  const stableTogglePick = useCallback((id: string) => rowActionsRef.current.togglePick(id), [])
  const stableToggleListMember = useCallback(
    (empId: string, listId: string) => void rowActionsRef.current.toggleListMember(empId, listId),
    []
  )
  const stableRecordOne = useCallback(
    (empId: string, st: 'offered' | 'confirmed' | 'passed' | 'day_off') =>
      void rowActionsRef.current.recordOne(empId, st),
    []
  )

  const normalizedMemberLabel = memberLabel.toUpperCase()
  const normalizedOverhireLabel = overhireLabel.toUpperCase()
  const activeSpecialListId =
    floatListId ||
    (listFilter !== 'ALL' && listFilter !== 'MEMBER' && listFilter !== 'OVERHIRE'
      ? listFilter
      : '')
  const activeSpecialListSet = activeSpecialListId
    ? listToEmpSetMap.get(String(activeSpecialListId))
    : undefined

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
              const worker = crewByIdMap.get(String(asg.employee_id))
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
                    title="Clear employee from this call"
                    className="inline-flex items-center gap-1 rounded border border-rose-700/60 bg-rose-950/60 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-900 transition"
                  >
                    <Trash2 className="h-2.5 w-2.5 text-rose-400" />
                    <span>Clear</span>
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
          onChange={(e) => {
            const val = e.target.value
            startTransition(() => setListFilter(val))
          }}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
        >
          <option value="ALL">All Referral Lists</option>
          {effectiveLabelLists.map((l) => (
            <option key={String(l.id)} value={String(l.id)}>
              {l.name}
            </option>
          ))}
        </select>
        <HelpBubble title="Choose List" align="left" text="Select which dispatch or referral list to call from (or All Referral Lists). The initial list automatically defaults to the Default List configured in Admin -> Dispatch Lists." />

        <select
          value={sortBy}
          onChange={(e) => {
            const v = e.target.value as DispatchCandidateSortKey
            startTransition(() => {
              setSortBy(v)
              setSortDir(v === 'PART' ? 'DESC' : 'ASC')
            })
          }}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
        >
          <option value="TIER">{dispatchSortMode === 'CALL_LIST' ? 'Call List / Referral Order' : 'Referral Tier → Sen #'}</option>
          <option value="BEST_FIT">Best-Fit Rank (Wishlist + Venue)</option>
          <option value="SEN">Sen(Emp)</option>
          <option value="NAME">Last, First</option>
          <option value="WISHLIST">Wishlist</option>
          <option value="NOTES">CS Notes</option>
          <option value="LOCATION">Location</option>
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

      {neededRemaining > 1 && candidates.length > 0 && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <span>Bulk select up to {neededRemaining} open slots without blocking UI</span>
          <button
            type="button"
            onClick={() => {
              startTransition(() => {
                const next = new Set<string>(selectedIds)
                for (const c of candidates) {
                  if (next.size >= neededRemaining) break
                  const isBlocked =
                    c.statusInfo.kind === 'VACATION' ||
                    Boolean(c.statusInfo.hasVacationBlock) ||
                    c.statusInfo.kind === 'BOOKED'
                  if (!isBlocked) next.add(String(c.id))
                }
                setSelectedIds(next)
              })
            }}
            className="rounded border border-cyan-500/50 bg-cyan-950/60 px-2 py-0.5 font-bold text-cyan-200 hover:bg-cyan-900"
          >
            Select Top {Math.min(neededRemaining, statusCounts.AVAILABLE || neededRemaining)} Available
          </button>
        </div>
      )}

      {/* Broadcast Console Column Header (Dispatching Window Reference Layout) */}
      <div className="mb-1 grid grid-cols-12 items-center gap-2 rounded border border-slate-800 bg-slate-950/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <button type="button" onClick={() => toggleColSort('SEN', 'ASC')} className="col-span-2 flex items-center gap-1 text-left hover:text-cyan-300">
          <span>Sen(Emp)</span><span className="text-[9px] text-cyan-400">{sortBy === 'SEN' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
        </button>
        <button type="button" onClick={() => toggleColSort('NAME', 'ASC')} className="col-span-4 flex items-center gap-1 text-left hover:text-cyan-300">
          <span>Last, First</span><span className="text-[9px] text-cyan-400">{sortBy === 'NAME' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
        </button>
        <div className="col-span-4 grid grid-cols-12 items-center gap-1">
          <button type="button" onClick={() => toggleColSort('WISHLIST', 'ASC')} className="col-span-2 flex items-center justify-center gap-0.5 hover:text-emerald-300">
            <span>WL</span><span className="text-[9px] text-emerald-400">{sortBy === 'WISHLIST' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
          </button>
          <button type="button" onClick={() => toggleColSort('NOTES', 'ASC')} className="col-span-4 flex items-center gap-1 text-left hover:text-amber-300">
            <span>CS Notes</span><span className="text-[9px] text-amber-400">{sortBy === 'NOTES' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
          </button>
          <button type="button" onClick={() => toggleColSort('LOCATION', 'ASC')} className="col-span-4 flex items-center gap-1 text-left hover:text-cyan-300">
            <span>Location</span><span className="text-[9px] text-cyan-400">{sortBy === 'LOCATION' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
          </button>
          <button type="button" onClick={() => toggleColSort('PART', 'DESC')} className="col-span-2 flex items-center justify-end gap-0.5 text-right hover:text-emerald-300">
            <span>Part</span><span className="text-[9px] text-emerald-400">{sortBy === 'PART' ? (sortDir === 'ASC' ? '^' : 'v') : '<>'}</span>
          </button>
        </div>
        <div className="col-span-2 text-right">Availability</div>
      </div>

      <div ref={listScrollRef} className="flex-1 overflow-y-auto pr-1">
        {candidates.length === 0 ? (
          <div className="rounded border border-dashed border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
            No qualified candidates match the current filters.
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const w = candidates[virtualRow.index]
              if (!w) return null
              const wid = String(w.id)
              const picked = selectedIds.has(wid)
              const isVacationBlocked =
                w.statusInfo.kind === 'VACATION' || Boolean(w.statusInfo.hasVacationBlock)
              const isBookedConflict = w.statusInfo.kind === 'BOOKED' && !isVacationBlocked
              const slotsFull = !picked && selectedIds.size >= neededRemaining
              const canBulkSelect =
                !isVacationBlocked && !isBookedConflict && neededRemaining > 0 && !slotsFull
              const tierBadgeLabel =
                w.roster_classification ||
                (!w.is_overhire ? normalizedMemberLabel : normalizedOverhireLabel)
              const inActiveList = Boolean(activeSpecialListSet?.has(wid))
              const isEditing = editingNoteId === wid
              const displayNote =
                wid in localNotesById ? localNotesById[wid] : String(w.cs_notes || '')

              return (
                <div
                  key={wid}
                  data-index={virtualRow.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${virtualRow.size - CANDIDATE_ROW_GAP}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <CandidateVirtualRow
                    w={w}
                    wid={wid}
                    picked={picked}
                    isVacationBlocked={isVacationBlocked}
                    isBookedConflict={isBookedConflict}
                    slotsFull={slotsFull}
                    canBulkSelect={canBulkSelect}
                    neededRemaining={neededRemaining}
                    tierBadgeLabel={tierBadgeLabel}
                    activeSpecialListId={activeSpecialListId}
                    inActiveList={inActiveList}
                    sortBy={sortBy}
                    saving={saving}
                    isEditingNote={isEditing}
                    noteDraft={isEditing ? noteDraft : ''}
                    isSavingNote={noteSavingId === wid}
                    displayNote={displayNote}
                    onTogglePick={stableTogglePick}
                    onToggleListMember={stableToggleListMember}
                    onInspectEmployee={onInspectEmployee}
                    onRecordOne={stableRecordOne}
                    onStartEditNote={handleStartEditNote}
                    onChangeNoteDraft={setNoteDraft}
                    onSaveCsNote={saveCsNote}
                    onCancelEditNote={handleCancelEditNote}
                  />
                </div>
              )
            })}
          </div>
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
})
