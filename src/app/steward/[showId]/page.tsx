'use client'
const EmployeeQuickViewModal = dynamic(() => import('@/components/EmployeeQuickViewModal').then((m) => m.EmployeeQuickViewModal), { ssr: false })
import type { EmployeeJobHistoryStreakBanner } from '@/components/EmployeeJobHistory'
const AbiQuickEntryView = dynamic(() => import('@/components/AbiQuickEntryView'), { ssr: false })
const ContractAssistantDrawer = dynamic(() => import('@/components/ContractAssistantDrawer').then((m) => m.ContractAssistantDrawer), { ssr: false })
import { useCbaAccess } from '@/lib/useCbaAccess'
import { useUserPermissions } from '@/lib/useUserRole'
import { ShowPresenceBadges } from '@/components/ShowPresenceBadges'
const StewardAuditPanel = dynamic(() => import('@/components/StewardAuditPanel').then((m) => m.StewardAuditPanel), { ssr: false })
import React from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Suspense, useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { BookOpenCheck, FileText, ChevronDown, Download, History, Search, X } from 'lucide-react'
const ShowActivityLogDrawer = dynamic(() => import('@/components/ShowActivityLogDrawer').then((m) => m.ShowActivityLogDrawer), { ssr: false })
import {
  fetchShowAuditLogs,
  formatStewardPatchSummary,
  recordShowAuditLog,
  resolveCurrentActor,
  type ShowAuditActor,
  type ShowAuditLogRecord,
} from '@/lib/showAuditLog'
import HelpTip from '@/components/HelpTip'
import { HelpBubble } from '@/components/HelpBubble'
const InfractionDrawer = dynamic(() => import('@/components/InfractionDrawer').then((m) => m.InfractionDrawer), { ssr: false })
import { createClient } from '@supabase/supabase-js'
import {
  buildAbiQuickEntryRows,
  createDefaultPayrollPeriods,
  getActivePayrollPeriod,
  hydratePayrollPeriods,
  isDateInPayrollPeriod,
  serializePayrollPeriodsPatch,
  type PayrollPeriodBlock,
} from '@/lib/abiQuickEntry'
import { normalizeClauses, type MasterContractRecord } from '@/lib/masterContracts'
import { calculateShiftPayroll, resolveContractRules } from '@/lib/payrollMath'
import { normalizeConsecutiveDayScope } from '@/lib/rateSheetRules'
import { auditStewardPayroll, computeMultiVenueExposureRadar } from '@/lib/stewardAudit'
import { extractCallStartHHMM, normalizeCompactTimeInput, resolveStewardRowTimes } from '@/lib/stewardTime'
import { handleTableArrowKey } from '@/lib/tableNav'
import { fetchAllCrew, fetchCrewByIds } from '@/lib/fetchCrew'
import {
  getSwrCached,
  normalizeDispatchSortMode,
  setSwrCache,
  SWR_KEYS,
  type DispatchSortMode,
} from '@/lib/swrCache'
import { appAlert, appConfirm } from '@/components/AppDialogHost'
import { formatDbError } from '@/lib/friendlyErrors'
import { type SplitShiftItem } from '@/components/StewardSplitShiftRows'
import { StewardGridRowItem, type StewardRowAnomaly } from '@/components/StewardGridRowItem'
import type { Database } from '@/types/database'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const EMPTY_SPLITS: SplitShiftItem[] = []
const EMPTY_ROW_FLAGS: StewardRowAnomaly[] = []
const EMPTY_STEWARD_ROWS: StewardGridRow[] = []

function LblEdit({
  k,
  def,
  colLabels,
  onSave,
}: {
  k: string
  def: string
  colLabels: Record<string, string>
  onSave: (key: string, val: string) => void
}) {
  return (
    <input
      defaultValue={colLabels[k] || def}
      onBlur={(ev) => {
        const v = ev.target.value.trim() || def
        if (v !== (colLabels[k] || def)) onSave(k, v)
      }}
      title="Click to rename this column pair for reports"
      style={{ width: 58, minWidth: 58, maxWidth: 58 }}
      className="!w-14 !min-w-0 bg-transparent border-b border-dashed border-current/40 hover:border-current focus:border-white focus:bg-slate-800 rounded-t px-0.5 text-center text-[10px] font-bold text-inherit focus:outline-none"
    />
  )
}

interface StewardVenueRef {
  venue_name?: string | null
}

interface StewardEmployerRecord {
  id: string | number
  legal_name?: string | null
}

interface StewardLevelRateRecord {
  contract_id?: string | number | null
  rate_sheet_id?: string | number | null
  level_number?: number | null
  level?: number | null
  base_pay_rate?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  sho_rate?: number | null
}

interface StewardPosOverrideRecord {
  rate_sheet_id?: string | number | null
  position_id?: number | string | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

interface StewardEmbeddedRateSheet {
  contract_level_rates?: StewardLevelRateRecord[] | null
  rate_sheet_position_overrides?: StewardPosOverrideRecord[] | null
}

interface StewardShowRecord {
  id: string
  project_name: string
  event_series?: string | null
  job_number?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  employer_id?: string | null
  venue_id?: string | number | null
  master_contract_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
  report_col_labels?: Record<string, string> | null
  payroll_periods?: unknown
  pay_start_1?: string | null
  pay_end_1?: string | null
  event_id_p1?: string | null
  pay_start_2?: string | null
  pay_end_2?: string | null
  event_id_p2?: string | null
  venues?: StewardVenueRef | StewardVenueRef[] | null
  employers?: StewardEmployerRecord | StewardEmployerRecord[] | null
  rate_sheet?: StewardEmbeddedRateSheet | StewardEmbeddedRateSheet[] | null
  contract?: StewardEmbeddedRateSheet | StewardEmbeddedRateSheet[] | null
}

interface StewardContractRecord {
  id: string
  parent_contract_id?: string | null
  contract_name?: string | null
  name?: string | null
  is_active?: boolean | null
  contract_end_date?: string | null
  vac_plan_rate?: number | null
  flex_plan_rate?: number | null
  ret_plan_rate?: number | null
  dues_rate?: number | null
  meal_penalty_trigger_hours?: number | null
  turnaround_window_hours?: number | null
  rules_json?: Record<string, unknown> | null
  parsing_rules?: {
    exempt_dues_rate?: boolean
    hour_increment?: number
    [key: string]: unknown
  } | null
  notes?: string | null
}

interface StewardPositionRecord {
  id: number
  position_title: string
  level_number?: number | null
}

interface StewardCrewRecord {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: string | number | null
  phone?: string | null
  mobile_phone?: string | null
  last4_ssn?: string | null
  [key: string]: unknown
}

interface StewardAssignmentRecord {
  id: string
  call_id: string
  employee_id: string
  status?: string | null
  crew_members?: StewardCrewRecord | StewardCrewRecord[] | null
}

interface StewardLaborCallRecord {
  id: string
  show_id: string
  position_id?: number | null
  call_phase?: string | null
  call_start?: string | null
  call_end?: string | null
  start_time?: string | null
  headcount_needed?: number | null
  resolved_level?: number | null
  base_pay_rate?: number | null
  rate_per_hour?: number | null
  archived_position_title?: string | null
  call_assignments?: StewardAssignmentRecord[] | null
}

interface StewardTimeEntryRecord {
  id: string
  show_id: string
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
  meals?: number | string | null
  hdr_hours?: number | null
  mp_hours?: number | null
  num_show_calls?: number | null
  num_ext_shows?: number | null
  attendance_status?: string | null
  late_minutes?: number | null
  special_rate?: number | null
  special_rate_hours?: number | null
  sp_sho1_hours?: number | null
  sp_sho1_rate?: number | null
  sp_sho2_hours?: number | null
  sp_sho2_rate?: number | null
  special_rate2?: number | null
  special_rate2_hours?: number | null
  ta_rate1?: number | null
  ta_rate1_hours?: number | null
  ta_rate_spec?: number | null
  crew_members?: StewardCrewRecord | StewardCrewRecord[] | null
}

interface StewardGridRow {
  rowKey: string
  entryId: string | null
  callId?: string
  slotLabel: string
  employee_id: string | null
  asgStatus: string | null
  position_id: number | null
  archived_position_title?: string | null
  date_worked: string
  start_time: string
  end_time: string
  level_number: number
  base_rate: number
  show_call_rate: number
  st_hours: number | string
  ot_hours: number | string
  dt_hours: number | string
  meals: number | string | null
  hdr_hours: number | string
  mp_hours: number | string
  num_show_calls: number | string
  num_ext_shows: number | string
  attendance_status: string
  late_minutes: number
  special_rate: number | string
  special_rate_hours: number | string
  sp_sho1_hours: number | string
  sp_sho1_rate: number | string
  sp_sho2_hours: number | string
  sp_sho2_rate: number | string
  special_rate2: number | string
  special_rate2_hours: number | string
  ta_rate1: number | string
  ta_rate1_hours: number | string
  ta_rate_spec: number | string
}

type StewardDraftPatch = Record<string, string | number | null | undefined>

interface StewardHistoryShowRef {
  id?: string
  employer_id?: string | null
  project_name?: string | null
  event_series?: string | null
  venues?: StewardVenueRef | StewardVenueRef[] | null
}

interface StewardRawHistoryRow {
  employee_id?: string | null
  date_worked?: string | null
  show_id?: string | null
  shows?: StewardHistoryShowRef | StewardHistoryShowRef[] | null
}

interface StewardHistoryRow {
  employee_id?: string | null
  date_worked?: string | null
  show_id?: string | null
  shows: {
    id?: string
    employer_id?: string | null
    project_name?: string | null
    event_series?: string | null
    venue_name?: string | null
  } | null
}

function StewardReconciliationInner() {
  const { showId } = useParams() as { showId: string }
  const [show, setShow] = useState<StewardShowRecord | null>(null)
  const [contracts, setContracts] = useState<StewardContractRecord[]>([])
  const [levelRates, setLevelRates] = useState<StewardLevelRateRecord[]>([])
  const [posOverrides, setPosOverrides] = useState<StewardPosOverrideRecord[]>([])
  const [positions, setPositions] = useState<StewardPositionRecord[]>([])
  const [crew, setCrew] = useState<StewardCrewRecord[]>([])
  const [calls, setCalls] = useState<StewardLaborCallRecord[]>([])
  const [assignments, setAssignments] = useState<StewardAssignmentRecord[]>([])
  const [entries, setEntries] = useState<StewardTimeEntryRecord[]>([])
  const [employer, setEmployer] = useState<StewardEmployerRecord | null>(null)
  const [hdrMult, setHdrMult] = useState<number>(2.5)
  const [dispatchSortMode, setDispatchSortMode] = useState<DispatchSortMode>('SENIORITY')
  const [activeTab, setActiveTab] = useState<'GRID' | 'ABI'>('GRID')
  const [viewMode, setViewMode] = useState<'POSITION' | 'SEN' | 'SKILL' | 'DATE' | 'AZ'>('AZ')
  const [groupBySkill, setGroupBySkill] = useState(false)
  const [showExtraRatesOverride, setShowExtraRatesOverride] = useState<boolean | null>(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriodBlock[]>(createDefaultPayrollPeriods)
  const periodsLoadedRef = useRef(false)
  const [dateFilter, setDateFilter] = useState<string>('ALL')
  const [isStewardDatePending] = useState(false)
  const applyDateFilter = useCallback((nextVal: string) => {
    const t0 = performance.now()
    setDateFilter(nextVal)
    setStewardJumpDay(nextVal === 'ALL' ? '' : nextVal)
    if (stewardScrollRef.current) {
      stewardScrollRef.current.scrollTop = 0
    }
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        console.info(
          `[Steward Day Switch] dateFilter -> ${nextVal} painted in ${(performance.now() - t0).toFixed(2)}ms`
        )
      })
    }
  }, [])
  const autoDayPickedRef = useRef(false)
  const [showArchived, setShowArchived] = useState(false)
  const [gridSearch, setGridSearch] = useState('')
  const [stewardJumpDay, setStewardJumpDay] = useState('')
  const gridSearchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null
      const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      if (((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'f') || (!inField && ev.key === '/')) {
        ev.preventDefault()
        gridSearchRef.current?.focus()
        gridSearchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [adpDone, setAdpDone] = useState<Set<string>>(new Set())
  const [drafts, setDrafts] = useState<Record<string, StewardDraftPatch>>({})
  const [splitShifts, setSplitShifts] = useState<SplitShiftItem[]>([])
  const [addEmpId, setAddEmpId] = useState('')
  const [addPosId, setAddPosId] = useState('')
  const [addDate, setAddDate] = useState('')
  const [quickViewState, setQuickViewState] = useState<{
    employee: StewardCrewRecord
    anchorDate?: string | null
    streakBanner?: EmployeeJobHistoryStreakBanner | null
  } | null>(null)
  const [empHistory, setEmpHistory] = useState<StewardHistoryRow[]>([])
  const [infModal, setInfModal] = useState<{ empId?: string; date?: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [colLabels, setColLabels] = useState<Record<string, string>>({})
  const [saveMsg, setSaveMsg] = useState('')
  const [savedFlash, setSavedFlash] = useState(false)
  const saveFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerSavedFlash = () => {
    setSavedFlash(true)
    if (saveFlashTimerRef.current) clearTimeout(saveFlashTimerRef.current)
    saveFlashTimerRef.current = setTimeout(() => setSavedFlash(false), 2000)
  }
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const [activityLogOpen, setActivityLogOpen] = useState(false)
  const [activityLogs, setActivityLogs] = useState<ShowAuditLogRecord[]>([])
  const [activityLogsLoading, setActivityLogsLoading] = useState(false)
  const [stewardActor, setStewardActor] = useState<ShowAuditActor>({
    userId: null,
    crewId: null,
    name: 'Steward',
    initials: 'ST',
  })
  useEffect(() => {
    let active = true
    void resolveCurrentActor(supabase, 'Steward').then((actor) => {
      if (active) setStewardActor(actor)
    })
    return () => { active = false }
  }, [])
  const refreshActivityLogs = useCallback(async () => {
    setActivityLogsLoading(true)
    try {
      const rows = await fetchShowAuditLogs(supabase, showId)
      setActivityLogs(rows)
    } finally {
      setActivityLogsLoading(false)
    }
  }, [showId])
  const openActivityLogDrawer = useCallback(() => {
    setActivityLogOpen(true)
    void refreshActivityLogs()
  }, [refreshActivityLogs])
  const [loadedMasterCba, setLoadedMasterCba] = useState<MasterContractRecord | null>(null)
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false)
  const [showFullSsnInPdf, setShowFullSsnInPdf] = useState(false)
  const [pdfDateFrom, setPdfDateFrom] = useState('')
  const [pdfDateTo, setPdfDateTo] = useState('')
  const pdfMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pdfMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(e.target as Node)) {
        setPdfMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [pdfMenuOpen])

  useEffect(() => {
    const activePp = payrollPeriods.find((pp) => pp.active)
    if (activePp?.start) {
      setPdfDateFrom(activePp.start)
      if (activePp.end) setPdfDateTo(activePp.end)
    } else if (show?.start_date && !pdfDateFrom) {
      setPdfDateFrom(show.start_date)
      setPdfDateTo(show.end_date || show.start_date)
    }
  }, [payrollPeriods, show?.start_date, show?.end_date, pdfDateFrom])

  const cbaAccess = useCbaAccess(supabase)
  const userPerms = useUserPermissions(supabase)
  const stewardAuditCtxRef = useRef({
    actorUserId: null as string | null,
    actorCrewId: null as string | null,
    actorName: 'Steward',
    showName: null as string | null,
  })
  stewardAuditCtxRef.current = {
    actorUserId: stewardActor.userId,
    actorCrewId: stewardActor.crewId || userPerms.crewId,
    actorName: stewardActor.name,
    showName: show?.project_name ?? null,
  }
  const canViewQuickHistoryRates = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'
  const canEditQuickHistory = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'

  const [fullCrewLoaded, setFullCrewLoaded] = useState(false);

  const ensureFullCrew = useCallback(async () => {
    if (fullCrewLoaded) return;
    setFullCrewLoaded(true);
    const rows = await getSwrCached<StewardCrewRecord[]>(
      SWR_KEYS.CREW,
      () => fetchAllCrew<StewardCrewRecord>(supabase, 'id, first_name, last_name, sen_number, phone, last4_ssn')
    );
    if (rows.length > 0) {
      setCrew((prev) => {
        const m = new Map(prev.map((x) => [String(x.id), x]));
        rows.forEach((x) => m.set(String(x.id), x));
        return Array.from(m.values());
      });
    }
  }, [fullCrewLoaded]);

  const load = useCallback(async () => {
    const t0 = performance.now();
    const bundleRes = await supabase.rpc('get_steward_show_bundle', { p_show_id: showId });
    type StewardOrgData = {
      hdr_multiplier?: number | null;
      dispatch_sort_mode?: string | null;
      default_rules_json?: Record<string, unknown> | null;
    } | null;
    type StewardBundle = {
      show?: unknown;
      time_entries?: unknown[];
      labor_calls?: unknown[];
      shift_splits?: unknown[];
      contracts?: StewardContractRecord[];
      positions?: StewardPositionRecord[];
      skills?: Array<{ id: number; skill_name: string; skill_code?: string | null; level_number?: number | null }>;
      org_settings?: StewardOrgData;
    };
    const bundle = (!bundleRes.error ? (bundleRes.data as StewardBundle | null) : null);

    let sh: { data: unknown } = { data: bundle?.show ?? null };
    let ent: { data: unknown[] } = { data: bundle?.time_entries ?? [] };
    let lc: { data: unknown[] } = { data: bundle?.labor_calls ?? [] };
    let splitsRes: { data: unknown[] } = { data: bundle?.shift_splits ?? [] };
    let ctRows: StewardContractRecord[] = Array.isArray(bundle?.contracts) ? bundle.contracts : [];
    let posRows: StewardPositionRecord[] = Array.isArray(bundle?.positions) ? bundle.positions : [];
    let orgData: StewardOrgData = bundle?.org_settings ?? null;

    if (bundleRes.error || !bundle?.show) {
      const [shFb, entFb, lcFb, spFb, ctFb, posFb, orgFb] = await Promise.all([
        supabase.from('shows').select('id, project_name, event_series, job_number, status, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, report_col_labels, payroll_periods, pay_start_1, pay_end_1, event_id_p1, pay_start_2, pay_end_2, event_id_p2, venues(venue_name), employers!shows_employer_id_fkey(id, legal_name), rate_sheet:contracts!shows_rate_sheet_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)), contract:contracts!shows_contract_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate))').eq('id', showId).single(),
        supabase.from('steward_time_entries').select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec, crew_members!steward_time_entries_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn)').eq('show_id', showId),
        supabase.from('labor_calls').select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate, archived_position_title, call_assignments(id, call_id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn))').eq('show_id', showId).is('cancelled_at', null).order('call_start'),
        supabase.from('steward_shift_splits').select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate').eq('show_id', showId).order('split_index', { ascending: true }),
        getSwrCached<StewardContractRecord[]>(SWR_KEYS.CONTRACTS, async () => ((await supabase.from('contracts').select('id, parent_contract_id, contract_name, is_active, contract_end_date, vac_plan_rate, flex_plan_rate, ret_plan_rate, dues_rate, meal_penalty_trigger_hours, turnaround_window_hours, rules_json, parsing_rules, notes').order('contract_name')).data || []) as StewardContractRecord[]),
        getSwrCached<StewardPositionRecord[]>(SWR_KEYS.POSITIONS, async () => ((await supabase.from('positions').select('id, position_title, level_number').order('position_title')).data || []) as StewardPositionRecord[]),
        getSwrCached<StewardOrgData>(SWR_KEYS.ORG_SETTINGS, async () => {
          const r = await supabase.from('org_settings').select('hdr_multiplier, dispatch_sort_mode, default_rules_json').limit(1).maybeSingle();
          if (!r.error) return (r.data as StewardOrgData) || null;
          const r2 = await supabase.from('org_settings').select('hdr_multiplier, default_rules_json').limit(1).maybeSingle();
          return (r2.data as StewardOrgData) || null;
        }),
      ]);
      sh = { data: shFb.data ?? null }; ent = { data: entFb.data ?? [] }; lc = { data: lcFb.data ?? [] }; splitsRes = { data: spFb.data ?? [] };
      ctRows = ctFb; posRows = posFb; orgData = orgFb;
    } else {
      // Older RPC bundle shape compatibility: hydrate missing metadata from SWR cache
      if (ctRows.length === 0 || posRows.length === 0 || !orgData) {
        const [ctFb, posFb, orgFb] = await Promise.all([
          ctRows.length > 0
            ? Promise.resolve(ctRows)
            : getSwrCached<StewardContractRecord[]>(SWR_KEYS.CONTRACTS, async () => ((await supabase.from('contracts').select('id, parent_contract_id, contract_name, is_active, contract_end_date, vac_plan_rate, flex_plan_rate, ret_plan_rate, dues_rate, meal_penalty_trigger_hours, turnaround_window_hours, rules_json, parsing_rules, notes').order('contract_name')).data || []) as StewardContractRecord[]),
          posRows.length > 0
            ? Promise.resolve(posRows)
            : getSwrCached<StewardPositionRecord[]>(SWR_KEYS.POSITIONS, async () => ((await supabase.from('positions').select('id, position_title, level_number').order('position_title')).data || []) as StewardPositionRecord[]),
          orgData
            ? Promise.resolve(orgData)
            : getSwrCached<StewardOrgData>(SWR_KEYS.ORG_SETTINGS, async () => {
                const r = await supabase.from('org_settings').select('hdr_multiplier, dispatch_sort_mode, default_rules_json').limit(1).maybeSingle();
                if (!r.error) return (r.data as StewardOrgData) || null;
                const r2 = await supabase.from('org_settings').select('hdr_multiplier, default_rules_json').limit(1).maybeSingle();
                return (r2.data as StewardOrgData) || null;
              }),
        ]);
        ctRows = ctFb; posRows = posFb; orgData = orgFb;
      } else {
        setSwrCache(SWR_KEYS.CONTRACTS, ctRows);
        setSwrCache(SWR_KEYS.POSITIONS, posRows);
        if (orgData) setSwrCache(SWR_KEYS.ORG_SETTINGS, orgData);
        if (Array.isArray(bundle.skills) && bundle.skills.length > 0) {
          setSwrCache(SWR_KEYS.SKILLS, bundle.skills);
        }
      }
    }

    const showData: StewardShowRecord | null = (sh.data as StewardShowRecord | null) || null;
    const empObj = showData?.employers
      ? Array.isArray(showData.employers)
        ? showData.employers[0] || null
        : showData.employers
      : null;
    const rsObj = Array.isArray(showData?.rate_sheet) ? showData.rate_sheet[0] : showData?.rate_sheet;
    const ctObj = Array.isArray(showData?.contract) ? showData.contract[0] : showData?.contract;
    const activeRs = showData?.rate_sheet_id ? rsObj : ctObj;
    const embeddedRates = activeRs?.contract_level_rates || ctObj?.contract_level_rates || [];
    const embeddedOverrides = activeRs?.rate_sheet_position_overrides || ctObj?.rate_sheet_position_overrides || [];

    const entRows: StewardTimeEntryRecord[] = (ent.data || []) as StewardTimeEntryRecord[];
    const lcRows: StewardLaborCallRecord[] = (lc.data || []) as StewardLaborCallRecord[];
    const flatAsg: StewardAssignmentRecord[] = lcRows.flatMap((x) => x.call_assignments || []);

    // Extract assigned crew_members from bundle; only fetchCrewByIds if any assigned cm.sen_number === undefined
    const scopedCrew = new Map<string, StewardCrewRecord>();
    const missingStewardEmpIds: string[] = [];
    for (const e of entRows) {
      const cm = Array.isArray(e.crew_members) ? e.crew_members[0] : e.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
      if (e.employee_id && (!cm || cm.sen_number === undefined)) {
        missingStewardEmpIds.push(String(e.employee_id));
      }
    }
    for (const a of flatAsg) {
      const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
      if (a.employee_id && (!cm || cm.sen_number === undefined)) {
        missingStewardEmpIds.push(String(a.employee_id));
      }
    }
    if (missingStewardEmpIds.length > 0) {
      const uniqueMissing = Array.from(new Set(missingStewardEmpIds));
      const freshCrew = await fetchCrewByIds<StewardCrewRecord>(supabase, uniqueMissing, 'id, first_name, last_name, full_name, sen_number, phone, last4_ssn');
      for (const cm of freshCrew) {
        if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
      }
    }

    if (orgData) {
      if (orgData.hdr_multiplier != null) setHdrMult(Number(orgData.hdr_multiplier) || 2.5);
      setDispatchSortMode(
        normalizeDispatchSortMode(
          orgData.dispatch_sort_mode ??
            (orgData.default_rules_json as Record<string, unknown> | undefined)?.dispatch_sort_mode
        )
      );
    }
    console.info(`[Steward Load] show=${showId} loaded in ${(performance.now() - t0).toFixed(1)}ms (calls: ${lcRows.length}, entries: ${entRows.length}, missingCrewRefetched: ${missingStewardEmpIds.length})`);

    setShow(showData);
    setEmployer(empObj);
    setContracts(ctRows);
    setPositions(posRows);
    setEntries(entRows);
    setSplitShifts((splitsRes?.data || []) as SplitShiftItem[]);
    setCalls(lcRows);
    if (!autoDayPickedRef.current && lcRows.length > 60) {
      const days = Array.from(new Set(lcRows.map((x) => (x.call_start ? new Date(x.call_start).toLocaleDateString('en-CA') : '')).filter(Boolean))).sort();
      if (days.length > 1) {
        setDateFilter(days[0]);
        autoDayPickedRef.current = true;
      }
    }
    setAssignments(flatAsg);
    setLevelRates(embeddedRates);
    setPosOverrides(embeddedOverrides);
    const nextCrewArr = Array.from(scopedCrew.values());
    setCrew((prev) => {
      if (prev.length === 0) return nextCrewArr;
      const merged = new Map(prev.map((x) => [String(x.id), x]));
      scopedCrew.forEach((v, k) => merged.set(k, v));
      return Array.from(merged.values());
    });
    try {
      sessionStorage.setItem(
        `np_steward_snap_${showId}`,
        JSON.stringify({
          show: showData,
          employer: empObj,
          entries: entRows,
          calls: lcRows,
          assignments: flatAsg,
          crew: nextCrewArr,
          levelRates: embeddedRates,
          posOverrides: embeddedOverrides,
        })
      );
    } catch {}

    if (showData?.report_col_labels && typeof showData.report_col_labels === 'object') setColLabels(showData.report_col_labels);
    if (showData && !periodsLoadedRef.current) {
      setPayrollPeriods(hydratePayrollPeriods(showData));
      periodsLoadedRef.current = true;
    }
    if (orgData?.hdr_multiplier != null) setHdrMult(Number(orgData.hdr_multiplier) || 2.5);
    if (showData?.start_date) {
      const startStr = showData.start_date;
      setAddDate((d) => d || startStr);
    }

    // Non-blocking background multi-venue consecutive-day check scoped strictly to assigned employee_ids
    const assignedEmpIds = Array.from(scopedCrew.keys());
    if (showData?.start_date && assignedEmpIds.length > 0) {
      const minD = new Date(new Date(showData.start_date).getTime() - 14 * 86400000).toISOString().slice(0, 10);
      const maxD = new Date(new Date(showData.end_date || showData.start_date).getTime() + 14 * 86400000).toISOString().slice(0, 10);
      void supabase
        .from('steward_time_entries')
        .select('employee_id, date_worked, show_id, shows(id, employer_id, project_name, event_series, venues(venue_name))')
        .in('employee_id', assignedEmpIds)
        .gte('date_worked', minD)
        .lte('date_worked', maxD)
        .limit(2500)
        .then(({ data: hRows }) => {
          setEmpHistory(
            ((hRows || []) as StewardRawHistoryRow[]).map((r) => {
              const shRef = Array.isArray(r.shows) ? r.shows[0] : r.shows
              const venRef = shRef?.venues ? (Array.isArray(shRef.venues) ? shRef.venues[0] : shRef.venues) : null
              return {
                ...r,
                shows: shRef
                  ? {
                      ...shRef,
                      venue_name: venRef?.venue_name || null,
                    }
                  : null,
              }
            })
          );
        });
    } else {
      setEmpHistory([]);
    }
  }, [showId])
  useEffect(() => {
    let active = true;
    try {
      const rawSnap = sessionStorage.getItem(`np_steward_snap_${showId}`);
      if (rawSnap) {
        const snap = JSON.parse(rawSnap);
        if (snap?.show) setShow(snap.show);
        if (snap?.employer) setEmployer(snap.employer);
        if (Array.isArray(snap?.entries)) setEntries(snap.entries);
        if (Array.isArray(snap?.calls)) setCalls(snap.calls);
        if (Array.isArray(snap?.assignments)) setAssignments(snap.assignments);
        if (Array.isArray(snap?.crew)) setCrew(snap.crew);
        if (Array.isArray(snap?.levelRates)) setLevelRates(snap.levelRates);
        if (Array.isArray(snap?.posOverrides)) setPosOverrides(snap.posOverrides);
      }
    } catch {}
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    let t: ReturnType<typeof setTimeout> | null = null;
    const sched = () => { if (t) clearTimeout(t); t = setTimeout(() => { if (active) void load(); }, 1200); };
    const ch = supabase.channel(`steward-sync-${showId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'labor_calls', filter: `show_id=eq.${showId}` }, sched)
      .subscribe();
    return () => { active = false; if (t) clearTimeout(t); supabase.removeChannel(ch); };
  }, [load, showId])
  const contractId = show?.rate_sheet_id || show?.contract_id
  const activeContract = useMemo(() => contracts.find((c) => String(c.id) === String(contractId)), [contracts, contractId])
  const governingMasterCbaId = show?.master_contract_id || activeContract?.parent_contract_id || null
  const canShowStewardCba = true

  useEffect(() => {
    const parentId = governingMasterCbaId
    if (!parentId || !canShowStewardCba) return
    let active = true
    void supabase
      .from('master_contracts')
      .select('id, local_id, employer_id, title, contract_start_date, contract_end_date, clauses_json, default_rules_json, raw_text, pdf_storage_path, pdf_file_name, notes, is_test')
      .eq('id', parentId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return
        if (!data) {
          setLoadedMasterCba(null)
          return
        }
        const raw = data as unknown as MasterContractRecord
        setLoadedMasterCba({
          ...raw,
          clauses_json: normalizeClauses(raw.clauses_json),
          default_rules_json:
            raw.default_rules_json && typeof raw.default_rules_json === 'object'
              ? raw.default_rules_json
              : {},
        })
      })
    return () => {
      active = false
    }
  }, [governingMasterCbaId, canShowStewardCba])

  const linkedMasterCba = useMemo(
    () =>
      governingMasterCbaId &&
      loadedMasterCba?.id === governingMasterCbaId
        ? loadedMasterCba
        : null,
    [governingMasterCbaId, loadedMasterCba]
  )
  const visibleContracts = useMemo(() => contracts.filter((c) => showArchived || (c.is_active !== false && !/^(xxxx|zzzz)/i.test(c.name || c.contract_name || ''))), [contracts, showArchived])
  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const posOptions = useMemo(() => positions.map((p) => <option key={p.id} value={p.id}>{p.position_title}</option>), [positions])
  const sortedCrew = useMemo(() => Array.from(new Map(crew.map((x) => [String(x.id), x])).values()).sort((a, b) => (a.last_name || '').localeCompare(b.last_name || '') || (a.first_name || '').localeCompare(b.first_name || '')), [crew])
  const posOverridesMap = useMemo(() => {
    const m = new Map<number, StewardPosOverrideRecord>()
    for (const o of posOverrides) {
      m.set(Number(o.position_id), o)
    }
    return m
  }, [posOverrides])
  const levelRatesMap = useMemo(() => {
    const m = new Map<string, StewardLevelRateRecord>()
    for (const r of levelRates) {
      const cidKey = String(r.contract_id || r.rate_sheet_id || '')
      const lvlNum = Number(r.level_number ?? r.level ?? 0)
      if (cidKey && lvlNum > 0) m.set(`${cidKey}_${lvlNum}`, r)
    }
    return m
  }, [levelRates])
  const resolvePosRate = useCallback((
    posId: string | number | null | undefined,
    fallbackLvl = 1,
    explicitLevelOverride?: number | null
  ) => {
    const pid = Number(posId || 0);
    const p = posMap.get(pid);
    const ov = posOverridesMap.get(pid);
    const hasExplicitLvl =
      explicitLevelOverride != null &&
      Number.isFinite(Number(explicitLevelOverride)) &&
      Number(explicitLevelOverride) >= 1 &&
      Number(explicitLevelOverride) <= 30;
    const lvl = hasExplicitLvl
      ? Math.round(Number(explicitLevelOverride))
      : Number(ov?.override_level || p?.level_number || fallbackLvl || 1);
    const lr = contractId ? levelRatesMap.get(`${String(contractId)}_${lvl}`) : undefined;
    const useOvHourly =
      ov?.override_hourly_rate != null &&
      (!hasExplicitLvl || Number(ov.override_level || 0) === lvl);
    const base = useOvHourly ? Number(ov!.override_hourly_rate) : Number(lr?.base_pay_rate ?? lr?.base_rate ?? 0);
    const showRate = Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0);
    return { lvl, base, showRate, isOverride: Boolean(hasExplicitLvl || ov) };
  }, [posMap, posOverridesMap, levelRatesMap, contractId]);

  // Pre-index all sorted rows & build O(1) rowsByDateMap keyed by 'ALL' + each 'YYYY-MM-DD'
  const allSortedStewardRows: StewardGridRow[] = useMemo(() => {
    const t0 = performance.now()
    const inactiveSet = new Set(['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'])
    const activeAsgByCall = new Map<string, StewardAssignmentRecord[]>()
    for (let i = 0; i < assignments.length; i++) {
      const a = assignments[i]
      if (inactiveSet.has((a.status || '').toUpperCase())) continue
      const cid = String(a.call_id)
      const list = activeAsgByCall.get(cid)
      if (list) list.push(a)
      else activeAsgByCall.set(cid, [a])
    }

    const entriesByEmpDate = new Map<string, StewardTimeEntryRecord[]>()
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]
      if (!e.employee_id) continue
      const key = `${String(e.employee_id)}_${String(e.date_worked)}`
      const list = entriesByEmpDate.get(key)
      if (list) list.push(e)
      else entriesByEmpDate.set(key, [e])
    }

    const usedEntryIds = new Set<string>()
    const slotRows: StewardGridRow[] = calls.flatMap((c) => {
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
      const cAsg = activeAsgByCall.get(String(c.id)) ?? []
      const dateStr = c.call_start ? new Date(c.call_start).toLocaleDateString('en-CA') : (show?.start_date || '')
      return Array.from({ length: qty }, (_, idx): StewardGridRow => {
        const a = cAsg[idx] || null
        const empId = a?.employee_id || null
        let existing: StewardTimeEntryRecord | null = null
        if (empId) {
          const candidates = entriesByEmpDate.get(`${String(empId)}_${dateStr}`)
          if (candidates) {
            for (let k = 0; k < candidates.length; k++) {
              const cand = candidates[k]
              if (!usedEntryIds.has(String(cand.id))) {
                existing = cand
                usedEntryIds.add(String(cand.id))
                break
              }
            }
          }
        }
        const activePosId = existing?.position_id ?? c.position_id ?? null
        const rowLevelOverride = existing?.level_number ?? c.resolved_level ?? null
        const resolved = resolvePosRate(activePosId, 1, rowLevelOverride)
        const lvl = resolved.lvl
        const lr = contractId ? levelRatesMap.get(`${String(contractId)}_${lvl}`) : undefined
        const resolvedTimes = resolveStewardRowTimes({
          savedStart: existing?.start_time,
          savedEnd: existing?.end_time,
          callStart: c.call_start,
          callStartTime: c.start_time,
        })
        return {
          rowKey: a ? `asg-${a.id}` : `slot-${c.id}-${idx}`,
          entryId: existing?.id || null, callId: c.id, slotLabel: qty > 1 ? `#${idx + 1}/${qty}` : '',
          employee_id: empId, asgStatus: a?.status || null, position_id: activePosId,
          archived_position_title: existing?.archived_position_title ?? c.archived_position_title ?? null,
          date_worked: dateStr, start_time: resolvedTimes.start_time, end_time: resolvedTimes.end_time, level_number: lvl,
          base_rate: contractId ? (resolved.base || Number(c.base_pay_rate ?? c.rate_per_hour ?? 0) || Number(existing?.base_rate || 0)) : (Number(existing?.base_rate || 0) || Number(c.base_pay_rate ?? c.rate_per_hour ?? 0) || resolved.base),
          show_call_rate: contractId ? (resolved.showRate || Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0) || Number(existing?.show_call_rate || 0)) : (Number(existing?.show_call_rate || 0) || Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0)),
          st_hours: existing?.st_hours ?? 0, ot_hours: existing?.ot_hours ?? 0, dt_hours: existing?.dt_hours ?? 0, meals: existing?.meals ?? null, hdr_hours: existing?.hdr_hours ?? 0,
          mp_hours: existing?.mp_hours ?? 0, num_show_calls: existing?.num_show_calls ?? 0, num_ext_shows: existing?.num_ext_shows ?? 0,
          attendance_status: existing?.attendance_status || 'ON_TIME', late_minutes: existing?.late_minutes ?? 0, special_rate: existing?.special_rate ?? 0, special_rate_hours: existing?.special_rate_hours ?? 0,
          sp_sho1_hours: existing?.sp_sho1_hours ?? 0, sp_sho1_rate: existing?.sp_sho1_rate ?? 0, sp_sho2_hours: existing?.sp_sho2_hours ?? 0, sp_sho2_rate: existing?.sp_sho2_rate ?? 0, special_rate2: existing?.special_rate2 ?? 0, special_rate2_hours: existing?.special_rate2_hours ?? 0, ta_rate1: existing?.ta_rate1 ?? 0, ta_rate1_hours: existing?.ta_rate1_hours ?? 0, ta_rate_spec: existing?.ta_rate_spec ?? 0,
        }
      })
    })
    const walkIns: StewardGridRow[] = entries.filter((e) => !usedEntryIds.has(String(e.id))).map((e): StewardGridRow => {
      const r = resolvePosRate(e.position_id, e.level_number || 1)
      const wt = resolveStewardRowTimes({ savedStart: e.start_time, savedEnd: e.end_time })
      return {
        rowKey: `ent-${e.id}`,
        entryId: e.id,
        slotLabel: 'Walk-In',
        employee_id: e.employee_id ?? null,
        asgStatus: 'WALK-IN',
        position_id: e.position_id ?? null,
        archived_position_title: e.archived_position_title ?? null,
        date_worked: e.date_worked,
        start_time: wt.start_time,
        end_time: wt.end_time,
        level_number: contractId ? r.lvl : Number(e.level_number || 1),
        base_rate: contractId && r.base ? r.base : Number(e.base_rate || 0),
        show_call_rate: contractId && r.showRate ? r.showRate : Number(e.show_call_rate || 0),
        st_hours: e.st_hours ?? 0,
        ot_hours: e.ot_hours ?? 0,
        dt_hours: e.dt_hours ?? 0,
        meals: e.meals ?? null,
        hdr_hours: e.hdr_hours ?? 0,
        mp_hours: e.mp_hours ?? 0,
        num_show_calls: e.num_show_calls ?? 0,
        num_ext_shows: e.num_ext_shows ?? 0,
        attendance_status: e.attendance_status || 'ON_TIME',
        late_minutes: e.late_minutes ?? 0,
        special_rate: e.special_rate ?? 0,
        special_rate_hours: e.special_rate_hours ?? 0,
        sp_sho1_hours: e.sp_sho1_hours ?? 0,
        sp_sho1_rate: e.sp_sho1_rate ?? 0,
        sp_sho2_hours: e.sp_sho2_hours ?? 0,
        sp_sho2_rate: e.sp_sho2_rate ?? 0,
        special_rate2: e.special_rate2 ?? 0,
        special_rate2_hours: e.special_rate2_hours ?? 0,
        ta_rate1: e.ta_rate1 ?? 0,
        ta_rate1_hours: e.ta_rate1_hours ?? 0,
        ta_rate_spec: e.ta_rate_spec ?? 0,
      }
    })
    const rawAll: StewardGridRow[] = [...slotRows, ...walkIns]
    const activePp = getActivePayrollPeriod(payrollPeriods)
    const ppFiltered = !activePp ? rawAll : rawAll.filter((r) => isDateInPayrollPeriod(r.date_worked, activePp))
    const cmpLastName = (a: StewardGridRow, b: StewardGridRow) => {
      const wa = a.employee_id ? crewMap.get(String(a.employee_id)) : null
      const wb = b.employee_id ? crewMap.get(String(b.employee_id)) : null
      if (!wa && !wb) return 0; if (!wa) return 1; if (!wb) return -1
      return (wa.last_name || '').localeCompare(wb.last_name || '') || (wa.first_name || '').localeCompare(wb.first_name || '')
    }
    const getSkillName = (r: StewardGridRow) => posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
    const cmpSeniority = (a: StewardGridRow, b: StewardGridRow) => {
      const wa = a.employee_id ? crewMap.get(String(a.employee_id)) : null
      const wb = b.employee_id ? crewMap.get(String(b.employee_id)) : null
      if (!wa && !wb) return 0; if (!wa) return 1; if (!wb) return -1
      const sa = wa.sen_number != null && wa.sen_number !== '' && Number.isFinite(Number(wa.sen_number)) ? Number(wa.sen_number) : Number.POSITIVE_INFINITY
      const sb = wb.sen_number != null && wb.sen_number !== '' && Number.isFinite(Number(wb.sen_number)) ? Number(wb.sen_number) : Number.POSITIVE_INFINITY
      if (sa !== sb) return sa - sb
      return cmpLastName(a, b)
    }
    const cmpDispatchOrder = (a: StewardGridRow, b: StewardGridRow) => {
      if (dispatchSortMode === 'CALL_LIST') {
        return (
          String(a.date_worked || '').localeCompare(String(b.date_worked || '')) ||
          String(a.start_time || '').localeCompare(String(b.start_time || '')) ||
          cmpLastName(a, b)
        )
      }
      return cmpSeniority(a, b)
    }
    const innerSort = (a: StewardGridRow, b: StewardGridRow) => {
      if (viewMode === 'DATE') return String(a.date_worked || '').localeCompare(String(b.date_worked || '')) || cmpDispatchOrder(a, b)
      if (viewMode === 'SEN') return cmpDispatchOrder(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || ''))
      if (viewMode === 'AZ' || viewMode === 'SKILL') return cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || ''))
      return 0
    }
    let sorted: StewardGridRow[] = ppFiltered
    if (groupBySkill) {
      const skillOrder = Array.from(new Set(ppFiltered.map(getSkillName))).sort((a, b) => a.localeCompare(b))
      const skillRank = new Map<string, number>()
      skillOrder.forEach((s, i) => skillRank.set(s, i))
      sorted = [...ppFiltered].sort((a, b) => ((skillRank.get(getSkillName(a)) ?? 0) - (skillRank.get(getSkillName(b)) ?? 0)) || innerSort(a, b))
    } else if (viewMode === 'SKILL') {
      sorted = [...ppFiltered].sort((a, b) => getSkillName(a).localeCompare(getSkillName(b)) || cmpDispatchOrder(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || '')))
    } else if (viewMode === 'DATE' || viewMode === 'AZ' || viewMode === 'SEN') {
      sorted = [...ppFiltered].sort(innerSort)
    }
    console.info(`[Steward Index] built ${sorted.length} sorted rows in ${(performance.now() - t0).toFixed(2)}ms`)
    return sorted
  }, [calls, assignments, entries, show, posMap, levelRatesMap, contractId, viewMode, dispatchSortMode, groupBySkill, payrollPeriods, crewMap, resolvePosRate])

  const rowsByDateMap = useMemo<Map<string, StewardGridRow[]>>(() => {
    const map = new Map<string, StewardGridRow[]>()
    map.set('ALL', allSortedStewardRows)
    for (let i = 0; i < allSortedStewardRows.length; i++) {
      const row = allSortedStewardRows[i]
      const dayKey = String(row.date_worked || '').slice(0, 10)
      if (!dayKey) continue
      const bucket = map.get(dayKey)
      if (bucket) bucket.push(row)
      else map.set(dayKey, [row])
    }
    return map
  }, [allSortedStewardRows])

  const showDates = useMemo(() => {
    const keys: string[] = []
    for (const k of rowsByDateMap.keys()) {
      if (k !== 'ALL') keys.push(k)
    }
    return keys.sort()
  }, [rowsByDateMap])

  const baseGridRows: StewardGridRow[] = useMemo(() => {
    const scoped = rowsByDateMap.get(dateFilter) ?? EMPTY_STEWARD_ROWS
    const q = gridSearch.trim().toLowerCase()
    if (!q) return scoped
    return scoped.filter((r) => {
      const w = r.employee_id ? crewMap.get(String(r.employee_id)) : null
      const skill = posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || ''
      const hay = `${w?.last_name || ''} ${w?.first_name || ''} ${w?.first_name || ''} ${w?.last_name || ''} ${w?.sen_number ?? ''} ${skill} ${r.date_worked || ''} ${r.attendance_status || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [rowsByDateMap, dateFilter, gridSearch, crewMap, posMap])

  const gridRows: StewardGridRow[] = useMemo(() => {
    if (Object.keys(drafts).length === 0) return baseGridRows
    return baseGridRows.map((r) => (drafts[r.rowKey] ? ({ ...r, ...drafts[r.rowKey] } as StewardGridRow) : r))
  }, [baseGridRows, drafts])

  const extraRowsCount = useMemo(() => gridRows.filter((e) => Number(e.sp_sho1_hours || 0) || Number(e.sp_sho1_rate || 0) || Number(e.sp_sho2_hours || 0) || Number(e.sp_sho2_rate || 0) || Number(e.special_rate || 0) || Number(e.special_rate_hours || 0) || Number(e.special_rate2 || 0) || Number(e.special_rate2_hours || 0) || Number(e.ta_rate1 || 0) || Number(e.ta_rate1_hours || 0) || Number(e.ta_rate_spec || 0)).length, [gridRows])
  const showExtraRates = showExtraRatesOverride ?? extraRowsCount > 0

  const effectiveRules = useMemo(
    () =>
      resolveContractRules(
        activeContract?.rules_json,
        activeContract?.parsing_rules,
        linkedMasterCba?.default_rules_json
      ),
    [activeContract, linkedMasterCba]
  )

  const activeConsecutiveScope = useMemo(
    () => normalizeConsecutiveDayScope(effectiveRules.consecutive_day_scope, 'BOTH'),
    [effectiveRules]
  )

  const exposureRadar = useMemo(() => {
    const showVenue = show?.venues
      ? (Array.isArray(show.venues) ? show.venues[0]?.venue_name : show.venues?.venue_name) || null
      : null
    return computeMultiVenueExposureRadar({
      show: show ? { ...show, venue_name: showVenue } : null,
      gridRows,
      historyRows: empHistory,
      crewMap,
      rules: {
        alert6thDay: effectiveRules.alert_6th_day !== false,
        alert7thDay: effectiveRules.alert_7th_day !== false,
        consecutiveDayScope: activeConsecutiveScope,
      },
    })
  }, [show, gridRows, empHistory, crewMap, effectiveRules, activeConsecutiveScope])

  const prePayrollAudit = useMemo(
    () =>
      auditStewardPayroll({
        gridRows,
        calls,
        crewMap,
        adpDone,
        rules: {
          mealPenaltyAfterHours: Number(
            effectiveRules.meal_penalty_after_hours ?? activeContract?.meal_penalty_trigger_hours ?? 5
          ),
          overnightDtStart: effectiveRules.overnight_dt_start || '00:00',
          overnightDtEnd: effectiveRules.overnight_dt_end || '07:00',
          dailyOtAfterHours: Number(effectiveRules.daily_ot_after_hours ?? 8),
        },
      }),
    [gridRows, calls, crewMap, adpDone, effectiveRules, activeContract]
  )

  async function saveRowPatch(row: StewardGridRow, patch: StewardDraftPatch, skipReload = false) {
    const empId = row.employee_id || null
    if (!empId && !row.entryId) { setSaveMsg('Assign a tech in Dispatch (or add as Walk-In) before entering hours on an OPEN slot.'); return false }
    const normalizedPatch: StewardDraftPatch = { ...patch }
    if ('meals' in normalizedPatch) {
      const rawM = normalizedPatch.meals
      if (rawM === '' || rawM === null || rawM === undefined) {
        normalizedPatch.meals = null
      } else {
        const parsedM = Number(rawM)
        normalizedPatch.meals = Number.isFinite(parsedM) && parsedM >= 0 ? parsedM : null
      }
    }
    for (const tf of ['start_time', 'end_time'] as const) {
      if (tf in normalizedPatch) {
        const res = normalizeCompactTimeInput(normalizedPatch[tf] != null ? String(normalizedPatch[tf]) : null)
        if (res.valid) {
          normalizedPatch[tf] = res.normalized
        } else {
          delete normalizedPatch[tf]
        }
      }
    }
    if (Object.keys(normalizedPatch).length === 0) return false
    let savedRecord: StewardTimeEntryRecord | null = null
    if (row.entryId) {
      const { data: updData, error: updErr } = await supabase.from('steward_time_entries').update(normalizedPatch).eq('id', row.entryId).select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec').maybeSingle()
      if (updErr) { const friendly = formatDbError(updErr, 'Could not save time entry changes. Please try again.'); await appAlert(friendly.message, { title: friendly.title }); return false }
      savedRecord = (updData as StewardTimeEntryRecord | null) || null
    } else {
      const { data: insData, error: insErr } = await supabase.from('steward_time_entries').insert({
        show_id: showId, employee_id: empId, position_id: row.position_id, date_worked: row.date_worked,
        start_time: row.start_time || null, end_time: row.end_time || null,
        level_number: row.level_number, base_rate: row.base_rate, show_call_rate: row.show_call_rate,
        st_hours: row.st_hours, ot_hours: row.ot_hours, dt_hours: row.dt_hours, meals: row.meals ?? null, hdr_hours: row.hdr_hours ?? 0, mp_hours: row.mp_hours, num_show_calls: row.num_show_calls,
        num_ext_shows: row.num_ext_shows ?? 0, special_rate: row.special_rate ?? 0, special_rate_hours: row.special_rate_hours ?? 0,
        ta_rate1: row.ta_rate1 ?? 0, ta_rate1_hours: row.ta_rate1_hours ?? 0, ta_rate_spec: row.ta_rate_spec ?? 0, sp_sho1_hours: row.sp_sho1_hours ?? 0, sp_sho1_rate: row.sp_sho1_rate ?? 0, sp_sho2_hours: row.sp_sho2_hours ?? 0, special_rate2: row.special_rate2 ?? 0, special_rate2_hours: row.special_rate2_hours ?? 0, ...normalizedPatch,
      }).select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec').single()
      if (insErr) { const friendly = formatDbError(insErr, 'Could not save new time entry. Please try again.'); await appAlert(friendly.message, { title: friendly.title }); return false }
      savedRecord = (insData as StewardTimeEntryRecord | null) || null
    }
    const wRec = empId ? crewMap.get(String(empId)) : null
    const techLabel = wRec ? `${wRec.last_name || ''}, ${wRec.first_name || ''}`.replace(/^,\s*|,\s*$/g, '') : empId ? `Tech #${String(empId).slice(0, 8)}` : 'Unassigned'
    const patchSummary = formatStewardPatchSummary(normalizedPatch)
    const auditCtx = stewardAuditCtxRef.current
    recordShowAuditLog(supabase, {
      actorUserId: auditCtx.actorUserId,
      actorCrewId: auditCtx.actorCrewId,
      actorName: auditCtx.actorName,
      targetCrewId: empId,
      action: row.entryId ? 'Steward Hours Edited' : 'Steward Entry Saved',
      entityType: 'steward_entry',
      entityId: savedRecord?.id || row.entryId || row.rowKey,
      showId,
      showName: auditCtx.showName,
      summary: `${techLabel} (${row.date_worked}): ${patchSummary}`,
      tone: 'success',
      details: { date_worked: row.date_worked, patch: normalizedPatch },
    })
    if (!skipReload) {
      setSaveMsg('Saved'); await load()
    } else if (savedRecord) {
      setEntries((prev) => {
        const idx = prev.findIndex((x) => String(x.id) === String(savedRecord!.id))
        if (idx >= 0) { const copy = [...prev]; copy[idx] = { ...copy[idx], ...savedRecord! }; return copy }
        return [...prev, savedRecord!]
      })
    }
    setDrafts((prev) => { const n = { ...prev }; delete n[row.rowKey]; return n })
    return true
  }

  async function commitAllPayroll() {
    const keys = Object.keys(drafts)
    if (!keys.length) { setSaveMsg(''); triggerSavedFlash(); await load(); return }
    setSaving(true)
    for (const k of keys) {
      const r = gridRows.find((x) => x.rowKey === k)
      if (r) await saveRowPatch(r, drafts[k], true)
    }
    setSaving(false); setSaveMsg(''); triggerSavedFlash(); await load()
  }

  async function addWalkIn(e: React.FormEvent) {
    e.preventDefault(); if (!addEmpId) return;
    const targetDate = addDate || show?.start_date || new Date().toLocaleDateString('en-CA');
    const posIdNum = addPosId ? Number(addPosId) : null;
    const { lvl, base, showRate } = resolvePosRate(posIdNum, 1);
    const activeAsg = assignments.filter(
      (a) =>
        !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'].includes(
          (a.status || '').toUpperCase()
        )
    );
    let targetCall = calls.find((lc) => {
      const lcDate = lc.call_start ? new Date(lc.call_start).toLocaleDateString('en-CA') : (show?.start_date || '');
      if (lcDate !== targetDate) return false;
      if (posIdNum && Number(lc.position_id) !== posIdNum) return false;
      const filled = activeAsg.filter((a) => a.call_id === lc.id).length;
      return filled < Math.max(1, Number(lc.headcount_needed) || 1);
    });
    if (!targetCall) {
      const startIso = `${targetDate}T08:00:00`;
      const endIso = `${targetDate}T23:59:00`;
      const { data: newCall, error: callErr } = await supabase.from('labor_calls').insert({
        show_id: showId, position_id: posIdNum, resolved_level: lvl, call_phase: 'Walk-In',
        call_start: new Date(startIso).toISOString(), call_end: new Date(endIso).toISOString(),
        headcount_needed: 1, base_pay_rate: base || 0, call_instructions: 'Added by Steward (Walk-In)',
        dispatch_status: 'published', current_wave_number: 1,
      }).select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate').single();
      if (callErr) { const friendly = formatDbError(callErr, 'Could not create the walk-in labor call. Please try again.'); await appAlert(friendly.message, { title: friendly.title }); return; }
      targetCall = newCall;
    }
    if (targetCall?.id) {
      const nowIso = new Date().toISOString();
      const { error: asgErr } = await supabase.from('call_assignments').upsert(
        {
          call_id: targetCall.id,
          employee_id: addEmpId,
          status: 'confirmed',
          response_code: 1,
          offered_at: nowIso,
          responded_at: nowIso,
        },
        { onConflict: 'call_id,employee_id' }
      );
      if (asgErr) { const friendly = formatDbError(asgErr, 'Could not assign the walk-in technician. Please try again.'); await appAlert(friendly.message, { title: friendly.title }); return; }
    }
    const walkInStartHHMM = extractCallStartHHMM(targetCall) || null;
    const { error: entErr } = await supabase.from('steward_time_entries').insert({
      show_id: showId, employee_id: addEmpId, position_id: posIdNum || targetCall?.position_id || null,
      date_worked: targetDate, start_time: walkInStartHHMM, end_time: null, level_number: lvl, base_rate: base || 0, show_call_rate: showRate || 0,
      st_hours: 0, ot_hours: 0, dt_hours: 0, meals: null, hdr_hours: 0, mp_hours: 0, num_show_calls: 0,
    });
    if (entErr) {
      const friendly = formatDbError(entErr)
      await appAlert(friendly.message, { title: friendly.title })
      return
    }
    const walkInCrew = crewMap.get(String(addEmpId))
    const walkInName = walkInCrew
      ? `${walkInCrew.last_name || ''}, ${walkInCrew.first_name || ''}`.replace(/^,\s*|,\s*$/g, '')
      : `Tech #${String(addEmpId).slice(0, 8)}`
    const walkInPos = posIdNum ? posMap.get(posIdNum)?.position_title : null
    const walkInAuditCtx = stewardAuditCtxRef.current
    recordShowAuditLog(supabase, {
      actorUserId: walkInAuditCtx.actorUserId,
      actorCrewId: walkInAuditCtx.actorCrewId,
      actorName: walkInAuditCtx.actorName,
      targetCrewId: addEmpId,
      action: 'Steward Walk-In Added',
      entityType: 'assignment',
      entityId: targetCall?.id || showId,
      showId,
      showName: walkInAuditCtx.showName,
      summary: `Added Walk-In ${walkInName}${walkInPos ? ` (${walkInPos})` : ''} on ${targetDate}`,
      tone: 'success',
    })
    setAddEmpId(''); load();
  }

  const splitsByRowKey = useMemo(() => {
    const map: Record<string, SplitShiftItem[]> = {}
    for (const s of splitShifts) {
      if (!map[s.row_key]) map[s.row_key] = []
      map[s.row_key].push(s)
    }
    return map
  }, [splitShifts])

  const handleAddSplitShift = useCallback(
    async (rowKey: string) => {
      const existing = splitsByRowKey[rowKey] || []
      if (existing.length >= 3) {
        await appAlert('A maximum of 3 split shifts can be added per employee row.', {
          title: 'Maximum Split Shifts Reached',
        })
        return
      }

      const parentRow = gridRows.find((r) => r.rowKey === rowKey)
      if (!parentRow) return

      const defaultPosId = parentRow.position_id ?? (positions[0]?.id || null)
      const resolved = resolvePosRate(defaultPosId, 1)

      const tempId = `temp-${Date.now()}`
      const newSplit: SplitShiftItem = {
        id: tempId,
        show_id: showId,
        row_key: rowKey,
        employee_id: parentRow.employee_id,
        date_worked: parentRow.date_worked,
        entry_id: parentRow.entryId,
        position_id: defaultPosId,
        split_index: existing.length,
        start_time: null,
        end_time: null,
        meals: 0,
        st_hours: 0,
        ot_hours: 0,
        dt_hours: 0,
        base_rate: resolved.base,
      }

      setSplitShifts((prev) => [...prev, newSplit])

      const { data, error } = await supabase
        .from('steward_shift_splits')
        .insert({
          show_id: showId,
          row_key: rowKey,
          employee_id: parentRow.employee_id,
          date_worked: parentRow.date_worked,
          entry_id: parentRow.entryId,
          position_id: defaultPosId,
          split_index: existing.length,
          start_time: null,
          end_time: null,
          meals: 0,
          st_hours: 0,
          ot_hours: 0,
          dt_hours: 0,
          base_rate: resolved.base,
        })
        .select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate')
        .single()

      if (error) {
        const friendly = formatDbError(error)
        await appAlert(friendly.message, { title: friendly.title })
        setSplitShifts((prev) => prev.filter((s) => s.id !== tempId))
      } else if (data) {
        setSplitShifts((prev) =>
          prev.map((s) => (s.id === tempId ? (data as SplitShiftItem) : s))
        )
      }
    },
    [splitsByRowKey, gridRows, positions, resolvePosRate, showId]
  )

  const handleRemoveSplitShift = useCallback(
    async (rowKey: string, splitIndex: number) => {
      const existing = splitsByRowKey[rowKey] || []
      const target = existing[splitIndex]
      if (!target) return

      setSplitShifts((prev) => {
        const filtered = prev.filter((s) => s !== target && (!target.id || s.id !== target.id))
        return filtered.map((s) => {
          if (s.row_key === rowKey && s.split_index > splitIndex) {
            return { ...s, split_index: s.split_index - 1 }
          }
          return s
        })
      })

      if (target.id && !target.id.startsWith('temp-')) {
        const { error } = await supabase
          .from('steward_shift_splits')
          .delete()
          .eq('id', target.id)

        if (error) {
          const friendly = formatDbError(error)
          await appAlert(friendly.message, { title: friendly.title })
          load()
        }
      }
    },
    [splitsByRowKey, load]
  )

  const handleUpdateSplitShift = useCallback(
    async (rowKey: string, splitIndex: number, patch: Partial<SplitShiftItem>) => {
      const existing = splitsByRowKey[rowKey] || []
      const target = existing[splitIndex]
      if (!target) return

      const updated: SplitShiftItem = { ...target, ...patch }

      setSplitShifts((prev) =>
        prev.map((s) => {
          if (s === target || (s.id && target.id && s.id === target.id)) {
            return updated
          }
          return s
        })
      )

      if (target.id && !target.id.startsWith('temp-')) {
        const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() }
        if (patch.position_id !== undefined) dbPatch.position_id = patch.position_id
        if (patch.base_rate !== undefined) dbPatch.base_rate = patch.base_rate
        if (patch.start_time !== undefined) dbPatch.start_time = patch.start_time
        if (patch.end_time !== undefined) dbPatch.end_time = patch.end_time
        if (patch.meals !== undefined) dbPatch.meals = patch.meals
        if (patch.st_hours !== undefined) dbPatch.st_hours = patch.st_hours
        if (patch.ot_hours !== undefined) dbPatch.ot_hours = patch.ot_hours
        if (patch.dt_hours !== undefined) dbPatch.dt_hours = patch.dt_hours

        const { error } = await supabase
          .from('steward_shift_splits')
          .update(dbPatch)
          .eq('id', target.id)

        if (error) {
          const friendly = formatDbError(error)
          await appAlert(friendly.message, { title: friendly.title })
        }
      }
    },
    [splitsByRowKey]
  )

  const pct = (v: unknown) => { const n = Number(v || 0); return n > 1 ? n / 100 : n }
  const calcRow = useCallback(
    (e: StewardGridRow) => {
      const splits = splitsByRowKey[e.rowKey] || []
      const dailyOtThreshold = Number(effectiveRules?.daily_ot_after_hours ?? 8)
      const dailyDtThreshold = Number(effectiveRules?.daily_dt_after_hours ?? 12)
      const otMult = 1.5
      const dtMult = 2.0

      const baseRes = calculateShiftPayroll(
        {
          cRate: Number(e.base_rate || 0),
          showCallRate: Number(e.show_call_rate || 0),
          stHours: Number(e.st_hours || 0),
          otHours: Number(e.ot_hours || 0),
          dtHours: Number(e.dt_hours || 0),
          hdtHours: Number(e.hdr_hours || 0),
          mpHours: Number(e.mp_hours || 0),
          numShowCalls: Number(e.num_show_calls || 0),
          numExtShows: Number(e.num_ext_shows || 0),
          spSho1Hours: Number(e.sp_sho1_hours || 0),
          spSho1Rate: Number(e.sp_sho1_rate || 0),
          spSho2Hours: Number(e.sp_sho2_hours || 0),
          spSho2Rate: Number(e.sp_sho2_rate || 0),
          specialRate: Number(e.special_rate || 0),
          specialRateHours: Number(e.special_rate_hours || 0),
          specialRate2: Number(e.special_rate2 || 0),
          specialRate2Hours: Number(e.special_rate2_hours || 0),
          taRate1: Number(e.ta_rate1 || 0),
          taRate1Hours: Number(e.ta_rate1_hours || 0),
          taRateSpec: Number(e.ta_rate_spec || 0),
          meals: e.meals == null || e.meals === '' ? null : Number(e.meals),
        },
        {
          vacPlanRate: activeContract?.vac_plan_rate,
          flexPlanRate: activeContract?.flex_plan_rate,
          retPlanRate: activeContract?.ret_plan_rate,
          duesRate: activeContract?.dues_rate,
        },
        { hdtMultiplier: hdrMult }
      )

      if (splits.length === 0) {
        return {
          sub: baseRes.CSubTotal,
          vac: baseRes.VacTot,
          gross: baseRes.Gross,
          flex: baseRes.Flex,
          ret: baseRes.Ret401k,
          dues: baseRes.Dues,
          cumStHours: Number(e.st_hours || 0),
          cumOtHours: Number(e.ot_hours || 0),
          cumDtHours: Number(e.dt_hours || 0),
          cumMeals: Number(e.meals || 0),
        }
      }

      // Sum daily hours across main shift + all added sub-rows
      const mainWorked = Number(e.st_hours || 0) + Number(e.ot_hours || 0) + Number(e.dt_hours || 0)
      let accumHours = mainWorked

      let splitEarningsTotal = 0
      let splitStHoursTotal = 0
      let splitOtHoursTotal = 0
      let splitDtHoursTotal = 0
      let splitMealsTotal = 0

      for (const sp of splits) {
        let spDuration = 0
        if (sp.start_time && sp.end_time) {
          const [sh, sm] = sp.start_time.split(':').map(Number)
          const [eh, em] = sp.end_time.split(':').map(Number)
          if (Number.isFinite(sh) && Number.isFinite(sm) && Number.isFinite(eh) && Number.isFinite(em)) {
            let sMin = sh * 60 + sm
            let eMin = eh * 60 + em
            if (eMin < sMin) eMin += 24 * 60
            spDuration = Math.max(0, Math.round(((eMin - sMin) / 60) * 100) / 100)
          }
        } else if (sp.st_hours || sp.ot_hours || sp.dt_hours) {
          spDuration = Number(sp.st_hours || 0) + Number(sp.ot_hours || 0) + Number(sp.dt_hours || 0)
        }

        // Tier split duration into ST, OT, DT based on cumulative daily hours
        const stAvail = Math.max(0, dailyOtThreshold - accumHours)
        const spSt = Math.min(spDuration, stAvail)

        const otAvail = Math.max(0, dailyDtThreshold - Math.max(accumHours, dailyOtThreshold))
        const spOt = Math.min(Math.max(0, spDuration - spSt), otAvail)

        const spDt = Math.max(0, spDuration - spSt - spOt)

        accumHours += spDuration

        splitStHoursTotal += spSt
        splitOtHoursTotal += spOt
        splitDtHoursTotal += spDt
        splitMealsTotal += Number(sp.meals || 0)

        const hasManualHrs = Number(sp.st_hours || 0) > 0 || Number(sp.ot_hours || 0) > 0 || Number(sp.dt_hours || 0) > 0
        const effSt = hasManualHrs ? Number(sp.st_hours || 0) : spSt
        const effOt = hasManualHrs ? Number(sp.ot_hours || 0) : spOt
        const effDt = hasManualHrs ? Number(sp.dt_hours || 0) : spDt
        const spPos = resolvePosRate(sp.position_id, 1)
        const spRate = Number(sp.base_rate || spPos.base || 0)
        const spShowRate = Number(sp.show_call_rate ?? spPos.showRate ?? 0)
        const spSub = calculateShiftPayroll(
          {
            cRate: spRate,
            showCallRate: spShowRate,
            stHours: effSt,
            otHours: effOt,
            dtHours: effDt,
            hdtHours: Number(sp.hdr_hours || 0),
            mpHours: Number(sp.mp_hours || 0),
            numShowCalls: Number(sp.num_show_calls || 0),
            numExtShows: Number(sp.num_ext_shows || 0),
          },
          { vacPlanRate: 0, flexPlanRate: 0, retPlanRate: 0, duesRate: 0 },
          { hdtMultiplier: hdrMult }
        )
        splitEarningsTotal += spSub.CSubTotal
      }

      const consolidatedSub = baseRes.CSubTotal + splitEarningsTotal

      const vacRate = pct(activeContract?.vac_plan_rate)
      const consolidatedVac = consolidatedSub * vacRate
      const consolidatedGross = consolidatedSub + consolidatedVac
      const flexRate = pct(activeContract?.flex_plan_rate)
      const consolidatedFlex = consolidatedGross * flexRate
      const retRate = pct(activeContract?.ret_plan_rate)
      const consolidatedRet = consolidatedGross * retRate
      const duesRate = pct(activeContract?.dues_rate)
      const consolidatedDues = consolidatedGross * duesRate

      return {
        sub: consolidatedSub,
        vac: consolidatedVac,
        gross: consolidatedGross,
        flex: consolidatedFlex,
        ret: consolidatedRet,
        dues: consolidatedDues,
        cumStHours: Number(e.st_hours || 0) + splitStHoursTotal,
        cumOtHours: Number(e.ot_hours || 0) + splitOtHoursTotal,
        cumDtHours: Number(e.dt_hours || 0) + splitDtHoursTotal,
        cumMeals: Number(e.meals || 0) + splitMealsTotal,
      }
    },
    [activeContract, hdrMult, splitsByRowKey, effectiveRules, resolvePosRate]
  )

  const stewardScrollRef = useRef<HTMLDivElement | null>(null)
  const [stewardScrollMargin, setStewardScrollMargin] = useState(0)
  const shouldVirtualizeSteward = baseGridRows.length > 25
  const levelOptions = useMemo(() => Array.from({ length: 30 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>L{n}</option>), [])
  const stewardRowVirtualizer = useVirtualizer({
    getScrollElement: () => stewardScrollRef.current,
    count: shouldVirtualizeSteward ? baseGridRows.length : 0,
    estimateSize: (idx) => {
      const r = baseGridRows[idx]
      const prev = idx > 0 ? baseGridRows[idx - 1] : null
      const hasDay = !groupBySkill && r && (!prev || String(r.date_worked || '').slice(0, 10) !== String(prev.date_worked || '').slice(0, 10))
      const splitsLen = r ? (splitsByRowKey[r.rowKey]?.length || 0) : 0
      return 46 + (hasDay ? 34 : 0) + splitsLen * 38
    },
    measureElement: (el) => {
      let total = el.getBoundingClientRect().height
      const idxAttr = el.getAttribute('data-index')
      if (idxAttr != null) {
        let prev = el.previousElementSibling as HTMLElement | null
        while (prev && prev.getAttribute('data-row-part-for') === idxAttr) {
          total += prev.getBoundingClientRect().height
          prev = prev.previousElementSibling as HTMLElement | null
        }
        let next = el.nextElementSibling as HTMLElement | null
        while (next && next.getAttribute('data-row-part-for') === idxAttr) {
          total += next.getBoundingClientRect().height
          next = next.nextElementSibling as HTMLElement | null
        }
      }
      return total
    },
    overscan: 12,
  })
  const dayStartIndexMap = useMemo(() => {
    const m = new Map<string, number>()
    for (let i = 0; i < baseGridRows.length; i++) {
      const d = String(baseGridRows[i].date_worked || '').slice(0, 10)
      if (d && !m.has(d)) m.set(d, i)
    }
    return m
  }, [baseGridRows])

  const handleJumpToDayHeader = useCallback((dayStr: string) => {
    setStewardJumpDay(dayStr)
    if (dateFilter !== 'ALL') {
      applyDateFilter(dayStr)
      return
    }
    const idx = dayStartIndexMap.get(dayStr)
    if (idx != null) {
      if (shouldVirtualizeSteward) {
        stewardRowVirtualizer.scrollToIndex(idx, { align: 'start' })
      } else {
        const el = document.getElementById(`day-${dayStr}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [dateFilter, applyDateFilter, dayStartIndexMap, shouldVirtualizeSteward, stewardRowVirtualizer])
  const groupStats = useMemo(() => {
    const map = new Map<string, { count: number; assigned: number; sub: number; vac: number; gross: number; lvl: number }>()
    if (!groupBySkill) return map
    gridRows.forEach((r) => {
      const gName = posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
      const rc = calcRow(r)
      const cur = map.get(gName) || { count: 0, assigned: 0, sub: 0, vac: 0, gross: 0, lvl: Number(r.level_number || 1) }
      cur.count += 1; if (r.employee_id) cur.assigned += 1; cur.sub += rc.sub; cur.vac += rc.vac; cur.gross += rc.gross
      map.set(gName, cur)
    })
    return map
  }, [groupBySkill, gridRows, posMap, calcRow])

  function getSplitShowMeta(row: StewardGridRow) {
    const rowSplits = splitsByRowKey[row.rowKey] || []
    const mainSho = Number(row.show_call_rate || 0)
    const distinctDiffRates: number[] = []
    for (const sp of rowSplits) {
      const spPos = resolvePosRate(sp.position_id, 1)
      const spSho = Number(sp.show_call_rate ?? spPos.showRate ?? 0)
      if (spSho > 0 && spSho !== mainSho && !distinctDiffRates.includes(spSho)) {
        distinctDiffRates.push(spSho)
      }
    }
    return {
      hasSplitRateDiff: distinctDiffRates.length > 0,
      autoSpSho1Rate: distinctDiffRates[0] ?? 0,
      autoSpSho2Rate: distinctDiffRates[1] ?? 0,
    }
  }

  const onGridKey = useCallback((ev: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    handleTableArrowKey(ev, 'cell', r, c, {
      rowCount: baseGridRows.length,
      scrollToRow: shouldVirtualizeSteward
        ? (idx) => stewardRowVirtualizer.scrollToIndex(idx, { align: 'auto' })
        : undefined,
    })
  }, [baseGridRows.length, shouldVirtualizeSteward, stewardRowVirtualizer])

  const handleToggleAdp = useCallback((rowKey: string) => {
    setAdpDone((prev) => {
      const n = new Set(prev)
      if (n.has(rowKey)) n.delete(rowKey)
      else n.add(rowKey)
      return n
    })
  }, [])

  const handleUpdateDraftField = useCallback((rowKey: string, field: string, value: string | number | null) => {
    setDrafts((prev) => ({
      ...prev,
      [rowKey]: { ...(prev[rowKey] || {}), [field]: value },
    }))
  }, [])

  const handleUpdateDraftPatch = useCallback((rowKey: string, patch: StewardDraftPatch) => {
    setDrafts((prev) => ({
      ...prev,
      [rowKey]: { ...(prev[rowKey] || {}), ...patch },
    }))
  }, [])

  const handleDeleteDraftField = useCallback((rowKey: string, field: string) => {
    setDrafts((prev) => {
      if (!prev[rowKey]) return prev
      const next = { ...prev }
      const rowDraft = { ...next[rowKey] }
      delete rowDraft[field]
      if (Object.keys(rowDraft).length) next[rowKey] = rowDraft
      else delete next[rowKey]
      return next
    })
  }, [])

  const handleDeleteWalkIn = useCallback(async (row: StewardGridRow) => {
    if (!row.entryId) return
    const hasHrs =
      Number(row.st_hours || 0) +
        Number(row.ot_hours || 0) +
        Number(row.dt_hours || 0) +
        Number(row.hdr_hours || 0) +
        Number(row.num_show_calls || 0) >
      0
    if (hasHrs && !window.confirm('Delete this Walk-In row with entered hours?')) return
    setEntries((prev) => prev.filter((x) => String(x.id) !== String(row.entryId)))
    await supabase.from('steward_time_entries').delete().eq('id', row.entryId)
    const auditCtx = stewardAuditCtxRef.current
    recordShowAuditLog(supabase, {
      actorUserId: auditCtx.actorUserId,
      actorCrewId: auditCtx.actorCrewId,
      actorName: auditCtx.actorName,
      targetCrewId: row.employee_id || null,
      action: 'Steward Walk-In Removed',
      entityType: 'steward_entry',
      entityId: row.entryId,
      showId,
      showName: auditCtx.showName,
      summary: `Removed Walk-In row on ${row.date_worked}`,
      tone: 'warning',
    })
  }, [showId])

  const handleOpenQuickView = useCallback(
    (employee: StewardCrewRecord, anchorDate: string | null, streakBanner?: EmployeeJobHistoryStreakBanner | null) => {
      setQuickViewState({ employee, anchorDate, streakBanner: streakBanner ?? null })
    },
    []
  )

  const handleOpenInfraction = useCallback(
    (empId: string, dateWorked: string) => {
      void ensureFullCrew()
      setInfModal({ empId, date: dateWorked })
    },
    [ensureFullCrew]
  )

  const saveRowPatchRef = useRef(saveRowPatch)
  saveRowPatchRef.current = saveRowPatch
  const stableSaveRowPatch = useCallback(
    (row: StewardGridRow, patch: StewardDraftPatch, skipReload?: boolean) => {
      void saveRowPatchRef.current(row, patch, skipReload)
    },
    []
  )

  const saveColLabel = async (key: string, val: string) => {
    const next = { ...colLabels, [key]: val.trim() };
    setColLabels(next);
    const { error } = await supabase.from('shows').update({ report_col_labels: next }).eq('id', showId);
    if (error) setSaveMsg(formatDbError(error, 'Could not save column label. Please try again.').message);
  };

  const activePayrollPeriod = useMemo(
    () => getActivePayrollPeriod(payrollPeriods),
    [payrollPeriods]
  );

  const persistPayrollPeriods = async (nextPeriods: PayrollPeriodBlock[]) => {
    setPayrollPeriods(nextPeriods);
    const patch = serializePayrollPeriodsPatch(nextPeriods);
    const { error } = await supabase.from('shows').update(patch).eq('id', showId);
    if (error) setSaveMsg(formatDbError(error, 'Could not save payroll block. Please try again.').message);
    else setSaveMsg('Saved Payroll Blocks');
  };

  const confirmBeforeExport = async () => {
    if (prePayrollAudit.criticalCount > 0) {
      const msg = `Pre-Payroll Audit found ${prePayrollAudit.criticalCount} critical issue(s) ($0 rates)${prePayrollAudit.warningCount > 0 ? ` and ${prePayrollAudit.warningCount} review alert(s)` : ''}. Export payroll CSV anyway?`
      return await appConfirm(msg, 'Pre-Payroll Audit Alert', 'Export CSV Anyway')
    }
    return true
  }

  async function exportCsv() {
    if (!show) return
    if (!(await confirmBeforeExport())) return
    const qCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const periodLabel = activePayrollPeriod ? `Payroll ${activePayrollPeriod.id}` : 'All Dates'
    const eventAbiId = activePayrollPeriod?.event_id || ''
    const hdr = ['Job#', 'Show', 'Employer', 'PayrollBlock', 'Event_ABI_ID', 'Date', 'Sen#', 'Employee', 'Attn', 'LateMin', 'Position', 'Lvl', 'Start', 'End', 'Rate', 'ST', 'OT', 'DT', 'Meals', 'HDR', 'MP', 'Sho#', 'Sho_Pay', 'Ext#', (colLabels.sp_sho1 || 'SpSho1') + '#', (colLabels.sp_sho1 || 'SpSho1') + '_Rate', (colLabels.sp_sho2 || 'SpSho2') + '#', (colLabels.sp_sho2 || 'SpSho2') + '_Rate', (colLabels.spec1 || 'SpRate1') + '_Rate', (colLabels.spec1 || 'SpRate1') + 'H', (colLabels.spec2 || 'SpRate2') + '_Rate', (colLabels.spec2 || 'SpRate2') + 'H', 'TA1_Rate', 'TA1H', 'TASpec_Pay', 'SubTotal', 'Vac', 'Gross', 'Flex', '401k', 'Dues']
    const exportRows = gridRows.filter((r) => {
      if (!r.employee_id) return false
      const d = String(r.date_worked || '').slice(0, 10)
      if (pdfDateFrom && d && d < pdfDateFrom) return false
      if (pdfDateTo && d && d > pdfDateTo) return false
      return true
    })
    const csvLines = exportRows.map((e) => {
      const w = crewMap.get(String(e.employee_id)); const c = calcRow(e); const pos = posMap.get(Number(e.position_id))
      const mealsVal = e.meals != null && e.meals !== '' ? e.meals : ''
      return [qCsv(show.job_number || ''), qCsv(show.project_name || ''), qCsv(employer?.legal_name || ''), qCsv(periodLabel), qCsv(eventAbiId), e.date_worked, w?.sen_number ?? '', qCsv(`${w?.last_name || ''}, ${w?.first_name || ''}`), e.attendance_status || 'ON_TIME', e.late_minutes || 0, qCsv(pos?.position_title || e.archived_position_title || 'Archived'), e.level_number, e.start_time || '', e.end_time || '', e.base_rate, e.st_hours, e.ot_hours, e.dt_hours, mealsVal, e.hdr_hours || 0, e.mp_hours, e.num_show_calls, e.show_call_rate || 0, e.num_ext_shows || 0, e.sp_sho1_hours || 0, e.sp_sho1_rate || 0, e.sp_sho2_hours || 0, e.sp_sho2_rate || 0, e.special_rate || 0, e.special_rate_hours || 0, e.special_rate2 || 0, e.special_rate2_hours || 0, e.ta_rate1 || 0, e.ta_rate1_hours || 0, e.ta_rate_spec || 0, c.sub.toFixed(2), c.vac.toFixed(2), c.gross.toFixed(2), c.flex.toFixed(2), c.ret.toFixed(2), c.dues.toFixed(2)].join(',')
    })
    const suffix = activePayrollPeriod ? `_P${activePayrollPeriod.id}` : ''
    const blob = new Blob(['\uFEFF' + [hdr.join(','), ...csvLines].join('\r\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `Steward_Report_${show.job_number || show.id}${suffix}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const abiQuickRows = useMemo(
    () =>
      buildAbiQuickEntryRows({
        gridRows,
        crewMap,
        posMap,
        calcRow,
        activePeriod: activePayrollPeriod,
      }),
    [gridRows, crewMap, posMap, activePayrollPeriod, calcRow]
  )

  // Sticky column geometry (contiguous sticky-left Employee/Position + always-visible sticky-right SubTot & Vac)
  const adpW = 34
  const posW = showExtraRates ? 136 : 176
  const dateW = 74
  const techW = 380
  const subTotW = 78
  const vacW = 76
  const posLeft = adpW
  const dateLeft = adpW + posW
  const techLeft = adpW + posW + dateW
  const stickyLeftTotalW = techLeft + techW
  const stickyRightTotalW = subTotW + vacW

  const stickyStyles = useMemo(
    () => ({
      stickyAdpHead: { position: 'sticky' as const, left: 0, zIndex: 30, width: adpW, minWidth: adpW, maxWidth: adpW },
      stickyPosHead: { position: 'sticky' as const, left: posLeft, zIndex: 30, width: posW, minWidth: posW, maxWidth: posW },
      stickyDateHead: { position: 'sticky' as const, left: dateLeft, zIndex: 30, width: dateW, minWidth: dateW, maxWidth: dateW },
      stickyTechHead: { position: 'sticky' as const, left: techLeft, zIndex: 30, width: techW, minWidth: techW, maxWidth: techW },
      stickyAdpCell: { position: 'sticky' as const, left: 0, zIndex: 20, width: adpW, minWidth: adpW, maxWidth: adpW },
      stickyPosCell: { position: 'sticky' as const, left: posLeft, zIndex: 20, width: posW, minWidth: posW, maxWidth: posW },
      stickyDateCell: { position: 'sticky' as const, left: dateLeft, zIndex: 20, width: dateW, minWidth: dateW, maxWidth: dateW },
      stickyTechCell: { position: 'sticky' as const, left: techLeft, zIndex: 20, width: techW, minWidth: techW, maxWidth: techW },
      stickySubTotHead: { position: 'sticky' as const, right: vacW, zIndex: 30, width: subTotW, minWidth: subTotW, maxWidth: subTotW },
      stickyVacHead: { position: 'sticky' as const, right: 0, zIndex: 30, width: vacW, minWidth: vacW, maxWidth: vacW },
      stickySubTotCell: { position: 'sticky' as const, right: vacW, zIndex: 20, width: subTotW, minWidth: subTotW, maxWidth: subTotW },
      stickyVacCell: { position: 'sticky' as const, right: 0, zIndex: 20, width: vacW, minWidth: vacW, maxWidth: vacW },
    }),
    [adpW, posLeft, posW, dateLeft, dateW, techLeft, techW, subTotW, vacW]
  )
  const {
    stickyAdpHead,
    stickyPosHead,
    stickyDateHead,
    stickyTechHead,
    stickyAdpCell,
    stickyPosCell,
    stickyDateCell,
    stickyTechCell,
    stickySubTotHead,
    stickyVacHead,
    stickySubTotCell,
    stickyVacCell,
  } = stickyStyles

  if (!show) {
    return (
      <div className="min-w-0 max-w-full space-y-3 text-xs text-white animate-pulse">
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-36 rounded-lg bg-slate-800" />
              <div className="h-6 w-64 rounded bg-slate-700" />
            </div>
            <div className="flex gap-2">
              <div className="h-8 w-40 rounded bg-slate-800" />
              <div className="h-8 w-28 rounded bg-slate-800" />
              <div className="h-8 w-24 rounded bg-slate-800" />
            </div>
          </div>
          <div className="h-8 w-full rounded bg-slate-900" />
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-2">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-7 w-full rounded bg-slate-800/70" />
          ))}
        </div>
      </div>
    )
  }
  const zeroRateCount = gridRows.filter((r) => r.employee_id && (Number(r.st_hours || 0) + Number(r.ot_hours || 0) + Number(r.dt_hours || 0) + Number(r.hdr_hours || 0) > 0) && Number(r.base_rate || 0) === 0).length;
  const isContractExpired = Boolean(activeContract?.contract_end_date && (show?.start_date || new Date().toISOString().slice(0, 10)) > String(activeContract.contract_end_date).slice(0, 10));
  const totals = gridRows.reduce((acc, e) => { const c = calcRow(e); return { sub: acc.sub + c.sub, vac: acc.vac + c.vac, gross: acc.gross + c.gross, flex: acc.flex + c.flex, ret: acc.ret + c.ret, dues: acc.dues + c.dues } }, { sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, dues: 0 })

  const rightDividerCls = 'border-l-2 border-cyan-500/60 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.8)]'
  const leftDividerCls = 'border-r-2 border-slate-700 shadow-[6px_0_12px_-4px_rgba(0,0,0,0.75)]'
  const hourIncrement = Number(activeContract?.parsing_rules?.hour_increment || 1)

  return (
    <div className="min-w-0 max-w-full space-y-3 text-xs text-white">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/dispatch/${showId}`} prefetch={true} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-cyan-500">&larr; Back to Dispatch</Link>
            <h1 className="text-lg font-bold">{show.project_name} <span className="text-xs font-normal text-slate-400">&bull; Steward &amp; Payroll Grid</span></h1>

            <ShowPresenceBadges showId={showId} view="steward" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={contractId || ''} onChange={async (e) => {
  const cid = e.target.value || null
  setShow((prev) => prev ? { ...prev, contract_id: cid, rate_sheet_id: cid } : prev)
  if (!cid) return
  setSaveMsg('Updating rates...')
  const [clrRes, ovRes] = await Promise.all([
    supabase.from('contract_level_rates').select('contract_id, level_number, base_pay_rate, show_call_rate').eq('contract_id', cid),
    supabase.from('rate_sheet_position_overrides').select('rate_sheet_id, position_id, override_level, override_hourly_rate').eq('rate_sheet_id', cid),
    supabase.from('shows').update({ contract_id: cid, rate_sheet_id: cid }).eq('id', showId),
  ])
  const clr = (clrRes.data || []) as StewardLevelRateRecord[]; const ovs = (ovRes.data || []) as StewardPosOverrideRecord[]
  setLevelRates(clr); setPosOverrides(ovs)
  setDrafts((prev) => {
    const next: Record<string, StewardDraftPatch> = {}
    for (const [k, v] of Object.entries(prev)) {
      const cleaned = { ...v }
      delete cleaned.base_rate
      delete cleaned.show_call_rate
      if (Object.keys(cleaned).length > 0) next[k] = cleaned
    }
    return next
  })
  const batches = new Map<string, { patch: { level_number: number; base_rate: number; show_call_rate: number }; ids: string[] }>()
  setEntries((prev) => prev.map((ent) => {
    const pid = Number(ent.position_id || 0); const p = posMap.get(pid); const ov = ovs.find((o) => Number(o.position_id) === pid)
    const lvl = Number(ov?.override_level || p?.level_number || ent.level_number || 1)
    const lr = clr.find((r) => Number(r.level_number ?? r.level) === lvl)
    const base = ov?.override_hourly_rate != null ? Number(ov.override_hourly_rate) : Number(lr?.base_pay_rate ?? 0)
    const showRate = Number(lr?.show_call_rate ?? 0)
    const key = `${lvl}|${base}|${showRate}`
    if (!batches.has(key)) batches.set(key, { patch: { level_number: lvl, base_rate: base, show_call_rate: showRate }, ids: [] })
    batches.get(key)!.ids.push(ent.id)
    return { ...ent, level_number: lvl, base_rate: base, show_call_rate: showRate }
  }))
  await Promise.all(Array.from(batches.values()).map((b) => supabase.from('steward_time_entries').update(b.patch).in('id', b.ids)))
  const pickedContract = visibleContracts.find((ct) => String(ct.id) === String(cid))
  const auditCtx = stewardAuditCtxRef.current
  recordShowAuditLog(supabase, {
    actorUserId: auditCtx.actorUserId,
    actorCrewId: auditCtx.actorCrewId,
    actorName: auditCtx.actorName,
    action: 'Steward Rate Sheet Updated',
    entityType: 'steward_payroll',
    entityId: cid,
    showId,
    showName: auditCtx.showName,
    summary: `Switched Rate Sheet to ${pickedContract?.contract_name || pickedContract?.name || cid}`,
    tone: 'info',
  })
  setSaveMsg('Rates updated!')
}} className="rounded border border-cyan-500/50 bg-slate-900 px-2.5 py-1.5 text-cyan-200"><option value="">Select Rate Sheet...</option>{visibleContracts.map((ct) => <option key={ct.id} value={ct.id}>{ct.contract_name || ct.name}</option>)}</select>
            {isContractExpired && <span className="rounded border border-amber-500 bg-amber-950/80 px-2 py-1 text-[11px] font-bold text-amber-200">! Rate Sheet Expired ({String(activeContract?.contract_end_date || '').slice(0, 10)})</span>}
            {zeroRateCount > 0 && <span className="rounded border border-rose-500 bg-rose-950/80 px-2 py-1 text-[11px] font-bold text-rose-200">! {zeroRateCount} Row(s) at $0.00</span>}
            {activeContract && (
              <span className={`rounded border px-2 py-1 font-mono text-[11px] ${(!pct(activeContract.dues_rate) && !activeContract.parsing_rules?.exempt_dues_rate) ? 'border-rose-500 bg-rose-950/70 text-rose-200 font-bold' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
                Vac {(pct(activeContract.vac_plan_rate)*100).toFixed(1)}% &middot; Flex {(pct(activeContract.flex_plan_rate)*100).toFixed(1)}% &middot; 401k {(pct(activeContract.ret_plan_rate)*100).toFixed(1)}% &middot; Dues {(pct(activeContract.dues_rate)*100).toFixed(1)}%
              </span>
            )}
            <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Expired</label>
            {canShowStewardCba && (
              <button
                type="button"
                onClick={() => setCbaDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-1.5 font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:bg-cyan-300"
                title="Ask a typed or spoken question about this show's linked Master CBA & Rate Sheet rules"
              >
                <BookOpenCheck className="h-4 w-4 shrink-0" />
                <span>Ask CBA</span>
              </button>
            )}
            <button
              type="button"
              onClick={openActivityLogDrawer}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-950/70 px-3 py-1.5 font-bold text-amber-200 transition hover:bg-amber-900 hover:text-white"
              title="Inspect who assigned, confirmed, cleared, or edited hours on this show"
            >
              <History className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Activity Log</span>
            </button>
            <button type="button" onClick={commitAllPayroll} disabled={saving} title="Commit all pending time, rate, and attendance edits to the database" className={`rounded px-3 py-1.5 font-bold transition-colors ${saving ? 'bg-red-700 text-white cursor-wait' : Object.keys(drafts).length ? 'bg-red-600 text-white hover:bg-red-500 animate-pulse' : savedFlash ? 'bg-emerald-600 text-white' : 'bg-red-600/80 text-white hover:bg-red-600'}`}>{saving ? 'Saving...' : Object.keys(drafts).length ? `Save (${Object.keys(drafts).length})` : savedFlash ? 'Saved' : 'Save'}</button>
            <div className="flex w-full flex-wrap items-center gap-2 pt-1">
              <div className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900/80 px-2 py-1 text-xs">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">PARA Dates:<HelpTip title="PARA Report Date Filter">Scopes the PDF Packet and Employer reports to shifts worked between these Start and End dates without changing saved hours in the grid.</HelpTip></span>
                <input type="date" value={pdfDateFrom} onChange={(e) => setPdfDateFrom(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs text-slate-100 [color-scheme:dark]" title="Filter PDF reports by Start Date (PARA)" />
                <span className="text-slate-500 font-bold">&ndash;</span>
                <input type="date" value={pdfDateTo} onChange={(e) => setPdfDateTo(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs text-slate-100 [color-scheme:dark]" title="Filter PDF reports by End Date (PARA)" />
              </div>
            <div className="relative inline-block" ref={pdfMenuRef}>
              <div className="inline-flex rounded shadow-sm">
                <button type="button" onClick={() => setPdfMenuOpen((prev) => !prev)} className="inline-flex items-center gap-1.5 rounded-l bg-rose-600 px-3 py-1.5 font-bold text-white shadow transition hover:bg-rose-500" title="Open reports menu to choose a PDF report" aria-expanded={pdfMenuOpen}>
                  <FileText className="h-4 w-4" />
                  <span>PDF Packet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPdfMenuOpen((prev) => !prev)}
                  className="inline-flex items-center justify-center rounded-r border-l-2 border-white/50 bg-rose-800/80 px-2.5 py-1.5 font-bold text-white transition hover:bg-rose-900"
                  title="Choose individual PDF reports to open or download"
                  aria-expanded={pdfMenuOpen}
                >
                  <ChevronDown className="h-4 w-4 stroke-[2.5] text-white" />
                </button>
              </div>

              {pdfMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-64 rounded-lg border border-slate-700 bg-[#1E293B] py-1 shadow-2xl z-50 text-slate-200">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-700">
                    Steward PDF Reports (PARA Scoped)
                  </div>
                  <a
                    href={`/api/reports/steward-packet/pdf?showId=${showId}&type=packet${userPerms.canViewFullSsn && showFullSsnInPdf ? '&reveal_ssn=true' : ''}${pdfDateFrom ? `&startDate=${pdfDateFrom}` : ''}${pdfDateTo ? `&endDate=${pdfDateTo}` : ''}${contractId ? `&rateId=${contractId}` : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPdfMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-slate-700 hover:text-white transition"
                  >
                    <span>1. Combined 3-in-1 Packet</span>
                    <Download className="h-3.5 w-3.5 opacity-60" />
                  </a>
                  <a
                    href={`/api/reports/steward-packet/pdf?showId=${showId}&type=cover${pdfDateFrom ? `&startDate=${pdfDateFrom}` : ''}${pdfDateTo ? `&endDate=${pdfDateTo}` : ''}${contractId ? `&rateId=${contractId}` : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPdfMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 hover:text-white transition"
                  >
                    <span>2. Tech Cover Sheet</span>
                    <Download className="h-3.5 w-3.5 opacity-60" />
                  </a>
                  <a
                    href={`/api/reports/steward-packet/pdf?showId=${showId}&type=benefits${userPerms.canViewFullSsn && showFullSsnInPdf ? '&reveal_ssn=true' : ''}${pdfDateFrom ? `&startDate=${pdfDateFrom}` : ''}${pdfDateTo ? `&endDate=${pdfDateTo}` : ''}${contractId ? `&rateId=${contractId}` : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPdfMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 hover:text-white transition"
                  >
                    <span>3. Benefits Invoice Sheet</span>
                    <Download className="h-3.5 w-3.5 opacity-60" />
                  </a>
                  <a
                    href={`/api/reports/steward-packet/pdf?showId=${showId}&type=hours${userPerms.canViewFullSsn && showFullSsnInPdf ? '&reveal_ssn=true' : ''}${pdfDateFrom ? `&startDate=${pdfDateFrom}` : ''}${pdfDateTo ? `&endDate=${pdfDateTo}` : ''}${contractId ? `&rateId=${contractId}` : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPdfMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 hover:text-white transition"
                  >
                    <span>4. Tech Hours Sheet (Employee Time)</span>
                    <Download className="h-3.5 w-3.5 opacity-60" />
                  </a>
                  <a
                    href={`/api/reports/steward-packet/pdf?showId=${showId}&type=employer${userPerms.canViewFullSsn && showFullSsnInPdf ? '&reveal_ssn=true' : ''}${pdfDateFrom ? `&startDate=${pdfDateFrom}` : ''}${pdfDateTo ? `&endDate=${pdfDateTo}` : ''}${contractId ? `&rateId=${contractId}` : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPdfMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-slate-700 hover:text-white transition"
                    title="2-Report Employer Bundle: Cover Sheet + Employee Hours Report with Employer branding"
                  >
                    <span>5. Employer Report (Cover + Hours)</span>
                    <Download className="h-3.5 w-3.5 opacity-60" />
                  </a>

                  {userPerms.canViewFullSsn && (
                    <label className="flex items-center gap-2 border-t border-slate-700 bg-slate-900/90 px-3 py-2 text-[11px] font-bold text-amber-300 cursor-pointer hover:bg-slate-900">
                      <input
                        type="checkbox"
                        checked={showFullSsnInPdf}
                        onChange={(e) => setShowFullSsnInPdf(e.target.checked)}
                        className="rounded border-slate-700 text-amber-500 focus:ring-0"
                      />
                      <span>Reveal Full SSN (Admin Only)</span>
                    </label>
                  )}
                </div>
              )}
            </div>
              <button type="button" onClick={async () => { await commitAllPayroll(); exportCsv() }} title="Commit all reconciled hours and download a payroll CSV spreadsheet" className="rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-400">Export CSV</button>
              <button type="button" onClick={async () => { await commitAllPayroll(); setActiveTab('ABI') }} disabled={saving} className="rounded border border-emerald-400/70 bg-emerald-950/70 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-900 disabled:opacity-40" title="Commit all reconciled hours and open the A-Z ABI Quick-Entry view">Sign Off &rarr; ABI</button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
          <span className="inline-flex items-center gap-1 font-bold text-cyan-300">Payroll Blocks:<HelpTip title="Payroll Period Blocks">Check a Payroll Block to filter Grid totals, Vacation, Benefits, and ABI Quick-Entry strictly to that date range and Event/ABI ID. Uncheck to view all show dates.</HelpTip></span>
          {payrollPeriods.map((pp) => (
            <div
              key={pp.id}
              className={`flex flex-wrap items-center gap-1.5 rounded border px-2 py-1 ${
                pp.active
                  ? 'border-cyan-400 bg-cyan-950/60 text-cyan-100 shadow'
                  : 'border-slate-700 bg-slate-950/70 text-slate-300'
              }`}
            >
              <label
                className="flex cursor-pointer select-none items-center gap-1 font-bold"
                title="Check to scope Grid, Vacation (Vac), Benefits & ABI Export strictly to this Payroll Block"
              >
                <input
                  type="checkbox"
                  checked={pp.active}
                  onChange={(e) => {
                    const next = payrollPeriods.map((x) =>
                      x.id === pp.id
                        ? { ...x, active: e.target.checked }
                        : { ...x, active: false }
                    )
                    void persistPayrollPeriods(next)
                  }}
                />
                <span>Payroll {pp.id}</span>
              </label>
              <input
                type="date"
                value={pp.start}
                title={`Payroll ${pp.id} Start Date`}
                onChange={(e) => {
                  const next = payrollPeriods.map((x) =>
                    x.id === pp.id ? { ...x, start: e.target.value } : x
                  )
                  void persistPayrollPeriods(next)
                }}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-white [color-scheme:dark]"
              />
              <span className="text-slate-500">&rarr;</span>
              <input
                type="date"
                value={pp.end}
                title={`Payroll ${pp.id} End Date`}
                onChange={(e) => {
                  const next = payrollPeriods.map((x) =>
                    x.id === pp.id ? { ...x, end: e.target.value } : x
                  )
                  void persistPayrollPeriods(next)
                }}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-white [color-scheme:dark]"
              />
              <input
                type="text"
                value={pp.event_id}
                placeholder="Event / ABI ID"
                title={`Payroll ${pp.id} Event / ABI ID`}
                onChange={(e) => {
                  setPayrollPeriods((prev) =>
                    prev.map((x) => (x.id === pp.id ? { ...x, event_id: e.target.value } : x))
                  )
                }}
                onBlur={() => void persistPayrollPeriods(payrollPeriods)}
                className="w-28 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-cyan-200 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              {pp.id > 2 && (
                <button
                  type="button"
                  title={`Remove Payroll ${pp.id}`}
                  onClick={() => {
                    const next = payrollPeriods
                      .filter((x) => x.id !== pp.id)
                      .map((x, idx) => ({ ...x, id: idx + 1 }))
                    void persistPayrollPeriods(next)
                  }}
                  className="rounded bg-rose-950/70 px-1 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-800"
                >
                  &times;
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              const next: PayrollPeriodBlock[] = [
                ...payrollPeriods,
                { id: payrollPeriods.length + 1, start: '', end: '', event_id: '', active: false },
              ]
              void persistPayrollPeriods(next)
            }}
            title="Add an additional payroll period block with separate start/end dates and Event/ABI ID"
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-semibold text-cyan-300 hover:bg-slate-700"
          >
            + Add Payroll
          </button>
          {activePayrollPeriod && (
            <span className="rounded border border-cyan-400/50 bg-cyan-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
              Scoped: Payroll {activePayrollPeriod.id}
              {activePayrollPeriod.start || activePayrollPeriod.end
                ? ` (${activePayrollPeriod.start || '...'} ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ ${activePayrollPeriod.end || '...'})`
                : ' (Set Dates)'}
              {activePayrollPeriod.event_id ? ` ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${activePayrollPeriod.event_id}` : ''}
            </span>
          )}
        </div>
        <form onSubmit={addWalkIn} className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5">
          <span className="inline-flex items-center gap-1 font-bold text-amber-300">+ Add Walk-In:<HelpTip title="Add Walk-In Crew Member">Add an unscheduled crew member who worked on site. Select the employee, their Position/Level (sets their rate), and the date worked, then click + Add Row.</HelpTip></span>
          <select value={addEmpId} title="Select walk-in employee (A-Z)" onFocus={() => void ensureFullCrew()} onMouseDown={() => void ensureFullCrew()} onChange={(e) => setAddEmpId(e.target.value)} className="min-w-[200px] rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"><option value="">{fullCrewLoaded ? 'Select Employee (A-Z)...' : 'Click to load full crew (A-Z)...'}</option>{sortedCrew.map((w) => <option key={w.id} value={w.id}>{w.last_name}, {w.first_name} ({w.sen_number != null ? `#${w.sen_number}` : 'OH'})</option>)}</select>
          <select value={addPosId} title="Select position and pay level for this walk-in shift" onChange={(e) => setAddPosId(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200"><option value="">Position / Level...</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.position_title} (L{p.level_number})</option>)}</select>
          <input type="date" title="Date worked for this walk-in shift" value={addDate} onChange={(e) => setAddDate(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white [color-scheme:dark]" />
          <button type="submit" title="Insert this walk-in shift into the Steward Grid" className="rounded bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500">+ Add Row</button>
        </form>
      </div>
      <StewardAuditPanel
        audit={prePayrollAudit}
        exposure={exposureRadar}
        eventSeries={String(show.event_series || '')}
        onSaveEventSeries={async (nextSeries) => {
          const val = nextSeries || null
          setShow((prev) => (prev ? { ...prev, event_series: val } : prev))
          const { error } = await supabase.from('shows').update({ event_series: val }).eq('id', showId)
          setSaveMsg(error ? formatDbError(error, 'Could not save Event Series. Please try again.').message : 'Saved Event Series')
        }}
        onSelectExposureAlert={(alert) => {
          const wRef = crewMap.get(String(alert.employeeId))
          const employee: StewardCrewRecord = wRef || {
            id: String(alert.employeeId),
            last_name: alert.employeeName,
            first_name: '',
          }
          setQuickViewState({
            employee,
            anchorDate: alert.dateWorked,
            streakBanner: {
              kind: alert.kind,
              streak: alert.streak,
              targetDate: alert.dateWorked,
            },
          })
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-b-0 border-slate-800 bg-slate-900/95 px-3 py-2">
          {/* Mode Switcher: Reconciliation Grid vs A-Z ABI Quick-Entry */}
          <div className="flex items-center gap-1.5">
            <div className="flex rounded-lg border border-cyan-500/50 bg-slate-950 p-0.5">
              <button
                type="button"
                title="Day-by-day Steward timecard and rate reconciliation grid"
                onClick={() => setActiveTab('GRID')}
                className={`rounded-md px-3 py-1 font-bold transition ${
                  activeTab === 'GRID'
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Steward Grid
              </button>
              <button
                type="button"
                title="Alphabetical (AÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œZ) employee summary view for fast ABI payroll entry"
                onClick={() => setActiveTab('ABI')}
                className={`rounded-md px-3 py-1 font-bold transition ${
                  activeTab === 'ABI'
                    ? 'bg-emerald-400 text-slate-950 shadow'
                    : 'text-emerald-300 hover:text-emerald-200'
                }`}
              >
                ABI Quick-Entry (A&ndash;Z &middot; {abiQuickRows.length})
              </button>
            </div>
            <HelpTip title="Steward Grid vs. ABI Quick-Entry">Steward Grid shows every shift row for daily time, meals, and rate edits. ABI Quick-Entry rolls up each worker AÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œZ with copy-ready totals for ABI payroll entry.</HelpTip>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded border border-slate-700 bg-slate-950/70 px-2 py-1">
            <div className="relative flex items-center">
              <input
                ref={gridSearchRef}
                type="text"
                value={gridSearch}
                onChange={(e) => setGridSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setGridSearch(''); e.currentTarget.blur() } }}
                placeholder="Search here..."
                title="Search crew, sen#, skill, or date across all loaded rows (/ or Ctrl+F)"
                className="w-52 rounded border border-cyan-700/60 bg-slate-900 pl-3 pr-9 py-1 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
              />
              {gridSearch ? (
                <button type="button" onClick={() => setGridSearch('')} title="Clear search" aria-label="Clear search" className="absolute right-2.5 text-slate-400 hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <Search className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
              )}
            </div>
            <span className="font-bold text-slate-400">Date:</span>
            <select value={dateFilter} title="Filter grid rows by scheduled show date" onChange={(e) => applyDateFilter(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200"><option value="ALL">All Dates ({allSortedStewardRows.length})</option>{showDates.map((d) => <option key={d} value={d}>{d} ({rowsByDateMap.get(d)?.length ?? 0})</option>)}</select>
            <input type="date" value={dateFilter === 'ALL' ? '' : dateFilter} onChange={(e) => applyDateFilter(e.target.value || 'ALL')} title="Filter by specific date" className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white [color-scheme:dark]" />
            <button type="button" title="Reset date filter to show all dates" onClick={() => applyDateFilter('ALL')} disabled={dateFilter === 'ALL'} className="rounded bg-slate-800 px-2 py-1 font-semibold text-amber-300 hover:bg-slate-700 disabled:opacity-30">All</button>
          </div>
          {activeTab === 'GRID' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5">
                <button type="button" title={dispatchSortMode === 'CALL_LIST' ? 'Dispatch Order: sorts crew by Call List / Referral List order (configured in Admin -> Rules)' : 'Dispatch Order: sorts crew by Union Seniority Rank (#Sen ascending, overhires after numbered members)'} onClick={() => setViewMode('SEN')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'SEN' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Dispatch Order</button>
                <button type="button" title="Sort crew alphabetically by Last Name (AÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œZ)" onClick={() => setViewMode('AZ')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'AZ' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>Last Name (A&ndash;Z)</button>
                <button type="button" title="Sort rows alphabetically by Skill / Position (AÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œZ), then by seniority" onClick={() => setViewMode('SKILL')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'SKILL' ? 'bg-violet-500 text-white' : 'text-slate-300'}`}>By Skill (A&ndash;Z)</button>
                <button type="button" title="Sort rows chronologically by Date Worked, then by seniority" onClick={() => setViewMode('DATE')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'DATE' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'}`}>By Date</button>
              </div>
              <button type="button" title="Toggle collapsible department/skill group headers on or off" onClick={() => { setGroupBySkill((g) => !g); setCollapsedGroups(new Set()) }} className={`rounded border px-2.5 py-1 font-bold transition ${groupBySkill ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}`}>
                {groupBySkill ? '\u25BE Grouped by Skill' : '\u25B8 Group by Skill'}
              </button>
              <HelpTip title="Grid Sorting & Department Grouping">Dispatch Order sorts by Union Seniority (#Sen) ascending with overhires at the bottom. Use Last Name, By Skill, or By Date to re-order rows, and toggle Group by Skill to collapse or expand departments.</HelpTip>
            </div>
          )}
        </div>
      {activeTab === 'GRID' && showDates.length > 1 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-1.5 border-x border-b border-slate-800 bg-slate-950/95 px-3 py-1.5 backdrop-blur">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Jump to Day:</span>
          <button
            type="button"
            onClick={() => applyDateFilter('ALL')}
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold transition ${
              dateFilter === 'ALL'
                ? 'bg-cyan-500 text-slate-950 shadow'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/60 hover:text-cyan-200'
            }`}
          >
            All Dates ({allSortedStewardRows.length})
          </button>
          {showDates.map((d, idx) => {
            const isActive = dateFilter === d || (dateFilter === 'ALL' && stewardJumpDay === d)
            return (
              <a
                key={d}
                href={`#day-${d}`}
                onClick={(ev) => {
                  ev.preventDefault()
                  handleJumpToDayHeader(d)
                }}
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold transition ${
                  isActive
                    ? 'bg-amber-400 text-slate-950 font-bold shadow'
                    : 'border border-slate-700 bg-slate-900 text-cyan-200 hover:border-cyan-400 hover:bg-slate-800'
                }`}
              >
                Day {idx + 1} &bull; {d.slice(5)} ({rowsByDateMap.get(d)?.length ?? 0})
              </a>
            )
          })}
        </div>
      )}
      {activeTab === 'ABI' ? (
        <AbiQuickEntryView
          show={show}
          employerName={employer?.legal_name || ''}
          activePeriod={activePayrollPeriod}
          rows={abiQuickRows}
          onOpenTechHistory={(empId) => {
            const w = crewMap.get(String(empId))
            if (w) setQuickViewState({ employee: w })
          }}
          onWarnBeforeExport={confirmBeforeExport}
        />
      ) : (
      <div ref={stewardScrollRef} className="w-full max-w-full max-h-[calc(100vh-130px)] overflow-auto rounded-b-lg border border-slate-800 bg-[#0F172A]">
        <table className={`w-max min-w-full border-separate border-spacing-0 text-left ${showExtraRates ? "text-[11px]" : "text-xs"}`}>
          <thead className={`sticky top-0 z-30 bg-slate-900 text-slate-400 select-none ${showExtraRates ? "text-[11px]" : "text-xs"}`}>
            <tr className="border-b border-slate-800/70">
              <th colSpan={4} style={{ position: 'sticky', left: 0, zIndex: 30 }} className={`bg-slate-900 border-b border-slate-800/70 ${leftDividerCls}`} />
              <th colSpan={7} className="bg-slate-900 border-b border-slate-800/70" />
              <th colSpan={5} className="bg-slate-900 border-b border-slate-800/70 px-1 pt-1.5 pb-1 text-center">
                <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                  <button type="button" onClick={() => setShowExtraRatesOverride(!showExtraRates)} className={`rounded border px-2.5 py-1 text-[11px] font-bold transition ${showExtraRates ? 'border-amber-400 bg-amber-400 text-slate-950 shadow' : 'border-teal-500/60 bg-teal-950/70 text-teal-200 hover:border-teal-400'}`}>
                    {showExtraRates ? '\u25BE Hide SpSho / SpRate / TA' : `+ SpSho / SpRate / TA${extraRowsCount > 0 ? ` (${extraRowsCount})` : ''}`}
                  </button>
                  <HelpTip title="Special Show, Special Rate & Turn Around">Expand or collapse custom show call deals (SpSho1 / SpSho2), custom hourly rates (SpRate1 / SpRate2), and Turn Around columns. Auto-expands whenever any row has specialty rates entered.</HelpTip>
                </div>
              </th>
              {showExtraRates && <th colSpan={11} className="bg-slate-900 border-b border-slate-800/70" />}
              <th style={stickySubTotHead} className={`sticky right-[76px] z-30 bg-slate-900 border-b border-slate-800/70 ${rightDividerCls}`} />
              <th style={stickyVacHead} className="sticky right-0 z-30 bg-[#0d2d44] border-b border-slate-800/70 border-l border-cyan-500/40 border-r border-slate-700" />
              <th colSpan={4} className="bg-slate-900 border-b border-slate-800/70" />
            </tr>
            <tr>
              <th rowSpan={2} style={stickyAdpHead} className="sticky left-0 z-30 bg-slate-900 border-b border-slate-700 px-1 py-1.5 align-bottom text-center">ADP</th>
              <th rowSpan={2} style={stickyPosHead} className={`sticky z-30 bg-slate-900 border-b border-slate-700 ${showExtraRates ? "px-1.5" : "px-2"} py-2 align-bottom`}>Pos</th>
              <th rowSpan={2} style={stickyDateHead} className="sticky z-30 w-[74px] bg-slate-900 border-b border-slate-700 px-1.5 py-1.5 align-bottom">Date</th>
              <th rowSpan={2} style={stickyTechHead} className={`sticky z-30 bg-slate-900 border-b border-slate-700 px-1.5 py-1.5 align-bottom ${leftDividerCls}`}>Assigned Tech</th>
              <th rowSpan={2} style={{ width: 52, minWidth: 52 }} className="bg-slate-900 border-b border-slate-700 px-0.5 py-1.5 align-bottom text-center text-cyan-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Start Time (24h HH:MM)">Pre-filled from Dispatch call start (editable). Type shorthand like 800 or 1430 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â auto-formats to HH:MM on blur.</HelpTip><span>Start</span></div></th>
              <th rowSpan={2} style={{ width: 52, minWidth: 52 }} className="bg-slate-900 border-b border-slate-700 px-0.5 py-1.5 align-bottom text-center text-cyan-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="End Time (24h HH:MM)">Blank by default (never inherits dispatch 23:59 lock). Type shorthand like 1630 or 2230 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â auto-formats to HH:MM on blur without changing manual ST/OT/DT or # Meals.</HelpTip><span>End</span></div></th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 px-1.5 py-1.5 align-bottom">Rate</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">ST</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">OT</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">DT</th>
              <th rowSpan={2} title="Number of Meals" style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-sky-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Number of Meals">Meal count tracker ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â blank by default and never auto-populated. Separate from paid Meal Penalty (MP) hours and not added to SubTot.</HelpTip><span className="whitespace-nowrap">Meals</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-amber-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Holiday Double Rate">Holiday Double Time ({hdrMult}x base rate).</HelpTip><span>HDR</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-rose-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Meal Premium">Meal Premium hours/penalties.</HelpTip><span>MP</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-emerald-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Show Calls">Standard show calls worked.</HelpTip><span>Sho#</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 60, minWidth: 60 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-emerald-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Show Call Rate">Rate Sheet show call amount.</HelpTip><span>Sho$</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-purple-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Extended Show Hours">Extended Show Hours at 1.5x base rate.</HelpTip><span>Ext#</span></div></th>
              {showExtraRates && (<>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-teal-300 bg-teal-950/50 border-x border-t border-teal-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="sp_sho1" def="SpSho1" colLabels={colLabels} onSave={saveColLabel} /><HelpBubble title="Special Show 1 (# & $) — Multi-Skill Split Shows" text="Use for multi-skill split show calls or custom show deals. On a 2- or 3-skill split day, SpSho1 $ automatically fills from the split skill show rate when blank or $0 (keeping SpSho1 # blank so you enter the count manually), and standard Sho is highlighted in amber when a split sub-row uses a different skill rate. Click the label to rename for reports." /></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-sky-300 bg-sky-950/50 border-x border-t border-sky-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="sp_sho2" def="SpSho2" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Show 2 (# & $)">Second pair for any custom show call deal not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-violet-300 bg-violet-950/50 border-x border-t border-violet-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="spec1" def="SpRate1" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Rate 1 ($ & Hrs)">Use for any custom hourly rate not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-fuchsia-300 bg-fuchsia-950/50 border-x border-t border-fuchsia-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="spec2" def="SpRate2" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Rate 2 ($ & Hrs)">Second pair for any custom hourly rate not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={3} className="px-0.5 pt-1 pb-0.5 text-center text-amber-300 bg-amber-950/40 border-x border-t border-amber-500/30"><div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold"><span>Turn Around</span><HelpTip title="Turn Around (Manual Entry Required)">Steward must manually enter the Turn Around dollar rate ($), hours (Hrs), and any flat deal (Spec) per the applicable contract/CBA rulesÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Ânot auto-calculated.</HelpTip></div></th>
              </>)}
              <th rowSpan={2} style={stickySubTotHead} className={`sticky right-[76px] z-30 bg-slate-900 border-b border-slate-700 ${rightDividerCls} px-2 py-1.5 align-bottom text-right font-extrabold text-emerald-300`}>SubTot</th>
              <th rowSpan={2} style={stickyVacHead} className="sticky right-0 z-30 bg-[#0d2d44] border-b border-slate-700 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1.5 align-bottom text-right font-extrabold text-cyan-200">Vac</th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 border-r border-slate-700 px-2 py-1.5 align-bottom text-right text-amber-300">Gross</th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 px-2 py-1.5 align-bottom text-right">Flex</th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 px-2 py-1.5 align-bottom text-right">401k</th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 px-2 py-1.5 align-bottom text-right">Dues</th>
            </tr>
            {showExtraRates && (
            <tr className="text-[10px]">
              <th style={{ width: 24, minWidth: 24 }} className="px-0 py-0.5 text-center text-teal-200 bg-teal-950/50 border-l border-teal-500/30">#</th>
              <th style={{ width: 52, minWidth: 52 }} className="py-0.5 text-center text-teal-200 bg-teal-950/50 border-r border-teal-500/30">$</th>
              <th style={{ width: 24, minWidth: 24 }} className="px-0 py-0.5 text-center text-sky-200 bg-sky-950/50 border-l border-sky-500/30">#</th>
              <th style={{ width: 52, minWidth: 52 }} className="py-0.5 text-center text-sky-200 bg-sky-950/50 border-r border-sky-500/30">$</th>
              <th style={{ width: 24, minWidth: 24 }} className="px-0 py-0.5 text-center text-violet-200 bg-violet-950/50 border-l border-violet-500/30">Hrs</th>
              <th style={{ width: 52, minWidth: 52 }} className="py-0.5 text-center text-violet-200 bg-violet-950/50 border-r border-violet-500/30">$</th>
              <th style={{ width: 24, minWidth: 24 }} className="px-0 py-0.5 text-center text-fuchsia-200 bg-fuchsia-950/50 border-l border-fuchsia-500/30">Hrs</th>
              <th style={{ width: 52, minWidth: 52 }} className="py-0.5 text-center text-fuchsia-200 bg-fuchsia-950/50 border-r border-fuchsia-500/30">$</th>
              <th style={{ width: 48, minWidth: 48 }} className="py-0.5 text-center text-amber-200 bg-amber-950/40 border-l border-amber-500/30">$</th>
              <th style={{ width: 24, minWidth: 24 }} className="px-0 py-0.5 text-center text-amber-200 bg-amber-950/40">Hrs</th>
              <th style={{ width: 48, minWidth: 48 }} className="py-0.5 text-center text-amber-200 bg-amber-950/40 border-r border-amber-500/30">Spec</th>
            </tr>
            )}
          </thead>
          <tbody>{(() => {
            const vItems = shouldVirtualizeSteward ? stewardRowVirtualizer.getVirtualItems() : []
            const padTop = shouldVirtualizeSteward && vItems.length > 0 ? Math.max(0, vItems[0].start) : 0
            const padBot = shouldVirtualizeSteward && vItems.length > 0 ? Math.max(0, stewardRowVirtualizer.getTotalSize() - vItems[vItems.length - 1].end) : 0
            const indices = shouldVirtualizeSteward ? vItems.map((vi) => vi.index) : baseGridRows.map((_, i) => i)
            const allowEvtBadge = activeConsecutiveScope === 'NAMED_EVENT' || activeConsecutiveScope === 'BOTH'
            const allowEmpBadge = activeConsecutiveScope === 'EMPLOYER' || activeConsecutiveScope === 'BOTH'
            return (<>
              {padTop > 0 && <tr><td colSpan={showExtraRates ? 33 : 22} style={{ height: `${padTop}px` }} /></tr>}
              {indices.map((rIdx) => {
                const e = baseGridRows[rIdx]
                if (!e) return null
                const gName = posMap.get(Number(e.position_id))?.position_title || e.archived_position_title || 'Unassigned Skill'
                const prevRow = rIdx > 0 ? baseGridRows[rIdx - 1] : null
                const prevGName = prevRow ? (posMap.get(Number(prevRow.position_id))?.position_title || prevRow.archived_position_title || 'Unassigned Skill') : ''
                const showGroupHdr = groupBySkill && (rIdx === 0 || gName !== prevGName)
                const isCollapsed = groupBySkill && collapsedGroups.has(gName)
                const st = groupStats.get(gName)
                const w = e.employee_id ? (crewMap.get(String(e.employee_id)) ?? null) : null
                const isAdp = adpDone.has(e.rowKey)
                const curDateStr = String(e.date_worked || '').slice(0, 10)
                const prevDateStr = prevRow ? String(prevRow.date_worked || '').slice(0, 10) : ''
                const isNewDateBorder = rIdx > 0 && prevDateStr !== curDateStr
                const isChronologicalMode = viewMode === 'DATE' || (viewMode === 'SEN' && dispatchSortMode === 'CALL_LIST')
                const isNewDayBoundary = isChronologicalMode && !groupBySkill && curDateStr !== '' && (rIdx === 0 || curDateStr !== prevDateStr)
                const splitMeta = getSplitShowMeta(e)
                const cellExp = e.employee_id ? exposureRadar.byEmpDate.get(`${e.employee_id}_${curDateStr}`) : undefined
                const evtStreak = cellExp?.eventStreak || 0
                const empStreak = cellExp?.employerStreak || 0
                const showEvt = allowEvtBadge && ((evtStreak === 6 && effectiveRules.alert_6th_day !== false) || (evtStreak >= 7 && effectiveRules.alert_7th_day !== false))
                const showEmp = allowEmpBadge && !showEvt && ((empStreak === 6 && effectiveRules.alert_6th_day !== false) || (empStreak >= 7 && effectiveRules.alert_7th_day !== false))
                const rawFlags = prePayrollAudit.rowAnomalies.get(e.rowKey)
                const rowFlags = rawFlags ? rawFlags.filter((fl) => fl.code !== 'MISSING_MEAL_REVIEW') : EMPTY_ROW_FLAGS
                return (<React.Fragment key={e.rowKey}>
                  {isNewDayBoundary && (
                    <tr id={`day-${curDateStr}`} data-row-part-for={rIdx} className="scroll-mt-12 bg-cyan-900 select-none">
                      <td colSpan={4} style={{ position: 'sticky', left: 0, top: showExtraRates ? 84 : 64, zIndex: 25 }} className={`bg-cyan-900 border-y-2 border-cyan-400/75 px-3 py-1.5 font-mono text-xs font-extrabold uppercase tracking-wider text-white ${leftDividerCls}`}>
                        &#128197; {new Date(curDateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} ({curDateStr})
                      </td>
                      <td colSpan={showExtraRates ? 29 : 18} style={{ position: 'sticky', top: showExtraRates ? 84 : 64, zIndex: 21 }} className="bg-cyan-900 border-y-2 border-cyan-400/75" />
                    </tr>
                  )}
                  {showGroupHdr && st && (
                    <tr data-row-part-for={rIdx} onClick={() => setCollapsedGroups((prev) => { const n = new Set(prev); if (n.has(gName)) n.delete(gName); else n.add(gName); return n })} className="cursor-pointer bg-slate-800 hover:bg-slate-700 select-none">
                      <td colSpan={4} style={{ position: 'sticky', left: 0, zIndex: 20 }} className={`bg-slate-800 border-y border-cyan-500/30 px-2 py-1.5 font-bold text-cyan-200 ${leftDividerCls}`}>
                        <span className="mr-1.5 inline-block w-3 text-amber-300">{isCollapsed ? '\u25B8' : '\u25BE'}</span>
                        <span>{gName}</span>
                        <span className="ml-2 rounded border border-amber-500/30 bg-amber-950/50 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">L{st.lvl}</span>
                        <span className="ml-2 font-mono text-[11px] font-normal text-slate-300">({st.assigned}/{st.count} crew)</span>
                      </td>
                      <td colSpan={showExtraRates ? 23 : 12} className="bg-slate-800 border-y border-cyan-500/30" />
                      <td style={stickySubTotCell} className={`sticky right-[76px] z-20 bg-slate-800 border-y border-cyan-500/30 ${rightDividerCls} px-2 py-1.5 text-right font-mono text-[11px] font-bold text-emerald-300`}>${st.sub.toFixed(2)}</td>
                      <td style={stickyVacCell} className="sticky right-0 z-20 bg-[#0d2d44] border-y border-cyan-500/30 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1.5 text-right font-mono text-[11px] font-bold text-cyan-200">${st.vac.toFixed(2)}</td>
                      <td className="bg-slate-800 border-y border-cyan-500/30 px-2 py-1.5 text-right font-mono text-[11px] font-bold text-amber-300">${st.gross.toFixed(2)}</td>
                      <td colSpan={3} className="bg-slate-800 border-y border-cyan-500/30" />
                    </tr>
                  )}
                  {!isCollapsed && (
                    <StewardGridRowItem
                      baseRow={e}
                      rowDraft={drafts[e.rowKey]}
                      rIdx={rIdx}
                      worker={w}
                      isAdp={isAdp}
                      isNewDateBorder={isNewDateBorder}
                      showExtraRates={showExtraRates}
                      hourIncrement={hourIncrement}
                      positionTitle={gName}
                      positions={positions}
                      posOptions={posOptions}
                      levelOptions={levelOptions}
                      splits={splitsByRowKey[e.rowKey] || EMPTY_SPLITS}
                      hasSplitRateDiff={splitMeta.hasSplitRateDiff}
                      autoSpSho1Rate={splitMeta.autoSpSho1Rate}
                      autoSpSho2Rate={splitMeta.autoSpSho2Rate}
                      evtStreak={evtStreak}
                      empStreak={empStreak}
                      showEvt={showEvt}
                      showEmp={showEmp}
                      rowFlags={rowFlags}
                      calcRow={calcRow}
                      resolvePosRate={resolvePosRate}
                      stickyAdpCell={stickyAdpCell}
                      stickyPosCell={stickyPosCell}
                      stickyDateCell={stickyDateCell}
                      stickyTechCell={stickyTechCell}
                      stickySubTotCell={stickySubTotCell}
                      stickyVacCell={stickyVacCell}
                      stickyLeftTotalW={stickyLeftTotalW}
                      stickyRightTotalW={stickyRightTotalW}
                      leftDividerCls={leftDividerCls}
                      rightDividerCls={rightDividerCls}
                      onToggleAdp={handleToggleAdp}
                      onUpdateDraftField={handleUpdateDraftField}
                      onUpdateDraftPatch={handleUpdateDraftPatch}
                      onDeleteDraftField={handleDeleteDraftField}
                      onSaveRowPatch={stableSaveRowPatch}
                      onDeleteWalkIn={handleDeleteWalkIn}
                      onOpenQuickView={handleOpenQuickView}
                      onOpenInfraction={handleOpenInfraction}
                      onAddSplitShift={handleAddSplitShift}
                      onRemoveSplitShift={handleRemoveSplitShift}
                      onUpdateSplitShift={handleUpdateSplitShift}
                      onGridKey={onGridKey}
                      measureRef={shouldVirtualizeSteward ? stewardRowVirtualizer.measureElement : undefined}
                    />
                  )}
                </React.Fragment>)
              })}
              {padBot > 0 && <tr><td colSpan={showExtraRates ? 33 : 22} style={{ height: `${padBot}px` }} /></tr>}
            </>)
          })()}</tbody>
          <tfoot className="bg-slate-900 font-mono font-bold text-emerald-300">
            <tr>
              <td colSpan={4} style={{ position: 'sticky', left: 0, zIndex: 20 }} className={`bg-slate-900 border-t border-slate-700 p-2 text-right text-slate-300 ${leftDividerCls}`}>TOTALS:</td>
              <td colSpan={showExtraRates ? 23 : 12} className="bg-slate-900 border-t border-slate-700 p-2" />
              <td style={stickySubTotCell} className={`sticky right-[76px] z-20 bg-slate-900 border-t border-slate-700 ${rightDividerCls} px-2 py-1.5 text-right font-extrabold text-emerald-300`}>${totals.sub.toFixed(2)}</td>
              <td style={stickyVacCell} className="sticky right-0 z-20 bg-[#0b2538] border-t border-slate-700 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1.5 text-right font-extrabold text-cyan-200">${totals.vac.toFixed(2)}</td>
              <td className="bg-slate-900 border-t border-slate-700 border-r border-slate-700 px-2 py-1.5 text-right text-amber-300">${totals.gross.toFixed(2)}</td>
              <td className="bg-slate-900 border-t border-slate-700 px-2 py-1.5 text-right">${totals.flex.toFixed(2)}</td>
              <td className="bg-slate-900 border-t border-slate-700 px-2 py-1.5 text-right">${totals.ret.toFixed(2)}</td>
              <td className="bg-slate-900 border-t border-slate-700 px-2 py-1.5 text-right">${totals.dues.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
      <EmployeeQuickViewModal
        employee={quickViewState?.employee || null}
        defaultDaysFilter={10}
        canViewRates={canViewQuickHistoryRates}
        canEdit={canEditQuickHistory}
        anchorDate={quickViewState?.anchorDate || null}
        streakBanner={quickViewState?.streakBanner || null}
        onClose={() => setQuickViewState(null)}
      />
      {infModal && <InfractionDrawer showId={showId} defaultEmpId={infModal.empId} defaultDate={infModal.date} crew={sortedCrew} onClose={() => setInfModal(null)} />}
      <ShowActivityLogDrawer
        open={activityLogOpen}
        showName={show?.project_name}
        logs={activityLogs}
        loading={activityLogsLoading}
        onRefresh={refreshActivityLogs}
        onClose={() => setActivityLogOpen(false)}
      />
      {canShowStewardCba && (
        <ContractAssistantDrawer
          open={cbaDrawerOpen}
          onClose={() => setCbaDrawerOpen(false)}
          showId={String(showId)}
          initialContractId={governingMasterCbaId}
          masterContractId={governingMasterCbaId}
          employerId={show?.employer_id || null}
          rateSheetName={activeContract?.contract_name || activeContract?.name || null}
          rateSheetRules={effectiveRules}
          rateSheetNotes={activeContract?.notes || null}
          masterContractTitle={linkedMasterCba?.title || null}
          masterContractStartDate={linkedMasterCba?.contract_start_date || null}
          masterContractEndDate={linkedMasterCba?.contract_end_date || null}
          rawText={linkedMasterCba?.raw_text || null}
          pdfStoragePath={linkedMasterCba?.pdf_storage_path || null}
          pdfFileName={linkedMasterCba?.pdf_file_name || null}
          clauses={linkedMasterCba?.clauses_json || []}
        />
      )}
    </div>
  )
}
export default function StewardReconciliationPage() { return <Suspense fallback={<div className="p-6 text-slate-400">Loading...</div>}><StewardReconciliationInner /></Suspense> }