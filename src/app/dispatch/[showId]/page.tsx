'use client'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { Suspense, useEffect, useRef, useState, useCallback, useMemo, useTransition } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  BookOpenCheck,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  getShowPdfHref,
  isPdfFile,
  uploadShowPdfViaApi,
} from '@/lib/contractPdfStorage'
import { fetchSkillsForSkillIds } from '@/lib/fetchSkills'
import { fetchAllCrew, fetchCrewByIds } from '@/lib/fetchCrew'
import { ContractAssistantDrawer } from '@/components/ContractAssistantDrawer'
import { useCbaAccess } from '@/lib/useCbaAccess'
import { useUserPermissions } from '@/lib/useUserRole'
import { resolveCallLinePay, type RateEngineOverrideRef } from '@/lib/rateSheetRules'
import {
  syncConfirmedAssignmentsToSteward,
  updateStewardEntriesForPositionChange,
  isConfirmedStatus,
  isUnconfirmedAssigned,
  INACTIVE_ASSIGNMENT_STATUSES,
} from '@/lib/dispatchConfirmStewardSync'
import { QuickCallBuilder } from '@/components/QuickCallBuilder'
import { CallAssignDrawer } from '@/components/CallAssignDrawer'
import { DispatchNotifyLogDrawer } from '@/components/DispatchNotifyLogDrawer'
import { DispatchCallTimeModal, type CallTimeEditTarget } from '@/components/DispatchCallTimeModal'
import { DispatchAdvanceCloneModal } from '@/components/DispatchAdvanceCloneModal'
import { DispatchPhoneAndSignInModal } from '@/components/DispatchPhoneAndSignInView'
import { ShowPipelineBar } from '@/components/ShowPipelineBar'
import { ShowPresenceBadges } from '@/components/ShowPresenceBadges'
import { VenueMapCard, type VenueMapRecord } from '@/components/VenueMapField'
import { VenueEditModal } from '@/components/VenueEditModal'
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import {
  EmployeeBasicForm,
  type EmployeeBasicRecord,
} from '@/components/forms/EmployeeBasicForm'
import type { WishlistStatus } from '@/lib/dispatchRanking'
import {
  type CallAssignmentRecord,
  type ConsolidatedCallGroup,
  type CrewMemberRecord,
  type DispatchActionLogEntry,
  type DispatchNotificationRecord,
  type EmployeeBlackoutRecord,
  type EmployeeSkillRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
  type LabelListRecord,
  type LabelMemberRecord,
  buildConsolidatedCallGroups,
  buildIsoFromDateAndTime,
  distributeAssignmentsToCalls,
  formatTimeDisplay,
  isActiveAssignmentStatus,
  isAssignmentNeedingReconfirmation,
  isAssignmentReconfirmSent,
  mapContactChannelToDbChannel,
  pickAutofillCandidates,
  resolvePreferredContactChannel,
  toLocalDateKey,
  toLocalHHMM,
} from '@/lib/dispatchCandidates'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface ShowRecord {
  id: string
  project_name: string
  job_number?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  employer_id?: string | number | null
  venue_id?: string | number | null
  master_contract_id?: string | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  hts?: boolean | string | null
  [key: string]: unknown
}

interface SkillRecord {
  id: number
  skill_name: string
}

interface PositionRecord {
  id: number
  position_title: string
  level_number?: number | null
  skill_id?: number | null
  is_active?: boolean | null
}

interface LevelRateRecord {
  contract_id: string | number
  level_number: number
  base_pay_rate?: number | null
  show_call_rate?: number | null
}

interface DispatchRateSheetMeta {
  id?: string | null
  contract_name?: string | null
  parent_contract_id?: string | null
  rules_json?: Record<string, unknown> | null
  notes?: string | null
  contract_level_rates?: LevelRateRecord[]
  rate_sheet_position_overrides?: RateEngineOverrideRef[]
}

interface OrgSettingsRecord {
  org_name?: string | null
  default_call_end_time?: string | null
  member_label?: string | null
  enable_all_hands_toggle?: boolean | null
}

interface EmployerRecord {
  id: string | number
  legal_name?: string | null
}

interface VenueRecord extends VenueMapRecord {
  id: string | number
}

interface IndividualSlotRow extends LaborCallRecord {
  _rowKey: string
  _dayKey: string
  _slotIndex: number
  _slotLabel: string
  _slotAsg: CallAssignmentRecord[]
  _origHeadcount: number
  _groupedCalls: LaborCallRecord[]
  _groupedCallIds: string[]
}

interface HistoricalCallRow {
  id: string | number
  shows?:
    | {
        venue_id?: string | number | null
        venues?: { venue_name?: string | null } | Array<{ venue_name?: string | null }> | null
      }
    | Array<{
        venue_id?: string | number | null
        venues?: { venue_name?: string | null } | Array<{ venue_name?: string | null }> | null
      }>
    | null
  call_assignments?: Array<{
    employee_id: string | number
    status?: string | null
  }> | null
}

type DisplayDispatchRow = IndividualSlotRow | ConsolidatedCallGroup

function isConsolidatedGroup(row: DisplayDispatchRow): row is ConsolidatedCallGroup {
  return '_activeAssignments' in row
}

const DISPATCH_CREW_COLS =
  'id, first_name, last_name, full_name, sen_number, is_overhire, roster_classification, home_local_code, phone, email, city, postal_code, cs_notes, active, notify_enabled, auth_user_id, available_911'

async function getSessionCached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(key)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && (!Array.isArray(parsed) || parsed.length > 0)) return parsed as T
      }
    } catch {
      // Ignore storage errors
    }
  }
  const fresh = await fetcher()
  if (typeof window !== 'undefined') {
    try {
      if (fresh && (!Array.isArray(fresh) || fresh.length > 0)) {
        window.sessionStorage.setItem(key, JSON.stringify(fresh))
      }
    } catch {
      // Ignore storage quota errors
    }
  }
  return fresh
}

function ShowDispatchInner() {
  const { showId } = useParams() as { showId: string }
  const [show, setShow] = useState<ShowRecord | null>(null)
  const [calls, setCalls] = useState<LaborCallRecord[]>([])
  const [assignments, setAssignments] = useState<CallAssignmentRecord[]>([])
  const [allShowCalls, setAllShowCalls] = useState<LaborCallRecord[]>([])
  const [allAssignments, setAllAssignments] = useState<CallAssignmentRecord[]>([])
  const [crew, setCrew] = useState<CrewMemberRecord[]>([])
  const [skills, setSkills] = useState<SkillRecord[]>([])
  const [positions, setPositions] = useState<PositionRecord[]>([])
  const [levelRates, setLevelRates] = useState<LevelRateRecord[]>([])
  const [posOverrides, setPosOverrides] = useState<RateEngineOverrideRef[]>([])
  const [empSkills, setEmpSkills] = useState<EmployeeSkillRecord[]>([])
  const [blackouts, setBlackouts] = useState<EmployeeBlackoutRecord[]>([])
  const [unavailabilities, setUnavailabilities] = useState<EmployeeUnavailabilityRecord[]>([])
  const [orgSettings, setOrgSettings] = useState<OrgSettingsRecord | null>(null)
  const [labelLists, setLabelLists] = useState<LabelListRecord[]>([])
  const [labelMembers, setLabelMembers] = useState<LabelMemberRecord[]>([])
  const [employer, setEmployer] = useState<EmployerRecord | null>(null)
  const [venue, setVenue] = useState<VenueRecord | null>(null)
  const [dispatchRateSheet, setDispatchRateSheet] = useState<DispatchRateSheetMeta | null>(null)
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const cbaAccess = useCbaAccess(supabase)
  const userPerms = useUserPermissions(supabase)
  const isDispatcherOrAdmin =
    userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.canManageSkills
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null)
  const [wishlistByCrewId, setWishlistByCrewId] = useState<Record<string, WishlistStatus>>({})
  const [venueShiftCounts, setVenueShiftCounts] = useState<Record<string, number>>({})
  const [workedVenuesByCrewId, setWorkedVenuesByCrewId] = useState<Record<string, string[]>>({})
  const [notifications, setNotifications] = useState<DispatchNotificationRecord[]>([])
  const [actionLog, setActionLog] = useState<DispatchActionLogEntry[]>([])

  const [addingCall, setAddingCall] = useState(false)
  const [modalCallKey, setModalCallKey] = useState<string | null>(null)
  const [groupMode, setGroupMode] = useState<'DATE' | 'POSITION'>('DATE')
  const [fillMode, setFillMode] = useState<'INDIVIDUAL' | 'GROUPED'>('INDIVIDUAL')
  const [jumpDay, setJumpDay] = useState('')
  const [isDayPending, startDayTransition] = useTransition()
  const [didAutoSelectDay, setDidAutoSelectDay] = useState(false)
  const [afSelectedKeys, setAfSelectedKeys] = useState<Set<string>>(new Set())
  const [afStatusMode, setAfStatusMode] = useState<'offered' | 'confirmed'>('offered')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [changingPosRowKey, setChangingPosRowKey] = useState<string | null>(null)
  const [errBanner, setErrBanner] = useState<string | null>(null)

  const [timeEditTarget, setTimeEditTarget] = useState<CallTimeEditTarget | null>(null)
  const [mainTab, setMainTab] = useState<'calls' | 'messages' | 'details'>('calls')
  const [msgDateFilter, setMsgDateFilter] = useState('')
  const [msgSortBy, setMsgSortBy] = useState<'seniority' | 'lastName' | 'status'>('seniority')
  const [msgSearch, setMsgSearch] = useState('')
  const [selectedQueueIds, setSelectedQueueIds] = useState<Set<string>>(new Set())
  const [actionShelfCollapsed, setActionShelfCollapsed] = useState(true)

  // Dispatch Call Timers & Top-Right Controls (isolated from 780-row tree)
  const [timerResetKey, setTimerResetKey] = useState(0)
  const [autofillMetric, setAutofillMetric] = useState<'seniority' | 'low_hours' | 'participation' | 'continuity'>('seniority')
  const [autofillEnabled, setAutofillEnabled] = useState(true)

  const [batchNotifyModalOpen, setBatchNotifyModalOpen] = useState(false)
  const [batchNotifyTargetAsg, setBatchNotifyTargetAsg] = useState<CallAssignmentRecord | null>(null)
  const [batchNotifyAudience, setBatchNotifyAudience] = useState<'unconfirmed' | 'all' | 'custom' | 'single'>('unconfirmed')
  const [batchNotifySelectedEmpIds, setBatchNotifySelectedEmpIds] = useState<Set<string>>(new Set())
  const [batchNotifyChannel, setBatchNotifyChannel] = useState<'auto' | 'push' | 'sms' | 'email'>('auto')
  const [batchNotifyType, setBatchNotifyType] = useState<'work_call' | 'time_change' | 'general'>('work_call')
  const [batchNotifySubject, setBatchNotifySubject] = useState('')
  const [batchNotifyMessage, setBatchNotifyMessage] = useState('')
  const [batchNotifySending, setBatchNotifySending] = useState(false)

  const [notifyChannel, setNotifyChannel] = useState<'auto' | 'push' | 'sms' | 'email'>('auto')
  const [notifyLogOpen, setNotifyLogOpen] = useState(false)
  const [phoneSheetOpen, setPhoneSheetOpen] = useState(false)
  const [advCloneOpen, setAdvCloneOpen] = useState(false)
  const [advCloneDefaultDay, setAdvCloneDefaultDay] = useState('')
  const [showVenueMap, setShowVenueMap] = useState(false)
  const [venueEditOpen, setVenueEditOpen] = useState(false)
  const [poolLoading, setPoolLoading] = useState(false)
  const [notifsLoaded, setNotifsLoaded] = useState(false)
  const [uploadingShowPdf, setUploadingShowPdf] = useState(false)
  const showPdfInputRef = useRef<HTMLInputElement | null>(null)
  const crewByIdRef = useRef<Map<string, CrewMemberRecord>>(new Map())
  const empSkillsByKeyRef = useRef<Map<string, EmployeeSkillRecord>>(new Map())
  const loadedSkillIdsRef = useRef<Set<string>>(new Set())
  const fullCrewLoadedRef = useRef(false)
  const contextLoadedRef = useRef(false)
  const contextDataRef = useRef<{
    allShowCalls: LaborCallRecord[]
    allAssignments: CallAssignmentRecord[]
    blackouts: EmployeeBlackoutRecord[]
    unavailabilities: EmployeeUnavailabilityRecord[]
  }>({
    allShowCalls: [],
    allAssignments: [],
    blackouts: [],
    unavailabilities: [],
  })
  const contextPromiseRef = useRef<Promise<{
    allShowCalls: LaborCallRecord[]
    allAssignments: CallAssignmentRecord[]
    blackouts: EmployeeBlackoutRecord[]
    unavailabilities: EmployeeUnavailabilityRecord[]
  }> | null>(null)

  const pushActionLog = useCallback(
    (action: string, summary: string, tone: DispatchActionLogEntry['tone'] = 'info') => {
      setActionLog((prev) => [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
          action,
          summary,
          tone,
        },
        ...prev,
      ])
    },
    []
  )

  const load = useCallback(async () => {
    const [sh, lc, skData, posData, orgData] = await Promise.all([
      supabase
        .from('shows')
        .select(
          'id, project_name, job_number, status, pipeline_stage, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, pdf_storage_path, pdf_file_name, owner_steward_id, venues(id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url), employers!shows_employer_id_fkey(id, legal_name)'
        )
        .eq('id', showId)
        .single(),
      supabase
        .from('labor_calls')
        .select(
          'id, show_id, position_id, required_skill_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate, call_instructions, archived_position_title, cancelled_at, call_assignments(id, call_id, employee_id, status, response_code, notes, needs_reconfirmation, reconfirmation_sent_at, offered_at, responded_at, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number, is_overhire, roster_classification, home_local_code, phone, email, notify_enabled, auth_user_id))'
        )
        .eq('show_id', showId)
        .is('cancelled_at', null)
        .order('call_start'),
      getSessionCached<SkillRecord[]>('np_dispatch_skills_v1', async () => {
        const { data } = await supabase.from('skills').select('id, skill_name').order('skill_name')
        return (data || []) as SkillRecord[]
      }),
      getSessionCached<PositionRecord[]>('np_dispatch_positions_v3', async () => {
        const { data } = await supabase
          .from('positions')
          .select('id, position_title, level_number, skill_id, is_active')
          .order('position_title')
        return (data || []) as PositionRecord[]
      }),
      getSessionCached<OrgSettingsRecord | null>('np_dispatch_org_v1', async () => {
        const { data } = await supabase
          .from('org_settings')
          .select('default_call_end_time, member_label, enable_all_hands_toggle, org_name')
          .limit(1)
          .maybeSingle()
        return (data || null) as OrgSettingsRecord | null
      }),
    ])

    if (sh.error) setErrBanner(`Show load error: ${sh.error.message}`)
    if (lc.error) setErrBanner(`Labor calls load error: ${lc.error.message}`)

    const rawShow = (sh.data || null) as (ShowRecord & {
      venues?: VenueRecord | VenueRecord[] | null
      employers?: EmployerRecord | EmployerRecord[] | null
      rate_sheet?: DispatchRateSheetMeta | DispatchRateSheetMeta[] | null
      contract?: DispatchRateSheetMeta | DispatchRateSheetMeta[] | null
    }) | null

    const venObj = rawShow?.venues
      ? Array.isArray(rawShow.venues)
        ? rawShow.venues[0] || null
        : rawShow.venues
      : null
    const empObj = rawShow?.employers
      ? Array.isArray(rawShow.employers)
        ? rawShow.employers[0] || null
        : rawShow.employers
      : null
    const rsObj = Array.isArray(rawShow?.rate_sheet) ? rawShow?.rate_sheet[0] : rawShow?.rate_sheet
    const ctObj = Array.isArray(rawShow?.contract) ? rawShow?.contract[0] : rawShow?.contract
    const activeRsMeta = rsObj || ctObj || null
    const embeddedRates = (rsObj?.contract_level_rates || ctObj?.contract_level_rates || []) as LevelRateRecord[]
    const embeddedOverrides = (rsObj?.rate_sheet_position_overrides ||
      ctObj?.rate_sheet_position_overrides ||
      []) as RateEngineOverrideRef[]

    const rawCalls = (lc.data || []) as Array<
      LaborCallRecord & {
        call_assignments?: Array<
          CallAssignmentRecord & {
            crew_members?: CrewMemberRecord | CrewMemberRecord[] | null
          }
        >
      }
    >

    const flatAsg: CallAssignmentRecord[] = []
    for (const c of rawCalls) {
      for (const a of c.call_assignments || []) {
        const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members
        if (cm?.id != null) crewByIdRef.current.set(String(cm.id), cm)
        flatAsg.push(a)
      }
    }

    setShow(rawShow)
    setEmployer(empObj)
    setVenue(venObj)
    if (activeRsMeta) setDispatchRateSheet(activeRsMeta)
    setCalls(rawCalls)
    setAssignments(flatAsg)
    setSkills(skData)
    setPositions(posData)
    setOrgSettings(orgData)
    if (embeddedRates.length > 0) setLevelRates(embeddedRates)
    if (embeddedOverrides.length > 0) setPosOverrides(embeddedOverrides)
    const crewArr = Array.from(crewByIdRef.current.values())
    setCrew(crewArr)
    try { sessionStorage.setItem(`np_dispatch_snap_${showId}`, JSON.stringify({ show: rawShow, employer: empObj, venue: venObj, calls: rawCalls, assignments: flatAsg, crew: crewArr })) } catch {}
  }, [showId])

  // Lazy conflict/list context loader (runs ONCE per show when first drawer or Autofill opens)
  const ensureConflictContext = useCallback(async () => {
    if (contextLoadedRef.current) return contextDataRef.current
    if (contextPromiseRef.current) return contextPromiseRef.current

    const promise = (async () => {
      const allDateStrs = [
        show?.start_date,
        show?.end_date,
        ...calls.map((r) => toLocalDateKey(r.call_start)),
      ]
        .filter((x): x is string => Boolean(x))
        .sort()
      const minBase = allDateStrs[0] || new Date().toISOString().slice(0, 10)
      const maxBase = allDateStrs[allDateStrs.length - 1] || minBase
      const minD = new Date(new Date(`${minBase}T00:00:00Z`).getTime() - 7 * 86400000)
        .toISOString()
        .slice(0, 10)
      const maxD = new Date(new Date(`${maxBase}T00:00:00Z`).getTime() + 7 * 86400000)
        .toISOString()
        .slice(0, 10)

      const histCutoff = new Date(Date.now() - 90 * 86400000).toISOString()
      const [blkRes, unavRes, llRes, lmRes, acRes, wlRes, histCallsRes] = await Promise.all([
        supabase
          .from('employee_blackouts')
          .select('id, employee_id, start_at, end_at, reason')
          .or(`end_at.gte.${minD}T00:00:00,and(end_at.is.null,start_at.gte.${minD}T00:00:00)`),
        supabase
          .from('employee_unavailability')
          .select('id, employee_id, unavailable_date, reason')
          .gte('unavailable_date', minD)
          .lte('unavailable_date', maxD),
        supabase
          .from('crew_label_lists')
          .select('id, name, sort_priority')
          .order('sort_priority'),
        supabase.from('crew_label_members').select('list_id, employee_id'),
        supabase
          .from('labor_calls')
          .select(
            'id, show_id, call_start, call_end, cancelled_at, shows(project_name, job_number), call_assignments(id, call_id, employee_id, status)'
          )
          .is('cancelled_at', null)
          .gte('call_start', `${minD}T00:00:00`)
          .lte('call_start', `${maxD}T23:59:59`)
          .limit(2000),
        supabase
          .from('show_wishlists')
          .select('crew_id, status')
          .eq('show_id', showId),
        supabase
          .from('labor_calls')
          .select('id, shows(venue_id, venues(venue_name)), call_assignments(employee_id, status)')
          .is('cancelled_at', null)
          .gte('call_start', histCutoff)
          .limit(600),
      ])

      if (acRes.error) setErrBanner(`Conflict lookup error: ${acRes.error.message}`)

      const wlMap: Record<string, WishlistStatus> = {}
      for (const w of wlRes.data || []) {
        if (w.crew_id && (w.status === 'wished' || w.status === 'ignored')) {
          wlMap[String(w.crew_id)] = w.status
        }
      }
      setWishlistByCrewId(wlMap)

      const vCounts: Record<string, number> = {}
      const vNamesByEmp: Record<string, Set<string>> = {}
      const activeVenueId = show?.venue_id ? String(show.venue_id) : ''
      for (const hc of (histCallsRes.data || []) as HistoricalCallRow[]) {
        const shRef = Array.isArray(hc.shows) ? hc.shows[0] : hc.shows
        const venRef = shRef?.venues ? (Array.isArray(shRef.venues) ? shRef.venues[0] : shRef.venues) : null
        const hVenueId = shRef?.venue_id ? String(shRef.venue_id) : ''
        const hVenueName = String(venRef?.venue_name || '').trim()
        for (const a of hc.call_assignments || []) {
          const st = String(a.status || '').toUpperCase()
          if (!['CONFIRMED', 'ACCEPTED'].includes(st)) continue
          const eid = String(a.employee_id)
          if (activeVenueId && hVenueId === activeVenueId) {
            vCounts[eid] = (vCounts[eid] || 0) + 1
          }
          if (hVenueName) {
            if (!vNamesByEmp[eid]) vNamesByEmp[eid] = new Set()
            vNamesByEmp[eid].add(hVenueName)
          }
        }
      }
      setVenueShiftCounts(vCounts)
      const workedNamesOut: Record<string, string[]> = {}
      for (const [eid, set] of Object.entries(vNamesByEmp)) {
        workedNamesOut[eid] = Array.from(set)
      }
      setWorkedVenuesByCrewId(workedNamesOut)

      const nearbyCalls = (acRes.data || []) as Array<
        LaborCallRecord & { call_assignments?: CallAssignmentRecord[] }
      >
      const nearbyAsg = nearbyCalls.flatMap((x) => x.call_assignments || [])
      const blkRows = (blkRes.data || []) as EmployeeBlackoutRecord[]
      const unavRows = (unavRes.data || []) as EmployeeUnavailabilityRecord[]

      setBlackouts(blkRows)
      setUnavailabilities(unavRows)
      setLabelLists((llRes.data || []) as LabelListRecord[])
      setLabelMembers((lmRes.data || []) as LabelMemberRecord[])
      setAllShowCalls(nearbyCalls)
      setAllAssignments(nearbyAsg)

      const payload = {
        allShowCalls: nearbyCalls,
        allAssignments: nearbyAsg,
        blackouts: blkRows,
        unavailabilities: unavRows,
      }
      contextDataRef.current = payload
      contextLoadedRef.current = true
      contextPromiseRef.current = null
      return payload
    })()

    contextPromiseRef.current = promise
    return promise
  }, [show, calls, showId])

  // Skill-scoped candidate loader: queries ONLY employee_skills & crew_members for the clicked call's skill(s)
  const ensureCandidatesForSkills = useCallback(
    async (rawSkillIds: Array<string | number | null | undefined>) => {
      const needsFullCrew = rawSkillIds.some((id) => id == null || id === '')
      const missingSkillIds = Array.from(
        new Set(
          rawSkillIds
            .filter((id): id is string | number => id != null && id !== '')
            .map((id) => String(id))
            .filter((id) => !loadedSkillIdsRef.current.has(id))
        )
      )

      const needsWork =
        !contextLoadedRef.current ||
        missingSkillIds.length > 0 ||
        (needsFullCrew && !fullCrewLoadedRef.current)

      if (needsWork) setPoolLoading(true)
      try {
        const [ctx, newSkillRows, fullCrewRows] = await Promise.all([
          ensureConflictContext(),
          missingSkillIds.length > 0
            ? fetchSkillsForSkillIds(supabase, missingSkillIds)
            : Promise.resolve([]),
          needsFullCrew && !fullCrewLoadedRef.current
            ? fetchAllCrew<CrewMemberRecord>(supabase, DISPATCH_CREW_COLS)
            : Promise.resolve(null),
        ])

        for (const sid of missingSkillIds) loadedSkillIdsRef.current.add(sid)
        for (const es of newSkillRows) {
          empSkillsByKeyRef.current.set(`${es.employee_id}:${es.skill_id}`, es)
        }

        if (fullCrewRows) {
          fullCrewLoadedRef.current = true
          for (const cm of fullCrewRows) crewByIdRef.current.set(String(cm.id), cm)
        } else if (newSkillRows.length > 0) {
          const missingCrewIds = Array.from(
            new Set(
              newSkillRows
                .map((es) => String(es.employee_id))
                .filter((id) => id && !crewByIdRef.current.has(id))
            )
          )
          if (missingCrewIds.length > 0) {
            const fetchedCrew = await fetchCrewByIds<CrewMemberRecord>(
              supabase,
              missingCrewIds,
              DISPATCH_CREW_COLS
            )
            for (const cm of fetchedCrew) crewByIdRef.current.set(String(cm.id), cm)
          }
        }

        const nextCrew = Array.from(crewByIdRef.current.values())
        const nextEmpSkills = Array.from(empSkillsByKeyRef.current.values())
        if (needsWork) {
          setCrew(nextCrew)
          setEmpSkills(nextEmpSkills)
        }

        return {
          crew: nextCrew,
          empSkills: nextEmpSkills,
          ...ctx,
        }
      } finally {
        if (needsWork) setPoolLoading(false)
      }
    },
    [ensureConflictContext]
  )

  const openNotifyLogDrawer = useCallback(() => {
    setNotifyLogOpen(true)
    if (notifsLoaded) return
    void supabase
      .from('dispatch_notifications')
      .select(
        'id, show_id, call_id, employee_id, channel, notification_type, recipient_address, message_body, delivery_status, created_at, sent_by'
      )
      .eq('show_id', showId)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data, error }) => {
        if (!error) {
          setNotifications((data || []) as DispatchNotificationRecord[])
          setNotifsLoaded(true)
        }
      })
  }, [notifsLoaded, showId])

  const openAssignDrawerForRow = useCallback(
    (row: DisplayDispatchRow) => {
      setModalCallKey(row._rowKey)
      const skillId =
        row.required_skill_id ??
        (() => {
          const posObj = positions.find((p) => Number(p.id) === Number(row.position_id))
          if (posObj?.skill_id != null) return posObj.skill_id
          const posTitle = posObj?.position_title || row.archived_position_title || ''
          if (!posTitle) return null
          return (
            skills.find((s) => s.skill_name.trim().toLowerCase() === posTitle.trim().toLowerCase())
              ?.id ?? null
          )
        })()
      void ensureCandidatesForSkills([skillId])
    },
    [positions, skills, ensureCandidatesForSkills]
  )

  const snapHydratedRef = useRef<string | null>(null)
  const conflictWarmRef = useRef(ensureConflictContext)
  conflictWarmRef.current = ensureConflictContext

  useEffect(() => {
    let active = true
    let warmTimer: ReturnType<typeof setTimeout> | null = null
    const snapKey = `np_dispatch_snap_${showId}`
    if (snapHydratedRef.current !== snapKey) {
      snapHydratedRef.current = snapKey
      try {
        const s = JSON.parse(sessionStorage.getItem(snapKey) || 'null')
        if (s?.show) {
          setShow(s.show)
          setEmployer(s.employer || null)
          setVenue(s.venue || null)
          setCalls(s.calls || [])
          setAssignments(s.assignments || [])
          setCrew(s.crew || [])
        }
      } catch {}
    }
    const run = async () => {
      if (!active) return
      await load()
      if (active) {
        warmTimer = setTimeout(() => {
          if (active) void conflictWarmRef.current()
        }, 180)
      }
    }
    void run()
    return () => {
      active = false
      if (warmTimer) clearTimeout(warmTimer)
    }
  }, [load, showId])

  const defaultCallEndTime = orgSettings?.default_call_end_time || '23:59'
  const memberLabel = orgSettings?.member_label || 'Member'
  const cid = show?.rate_sheet_id || show?.contract_id

  const skillMap = useMemo(() => new Map(skills.map((s) => [Number(s.id), s.skill_name])), [skills])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const activePositions = useMemo(
    () => positions.filter((p) => p.is_active !== false),
    [positions]
  )
  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const callMap = useMemo(() => new Map(calls.map((c) => [String(c.id), c])), [calls])

  const resolvePositionLabel = useCallback(
    (c?: LaborCallRecord | null) => {
      if (!c) return 'Call'
      return (
        posMap.get(Number(c.position_id))?.position_title ||
        c.archived_position_title ||
        skillMap.get(Number(c.required_skill_id)) ||
        'Archived'
      )
    },
    [posMap, skillMap]
  )

  const resolveSkillIdForCall = useCallback(
    (c: LaborCallRecord): string | number | null => {
      if (c.required_skill_id != null) return c.required_skill_id
      const posObj = posMap.get(Number(c.position_id))
      if (posObj?.skill_id != null) return posObj.skill_id
      const posTitle = posObj?.position_title || c.archived_position_title || ''
      if (!posTitle) return null
      const match = skills.find((s) => s.skill_name.trim().toLowerCase() === posTitle.trim().toLowerCase())
      return match?.id ?? null
    },
    [posMap, skills]
  )

  const showDays = useMemo(
    () => Array.from(new Set(calls.map((c) => toLocalDateKey(c.call_start)).filter(Boolean))).sort(),
    [calls]
  )

  useEffect(() => {
    const sum = calls.reduce((a, b) => a + (Number(b.headcount_needed) || 0), 0)
    if (!didAutoSelectDay && showDays.length > 1 && sum > 120 && !jumpDay) {
      setJumpDay(showDays[0])
      setDidAutoSelectDay(true)
    }
  }, [didAutoSelectDay, showDays, calls, jumpDay])

  const displayRows: DisplayDispatchRow[] = useMemo(() => {
    if (fillMode === 'GROUPED') {
      return buildConsolidatedCallGroups(calls, assignments, resolvePositionLabel, groupMode, defaultCallEndTime)
    }
    const sorted = [...calls].sort((a, b) => {
      const aL = resolvePositionLabel(a)
      const bL = resolvePositionLabel(b)
      return groupMode === 'POSITION'
        ? aL.localeCompare(bL) || String(a.call_start || '').localeCompare(String(b.call_start || ''))
        : String(a.call_start || '').localeCompare(String(b.call_start || '')) || aL.localeCompare(bL)
    })
    return sorted.flatMap((c): IndividualSlotRow[] => {
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
      const cAsg = assignments.filter((a) => String(a.call_id) === String(c.id) && isActiveAssignmentStatus(a.status))
      const dayKey = toLocalDateKey(c.call_start) || 'UNSCHEDULED'
      return Array.from({ length: qty }, (_, idx) => ({
        ...c,
        _rowKey: `${c.id}-${idx}`,
        _dayKey: dayKey,
        _slotIndex: idx,
        _slotLabel: qty > 1 ? `#${idx + 1}/${qty}` : '',
        _slotAsg: cAsg[idx] ? [cAsg[idx]] : [],
        headcount_needed: 1,
        _origHeadcount: qty,
        _groupedCalls: [c],
        _groupedCallIds: [String(c.id)],
      }))
    })
  }, [calls, assignments, fillMode, groupMode, resolvePositionLabel, defaultCallEndTime])

  const modalCall = useMemo(() => {
    if (!modalCallKey) return null
    const found = displayRows.find((r) => r._rowKey === modalCallKey)
    if (!found) return null
    const label = resolvePositionLabel(found)
    return {
      ...found,
      _resolved_skill_id: resolveSkillIdForCall(found),
      skill_name: skillMap.get(Number(found.required_skill_id)) || label,
      pos_title: label,
    }
  }, [displayRows, modalCallKey, resolvePositionLabel, resolveSkillIdForCall, skillMap])

  const reconfirmQueue = useMemo(
    () => assignments.filter((a) => isAssignmentNeedingReconfirmation(a)),
    [assignments]
  )
  const reconfirmSentQueue = useMemo(
    () => assignments.filter((a) => isAssignmentReconfirmSent(a)),
    [assignments]
  )

  const totalAssignedCount = useMemo(
    () =>
      assignments.filter(
        (a) =>
          Boolean(a.employee_id) &&
          !INACTIVE_ASSIGNMENT_STATUSES.has(String(a.status || '').trim().toUpperCase())
      ).length,
    [assignments]
  )

  const derivedStewardName = useMemo(() => {
    if (show?.owner_steward_id) {
      const w = crewMap.get(String(show.owner_steward_id))
      if (w) return `${w.last_name}, ${w.first_name}`
    }
    const stewardCall = calls.find((c) => {
      const pos = posMap.get(Number(c.position_id))?.position_title || ''
      const sk = skillMap.get(Number(c.required_skill_id)) || ''
      return /steward/i.test(pos) || /steward/i.test(sk)
    })
    if (stewardCall) {
      const asg = assignments.find(
        (a) => String(a.call_id) === String(stewardCall.id) && a.employee_id
      )
      if (asg) {
        const w = crewMap.get(String(asg.employee_id))
        if (w) return `${w.last_name}, ${w.first_name}`
      }
    }
    return null
  }, [show?.owner_steward_id, calls, assignments, crewMap, posMap, skillMap])

  const hasHts = useMemo(() => {
    if (!show) return false
    const s = show as Record<string, unknown>
    if (s.hts === true || s.hts === 'Yes' || s.has_hts === true || s.is_hts === true) return true
    const notesStr = `${s.dispatch_notes || ''} ${s.notes || ''}`
    return /hts\s*[:=]?\s*yes/i.test(notesStr)
  }, [show])

  const handleUpdateAssignmentNotes = useCallback(
    async (assignmentId: string | number, notes: string) => {
      setAssignments((prev) =>
        prev.map((x) => (String(x.id) === String(assignmentId) ? { ...x, notes } : x))
      )
      setAllAssignments((prev) =>
        prev.map((x) => (String(x.id) === String(assignmentId) ? { ...x, notes } : x))
      )
      const { error } = await supabase
        .from('call_assignments')
        .update({ notes })
        .eq('id', assignmentId)
      if (error) {
        setErrBanner(`Note update error: ${error.message}`)
        pushActionLog('Note Update Failed', error.message, 'error')
      } else {
        pushActionLog('Note Updated', 'Saved assignment note', 'info')
      }
    },
    []
  )

  const unconfirmedAssignedCount = useMemo(() => {
    return assignments.filter((a) => isUnconfirmedAssigned(a)).length
  }, [assignments])

  async function setAsgStatus(
    a: CallAssignmentRecord,
    next: 'confirmed' | 'passed' | 'declined' | 'day_off' | 'offered'
  ) {
    setErrBanner(null)
    const nowIso = new Date().toISOString()
    const responseCode =
      next === 'confirmed' ? 1 : next === 'passed' ? 2 : next === 'day_off' || next === 'declined' ? 3 : null
    const patch: Record<string, unknown> = {
      status: next,
      response_code: responseCode,
      responded_at: next === 'offered' ? null : nowIso,
      needs_reconfirmation: false,
      reconfirmation_sent_at: null,
    }
    setAssignments((prev) => prev.map((x) => (String(x.id) === String(a.id) ? { ...x, ...patch } : x)))
    setAllAssignments((prev) => prev.map((x) => (String(x.id) === String(a.id) ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('call_assignments').update(patch).eq('id', a.id)
    if (error) {
      setErrBanner(`Status update error: ${error.message}`)
      pushActionLog('Status Error', error.message, 'error')
      await load()
      return
    }
    const w = crewMap.get(String(a.employee_id))
    pushActionLog('Status Updated', `${w ? `${w.last_name}, ${w.first_name}` : 'Crew'} -> ${next.toUpperCase()}`, 'success')

    if (next === 'confirmed') {
      const updatedAssignments = assignments.map((x) => (String(x.id) === String(a.id) ? { ...x, ...patch } : x))
      let activeRates = levelRates
    let activeOverrides = posOverrides
    const targetContractId = show?.rate_sheet_id || show?.contract_id
    if (targetContractId && activeRates.length === 0) {
      const { data: ctData } = await supabase
        .from('contracts')
        .select('id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)')
        .eq('id', targetContractId)
        .maybeSingle()
      if (ctData) {
        const typedCt = ctData as unknown as DispatchRateSheetMeta
        setDispatchRateSheet(typedCt)
        activeRates = (typedCt.contract_level_rates || []) as LevelRateRecord[]
        activeOverrides = (typedCt.rate_sheet_position_overrides || []) as RateEngineOverrideRef[]
        setLevelRates(activeRates)
        setPosOverrides(activeOverrides)
      }
    }
    const syncRes = await syncConfirmedAssignmentsToSteward({
        supabase,
        showId,
        showStartDate: show?.start_date,
        rateSheetId: cid,
        calls,
        assignments: updatedAssignments,
        positions: posMap,
        overrides: posOverrides,
        levelRates,
        targetAssignmentIds: [a.id],
      })
      if (!syncRes.success) {
        setErrBanner(`Steward grid sync warning: ${syncRes.error}`)
      } else {
        const techName = w ? `${w.last_name}, ${w.first_name}` : 'Tech'
        appToast(`Confirmed ${techName} & synced to Steward Grid. ${syncRes.summary}`)
      }
    }
  }

  async function handleConfirmAllAssigned() {
    setErrBanner(null)
    setBusyAction('confirm-all')
    try {
      const nowIso = new Date().toISOString()
      const unconfirmed = assignments.filter((a) => isUnconfirmedAssigned(a))

      if (unconfirmed.length > 0) {
        const unconfirmedIds = unconfirmed.map((a) => a.id)
        const unconfirmedIdSet = new Set(unconfirmedIds.map((id) => String(id)))
        const patch = {
          status: 'confirmed',
          response_code: 1,
          responded_at: nowIso,
          needs_reconfirmation: false,
          reconfirmation_sent_at: null,
        }

        const { error } = await supabase
          .from('call_assignments')
          .update(patch)
          .in('id', unconfirmedIds)

        if (error) {
          setErrBanner(`Confirm all error: ${error.message}`)
          pushActionLog('Confirm All Error', error.message, 'error')
          return
        }

        setAssignments((prev) =>
          prev.map((x) => (unconfirmedIdSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
        setAllAssignments((prev) =>
          prev.map((x) => (unconfirmedIdSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
      }

      const unconfirmedIdSet = new Set(unconfirmed.map((a) => String(a.id)))
      const allConfirmed = assignments.map((x) =>
        unconfirmedIdSet.has(String(x.id)) ? { ...x, status: 'confirmed' } : x
      )

      let activeRates = levelRates
    let activeOverrides = posOverrides
    const targetContractId = show?.rate_sheet_id || show?.contract_id
    if (targetContractId && activeRates.length === 0) {
      const { data: ctData } = await supabase
        .from('contracts')
        .select('id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)')
        .eq('id', targetContractId)
        .maybeSingle()
      if (ctData) {
        const typedCt = ctData as unknown as DispatchRateSheetMeta
        setDispatchRateSheet(typedCt)
        activeRates = (typedCt.contract_level_rates || []) as LevelRateRecord[]
        activeOverrides = (typedCt.rate_sheet_position_overrides || []) as RateEngineOverrideRef[]
        setLevelRates(activeRates)
        setPosOverrides(activeOverrides)
      }
    }
    const syncRes = await syncConfirmedAssignmentsToSteward({
        supabase,
        showId,
        showStartDate: show?.start_date,
        rateSheetId: cid,
        calls,
        assignments: allConfirmed,
        positions: posMap,
        overrides: posOverrides,
        levelRates,
      })

      if (!syncRes.success) {
        setErrBanner(`Steward grid sync warning: ${syncRes.error}`)
        pushActionLog('Steward Sync Warning', syncRes.error || 'Failed to sync', 'warning')
      }

      const totalConfirmedNow = allConfirmed.filter((a) => isConfirmedStatus(a.status)).length

      let summaryMsg = ''
      if (unconfirmed.length > 0) {
        summaryMsg = `Confirmed ${unconfirmed.length} assigned crew member${unconfirmed.length === 1 ? '' : 's'}. ${syncRes.summary}`
      } else {
        summaryMsg = `All ${totalConfirmedNow} assigned crew member${totalConfirmedNow === 1 ? '' : 's'} are already confirmed. ${syncRes.summary}`
      }

      pushActionLog('Confirmed All Assigned', summaryMsg, 'success')
      appToast(summaryMsg)
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  async function handleConfirmRow(c: DisplayDispatchRow) {
    const cAsg = isConsolidatedGroup(c) ? c._activeAssignments : c._slotAsg
    const unconfirmed = cAsg.filter((a) => isUnconfirmedAssigned(a))
    if (!unconfirmed.length) {
      appToast('All crew assigned to this call are already confirmed.')
      return
    }
    setErrBanner(null)
    setBusyAction(`confirm-row-${c._rowKey}`)
    try {
      const nowIso = new Date().toISOString()
      const ids = unconfirmed.map((a) => a.id)
      const idSet = new Set(ids.map((id) => String(id)))
      const patch = {
        status: 'confirmed',
        response_code: 1,
        responded_at: nowIso,
        needs_reconfirmation: false,
        reconfirmation_sent_at: null,
      }

      const { error } = await supabase.from('call_assignments').update(patch).in('id', ids)
      if (error) {
        setErrBanner(`Row confirm error: ${error.message}`)
        pushActionLog('Confirm Row Error', error.message, 'error')
        return
      }

      setAssignments((prev) =>
        prev.map((x) => (idSet.has(String(x.id)) ? { ...x, ...patch } : x))
      )
      setAllAssignments((prev) =>
        prev.map((x) => (idSet.has(String(x.id)) ? { ...x, ...patch } : x))
      )

      const updatedAssignments = assignments.map((x) => (idSet.has(String(x.id)) ? { ...x, ...patch } : x))
      let activeRates = levelRates
    let activeOverrides = posOverrides
    const targetContractId = show?.rate_sheet_id || show?.contract_id
    if (targetContractId && activeRates.length === 0) {
      const { data: ctData } = await supabase
        .from('contracts')
        .select('id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)')
        .eq('id', targetContractId)
        .maybeSingle()
      if (ctData) {
        const typedCt = ctData as unknown as DispatchRateSheetMeta
        setDispatchRateSheet(typedCt)
        activeRates = (typedCt.contract_level_rates || []) as LevelRateRecord[]
        activeOverrides = (typedCt.rate_sheet_position_overrides || []) as RateEngineOverrideRef[]
        setLevelRates(activeRates)
        setPosOverrides(activeOverrides)
      }
    }
    const syncRes = await syncConfirmedAssignmentsToSteward({
        supabase,
        showId,
        showStartDate: show?.start_date,
        rateSheetId: cid,
        calls,
        assignments: updatedAssignments,
        positions: posMap,
        overrides: posOverrides,
        levelRates,
        targetAssignmentIds: ids,
      })

      const posLabel = resolvePositionLabel(c)
      const summaryMsg = `Confirmed ${ids.length} crew on ${posLabel}. ${syncRes.summary}`
      pushActionLog('Row Confirmed', summaryMsg, 'success')
      appToast(summaryMsg)
    } finally {
      setBusyAction(null)
    }
  }

  async function markReconfirmed(a: CallAssignmentRecord) {
    setErrBanner(null)
    const nowIso = new Date().toISOString()
    const patch = {
      needs_reconfirmation: false,
      reconfirmation_sent_at: null,
      responded_at: nowIso,
    }
    setAssignments((prev) => prev.map((x) => (x.id === a.id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('call_assignments').update(patch).eq('id', a.id)
    if (error) {
      setErrBanner(`Reconfirm error: ${error.message}`)
      await load()
      return
    }
    const w = crewMap.get(String(a.employee_id))
    pushActionLog('Reconfirmed', `${w ? `${w.last_name}, ${w.first_name}` : 'Crew'} reconfirmed updated call time`, 'success')
    appToast('Marked as reconfirmed')
  }

  async function clearAssignment(a: CallAssignmentRecord) {
    const w = crewMap.get(String(a.employee_id))
    const label = w ? `${w.last_name}, ${w.first_name}` : 'this crew member'
    const isConf = ['CONFIRMED', 'ACCEPTED'].includes(String(a.status || '').toUpperCase())
    if (isConf && !(await appConfirm(`Clear confirmed assignment for ${label} and set back to Pending / Offered?`, 'Clear Assignment', 'Move to Pending'))) return
    await setAsgStatus(a, 'offered')
    pushActionLog('Cleared to Pending', `Set ${label} to Pending / Offered on ${resolvePositionLabel(callMap.get(String(a.call_id)))}`, 'warning')
  }

  async function removeAssignmentCompletely(a: CallAssignmentRecord) {
    const w = crewMap.get(String(a.employee_id))
    const label = w ? `${w.last_name}, ${w.first_name}` : 'this crew member'
    if (!(await appConfirm(`Clear ${label} from this call?`, 'Clear Employee', 'Clear'))) return
    setErrBanner(null)
    const aid = a.id
    setAssignments((prev) => prev.filter((x) => x.id !== aid))
    setAllAssignments((prev) => prev.filter((x) => x.id !== aid))
    const { error } = await supabase.from('call_assignments').delete().eq('id', aid)
    if (error) {
      setErrBanner(`Remove assignment error: ${error.message}`)
      pushActionLog('Remove Failed', error.message, 'error')
      await load()
      return
    }
    pushActionLog('Removed Assignment', `Deleted assignment record for ${label} from ${resolvePositionLabel(callMap.get(String(a.call_id)))}`, 'warning')
  }

  const handleCallPositionChange = useCallback(
    async (row: DisplayDispatchRow, nextPosId: number) => {
      const newPos = posMap.get(nextPosId) || positions.find((p) => Number(p.id) === nextPosId)
      if (!newPos) return

      const targetIds =
        row._groupedCallIds && row._groupedCallIds.length > 0
          ? row._groupedCallIds
          : [String(row.id)]

      setChangingPosRowKey(row._rowKey)
      setErrBanner(null)

      try {
        const ovr = posOverrides.find((o) => Number(o.position_id) === nextPosId)

        const resolvedPay = resolveCallLinePay({
          position: newPos,
          override: ovr || null,
          levelRates,
          rateSheetId: cid || null,
          manualLevelOverride: null,
        })

        const nextLvl = resolvedPay.levelNumber || newPos.level_number || 1
        const nextRate = resolvedPay.basePayRate > 0 ? resolvedPay.basePayRate : null
        const nextShowCallRate = resolvedPay.showCallRate || 0
        const nextPosTitle = newPos.position_title
        const nextSkillId =
          newPos.skill_id ??
          skills.find((s) => s.skill_name.trim().toLowerCase() === nextPosTitle.trim().toLowerCase())
            ?.id ??
          null

        // 1. Update local state immediately
        setCalls((prev) =>
          prev.map((c) =>
            targetIds.includes(String(c.id))
              ? {
                  ...c,
                  position_id: nextPosId,
                  archived_position_title: nextPosTitle,
                  resolved_level: nextLvl,
                  base_pay_rate: nextRate,
                  ...(nextSkillId != null ? { required_skill_id: Number(nextSkillId) } : {}),
                }
              : c
          )
        )

        // 2. Persist to labor_calls in Supabase
        const callPatch: {
          position_id: number
          archived_position_title: string
          resolved_level: number
          base_pay_rate: number | null
          required_skill_id?: number | null
        } = {
          position_id: nextPosId,
          archived_position_title: nextPosTitle,
          resolved_level: nextLvl,
          base_pay_rate: nextRate,
        }
        if (nextSkillId != null) {
          callPatch.required_skill_id = Number(nextSkillId)
        }

        const { error: callErr } = await supabase
          .from('labor_calls')
          .update(callPatch)
          .in('id', targetIds)

        if (callErr) {
          setErrBanner(`Position update error: ${callErr.message}`)
          pushActionLog('Position Update Failed', callErr.message, 'error')
          void load()
          return
        }

        // 3. Update any matching steward_time_entries rows (without overwriting entered hours)
        const stewardRes = await updateStewardEntriesForPositionChange({
          supabase,
          showId,
          callIds: targetIds,
          calls,
          assignments,
          newPositionId: nextPosId,
          newPositionTitle: nextPosTitle,
          newLevelNumber: nextLvl,
          newBaseRate: nextRate || 0,
          newShowCallRate: nextShowCallRate,
        })

        if (!stewardRes.success) {
          setErrBanner(`Steward sync warning: ${stewardRes.error}`)
          pushActionLog(
            'Steward Sync Warning',
            stewardRes.error || 'Failed to update steward time entries',
            'warning'
          )
        }

        // 4. Log position change to the Action Log (synced to Steward Grid)
        const stewardMsg =
          stewardRes.updatedCount > 0
            ? ` (${stewardRes.updatedCount} steward time entr${stewardRes.updatedCount === 1 ? 'y' : 'ies'} updated)`
            : ''
        pushActionLog(
          'Position Changed',
          `${targetIds.length > 1 ? `${targetIds.length} calls` : 'Call'} position updated to ${nextPosTitle}${stewardMsg}`,
          'success'
        )
      } finally {
        setChangingPosRowKey(null)
      }
    },
    [
      posMap,
      positions,
      posOverrides,
      levelRates,
      cid,
      skills,
      showId,
      calls,
      assignments,
      pushActionLog,
      load,
    ]
  )

  interface MessageSheetItem {
    assignment: CallAssignmentRecord
    call: LaborCallRecord | null
    worker: CrewMemberRecord | null
    dateKey: string
    startTime: string
    endTime: string
    positionLabel: string
    lastName: string
    firstName: string
    fullName: string
    senNumber: number | null
    isConfirmed: boolean
    status: string
    phone: string
    email: string
    channelKind: 'WEB_PUSH' | 'EMAIL' | 'PHONE_SMS' | 'NONE'
    channelLabel: string
    channelBadgeClass: string
  }

  const allMessageItems = useMemo((): MessageSheetItem[] => {
    return assignments
      .filter((a) => Boolean(a.employee_id))
      .map((a) => {
        const call = callMap.get(String(a.call_id)) || null
        const worker = crewMap.get(String(a.employee_id)) || null
        const dateKey = call?.call_start
          ? toLocalDateKey(call.call_start)
          : show?.start_date
            ? toLocalDateKey(show.start_date)
            : 'UNSCHEDULED'
        const startTime = call ? formatTimeDisplay(call.call_start, '08:00') : '08:00'
        const endTime = call
          ? formatTimeDisplay(call.call_end, defaultCallEndTime)
          : defaultCallEndTime
        const positionLabel = resolvePositionLabel(call)
        const lastName = worker?.last_name || ''
        const firstName = worker?.first_name || ''
        const fullName =
          worker?.full_name || (lastName ? `${lastName}, ${firstName}`.trim() : 'Unassigned Tech')
        const senNumber = worker?.sen_number ?? null
        const isConfirmed = isConfirmedStatus(a.status)
        const status = String(a.status || 'offered').toLowerCase()
        const phone = worker?.phone || ''
        const email = worker?.email || ''
        const chInfo = worker ? resolvePreferredContactChannel(worker) : null
        const channelKind: 'WEB_PUSH' | 'EMAIL' | 'PHONE_SMS' | 'NONE' = chInfo ? chInfo.kind : 'PHONE_SMS'
        const channelLabel = chInfo ? chInfo.label : 'Phone / SMS'
        const channelBadgeClass =
          channelKind === 'WEB_PUSH'
            ? 'border-cyan-500/40 bg-cyan-950/70 text-cyan-200'
            : channelKind === 'EMAIL'
              ? 'border-indigo-400/40 bg-indigo-950/70 text-indigo-200'
              : channelKind === 'NONE'
                ? 'border-slate-600 bg-slate-800 text-slate-400'
                : 'border-teal-500/40 bg-teal-950/70 text-teal-200'

        return {
          assignment: a,
          call,
          worker,
          dateKey,
          startTime,
          endTime,
          positionLabel,
          lastName,
          firstName,
          fullName,
          senNumber,
          isConfirmed,
          status,
          phone,
          email,
          channelKind,
          channelLabel,
          channelBadgeClass,
        }
      })
  }, [assignments, callMap, crewMap, show?.start_date, defaultCallEndTime, resolvePositionLabel])

  const activeQueueItems = useMemo((): MessageSheetItem[] => {
    return allMessageItems.filter((item) => {
      const a = item.assignment
      // If flagged for time-change reconfirmation, ALWAYS in active shelf
      if (isAssignmentNeedingReconfirmation(a)) return true
      // If confirmed, passed, declined, day_off, or inactive => exclude from active shelf
      if (item.isConfirmed) return false
      const raw = item.status.toLowerCase()
      if (raw === 'passed' || raw === 'declined' || raw === 'day_off') return false
      if (INACTIVE_ASSIGNMENT_STATUSES.has(raw.toUpperCase())) return false
      // Eligible active queue statuses: offered, assigned, pending, blank
      return true
    })
  }, [allMessageItems])

  const filteredMessageItems = useMemo(() => {
    let list = [...activeQueueItems]

    if (msgDateFilter) {
      list = list.filter((item) => item.dateKey === msgDateFilter)
    }

    const q = msgSearch.trim().toLowerCase()
    if (q) {
      list = list.filter((item) => {
        return (
          item.lastName.toLowerCase().includes(q) ||
          item.firstName.toLowerCase().includes(q) ||
          item.fullName.toLowerCase().includes(q) ||
          item.email.toLowerCase().includes(q) ||
          item.phone.toLowerCase().includes(q) ||
          item.positionLabel.toLowerCase().includes(q) ||
          (item.senNumber !== null && String(item.senNumber).includes(q))
        )
      })
    }

    if (msgSortBy === 'seniority') {
      list.sort((a, b) => {
        const senA = a.senNumber != null ? Number(a.senNumber) : 999999
        const senB = b.senNumber != null ? Number(b.senNumber) : 999999
        if (senA !== senB) return senA - senB
        return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName)
      })
    } else if (msgSortBy === 'status') {
      list.sort((a, b) => {
        const getRank = (item: MessageSheetItem) => {
          if (isAssignmentNeedingReconfirmation(item.assignment)) return 0
          if (item.status === 'offered') return 1
          if (item.status === 'assigned') return 2
          return 3
        }
        const diff = getRank(a) - getRank(b)
        if (diff !== 0) return diff
        return a.lastName.localeCompare(b.lastName)
      })
    } else {
      list.sort((a, b) => {
        const cmp = a.lastName.localeCompare(b.lastName)
        if (cmp !== 0) return cmp
        return a.firstName.localeCompare(b.firstName)
      })
    }

    return list
  }, [activeQueueItems, msgDateFilter, msgSearch, msgSortBy])

  const messageDays = useMemo(() => {
    const daySet = new Set<string>()
    filteredMessageItems.forEach((item) => daySet.add(item.dateKey))
    return Array.from(daySet).sort()
  }, [filteredMessageItems])

  function formatMessageCellDate(d: string): string {
    if (!d || d === 'UNSCHEDULED') return 'TBA'
    const parts = d.slice(0, 10).split('-')
    if (parts.length === 3) {
      const [y, m, day] = parts
      return `${m}-${day}-${y.slice(2)}`
    }
    return d
  }

  function formatMessageDayHeader(d: string): string {
    if (!d || d === 'UNSCHEDULED') return 'Unscheduled Calls'
    try {
      const dt = new Date(`${d}T12:00:00`)
      return dt.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    } catch {
      return d
    }
  }

  async function handleToggleDayConfirm(dayItems: MessageSheetItem[]) {
    const eligible = dayItems.filter(
      (item) => !['cancelled', 'withdrawn', 'dismissed'].includes(item.status)
    )
    if (!eligible.length) return

    const unconfirmed = eligible.filter((item) => !item.isConfirmed)
    const allAreConfirmed = unconfirmed.length === 0

    setErrBanner(null)
    setBusyAction('toggle-day-confirm')

    try {
      if (allAreConfirmed) {
        const ids = eligible.map((item) => item.assignment.id)
        const idSet = new Set(ids.map((id) => String(id)))
        const patch = { status: 'offered', responded_at: null, response_code: null }
        setAssignments((prev) =>
          prev.map((x) => (idSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
        setAllAssignments((prev) =>
          prev.map((x) => (idSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
        const { error } = await supabase.from('call_assignments').update(patch).in('id', ids)
        if (error) {
          setErrBanner(`Unconfirm error: ${error.message}`)
          pushActionLog('Unconfirm Error', error.message, 'error')
          await load()
          return
        }
        pushActionLog('Status Reset', `Reset ${ids.length} crew assignment(s) to Offered`, 'info')
        appToast(`Reset ${ids.length} crew assignment(s) to Offered`)
      } else {
        const targetIds = unconfirmed.map((item) => item.assignment.id)
        const targetIdSet = new Set(targetIds.map((id) => String(id)))
        const nowIso = new Date().toISOString()
        const patch = {
          status: 'confirmed',
          response_code: 1,
          responded_at: nowIso,
          needs_reconfirmation: false,
          reconfirmation_sent_at: null,
        }
        setAssignments((prev) =>
          prev.map((x) => (targetIdSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
        setAllAssignments((prev) =>
          prev.map((x) => (targetIdSet.has(String(x.id)) ? { ...x, ...patch } : x))
        )
        const { error } = await supabase.from('call_assignments').update(patch).in('id', targetIds)
        if (error) {
          setErrBanner(`Confirm error: ${error.message}`)
          pushActionLog('Confirm Error', error.message, 'error')
          await load()
          return
        }

        const updatedAssignments = assignments.map((x) =>
          targetIdSet.has(String(x.id)) ? { ...x, ...patch } : x
        )
        let activeRates = levelRates
    let activeOverrides = posOverrides
    const targetContractId = show?.rate_sheet_id || show?.contract_id
    if (targetContractId && activeRates.length === 0) {
      const { data: ctData } = await supabase
        .from('contracts')
        .select('id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)')
        .eq('id', targetContractId)
        .maybeSingle()
      if (ctData) {
        const typedCt = ctData as unknown as DispatchRateSheetMeta
        setDispatchRateSheet(typedCt)
        activeRates = (typedCt.contract_level_rates || []) as LevelRateRecord[]
        activeOverrides = (typedCt.rate_sheet_position_overrides || []) as RateEngineOverrideRef[]
        setLevelRates(activeRates)
        setPosOverrides(activeOverrides)
      }
    }
    const syncRes = await syncConfirmedAssignmentsToSteward({
          supabase,
          showId,
          showStartDate: show?.start_date,
          rateSheetId: cid,
          calls,
          assignments: updatedAssignments,
          positions: posMap,
          overrides: posOverrides,
          levelRates,
          targetAssignmentIds: targetIds,
        })

        const summaryMsg = `Confirmed ${targetIds.length} assigned crew member${
          targetIds.length === 1 ? '' : 's'
        }. ${syncRes.summary}`
        pushActionLog('Confirmed Assigned', summaryMsg, 'success')
        appToast(summaryMsg)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleConfirmQueueItems(itemsToConfirm: MessageSheetItem[]) {
    if (!itemsToConfirm.length) return
    setBusyAction('confirm-queue')
    setErrBanner(null)
    try {
      const nowIso = new Date().toISOString()
      const targetIds = itemsToConfirm.map((item) => item.assignment.id)
      const targetIdSet = new Set(targetIds.map((id) => String(id)))
      const patch = {
        status: 'confirmed',
        response_code: 1,
        responded_at: nowIso,
        needs_reconfirmation: false,
        reconfirmation_sent_at: null,
      }

      const { error } = await supabase.from('call_assignments').update(patch).in('id', targetIds)
      if (error) {
        setErrBanner(`Confirm error: ${error.message}`)
        pushActionLog('Confirm Error', error.message, 'error')
        return
      }

      const updatedAssignments = assignments.map((x) =>
        targetIdSet.has(String(x.id)) ? { ...x, ...patch } : x
      )
      setAssignments(updatedAssignments)
      setAllAssignments((prev) =>
        prev.map((x) => (targetIdSet.has(String(x.id)) ? { ...x, ...patch } : x))
      )

      let activeRates = levelRates
    let activeOverrides = posOverrides
    const targetContractId = show?.rate_sheet_id || show?.contract_id
    if (targetContractId && activeRates.length === 0) {
      const { data: ctData } = await supabase
        .from('contracts')
        .select('id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)')
        .eq('id', targetContractId)
        .maybeSingle()
      if (ctData) {
        const typedCt = ctData as unknown as DispatchRateSheetMeta
        setDispatchRateSheet(typedCt)
        activeRates = (typedCt.contract_level_rates || []) as LevelRateRecord[]
        activeOverrides = (typedCt.rate_sheet_position_overrides || []) as RateEngineOverrideRef[]
        setLevelRates(activeRates)
        setPosOverrides(activeOverrides)
      }
    }
    const syncRes = await syncConfirmedAssignmentsToSteward({
        supabase,
        showId,
        showStartDate: show?.start_date,
        rateSheetId: cid,
        calls,
        assignments: updatedAssignments,
        positions: posMap,
        overrides: posOverrides,
        levelRates,
        targetAssignmentIds: targetIds,
      })

      if (!syncRes.success) {
        setErrBanner(`Steward grid sync warning: ${syncRes.error}`)
      }

      const summaryMsg = `Confirmed ${targetIds.length} assigned crew member${
        targetIds.length === 1 ? '' : 's'
      } & synced to Steward Grid. ${syncRes.summary}`
      pushActionLog('Confirmed Queue Assignments', summaryMsg, 'success')
      appToast(summaryMsg)

      setSelectedQueueIds((prev) => {
        const next = new Set(prev)
        targetIds.forEach((id) => next.delete(String(id)))
        return next
      })
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggleRowConfirm(item: MessageSheetItem) {
    const nextStatus = item.isConfirmed ? 'offered' : 'confirmed'
    await setAsgStatus(item.assignment, nextStatus)
  }

  function openBatchNotify(
    targetAssignment?: CallAssignmentRecord | null,
    preselectedEmpIds?: string[]
  ) {
    if (targetAssignment) {
      setBatchNotifyTargetAsg(targetAssignment)
      setBatchNotifyAudience('single')
      const w = crewMap.get(String(targetAssignment.employee_id))
      const c = callMap.get(String(targetAssignment.call_id))
      const pos = resolvePositionLabel(c)
      const dateStr = c ? toLocalDateKey(c.call_start) : ''
      const startT = c ? formatTimeDisplay(c.call_start, '08:00') : '08:00'
      const endT = c ? formatTimeDisplay(c.call_end, defaultCallEndTime) : defaultCallEndTime
      setBatchNotifySubject(`Work Call Offer: ${show?.project_name || 'Show'} - ${pos}`)
      setBatchNotifyMessage(
        `Hi ${w?.first_name || 'there'}, you have a work call for ${show?.project_name || 'Show'} as ${pos} on ${dateStr} from ${startT} to ${endT} at ${venue?.venue_name || 'the venue'}. Please reply to confirm your call.`
      )
    } else if (preselectedEmpIds && preselectedEmpIds.length > 0) {
      setBatchNotifyTargetAsg(null)
      setBatchNotifyAudience('custom')
      setBatchNotifySelectedEmpIds(new Set(preselectedEmpIds))
      setBatchNotifySubject(`Work Call Notice: ${show?.project_name || 'Show'}`)
      setBatchNotifyMessage(
        `Hi, this is a dispatch notice for ${show?.project_name || 'Show'} at ${venue?.venue_name || 'the venue'}. Please check your upcoming call times and reply to confirm your assignment.`
      )
    } else {
      setBatchNotifyTargetAsg(null)
      const unconfCount = activeQueueItems.length
      setBatchNotifyAudience(unconfCount > 0 ? 'unconfirmed' : 'all')
      setBatchNotifySubject(`Work Call Notice: ${show?.project_name || 'Show'}`)
      setBatchNotifyMessage(
        `Hi, this is a dispatch notice for ${show?.project_name || 'Show'} at ${venue?.venue_name || 'the venue'}. Please check your upcoming call times and reply to confirm your assignment.`
      )
    }
    setBatchNotifyChannel('auto')
    setBatchNotifyType('work_call')
    if (!preselectedEmpIds || preselectedEmpIds.length === 0) {
      setBatchNotifySelectedEmpIds(new Set(allMessageItems.map((m) => String(m.assignment.employee_id))))
    }
    setBatchNotifyModalOpen(true)
  }

  const batchNotifyRecipients = useMemo((): MessageSheetItem[] => {
    if (batchNotifyAudience === 'single' && batchNotifyTargetAsg) {
      const found = allMessageItems.find(
        (m) => String(m.assignment.id) === String(batchNotifyTargetAsg.id)
      )
      return found ? [found] : []
    }
    if (batchNotifyAudience === 'unconfirmed') {
      return allMessageItems.filter((m) => !m.isConfirmed)
    }
    if (batchNotifyAudience === 'custom') {
      return allMessageItems.filter((m) =>
        batchNotifySelectedEmpIds.has(String(m.assignment.employee_id))
      )
    }
    return allMessageItems
  }, [allMessageItems, batchNotifyAudience, batchNotifyTargetAsg, batchNotifySelectedEmpIds])

  async function handleSendBatchNotify(recipientItems: MessageSheetItem[]) {
    if (!recipientItems.length) return
    setBatchNotifySending(true)
    setErrBanner(null)
    try {
      const nowIso = new Date().toISOString()
      const notifRows: Array<{
        show_id: string
        call_id: string | number
        employee_id: string | number
        channel: 'push' | 'sms' | 'email'
        notification_type: string
        recipient_address: string | null
        message_body: string
        delivery_status: 'sent'
      }> = recipientItems.map((item) => {
        const resolvedChannel =
          batchNotifyChannel === 'auto'
            ? mapContactChannelToDbChannel(
                item.worker ? resolvePreferredContactChannel(item.worker).kind : 'PHONE_SMS'
              )
            : batchNotifyChannel

        const recipientAddress =
          resolvedChannel === 'email'
            ? item.worker?.email || null
            : resolvedChannel === 'sms'
              ? item.worker?.phone || null
              : item.worker?.auth_user_id || String(item.worker?.id || '')

        return {
          show_id: showId,
          call_id: item.assignment.call_id,
          employee_id: item.assignment.employee_id,
          channel: resolvedChannel,
          notification_type: batchNotifyType,
          recipient_address: recipientAddress,
          message_body: batchNotifyMessage.trim(),
          delivery_status: 'sent',
        }
      })

      const { data: insertedNotifs, error: notifErr } = await supabase
        .from('dispatch_notifications')
        .insert(notifRows)
        .select(
          'id, show_id, call_id, employee_id, channel, notification_type, recipient_address, message_body, delivery_status, created_at, sent_by'
        )

      if (notifErr) {
        console.warn('dispatch_notifications insert warning:', notifErr.message)
      }

      try {
        await supabase.from('notification_logs').insert(
          notifRows.map((r) => ({
            ...r,
            created_at: nowIso,
          }))
        )
      } catch {
        // Fallback if table not migrated yet
      }

      try {
        await supabase.from('security_audit_logs').insert({
          event_type: 'DISPATCH_BATCH_NOTIFY',
          target_resource: `show:${showId}`,
          details: {
            recipient_count: notifRows.length,
            channel: batchNotifyChannel,
            type: batchNotifyType,
          },
        })
      } catch {
        // Fallback if table not migrated yet
      }

      if (batchNotifyType === 'time_change') {
        const asgIds = recipientItems.map((r) => r.assignment.id)
        await supabase
          .from('call_assignments')
          .update({ reconfirmation_sent_at: nowIso })
          .in('id', asgIds)
      }

      const channelSummary =
        batchNotifyChannel === 'auto'
          ? 'Preferred Channels (Web Push / SMS / Email)'
          : batchNotifyChannel.toUpperCase()

      const summaryMsg = `Successfully dispatched ${notifRows.length} notification${
        notifRows.length === 1 ? '' : 's'
      } via ${channelSummary}.`

      pushActionLog('Dispatched Notifications', summaryMsg, 'success')
      appToast(summaryMsg)

      if (insertedNotifs?.length) {
        setNotifications((prev) => [...(insertedNotifs as DispatchNotificationRecord[]), ...prev])
      } else {
        setNotifications((prev) => [
          ...notifRows.map((n, i) => ({
            id: `local-notif-${Date.now()}-${i}`,
            ...n,
            created_at: nowIso,
          })),
          ...prev,
        ])
      }

      setBatchNotifyModalOpen(false)
      await load()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setErrBanner(`Batch notify failed: ${msg}`)
      pushActionLog('Batch Notify Error', msg, 'error')
    } finally {
      setBatchNotifySending(false)
    }
  }

  async function cloneCallsPayload(
    sourceCalls: LaborCallRecord[],
    targetDateOverride: string | null,
    includeCrew: boolean
  ) {
    if (!sourceCalls.length) return
    setBusyAction('clone')
    setErrBanner(null)
    try {
      const insertRows = sourceCalls.map((c) => {
        const srcDate = toLocalDateKey(c.call_start)
        const targetDate = targetDateOverride || (() => {
          const d = new Date(`${srcDate}T12:00:00`)
          d.setDate(d.getDate() + 1)
          return d.toLocaleDateString('en-CA')
        })()
        const startHHMM = toLocalHHMM(c.call_start, '08:00')
        const endHHMM = toLocalHHMM(c.call_end, defaultCallEndTime)
        const { callStartIso, callEndIso } = buildIsoFromDateAndTime(targetDate, startHHMM, endHHMM, defaultCallEndTime)
        return {
          show_id: showId,
          position_id: c.position_id ?? null,
          required_skill_id: c.required_skill_id ?? null,
          call_phase: c.call_phase || 'LOAD_IN',
          call_start: callStartIso,
          call_end: callEndIso,
          headcount_needed: Math.max(1, Number(c.headcount_needed) || 1),
          base_pay_rate: c.base_pay_rate ?? null,
          call_instructions: c.call_instructions ?? null,
          dispatch_status: 'published',
          current_wave_number: 1,
        }
      })

      const { data: insertedCalls, error } = await supabase
        .from('labor_calls')
        .insert(insertRows)
        .select('id')
      if (error) {
        setErrBanner(`Clone error: ${error.message}`)
        pushActionLog('Clone Failed', error.message, 'error')
        return
      }

      let copiedCrewCount = 0
      if (includeCrew && Array.isArray(insertedCalls) && insertedCalls.length === sourceCalls.length) {
        const nowIso = new Date().toISOString()
        const asgRows: Array<{ call_id: string | number; employee_id: string | number; status: string; offered_at: string }> = []
        sourceCalls.forEach((srcCall, idx) => {
          const dstCall = insertedCalls[idx]
          if (!dstCall) return
          const active = assignments.filter(
            (a) => String(a.call_id) === String(srcCall.id) && isActiveAssignmentStatus(a.status)
          )
          active.forEach((a) => {
            asgRows.push({
              call_id: dstCall.id,
              employee_id: a.employee_id,
              status: 'offered',
              offered_at: nowIso,
            })
          })
        })
        if (asgRows.length) {
          const { error: asgErr } = await supabase.from('call_assignments').insert(asgRows)
          if (asgErr) {
            setErrBanner(`Cloned calls, but crew copy failed: ${asgErr.message}`)
          } else {
            copiedCrewCount = asgRows.length
          }
        }
      }

      const summary = `Cloned ${insertRows.length} call${insertRows.length === 1 ? '' : 's'}${targetDateOverride ? ` to ${targetDateOverride}` : ' (+1 day)'}${copiedCrewCount ? ` with ${copiedCrewCount} crew offered` : ''}`
      pushActionLog('Cloned Calls', summary, 'success')
      appToast(summary)
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  async function cloneSingleOrGroup(row: DisplayDispatchRow) {
    await cloneCallsPayload(row._groupedCalls, null, false)
  }

  async function cloneDayQuick(dayStr: string) {
    const dayCalls = calls.filter((c) => toLocalDateKey(c.call_start) === dayStr)
    if (!dayCalls.length) return
    if (!(await appConfirm(`Clone ${dayCalls.length} call(s) from ${dayStr} forward by +1 day?`, 'Clone Day +1d', 'Clone'))) return
    await cloneCallsPayload(dayCalls, null, false)
  }

  async function handleAdvanceClone(opts: { sourceDay: string; targetDate: string; includeCrew: boolean }) {
    const dayCalls = calls.filter((c) => toLocalDateKey(c.call_start) === opts.sourceDay)
    if (!dayCalls.length) {
      setErrBanner(`No calls found on ${opts.sourceDay} to clone.`)
      return
    }
    await cloneCallsPayload(dayCalls, opts.targetDate, opts.includeCrew)
    setAdvCloneOpen(false)
  }

  async function deleteCallRow(row: DisplayDispatchRow) {
    const ids = row._groupedCallIds
    const msg =
      ids.length > 1
        ? `Delete all ${ids.length} grouped "${resolvePositionLabel(row)}" calls?`
        : `Delete "${resolvePositionLabel(row)}" call?`
    if (!(await appConfirm(msg, 'Delete Call', 'Delete'))) return
    setErrBanner(null)
    const { error } = await supabase.from('labor_calls').delete().in('id', ids)
    if (error) {
      setErrBanner(`Delete call error: ${error.message}`)
      pushActionLog('Delete Call Failed', error.message, 'error')
      return
    }
    pushActionLog('Deleted Call', `Removed ${ids.length} call(s) (${resolvePositionLabel(row)})`, 'warning')
    await load()
  }

  async function handleSaveCallTime(next: { date: string; startTime: string; endTime: string }) {
    if (!timeEditTarget) return
    setBusyAction('time-edit')
    setErrBanner(null)
    try {
      const { callStartIso, callEndIso, effectiveEndHHMM } = buildIsoFromDateAndTime(
        next.date,
        next.startTime,
        next.endTime,
        defaultCallEndTime
      )

      const { error: callErr } = await supabase
        .from('labor_calls')
        .update({ call_start: callStartIso, call_end: callEndIso })
        .in('id', timeEditTarget.callIds)

      if (callErr) {
        setErrBanner(`Call time update failed: ${callErr.message}`)
        pushActionLog('Call Time Error', callErr.message, 'error')
        return
      }

      const idSet = new Set(timeEditTarget.callIds)
      const affectedAssignments = assignments.filter(
        (a) => idSet.has(String(a.call_id)) && isActiveAssignmentStatus(a.status)
      )

      if (affectedAssignments.length > 0) {
        const tag = `[Reconfirm: Updated to ${next.date} ${next.startTime}-${effectiveEndHHMM}]`
        const results = await Promise.all(
          affectedAssignments.map((a) => {
            const nextNotes = [String(a.notes || '').trim(), tag].filter(Boolean).join(' ')
            return supabase
              .from('call_assignments')
              .update({
                needs_reconfirmation: true,
                reconfirmation_sent_at: null,
                notes: nextNotes,
              })
              .eq('id', a.id)
          })
        )
        const firstErr = results.find((r) => r.error)?.error
        if (firstErr) {
          setErrBanner(`Call updated, but reconfirmation flagging failed: ${firstErr.message}`)
          pushActionLog('Reconfirm Flag Error', firstErr.message, 'error')
        } else {
          pushActionLog(
            'Call Time Updated + Reconfirm Queued',
            `${timeEditTarget.label} moved to ${next.date} ${next.startTime}-${effectiveEndHHMM}; flagged ${affectedAssignments.length} assigned crew for reconfirmation.`,
            'warning'
          )
          appToast(`Updated call time & queued ${affectedAssignments.length} crew for reconfirmation`)
        }
      } else {
        pushActionLog(
          'Call Time Updated',
          `${timeEditTarget.label} moved to ${next.date} ${next.startTime}-${effectiveEndHHMM}`,
          'success'
        )
        appToast('Call time updated')
      }

      setTimeEditTarget(null)
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  async function sendBatchReconfirmations() {
    if (reconfirmQueue.length === 0) return
    setBusyAction('batch-notify')
    setErrBanner(null)
    try {
      const nowIso = new Date().toISOString()
      const notifRows: Array<{
        show_id: string
        call_id: string | number
        employee_id: string | number
        channel: 'push' | 'sms' | 'email'
        notification_type: 'time_change'
        recipient_address: string | null
        message_body: string
        delivery_status: 'sent'
      }> = reconfirmQueue.map((a) => {
        const w = crewMap.get(String(a.employee_id))
        const resolvedChannel =
          notifyChannel === 'auto'
            ? mapContactChannelToDbChannel(w ? resolvePreferredContactChannel(w).kind : 'PHONE_SMS')
            : notifyChannel
        const targetCall = callMap.get(String(a.call_id))
        const callDate = targetCall ? toLocalDateKey(targetCall.call_start) : ''
        const callStartDisp = targetCall ? formatTimeDisplay(targetCall.call_start, '08:00') : ''
        const callEndDisp = targetCall ? formatTimeDisplay(targetCall.call_end, defaultCallEndTime) : defaultCallEndTime
        const posLabel = resolvePositionLabel(targetCall)
        const recipient =
          resolvedChannel === 'email'
            ? (w?.email ? String(w.email) : null)
            : (w?.phone ? String(w.phone) : null)

        return {
          show_id: showId,
          call_id: a.call_id,
          employee_id: a.employee_id,
          channel: resolvedChannel,
          notification_type: 'time_change',
          recipient_address: recipient,
          message_body: `Call time updated for ${show?.project_name || 'Show'} (${posLabel}): ${callDate} ${callStartDisp}-${callEndDisp}. Please reconfirm.`,
          delivery_status: 'sent',
        }
      })

      const { data: insertedNotifs, error: notifErr } = await supabase
        .from('dispatch_notifications')
        .insert(notifRows)
        .select('id, show_id, call_id, employee_id, channel, notification_type, recipient_address, message_body, delivery_status, created_at, sent_by')

      if (notifErr) {
        setErrBanner(`Notification log insert failed: ${notifErr.message}`)
        pushActionLog('Batch Notify Error', notifErr.message, 'error')
        return
      }

      const asgIds = reconfirmQueue.map((a) => a.id)
      const { error: updErr } = await supabase
        .from('call_assignments')
        .update({ reconfirmation_sent_at: nowIso })
        .in('id', asgIds)

      if (updErr) {
        setErrBanner(`Sent notifications, but failed updating assignment flags: ${updErr.message}`)
        pushActionLog('Reconfirm Flag Update Error', updErr.message, 'error')
        return
      }

      const channelSummary =
        notifyChannel === 'auto' ? 'preferred channels (Web Push / SMS / Email)' : notifyChannel.toUpperCase()
      pushActionLog(
        'Batch Reconfirmation Sent',
        `Sent ${notifRows.length} reconfirmation notice${notifRows.length === 1 ? '' : 's'} via ${channelSummary}.`,
        'success'
      )
      appToast(`Sent ${notifRows.length} reconfirmation notice${notifRows.length === 1 ? '' : 's'}`)

      if (insertedNotifs?.length) {
        setNotifications((prev) => [...(insertedNotifs as DispatchNotificationRecord[]), ...prev])
      }
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  function toggleAfRow(rowKey: string) {
    setAfSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(rowKey)) next.delete(rowKey)
      else next.add(rowKey)
      return next
    })
  }

  async function runAutofillRows(targetRows: DisplayDispatchRow[]) {
    if (!targetRows.length) return
    setBusyAction('autofill')
    setErrBanner(null)
    try {
      const targetSkillIds = targetRows.map((row) => resolveSkillIdForCall(row))
      const pool = await ensureCandidatesForSkills(targetSkillIds)
      const poolCallById = new Map(pool.allShowCalls.map((c) => [String(c.id), c]))
      const pickedGlobally = new Set<string>()
      const pendingInserts: Array<{
        call_id: string | number
        employee_id: string
        status: string
        offered_at: string
        response_code?: number | null
        responded_at?: string | null
      }> = []
      const nowIso = new Date().toISOString()

      for (const row of targetRows) {
        const targetCalls = row._groupedCalls
        const activeCount = isConsolidatedGroup(row)
          ? row._activeAssignments.length
          : row._slotAsg.length
        const openSlots = Math.max(0, Number(row.headcount_needed || 1) - activeCount)
        if (openSlots <= 0) continue

        const picks = pickAutofillCandidates({
          targetCalls,
          requiredSkillId: resolveSkillIdForCall(row),
          neededCount: openSlots,
          crew: pool.crew,
          empSkills: pool.empSkills,
          assignments,
          allAssignments: pool.allAssignments,
          callById: poolCallById,
          blackouts: pool.blackouts,
          unavailabilities: pool.unavailabilities,
          defaultCallEndTime,
          alreadyPickedEmpIds: pickedGlobally,
        })

        if (!picks.length) continue
        const empIds = picks.map((p) => String(p.id))
        empIds.forEach((id) => pickedGlobally.add(id))

        const distributed = distributeAssignmentsToCalls(empIds, targetCalls, assignments)
        distributed.forEach((d) => {
          pendingInserts.push({
            call_id: d.call_id,
            employee_id: d.employee_id,
            status: afStatusMode,
            offered_at: nowIso,
            ...(afStatusMode === 'confirmed'
              ? { response_code: 1, responded_at: nowIso }
              : { response_code: null, responded_at: null }),
          })
        })
      }

      if (!pendingInserts.length) {
        appToast('No open slots or qualified available crew found for Autofill.')
        pushActionLog('Autofill Skipped', 'No open slots or qualified available crew matched.', 'warning')
        return
      }

      const { error } = await supabase
        .from('call_assignments')
        .upsert(pendingInserts, { onConflict: 'call_id,employee_id' })
      if (error) {
        setErrBanner(`Autofill error: ${error.message}`)
        pushActionLog('Autofill Error', error.message, 'error')
        return
      }

      setAfSelectedKeys(new Set())
      if (afStatusMode === 'confirmed') {
        void syncConfirmedAssignmentsToSteward({
          supabase,
          showId,
          showStartDate: show?.start_date,
          rateSheetId: cid,
          calls,
          assignments: [
            ...assignments,
            ...pendingInserts.map((p) => ({
              id: `af-${p.call_id}-${p.employee_id}`,
              call_id: p.call_id,
              employee_id: p.employee_id,
              status: 'confirmed',
            })),
          ],
          positions: posMap,
          overrides: posOverrides,
          levelRates,
        })
      }
      const summary = `Autofilled ${pendingInserts.length} qualified available crew as ${afStatusMode.toUpperCase()} across ${targetRows.length} row(s).`
      pushActionLog('Autofill Complete', summary, 'success')
      appToast(summary)
      await load()
    } finally {
      setBusyAction(null)
    }
  }

  function handleJumpToDay(dayStr: string) {
    startDayTransition(() => {
      setJumpDay(dayStr)
    })
    if (!dayStr) return
    const el = document.getElementById(`dispatch-day-${dayStr}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (!show) {
    return (
      <div className="space-y-3 text-xs text-white animate-pulse">
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 rounded bg-slate-700" />
              <div className="h-6 w-64 rounded bg-slate-700" />
            </div>
            <div className="flex gap-2">
              <div className="h-7 w-28 rounded bg-slate-800" />
              <div className="h-7 w-28 rounded bg-slate-800" />
              <div className="h-7 w-24 rounded bg-slate-800" />
            </div>
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="h-4 w-44 rounded bg-slate-800" />
            <div className="h-4 w-40 rounded bg-slate-800" />
            <div className="h-4 w-36 rounded bg-slate-800" />
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-8 w-full rounded bg-slate-800/70" />
          ))}
        </div>
      </div>
    )
  }

  const totalNeeded = calls.reduce((a, b) => a + (Number(b.headcount_needed) || 0), 0)
  const totalFilled = assignments.filter((a) => isActiveAssignmentStatus(a.status)).length
  const daysToRender = jumpDay ? [jumpDay] : (showDays.length ? showDays : ['UNSCHEDULED'])
  const selectedAfRows = displayRows.filter((r) => afSelectedKeys.has(r._rowKey))

  const handleUploadShowPdf = async (file: File) => {
    if (!show?.id) return
    if (!isPdfFile(file)) {
      setErrBanner('Only PDF files (.pdf) can be attached as show dispatch documents.')
      return
    }
    setErrBanner(null)
    setUploadingShowPdf(true)
    const up = await uploadShowPdfViaApi(supabase, show.id, file)
    setUploadingShowPdf(false)
    if (up.error || !up.path) {
      setErrBanner(up.error || 'PDF upload failed.')
      return
    }
    setShow((prev) =>
      prev ? { ...prev, pdf_storage_path: up.path, pdf_file_name: up.fileName } : prev
    )
    appToast(`Attached show PDF "${up.fileName}"`)
  }

  function renderActiveActionShelf() {
    return (
      <div id="active-action-shelf" className="border-t border-slate-800/80 pt-3 space-y-3">
        {/* Active Action Shelf Header & Filter Bar */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3 space-y-3 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Shelf Header */}
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-400 animate-pulse" />
              <span className="font-bold text-xs text-white">Active Notify / Action Shelf</span>
              {activeQueueItems.length > 0 ? (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-black text-slate-950">
                  {activeQueueItems.length} Pending
                </span>
              ) : (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  0 Pending
                </span>
              )}
            </div>

            {/* Collapse / Expand Toggle */}
            <button
              type="button"
              onClick={() => setActionShelfCollapsed((prev) => !prev)}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-700 hover:text-white transition"
            >
              {actionShelfCollapsed ? '+ Expand Shelf' : '− Collapse Shelf'}
            </button>
          </div>

          {!actionShelfCollapsed && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-2.5">
                {/* Left Filters matching Call Steward reference layout */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Date Dropdown */}
                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="font-semibold text-slate-400">Queue Day:</span>
                    <select
                      value={msgDateFilter}
                      onChange={(e) => setMsgDateFilter(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="">All Dates ({showDays.length || 1})</option>
                      {showDays.map((d, i) => (
                        <option key={d} value={d}>
                          Day {i + 1} &bull; {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Sort By Dropdown */}
                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <span className="font-semibold text-slate-400">Sort By:</span>
                    <select
                      value={msgSortBy}
                      onChange={(e) => setMsgSortBy(e.target.value as 'seniority' | 'lastName' | 'status')}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-amber-200 focus:border-amber-400 focus:outline-none font-semibold"
                    >
                      <option value="seniority">Seniority</option>
                      <option value="lastName">Last Name</option>
                      <option value="status">Status</option>
                    </select>
                  </label>

                  {/* Search Input with right-side icon */}
                  <div className="relative min-w-[240px]">
                    <input
                      type="text"
                      value={msgSearch}
                      onChange={(e) => setMsgSearch(e.target.value)}
                      placeholder="Filter by name or phone number"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-3 pr-9 py-1 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    {msgSearch ? (
                      <button
                        type="button"
                        onClick={() => setMsgSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        title="Clear search"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <Search className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    )}
                  </div>
                </div>

                {/* Right Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedQueueIds.size > 0) {
                        const selectedItems = activeQueueItems.filter((m) =>
                          selectedQueueIds.has(String(m.assignment.id))
                        )
                        const empIds = selectedItems.map((m) => String(m.assignment.employee_id))
                        openBatchNotify(null, empIds)
                      } else {
                        openBatchNotify(null)
                      }
                    }}
                    disabled={activeQueueItems.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow-md shadow-cyan-500/25 hover:bg-cyan-400 disabled:opacity-40 transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {selectedQueueIds.size > 0 ? `Batch Notify Selected (${selectedQueueIds.size})` : 'Batch Notify'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={openNotifyLogDrawer}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-slate-800 transition"
                  >
                    <BellRing className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Notify Log</span>
                    <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.2 font-mono text-[10px] text-cyan-300 font-bold">
                      {notifications.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={openNotifyLogDrawer}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-slate-800 transition"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    <span>Action Log</span>
                    <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 font-mono text-[10px] text-amber-300 font-bold">
                      {actionLog.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* Checkboxes & Batch Actions Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-slate-200 select-none">
                    <input
                      type="checkbox"
                      checked={
                        filteredMessageItems.length > 0 &&
                        filteredMessageItems.every((item) => selectedQueueIds.has(String(item.assignment.id)))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedQueueIds(
                            new Set(filteredMessageItems.map((m) => String(m.assignment.id)))
                          )
                        } else {
                          setSelectedQueueIds(new Set())
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                    />
                    <span>Select All ({filteredMessageItems.length})</span>
                  </label>

                  {selectedQueueIds.size > 0 && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => {
                        const itemsToConfirm = activeQueueItems.filter((item) =>
                          selectedQueueIds.has(String(item.assignment.id))
                        )
                        void handleConfirmQueueItems(itemsToConfirm)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 transition shadow-sm"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Confirm Selected ({selectedQueueIds.size})</span>
                    </button>
                  )}

                  {activeQueueItems.length > 0 && selectedQueueIds.size === 0 && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleConfirmQueueItems(activeQueueItems)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-900 transition disabled:opacity-40"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Confirm All Active ({activeQueueItems.length})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-slate-400 text-xs">
                  <span className="font-semibold text-slate-300">
                    Active Queue:
                  </span>
                  <span className="font-mono text-cyan-300 font-bold">
                    {activeQueueItems.length} requiring action
                  </span>
                  {filteredMessageItems.length !== activeQueueItems.length && (
                    <span className="text-[11px] text-slate-500">
                      (Showing {filteredMessageItems.length} of {activeQueueItems.length})
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {!actionShelfCollapsed && (
          <>
            {/* Empty State: No Crew Assigned Yet */}
            {allMessageItems.length === 0 && (
              <div className="rounded-xl border border-slate-700/80 bg-slate-900/50 p-4 text-center text-slate-300 shadow-md">
                <div className="flex items-center justify-center gap-2 font-bold text-xs text-slate-200">
                  <span>No crew assigned yet - assign crew to call slots below to queue notifications</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Once crew members are assigned or offered calls, pending notifications and confirmations will appear here.
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openNotifyLogDrawer}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>View Dispatch Action &amp; Notify Log</span>
                  </button>
                </div>
              </div>
            )}

            {/* Clean Confirmation Banner: Crew Assigned & 0 Pending */}
            {allMessageItems.length > 0 && activeQueueItems.length === 0 && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-center text-emerald-200 shadow-md">
                <div className="flex items-center justify-center gap-2 font-bold text-xs">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>All crew confirmed or resolved - no pending notifications</span>
                </div>
                <p className="mt-1 text-[11px] text-emerald-300/80">
                  Every assignment for this show is locked, confirmed, or reconfirmed.
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openNotifyLogDrawer}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-900/60 px-3 py-1 text-xs font-semibold text-emerald-100 hover:bg-emerald-800 transition"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>View Dispatch Action &amp; Notify Log</span>
                  </button>
                </div>
              </div>
            )}

            {/* Filter Empty State: Filter Matched Nothing */}
            {activeQueueItems.length > 0 && filteredMessageItems.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-800 bg-[#0F172A] p-6 text-center text-slate-400">
                <p className="text-xs">No pending crew match your search or filter criteria.</p>
                <button
                  type="button"
                  onClick={() => {
                    setMsgSearch('')
                    setMsgDateFilter('')
                  }}
                  className="mt-2 text-xs font-bold text-cyan-400 hover:underline"
                >
                  Clear search and filters
                </button>
              </div>
            )}

            {/* Day Grouped Tables */}
            {filteredMessageItems.length > 0 && (
              <div className="space-y-3">
                {messageDays.map((dayStr, dayIdx) => {
                  const dayItems = filteredMessageItems.filter((m) => m.dateKey === dayStr)
                  const dayAllSelected =
                    dayItems.length > 0 &&
                    dayItems.every((item) => selectedQueueIds.has(String(item.assignment.id)))

                  return (
                    <section
                      key={dayStr}
                      className="rounded-xl border border-slate-700 bg-[#0F172A] shadow-xl overflow-hidden"
                    >
                      {/* Day Group Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-800/80 px-3 py-2 text-xs">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={dayAllSelected}
                            onChange={(e) => {
                              setSelectedQueueIds((prev) => {
                                const next = new Set(prev)
                                dayItems.forEach((m) => {
                                  if (e.target.checked) next.add(String(m.assignment.id))
                                  else next.delete(String(m.assignment.id))
                                })
                                return next
                              })
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                            title="Select all on this day"
                          />
                          <span className="font-bold text-white">
                            Day {dayIdx + 1} &bull; {formatMessageDayHeader(dayStr)}
                          </span>
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                            {dayItems.length} requiring action
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleConfirmQueueItems(dayItems)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-emerald-600 disabled:opacity-40 transition"
                          >
                            <Check className="h-3 w-3" />
                            <span>Confirm All Day ({dayItems.length})</span>
                          </button>
                        </div>
                      </div>

                      {/* Day Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-200">
                          <thead className="border-b border-slate-800 bg-slate-900/90 text-[10px] font-bold uppercase text-slate-400">
                            <tr>
                              <th className="py-2 px-3 w-[45px]">Sel</th>
                              <th className="py-2 px-3">Date</th>
                              <th className="py-2 px-3">Time</th>
                              <th className="py-2 px-3">Position</th>
                              <th className="py-2 px-3">Employee</th>
                              <th className="py-2 px-3">Sen#</th>
                              <th className="py-2 px-3">Preferred Contact</th>
                              <th className="py-2 px-3">Current State</th>
                              <th className="py-2 px-3 text-right">Quick Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {dayItems.map((item) => {
                              const empIdStr = String(item.worker?.id || item.assignment.employee_id)
                              const isChecked = selectedQueueIds.has(String(item.assignment.id))
                              const needsReconfirm = isAssignmentNeedingReconfirmation(item.assignment)

                              return (
                                <tr
                                  key={String(item.assignment.id)}
                                  className={`transition hover:bg-slate-800/40 ${
                                    isChecked ? 'bg-cyan-950/20' : ''
                                  }`}
                                >
                                  {/* Row Checkbox */}
                                  <td className="py-2.5 px-3 w-[45px]">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        setSelectedQueueIds((prev) => {
                                          const next = new Set(prev)
                                          if (e.target.checked) {
                                            next.add(String(item.assignment.id))
                                          } else {
                                            next.delete(String(item.assignment.id))
                                          }
                                          return next
                                        })
                                      }}
                                      className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                                    />
                                  </td>

                                  {/* Date */}
                                  <td className="py-2.5 px-3 font-mono text-[11px] text-cyan-300 whitespace-nowrap">
                                    {formatMessageCellDate(item.dateKey)}
                                  </td>

                                  {/* Time */}
                                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                                    {item.startTime}&ndash;{item.endTime}
                                  </td>

                                  {/* Position */}
                                  <td className="py-2.5 px-3 font-semibold text-slate-200">
                                    {item.positionLabel}
                                  </td>

                                  {/* Employee */}
                                  <td className="py-2.5 px-3">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedEmpId(empIdStr)}
                                      className="font-bold text-white hover:text-cyan-300 hover:underline transition text-left"
                                    >
                                      {item.fullName}
                                    </button>
                                  </td>

                                  {/* Seniority */}
                                  <td className="py-2.5 px-3 font-mono text-amber-400 font-bold">
                                    {item.senNumber !== null ? `#${item.senNumber}` : '—'}
                                  </td>

                                  {/* Contact Pill */}
                                  <td className="py-2.5 px-3">
                                    <div className="flex flex-col gap-0.5">
                                      <span
                                        className={`inline-flex items-center gap-1 w-fit rounded-full border px-2 py-0.5 text-[9px] font-bold ${item.channelBadgeClass}`}
                                      >
                                        {item.channelKind === 'WEB_PUSH' ? (
                                          <Sparkles className="h-2.5 w-2.5 text-cyan-400" />
                                        ) : item.channelKind === 'EMAIL' ? (
                                          <Mail className="h-2.5 w-2.5 text-indigo-400" />
                                        ) : (
                                          <Phone className="h-2.5 w-2.5 text-teal-400" />
                                        )}
                                        <span>{item.channelLabel}</span>
                                      </span>
                                      {(item.phone || item.email) && (
                                        <span className="font-mono text-[10px] text-slate-400">
                                          {item.phone || item.email}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  {/* Current State Badge */}
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    {needsReconfirm ? (
                                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/80 px-2 py-0.5 font-bold text-amber-300">
                                        <AlertTriangle className="h-3 w-3 text-amber-400" />
                                        <span>Reconfirm Needed</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-400 text-slate-950 px-2 py-0.5 font-bold shadow-sm">
                                        <Clock className="h-3 w-3 text-slate-950" />
                                        <span>Pend</span>
                                      </span>
                                    )}
                                  </td>

                                  {/* Quick Action Buttons */}
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => void handleConfirmQueueItems([item])}
                                        title="Confirm this technician and sync to Steward Grid"
                                        className="rounded border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900 transition flex items-center gap-1 disabled:opacity-40"
                                      >
                                        <Check className="h-3 w-3 text-emerald-400" />
                                        <span>C</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => void setAsgStatus(item.assignment, 'passed')}
                                        title="Mark crew as passed (removes from active shelf)"
                                        className="rounded border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 transition disabled:opacity-40"
                                      >
                                        Pass
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => void setAsgStatus(item.assignment, 'declined')}
                                        title="Mark crew as declined (removes from active shelf)"
                                        className="rounded border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30 transition disabled:opacity-40"
                                      >
                                        Decline
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => void clearAssignment(item.assignment)}
                                        title="Clear assignment (sets to Pending / Offered)"
                                        className="rounded border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900/60 transition disabled:opacity-40"
                                      >
                                        Clear
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyAction !== null}
                                        onClick={() => void removeAssignmentCompletely(item.assignment)}
                                        title="Clear employee from this call"
                                        className="rounded border border-rose-500/40 bg-rose-950/60 px-2 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-900 transition disabled:opacity-40 flex items-center gap-0.5"
                                      >
                                        
                                        <span>Clear</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openBatchNotify(item.assignment)}
                                        title="Send direct notification to this technician"
                                        className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900 transition flex items-center gap-1"
                                      >
                                        <Send className="h-2.5 w-2.5 text-cyan-400" />
                                        <span>Notify</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3 text-xs text-white">
      {isDayPending && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-lg border border-cyan-500/60 bg-slate-900/95 px-3.5 py-2 text-xs font-bold text-cyan-200 shadow-xl backdrop-blur">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
          <span>Rendering {calls.length} calls...</span>
        </div>
      )}
      <input
        ref={showPdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null
          e.target.value = ''
          if (f) void handleUploadShowPdf(f)
        }}
      />

      {/* Top Sub-Nav Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-lg">
        <div className="flex flex-nowrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMainTab('calls')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              mainTab === 'calls'
                ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30'
                : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Calls</span>
            <span
              className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                mainTab === 'calls'
                  ? 'bg-slate-950/20 text-slate-950 font-black'
                  : 'bg-slate-900 text-slate-300'
              }`}
            >
              {totalFilled}/{totalNeeded}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('calls')
              setActionShelfCollapsed(false)
              setTimeout(() => {
                document.getElementById('active-action-shelf')?.scrollIntoView({ behavior: 'smooth' })
              }, 50)
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              mainTab === 'calls' && !actionShelfCollapsed && activeQueueItems.length > 0
                ? 'bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/30'
                : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <BellRing className="h-4 w-4" />
            <span>Active Action Shelf</span>
            <span
              className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold ${
                mainTab === 'calls' && !actionShelfCollapsed && activeQueueItems.length > 0
                  ? 'bg-slate-950/20 text-slate-950'
                  : 'bg-slate-900 text-slate-300'
              }`}
            >
              {activeQueueItems.length}
            </span>
            {activeQueueItems.length > 0 && (
              <span
                className="rounded-full bg-amber-400 px-1.5 py-0.2 font-mono text-[10px] font-black text-slate-950"
                title={`${activeQueueItems.length} crew requiring action or reconfirmation`}
              >
                {activeQueueItems.length} pending
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMainTab('details')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              mainTab === 'details'
                ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30'
                : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <Info className="h-4 w-4" />
            <span>Job Details</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/steward/${showId}`}
            prefetch={true}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/80 bg-cyan-950/90 px-3 py-1.5 text-xs font-bold text-cyan-200 shadow-md shadow-cyan-950/50 hover:border-cyan-300 hover:bg-cyan-900 hover:text-white transition"
            title="Open Steward Grid to enter end times, meal penalties, and reconcile payroll hours"
          >
            <span>Open Steward Grid</span>
            <ArrowRight className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
          </Link>
        </div>
      </div>

      {/* Header + CallSteward Dispatch Toolbar */}
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-amber-400">
              <span>Job #{show.job_number || '-'} &bull; {show.status || 'OPEN'}</span>
              <ShowPresenceBadges showId={showId} view="dispatch" />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold">{show.project_name}</h1>
              {show.pdf_storage_path && (
                <a
                  href={getShowPdfHref(show.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Open stored Show / Call Sheet PDF (${show.pdf_file_name || 'call-sheet.pdf'}) in new tab`}
                  className="inline-flex items-center gap-1 rounded-full border border-cyan-400/60 bg-cyan-950/75 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900 hover:underline"
                >
                  <FileText className="h-3 w-3 text-amber-300" />
                  <span>{show.pdf_file_name || 'Call Sheet PDF'}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
              <button
                type="button"
                disabled={uploadingShowPdf}
                onClick={() => showPdfInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50"
              >
                <FileText className="h-3 w-3" />
                <span>
                  {uploadingShowPdf
                    ? 'Uploading PDF...'
                    : show.pdf_storage_path
                      ? 'Replace PDF'
                      : '+ Attach PDF'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {mainTab === 'calls' && (
              <>
                <div className="inline-flex h-8 items-center rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFillMode('INDIVIDUAL')
                      setAfSelectedKeys(new Set())
                    }}
                    className={`h-7 whitespace-nowrap rounded-md px-2.5 font-semibold transition ${
                      fillMode === 'INDIVIDUAL' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Individual
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFillMode('GROUPED')
                      setAfSelectedKeys(new Set())
                    }}
                    className={`h-7 whitespace-nowrap rounded-md px-2.5 font-semibold transition ${
                      fillMode === 'GROUPED' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Bulk
                  </button>
                </div>

                <div className="inline-flex h-8 items-center rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => setGroupMode('DATE')}
                    className={`h-7 whitespace-nowrap rounded-md px-2.5 font-semibold transition ${
                      groupMode === 'DATE' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    By Time
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupMode('POSITION')}
                    className={`h-7 whitespace-nowrap rounded-md px-2.5 font-semibold transition ${
                      groupMode === 'POSITION' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    By Position
                  </button>
                </div>

                {showDays.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdvCloneDefaultDay(showDays[showDays.length - 1] || showDays[0])
                      setAdvCloneOpen(true)
                    }}
                    className="inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition"
                  >
                    <Copy className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                    <span>Advance Clone</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={openNotifyLogDrawer}
              className="inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition"
            >
              <History className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span>Logs</span>
              <span className="rounded-full bg-slate-800 px-1.5 py-0.2 font-mono text-[10px] text-cyan-300">
                {notifications.length + actionLog.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPhoneSheetOpen(true)}
              title="Open Phone Sheet roster and printable Sign-In Sheet"
              className="inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition"
            >
              <Phone className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Phone / Sign-In</span>
            </button>

            {(() => {
              const governingCbaId =
                show.master_contract_id || dispatchRateSheet?.parent_contract_id || null
              const canShowDispatchCba =
                Boolean(governingCbaId) &&
                cbaAccess.loaded &&
                cbaAccess.canViewAnyCba &&
                cbaAccess.canAccessContract(governingCbaId)
              if (!canShowDispatchCba) return null
              return (
                <button
                  type="button"
                  onClick={() => setCbaDrawerOpen(true)}
                  title="Ask a typed or spoken question about this show's governing Master CBA before dispatching crew"
                  className="inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-slate-900/90 px-2.5 font-semibold text-cyan-300 hover:bg-slate-800 hover:text-white transition"
                >
                  <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Ask CBA</span>
                </button>
              )
            })()}

            <button
              type="button"
              disabled={busyAction !== null || totalAssignedCount === 0}
              onClick={handleConfirmAllAssigned}
              title="Confirm all assigned and offered crew on this show in one click and sync start times & pay rates to the Steward Grid"
              className={`inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                unconfirmedAssignedCount > 0
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-sm shadow-emerald-500/20'
                  : 'border border-emerald-500/40 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/70'
              }`}
            >
              <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${unconfirmedAssignedCount > 0 ? 'text-slate-950' : 'text-emerald-400'}`} />
              <span>
                {busyAction === 'confirm-all'
                  ? 'Confirming...'
                  : unconfirmedAssignedCount > 0
                    ? `Confirm All (${unconfirmedAssignedCount})`
                    : 'Confirm All'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAddingCall(!addingCall)}
              className="inline-flex h-8 whitespace-nowrap items-center rounded-lg bg-emerald-500 px-3 font-bold text-slate-950 hover:bg-emerald-400 transition"
            >
              + Add Calls
            </button>

            <Link
              href={`/jobs/${showId}/edit`}
              className="inline-flex h-8 whitespace-nowrap items-center rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 font-semibold text-slate-200 hover:bg-slate-800 hover:text-white transition"
              title="Edit show details, Master CBA, or Rate Sheet"
            >
              Edit Job
            </Link>

            <Link
              href={`/steward/${showId}`}
              prefetch={true}
              className="inline-flex h-8 whitespace-nowrap items-center gap-1.5 rounded-lg border border-cyan-500/60 bg-cyan-950/80 px-2.5 font-semibold text-cyan-200 hover:bg-cyan-900 hover:text-white transition"
              title="Open Steward Grid to enter end times, meal penalties, and reconcile payroll hours"
            >
              <span>Steward Grid</span>
              <ArrowRight className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Call Steward Dispatch Show Summary Strip & Top-Right Controls Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 shadow-inner">
          {/* Show Summary Strip */}
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold">Steward:</span>
              <strong className="text-amber-300 font-bold">{derivedStewardName || 'Unassigned'}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold">Employer:</span>
              <strong className="text-cyan-200 font-bold">{employer?.legal_name || '—'}</strong>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold">Venue:</span>
              {venue || show.venue_id ? (
                <button
                  type="button"
                  onClick={() => setVenueEditOpen(true)}
                  title="Click to edit venue details"
                  className="inline-flex items-center gap-1 font-bold text-white hover:text-amber-300 hover:underline transition"
                >
                  <span>{venue?.venue_name || 'Edit Venue'}</span>
                  <Pencil className="h-3 w-3 text-amber-300" />
                </button>
              ) : (
                <strong className="text-slate-400">—</strong>
              )}
              {venue && (
                <button
                  type="button"
                  onClick={() => setShowVenueMap((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${
                    showVenueMap
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-cyan-500/40 bg-slate-900 text-cyan-200 hover:bg-slate-800'
                  }`}
                >
                  <MapPin className="h-3 w-3" />
                  {showVenueMap ? 'Hide Map' : 'Venue Map'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold">HTS:</span>
              <span
                className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold ${
                  hasHts
                    ? 'border border-emerald-500/50 bg-emerald-950/70 text-emerald-300'
                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {hasHts ? 'Yes' : 'No'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold">Filled:</span>
              <strong className={totalFilled >= totalNeeded && totalNeeded > 0 ? 'text-emerald-400 font-mono font-bold' : 'text-amber-400 font-mono font-bold'}>
                {totalFilled} / {totalNeeded}
              </strong>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-semibold font-mono text-[11px]">Default End:</span>
              <strong className="text-slate-200 font-mono text-[11px]">{defaultCallEndTime}</strong>
            </div>
            {(() => {
              const missingRateCalls = calls.filter(
                (r) => !r.cancelled_at && !(Number(r.base_pay_rate) > 0)
              ).length
              if (!dispatchRateSheet) {
                return (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-950/80 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    &#9888; No Rate Sheet Attached
                  </span>
                )
              }
              if (missingRateCalls > 0) {
                return (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-950/80 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    &#9888; {missingRateCalls} {missingRateCalls === 1 ? 'call' : 'calls'} missing rate
                  </span>
                )
              }
              return null
            })()}
          </div>

          {/* Top-Right Dispatch Controls */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <DispatchTimers resetKey={timerResetKey} />

            {/* Select Autofill Metric */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-300 font-semibold whitespace-nowrap">Autofill Metric:</span>
              <select
                value={autofillMetric}
                onChange={(e) => setAutofillMetric(e.target.value as 'seniority' | 'low_hours' | 'participation' | 'continuity')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-amber-300 font-bold focus:border-amber-400 focus:outline-none"
              >
                <option value="seniority">Seniority</option>
                <option value="low_hours">Low Hours</option>
                <option value="participation">Participation %</option>
                <option value="continuity">Continuity</option>
              </select>
            </div>

            {/* Autofill On/Off Toggle Switch */}
            <div className="flex items-center gap-1.5 pl-1 border-l border-slate-700">
              <span className="text-[11px] text-slate-300 font-semibold">Autofill:</span>
              <button
                type="button"
                onClick={() => setAutofillEnabled((prev) => !prev)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  autofillEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                }`}
                role="switch"
                aria-checked={autofillEnabled}
                title={autofillEnabled ? 'Autofill is ON (Click to disable)' : 'Autofill is OFF (Click to enable)'}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                    autofillEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
              <span className={`text-[10px] font-bold uppercase ${autofillEnabled ? 'text-cyan-400' : 'text-slate-400'}`}>
                {autofillEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>
        </div>

        {showVenueMap && venue && (
          <div className="border-t border-slate-800 pt-2.5">
            <VenueMapCard compact venue={venue} onEditVenue={() => setVenueEditOpen(true)} />
          </div>
        )}
        <ShowPipelineBar
          showId={showId}
          stage={typeof show.pipeline_stage === 'string' ? show.pipeline_stage : 'dispatched'}
          onStageChanged={(nextStage) => {
            setShow((prev) => (prev ? { ...prev, pipeline_stage: nextStage } : prev))
            pushActionLog('Pipeline Updated', `Moved show pipeline stage to ${nextStage}`, 'info')
          }}
        />

        {/* Calls-specific Jump to Day + Autofill Toolbar */}
        {mainTab === 'calls' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/60 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Jump to Day */}
              {showDays.length > 0 && (
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <span>View Day:</span>
                  <select
                    value={jumpDay}
                    onChange={(e) => { setDidAutoSelectDay(true); handleJumpToDay(e.target.value) }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-cyan-200"
                  >
                    <option value="">All ({showDays.length} days)</option>
                    {showDays.map((d, i) => (
                      <option key={d} value={d}>
                        Day {i + 1} • {d}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* AF (Autofill) Batch Action */}
            {selectedAfRows.length > 0 && (
              <div className="flex items-center gap-1.5 rounded border border-emerald-500/50 bg-emerald-950/50 px-2 py-1">
                <select
                  value={afStatusMode}
                  onChange={(e) => setAfStatusMode(e.target.value as 'offered' | 'confirmed')}
                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white"
                >
                  <option value="offered">AF as Offered</option>
                  <option value="confirmed">AF as Confirmed</option>
                </select>
                <button
                  type="button"
                  disabled={busyAction !== null || !autofillEnabled}
                  onClick={() => runAutofillRows(selectedAfRows)}
                  title={!autofillEnabled ? 'Autofill is turned OFF in Dispatch Controls' : 'Autofill selected open slots'}
                  className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  {busyAction === 'autofill'
                    ? 'Autofilling...'
                    : !autofillEnabled
                      ? `Autofill OFF (${selectedAfRows.length})`
                      : `Autofill Selected (${selectedAfRows.length})`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ACTIVE NOTIFY / ACTION SHELF PANEL */}
        {/* Directly beneath "Jump to Day" dropdown bar and at bottom of top dispatch control box, immediately above the labor calls list */}
        {mainTab === 'calls' && renderActiveActionShelf()}
      </div>

      {/* Inline Error Banner */}
      {errBanner && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/60 bg-rose-950/70 px-3.5 py-2 text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{errBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrBanner(null)}
            className="rounded bg-rose-900/70 px-2 py-0.5 text-[10px] font-bold hover:bg-rose-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* CALLS TAB CONTENT */}
      {mainTab === 'calls' && (
        <>
          {/* Automatic Reconfirmation Queue & One-Click Batch Notify Bar */}
          {(reconfirmQueue.length > 0 || reconfirmSentQueue.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/60 bg-amber-950/40 px-4 py-2.5 shadow-lg">
          <div className="flex flex-wrap items-center gap-2.5">
            <BellRing className="h-4 w-4 shrink-0 text-amber-400 animate-pulse" />
            <div>
              <div className="font-bold text-amber-200">
                Call-Time Update Reconfirmation Queue
              </div>
              <div className="text-[11px] text-amber-100/80">
                <strong>{reconfirmQueue.length}</strong> crew need updated call notice
                {reconfirmSentQueue.length > 0 && (
                  <>
                    {' '}&bull; <strong>{reconfirmSentQueue.length}</strong> notice
                    {reconfirmSentQueue.length === 1 ? '' : 's'} sent awaiting reply
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={notifyChannel}
              onChange={(e) => setNotifyChannel(e.target.value as 'auto' | 'push' | 'sms' | 'email')}
              className="rounded border border-amber-500/50 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-amber-100"
            >
              <option value="auto">Auto (Preferred Channel)</option>
              <option value="push">Instant Work Call Web Push</option>
              <option value="sms">Phone / SMS</option>
              <option value="email">Email</option>
            </select>

            <button
              type="button"
              disabled={reconfirmQueue.length === 0 || busyAction !== null}
              onClick={sendBatchReconfirmations}
              className="inline-flex items-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {busyAction === 'batch-notify'
                ? 'Sending...'
                : `Send Reconfirmation (${reconfirmQueue.length})`}
            </button>

            <button
              type="button"
              onClick={openNotifyLogDrawer}
              className="rounded border border-amber-500/40 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-slate-800"
            >
              View Log
            </button>
          </div>
        </div>
      )}

      {addingCall && (
        <QuickCallBuilder
          showId={showId}
          contractId={cid}
          defaultDate={show.start_date}
          defaultCallEndTime={defaultCallEndTime}
          skills={skills}
          positions={positions}
          levelRates={levelRates}
          overrides={posOverrides}
          onClose={() => setAddingCall(false)}
          onCreated={() => {
            setAddingCall(false)
            pushActionLog('Added Calls', 'Created new call line(s) via Quick Call Builder', 'success')
            void load()
          }}
        />
      )}

      {/* Day Sections */}
      <div className="space-y-4">
        {daysToRender.map((dayStr, dayIdx) => {
          const dayRows =
            dayStr === 'UNSCHEDULED'
              ? displayRows
              : displayRows.filter((r) => r._dayKey === dayStr)
          const dayLabel =
            dayStr === 'UNSCHEDULED'
              ? 'Unscheduled'
              : new Date(`${dayStr}T12:00:00`).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })

          const dayOpenRows = dayRows.filter((r) => {
            const active = isConsolidatedGroup(r) ? r._activeAssignments.length : r._slotAsg.length
            return active < Number(r.headcount_needed || 1)
          })
          const allDayOpenChecked =
            dayOpenRows.length > 0 && dayOpenRows.every((r) => afSelectedKeys.has(r._rowKey))

          return (
            <section
              key={dayStr}
              id={`dispatch-day-${dayStr}`}
              className="scroll-mt-4 rounded-lg border border-slate-700 bg-[#0F172A] shadow-lg"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-cyan-500 px-2 py-0.5 font-mono font-bold text-slate-950">
                    Day {dayIdx + 1}
                  </span>
                  <span className="font-bold text-white">{dayLabel}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    ({dayRows.length} {fillMode === 'GROUPED' ? 'group' : 'slot'}
                    {dayRows.length === 1 ? '' : 's'})
                  </span>
                </div>

                {dayStr !== 'UNSCHEDULED' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => cloneDayQuick(dayStr)}
                      className="rounded bg-indigo-600 px-2.5 py-1 font-bold text-white hover:bg-indigo-500 disabled:opacity-40"
                    >
                      Clone Day +1d
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdvCloneDefaultDay(dayStr)
                        setAdvCloneOpen(true)
                      }}
                      className="rounded border border-indigo-500/50 bg-slate-900 px-2 py-1 font-semibold text-indigo-200 hover:bg-indigo-950"
                    >
                      Advance...
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-900/60 text-slate-400">
                    <tr>
                      <th className="w-10 p-2 text-center" title="Select open calls for Autofill (AF)">
                        <label className="inline-flex cursor-pointer items-center gap-1">
                          <input
                            type="checkbox"
                            checked={allDayOpenChecked}
                            disabled={dayOpenRows.length === 0}
                            onChange={(e) => {
                              setAfSelectedKeys((prev) => {
                                const next = new Set(prev)
                                dayOpenRows.forEach((r) => {
                                  if (e.target.checked) next.add(r._rowKey)
                                  else next.delete(r._rowKey)
                                })
                                return next
                              })
                            }}
                          />
                          <span className="text-[10px] font-bold text-cyan-300">AF</span>
                        </label>
                      </th>
                      <th className="p-2">Start / End</th>
                      <th className="p-2">Position</th>
                      <th className="p-2">Employee</th>
                      <th className="p-2">Filled / Needed</th>
                      <th className="p-2">Notes</th>
                      <th className="p-2">Assign</th>
                      <th className="p-2 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-800">
                    {dayRows.map((c) => {
                      const pos = posMap.get(Number(c.position_id))
                      const skName = resolvePositionLabel(c)
                      const ovr = posOverrides.find(
                        (o) => Number(o.position_id) === Number(c.position_id)
                      )
                      const resolvedPay = resolveCallLinePay({
                        position: pos || null,
                        override: ovr || null,
                        levelRates,
                        rateSheetId: cid || null,
                        manualLevelOverride: c.resolved_level ?? null,
                      })
                      const lvl = resolvedPay.levelNumber
                      const rate =
                        resolvedPay.basePayRate > 0
                          ? resolvedPay.basePayRate
                          : Number(c.base_pay_rate ?? 0)
                      const showCallRate = resolvedPay.showCallRate
                      const cAsg = isConsolidatedGroup(c) ? c._activeAssignments : c._slotAsg
                      const neededCount = Math.max(1, Number(c.headcount_needed) || 1)
                      const activeCount = cAsg.length
                      const confirmedCount = cAsg.filter((a) =>
                        ['CONFIRMED', 'ACCEPTED'].includes(String(a.status || '').toUpperCase())
                      ).length
                      const pctFilled = Math.min(100, Math.round((activeCount / neededCount) * 100))
                      const isOpenForAf = activeCount < neededCount
                      const isAfChecked = afSelectedKeys.has(c._rowKey)
                      const isLocked =
                        fillMode === 'INDIVIDUAL'
                          ? confirmedCount > 0
                          : confirmedCount >= neededCount

                      return (
                        <tr key={c._rowKey} className="hover:bg-slate-900/70">
                          {/* AF Checkbox */}
                          <td className="py-1 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={isAfChecked}
                              disabled={!isOpenForAf}
                              title={
                                isOpenForAf
                                  ? 'Include in Autofill (AF) batch'
                                  : 'Row is already filled'
                              }
                              onChange={() => toggleAfRow(c._rowKey)}
                            />
                          </td>

                          {/* Start / End + Edit Time Trigger */}
                          <td className="py-1 px-2 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <div className="font-mono">
                                <span className="font-semibold text-amber-300">
                                  {formatTimeDisplay(c.call_start, '08:00')}
                                </span>
                                <span className="mx-1 text-slate-500">-</span>
                                <span className="text-slate-300">
                                  {formatTimeDisplay(c.call_end, defaultCallEndTime)}
                                </span>
                              </div>
                              <button
                                type="button"
                                title="Edit call date/start/end time (auto-flags assigned crew for reconfirmation)"
                                onClick={() =>
                                  setTimeEditTarget({
                                    label: `${skName}${c._groupedCallIds.length > 1 ? ` (${c._groupedCallIds.length} grouped calls)` : ''}`,
                                    callIds: c._groupedCallIds,
                                    callStart: c.call_start,
                                    callEnd: c.call_end,
                                    assignedCrewCount: cAsg.length,
                                  })
                                }
                                className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:border-cyan-400 hover:text-cyan-300"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </div>
                          </td>

                          {/* Position */}
                          <td className="py-1 px-2 font-bold text-white">
                            <div className="flex flex-nowrap items-center gap-1.5">
                              <select
                                aria-label={`Change position for ${skName}`}
                                title="Change Call Position"
                                value={c.position_id != null ? Number(c.position_id) : ''}
                                disabled={busyAction !== null || changingPosRowKey === c._rowKey}
                                onChange={(e) => {
                                  const val = Number(e.target.value)
                                  if (val > 0) {
                                    void handleCallPositionChange(c, val)
                                  }
                                }}
                                className="min-w-0 flex-1 max-w-[165px] truncate rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-semibold text-white [color-scheme:dark] hover:border-slate-500 focus:border-cyan-400 focus:outline-none transition disabled:opacity-50"
                              >
                                {(!c.position_id || !posMap.has(Number(c.position_id))) && (
                                  <option value="" disabled>
                                    {skName || 'Select Position'}
                                  </option>
                                )}
                                {c.position_id != null &&
                                  !activePositions.some((p) => Number(p.id) === Number(c.position_id)) && (
                                    <option value={Number(c.position_id)}>
                                      {posMap.get(Number(c.position_id))?.position_title ||
                                        c.archived_position_title ||
                                        skName}
                                    </option>
                                  )}
                                {activePositions.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.position_title}
                                  </option>
                                ))}
                              </select>
                              {!isConsolidatedGroup(c) && c._slotLabel && (
                                <span className="shrink-0 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                  {c._slotLabel}
                                </span>
                              )}
                              {isConsolidatedGroup(c) && c._groupedCallIds.length > 1 && (
                                <span className="rounded border border-indigo-500/40 bg-indigo-950/70 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                                  {c._groupedCallIds.length} calls
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Assigned Employees */}
                          <td className="py-1 px-2">
                            {cAsg.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {cAsg.map((a) => {
                                  const w = crewMap.get(String(a.employee_id))
                                  const st = String(a.status || 'OFFERED').toUpperCase()
                                  const isConfirmed = isConfirmedStatus(a.status)
                                  const needsReconf = isAssignmentNeedingReconfirmation(a)
                                  const reconfSent = isAssignmentReconfirmSent(a)
                                  return (
                                    <span
                                      key={String(a.id)}
                                      className={`inline-flex flex-nowrap items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 ${
                                        needsReconf
                                          ? 'border-amber-500/80 bg-amber-950/50'
                                          : reconfSent
                                            ? 'border-cyan-500/60 bg-cyan-950/40'
                                            : isConfirmed
                                              ? 'border-emerald-600/60 bg-emerald-950/30'
                                              : 'border-slate-700 bg-slate-900'
                                      }`}
                                    >
                                      <span title="Union Seniority Rank (#Sen)" className="cursor-help font-mono text-[10px] text-amber-400">
                                        #{w?.sen_number ?? '-'}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedEmpId(String(a.employee_id))}
                                        title="View / Edit Employee"
                                        className="font-semibold text-white underline-offset-2 transition hover:text-cyan-300 hover:underline focus:outline-none focus:underline"
                                      >
                                        {w ? `${w.last_name}, ${w.first_name}` : 'Tech'}
                                      </button>
                                      {isConfirmed ? (
                                        <button
                                          type="button"
                                          onClick={() => setAsgStatus(a, 'offered')}
                                          title="Confirmed & synced to Steward Grid — click to set back to Pending / Offered"
                                          className="inline-flex items-center gap-0.5 rounded bg-emerald-500 hover:bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-bold transition shadow-sm"
                                        >
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          <span>Conf</span>
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setAsgStatus(a, 'confirmed')}
                                          title="Pending / Offered — click to instantly Confirm and sync to Steward Grid"
                                          className="inline-flex items-center gap-0.5 rounded bg-amber-400 hover:bg-emerald-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-bold transition shadow-sm"
                                        >
                                          <Clock className="h-2.5 w-2.5" />
                                          <span>Pend</span>
                                        </button>
                                      )}
                                      {needsReconf && (
                                        <span
                                          title={String(a.notes || 'Call time updated — needs reconfirmation')}
                                          className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 border border-amber-400/60 px-1 py-0.5 text-[9px] font-bold text-amber-200"
                                        >
                                          <Clock className="h-2.5 w-2.5" />
                                          Reconfirm
                                        </span>
                                      )}
                                      {reconfSent && (
                                        <span
                                          title="Reconfirmation notice sent — awaiting crew confirmation"
                                          className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 border border-cyan-400/60 px-1 py-0.5 text-[9px] font-bold text-cyan-200"
                                        >
                                          Notice Sent
                                        </span>
                                      )}
                                      {(needsReconf || reconfSent) && (
                                        <button
                                          type="button"
                                          onClick={() => markReconfirmed(a)}
                                          title="Mark crew member as reconfirmed on updated time"
                                          className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1 py-0.5 text-[9px] font-bold text-white hover:bg-emerald-600"
                                        >
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          OK
                                        </button>
                                      )}
                                      {!isConfirmed && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => setAsgStatus(a, 'confirmed')}
                                            title="Confirm Call and sync to Steward Grid"
                                            className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1 py-0.5 text-[9px] font-bold text-white hover:bg-emerald-600 shadow-sm"
                                          >
                                            <CheckCircle2 className="h-2.5 w-2.5" />
                                            <span>C</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setAsgStatus(a, 'passed')}
                                            title="Pass Call (stays open for other calls)"
                                            className="rounded bg-slate-700 px-1 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-slate-600"
                                          >
                                            Pass
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setAsgStatus(a, 'declined')}
                                            title="Decline Call"
                                            className="rounded bg-rose-900/80 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-800"
                                          >
                                            Decline
                                          </button>
                                        </>
                                      )}
                                      <button type="button" onClick={() => openBatchNotify(a)} title="Send Message / Work Call Notice" className="ml-0.5 inline-flex items-center rounded border border-cyan-500/60 bg-cyan-950/50 px-1 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-900/70 transition"><MessageSquare className="h-2.5 w-2.5" /></button>
                                      <button
                                        type="button"
                                        onClick={() => removeAssignmentCompletely(a)}
                                        title="Clear employee from this call"
                                        className="ml-0.5 inline-flex items-center gap-0.5 rounded border border-rose-500/60 bg-slate-950 px-1 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-950 transition"
                                      >
                                        
                                        <span>Clear</span>
                                      </button>
                                    </span>
                                  )
                                })}
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>



                          {/* Headcount Progress (filled / needed) */}
                          <td className="py-1 px-2">
                            <div className="flex flex-col gap-1 min-w-[68px]">
                              <span
                                className={`inline-block w-fit rounded px-2 py-0.5 font-mono font-bold ${
                                  activeCount >= neededCount
                                    ? 'bg-emerald-500 text-slate-950'
                                    : activeCount > 0
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'bg-amber-600/30 text-amber-300'
                                }`}
                              >
                                {activeCount}/{neededCount}
                              </span>
                              {fillMode === 'GROUPED' && (
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                                  <div
                                    className={`h-full transition-all ${
                                      activeCount >= neededCount ? 'bg-emerald-400' : 'bg-amber-400'
                                    }`}
                                    style={{ width: `${pctFilled}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Notes */}
                          <td
                            className="p-2 max-w-[160px] truncate text-slate-400"
                            title={String(c.call_instructions || '')}
                          >
                            {c.call_instructions || '-'}
                          </td>

                          {/* Assign / Bulk Assign */}
                          <td className="py-1 px-2 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isLocked}
                                onClick={() => openAssignDrawerForRow(c)}
                                className="rounded bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                              >
                                {isLocked ? (confirmedCount >= neededCount ? 'Confirmed' : 'Pending') : fillMode === 'GROUPED' ? '+ Bulk' : '+ Assign'}
                              </button>
                              {isOpenForAf && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  title="Autofill open slots with top qualified Available crew"
                                  onClick={() => runAutofillRows([c])}
                                  className="rounded border border-cyan-500/50 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-950 disabled:opacity-40"
                                >
                                  AF
                                </button>
                              )}
                              {cAsg.length > 0 && cAsg.some((a) => isUnconfirmedAssigned(a)) && (
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  title="Instant Confirm all assigned crew on this call and sync to Steward Grid"
                                  onClick={() => handleConfirmRow(c)}
                                  className="inline-flex items-center gap-0.5 rounded border border-emerald-500/70 bg-emerald-950/80 px-1.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900 disabled:opacity-40"
                                >
                                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                  <span>Confirm Row</span>
                                </button>
                              )}
                              {cAsg.length > 0 && !cAsg.some((a) => isUnconfirmedAssigned(a)) && (
                                <span
                                  title="All assigned crew on this call are confirmed & synced to Steward Grid"
                                  className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-1 text-[10px] font-bold text-emerald-400"
                                >
                                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                  <span>Conf</span>
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Row Actions */}
                          <td className="py-1 px-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => cloneSingleOrGroup(c)}
                              title="Clone call (+1 day)"
                              className="mr-1 rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                            >
                              +1d
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => deleteCallRow(c)}
                              title="Delete call"
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-rose-400 hover:bg-rose-950 disabled:opacity-40"
                            >
                              x
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )
        })}
      </div>

      {/* Candidate Assign / Bulk Assign Modal */}
      {modalCall && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setModalCallKey(null)}
        >
          <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            {poolLoading ? (
              <div className="rounded-xl border border-cyan-500/40 bg-[#0B1220] p-8 text-center text-xs text-slate-300 shadow-2xl">
                <div className="mx-auto mb-2 h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                Loading qualified crew pool &amp; availability...
              </div>
            ) : (
            <CallAssignDrawer
              call={modalCall}
              show={show}
              employerName={employer?.legal_name}
              venueName={venue?.venue_name}
              crew={crew}
              empSkills={empSkills}
              assignments={assignments}
              allShowCalls={allShowCalls}
              allAssignments={allAssignments}
              blackouts={blackouts}
              unavailabilities={unavailabilities}
              defaultCallEndTime={defaultCallEndTime}
              memberLabel={memberLabel}
              labelLists={labelLists}
              labelMembers={labelMembers}
              wishlistByCrewId={wishlistByCrewId}
              venueShiftCounts={venueShiftCounts}
              workedVenuesByCrewId={workedVenuesByCrewId}
              onListsChanged={(nl, mem) => {
                if (nl) setLabelLists((prev) => [...prev, nl])
                if (mem?.action === 'add') {
                  setLabelMembers((prev) => [
                    ...prev,
                    { list_id: mem.list_id, employee_id: mem.employee_id },
                  ])
                }
                if (mem?.action === 'remove') {
                  setLabelMembers((prev) =>
                    prev.filter(
                      (m) =>
                        !(
                          String(m.list_id) === String(mem.list_id) &&
                          String(m.employee_id) === String(mem.employee_id)
                        )
                    )
                  )
                }
              }}
              onInspectEmployee={(empId) => setSelectedEmpId(String(empId))}
              onClose={() => setModalCallKey(null)}
              onAssigned={(st, added, replaceId) => {
                if (replaceId || added?.length) {
                  const incoming = added || []
                  const incomingPairKeys = new Set(
                    incoming.map((x) => `${String(x.call_id)}|${String(x.employee_id)}`)
                  )
                  const incomingIds = new Set(incoming.map((x) => String(x.id)))
                  const filterReplaced = (list: CallAssignmentRecord[]) =>
                    list.filter(
                      (x) =>
                        String(x.id) !== String(replaceId || '') &&
                        !incomingIds.has(String(x.id)) &&
                        !incomingPairKeys.has(`${String(x.call_id)}|${String(x.employee_id)}`)
                    )

                  setAssignments((prev) => [...filterReplaced(prev), ...incoming])
                  setAllAssignments((prev) => [
                    ...filterReplaced(prev),
                    ...incoming.map((x) => ({
                      id: x.id,
                      call_id: x.call_id,
                      employee_id: x.employee_id,
                      status: x.status,
                    })),
                  ])
                  if (incoming.length && !String(incoming[0]?.id || '').startsWith('temp-')) {
                    pushActionLog(
                      'Assigned Crew',
                      `${incoming.length} crew marked ${(st || 'assigned').toUpperCase()} on ${modalCall.pos_title}`,
                      'success'
                    )
                  }
                  if (st === 'confirmed' && incoming.length) {
                    const nextAsg = [...filterReplaced(assignments), ...incoming]
                    void syncConfirmedAssignmentsToSteward({
                      supabase,
                      showId,
                      showStartDate: show?.start_date,
                      rateSheetId: cid,
                      calls,
                      assignments: nextAsg,
                      positions: posMap,
                      overrides: posOverrides,
                      levelRates,
                      targetAssignmentIds: incoming.map((x) => x.id),
                    })
                  }
                } else {
                  void load()
                }
                if (fillMode === 'INDIVIDUAL' && (!st || st === 'confirmed')) {
                  setModalCallKey(null)
                }
              }}
            />
            )}
          </div>
        </div>
      )}
        </>
      )}

      {/* ACTIVE NOTIFY / ACTION SHELF TAB CONTENT (FALLBACK) */}
      {mainTab === 'messages' && (
        <div className="space-y-4">
          {renderActiveActionShelf()}
        </div>
      )}

      {/* JOB DETAILS TAB CONTENT */}
      {mainTab === 'details' && (
        <div className="space-y-4">
          {/* Main Job Overview Card */}
          <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <div className="font-mono text-xs text-amber-400">
                  Job #{show.job_number || '-'} &bull; Status: {show.status || 'OPEN'}
                </div>
                <h2 className="text-xl font-bold text-white mt-0.5">{show.project_name}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/jobs/${showId}/edit`}
                  className="rounded-lg border border-cyan-500/50 bg-cyan-950/70 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900 transition"
                >
                  Edit Job Configuration
                </Link>
                <Link
                  href={`/steward/${showId}`}
                  prefetch={true}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/80 bg-cyan-950/90 px-3 py-1.5 text-xs font-bold text-cyan-200 shadow-md shadow-cyan-950/50 hover:border-cyan-300 hover:bg-cyan-900 hover:text-white transition"
                >
                  <span>Open Steward Grid</span>
                  <ArrowRight className="h-3.5 w-3.5 text-cyan-400" />
                </Link>
              </div>
            </div>

            <ShowPipelineBar
              showId={showId}
              stage={typeof show.pipeline_stage === 'string' ? show.pipeline_stage : 'dispatched'}
              onStageChanged={(nextStage) => {
                setShow((prev) => (prev ? { ...prev, pipeline_stage: nextStage } : prev))
                pushActionLog('Pipeline Updated', `Moved show pipeline stage to ${nextStage}`, 'info')
              }}
            />
          </div>

          {/* Employer & Venue Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Employer Card */}
            <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-cyan-400" />
                  <h3 className="font-bold text-sm text-white">Signatory Employer</h3>
                </div>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-400">Legal Name:</span>{' '}
                  <strong className="text-cyan-200 text-sm">
                    {employer?.legal_name || 'No employer linked'}
                  </strong>
                </div>
                {employer?.id && (
                  <div className="text-[11px] text-slate-400 font-mono">
                    Employer ID: #{employer.id}
                  </div>
                )}
              </div>
            </div>

            {/* Venue Card */}
            <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-amber-400" />
                  <h3 className="font-bold text-sm text-white">Venue Location</h3>
                </div>
                {venue && (
                  <button
                    type="button"
                    onClick={() => setVenueEditOpen(true)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:border-amber-400"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Venue</span>
                  </button>
                )}
              </div>
              {venue ? (
                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-400">Venue Name:</span>{' '}
                    <strong className="text-white text-sm">{venue.venue_name}</strong>
                  </div>
                  {venue.address && (
                    <div>
                      <span className="text-slate-400">Address:</span>{' '}
                      <span className="text-slate-200">{venue.address}</span>
                    </div>
                  )}
                  {venue.phone && (
                    <div>
                      <span className="text-slate-400">Phone:</span>{' '}
                      <a href={`tel:${venue.phone}`} className="text-cyan-300 hover:underline font-mono">
                        {venue.phone}
                      </a>
                    </div>
                  )}
                  {(venue.dock_instructions || venue.parking_instructions) && (
                    <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800 text-[11px] space-y-1">
                      {venue.dock_instructions && (
                        <div>
                          <strong className="text-amber-300">Dock Notes:</strong> {venue.dock_instructions}
                        </div>
                      )}
                      {venue.parking_instructions && (
                        <div>
                          <strong className="text-cyan-300">Parking Notes:</strong> {venue.parking_instructions}
                        </div>
                      )}
                    </div>
                  )}
                  <VenueMapCard compact venue={venue} onEditVenue={() => setVenueEditOpen(true)} />
                </div>
              ) : (
                <div className="text-slate-400 text-xs">No venue linked to this job.</div>
              )}
            </div>
          </div>

          {/* Schedule & Headcount Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-2.5">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <Calendar className="h-4 w-4 text-cyan-400" />
                <h3 className="font-bold text-sm text-white">Dates &amp; Schedule</h3>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-400">Start Date:</span>{' '}
                  <strong className="text-white font-mono">{show.start_date || 'TBA'}</strong>
                </div>
                <div>
                  <span className="text-slate-400">End Date:</span>{' '}
                  <strong className="text-white font-mono">{show.end_date || 'TBA'}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Total Work Days:</span>{' '}
                  <strong className="text-cyan-200">{showDays.length || 1} day(s)</strong>
                </div>
                <div>
                  <span className="text-slate-400">Default Call End Time:</span>{' '}
                  <strong className="text-slate-200 font-mono">{defaultCallEndTime}</strong>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-2.5">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <Users className="h-4 w-4 text-emerald-400" />
                <h3 className="font-bold text-sm text-white">Crew Headcount Summary</h3>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-400">Total Labor Calls:</span>{' '}
                  <strong className="text-white">{calls.length} call line(s)</strong>
                </div>
                <div>
                  <span className="text-slate-400">Total Headcount Needed:</span>{' '}
                  <strong className="text-amber-300">{totalNeeded} tech(s)</strong>
                </div>
                <div>
                  <span className="text-slate-400">Total Headcount Filled:</span>{' '}
                  <strong className={totalFilled >= totalNeeded && totalNeeded > 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {totalFilled} / {totalNeeded} ({totalNeeded > 0 ? Math.round((totalFilled / totalNeeded) * 100) : 0}%)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">Confirmed Crew on Steward Grid:</span>{' '}
                  <strong className="text-emerald-400">
                    {allMessageItems.filter((m) => m.isConfirmed).length} confirmed
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Governing Master CBA & Rate Sheet */}
          <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <BookOpenCheck className="h-4 w-4 text-cyan-400" />
                <h3 className="font-bold text-sm text-white">Governing Master CBA &amp; Rate Sheet</h3>
              </div>
              {(() => {
                const governingCbaId =
                  show.master_contract_id || dispatchRateSheet?.parent_contract_id || null
                const canShowDispatchCba =
                  Boolean(governingCbaId) &&
                  cbaAccess.loaded &&
                  cbaAccess.canViewAnyCba &&
                  cbaAccess.canAccessContract(governingCbaId)
                if (!canShowDispatchCba) return null
                return (
                  <button
                    type="button"
                    onClick={() => setCbaDrawerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1 font-bold text-slate-950 shadow hover:bg-cyan-300"
                  >
                    <BookOpenCheck className="h-3.5 w-3.5" />
                    <span>Ask Your CBA</span>
                  </button>
                )
              })()}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <div className="text-slate-400">Active Rate Sheet:</div>
                <div className="font-bold text-cyan-200 text-sm">
                  {dispatchRateSheet?.contract_name || 'No rate sheet attached'}
                </div>
                {dispatchRateSheet?.notes && (
                  <div className="text-slate-400 text-[11px]">{dispatchRateSheet.notes}</div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-slate-400">Attached Call Sheet / Show Document:</div>
                {show.pdf_storage_path ? (
                  <div className="flex items-center gap-2">
                    <a
                      href={getShowPdfHref(show.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-cyan-300 hover:underline font-bold"
                    >
                      <FileText className="h-4 w-4 text-amber-300" />
                      <span>{show.pdf_file_name || 'View Call Sheet PDF'}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ) : (
                  <div className="text-slate-500 text-[11px]">No PDF attached yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Notify Messaging Modal */}
      {batchNotifyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setBatchNotifyModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-cyan-500/50 bg-[#0B1220] p-5 text-xs text-white shadow-2xl max-h-[85vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-cyan-300">
                  {batchNotifyTargetAsg ? 'Send Crew Notification' : 'Batch Notify Crew'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {show.project_name} &bull; {venue?.venue_name || 'Show Venue'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchNotifyModalOpen(false)}
                className="rounded bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Audience & Channel Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Recipient Audience
                </label>
                <select
                  value={batchNotifyAudience}
                  disabled={Boolean(batchNotifyTargetAsg)}
                  onChange={(e) =>
                    setBatchNotifyAudience(
                      e.target.value as 'unconfirmed' | 'all' | 'custom' | 'single'
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white disabled:opacity-60"
                >
                  {batchNotifyTargetAsg ? (
                    <option value="single">Single Recipient</option>
                  ) : (
                    <>
                      <option value="unconfirmed">
                        Unconfirmed Crew Only ({allMessageItems.filter((m) => !m.isConfirmed).length})
                      </option>
                      <option value="all">
                        All Assigned Crew ({allMessageItems.length})
                      </option>
                      <option value="custom">Custom Selection</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Dispatch Channel
                </label>
                <select
                  value={batchNotifyChannel}
                  onChange={(e) =>
                    setBatchNotifyChannel(e.target.value as 'auto' | 'push' | 'sms' | 'email')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-cyan-200"
                >
                  <option value="auto">Auto (Preferred Channel)</option>
                  <option value="push">Instant Work Call Web Push</option>
                  <option value="sms">Phone / SMS</option>
                  <option value="email">Email</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Notification Type
                </label>
                <select
                  value={batchNotifyType}
                  onChange={(e) => {
                    const nt = e.target.value as 'work_call' | 'time_change' | 'general'
                    setBatchNotifyType(nt)
                    if (nt === 'time_change') {
                      setBatchNotifySubject(`Call Time Update: ${show.project_name}`)
                      setBatchNotifyMessage(
                        `Notice: Your call time for ${show.project_name} at ${venue?.venue_name || 'the venue'} has been updated. Please check the new schedule and reply to reconfirm.`
                      )
                    } else if (nt === 'general') {
                      setBatchNotifySubject(`Important Notice: ${show.project_name}`)
                      setBatchNotifyMessage(
                        `Announcement regarding ${show.project_name} at ${venue?.venue_name || 'the venue'}: Please note the following instructions for your call.`
                      )
                    } else {
                      setBatchNotifySubject(`Work Call Notice: ${show.project_name}`)
                      setBatchNotifyMessage(
                        `Hi, this is a dispatch notice for ${show.project_name} at ${venue?.venue_name || 'the venue'}. Please check your upcoming call times and reply to confirm your assignment.`
                      )
                    }
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-amber-200"
                >
                  <option value="work_call">Work Call Offer / Details</option>
                  <option value="time_change">Call Time Update / Reconfirmation</option>
                  <option value="general">General Show Announcement</option>
                </select>
              </div>
            </div>

            {/* Subject Input */}
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Subject / Title
              </label>
              <input
                type="text"
                value={batchNotifySubject}
                onChange={(e) => setBatchNotifySubject(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {/* Message Body Textarea */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-300">Message Body</label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {batchNotifyMessage.length} characters
                </span>
              </div>
              <textarea
                rows={4}
                value={batchNotifyMessage}
                onChange={(e) => setBatchNotifyMessage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white font-sans focus:border-cyan-400 focus:outline-none leading-relaxed"
                placeholder="Write your dispatch notice here..."
              />
            </div>

            {/* Recipients Preview */}
            <div className="space-y-2 border border-slate-800 rounded-lg bg-slate-900/60 p-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">
                  Recipients Preview ({batchNotifyRecipients.length} selected)
                </span>
                {batchNotifyAudience === 'custom' && (
                  <div className="flex gap-2 text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        setBatchNotifySelectedEmpIds(
                          new Set(allMessageItems.map((m) => String(m.assignment.employee_id)))
                        )
                      }
                      className="text-cyan-400 hover:underline"
                    >
                      Select All
                    </button>
                    <span>&bull;</span>
                    <button
                      type="button"
                      onClick={() => setBatchNotifySelectedEmpIds(new Set())}
                      className="text-slate-400 hover:underline"
                    >
                      Deselect All
                    </button>
                  </div>
                )}
              </div>

              {batchNotifyRecipients.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-xs">
                  No recipients match the current audience filter.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-800/60">
                  {batchNotifyRecipients.map((rec) => {
                    const empIdStr = String(rec.assignment.employee_id)
                    const isChecked =
                      batchNotifyAudience === 'custom'
                        ? batchNotifySelectedEmpIds.has(empIdStr)
                        : true

                    return (
                      <div
                        key={String(rec.assignment.id)}
                        className="pt-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {batchNotifyAudience === 'custom' && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                setBatchNotifySelectedEmpIds((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(empIdStr)) next.delete(empIdStr)
                                  else next.add(empIdStr)
                                  return next
                                })
                              }}
                              className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-cyan-500"
                            />
                          )}
                          <div className="truncate">
                            <span className="font-bold text-white">{rec.fullName}</span>
                            <span className="ml-1.5 font-mono text-[10px] text-amber-300">
                              {rec.senNumber != null ? `#${rec.senNumber}` : ''}
                            </span>
                            <span className="ml-2 text-slate-400 text-[10px]">
                              {rec.positionLabel} &bull; {formatMessageCellDate(rec.dateKey)} {rec.startTime}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold border ${rec.channelBadgeClass}`}
                          >
                            {batchNotifyChannel === 'auto'
                              ? rec.channelLabel
                              : batchNotifyChannel.toUpperCase()}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {batchNotifyChannel === 'email'
                              ? rec.email || 'No email'
                              : rec.phone || 'No phone'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setBatchNotifyModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={batchNotifySending || batchNotifyRecipients.length === 0}
                onClick={() => void handleSendBatchNotify(batchNotifyRecipients)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-cyan-500/25 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {batchNotifySending
                    ? 'Sending Notifications...'
                    : `Send to ${batchNotifyRecipients.length} Recipient${
                        batchNotifyRecipients.length === 1 ? '' : 's'
                      }`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Call Time Update Modal (triggers automatic reconfirmation queue) */}
      <DispatchCallTimeModal
        key={timeEditTarget ? `${timeEditTarget.callIds.join(',')}-${timeEditTarget.callStart}` : 'closed'}
        target={timeEditTarget}
        defaultCallEndTime={defaultCallEndTime}
        saving={busyAction === 'time-edit'}
        onClose={() => setTimeEditTarget(null)}
        onSave={handleSaveCallTime}
      />

      {/* Advance Clone Day Modal */}
      <DispatchAdvanceCloneModal
        key={advCloneOpen ? `clone-${advCloneDefaultDay}` : 'clone-closed'}
        open={advCloneOpen}
        days={showDays}
        defaultSourceDay={advCloneDefaultDay}
        saving={busyAction === 'clone'}
        onClose={() => setAdvCloneOpen(false)}
        onClone={handleAdvanceClone}
      />

      {/* Phone Sheet & Printable Sign-In Sheet Modal */}
      {phoneSheetOpen && show && (
        <DispatchPhoneAndSignInModal
          open={phoneSheetOpen}
          show={show}
          calls={calls}
          assignments={assignments}
          crew={crew}
          positions={positions}
          skills={skills}
          venue={venue}
          employer={employer}
          stewardName={derivedStewardName}
          orgName={orgSettings?.org_name || 'NPware Pro'}
          defaultCallEndTime={defaultCallEndTime}
          resolveCallLabel={resolvePositionLabel}
          onUpdateStatus={setAsgStatus}
          onClearAssignment={clearAssignment}
          onUpdateNotes={handleUpdateAssignmentNotes}
          onClose={() => setPhoneSheetOpen(false)}
        />
      )}

      {/* Notify Log / Action Log Drawer */}
      <DispatchNotifyLogDrawer
        open={notifyLogOpen}
        notifications={notifications}
        actionLog={actionLog}
        crewMap={crewMap}
        callMap={callMap}
        resolveCallLabel={resolvePositionLabel}
        onClose={() => setNotifyLogOpen(false)}
      />

      {/* Ask CBA Drawer */}
      {(() => {
        const governingCbaId =
          show.master_contract_id || dispatchRateSheet?.parent_contract_id || null
        const canShowDispatchCba =
          Boolean(governingCbaId) &&
          cbaAccess.loaded &&
          cbaAccess.canViewAnyCba &&
          cbaAccess.canAccessContract(governingCbaId)
        if (!canShowDispatchCba) return null
        return (
          <ContractAssistantDrawer
            open={cbaDrawerOpen}
            onClose={() => setCbaDrawerOpen(false)}
            showId={String(showId)}
            initialContractId={governingCbaId}
            masterContractId={governingCbaId}
            employerId={show.employer_id ? String(show.employer_id) : null}
            rateSheetName={dispatchRateSheet?.contract_name || null}
            rateSheetRules={dispatchRateSheet?.rules_json || null}
            rateSheetNotes={dispatchRateSheet?.notes || null}
          />
        )
      })()}

      {/* Clickable Venue Edit Modal */}
      <VenueEditModal
        isOpen={venueEditOpen}
        venueId={show.venue_id ? String(show.venue_id) : null}
        venue={venue}
        onClose={() => setVenueEditOpen(false)}
        onSaved={(updated) => {
          setVenue((prev) => ({
            ...(prev || { id: String(updated.id || show.venue_id || '') }),
            ...updated,
          }))
          pushActionLog(
            'Updated Venue',
            `Saved venue details for ${updated.venue_name || 'Venue'}`,
            'success'
          )
        }}
      />

      {/* Clickable Employee Basic Profile & Skills Drawer */}
      {(() => {
        const selectedCrew = selectedEmpId ? crewMap.get(selectedEmpId) : null
        const drawerTitle = selectedCrew
          ? `${selectedCrew.last_name || ''}, ${selectedCrew.first_name || ''}`.replace(
              /^,\s*|,\s*$/g,
              ''
            ) || 'Employee Profile'
          : 'Employee Profile'
        return (
          <SlideOverDrawer
            open={Boolean(selectedEmpId)}
            onClose={() => setSelectedEmpId(null)}
            title={drawerTitle}
            ariaLabel={`View / Edit Employee: ${drawerTitle}`}
            size="2xl"
            zIndex={90}
            accentBorderClassName="border-cyan-500/60"
            headerBadges={
              selectedCrew ? (
                <>
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                    Sen #{selectedCrew.sen_number ?? '—'}
                  </span>
                  {selectedCrew.roster_classification && (
                    <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      {selectedCrew.roster_classification}
                    </span>
                  )}
                </>
              ) : null
            }
          >
            {selectedEmpId && (
              <EmployeeBasicForm
                key={selectedEmpId}
                employeeId={selectedEmpId}
                canEdit={isDispatcherOrAdmin}
                onCancel={() => setSelectedEmpId(null)}
                onSaved={(updated: EmployeeBasicRecord) => {
                  const empIdStr = String(updated.id)
                  const existing = crewByIdRef.current.get(empIdStr)
                  const merged: CrewMemberRecord = {
                    ...(existing || { id: empIdStr }),
                    id: empIdStr,
                    first_name: updated.first_name,
                    last_name: updated.last_name,
                    full_name: updated.full_name ?? `${updated.first_name} ${updated.last_name}`.trim(),
                    sen_number: updated.sen_number,
                    roster_classification: updated.roster_classification,
                    is_overhire: updated.is_overhire,
                    phone: updated.phone,
                    email: updated.email,
                    notify_enabled: updated.notify_enabled,
                    preferred_contact_method: updated.preferred_contact_method ?? null,
                    cs_notes: updated.cs_notes,
                  }
                  crewByIdRef.current.set(empIdStr, merged)
                  setCrew(Array.from(crewByIdRef.current.values()))

                  if (Array.isArray(updated.skill_ids)) {
                    const prevTiers = new Map<number, number>()
                    for (const [k, rec] of empSkillsByKeyRef.current.entries()) {
                      if (String(rec.employee_id) === empIdStr) {
                        prevTiers.set(Number(rec.skill_id), Number(rec.priority_tier || 1))
                        empSkillsByKeyRef.current.delete(k)
                      }
                    }
                    for (const sid of updated.skill_ids) {
                      empSkillsByKeyRef.current.set(`${empIdStr}:${sid}`, {
                        employee_id: empIdStr,
                        skill_id: sid,
                        priority_tier: prevTiers.get(sid) ?? 1,
                      })
                    }
                    setEmpSkills(Array.from(empSkillsByKeyRef.current.values()))
                  }

                  pushActionLog(
                    'Updated Employee',
                    `Saved dispatch profile for ${updated.last_name}, ${updated.first_name}`,
                    'success'
                  )
                  appToast(`Updated ${updated.last_name}, ${updated.first_name}`)
                  setSelectedEmpId(null)
                }}
              />
            )}
          </SlideOverDrawer>
        )
      })()}
    </div>
  )
}

function DispatchTimers({ resetKey }: { resetKey: number }) {
  const [sec, setSec] = useState(0)
  useEffect(() => {
    setSec(0)
    const t = setInterval(() => setSec((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [resetKey])
  const fmt = (n: number) => [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60].map((v) => String(v).padStart(2, '0')).join(':')
  return (
    <>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1 font-mono shadow-sm" title="Global Call Timer (HH:MM:SS)">
        <Clock className="h-3.5 w-3.5 text-cyan-400" />
        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Global:</span>
        <span className="font-bold text-cyan-300">{fmt(sec)}</span>
      </div>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1 font-mono shadow-sm" title="Job Call Timer (HH:MM:SS)">
        <Clock className="h-3.5 w-3.5 text-amber-400" />
        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Job:</span>
        <span className="font-bold text-amber-300">{fmt(sec)}</span>
      </div>
    </>
  )
}

export default function ShowDispatchPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">Loading Dispatch Board...</div>}>
      <ShowDispatchInner />
    </Suspense>
  )
}
