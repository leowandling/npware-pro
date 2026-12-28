'use client'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import {
  AlertTriangle,
  BellRing,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  History,
  MapPin,
  Pencil,
  Send,
  Sparkles,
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
  isConfirmedStatus,
} from '@/lib/dispatchConfirmStewardSync'
import { QuickCallBuilder } from '@/components/QuickCallBuilder'
import { CallAssignDrawer } from '@/components/CallAssignDrawer'
import { DispatchNotifyLogDrawer } from '@/components/DispatchNotifyLogDrawer'
import { DispatchCallTimeModal, type CallTimeEditTarget } from '@/components/DispatchCallTimeModal'
import { DispatchAdvanceCloneModal } from '@/components/DispatchAdvanceCloneModal'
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
  const [afSelectedKeys, setAfSelectedKeys] = useState<Set<string>>(new Set())
  const [afStatusMode, setAfStatusMode] = useState<'offered' | 'confirmed'>('offered')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [errBanner, setErrBanner] = useState<string | null>(null)

  const [timeEditTarget, setTimeEditTarget] = useState<CallTimeEditTarget | null>(null)
  const [notifyChannel, setNotifyChannel] = useState<'auto' | 'push' | 'sms' | 'email'>('auto')
  const [notifyLogOpen, setNotifyLogOpen] = useState(false)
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
          'id, project_name, job_number, status, pipeline_stage, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, pdf_storage_path, pdf_file_name, venues(id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url), employers!shows_employer_id_fkey(id, legal_name), rate_sheet:contracts!shows_rate_sheet_id_fkey(id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)), contract:contracts!shows_contract_id_fkey(id, contract_name, parent_contract_id, rules_json, notes, contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate))'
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
      getSessionCached<PositionRecord[]>('np_dispatch_positions_v2', async () => {
        const { data } = await supabase
          .from('positions')
          .select('id, position_title, level_number, skill_id')
          .order('position_title')
        return (data || []) as PositionRecord[]
      }),
      getSessionCached<OrgSettingsRecord | null>('np_dispatch_org_v1', async () => {
        const { data } = await supabase
          .from('org_settings')
          .select('default_call_end_time, member_label, enable_all_hands_toggle')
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
    setDispatchRateSheet(activeRsMeta)
    setCalls(rawCalls)
    setAssignments(flatAsg)
    setSkills(skData)
    setPositions(posData)
    setOrgSettings(orgData)
    setLevelRates(embeddedRates)
    setPosOverrides(embeddedOverrides)
    setCrew(Array.from(crewByIdRef.current.values()))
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

  useEffect(() => {
    let active = true
    const run = async () => {
      if (active) await load()
    }
    void run()
    return () => {
      active = false
    }
  }, [load])

  const defaultCallEndTime = orgSettings?.default_call_end_time || '23:59'
  const memberLabel = orgSettings?.member_label || 'Member'
  const cid = show?.rate_sheet_id || show?.contract_id

  const skillMap = useMemo(() => new Map(skills.map((s) => [Number(s.id), s.skill_name])), [skills])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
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
    () => assignments.filter((a) => Boolean(a.employee_id) && isActiveAssignmentStatus(a.status)).length,
    [assignments]
  )

  const unconfirmedAssignedCount = useMemo(() => {
    return assignments.filter((a) => {
      if (!a.employee_id) return false
      const st = String(a.status || '').toLowerCase()
      return st !== 'confirmed' && st !== 'accepted' && (st === 'offered' || isActiveAssignmentStatus(a.status))
    }).length
  }, [assignments])

  async function setAsgStatus(a: CallAssignmentRecord, next: 'confirmed' | 'passed' | 'day_off' | 'offered') {
    setErrBanner(null)
    const nowIso = new Date().toISOString()
    const responseCode = next === 'confirmed' ? 1 : next === 'passed' ? 2 : next === 'day_off' ? 3 : null
    const patch: Record<string, unknown> = {
      status: next,
      response_code: responseCode,
      responded_at: next === 'offered' ? null : nowIso,
      needs_reconfirmation: false,
      reconfirmation_sent_at: null,
    }
    setAssignments((prev) => prev.map((x) => (x.id === a.id ? { ...x, ...patch } : x)))
    setAllAssignments((prev) => prev.map((x) => (x.id === a.id ? { ...x, ...patch } : x)))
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
      const updatedAssignments = assignments.map((x) => (x.id === a.id ? { ...x, ...patch } : x))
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
        appToast(`Confirmed ${techName} & synced to Steward Grid`)
      }
    }
  }

  async function handleConfirmAllAssigned() {
    setErrBanner(null)
    setBusyAction('confirm-all')
    try {
      const nowIso = new Date().toISOString()
      const unconfirmed = assignments.filter((a) => {
        if (!a.employee_id) return false
        const st = String(a.status || '').toLowerCase()
        return st !== 'confirmed' && st !== 'accepted' && (st === 'offered' || isActiveAssignmentStatus(a.status))
      })

      if (unconfirmed.length > 0) {
        const unconfirmedIds = unconfirmed.map((a) => a.id)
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
          prev.map((x) => (unconfirmedIds.includes(x.id) ? { ...x, ...patch } : x))
        )
        setAllAssignments((prev) =>
          prev.map((x) => (unconfirmedIds.includes(x.id) ? { ...x, ...patch } : x))
        )
      }

      const allConfirmed = assignments.map((x) =>
        unconfirmed.some((u) => u.id === x.id) ? { ...x, status: 'confirmed' } : x
      )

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
        summaryMsg = `Confirmed ${unconfirmed.length} assigned crew member(s). ${syncRes.summary}`
      } else {
        summaryMsg = `All ${totalConfirmedNow} assigned crew members are already confirmed. ${syncRes.summary}`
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
    const unconfirmed = cAsg.filter((a) => !isConfirmedStatus(a.status))
    if (!unconfirmed.length) {
      appToast('All crew assigned to this call are already confirmed.')
      return
    }
    setErrBanner(null)
    setBusyAction(`confirm-row-${c._rowKey}`)
    try {
      const nowIso = new Date().toISOString()
      const ids = unconfirmed.map((a) => a.id)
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
        prev.map((x) => (ids.includes(x.id) ? { ...x, ...patch } : x))
      )
      setAllAssignments((prev) =>
        prev.map((x) => (ids.includes(x.id) ? { ...x, ...patch } : x))
      )

      const syncRes = await syncConfirmedAssignmentsToSteward({
        supabase,
        showId,
        showStartDate: show?.start_date,
        rateSheetId: cid,
        calls,
        assignments: assignments.map((x) => (ids.includes(x.id) ? { ...x, ...patch } : x)),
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
    if (isConf && !(await appConfirm(`Clear confirmed assignment for ${label}?`, 'Clear Assignment', 'Clear'))) return
    setErrBanner(null)
    const aid = a.id
    setAssignments((prev) => prev.filter((x) => x.id !== aid))
    setAllAssignments((prev) => prev.filter((x) => x.id !== aid))
    const { error } = await supabase.from('call_assignments').delete().eq('id', aid)
    if (error) {
      setErrBanner(`Clear assign error: ${error.message}`)
      pushActionLog('Clear Assign Failed', error.message, 'error')
      await load()
      return
    }
    pushActionLog('Cleared Assignment', `Removed ${label} from ${resolvePositionLabel(callMap.get(String(a.call_id)))}`, 'warning')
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
            `${timeEditTarget.label} moved to ${next.date} ${next.startTime}–${effectiveEndHHMM}; flagged ${affectedAssignments.length} assigned crew for reconfirmation.`,
            'warning'
          )
          appToast(`Updated call time & queued ${affectedAssignments.length} crew for reconfirmation`)
        }
      } else {
        pushActionLog(
          'Call Time Updated',
          `${timeEditTarget.label} moved to ${next.date} ${next.startTime}–${effectiveEndHHMM}`,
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
          message_body: `Call time updated for ${show?.project_name || 'Show'} (${posLabel}): ${callDate} ${callStartDisp}–${callEndDisp}. Please reconfirm.`,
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
    setJumpDay(dayStr)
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
  const daysToRender = showDays.length ? showDays : ['UNSCHEDULED']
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

  return (
    <div className="space-y-3 text-xs text-white">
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

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Individual vs Group/Bulk Calls Toggle */}
            <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setFillMode('INDIVIDUAL')
                  setAfSelectedKeys(new Set())
                }}
                className={`rounded px-2.5 py-1 font-bold transition ${
                  fillMode === 'INDIVIDUAL' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Individual Calls
              </button>
              <button
                type="button"
                onClick={() => {
                  setFillMode('GROUPED')
                  setAfSelectedKeys(new Set())
                }}
                className={`rounded px-2.5 py-1 font-bold transition ${
                  fillMode === 'GROUPED' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Group / Bulk Calls
              </button>
            </div>

            {/* Sort by Start Time vs Position */}
            <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setGroupMode('DATE')}
                className={`rounded px-2 py-1 font-bold transition ${
                  groupMode === 'DATE' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                By Start Time
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('POSITION')}
                className={`rounded px-2 py-1 font-bold transition ${
                  groupMode === 'POSITION' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                By Position
              </button>
            </div>

            {/* Advance Clone */}
            {showDays.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAdvCloneDefaultDay(showDays[showDays.length - 1] || showDays[0])
                  setAdvCloneOpen(true)
                }}
                className="inline-flex items-center gap-1 rounded border border-indigo-500/60 bg-indigo-950/70 px-2.5 py-1 font-bold text-indigo-200 hover:bg-indigo-900"
              >
                <Copy className="h-3.5 w-3.5" />
                Advance Clone
              </button>
            )}

            {/* Notify Log / Action Log */}
            <button
              type="button"
              onClick={openNotifyLogDrawer}
              className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-slate-900 px-2.5 py-1 font-bold text-cyan-200 hover:bg-slate-800"
            >
              <History className="h-3.5 w-3.5" />
              Notify / Action Log
              <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.2 font-mono text-[10px] text-cyan-300">
                {notifications.length + actionLog.length}
              </span>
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1 font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:bg-cyan-300"
                >
                  <BookOpenCheck className="h-4 w-4 shrink-0" />
                  <span>Ask CBA</span>
                </button>
              )
            })()}

            {/* Confirm All Assigned Action Button */}
            <button
              type="button"
              disabled={busyAction !== null || totalAssignedCount === 0}
              onClick={handleConfirmAllAssigned}
              title="Confirm all assigned and offered crew on this show in one click and sync start times & pay rates to the Steward Grid"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 font-extrabold shadow-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                unconfirmedAssignedCount > 0
                  ? 'border border-emerald-400 bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-emerald-500/25'
                  : 'border border-emerald-500/50 bg-emerald-950/70 text-emerald-300 hover:bg-emerald-900/80 shadow-emerald-950/50'
              }`}
            >
              <CheckCircle2 className={`h-4 w-4 shrink-0 ${unconfirmedAssignedCount > 0 ? 'text-slate-950' : 'text-emerald-400'}`} />
              <span>
                {busyAction === 'confirm-all'
                  ? 'Confirming...'
                  : unconfirmedAssignedCount > 0
                    ? `Confirm All Assigned (${unconfirmedAssignedCount})`
                    : 'Confirm All Assigned'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAddingCall(!addingCall)}
              className="rounded bg-emerald-500 px-3 py-1 font-bold text-slate-950 hover:bg-emerald-400"
            >
              + Add Calls
            </button>

            <Link
              href={`/jobs/${showId}/edit`}
              className="rounded border border-slate-600 bg-slate-900 px-2.5 py-1 font-bold text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200"
              title="Edit show details, Master CBA, or Rate Sheet"
            >
              Edit Job
            </Link>

            <Link
              href={`/steward/${showId}`}
              prefetch={true}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/60 bg-cyan-950/80 px-3 py-1 font-bold text-cyan-200 shadow-md shadow-cyan-950/50 hover:bg-cyan-900 hover:text-white transition"
              title="Open Steward Grid to enter end times, meal penalties, and reconcile payroll hours"
            >
              <span>Open Steward Grid</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>

        {/* Metadata + Jump to Day + Autofill Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              <span className="text-slate-400">Employer:</span>{' '}
              <strong className="text-cyan-200">{employer?.legal_name || '-'}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-slate-400">Venue:</span>{' '}
              {venue || show.venue_id ? (
                <button
                  type="button"
                  onClick={() => setVenueEditOpen(true)}
                  title="Click to edit venue details"
                  className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-bold text-white transition hover:border-amber-400/70 hover:text-amber-200"
                >
                  <span>{venue?.venue_name || 'Edit Venue'}</span>
                  <Pencil className="h-3 w-3 text-amber-300" />
                </button>
              ) : (
                <strong>-</strong>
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
            </span>
            <span>
              <span className="text-slate-400">Filled:</span>{' '}
              <strong className={totalFilled >= totalNeeded && totalNeeded > 0 ? 'text-emerald-400' : 'text-amber-400'}>
                {totalFilled} / {totalNeeded}
              </strong>
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Default End: <strong className="text-slate-200">{defaultCallEndTime}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Jump to Day */}
            {showDays.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <span>Jump to Day:</span>
                <select
                  value={jumpDay}
                  onChange={(e) => handleJumpToDay(e.target.value)}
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
                  disabled={busyAction !== null}
                  onClick={() => runAutofillRows(selectedAfRows)}
                  className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  {busyAction === 'autofill' ? 'Autofilling...' : `Autofill Selected (${selectedAfRows.length})`}
                </button>
              </div>
            )}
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
                      <th className="p-2">Rate/hr</th>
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
                          <td className="p-2 text-center">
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
                          <td className="p-2 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <div className="font-mono">
                                <span className="font-semibold text-amber-300">
                                  {formatTimeDisplay(c.call_start, '08:00')}
                                </span>
                                <span className="mx-1 text-slate-500">–</span>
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
                          <td className="p-2 font-bold text-white">
                            <div className="flex flex-wrap items-center gap-1">
                              <span>{skName}</span>
                              {!isConsolidatedGroup(c) && c._slotLabel && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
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
                          <td className="p-2">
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
                                      className={`inline-flex flex-wrap items-center gap-1 rounded border px-1.5 py-0.5 ${
                                        needsReconf
                                          ? 'border-amber-500/80 bg-amber-950/50'
                                          : reconfSent
                                            ? 'border-cyan-500/60 bg-cyan-950/40'
                                            : isConfirmed
                                              ? 'border-emerald-600/60 bg-emerald-950/30'
                                              : 'border-slate-700 bg-slate-900'
                                      }`}
                                    >
                                      <span className="font-mono text-[10px] text-amber-400">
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
                                          title="Confirmed & synced to Steward Grid — click to toggle back to Offered"
                                          className="inline-flex items-center gap-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-bold transition shadow-sm"
                                        >
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          <span>{st}</span>
                                        </button>
                                      ) : (
                                        <span
                                          className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-amber-500 text-slate-950"
                                        >
                                          {st}
                                        </span>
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
                                            <span>Confirm</span>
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
                                            onClick={() => setAsgStatus(a, 'day_off')}
                                            title="Decline (Day Off)"
                                            className="rounded bg-rose-900/80 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-800"
                                          >
                                            Decline
                                          </button>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => clearAssignment(a)}
                                        className="ml-0.5 inline-flex items-center gap-1 rounded border border-rose-500/60 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-950"
                                      >
                                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                        Clear
                                      </button>
                                    </span>
                                  )
                                })}
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>

                          {/* Rate/hr & Dispatcher Level Override */}
                          <td className="p-2 whitespace-nowrap font-mono">
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={`Override pay level for ${skName}`}
                                title="Dispatcher Pay Level Override (1–30)"
                                value={lvl}
                                onChange={async (e) => {
                                  const nextLvl = Number(e.target.value)
                                  const nextPay = resolveCallLinePay({
                                    position: pos || null,
                                    override: ovr || null,
                                    levelRates,
                                    rateSheetId: cid || null,
                                    manualLevelOverride: nextLvl,
                                  })
                                  const targetIds = c._groupedCallIds
                                  setCalls((prev) =>
                                    prev.map((row) =>
                                      targetIds.includes(String(row.id))
                                        ? {
                                            ...row,
                                            resolved_level: nextLvl,
                                            base_pay_rate:
                                              nextPay.basePayRate > 0 ? nextPay.basePayRate : null,
                                          }
                                        : row
                                    )
                                  )
                                  const { error } = await supabase
                                    .from('labor_calls')
                                    .update({
                                      resolved_level: nextLvl,
                                      base_pay_rate:
                                        nextPay.basePayRate > 0 ? nextPay.basePayRate : null,
                                    })
                                    .in('id', targetIds)
                                  if (error) {
                                    setErrBanner(`Level override error: ${error.message}`)
                                    void load()
                                  } else {
                                    pushActionLog(
                                      'Level Override',
                                      `${skName} set to Level ${nextLvl} ($${nextPay.basePayRate.toFixed(2)}/hr)`,
                                      'info'
                                    )
                                  }
                                }}
                                className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-[10px] font-bold text-cyan-300 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                              >
                                {Array.from({ length: 30 }, (_, n) => n + 1).map((n) => (
                                  <option key={n} value={n}>
                                    L{n}
                                  </option>
                                ))}
                              </select>
                              <div className="leading-tight">
                                <div className="text-emerald-300 font-bold">
                                  ${rate.toFixed(2)}
                                </div>
                                {showCallRate > 0 && (
                                  <div className="text-[10px] text-amber-300">
                                    Sho ${showCallRate.toFixed(2)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Headcount Progress (filled / needed) */}
                          <td className="p-2">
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
                          <td className="p-2 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isLocked}
                                onClick={() => openAssignDrawerForRow(c)}
                                className="rounded bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                              >
                                {isLocked ? 'Confirmed' : fillMode === 'GROUPED' ? '+ Bulk' : '+ Assign'}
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
                              {cAsg.length > 0 && cAsg.some((a) => !isConfirmedStatus(a.status)) && (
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
                            </div>
                          </td>

                          {/* Row Actions */}
                          <td className="p-2 text-right whitespace-nowrap">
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

export default function ShowDispatchPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">Loading Dispatch Board...</div>}>
      <ShowDispatchInner />
    </Suspense>
  )
}
