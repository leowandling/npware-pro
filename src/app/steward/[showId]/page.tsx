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
import { Suspense, useEffect, useState, useCallback, useMemo, useRef, useTransition } from 'react'
import { useParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { BookOpenCheck } from 'lucide-react'
import HelpTip from '@/components/HelpTip'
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
import { extractCallStartHHMM, formatCompactDateMMDDYY, normalizeCompactTimeInput, resolveStewardRowTimes } from '@/lib/stewardTime'
import { gridCellProps, handleTableArrowKey } from '@/lib/tableNav'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { appAlert } from '@/components/AppDialogHost'
import { formatDbError } from '@/lib/friendlyErrors'
import {
  AddSplitShiftButton,
  StewardSplitShiftRows,
  type SplitShiftItem,
} from '@/components/StewardSplitShiftRows'
import type { Database } from '@/types/database'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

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
  const [activeTab, setActiveTab] = useState<'GRID' | 'ABI'>('GRID')
  const [viewMode, setViewMode] = useState<'POSITION' | 'SKILL' | 'DATE' | 'AZ'>('AZ')
  const [groupBySkill, setGroupBySkill] = useState(false)
  const [showExtraRatesOverride, setShowExtraRatesOverride] = useState<boolean | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriodBlock[]>(createDefaultPayrollPeriods)
  const periodsLoadedRef = useRef(false)
  const [dateFilter, setDateFilter] = useState<string>('ALL')
  const [isStewardDatePending, setIsStewardDatePending] = useState(false)
  const applyDateFilter = useCallback((nextVal: string) => {
    setIsStewardDatePending(true)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setDateFilter(nextVal)
        setTimeout(() => setIsStewardDatePending(false), 50)
      })
    })
  }, [])
  const autoDayPickedRef = useRef(false)
  const [showArchived, setShowArchived] = useState(false)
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
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const [loadedMasterCba, setLoadedMasterCba] = useState<MasterContractRecord | null>(null)
  const cbaAccess = useCbaAccess(supabase)
  const userPerms = useUserPermissions(supabase)
  const canViewQuickHistoryRates = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'
  const canEditQuickHistory = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'

  const [fullCrewLoaded, setFullCrewLoaded] = useState(false);

  const ensureFullCrew = useCallback(async () => {
    if (fullCrewLoaded) return;
    setFullCrewLoaded(true);
    try {
      const cached = sessionStorage.getItem('np_crew_v3');
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          const parsedRows = parsed as StewardCrewRecord[];
          setCrew((prev) => {
            const m = new Map(prev.map((x) => [String(x.id), x]));
            parsedRows.forEach((x) => m.set(String(x.id), x));
            return Array.from(m.values());
          });
          return;
        }
      }
    } catch {}
    const rows = await fetchAllCrew<StewardCrewRecord>(supabase, 'id, first_name, last_name, sen_number, phone, last4_ssn');
    if (rows.length > 0) {
      try { sessionStorage.setItem('np_crew_v3', JSON.stringify(rows)); } catch {}
      setCrew((prev) => {
        const m = new Map(prev.map((x) => [String(x.id), x]));
        rows.forEach((x) => m.set(String(x.id), x));
        return Array.from(m.values());
      });
    }
  }, [fullCrewLoaded]);

  const load = useCallback(async () => {
    const getCached = async <T,>(key: string, fetcher: () => Promise<T>): Promise<T> => {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (!Array.isArray(parsed) || parsed.length > 0)) return parsed as T;
        }
      } catch {}
      const fresh = await fetcher();
      try {
        if (fresh && (!Array.isArray(fresh) || fresh.length > 0)) {
          sessionStorage.setItem(key, JSON.stringify(fresh));
        }
      } catch {}
      return fresh;
    };

    const [sh, ctRows, posRows, ent, lc, orgData, splitsRes] = await Promise.all([
      supabase
        .from('shows')
        .select('id, project_name, event_series, job_number, status, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, report_col_labels, payroll_periods, pay_start_1, pay_end_1, event_id_p1, pay_start_2, pay_end_2, event_id_p2, venues(venue_name), employers!shows_employer_id_fkey(id, legal_name), rate_sheet:contracts!shows_rate_sheet_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)), contract:contracts!shows_contract_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate))')
        .eq('id', showId)
        .single(),
      getCached<StewardContractRecord[]>('np_contracts_v4', async () => ((await supabase.from('contracts').select('id, parent_contract_id, contract_name, is_active, contract_end_date, vac_plan_rate, flex_plan_rate, ret_plan_rate, dues_rate, meal_penalty_trigger_hours, turnaround_window_hours, rules_json, parsing_rules, notes').order('contract_name')).data || []) as StewardContractRecord[]),
      getCached<StewardPositionRecord[]>('np_positions_v2', async () => ((await supabase.from('positions').select('id, position_title, level_number').order('position_title')).data || []) as StewardPositionRecord[]),
      supabase
        .from('steward_time_entries')
        .select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec, crew_members!steward_time_entries_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn)')
        .eq('show_id', showId),
      supabase
        .from('labor_calls')
        .select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate, archived_position_title, call_assignments(id, call_id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn))')
        .eq('show_id', showId)
        .is('cancelled_at', null)
        .order('call_start'),
      getCached<{ hdr_multiplier?: number | null } | null>('np_steward_org_v1', async () => ((await supabase.from('org_settings').select('hdr_multiplier').limit(1).maybeSingle()).data as { hdr_multiplier?: number | null } | null) || null),
      supabase
        .from('steward_shift_splits')
        .select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate')
        .eq('show_id', showId)
        .order('split_index', { ascending: true }),
    ]);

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

    // Extract only the crew_members assigned to this show's calls or time entries (zero full-table scan!)
    const scopedCrew = new Map<string, StewardCrewRecord>();
    for (const e of entRows) {
      const cm = Array.isArray(e.crew_members) ? e.crew_members[0] : e.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
    }
    for (const a of flatAsg) {
      const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
    }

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
  const canShowStewardCba =
    Boolean(governingMasterCbaId) &&
    cbaAccess.loaded &&
    cbaAccess.canViewAnyCba &&
    cbaAccess.canAccessContract(governingMasterCbaId)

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
  const resolvePosRate = useCallback((
    posId: string | number | null | undefined,
    fallbackLvl = 1,
    explicitLevelOverride?: number | null
  ) => {
    const pid = Number(posId || 0);
    const p = posMap.get(pid);
    const ov = posOverrides.find((o) => Number(o.position_id) === pid);
    const hasExplicitLvl =
      explicitLevelOverride != null &&
      Number.isFinite(Number(explicitLevelOverride)) &&
      Number(explicitLevelOverride) >= 1 &&
      Number(explicitLevelOverride) <= 30;
    const lvl = hasExplicitLvl
      ? Math.round(Number(explicitLevelOverride))
      : Number(ov?.override_level || p?.level_number || fallbackLvl || 1);
    const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl);
    const useOvHourly =
      ov?.override_hourly_rate != null &&
      (!hasExplicitLvl || Number(ov.override_level || 0) === lvl);
    const base = useOvHourly ? Number(ov!.override_hourly_rate) : Number(lr?.base_pay_rate ?? lr?.base_rate ?? 0);
    const showRate = Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0);
    return { lvl, base, showRate, isOverride: Boolean(hasExplicitLvl || ov) };
  }, [posMap, posOverrides, levelRates, contractId]);
  const gridRows: StewardGridRow[] = useMemo(() => {
    const usedEntryIds = new Set<string>()
    const slotRows: StewardGridRow[] = calls.flatMap((c) => {
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
      const cAsg = assignments.filter(
        (a) =>
          a.call_id === c.id &&
          !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'].includes(
            (a.status || '').toUpperCase()
          )
      )
      const dateStr = c.call_start ? new Date(c.call_start).toLocaleDateString('en-CA') : (show?.start_date || '')
      return Array.from({ length: qty }, (_, idx): StewardGridRow => {
        const a = cAsg[idx] || null
        const empId = a?.employee_id || null
        const existing = empId ? (entries.find((e) => String(e.employee_id || '') === String(empId) && String(e.date_worked) === dateStr && !usedEntryIds.has(String(e.id))) || null) : null
        if (existing) usedEntryIds.add(String(existing.id))
        const activePosId = existing?.position_id ?? c.position_id ?? null
        const rowLevelOverride = existing?.level_number ?? c.resolved_level ?? null
        const resolved = resolvePosRate(activePosId, 1, rowLevelOverride)
        const lvl = resolved.lvl
        const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl)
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
    const rawAll: StewardGridRow[] = [...slotRows, ...walkIns].map((r) => ({ ...r, ...(drafts[r.rowKey] || {}) } as StewardGridRow))
    const activePp = getActivePayrollPeriod(payrollPeriods)
    const byDate = dateFilter === 'ALL' ? rawAll : rawAll.filter((r) => String(r.date_worked || '').slice(0, 10) === dateFilter)
    const all = !activePp ? byDate : byDate.filter((r) => isDateInPayrollPeriod(r.date_worked, activePp))
    const cmpLastName = (a: StewardGridRow, b: StewardGridRow) => {
      const wa = a.employee_id ? crewMap.get(String(a.employee_id)) : null
      const wb = b.employee_id ? crewMap.get(String(b.employee_id)) : null
      if (!wa && !wb) return 0; if (!wa) return 1; if (!wb) return -1
      return (wa.last_name || '').localeCompare(wb.last_name || '') || (wa.first_name || '').localeCompare(wb.first_name || '')
    }
    const getSkillName = (r: StewardGridRow) => posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
    const innerSort = (a: StewardGridRow, b: StewardGridRow) => {
      if (viewMode === 'DATE') return String(a.date_worked || '').localeCompare(String(b.date_worked || '')) || cmpLastName(a, b)
      if (viewMode === 'AZ' || viewMode === 'SKILL') return cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || ''))
      return 0
    }
    if (groupBySkill) {
      const skillOrder = Array.from(new Set(all.map(getSkillName)))
      if (viewMode !== 'POSITION') skillOrder.sort((a, b) => a.localeCompare(b))
      return [...all].sort((a, b) => (skillOrder.indexOf(getSkillName(a)) - skillOrder.indexOf(getSkillName(b))) || innerSort(a, b))
    }
    if (viewMode === 'SKILL') {
      return [...all].sort((a, b) => getSkillName(a).localeCompare(getSkillName(b)) || cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || '')))
    }
    if (viewMode === 'DATE' || viewMode === 'AZ') {
      return [...all].sort(innerSort)
    }
    return all
  }, [calls, assignments, entries, show, posMap, levelRates, contractId, viewMode, groupBySkill, dateFilter, payrollPeriods, crewMap, drafts, resolvePosRate])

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
      if (updErr) { await appAlert('Update error: ' + updErr.message, { title: 'Save Error' }); return false }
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
      if (insErr) { await appAlert('Save error: ' + insErr.message, { title: 'Save Error' }); return false }
      savedRecord = (insData as StewardTimeEntryRecord | null) || null
    }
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
    if (!keys.length) { setSaveMsg('All rows saved'); await load(); return }
    setSaving(true)
    for (const k of keys) {
      const r = gridRows.find((x) => x.rowKey === k)
      if (r) await saveRowPatch(r, drafts[k], true)
    }
    setSaving(false); setSaveMsg('Payroll Saved'); await load()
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
      if (callErr) { alert('Dispatch call error: ' + callErr.message); return; }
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
      if (asgErr) { alert('Dispatch assign error: ' + asgErr.message); return; }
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
  const shouldVirtualizeSteward = gridRows.length > 50
  const stewardRowVirtualizer = useVirtualizer({
    count: shouldVirtualizeSteward ? gridRows.length : 0,
    getScrollElement: () => stewardScrollRef.current,
    estimateSize: () => 46,
    overscan: 14,
  })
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

  function onGridKey(ev: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    // Index 9 is read-only show_call_rate (<span>), so jump cleanly between 8 (Sho#) and 10 (Ext#)
    if (ev.key === 'ArrowLeft' && c === 10) {
      ev.preventDefault()
      const el = document.getElementById(`cell-${r}-8`) as HTMLInputElement | null
      if (el) { el.focus(); el.select() }
      return
    }
    if (ev.key === 'ArrowRight' && c === 8) {
      ev.preventDefault()
      const el = document.getElementById(`cell-${r}-10`) as HTMLInputElement | null
      if (el) { el.focus(); el.select() }
      return
    }
    handleTableArrowKey(ev, 'cell', r, c)
  }

  const saveColLabel = async (key: string, val: string) => {
    const next = { ...colLabels, [key]: val.trim() };
    setColLabels(next);
    const { error } = await supabase.from('shows').update({ report_col_labels: next }).eq('id', showId);
    if (error) setSaveMsg('Column label save failed: ' + error.message);
  };

  const activePayrollPeriod = useMemo(
    () => getActivePayrollPeriod(payrollPeriods),
    [payrollPeriods]
  );

  const persistPayrollPeriods = async (nextPeriods: PayrollPeriodBlock[]) => {
    setPayrollPeriods(nextPeriods);
    const patch = serializePayrollPeriodsPatch(nextPeriods);
    const { error } = await supabase.from('shows').update(patch).eq('id', showId);
    if (error) setSaveMsg('Payroll block save failed: ' + error.message);
    else setSaveMsg('Saved Payroll Blocks');
  };

  const confirmBeforeExport = () => {
    if (prePayrollAudit.criticalCount > 0 || prePayrollAudit.warningCount > 0) {
      const msg =
        prePayrollAudit.criticalCount > 0
          ? `Pre-Payroll Audit found ${prePayrollAudit.criticalCount} critical issue(s) ($0 rates) and ${prePayrollAudit.warningCount} review alert(s). Export payroll CSV anyway?`
          : `Pre-Payroll Audit flagged ${prePayrollAudit.warningCount} review alert(s) (meal windows, overnight DT, walk-ins, or OT spikes). Export payroll CSV anyway?`
      return window.confirm(msg)
    }
    return true
  }

  function exportCsv() {
    if (!show) return
    if (!confirmBeforeExport()) return
    const periodLabel = activePayrollPeriod ? `Payroll ${activePayrollPeriod.id}` : 'All Dates';
    const eventAbiId = activePayrollPeriod?.event_id || '';
    const hdr = ['Job#', 'Show', 'Employer', 'PayrollBlock', 'Event_ABI_ID', 'Date', 'Sen#', 'Employee', 'Attn', 'LateMin', 'Position', 'Lvl', 'Start', 'End', 'Rate', 'ST', 'OT', 'DT', 'Meals', 'HDR', 'MP', 'Sho#', 'Sho$', 'Ext#', (colLabels.sp_sho1 || 'SpSho1') + '#', (colLabels.sp_sho1 || 'SpSho1') + '$', (colLabels.sp_sho2 || 'SpSho2') + '#', (colLabels.sp_sho2 || 'SpSho2') + '$', (colLabels.spec1 || 'SpRate1') + '$', (colLabels.spec1 || 'SpRate1') + 'H', (colLabels.spec2 || 'SpRate2') + '$', (colLabels.spec2 || 'SpRate2') + 'H', 'SubTotal', 'Vac', 'Gross', 'Flex', '401k', 'Dues'];
    const csvLines = gridRows.filter((r) => r.employee_id).map((e) => {
      const w = crewMap.get(String(e.employee_id)); const c = calcRow(e); const pos = posMap.get(Number(e.position_id));
      const mealsVal = e.meals != null && e.meals !== '' ? e.meals : '';
      return [show.job_number, `"${show.project_name}"`, `"${employer?.legal_name || ""}"`, `"${periodLabel}"`, `"${eventAbiId}"`, e.date_worked, w?.sen_number || "", `"${w?.last_name || ""}, ${w?.first_name || ""}"`, e.attendance_status || "ON_TIME", e.late_minutes || 0, `"${pos?.position_title || e.archived_position_title || "Archived"}"`, e.level_number, e.start_time || '', e.end_time || '', e.base_rate, e.st_hours, e.ot_hours, e.dt_hours, mealsVal, e.hdr_hours || 0, e.mp_hours, e.num_show_calls, e.show_call_rate || 0, e.num_ext_shows || 0, e.sp_sho1_hours || 0, e.sp_sho1_rate || 0, e.sp_sho2_hours || 0, e.sp_sho2_rate || 0, e.special_rate || 0, e.special_rate_hours || 0, e.special_rate2 || 0, e.special_rate2_hours || 0, c.sub.toFixed(2), c.vac.toFixed(2), c.gross.toFixed(2), c.flex.toFixed(2), c.ret.toFixed(2), c.dues.toFixed(2)].join(",");
    });
    const suffix = activePayrollPeriod ? `_P${activePayrollPeriod.id}` : '';
    const blob = new Blob([[hdr.join(","), ...csvLines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Steward_Report_${show.job_number || show.id}${suffix}.csv`; a.click();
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

  // Sticky column geometry (contiguous sticky-left Employee/Position + always-visible sticky-right SubTot & Vac)
  const adpW = 34
  const posW = showExtraRates ? 136 : 176
  const dateW = 74
  const techW = showExtraRates ? 380 : 380
  const subTotW = 78
  const vacW = 76
  const posLeft = adpW
  const dateLeft = adpW + posW
  const techLeft = adpW + posW + dateW
  const stickyLeftTotalW = techLeft + techW
  const stickyRightTotalW = subTotW + vacW

  const stickyAdpHead: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 30, width: adpW, minWidth: adpW, maxWidth: adpW }
  const stickyPosHead: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 30, width: posW, minWidth: posW, maxWidth: posW }
  const stickyDateHead: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 30, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyTechHead: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 30, width: techW, minWidth: techW, maxWidth: techW }

  const stickyAdpCell: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 20, width: adpW, minWidth: adpW, maxWidth: adpW }
  const stickyPosCell: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 20, width: posW, minWidth: posW, maxWidth: posW }
  const stickyDateCell: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 20, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyTechCell: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 20, width: techW, minWidth: techW, maxWidth: techW }

  const stickySubTotHead: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 30, width: subTotW, minWidth: subTotW, maxWidth: subTotW }
  const stickyVacHead: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 30, width: vacW, minWidth: vacW, maxWidth: vacW }
  const stickySubTotCell: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 20, width: subTotW, minWidth: subTotW, maxWidth: subTotW }
  const stickyVacCell: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 20, width: vacW, minWidth: vacW, maxWidth: vacW }

  const rightDividerCls = 'border-l-2 border-cyan-500/60 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.8)]'
  const leftDividerCls = 'border-r-2 border-slate-700 shadow-[6px_0_12px_-4px_rgba(0,0,0,0.75)]'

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
            <button type="button" onClick={commitAllPayroll} disabled={saving} className={`rounded px-3 py-1.5 font-bold ${Object.keys(drafts).length ? 'bg-amber-400 text-slate-950 animate-pulse' : 'bg-cyan-500 text-slate-950'}`}>{saving ? 'Saving...' : Object.keys(drafts).length ? `Sign Off & Save (${Object.keys(drafts).length})` : (saveMsg || 'Sign Off & Save')}</button>
            <button type="button" onClick={async () => { await commitAllPayroll(); setActiveTab('ABI') }} disabled={saving} className="rounded border border-emerald-400/70 bg-emerald-950/70 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-900 disabled:opacity-40" title="Commit all reconciled hours and open the A–Z ABI Quick-Entry view">Sign Off &rarr; ABI</button>
            <button type="button" onClick={async () => { await commitAllPayroll(); exportCsv() }} className="rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">Export CSV</button>
          </div>
        </div>
            }}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-semibold text-cyan-300 hover:bg-slate-700"
          >
            + Add Payroll
          </button>
          {activePayrollPeriod && (
            <span className="rounded border border-cyan-400/50 bg-cyan-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
              Scoped: Payroll {activePayrollPeriod.id}
              {activePayrollPeriod.start || activePayrollPeriod.end
                ? ` (${activePayrollPeriod.start || '...'} → ${activePayrollPeriod.end || '...'})`
                : ' (Set Dates)'}
              {activePayrollPeriod.event_id ? ` · ${activePayrollPeriod.event_id}` : ''}
            </span>
          )}
        </div>
export default function StewardReconciliationPage() { return <Suspense fallback={<div className="p-6 text-slate-400">Loading...</div>}><StewardReconciliationInner /></Suspense> }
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
import { Suspense, useEffect, useState, useCallback, useMemo, useRef, useTransition } from 'react'
import { useParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { BookOpenCheck } from 'lucide-react'
import HelpTip from '@/components/HelpTip'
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
import { extractCallStartHHMM, formatCompactDateMMDDYY, normalizeCompactTimeInput, resolveStewardRowTimes } from '@/lib/stewardTime'
import { gridCellProps, handleTableArrowKey } from '@/lib/tableNav'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { appAlert } from '@/components/AppDialogHost'
import { formatDbError } from '@/lib/friendlyErrors'
import {
  AddSplitShiftButton,
  StewardSplitShiftRows,
  type SplitShiftItem,
} from '@/components/StewardSplitShiftRows'
import type { Database } from '@/types/database'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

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
  const [activeTab, setActiveTab] = useState<'GRID' | 'ABI'>('GRID')
  const [viewMode, setViewMode] = useState<'POSITION' | 'SKILL' | 'DATE' | 'AZ'>('AZ')
  const [groupBySkill, setGroupBySkill] = useState(false)
  const [showExtraRatesOverride, setShowExtraRatesOverride] = useState<boolean | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriodBlock[]>(createDefaultPayrollPeriods)
  const periodsLoadedRef = useRef(false)
  const [dateFilter, setDateFilter] = useState<string>('ALL')
  const [isStewardDatePending, setIsStewardDatePending] = useState(false)
  const applyDateFilter = useCallback((nextVal: string) => {
    setIsStewardDatePending(true)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setDateFilter(nextVal)
        setTimeout(() => setIsStewardDatePending(false), 50)
      })
    })
  }, [])
  const autoDayPickedRef = useRef(false)
  const [showArchived, setShowArchived] = useState(false)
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
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const [loadedMasterCba, setLoadedMasterCba] = useState<MasterContractRecord | null>(null)
  const cbaAccess = useCbaAccess(supabase)
  const userPerms = useUserPermissions(supabase)
  const canViewQuickHistoryRates = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'
  const canEditQuickHistory = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'

  const [fullCrewLoaded, setFullCrewLoaded] = useState(false);

  const ensureFullCrew = useCallback(async () => {
    if (fullCrewLoaded) return;
    setFullCrewLoaded(true);
    try {
      const cached = sessionStorage.getItem('np_crew_v3');
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        if (Array.isArray(parsed) && parsed.length > 0) {
          const parsedRows = parsed as StewardCrewRecord[];
          setCrew((prev) => {
            const m = new Map(prev.map((x) => [String(x.id), x]));
            parsedRows.forEach((x) => m.set(String(x.id), x));
            return Array.from(m.values());
          });
          return;
        }
      }
    } catch {}
    const rows = await fetchAllCrew<StewardCrewRecord>(supabase, 'id, first_name, last_name, sen_number, phone, last4_ssn');
    if (rows.length > 0) {
      try { sessionStorage.setItem('np_crew_v3', JSON.stringify(rows)); } catch {}
      setCrew((prev) => {
        const m = new Map(prev.map((x) => [String(x.id), x]));
        rows.forEach((x) => m.set(String(x.id), x));
        return Array.from(m.values());
      });
    }
  }, [fullCrewLoaded]);

  const load = useCallback(async () => {
    const getCached = async <T,>(key: string, fetcher: () => Promise<T>): Promise<T> => {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (!Array.isArray(parsed) || parsed.length > 0)) return parsed as T;
        }
      } catch {}
      const fresh = await fetcher();
      try {
        if (fresh && (!Array.isArray(fresh) || fresh.length > 0)) {
          sessionStorage.setItem(key, JSON.stringify(fresh));
        }
      } catch {}
      return fresh;
    };

    const [sh, ctRows, posRows, ent, lc, orgData, splitsRes] = await Promise.all([
      supabase
        .from('shows')
        .select('id, project_name, event_series, job_number, status, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, report_col_labels, payroll_periods, pay_start_1, pay_end_1, event_id_p1, pay_start_2, pay_end_2, event_id_p2, venues(venue_name), employers!shows_employer_id_fkey(id, legal_name), rate_sheet:contracts!shows_rate_sheet_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)), contract:contracts!shows_contract_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate))')
        .eq('id', showId)
        .single(),
      getCached<StewardContractRecord[]>('np_contracts_v4', async () => ((await supabase.from('contracts').select('id, parent_contract_id, contract_name, is_active, contract_end_date, vac_plan_rate, flex_plan_rate, ret_plan_rate, dues_rate, meal_penalty_trigger_hours, turnaround_window_hours, rules_json, parsing_rules, notes').order('contract_name')).data || []) as StewardContractRecord[]),
      getCached<StewardPositionRecord[]>('np_positions_v2', async () => ((await supabase.from('positions').select('id, position_title, level_number').order('position_title')).data || []) as StewardPositionRecord[]),
      supabase
        .from('steward_time_entries')
        .select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec, crew_members!steward_time_entries_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn)')
        .eq('show_id', showId),
      supabase
        .from('labor_calls')
        .select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate, archived_position_title, call_assignments(id, call_id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn))')
        .eq('show_id', showId)
        .is('cancelled_at', null)
        .order('call_start'),
      getCached<{ hdr_multiplier?: number | null } | null>('np_steward_org_v1', async () => ((await supabase.from('org_settings').select('hdr_multiplier').limit(1).maybeSingle()).data as { hdr_multiplier?: number | null } | null) || null),
      supabase
        .from('steward_shift_splits')
        .select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate')
        .eq('show_id', showId)
        .order('split_index', { ascending: true }),
    ]);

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

    // Extract only the crew_members assigned to this show's calls or time entries (zero full-table scan!)
    const scopedCrew = new Map<string, StewardCrewRecord>();
    for (const e of entRows) {
      const cm = Array.isArray(e.crew_members) ? e.crew_members[0] : e.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
    }
    for (const a of flatAsg) {
      const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members;
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
    }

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
  const canShowStewardCba =
    Boolean(governingMasterCbaId) &&
    cbaAccess.loaded &&
    cbaAccess.canViewAnyCba &&
    cbaAccess.canAccessContract(governingMasterCbaId)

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
  const resolvePosRate = useCallback((
    posId: string | number | null | undefined,
    fallbackLvl = 1,
    explicitLevelOverride?: number | null
  ) => {
    const pid = Number(posId || 0);
    const p = posMap.get(pid);
    const ov = posOverrides.find((o) => Number(o.position_id) === pid);
    const hasExplicitLvl =
      explicitLevelOverride != null &&
      Number.isFinite(Number(explicitLevelOverride)) &&
      Number(explicitLevelOverride) >= 1 &&
      Number(explicitLevelOverride) <= 30;
    const lvl = hasExplicitLvl
      ? Math.round(Number(explicitLevelOverride))
      : Number(ov?.override_level || p?.level_number || fallbackLvl || 1);
    const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl);
    const useOvHourly =
      ov?.override_hourly_rate != null &&
      (!hasExplicitLvl || Number(ov.override_level || 0) === lvl);
    const base = useOvHourly ? Number(ov!.override_hourly_rate) : Number(lr?.base_pay_rate ?? lr?.base_rate ?? 0);
    const showRate = Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0);
    return { lvl, base, showRate, isOverride: Boolean(hasExplicitLvl || ov) };
  }, [posMap, posOverrides, levelRates, contractId]);
  const gridRows: StewardGridRow[] = useMemo(() => {
    const usedEntryIds = new Set<string>()
    const slotRows: StewardGridRow[] = calls.flatMap((c) => {
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
      const cAsg = assignments.filter(
        (a) =>
          a.call_id === c.id &&
          !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'].includes(
            (a.status || '').toUpperCase()
          )
      )
      const dateStr = c.call_start ? new Date(c.call_start).toLocaleDateString('en-CA') : (show?.start_date || '')
      return Array.from({ length: qty }, (_, idx): StewardGridRow => {
        const a = cAsg[idx] || null
        const empId = a?.employee_id || null
        const existing = empId ? (entries.find((e) => String(e.employee_id || '') === String(empId) && String(e.date_worked) === dateStr && !usedEntryIds.has(String(e.id))) || null) : null
        if (existing) usedEntryIds.add(String(existing.id))
        const activePosId = existing?.position_id ?? c.position_id ?? null
        const rowLevelOverride = existing?.level_number ?? c.resolved_level ?? null
        const resolved = resolvePosRate(activePosId, 1, rowLevelOverride)
        const lvl = resolved.lvl
        const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl)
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
    const rawAll: StewardGridRow[] = [...slotRows, ...walkIns].map((r) => ({ ...r, ...(drafts[r.rowKey] || {}) } as StewardGridRow))
    const activePp = getActivePayrollPeriod(payrollPeriods)
    const byDate = dateFilter === 'ALL' ? rawAll : rawAll.filter((r) => String(r.date_worked || '').slice(0, 10) === dateFilter)
    const all = !activePp ? byDate : byDate.filter((r) => isDateInPayrollPeriod(r.date_worked, activePp))
    const cmpLastName = (a: StewardGridRow, b: StewardGridRow) => {
      const wa = a.employee_id ? crewMap.get(String(a.employee_id)) : null
      const wb = b.employee_id ? crewMap.get(String(b.employee_id)) : null
      if (!wa && !wb) return 0; if (!wa) return 1; if (!wb) return -1
      return (wa.last_name || '').localeCompare(wb.last_name || '') || (wa.first_name || '').localeCompare(wb.first_name || '')
    }
    const getSkillName = (r: StewardGridRow) => posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
    const innerSort = (a: StewardGridRow, b: StewardGridRow) => {
      if (viewMode === 'DATE') return String(a.date_worked || '').localeCompare(String(b.date_worked || '')) || cmpLastName(a, b)
      if (viewMode === 'AZ' || viewMode === 'SKILL') return cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || ''))
      return 0
    }
    if (groupBySkill) {
      const skillOrder = Array.from(new Set(all.map(getSkillName)))
      if (viewMode !== 'POSITION') skillOrder.sort((a, b) => a.localeCompare(b))
      return [...all].sort((a, b) => (skillOrder.indexOf(getSkillName(a)) - skillOrder.indexOf(getSkillName(b))) || innerSort(a, b))
    }
    if (viewMode === 'SKILL') {
      return [...all].sort((a, b) => getSkillName(a).localeCompare(getSkillName(b)) || cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || '')))
    }
    if (viewMode === 'DATE' || viewMode === 'AZ') {
      return [...all].sort(innerSort)
    }
    return all
  }, [calls, assignments, entries, show, posMap, levelRates, contractId, viewMode, groupBySkill, dateFilter, payrollPeriods, crewMap, drafts, resolvePosRate])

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
      if (updErr) { await appAlert('Update error: ' + updErr.message, { title: 'Save Error' }); return false }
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
      if (insErr) { await appAlert('Save error: ' + insErr.message, { title: 'Save Error' }); return false }
      savedRecord = (insData as StewardTimeEntryRecord | null) || null
    }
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
    if (!keys.length) { setSaveMsg('All rows saved'); await load(); return }
    setSaving(true)
    for (const k of keys) {
      const r = gridRows.find((x) => x.rowKey === k)
      if (r) await saveRowPatch(r, drafts[k], true)
    }
    setSaving(false); setSaveMsg('Payroll Saved'); await load()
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
      if (callErr) { alert('Dispatch call error: ' + callErr.message); return; }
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
      if (asgErr) { alert('Dispatch assign error: ' + asgErr.message); return; }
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
  const shouldVirtualizeSteward = gridRows.length > 50
  const stewardRowVirtualizer = useVirtualizer({
    count: shouldVirtualizeSteward ? gridRows.length : 0,
    getScrollElement: () => stewardScrollRef.current,
    estimateSize: () => 46,
    overscan: 14,
  })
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

  function onGridKey(ev: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    // Index 9 is read-only show_call_rate (<span>), so jump cleanly between 8 (Sho#) and 10 (Ext#)
    if (ev.key === 'ArrowLeft' && c === 10) {
      ev.preventDefault()
      const el = document.getElementById(`cell-${r}-8`) as HTMLInputElement | null
      if (el) { el.focus(); el.select() }
      return
    }
    if (ev.key === 'ArrowRight' && c === 8) {
      ev.preventDefault()
      const el = document.getElementById(`cell-${r}-10`) as HTMLInputElement | null
      if (el) { el.focus(); el.select() }
      return
    }
    handleTableArrowKey(ev, 'cell', r, c)
  }

  const saveColLabel = async (key: string, val: string) => {
    const next = { ...colLabels, [key]: val.trim() };
    setColLabels(next);
    const { error } = await supabase.from('shows').update({ report_col_labels: next }).eq('id', showId);
    if (error) setSaveMsg('Column label save failed: ' + error.message);
  };

  const activePayrollPeriod = useMemo(
    () => getActivePayrollPeriod(payrollPeriods),
    [payrollPeriods]
  );

  const persistPayrollPeriods = async (nextPeriods: PayrollPeriodBlock[]) => {
    setPayrollPeriods(nextPeriods);
    const patch = serializePayrollPeriodsPatch(nextPeriods);
    const { error } = await supabase.from('shows').update(patch).eq('id', showId);
    if (error) setSaveMsg('Payroll block save failed: ' + error.message);
    else setSaveMsg('Saved Payroll Blocks');
  };

  const confirmBeforeExport = () => {
    if (prePayrollAudit.criticalCount > 0 || prePayrollAudit.warningCount > 0) {
      const msg =
        prePayrollAudit.criticalCount > 0
          ? `Pre-Payroll Audit found ${prePayrollAudit.criticalCount} critical issue(s) ($0 rates) and ${prePayrollAudit.warningCount} review alert(s). Export payroll CSV anyway?`
          : `Pre-Payroll Audit flagged ${prePayrollAudit.warningCount} review alert(s) (meal windows, overnight DT, walk-ins, or OT spikes). Export payroll CSV anyway?`
      return window.confirm(msg)
    }
    return true
  }

  function exportCsv() {
    if (!show) return
    if (!confirmBeforeExport()) return
    const periodLabel = activePayrollPeriod ? `Payroll ${activePayrollPeriod.id}` : 'All Dates';
    const eventAbiId = activePayrollPeriod?.event_id || '';
    const hdr = ['Job#', 'Show', 'Employer', 'PayrollBlock', 'Event_ABI_ID', 'Date', 'Sen#', 'Employee', 'Attn', 'LateMin', 'Position', 'Lvl', 'Start', 'End', 'Rate', 'ST', 'OT', 'DT', 'Meals', 'HDR', 'MP', 'Sho#', 'Sho$', 'Ext#', (colLabels.sp_sho1 || 'SpSho1') + '#', (colLabels.sp_sho1 || 'SpSho1') + '$', (colLabels.sp_sho2 || 'SpSho2') + '#', (colLabels.sp_sho2 || 'SpSho2') + '$', (colLabels.spec1 || 'SpRate1') + '$', (colLabels.spec1 || 'SpRate1') + 'H', (colLabels.spec2 || 'SpRate2') + '$', (colLabels.spec2 || 'SpRate2') + 'H', 'SubTotal', 'Vac', 'Gross', 'Flex', '401k', 'Dues'];
    const csvLines = gridRows.filter((r) => r.employee_id).map((e) => {
      const w = crewMap.get(String(e.employee_id)); const c = calcRow(e); const pos = posMap.get(Number(e.position_id));
      const mealsVal = e.meals != null && e.meals !== '' ? e.meals : '';
      return [show.job_number, `"${show.project_name}"`, `"${employer?.legal_name || ""}"`, `"${periodLabel}"`, `"${eventAbiId}"`, e.date_worked, w?.sen_number || "", `"${w?.last_name || ""}, ${w?.first_name || ""}"`, e.attendance_status || "ON_TIME", e.late_minutes || 0, `"${pos?.position_title || e.archived_position_title || "Archived"}"`, e.level_number, e.start_time || '', e.end_time || '', e.base_rate, e.st_hours, e.ot_hours, e.dt_hours, mealsVal, e.hdr_hours || 0, e.mp_hours, e.num_show_calls, e.show_call_rate || 0, e.num_ext_shows || 0, e.sp_sho1_hours || 0, e.sp_sho1_rate || 0, e.sp_sho2_hours || 0, e.sp_sho2_rate || 0, e.special_rate || 0, e.special_rate_hours || 0, e.special_rate2 || 0, e.special_rate2_hours || 0, c.sub.toFixed(2), c.vac.toFixed(2), c.gross.toFixed(2), c.flex.toFixed(2), c.ret.toFixed(2), c.dues.toFixed(2)].join(",");
    });
    const suffix = activePayrollPeriod ? `_P${activePayrollPeriod.id}` : '';
    const blob = new Blob([[hdr.join(","), ...csvLines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Steward_Report_${show.job_number || show.id}${suffix}.csv`; a.click();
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

  // Sticky column geometry (contiguous sticky-left Employee/Position + always-visible sticky-right SubTot & Vac)
  const adpW = 34
  const posW = showExtraRates ? 136 : 176
  const dateW = 74
  const techW = showExtraRates ? 380 : 380
  const subTotW = 78
  const vacW = 76
  const posLeft = adpW
  const dateLeft = adpW + posW
  const techLeft = adpW + posW + dateW
  const stickyLeftTotalW = techLeft + techW
  const stickyRightTotalW = subTotW + vacW

  const stickyAdpHead: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 30, width: adpW, minWidth: adpW, maxWidth: adpW }
  const stickyPosHead: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 30, width: posW, minWidth: posW, maxWidth: posW }
  const stickyDateHead: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 30, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyTechHead: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 30, width: techW, minWidth: techW, maxWidth: techW }

  const stickyAdpCell: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 20, width: adpW, minWidth: adpW, maxWidth: adpW }
  const stickyPosCell: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 20, width: posW, minWidth: posW, maxWidth: posW }
  const stickyDateCell: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 20, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyTechCell: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 20, width: techW, minWidth: techW, maxWidth: techW }

  const stickySubTotHead: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 30, width: subTotW, minWidth: subTotW, maxWidth: subTotW }
  const stickyVacHead: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 30, width: vacW, minWidth: vacW, maxWidth: vacW }
  const stickySubTotCell: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 20, width: subTotW, minWidth: subTotW, maxWidth: subTotW }
  const stickyVacCell: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 20, width: vacW, minWidth: vacW, maxWidth: vacW }

  const rightDividerCls = 'border-l-2 border-cyan-500/60 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.8)]'
  const leftDividerCls = 'border-r-2 border-slate-700 shadow-[6px_0_12px_-4px_rgba(0,0,0,0.75)]'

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
            <button type="button" onClick={commitAllPayroll} disabled={saving} className={`rounded px-3 py-1.5 font-bold ${Object.keys(drafts).length ? 'bg-amber-400 text-slate-950 animate-pulse' : 'bg-cyan-500 text-slate-950'}`}>{saving ? 'Saving...' : Object.keys(drafts).length ? `Sign Off & Save (${Object.keys(drafts).length})` : (saveMsg || 'Sign Off & Save')}</button>
            <button type="button" onClick={async () => { await commitAllPayroll(); setActiveTab('ABI') }} disabled={saving} className="rounded border border-emerald-400/70 bg-emerald-950/70 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-900 disabled:opacity-40" title="Commit all reconciled hours and open the A–Z ABI Quick-Entry view">Sign Off &rarr; ABI</button>
            <button type="button" onClick={async () => { await commitAllPayroll(); exportCsv() }} className="rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">Export CSV</button>
          </div>
        </div>
            }}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-semibold text-cyan-300 hover:bg-slate-700"
          >
            + Add Payroll
          </button>
          {activePayrollPeriod && (
            <span className="rounded border border-cyan-400/50 bg-cyan-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
              Scoped: Payroll {activePayrollPeriod.id}
              {activePayrollPeriod.start || activePayrollPeriod.end
                ? ` (${activePayrollPeriod.start || '...'} → ${activePayrollPeriod.end || '...'})`
                : ' (Set Dates)'}
              {activePayrollPeriod.event_id ? ` · ${activePayrollPeriod.event_id}` : ''}
            </span>
          )}
        </div>
        <form onSubmit={addWalkIn} className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5">
          <span className="font-bold text-amber-300">+ Add Walk-In:</span>
          <select value={addEmpId} onFocus={() => void ensureFullCrew()} onMouseDown={() => void ensureFullCrew()} onChange={(e) => setAddEmpId(e.target.value)} className="min-w-[200px] rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"><option value="">{fullCrewLoaded ? 'Select Employee (A–Z)...' : 'Click to load full crew (A–Z)...'}</option>{sortedCrew.map((w) => <option key={w.id} value={w.id}>{w.last_name}, {w.first_name} (#{w.sen_number ?? '—'})</option>)}</select>
          <select value={addPosId} onChange={(e) => setAddPosId(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200"><option value="">Position / Level...</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.position_title} (L{p.level_number})</option>)}</select>
          <input type="date" value={addDate} onChange={(e) => setAddDate(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white [color-scheme:dark]" />
          <button type="submit" className="rounded bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500">+ Add Row</button>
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
          setSaveMsg(error ? 'Event Series save failed: ' + error.message : 'Saved Event Series')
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
          <div className="flex rounded-lg border border-cyan-500/50 bg-slate-950 p-0.5">
            <button
              type="button"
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
          <div className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-950/70 px-2 py-1">
            <span className="font-bold text-slate-400">Date:</span>
            <select value={dateFilter} onChange={(e) => applyDateFilter(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200"><option value="ALL">All Dates</option>{Array.from(new Set(calls.map((x) => x.call_start ? new Date(x.call_start).toLocaleDateString('en-CA') : '').filter(Boolean))).sort().map((d) => <option key={d} value={d}>{d}</option>)}</select>
            <input type="date" value={dateFilter === 'ALL' ? '' : dateFilter} onChange={(e) => applyDateFilter(e.target.value || 'ALL')} title="Filter by specific date" className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white [color-scheme:dark]" />
            <button type="button" onClick={() => applyDateFilter('ALL')} disabled={dateFilter === 'ALL'} className="rounded bg-slate-800 px-2 py-1 font-semibold text-amber-300 hover:bg-slate-700 disabled:opacity-30">All</button>
          </div>
          {activeTab === 'GRID' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5">
                <button type="button" onClick={() => setViewMode('POSITION')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'POSITION' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>Dispatch Order</button>
                <button type="button" onClick={() => setViewMode('AZ')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'AZ' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>Last Name (A&ndash;Z)</button>
                <button type="button" onClick={() => setViewMode('SKILL')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'SKILL' ? 'bg-violet-500 text-white' : 'text-slate-300'}`}>By Skill (A&ndash;Z)</button>
                <button type="button" onClick={() => setViewMode('DATE')} className={`rounded px-2.5 py-1 font-bold ${viewMode === 'DATE' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'}`}>By Date</button>
              </div>
              <button type="button" onClick={() => { setGroupBySkill((g) => !g); setCollapsedGroups(new Set()) }} className={`rounded border px-2.5 py-1 font-bold transition ${groupBySkill ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}`}>
                {groupBySkill ? '\u25BE Grouped by Skill' : '\u25B8 Group by Skill'}
              </button>
            </div>
          )}
        </div>


      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-b-0 border-slate-800 bg-slate-900/95 px-3 py-2">
          <span className="font-bold text-cyan-300">Payroll Blocks:</span>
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-b-0 border-slate-800 bg-slate-900/95 px-3 py-2">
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-b-0 border-slate-800 bg-slate-900/95 px-3 py-2">
        </div>
          )}
            </span>
              {activePayrollPeriod.event_id ? ` · ${activePayrollPeriod.event_id}` : ''}
                : ' (Set Dates)'}
                ? ` (${activePayrollPeriod.start || '...'} → ${activePayrollPeriod.end || '...'})`
              {activePayrollPeriod.start || activePayrollPeriod.end
              Scoped: Payroll {activePayrollPeriod.id}
            <span className="rounded border border-cyan-400/50 bg-cyan-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
          {activePayrollPeriod && (
          </button>
            + Add Payroll
          >
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-semibold text-cyan-300 hover:bg-slate-700"
            }}
        </div>
          </div>
            <button type="button" onClick={async () => { await commitAllPayroll(); exportCsv() }} className="rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950">Export CSV</button>
            <button type="button" onClick={async () => { await commitAllPayroll(); setActiveTab('ABI') }} disabled={saving} className="rounded border border-emerald-400/70 bg-emerald-950/70 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-900 disabled:opacity-40" title="Commit all reconciled hours and open the A–Z ABI Quick-Entry view">Sign Off &rarr; ABI</button>
            <button type="button" onClick={commitAllPayroll} disabled={saving} className={`rounded px-3 py-1.5 font-bold ${Object.keys(drafts).length ? 'bg-amber-400 text-slate-950 animate-pulse' : 'bg-cyan-500 text-slate-950'}`}>{saving ? 'Saving...' : Object.keys(drafts).length ? `Sign Off & Save (${Object.keys(drafts).length})` : (saveMsg || 'Sign Off & Save')}</button>
            )}
              </button>
                <span>Ask CBA</span>
                <BookOpenCheck className="h-4 w-4 shrink-0" />
              >
                title="Ask a typed or spoken question about this show's linked Master CBA & Rate Sheet rules"
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-1.5 font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:bg-cyan-300"
                onClick={() => setCbaDrawerOpen(true)}
                type="button"
              <button
            {canShowStewardCba && (
            <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Expired</label>
            )}
              </span>
                Vac {(pct(activeContract.vac_plan_rate)*100).toFixed(1)}% &middot; Flex {(pct(activeContract.flex_plan_rate)*100).toFixed(1)}% &middot; 401k {(pct(activeContract.ret_plan_rate)*100).toFixed(1)}% &middot; Dues {(pct(activeContract.dues_rate)*100).toFixed(1)}%
              <span className={`rounded border px-2 py-1 font-mono text-[11px] ${(!pct(activeContract.dues_rate) && !activeContract.parsing_rules?.exempt_dues_rate) ? 'border-rose-500 bg-rose-950/70 text-rose-200 font-bold' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
            {activeContract && (
            {zeroRateCount > 0 && <span className="rounded border border-rose-500 bg-rose-950/80 px-2 py-1 text-[11px] font-bold text-rose-200">! {zeroRateCount} Row(s) at $0.00</span>}
            {isContractExpired && <span className="rounded border border-amber-500 bg-amber-950/80 px-2 py-1 text-[11px] font-bold text-amber-200">! Rate Sheet Expired ({String(activeContract?.contract_end_date || '').slice(0, 10)})</span>}
}} className="rounded border border-cyan-500/50 bg-slate-900 px-2.5 py-1.5 text-cyan-200"><option value="">Select Rate Sheet...</option>{visibleContracts.map((ct) => <option key={ct.id} value={ct.id}>{ct.contract_name || ct.name}</option>)}</select>
  setSaveMsg('Rates updated!')
  await Promise.all(Array.from(batches.values()).map((b) => supabase.from('steward_time_entries').update(b.patch).in('id', b.ids)))
  }))
    return { ...ent, level_number: lvl, base_rate: base, show_call_rate: showRate }
    batches.get(key)!.ids.push(ent.id)
    if (!batches.has(key)) batches.set(key, { patch: { level_number: lvl, base_rate: base, show_call_rate: showRate }, ids: [] })
    const key = `${lvl}|${base}|${showRate}`
    const showRate = Number(lr?.show_call_rate ?? 0)
    const base = ov?.override_hourly_rate != null ? Number(ov.override_hourly_rate) : Number(lr?.base_pay_rate ?? 0)
    const lr = clr.find((r) => Number(r.level_number ?? r.level) === lvl)
    const lvl = Number(ov?.override_level || p?.level_number || ent.level_number || 1)
    const pid = Number(ent.position_id || 0); const p = posMap.get(pid); const ov = ovs.find((o) => Number(o.position_id) === pid)
  setEntries((prev) => prev.map((ent) => {
  const batches = new Map<string, { patch: { level_number: number; base_rate: number; show_call_rate: number }; ids: string[] }>()
  })
    return next
    }
      if (Object.keys(cleaned).length > 0) next[k] = cleaned
      delete cleaned.show_call_rate
      delete cleaned.base_rate
      const cleaned = { ...v }
    for (const [k, v] of Object.entries(prev)) {
    const next: Record<string, StewardDraftPatch> = {}
  setDrafts((prev) => {
  setLevelRates(clr); setPosOverrides(ovs)
  const clr = (clrRes.data || []) as StewardLevelRateRecord[]; const ovs = (ovRes.data || []) as StewardPosOverrideRecord[]
  ])
    supabase.from('shows').update({ contract_id: cid, rate_sheet_id: cid }).eq('id', showId),
    supabase.from('rate_sheet_position_overrides').select('rate_sheet_id, position_id, override_level, override_hourly_rate').eq('rate_sheet_id', cid),
    supabase.from('contract_level_rates').select('contract_id, level_number, base_pay_rate, show_call_rate').eq('contract_id', cid),
  const [clrRes, ovRes] = await Promise.all([
  setSaveMsg('Updating rates...')
  if (!cid) return
  setShow((prev) => prev ? { ...prev, contract_id: cid, rate_sheet_id: cid } : prev)
  const cid = e.target.value || null
            <select value={contractId || ''} onChange={async (e) => {
          <div className="flex flex-wrap items-center gap-2">
          </div>
            <ShowPresenceBadges showId={showId} view="steward" />

            <h1 className="text-lg font-bold">{show.project_name} <span className="text-xs font-normal text-slate-400">&bull; Steward &amp; Payroll Grid</span></h1>
            <Link href={`/dispatch/${showId}`} prefetch={true} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-cyan-500">&larr; Back to Dispatch</Link>
          <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3.5 space-y-2.5">
    <div className="min-w-0 max-w-full space-y-3 text-xs text-white">
  return (

  const leftDividerCls = 'border-r-2 border-slate-700 shadow-[6px_0_12px_-4px_rgba(0,0,0,0.75)]'
  const rightDividerCls = 'border-l-2 border-cyan-500/60 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.8)]'

  const stickyVacCell: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 20, width: vacW, minWidth: vacW, maxWidth: vacW }
  const stickySubTotCell: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 20, width: subTotW, minWidth: subTotW, maxWidth: subTotW }
  const stickyVacHead: React.CSSProperties = { position: 'sticky', right: 0, zIndex: 30, width: vacW, minWidth: vacW, maxWidth: vacW }
  const stickySubTotHead: React.CSSProperties = { position: 'sticky', right: vacW, zIndex: 30, width: subTotW, minWidth: subTotW, maxWidth: subTotW }

  const stickyTechCell: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 20, width: techW, minWidth: techW, maxWidth: techW }
  const stickyDateCell: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 20, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyPosCell: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 20, width: posW, minWidth: posW, maxWidth: posW }
  const stickyAdpCell: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 20, width: adpW, minWidth: adpW, maxWidth: adpW }

  const stickyTechHead: React.CSSProperties = { position: 'sticky', left: techLeft, zIndex: 30, width: techW, minWidth: techW, maxWidth: techW }
  const stickyDateHead: React.CSSProperties = { position: 'sticky', left: dateLeft, zIndex: 30, width: dateW, minWidth: dateW, maxWidth: dateW }
  const stickyPosHead: React.CSSProperties = { position: 'sticky', left: posLeft, zIndex: 30, width: posW, minWidth: posW, maxWidth: posW }
  const stickyAdpHead: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 30, width: adpW, minWidth: adpW, maxWidth: adpW }

  const stickyRightTotalW = subTotW + vacW
  const stickyLeftTotalW = techLeft + techW
  const techLeft = adpW + posW + dateW
  const dateLeft = adpW + posW
  const posLeft = adpW
  const vacW = 76
  const subTotW = 78
  const techW = showExtraRates ? 380 : 380
  const dateW = 74
  const posW = showExtraRates ? 136 : 176
  const adpW = 34
  // Sticky column geometry (contiguous sticky-left Employee/Position + always-visible sticky-right SubTot & Vac)

  const totals = gridRows.reduce((acc, e) => { const c = calcRow(e); return { sub: acc.sub + c.sub, vac: acc.vac + c.vac, gross: acc.gross + c.gross, flex: acc.flex + c.flex, ret: acc.ret + c.ret, dues: acc.dues + c.dues } }, { sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, dues: 0 })
  const isContractExpired = Boolean(activeContract?.contract_end_date && (show?.start_date || new Date().toISOString().slice(0, 10)) > String(activeContract.contract_end_date).slice(0, 10));
  const zeroRateCount = gridRows.filter((r) => r.employee_id && (Number(r.st_hours || 0) + Number(r.ot_hours || 0) + Number(r.dt_hours || 0) + Number(r.hdr_hours || 0) > 0) && Number(r.base_rate || 0) === 0).length;
  }
    )
      </div>
        </div>
          ))}
            <div key={idx} className="h-7 w-full rounded bg-slate-800/70" />
          {Array.from({ length: 8 }).map((_, idx) => (
        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-2">
        </div>
          <div className="h-8 w-full rounded bg-slate-900" />
          </div>
            </div>
              <div className="h-8 w-24 rounded bg-slate-800" />
              <div className="h-8 w-28 rounded bg-slate-800" />
              <div className="h-8 w-40 rounded bg-slate-800" />
            <div className="flex gap-2">
            </div>
              <div className="h-6 w-64 rounded bg-slate-700" />
              <div className="h-9 w-36 rounded-lg bg-slate-800" />
            <div className="flex items-center gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3">
      <div className="min-w-0 max-w-full space-y-3 text-xs text-white animate-pulse">
    return (
  if (!show) {

  )
    [gridRows, crewMap, posMap, activePayrollPeriod, calcRow]
      }),
        activePeriod: activePayrollPeriod,
        calcRow,
        posMap,
        crewMap,
        gridRows,
      buildAbiQuickEntryRows({
    () =>
  const abiQuickRows = useMemo(

  }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Steward_Report_${show.job_number || show.id}${suffix}.csv`; a.click();
    const blob = new Blob([[hdr.join(","), ...csvLines].join("\n")], { type: "text/csv" });
    const suffix = activePayrollPeriod ? `_P${activePayrollPeriod.id}` : '';
    });
      return [show.job_number, `"${show.project_name}"`, `"${employer?.legal_name || ""}"`, `"${periodLabel}"`, `"${eventAbiId}"`, e.date_worked, w?.sen_number || "", `"${w?.last_name || ""}, ${w?.first_name || ""}"`, e.attendance_status || "ON_TIME", e.late_minutes || 0, `"${pos?.position_title || e.archived_position_title || "Archived"}"`, e.level_number, e.start_time || '', e.end_time || '', e.base_rate, e.st_hours, e.ot_hours, e.dt_hours, mealsVal, e.hdr_hours || 0, e.mp_hours, e.num_show_calls, e.show_call_rate || 0, e.num_ext_shows || 0, e.sp_sho1_hours || 0, e.sp_sho1_rate || 0, e.sp_sho2_hours || 0, e.sp_sho2_rate || 0, e.special_rate || 0, e.special_rate_hours || 0, e.special_rate2 || 0, e.special_rate2_hours || 0, c.sub.toFixed(2), c.vac.toFixed(2), c.gross.toFixed(2), c.flex.toFixed(2), c.ret.toFixed(2), c.dues.toFixed(2)].join(",");
      const mealsVal = e.meals != null && e.meals !== '' ? e.meals : '';
      const w = crewMap.get(String(e.employee_id)); const c = calcRow(e); const pos = posMap.get(Number(e.position_id));
    const csvLines = gridRows.filter((r) => r.employee_id).map((e) => {
    const hdr = ['Job#', 'Show', 'Employer', 'PayrollBlock', 'Event_ABI_ID', 'Date', 'Sen#', 'Employee', 'Attn', 'LateMin', 'Position', 'Lvl', 'Start', 'End', 'Rate', 'ST', 'OT', 'DT', 'Meals', 'HDR', 'MP', 'Sho#', 'Sho$', 'Ext#', (colLabels.sp_sho1 || 'SpSho1') + '#', (colLabels.sp_sho1 || 'SpSho1') + '$', (colLabels.sp_sho2 || 'SpSho2') + '#', (colLabels.sp_sho2 || 'SpSho2') + '$', (colLabels.spec1 || 'SpRate1') + '$', (colLabels.spec1 || 'SpRate1') + 'H', (colLabels.spec2 || 'SpRate2') + '$', (colLabels.spec2 || 'SpRate2') + 'H', 'SubTotal', 'Vac', 'Gross', 'Flex', '401k', 'Dues'];
    const eventAbiId = activePayrollPeriod?.event_id || '';
    const periodLabel = activePayrollPeriod ? `Payroll ${activePayrollPeriod.id}` : 'All Dates';
    if (!confirmBeforeExport()) return
    if (!show) return
  function exportCsv() {

  }
    return true
    }
      return window.confirm(msg)
          : `Pre-Payroll Audit flagged ${prePayrollAudit.warningCount} review alert(s) (meal windows, overnight DT, walk-ins, or OT spikes). Export payroll CSV anyway?`
          ? `Pre-Payroll Audit found ${prePayrollAudit.criticalCount} critical issue(s) ($0 rates) and ${prePayrollAudit.warningCount} review alert(s). Export payroll CSV anyway?`
        prePayrollAudit.criticalCount > 0
      const msg =
    if (prePayrollAudit.criticalCount > 0 || prePayrollAudit.warningCount > 0) {
  const confirmBeforeExport = () => {

  };
    else setSaveMsg('Saved Payroll Blocks');
    if (error) setSaveMsg('Payroll block save failed: ' + error.message);
    const { error } = await supabase.from('shows').update(patch).eq('id', showId);
    const patch = serializePayrollPeriodsPatch(nextPeriods);
    setPayrollPeriods(nextPeriods);
  const persistPayrollPeriods = async (nextPeriods: PayrollPeriodBlock[]) => {

  );
    [payrollPeriods]
    () => getActivePayrollPeriod(payrollPeriods),
  const activePayrollPeriod = useMemo(

  };
    if (error) setSaveMsg('Column label save failed: ' + error.message);
    const { error } = await supabase.from('shows').update({ report_col_labels: next }).eq('id', showId);
    setColLabels(next);
    const next = { ...colLabels, [key]: val.trim() };
  const saveColLabel = async (key: string, val: string) => {

  }
    handleTableArrowKey(ev, 'cell', r, c)
    }
      return
      if (el) { el.focus(); el.select() }
      const el = document.getElementById(`cell-${r}-10`) as HTMLInputElement | null
      ev.preventDefault()
    if (ev.key === 'ArrowRight' && c === 8) {
    }
      return
      if (el) { el.focus(); el.select() }
      const el = document.getElementById(`cell-${r}-8`) as HTMLInputElement | null
      ev.preventDefault()
    if (ev.key === 'ArrowLeft' && c === 10) {
    // Index 9 is read-only show_call_rate (<span>), so jump cleanly between 8 (Sho#) and 10 (Ext#)
  function onGridKey(ev: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) {

  }, [groupBySkill, gridRows, posMap, calcRow])
    return map
    })
      map.set(gName, cur)
      cur.count += 1; if (r.employee_id) cur.assigned += 1; cur.sub += rc.sub; cur.vac += rc.vac; cur.gross += rc.gross
      const cur = map.get(gName) || { count: 0, assigned: 0, sub: 0, vac: 0, gross: 0, lvl: Number(r.level_number || 1) }
      const rc = calcRow(r)
      const gName = posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
    gridRows.forEach((r) => {
    if (!groupBySkill) return map
    const map = new Map<string, { count: number; assigned: number; sub: number; vac: number; gross: number; lvl: number }>()
  const groupStats = useMemo(() => {
  })
    overscan: 14,
    estimateSize: () => 46,
    getScrollElement: () => stewardScrollRef.current,
    count: shouldVirtualizeSteward ? gridRows.length : 0,
  const stewardRowVirtualizer = useVirtualizer({
  const shouldVirtualizeSteward = gridRows.length > 50
  const stewardScrollRef = useRef<HTMLDivElement | null>(null)

  )
    [activeContract, hdrMult, splitsByRowKey, effectiveRules, resolvePosRate]
    },
      }
        cumMeals: Number(e.meals || 0) + splitMealsTotal,
        cumDtHours: Number(e.dt_hours || 0) + splitDtHoursTotal,
        cumOtHours: Number(e.ot_hours || 0) + splitOtHoursTotal,
        cumStHours: Number(e.st_hours || 0) + splitStHoursTotal,
        dues: consolidatedDues,
        ret: consolidatedRet,
        flex: consolidatedFlex,
        gross: consolidatedGross,
        vac: consolidatedVac,
        sub: consolidatedSub,
      return {

      const consolidatedDues = consolidatedGross * duesRate
      const duesRate = pct(activeContract?.dues_rate)
      const consolidatedRet = consolidatedGross * retRate
      const retRate = pct(activeContract?.ret_plan_rate)
      const consolidatedFlex = consolidatedGross * flexRate
      const flexRate = pct(activeContract?.flex_plan_rate)
      const consolidatedGross = consolidatedSub + consolidatedVac
      const consolidatedVac = consolidatedSub * vacRate
      const vacRate = pct(activeContract?.vac_plan_rate)

      const consolidatedSub = baseRes.CSubTotal + splitEarningsTotal

      }
        splitEarningsTotal += spSub.CSubTotal
        )
          { hdtMultiplier: hdrMult }
          { vacPlanRate: 0, flexPlanRate: 0, retPlanRate: 0, duesRate: 0 },
          },
            numExtShows: Number(sp.num_ext_shows || 0),
            numShowCalls: Number(sp.num_show_calls || 0),
            mpHours: Number(sp.mp_hours || 0),
            hdtHours: Number(sp.hdr_hours || 0),
            dtHours: effDt,
            otHours: effOt,
            stHours: effSt,
            showCallRate: spShowRate,
            cRate: spRate,
          {
        const spSub = calculateShiftPayroll(
        const spShowRate = Number(sp.show_call_rate ?? spPos.showRate ?? 0)
        const spRate = Number(sp.base_rate || spPos.base || 0)
        const spPos = resolvePosRate(sp.position_id, 1)
        const effDt = hasManualHrs ? Number(sp.dt_hours || 0) : spDt
        const effOt = hasManualHrs ? Number(sp.ot_hours || 0) : spOt
        const effSt = hasManualHrs ? Number(sp.st_hours || 0) : spSt
        const hasManualHrs = Number(sp.st_hours || 0) > 0 || Number(sp.ot_hours || 0) > 0 || Number(sp.dt_hours || 0) > 0

        splitMealsTotal += Number(sp.meals || 0)
        splitDtHoursTotal += spDt
        splitOtHoursTotal += spOt
        splitStHoursTotal += spSt

        accumHours += spDuration

        const spDt = Math.max(0, spDuration - spSt - spOt)

        const spOt = Math.min(Math.max(0, spDuration - spSt), otAvail)
        const otAvail = Math.max(0, dailyDtThreshold - Math.max(accumHours, dailyOtThreshold))

        const spSt = Math.min(spDuration, stAvail)
        const stAvail = Math.max(0, dailyOtThreshold - accumHours)
        // Tier split duration into ST, OT, DT based on cumulative daily hours

        }
          spDuration = Number(sp.st_hours || 0) + Number(sp.ot_hours || 0) + Number(sp.dt_hours || 0)
        } else if (sp.st_hours || sp.ot_hours || sp.dt_hours) {
          }
            spDuration = Math.max(0, Math.round(((eMin - sMin) / 60) * 100) / 100)
            if (eMin < sMin) eMin += 24 * 60
            let eMin = eh * 60 + em
            let sMin = sh * 60 + sm
          if (Number.isFinite(sh) && Number.isFinite(sm) && Number.isFinite(eh) && Number.isFinite(em)) {
          const [eh, em] = sp.end_time.split(':').map(Number)
          const [sh, sm] = sp.start_time.split(':').map(Number)
        if (sp.start_time && sp.end_time) {
        let spDuration = 0
      for (const sp of splits) {

      let splitMealsTotal = 0
      let splitDtHoursTotal = 0
      let splitOtHoursTotal = 0
      let splitStHoursTotal = 0
      let splitEarningsTotal = 0

      let accumHours = mainWorked
      const mainWorked = Number(e.st_hours || 0) + Number(e.ot_hours || 0) + Number(e.dt_hours || 0)
      // Sum daily hours across main shift + all added sub-rows

      }
        }
          cumMeals: Number(e.meals || 0),
          cumDtHours: Number(e.dt_hours || 0),
          cumOtHours: Number(e.ot_hours || 0),
          cumStHours: Number(e.st_hours || 0),
          dues: baseRes.Dues,
          ret: baseRes.Ret401k,
          flex: baseRes.Flex,
          gross: baseRes.Gross,
          vac: baseRes.VacTot,
          sub: baseRes.CSubTotal,
        return {
      if (splits.length === 0) {

      )
        { hdtMultiplier: hdrMult }
        },
          duesRate: activeContract?.dues_rate,
          retPlanRate: activeContract?.ret_plan_rate,
          flexPlanRate: activeContract?.flex_plan_rate,
          vacPlanRate: activeContract?.vac_plan_rate,
        {
        },
          meals: e.meals == null || e.meals === '' ? null : Number(e.meals),
          taRateSpec: Number(e.ta_rate_spec || 0),
          taRate1Hours: Number(e.ta_rate1_hours || 0),
          taRate1: Number(e.ta_rate1 || 0),
          specialRate2Hours: Number(e.special_rate2_hours || 0),
          specialRate2: Number(e.special_rate2 || 0),
          specialRateHours: Number(e.special_rate_hours || 0),
          specialRate: Number(e.special_rate || 0),
          spSho2Rate: Number(e.sp_sho2_rate || 0),
          spSho2Hours: Number(e.sp_sho2_hours || 0),
          spSho1Rate: Number(e.sp_sho1_rate || 0),
          spSho1Hours: Number(e.sp_sho1_hours || 0),
          numExtShows: Number(e.num_ext_shows || 0),
          numShowCalls: Number(e.num_show_calls || 0),
          mpHours: Number(e.mp_hours || 0),
          hdtHours: Number(e.hdr_hours || 0),
          dtHours: Number(e.dt_hours || 0),
          otHours: Number(e.ot_hours || 0),
          stHours: Number(e.st_hours || 0),
          showCallRate: Number(e.show_call_rate || 0),
          cRate: Number(e.base_rate || 0),
        {
      const baseRes = calculateShiftPayroll(

      const dtMult = 2.0
      const otMult = 1.5
      const dailyDtThreshold = Number(effectiveRules?.daily_dt_after_hours ?? 12)
      const dailyOtThreshold = Number(effectiveRules?.daily_ot_after_hours ?? 8)
      const splits = splitsByRowKey[e.rowKey] || []
    (e: StewardGridRow) => {
  const calcRow = useCallback(
  const pct = (v: unknown) => { const n = Number(v || 0); return n > 1 ? n / 100 : n }

  )
    [splitsByRowKey]
    },
      }
        }
          await appAlert(friendly.message, { title: friendly.title })
          const friendly = formatDbError(error)
        if (error) {

          .eq('id', target.id)
          .update(dbPatch)
          .from('steward_shift_splits')
        const { error } = await supabase

        if (patch.dt_hours !== undefined) dbPatch.dt_hours = patch.dt_hours
        if (patch.ot_hours !== undefined) dbPatch.ot_hours = patch.ot_hours
        if (patch.st_hours !== undefined) dbPatch.st_hours = patch.st_hours
        if (patch.meals !== undefined) dbPatch.meals = patch.meals
        if (patch.end_time !== undefined) dbPatch.end_time = patch.end_time
        if (patch.start_time !== undefined) dbPatch.start_time = patch.start_time
        if (patch.base_rate !== undefined) dbPatch.base_rate = patch.base_rate
        if (patch.position_id !== undefined) dbPatch.position_id = patch.position_id
        const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (target.id && !target.id.startsWith('temp-')) {

      )
        })
          return s
          }
            return updated
          if (s === target || (s.id && target.id && s.id === target.id)) {
        prev.map((s) => {
      setSplitShifts((prev) =>

      const updated: SplitShiftItem = { ...target, ...patch }

      if (!target) return
      const target = existing[splitIndex]
      const existing = splitsByRowKey[rowKey] || []
    async (rowKey: string, splitIndex: number, patch: Partial<SplitShiftItem>) => {
  const handleUpdateSplitShift = useCallback(

  )
    [splitsByRowKey, load]
    },
      }
        }
          load()
          await appAlert(friendly.message, { title: friendly.title })
          const friendly = formatDbError(error)
        if (error) {

          .eq('id', target.id)
          .delete()
          .from('steward_shift_splits')
        const { error } = await supabase
      if (target.id && !target.id.startsWith('temp-')) {

      })
        })
          return s
          }
            return { ...s, split_index: s.split_index - 1 }
          if (s.row_key === rowKey && s.split_index > splitIndex) {
        return filtered.map((s) => {
        const filtered = prev.filter((s) => s !== target && (!target.id || s.id !== target.id))
      setSplitShifts((prev) => {

      if (!target) return
      const target = existing[splitIndex]
      const existing = splitsByRowKey[rowKey] || []
    async (rowKey: string, splitIndex: number) => {
  const handleRemoveSplitShift = useCallback(

  )
    [splitsByRowKey, gridRows, positions, resolvePosRate, showId]
    },
      }
        )
          prev.map((s) => (s.id === tempId ? (data as SplitShiftItem) : s))
        setSplitShifts((prev) =>
      } else if (data) {
        setSplitShifts((prev) => prev.filter((s) => s.id !== tempId))
        await appAlert(friendly.message, { title: friendly.title })
        const friendly = formatDbError(error)
      if (error) {

        .single()
        .select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate')
        })
          base_rate: resolved.base,
          dt_hours: 0,
          ot_hours: 0,
          st_hours: 0,
          meals: 0,
          end_time: null,
          start_time: null,
          split_index: existing.length,
          position_id: defaultPosId,
          entry_id: parentRow.entryId,
          date_worked: parentRow.date_worked,
          employee_id: parentRow.employee_id,
          row_key: rowKey,
          show_id: showId,
        .insert({
        .from('steward_shift_splits')
      const { data, error } = await supabase

      setSplitShifts((prev) => [...prev, newSplit])

      }
        base_rate: resolved.base,
        dt_hours: 0,
        ot_hours: 0,
        st_hours: 0,
        meals: 0,
        end_time: null,
        start_time: null,
        split_index: existing.length,
        position_id: defaultPosId,
        entry_id: parentRow.entryId,
        date_worked: parentRow.date_worked,
        employee_id: parentRow.employee_id,
        row_key: rowKey,
        show_id: showId,
        id: tempId,
      const newSplit: SplitShiftItem = {
      const tempId = `temp-${Date.now()}`

      const resolved = resolvePosRate(defaultPosId, 1)
      const defaultPosId = parentRow.position_id ?? (positions[0]?.id || null)

      if (!parentRow) return
      const parentRow = gridRows.find((r) => r.rowKey === rowKey)

      }
        return
        })
          title: 'Maximum Split Shifts Reached',
        await appAlert('A maximum of 3 split shifts can be added per employee row.', {
      if (existing.length >= 3) {
      const existing = splitsByRowKey[rowKey] || []
    async (rowKey: string) => {
  const handleAddSplitShift = useCallback(

  }, [splitShifts])
    return map
    }
      map[s.row_key].push(s)
      if (!map[s.row_key]) map[s.row_key] = []
    for (const s of splitShifts) {
    const map: Record<string, SplitShiftItem[]> = {}
  const splitsByRowKey = useMemo(() => {

  }
    setAddEmpId(''); load();
    }
      return
      await appAlert(friendly.message, { title: friendly.title })
      const friendly = formatDbError(entErr)
    if (entErr) {
    });
      st_hours: 0, ot_hours: 0, dt_hours: 0, meals: null, hdr_hours: 0, mp_hours: 0, num_show_calls: 0,
      date_worked: targetDate, start_time: walkInStartHHMM, end_time: null, level_number: lvl, base_rate: base || 0, show_call_rate: showRate || 0,
      show_id: showId, employee_id: addEmpId, position_id: posIdNum || targetCall?.position_id || null,
    const { error: entErr } = await supabase.from('steward_time_entries').insert({
    const walkInStartHHMM = extractCallStartHHMM(targetCall) || null;
    }
      if (asgErr) { alert('Dispatch assign error: ' + asgErr.message); return; }
      );
        { onConflict: 'call_id,employee_id' }
        },
          responded_at: nowIso,
          offered_at: nowIso,
          response_code: 1,
          status: 'confirmed',
          employee_id: addEmpId,
          call_id: targetCall.id,
        {
      const { error: asgErr } = await supabase.from('call_assignments').upsert(
      const nowIso = new Date().toISOString();
    if (targetCall?.id) {
    }
      targetCall = newCall;
      if (callErr) { alert('Dispatch call error: ' + callErr.message); return; }
      }).select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate').single();
        dispatch_status: 'published', current_wave_number: 1,
        headcount_needed: 1, base_pay_rate: base || 0, call_instructions: 'Added by Steward (Walk-In)',
        call_start: new Date(startIso).toISOString(), call_end: new Date(endIso).toISOString(),
        show_id: showId, position_id: posIdNum, resolved_level: lvl, call_phase: 'Walk-In',
      const { data: newCall, error: callErr } = await supabase.from('labor_calls').insert({
      const endIso = `${targetDate}T23:59:00`;
      const startIso = `${targetDate}T08:00:00`;
    if (!targetCall) {
    });
      return filled < Math.max(1, Number(lc.headcount_needed) || 1);
      const filled = activeAsg.filter((a) => a.call_id === lc.id).length;
      if (posIdNum && Number(lc.position_id) !== posIdNum) return false;
      if (lcDate !== targetDate) return false;
      const lcDate = lc.call_start ? new Date(lc.call_start).toLocaleDateString('en-CA') : (show?.start_date || '');
    let targetCall = calls.find((lc) => {
    );
        )
          (a.status || '').toUpperCase()
        !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'].includes(
      (a) =>
    const activeAsg = assignments.filter(
    const { lvl, base, showRate } = resolvePosRate(posIdNum, 1);
    const posIdNum = addPosId ? Number(addPosId) : null;
    const targetDate = addDate || show?.start_date || new Date().toLocaleDateString('en-CA');
    e.preventDefault(); if (!addEmpId) return;
  async function addWalkIn(e: React.FormEvent) {

  }
    setSaving(false); setSaveMsg('Payroll Saved'); await load()
    }
      if (r) await saveRowPatch(r, drafts[k], true)
      const r = gridRows.find((x) => x.rowKey === k)
    for (const k of keys) {
    setSaving(true)
    if (!keys.length) { setSaveMsg('All rows saved'); await load(); return }
    const keys = Object.keys(drafts)
  async function commitAllPayroll() {

  }
    return true
    setDrafts((prev) => { const n = { ...prev }; delete n[row.rowKey]; return n })
    }
      })
        return [...prev, savedRecord!]
        if (idx >= 0) { const copy = [...prev]; copy[idx] = { ...copy[idx], ...savedRecord! }; return copy }
        const idx = prev.findIndex((x) => String(x.id) === String(savedRecord!.id))
      setEntries((prev) => {
    } else if (savedRecord) {
      setSaveMsg('Saved'); await load()
    if (!skipReload) {
    }
      savedRecord = (insData as StewardTimeEntryRecord | null) || null
      if (insErr) { await appAlert('Save error: ' + insErr.message, { title: 'Save Error' }); return false }
      }).select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec').single()
        ta_rate1: row.ta_rate1 ?? 0, ta_rate1_hours: row.ta_rate1_hours ?? 0, ta_rate_spec: row.ta_rate_spec ?? 0, sp_sho1_hours: row.sp_sho1_hours ?? 0, sp_sho1_rate: row.sp_sho1_rate ?? 0, sp_sho2_hours: row.sp_sho2_hours ?? 0, special_rate2: row.special_rate2 ?? 0, special_rate2_hours: row.special_rate2_hours ?? 0, ...normalizedPatch,
        num_ext_shows: row.num_ext_shows ?? 0, special_rate: row.special_rate ?? 0, special_rate_hours: row.special_rate_hours ?? 0,
        st_hours: row.st_hours, ot_hours: row.ot_hours, dt_hours: row.dt_hours, meals: row.meals ?? null, hdr_hours: row.hdr_hours ?? 0, mp_hours: row.mp_hours, num_show_calls: row.num_show_calls,
        level_number: row.level_number, base_rate: row.base_rate, show_call_rate: row.show_call_rate,
        start_time: row.start_time || null, end_time: row.end_time || null,
        show_id: showId, employee_id: empId, position_id: row.position_id, date_worked: row.date_worked,
      const { data: insData, error: insErr } = await supabase.from('steward_time_entries').insert({
    } else {
      savedRecord = (updData as StewardTimeEntryRecord | null) || null
      if (updErr) { await appAlert('Update error: ' + updErr.message, { title: 'Save Error' }); return false }
      const { data: updData, error: updErr } = await supabase.from('steward_time_entries').update(normalizedPatch).eq('id', row.entryId).select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec').maybeSingle()
    if (row.entryId) {
    let savedRecord: StewardTimeEntryRecord | null = null
    if (Object.keys(normalizedPatch).length === 0) return false
    }
      }
        }
          delete normalizedPatch[tf]
        } else {
          normalizedPatch[tf] = res.normalized
        if (res.valid) {
        const res = normalizeCompactTimeInput(normalizedPatch[tf] != null ? String(normalizedPatch[tf]) : null)
      if (tf in normalizedPatch) {
    for (const tf of ['start_time', 'end_time'] as const) {
    }
      }
        normalizedPatch.meals = Number.isFinite(parsedM) && parsedM >= 0 ? parsedM : null
        const parsedM = Number(rawM)
      } else {
        normalizedPatch.meals = null
      if (rawM === '' || rawM === null || rawM === undefined) {
      const rawM = normalizedPatch.meals
    if ('meals' in normalizedPatch) {
    const normalizedPatch: StewardDraftPatch = { ...patch }
    if (!empId && !row.entryId) { setSaveMsg('Assign a tech in Dispatch (or add as Walk-In) before entering hours on an OPEN slot.'); return false }
    const empId = row.employee_id || null
  async function saveRowPatch(row: StewardGridRow, patch: StewardDraftPatch, skipReload = false) {

  )
    [gridRows, calls, crewMap, adpDone, effectiveRules, activeContract]
      }),
        },
          dailyOtAfterHours: Number(effectiveRules.daily_ot_after_hours ?? 8),
          overnightDtEnd: effectiveRules.overnight_dt_end || '07:00',
          overnightDtStart: effectiveRules.overnight_dt_start || '00:00',
          ),
            effectiveRules.meal_penalty_after_hours ?? activeContract?.meal_penalty_trigger_hours ?? 5
          mealPenaltyAfterHours: Number(
        rules: {
        adpDone,
        crewMap,
        calls,
        gridRows,
      auditStewardPayroll({
    () =>
  const prePayrollAudit = useMemo(

  }, [show, gridRows, empHistory, crewMap, effectiveRules, activeConsecutiveScope])
    })
      },
        consecutiveDayScope: activeConsecutiveScope,
        alert7thDay: effectiveRules.alert_7th_day !== false,
        alert6thDay: effectiveRules.alert_6th_day !== false,
      rules: {
      crewMap,
      historyRows: empHistory,
      gridRows,
      show: show ? { ...show, venue_name: showVenue } : null,
    return computeMultiVenueExposureRadar({
      : null
      ? (Array.isArray(show.venues) ? show.venues[0]?.venue_name : show.venues?.venue_name) || null
    const showVenue = show?.venues
  const exposureRadar = useMemo(() => {

  )
    [effectiveRules]
    () => normalizeConsecutiveDayScope(effectiveRules.consecutive_day_scope, 'BOTH'),
  const activeConsecutiveScope = useMemo(

  )
    [activeContract, linkedMasterCba]
      ),
        linkedMasterCba?.default_rules_json
        activeContract?.parsing_rules,
        activeContract?.rules_json,
      resolveContractRules(
    () =>
  const effectiveRules = useMemo(

  const showExtraRates = showExtraRatesOverride ?? extraRowsCount > 0
  const extraRowsCount = useMemo(() => gridRows.filter((e) => Number(e.sp_sho1_hours || 0) || Number(e.sp_sho1_rate || 0) || Number(e.sp_sho2_hours || 0) || Number(e.sp_sho2_rate || 0) || Number(e.special_rate || 0) || Number(e.special_rate_hours || 0) || Number(e.special_rate2 || 0) || Number(e.special_rate2_hours || 0) || Number(e.ta_rate1 || 0) || Number(e.ta_rate1_hours || 0) || Number(e.ta_rate_spec || 0)).length, [gridRows])

  }, [calls, assignments, entries, show, posMap, levelRates, contractId, viewMode, groupBySkill, dateFilter, payrollPeriods, crewMap, drafts, resolvePosRate])
    return all
    }
      return [...all].sort(innerSort)
    if (viewMode === 'DATE' || viewMode === 'AZ') {
    }
      return [...all].sort((a, b) => getSkillName(a).localeCompare(getSkillName(b)) || cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || '')))
    if (viewMode === 'SKILL') {
    }
      return [...all].sort((a, b) => (skillOrder.indexOf(getSkillName(a)) - skillOrder.indexOf(getSkillName(b))) || innerSort(a, b))
      if (viewMode !== 'POSITION') skillOrder.sort((a, b) => a.localeCompare(b))
      const skillOrder = Array.from(new Set(all.map(getSkillName)))
    if (groupBySkill) {
    }
      return 0
      if (viewMode === 'AZ' || viewMode === 'SKILL') return cmpLastName(a, b) || String(a.date_worked || '').localeCompare(String(b.date_worked || ''))
      if (viewMode === 'DATE') return String(a.date_worked || '').localeCompare(String(b.date_worked || '')) || cmpLastName(a, b)
    const innerSort = (a: StewardGridRow, b: StewardGridRow) => {
    const getSkillName = (r: StewardGridRow) => posMap.get(Number(r.position_id))?.position_title || r.archived_position_title || 'Unassigned Skill'
    }
      return (wa.last_name || '').localeCompare(wb.last_name || '') || (wa.first_name || '').localeCompare(wb.first_name || '')
      if (!wa && !wb) return 0; if (!wa) return 1; if (!wb) return -1
      const wb = b.employee_id ? crewMap.get(String(b.employee_id)) : null
      const wa = a.employee_id ? crewMap.get(String(a.employee_id)) : null
    const cmpLastName = (a: StewardGridRow, b: StewardGridRow) => {
    const all = !activePp ? byDate : byDate.filter((r) => isDateInPayrollPeriod(r.date_worked, activePp))
    const byDate = dateFilter === 'ALL' ? rawAll : rawAll.filter((r) => String(r.date_worked || '').slice(0, 10) === dateFilter)
    const activePp = getActivePayrollPeriod(payrollPeriods)
    const rawAll: StewardGridRow[] = [...slotRows, ...walkIns].map((r) => ({ ...r, ...(drafts[r.rowKey] || {}) } as StewardGridRow))
    })
      }
        ta_rate_spec: e.ta_rate_spec ?? 0,
        ta_rate1_hours: e.ta_rate1_hours ?? 0,
        ta_rate1: e.ta_rate1 ?? 0,
        special_rate2_hours: e.special_rate2_hours ?? 0,
        special_rate2: e.special_rate2 ?? 0,
        sp_sho2_rate: e.sp_sho2_rate ?? 0,
        sp_sho2_hours: e.sp_sho2_hours ?? 0,
        sp_sho1_rate: e.sp_sho1_rate ?? 0,
        sp_sho1_hours: e.sp_sho1_hours ?? 0,
        special_rate_hours: e.special_rate_hours ?? 0,
        special_rate: e.special_rate ?? 0,
        late_minutes: e.late_minutes ?? 0,
        attendance_status: e.attendance_status || 'ON_TIME',
        num_ext_shows: e.num_ext_shows ?? 0,
        num_show_calls: e.num_show_calls ?? 0,
        mp_hours: e.mp_hours ?? 0,
        hdr_hours: e.hdr_hours ?? 0,
        meals: e.meals ?? null,
        dt_hours: e.dt_hours ?? 0,
        ot_hours: e.ot_hours ?? 0,
        st_hours: e.st_hours ?? 0,
        show_call_rate: contractId && r.showRate ? r.showRate : Number(e.show_call_rate || 0),
        base_rate: contractId && r.base ? r.base : Number(e.base_rate || 0),
        level_number: contractId ? r.lvl : Number(e.level_number || 1),
        end_time: wt.end_time,
        start_time: wt.start_time,
        date_worked: e.date_worked,
        archived_position_title: e.archived_position_title ?? null,
        position_id: e.position_id ?? null,
        asgStatus: 'WALK-IN',
        employee_id: e.employee_id ?? null,
        slotLabel: 'Walk-In',
        entryId: e.id,
        rowKey: `ent-${e.id}`,
      return {
      const wt = resolveStewardRowTimes({ savedStart: e.start_time, savedEnd: e.end_time })
      const r = resolvePosRate(e.position_id, e.level_number || 1)
    const walkIns: StewardGridRow[] = entries.filter((e) => !usedEntryIds.has(String(e.id))).map((e): StewardGridRow => {
    })
      })
        }
          sp_sho1_hours: existing?.sp_sho1_hours ?? 0, sp_sho1_rate: existing?.sp_sho1_rate ?? 0, sp_sho2_hours: existing?.sp_sho2_hours ?? 0, sp_sho2_rate: existing?.sp_sho2_rate ?? 0, special_rate2: existing?.special_rate2 ?? 0, special_rate2_hours: existing?.special_rate2_hours ?? 0, ta_rate1: existing?.ta_rate1 ?? 0, ta_rate1_hours: existing?.ta_rate1_hours ?? 0, ta_rate_spec: existing?.ta_rate_spec ?? 0,
          attendance_status: existing?.attendance_status || 'ON_TIME', late_minutes: existing?.late_minutes ?? 0, special_rate: existing?.special_rate ?? 0, special_rate_hours: existing?.special_rate_hours ?? 0,
          mp_hours: existing?.mp_hours ?? 0, num_show_calls: existing?.num_show_calls ?? 0, num_ext_shows: existing?.num_ext_shows ?? 0,
          st_hours: existing?.st_hours ?? 0, ot_hours: existing?.ot_hours ?? 0, dt_hours: existing?.dt_hours ?? 0, meals: existing?.meals ?? null, hdr_hours: existing?.hdr_hours ?? 0,
          show_call_rate: contractId ? (resolved.showRate || Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0) || Number(existing?.show_call_rate || 0)) : (Number(existing?.show_call_rate || 0) || Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0)),
          base_rate: contractId ? (resolved.base || Number(c.base_pay_rate ?? c.rate_per_hour ?? 0) || Number(existing?.base_rate || 0)) : (Number(existing?.base_rate || 0) || Number(c.base_pay_rate ?? c.rate_per_hour ?? 0) || resolved.base),
          date_worked: dateStr, start_time: resolvedTimes.start_time, end_time: resolvedTimes.end_time, level_number: lvl,
          archived_position_title: existing?.archived_position_title ?? c.archived_position_title ?? null,
          employee_id: empId, asgStatus: a?.status || null, position_id: activePosId,
          entryId: existing?.id || null, callId: c.id, slotLabel: qty > 1 ? `#${idx + 1}/${qty}` : '',
          rowKey: a ? `asg-${a.id}` : `slot-${c.id}-${idx}`,
        return {
        })
          callStartTime: c.start_time,
          callStart: c.call_start,
          savedEnd: existing?.end_time,
          savedStart: existing?.start_time,
        const resolvedTimes = resolveStewardRowTimes({
        const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl)
        const lvl = resolved.lvl
        const resolved = resolvePosRate(activePosId, 1, rowLevelOverride)
        const rowLevelOverride = existing?.level_number ?? c.resolved_level ?? null
        const activePosId = existing?.position_id ?? c.position_id ?? null
        if (existing) usedEntryIds.add(String(existing.id))
        const existing = empId ? (entries.find((e) => String(e.employee_id || '') === String(empId) && String(e.date_worked) === dateStr && !usedEntryIds.has(String(e.id))) || null) : null
        const empId = a?.employee_id || null
        const a = cAsg[idx] || null
      return Array.from({ length: qty }, (_, idx): StewardGridRow => {
      const dateStr = c.call_start ? new Date(c.call_start).toLocaleDateString('en-CA') : (show?.start_date || '')
      )
          )
            (a.status || '').toUpperCase()
          !['DECLINED', 'DAY_OFF', 'PASSED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED', 'DISMISSED', 'CALLED_OUT'].includes(
          a.call_id === c.id &&
        (a) =>
      const cAsg = assignments.filter(
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
    const slotRows: StewardGridRow[] = calls.flatMap((c) => {
    const usedEntryIds = new Set<string>()
  const gridRows: StewardGridRow[] = useMemo(() => {
  }, [posMap, posOverrides, levelRates, contractId]);
    return { lvl, base, showRate, isOverride: Boolean(hasExplicitLvl || ov) };
    const showRate = Number(lr?.show_call_rate ?? lr?.sho_rate ?? 0);
    const base = useOvHourly ? Number(ov!.override_hourly_rate) : Number(lr?.base_pay_rate ?? lr?.base_rate ?? 0);
      (!hasExplicitLvl || Number(ov.override_level || 0) === lvl);
      ov?.override_hourly_rate != null &&
    const useOvHourly =
    const lr = levelRates.find((r) => String(r.contract_id || r.rate_sheet_id) === String(contractId) && Number(r.level_number ?? r.level) === lvl);
      : Number(ov?.override_level || p?.level_number || fallbackLvl || 1);
      ? Math.round(Number(explicitLevelOverride))
    const lvl = hasExplicitLvl
      Number(explicitLevelOverride) <= 30;
      Number(explicitLevelOverride) >= 1 &&
      Number.isFinite(Number(explicitLevelOverride)) &&
      explicitLevelOverride != null &&
    const hasExplicitLvl =
    const ov = posOverrides.find((o) => Number(o.position_id) === pid);
    const p = posMap.get(pid);
    const pid = Number(posId || 0);
  ) => {
    explicitLevelOverride?: number | null
    fallbackLvl = 1,
    posId: string | number | null | undefined,
  const resolvePosRate = useCallback((
  const sortedCrew = useMemo(() => Array.from(new Map(crew.map((x) => [String(x.id), x])).values()).sort((a, b) => (a.last_name || '').localeCompare(b.last_name || '') || (a.first_name || '').localeCompare(b.first_name || '')), [crew])
  const posOptions = useMemo(() => positions.map((p) => <option key={p.id} value={p.id}>{p.position_title}</option>), [positions])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const visibleContracts = useMemo(() => contracts.filter((c) => showArchived || (c.is_active !== false && !/^(xxxx|zzzz)/i.test(c.name || c.contract_name || ''))), [contracts, showArchived])
  )
    [governingMasterCbaId, loadedMasterCba]
        : null,
        ? loadedMasterCba
      loadedMasterCba?.id === governingMasterCbaId
      governingMasterCbaId &&
    () =>
  const linkedMasterCba = useMemo(

  }, [governingMasterCbaId, canShowStewardCba])
    }
      active = false
    return () => {
      })
        })
              : {},
              ? raw.default_rules_json
            raw.default_rules_json && typeof raw.default_rules_json === 'object'
          default_rules_json:
          clauses_json: normalizeClauses(raw.clauses_json),
          ...raw,
        setLoadedMasterCba({
        const raw = data as unknown as MasterContractRecord
        }
          return
          setLoadedMasterCba(null)
        if (!data) {
        if (!active) return
      .then(({ data }) => {
      .maybeSingle()
      .eq('id', parentId)
      .select('id, local_id, employer_id, title, contract_start_date, contract_end_date, clauses_json, default_rules_json, raw_text, pdf_storage_path, pdf_file_name, notes, is_test')
      .from('master_contracts')
    void supabase
    let active = true
    if (!parentId || !canShowStewardCba) return
    const parentId = governingMasterCbaId
  useEffect(() => {

    cbaAccess.canAccessContract(governingMasterCbaId)
    cbaAccess.canViewAnyCba &&
    cbaAccess.loaded &&
    Boolean(governingMasterCbaId) &&
  const canShowStewardCba =
  const governingMasterCbaId = show?.master_contract_id || activeContract?.parent_contract_id || null
  const activeContract = useMemo(() => contracts.find((c) => String(c.id) === String(contractId)), [contracts, contractId])
  const contractId = show?.rate_sheet_id || show?.contract_id
  }, [load, showId])
    return () => { active = false; if (t) clearTimeout(t); supabase.removeChannel(ch); };
      .subscribe();
      .on('postgres_changes', { event: '*', schema: 'public', table: 'labor_calls', filter: `show_id=eq.${showId}` }, sched)
    const ch = supabase.channel(`steward-sync-${showId}`)
    const sched = () => { if (t) clearTimeout(t); t = setTimeout(() => { if (active) void load(); }, 1200); };
    let t: ReturnType<typeof setTimeout> | null = null;
    });
      if (active) void load();
    void Promise.resolve().then(() => {
    } catch {}
      }
        if (Array.isArray(snap?.posOverrides)) setPosOverrides(snap.posOverrides);
        if (Array.isArray(snap?.levelRates)) setLevelRates(snap.levelRates);
        if (Array.isArray(snap?.crew)) setCrew(snap.crew);
        if (Array.isArray(snap?.assignments)) setAssignments(snap.assignments);
        if (Array.isArray(snap?.calls)) setCalls(snap.calls);
        if (Array.isArray(snap?.entries)) setEntries(snap.entries);
        if (snap?.employer) setEmployer(snap.employer);
        if (snap?.show) setShow(snap.show);
        const snap = JSON.parse(rawSnap);
      if (rawSnap) {
      const rawSnap = sessionStorage.getItem(`np_steward_snap_${showId}`);
    try {
    let active = true;
  useEffect(() => {
  }, [showId])
    }
      setEmpHistory([]);
    } else {
        });
          );
            })
              }
                  : null,
                    }
                      venue_name: venRef?.venue_name || null,
                      ...shRef,
                  ? {
                shows: shRef
                ...r,
              return {
              const venRef = shRef?.venues ? (Array.isArray(shRef.venues) ? shRef.venues[0] : shRef.venues) : null
              const shRef = Array.isArray(r.shows) ? r.shows[0] : r.shows
            ((hRows || []) as StewardRawHistoryRow[]).map((r) => {
          setEmpHistory(
        .then(({ data: hRows }) => {
        .limit(2500)
        .lte('date_worked', maxD)
        .gte('date_worked', minD)
        .in('employee_id', assignedEmpIds)
        .select('employee_id, date_worked, show_id, shows(id, employer_id, project_name, event_series, venues(venue_name))')
        .from('steward_time_entries')
      void supabase
      const maxD = new Date(new Date(showData.end_date || showData.start_date).getTime() + 14 * 86400000).toISOString().slice(0, 10);
      const minD = new Date(new Date(showData.start_date).getTime() - 14 * 86400000).toISOString().slice(0, 10);
    if (showData?.start_date && assignedEmpIds.length > 0) {
    const assignedEmpIds = Array.from(scopedCrew.keys());
    // Non-blocking background multi-venue consecutive-day check scoped strictly to assigned employee_ids

    }
      setAddDate((d) => d || startStr);
      const startStr = showData.start_date;
    if (showData?.start_date) {
    if (orgData?.hdr_multiplier != null) setHdrMult(Number(orgData.hdr_multiplier) || 2.5);
    }
      periodsLoadedRef.current = true;
      setPayrollPeriods(hydratePayrollPeriods(showData));
    if (showData && !periodsLoadedRef.current) {
    if (showData?.report_col_labels && typeof showData.report_col_labels === 'object') setColLabels(showData.report_col_labels);

    } catch {}
      );
        })
          posOverrides: embeddedOverrides,
          levelRates: embeddedRates,
          crew: nextCrewArr,
          assignments: flatAsg,
          calls: lcRows,
          entries: entRows,
          employer: empObj,
          show: showData,
        JSON.stringify({
        `np_steward_snap_${showId}`,
      sessionStorage.setItem(
    try {
    });
      return Array.from(merged.values());
      scopedCrew.forEach((v, k) => merged.set(k, v));
      const merged = new Map(prev.map((x) => [String(x.id), x]));
      if (prev.length === 0) return nextCrewArr;
    setCrew((prev) => {
    const nextCrewArr = Array.from(scopedCrew.values());
    setPosOverrides(embeddedOverrides);
    setLevelRates(embeddedRates);
    setAssignments(flatAsg);
    }
      }
        autoDayPickedRef.current = true;
        setDateFilter(days[0]);
      if (days.length > 1) {
      const days = Array.from(new Set(lcRows.map((x) => (x.call_start ? new Date(x.call_start).toLocaleDateString('en-CA') : '')).filter(Boolean))).sort();
    if (!autoDayPickedRef.current && lcRows.length > 60) {
    setCalls(lcRows);
    setSplitShifts((splitsRes?.data || []) as SplitShiftItem[]);
    setEntries(entRows);
    setPositions(posRows);
    setContracts(ctRows);
    setEmployer(empObj);
    setShow(showData);

    }
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
      const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members;
    for (const a of flatAsg) {
    }
      if (cm?.id != null) scopedCrew.set(String(cm.id), cm);
      const cm = Array.isArray(e.crew_members) ? e.crew_members[0] : e.crew_members;
    for (const e of entRows) {
    const scopedCrew = new Map<string, StewardCrewRecord>();
    // Extract only the crew_members assigned to this show's calls or time entries (zero full-table scan!)

    const flatAsg: StewardAssignmentRecord[] = lcRows.flatMap((x) => x.call_assignments || []);
    const lcRows: StewardLaborCallRecord[] = (lc.data || []) as StewardLaborCallRecord[];
    const entRows: StewardTimeEntryRecord[] = (ent.data || []) as StewardTimeEntryRecord[];

    const embeddedOverrides = activeRs?.rate_sheet_position_overrides || ctObj?.rate_sheet_position_overrides || [];
    const embeddedRates = activeRs?.contract_level_rates || ctObj?.contract_level_rates || [];
    const activeRs = showData?.rate_sheet_id ? rsObj : ctObj;
    const ctObj = Array.isArray(showData?.contract) ? showData.contract[0] : showData?.contract;
    const rsObj = Array.isArray(showData?.rate_sheet) ? showData.rate_sheet[0] : showData?.rate_sheet;
      : null;
        : showData.employers
        ? showData.employers[0] || null
      ? Array.isArray(showData.employers)
    const empObj = showData?.employers
    const showData: StewardShowRecord | null = (sh.data as StewardShowRecord | null) || null;

    ]);
        .order('split_index', { ascending: true }),
        .eq('show_id', showId)
        .select('id, row_key, show_id, employee_id, date_worked, entry_id, position_id, split_index, start_time, end_time, meals, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, show_call_rate, num_ext_shows, base_rate')
        .from('steward_shift_splits')
      supabase
      getCached<{ hdr_multiplier?: number | null } | null>('np_steward_org_v1', async () => ((await supabase.from('org_settings').select('hdr_multiplier').limit(1).maybeSingle()).data as { hdr_multiplier?: number | null } | null) || null),
        .order('call_start'),
        .is('cancelled_at', null)
        .eq('show_id', showId)
        .select('id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, resolved_level, base_pay_rate, archived_position_title, call_assignments(id, call_id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn))')
        .from('labor_calls')
      supabase
        .eq('show_id', showId),
        .select('id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, late_minutes, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec, crew_members!steward_time_entries_employee_id_fkey(id, first_name, last_name, full_name, sen_number, phone, last4_ssn)')
        .from('steward_time_entries')
      supabase
      getCached<StewardPositionRecord[]>('np_positions_v2', async () => ((await supabase.from('positions').select('id, position_title, level_number').order('position_title')).data || []) as StewardPositionRecord[]),
      getCached<StewardContractRecord[]>('np_contracts_v4', async () => ((await supabase.from('contracts').select('id, parent_contract_id, contract_name, is_active, contract_end_date, vac_plan_rate, flex_plan_rate, ret_plan_rate, dues_rate, meal_penalty_trigger_hours, turnaround_window_hours, rules_json, parsing_rules, notes').order('contract_name')).data || []) as StewardContractRecord[]),
        .single(),
        .eq('id', showId)
        .select('id, project_name, event_series, job_number, status, start_date, end_date, employer_id, venue_id, master_contract_id, rate_sheet_id, contract_id, report_col_labels, payroll_periods, pay_start_1, pay_end_1, event_id_p1, pay_start_2, pay_end_2, event_id_p2, venues(venue_name), employers!shows_employer_id_fkey(id, legal_name), rate_sheet:contracts!shows_rate_sheet_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate)), contract:contracts!shows_contract_id_fkey(contract_level_rates(contract_id, level_number, base_pay_rate, show_call_rate), rate_sheet_position_overrides(rate_sheet_id, position_id, override_level, override_hourly_rate))')
        .from('shows')
      supabase
    const [sh, ctRows, posRows, ent, lc, orgData, splitsRes] = await Promise.all([

    };
      return fresh;
      } catch {}
        }
          sessionStorage.setItem(key, JSON.stringify(fresh));
        if (fresh && (!Array.isArray(fresh) || fresh.length > 0)) {
      try {
      const fresh = await fetcher();
      } catch {}
        }
          if (parsed && (!Array.isArray(parsed) || parsed.length > 0)) return parsed as T;
          const parsed = JSON.parse(raw);
        if (raw) {
        const raw = sessionStorage.getItem(key);
      try {
    const getCached = async <T,>(key: string, fetcher: () => Promise<T>): Promise<T> => {
  const load = useCallback(async () => {

  }, [fullCrewLoaded]);
    }
      });
        return Array.from(m.values());
        rows.forEach((x) => m.set(String(x.id), x));
        const m = new Map(prev.map((x) => [String(x.id), x]));
      setCrew((prev) => {
      try { sessionStorage.setItem('np_crew_v3', JSON.stringify(rows)); } catch {}
    if (rows.length > 0) {
    const rows = await fetchAllCrew<StewardCrewRecord>(supabase, 'id, first_name, last_name, sen_number, phone, last4_ssn');
    } catch {}
      }
        }
          return;
          });
            return Array.from(m.values());
            parsedRows.forEach((x) => m.set(String(x.id), x));
            const m = new Map(prev.map((x) => [String(x.id), x]));
          setCrew((prev) => {
          const parsedRows = parsed as StewardCrewRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
        const parsed = JSON.parse(cached) as unknown;
      if (cached) {
      const cached = sessionStorage.getItem('np_crew_v3');
    try {
    setFullCrewLoaded(true);
    if (fullCrewLoaded) return;
  const ensureFullCrew = useCallback(async () => {

  const [fullCrewLoaded, setFullCrewLoaded] = useState(false);

  const canEditQuickHistory = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'
  const canViewQuickHistoryRates = userPerms.isAdmin || userPerms.role === 'DISPATCHER' || userPerms.role === 'STEWARD'
  const userPerms = useUserPermissions(supabase)
  const cbaAccess = useCbaAccess(supabase)
  const [loadedMasterCba, setLoadedMasterCba] = useState<MasterContractRecord | null>(null)
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [colLabels, setColLabels] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [infModal, setInfModal] = useState<{ empId?: string; date?: string } | null>(null)
  const [empHistory, setEmpHistory] = useState<StewardHistoryRow[]>([])
  } | null>(null)
    streakBanner?: EmployeeJobHistoryStreakBanner | null
    anchorDate?: string | null
    employee: StewardCrewRecord
  const [quickViewState, setQuickViewState] = useState<{
  const [addDate, setAddDate] = useState('')
  const [addPosId, setAddPosId] = useState('')
  const [addEmpId, setAddEmpId] = useState('')
  const [splitShifts, setSplitShifts] = useState<SplitShiftItem[]>([])
  const [drafts, setDrafts] = useState<Record<string, StewardDraftPatch>>({})
  const [adpDone, setAdpDone] = useState<Set<string>>(new Set())
  const [showArchived, setShowArchived] = useState(false)
  const autoDayPickedRef = useRef(false)
  }, [])
    })
      })
        setTimeout(() => setIsStewardDatePending(false), 50)
        setDateFilter(nextVal)
      requestAnimationFrame(() => {
    requestAnimationFrame(() => {
    setIsStewardDatePending(true)
  const applyDateFilter = useCallback((nextVal: string) => {
  const [isStewardDatePending, setIsStewardDatePending] = useState(false)
  const [dateFilter, setDateFilter] = useState<string>('ALL')
  const periodsLoadedRef = useRef(false)
  const [payrollPeriods, setPayrollPeriods] = useState<PayrollPeriodBlock[]>(createDefaultPayrollPeriods)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const [showExtraRatesOverride, setShowExtraRatesOverride] = useState<boolean | null>(null)
  const [groupBySkill, setGroupBySkill] = useState(false)
  const [viewMode, setViewMode] = useState<'POSITION' | 'SKILL' | 'DATE' | 'AZ'>('AZ')
  const [activeTab, setActiveTab] = useState<'GRID' | 'ABI'>('GRID')
  const [hdrMult, setHdrMult] = useState<number>(2.5)
  const [employer, setEmployer] = useState<StewardEmployerRecord | null>(null)
  const [entries, setEntries] = useState<StewardTimeEntryRecord[]>([])
  const [assignments, setAssignments] = useState<StewardAssignmentRecord[]>([])
  const [calls, setCalls] = useState<StewardLaborCallRecord[]>([])
  const [crew, setCrew] = useState<StewardCrewRecord[]>([])
  const [positions, setPositions] = useState<StewardPositionRecord[]>([])
  const [posOverrides, setPosOverrides] = useState<StewardPosOverrideRecord[]>([])
  const [levelRates, setLevelRates] = useState<StewardLevelRateRecord[]>([])
  const [contracts, setContracts] = useState<StewardContractRecord[]>([])
  const [show, setShow] = useState<StewardShowRecord | null>(null)
  const { showId } = useParams() as { showId: string }
function StewardReconciliationInner() {

}
  } | null
    venue_name?: string | null
    event_series?: string | null
    project_name?: string | null
    employer_id?: string | null
    id?: string
  shows: {
  show_id?: string | null
  date_worked?: string | null
  employee_id?: string | null
interface StewardHistoryRow {

}
  shows?: StewardHistoryShowRef | StewardHistoryShowRef[] | null
  show_id?: string | null
  date_worked?: string | null
  employee_id?: string | null
interface StewardRawHistoryRow {

}
  venues?: StewardVenueRef | StewardVenueRef[] | null
  event_series?: string | null
  project_name?: string | null
  employer_id?: string | null
  id?: string
interface StewardHistoryShowRef {

type StewardDraftPatch = Record<string, string | number | null | undefined>

}
  ta_rate_spec: number | string
  ta_rate1_hours: number | string
  ta_rate1: number | string
  special_rate2_hours: number | string
  special_rate2: number | string
  sp_sho2_rate: number | string
  sp_sho2_hours: number | string
  sp_sho1_rate: number | string
  sp_sho1_hours: number | string
  special_rate_hours: number | string
  special_rate: number | string
  late_minutes: number
  attendance_status: string
  num_ext_shows: number | string
  num_show_calls: number | string
  mp_hours: number | string
  hdr_hours: number | string
  meals: number | string | null
  dt_hours: number | string
  ot_hours: number | string
  st_hours: number | string
  show_call_rate: number
  base_rate: number
  level_number: number
  end_time: string
  start_time: string
  date_worked: string
  archived_position_title?: string | null
  position_id: number | null
  asgStatus: string | null
  employee_id: string | null
  slotLabel: string
  callId?: string
  entryId: string | null
  rowKey: string
interface StewardGridRow {

}
  crew_members?: StewardCrewRecord | StewardCrewRecord[] | null
  ta_rate_spec?: number | null
  ta_rate1_hours?: number | null
  ta_rate1?: number | null
  special_rate2_hours?: number | null
  special_rate2?: number | null
  sp_sho2_rate?: number | null
  sp_sho2_hours?: number | null
  sp_sho1_rate?: number | null
  sp_sho1_hours?: number | null
  special_rate_hours?: number | null
  special_rate?: number | null
  late_minutes?: number | null
  attendance_status?: string | null
  num_ext_shows?: number | null
  num_show_calls?: number | null
  mp_hours?: number | null
  hdr_hours?: number | null
  meals?: number | string | null
  dt_hours?: number | null
  ot_hours?: number | null
  st_hours?: number | null
  show_call_rate?: number | null
  base_rate?: number | null
  level_number?: number | null
  end_time?: string | null
  start_time?: string | null
  date_worked: string
  archived_position_title?: string | null
  position_id?: number | null
  employee_id?: string | null
  show_id: string
  id: string
interface StewardTimeEntryRecord {

}
  call_assignments?: StewardAssignmentRecord[] | null
  archived_position_title?: string | null
  rate_per_hour?: number | null
  base_pay_rate?: number | null
  resolved_level?: number | null
  headcount_needed?: number | null
  start_time?: string | null
  call_end?: string | null
  call_start?: string | null
  call_phase?: string | null
  position_id?: number | null
  show_id: string
  id: string
interface StewardLaborCallRecord {

}
  crew_members?: StewardCrewRecord | StewardCrewRecord[] | null
  status?: string | null
  employee_id: string
  call_id: string
  id: string
interface StewardAssignmentRecord {

}
  [key: string]: unknown
  last4_ssn?: string | null
  mobile_phone?: string | null
  phone?: string | null
  sen_number?: string | number | null
  full_name?: string | null
  last_name?: string | null
  first_name?: string | null
  id: string
interface StewardCrewRecord {

}
  level_number?: number | null
  position_title: string
  id: number
interface StewardPositionRecord {

}
  notes?: string | null
  } | null
    [key: string]: unknown
    hour_increment?: number
    exempt_dues_rate?: boolean
  parsing_rules?: {
  rules_json?: Record<string, unknown> | null
  turnaround_window_hours?: number | null
  meal_penalty_trigger_hours?: number | null
  dues_rate?: number | null
  ret_plan_rate?: number | null
  flex_plan_rate?: number | null
  vac_plan_rate?: number | null
  contract_end_date?: string | null
  is_active?: boolean | null
  name?: string | null
  contract_name?: string | null
  parent_contract_id?: string | null
  id: string
interface StewardContractRecord {

}
  contract?: StewardEmbeddedRateSheet | StewardEmbeddedRateSheet[] | null
  rate_sheet?: StewardEmbeddedRateSheet | StewardEmbeddedRateSheet[] | null
  employers?: StewardEmployerRecord | StewardEmployerRecord[] | null
  venues?: StewardVenueRef | StewardVenueRef[] | null
  event_id_p2?: string | null
  pay_end_2?: string | null
  pay_start_2?: string | null
  event_id_p1?: string | null
  pay_end_1?: string | null
  pay_start_1?: string | null
  payroll_periods?: unknown
  report_col_labels?: Record<string, string> | null
  contract_id?: string | null
  rate_sheet_id?: string | null
  master_contract_id?: string | null
  venue_id?: string | number | null
  employer_id?: string | null
  end_date?: string | null
  start_date?: string | null
  status?: string | null
  job_number?: string | null
  event_series?: string | null
  project_name: string
  id: string
interface StewardShowRecord {

}
  rate_sheet_position_overrides?: StewardPosOverrideRecord[] | null
  contract_level_rates?: StewardLevelRateRecord[] | null
interface StewardEmbeddedRateSheet {

}
  override_hourly_rate?: number | null
  override_level?: number | null
  position_id?: number | string | null
  rate_sheet_id?: string | number | null
interface StewardPosOverrideRecord {

}
  sho_rate?: number | null
  show_call_rate?: number | null
  base_rate?: number | null
  base_pay_rate?: number | null
  level?: number | null
  level_number?: number | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
interface StewardLevelRateRecord {

}
  legal_name?: string | null
  id: string | number
interface StewardEmployerRecord {

}
  venue_name?: string | null
interface StewardVenueRef {

}
  )
    />
      className="!w-14 !min-w-0 bg-transparent border-b border-dashed border-current/40 hover:border-current focus:border-white focus:bg-slate-800 rounded-t px-0.5 text-center text-[10px] font-bold text-inherit focus:outline-none"
      style={{ width: 58, minWidth: 58, maxWidth: 58 }}
      title="Click to rename this column pair for reports"
      }}
        if (v !== (colLabels[k] || def)) onSave(k, v)
        const v = ev.target.value.trim() || def
      onBlur={(ev) => {
      defaultValue={colLabels[k] || def}
    <input
  return (
}) {
  onSave: (key: string, val: string) => void
  colLabels: Record<string, string>
  def: string
  k: string
}: {
  onSave,
  colLabels,
  def,
  k,
function LblEdit({

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

import type { Database } from '@/types/database'
} from '@/components/StewardSplitShiftRows'
  type SplitShiftItem,
  StewardSplitShiftRows,
  AddSplitShiftButton,
import {
import { formatDbError } from '@/lib/friendlyErrors'
import { appAlert } from '@/components/AppDialogHost'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { gridCellProps, handleTableArrowKey } from '@/lib/tableNav'
import { extractCallStartHHMM, formatCompactDateMMDDYY, normalizeCompactTimeInput, resolveStewardRowTimes } from '@/lib/stewardTime'
import { auditStewardPayroll, computeMultiVenueExposureRadar } from '@/lib/stewardAudit'
import { normalizeConsecutiveDayScope } from '@/lib/rateSheetRules'
import { calculateShiftPayroll, resolveContractRules } from '@/lib/payrollMath'
import { normalizeClauses, type MasterContractRecord } from '@/lib/masterContracts'
} from '@/lib/abiQuickEntry'
  type PayrollPeriodBlock,
  serializePayrollPeriodsPatch,
  isDateInPayrollPeriod,
  hydratePayrollPeriods,
  getActivePayrollPeriod,
  createDefaultPayrollPeriods,
  buildAbiQuickEntryRows,
import {
import { createClient } from '@supabase/supabase-js'
const InfractionDrawer = dynamic(() => import('@/components/InfractionDrawer').then((m) => m.InfractionDrawer), { ssr: false })
import HelpTip from '@/components/HelpTip'
import { BookOpenCheck } from 'lucide-react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useParams } from 'next/navigation'
import { Suspense, useEffect, useState, useCallback, useMemo, useRef, useTransition } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import React from 'react'
const StewardAuditPanel = dynamic(() => import('@/components/StewardAuditPanel').then((m) => m.StewardAuditPanel), { ssr: false })
import { ShowPresenceBadges } from '@/components/ShowPresenceBadges'
import { useUserPermissions } from '@/lib/useUserRole'
import { useCbaAccess } from '@/lib/useCbaAccess'
const ContractAssistantDrawer = dynamic(() => import('@/components/ContractAssistantDrawer').then((m) => m.ContractAssistantDrawer), { ssr: false })
const AbiQuickEntryView = dynamic(() => import('@/components/AbiQuickEntryView'), { ssr: false })
import type { EmployeeJobHistoryStreakBanner } from '@/components/EmployeeJobHistory'
const EmployeeQuickViewModal = dynamic(() => import('@/components/EmployeeQuickViewModal').then((m) => m.EmployeeQuickViewModal), { ssr: false })
'use client'
export default function StewardReconciliationPage() { return <Suspense fallback={<div className="p-6 text-slate-400">Loading...</div>}><StewardReconciliationInner /></Suspense> }
}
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
      <div ref={stewardScrollRef} className={`w-full max-w-full rounded-b-lg border border-slate-800 bg-[#0F172A] ${shouldVirtualizeSteward ? "max-h-[75vh] overflow-auto" : "overflow-x-auto"}`}>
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
              <th rowSpan={2} style={{ width: 52, minWidth: 52 }} className="bg-slate-900 border-b border-slate-700 px-0.5 py-1.5 align-bottom text-center text-cyan-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Start Time (24h HH:MM)">Pre-filled from Dispatch call start (editable). Type shorthand like 800 or 1430 — auto-formats to HH:MM on blur.</HelpTip><span>Start</span></div></th>
              <th rowSpan={2} style={{ width: 52, minWidth: 52 }} className="bg-slate-900 border-b border-slate-700 px-0.5 py-1.5 align-bottom text-center text-cyan-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="End Time (24h HH:MM)">Blank by default (never inherits dispatch 23:59 lock). Type shorthand like 1630 or 2230 — auto-formats to HH:MM on blur without changing manual ST/OT/DT or # Meals.</HelpTip><span>End</span></div></th>
              <th rowSpan={2} className="bg-slate-900 border-b border-slate-700 px-1.5 py-1.5 align-bottom">Rate</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">ST</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">OT</th>
              <th rowSpan={2} style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center">DT</th>
              <th rowSpan={2} title="Number of Meals" style={showExtraRates ? { width: 28, minWidth: 28, maxWidth: 28 } : { width: 40, minWidth: 40, maxWidth: 40 }} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-sky-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Number of Meals">Meal count tracker — blank by default and never auto-populated. Separate from paid Meal Penalty (MP) hours and not added to SubTot.</HelpTip><span className="whitespace-nowrap">Meals</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-amber-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Holiday Double Rate">Holiday Double Time ({hdrMult}x base rate).</HelpTip><span>HDR</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-rose-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Meal Premium">Meal Premium hours/penalties.</HelpTip><span>MP</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-emerald-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Show Calls">Standard show calls worked.</HelpTip><span>Sho#</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 60, minWidth: 60 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-emerald-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Show Call Rate">Rate Sheet show call amount.</HelpTip><span>Sho$</span></div></th>
              <th rowSpan={2} style={showExtraRates ? { width: 24, minWidth: 24 } : undefined} className="bg-slate-900 border-b border-slate-700 px-0 py-1.5 align-bottom text-center text-purple-300"><div className="flex flex-col items-center gap-1 leading-none"><HelpTip title="Extended Show Hours">Extended Show Hours at 1.5x base rate.</HelpTip><span>Ext#</span></div></th>
              {showExtraRates && (<>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-teal-300 bg-teal-950/50 border-x border-t border-teal-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="sp_sho1" def="SpSho1" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Show 1 (# & $)">Use for any custom show call deal not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-sky-300 bg-sky-950/50 border-x border-t border-sky-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="sp_sho2" def="SpSho2" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Show 2 (# & $)">Second pair for any custom show call deal not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-violet-300 bg-violet-950/50 border-x border-t border-violet-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="spec1" def="SpRate1" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Rate 1 ($ & Hrs)">Use for any custom hourly rate not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={2} className="px-0.5 pt-1 pb-0.5 text-center text-fuchsia-300 bg-fuchsia-950/50 border-x border-t border-fuchsia-500/30"><div className="inline-flex items-center justify-center gap-0.5"><LblEdit k="spec2" def="SpRate2" colLabels={colLabels} onSave={saveColLabel} /><HelpTip title="Special Rate 2 ($ & Hrs)">Second pair for any custom hourly rate not on the Rate Sheet. Click the name to rename for reports.</HelpTip></div></th>
              <th colSpan={3} className="px-0.5 pt-1 pb-0.5 text-center text-amber-300 bg-amber-950/40 border-x border-t border-amber-500/30"><div className="inline-flex items-center justify-center gap-1 text-[10px] font-bold"><span>Turn Around</span><HelpTip title="Turn Around (Manual Entry Required)">Steward must manually enter the Turn Around dollar rate ($), hours (Hrs), and any flat deal (Spec) per the applicable contract/CBA rules—not auto-calculated.</HelpTip></div></th>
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
            const padTop = shouldVirtualizeSteward && vItems.length > 0 ? vItems[0].start : 0
            const padBot = shouldVirtualizeSteward && vItems.length > 0 ? Math.max(0, stewardRowVirtualizer.getTotalSize() - vItems[vItems.length - 1].end) : 0
            const indices = shouldVirtualizeSteward ? vItems.map((vi) => vi.index) : gridRows.map((_, i) => i)
            return (<>
              {padTop > 0 && <tr><td colSpan={showExtraRates ? 33 : 22} style={{ height: `${padTop}px` }} /></tr>}
              {indices.map((rIdx) => {
                const e = gridRows[rIdx]
              const gName = posMap.get(Number(e.position_id))?.position_title || e.archived_position_title || 'Unassigned Skill'
              const prevRow = rIdx > 0 ? gridRows[rIdx - 1] : null
              const prevGName = prevRow ? (posMap.get(Number(prevRow.position_id))?.position_title || prevRow.archived_position_title || 'Unassigned Skill') : ''
              const showGroupHdr = groupBySkill && (rIdx === 0 || gName !== prevGName)
              const isCollapsed = groupBySkill && collapsedGroups.has(gName)
              const st = groupStats.get(gName)
            const w = e.employee_id ? crewMap.get(String(e.employee_id)) : null; const c = calcRow(e); const isAdp = adpDone.has(e.rowKey)
            const solidRowBg = !w ? 'bg-[#0a101f]' : isAdp ? 'bg-[#0c261f]' : rIdx % 2 === 1 ? 'bg-[#131d31]' : 'bg-[#0F172A]'
            return (<React.Fragment key={e.rowKey}>
              {showGroupHdr && st && (
                <tr onClick={() => setCollapsedGroups((prev) => { const n = new Set(prev); if (n.has(gName)) n.delete(gName); else n.add(gName); return n })} className="cursor-pointer bg-slate-800 hover:bg-slate-700 select-none">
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
              {!isCollapsed && (<tr className={`group ${solidRowBg} ${!w ? 'text-slate-400' : ''}`}>
              <td style={stickyAdpCell} className={`sticky left-0 z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 px-1 py-1 text-center`}><input type="checkbox" checked={isAdp} onChange={() => { const n = new Set(adpDone); if (isAdp) n.delete(e.rowKey); else n.add(e.rowKey); setAdpDone(n) }} /></td>
              <td style={stickyPosCell} className={`sticky z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${showExtraRates ? "px-1.5 py-1" : "px-2 py-1.5"} whitespace-nowrap overflow-hidden`}><select title={posMap.get(Number(e.position_id))?.position_title || e.archived_position_title || "Archived"} value={e.position_id || ''} onChange={(ev) => { const pid = Number(ev.target.value); const { lvl, base, showRate } = resolvePosRate(pid, e.level_number || 1); const patch = { position_id: pid || null, level_number: lvl, base_rate: base || e.base_rate, show_call_rate: showRate || e.show_call_rate }; setDrafts((prev) => ({ ...prev, [e.rowKey]: { ...(prev[e.rowKey] || {}), ...patch } })); saveRowPatch(e, patch) }} className={`mr-1 truncate rounded bg-slate-800 text-cyan-200 ${showExtraRates ? "w-[70px] px-1 py-0.5 text-[11px]" : "w-[108px] max-w-[108px] px-1.5 py-1 text-xs font-semibold"}`}><option value="">{e.archived_position_title || "Archived"}</option>{posOptions}</select><select aria-label="Steward Row Pay Level Override" title="Pay Level (1–30) — change to override this row's rate from the active Rate Sheet" value={Number(e.level_number || 1)} disabled={!e.employee_id} onChange={(ev) => { const nextLvl = Number(ev.target.value); const { base, showRate } = resolvePosRate(e.position_id, nextLvl, nextLvl); const patch = { level_number: nextLvl, base_rate: base, show_call_rate: showRate }; setDrafts((prev) => ({ ...prev, [e.rowKey]: { ...(prev[e.rowKey] || {}), ...patch } })); void saveRowPatch(e, patch) }} className={`mr-1 inline-block rounded border border-amber-500/40 bg-amber-950/60 font-mono font-bold text-amber-300 [color-scheme:dark] disabled:opacity-50 ${showExtraRates ? "px-0.5 py-0.5 text-[9px]" : "px-1 py-0.5 text-[11px]"}`}>{Array.from({ length: 30 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>L{n}</option>)}</select><span className="font-mono text-[9px] text-slate-400">{e.slotLabel}</span>{e.asgStatus === 'WALK-IN' && e.entryId && <button type="button" title="Remove Walk-In row" onClick={async () => { const hasHrs = (Number(e.st_hours||0)+Number(e.ot_hours||0)+Number(e.dt_hours||0)+Number(e.hdr_hours||0)+Number(e.num_show_calls||0)) > 0; if (hasHrs && !window.confirm('Delete this Walk-In row with entered hours?')) return; await supabase.from('steward_time_entries').delete().eq('id', e.entryId); load(); }} className="ml-1 rounded bg-rose-950/80 border border-rose-500/40 px-1 text-[9px] font-bold text-rose-300 hover:bg-rose-800">&times;</button>}</td>
              <td style={stickyDateCell} title={String(e.date_worked || '').slice(0, 10)} className={`sticky z-20 w-[74px] ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 font-mono text-xs whitespace-nowrap ${showExtraRates ? "px-1 py-1" : "px-1.5 py-1.5 font-medium"}`}>{formatCompactDateMMDDYY(e.date_worked)}</td>
              <td style={stickyTechCell} className={`sticky z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${leftDividerCls} px-1.5 py-1 overflow-hidden`}>{w ? (() => {
                const cellExp = exposureRadar.byEmpDate.get(`${e.employee_id}_${String(e.date_worked || '').slice(0, 10)}`)
                const evtStreak = cellExp?.eventStreak || 0
                const empStreak = cellExp?.employerStreak || 0
                const allowEvtBadge =
                  activeConsecutiveScope === 'NAMED_EVENT' || activeConsecutiveScope === 'BOTH'
                const allowEmpBadge =
                  activeConsecutiveScope === 'EMPLOYER' || activeConsecutiveScope === 'BOTH'
                const showEvt =
                  allowEvtBadge &&
                  ((evtStreak === 6 && effectiveRules.alert_6th_day !== false) ||
                    (evtStreak >= 7 && effectiveRules.alert_7th_day !== false))
                const showEmp =
                  allowEmpBadge &&
                  !showEvt &&
                  ((empStreak === 6 && effectiveRules.alert_6th_day !== false) ||
                    (empStreak >= 7 && effectiveRules.alert_7th_day !== false))
                const rowFlags = (prePayrollAudit.rowAnomalies.get(e.rowKey) || []).filter((fl) => fl.code !== 'MISSING_MEAL_REVIEW')
                return (
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="inline-flex items-center gap-1 font-bold text-white min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setQuickViewState({
                            employee: w,
                            anchorDate: String(e.date_worked || '').slice(0, 10) || null,
                          })
                        }
                        title="Click to open Employee Quick View & Job History"
                        className="truncate text-left underline decoration-cyan-500/50 underline-offset-2 hover:text-cyan-300"
                      >
                        {w.last_name}, {w.first_name}
                      </button>
                      <span className="shrink-0 font-mono text-[10px] text-amber-400">#{w.sen_number ?? '—'}</span>
                      <span title={`Dispatch Status: ${e.asgStatus || 'CONFIRMED'}`} className={`cursor-help shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${(e.asgStatus || '').toUpperCase() === 'CONFIRMED' ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}`}>{(e.asgStatus || '').toUpperCase() === 'CONFIRMED' ? 'Conf' : 'Pend'}</span>
                      <span className="shrink-0 inline-flex items-center gap-0.5">
                        <button type="button" onClick={() => { void ensureFullCrew(); setInfModal({ empId: String(e.employee_id), date: e.date_worked }) }} className="rounded border border-rose-500/50 bg-rose-950/80 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-800">! Inf</button>
                        <HelpTip title="Job Infraction">Log or view attendance, late, no-show, or conduct infractions for this technician on this job.</HelpTip>
                        <AddSplitShiftButton
                          rowKey={e.rowKey}
                          disabled={!e.employee_id}
                          splitCount={(splitsByRowKey[e.rowKey] || []).length}
                          onAdd={handleAddSplitShift}
                        />
                      </span>
                    </span>
                    {(showEvt || showEmp || rowFlags.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1">
                        {showEvt && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuickViewState({
                                employee: w,
                                anchorDate: String(e.date_worked || '').slice(0, 10),
                                streakBanner: {
                                  kind: 'EVENT',
                                  streak: evtStreak,
                                  targetDate: String(e.date_worked || '').slice(0, 10),
                                },
                              })
                            }
                            title="Matching / Similar Event Names — click to verify 6th/7th consecutive day job history"
                            className="cursor-pointer rounded bg-amber-400 px-1 py-0.2 text-[9px] font-black uppercase text-slate-950 animate-pulse shadow transition hover:ring-2 hover:ring-amber-200 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                          >
                            EVT DAY {evtStreak}
                          </button>
                        )}
                        {showEmp && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuickViewState({
                                employee: w,
                                anchorDate: String(e.date_worked || '').slice(0, 10),
                                streakBanner: {
                                  kind: 'EMPLOYER',
                                  streak: empStreak,
                                  targetDate: String(e.date_worked || '').slice(0, 10),
                                },
                              })
                            }
                            title="Employer-Wide consecutive days — click to verify 6th/7th consecutive day job history"
                            className="cursor-pointer rounded border border-slate-500 bg-slate-800 px-1 py-0.2 text-[9px] font-semibold uppercase text-amber-200/90 transition hover:ring-2 hover:ring-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                          >
                            EMP DAY {empStreak}
                          </button>
                        )}
                        {rowFlags.slice(0, 3).map((fl) => (
                          <span
                            key={fl.id}
                            title={fl.message}
                            className={`rounded px-1 py-0.2 text-[9px] font-bold ${
                              fl.severity === 'critical'
                                ? 'bg-rose-600 text-white'
                                : 'border border-amber-500/50 bg-amber-950/80 text-amber-200'
                            }`}
                          >
                            {fl.badge}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })() : <span className="rounded border border-dashed border-slate-700 px-2 py-0.5 text-[10px] italic text-slate-500">OPEN &mdash; Unassigned</span>}</td>
              {(['start_time', 'end_time'] as const).map((fld, tIdx) => {
                const hasDraftTime = Object.prototype.hasOwnProperty.call(drafts[e.rowKey] || {}, fld);
                const timeDisplay = hasDraftTime ? String(drafts[e.rowKey]?.[fld] ?? '') : String(e[fld] ?? '');
                const navProps = gridCellProps('cell', rIdx, tIdx);
                return (
                  <td key={fld} style={{ width: 52, minWidth: 52 }} className={`border-b border-slate-700/80 ${showExtraRates ? "px-0.5 py-1" : "px-1 py-1.5"} text-center`}>
                    <input
                      {...navProps}
                      type="text"
                      inputMode="text"
                      maxLength={10}
                      placeholder="HH:MM"
                      value={timeDisplay}
                      onFocus={(ev) => ev.currentTarget.select()}
                      onMouseUp={(ev) => ev.preventDefault()}
                      onKeyDown={(ev) => onGridKey(ev, rIdx, tIdx)}
                      onChange={(ev) => {
                        setDrafts((prev) => ({
                          ...prev,
                          [e.rowKey]: { ...(prev[e.rowKey] || {}), [fld]: ev.target.value },
                        }));
                      }}
                      disabled={!e.employee_id}
                      title={
                        !e.employee_id
                          ? 'Assign tech in Dispatch or add as Walk-In first'
                          : fld === 'start_time'
                            ? 'Start time - type 7, 07, 0700, 7a, 7am, or 07:00'
                            : 'End time - type 5p, 5pm, 17, 1700, 2230, or 17:00'
                      }
                      onBlur={(ev) => {
                        const res = normalizeCompactTimeInput(ev.target.value);
                        const prevSaved = e[fld] ? String(e[fld]) : null;
                        if (!res.valid) {
                          setDrafts((prev) => {
                            const next = { ...prev };
                            if (next[e.rowKey]) {
                              const rowDraft = { ...next[e.rowKey] };
                              delete rowDraft[fld];
                              if (Object.keys(rowDraft).length) next[e.rowKey] = rowDraft;
                              else delete next[e.rowKey];
                            }
                            return next;
                          });
                          return;
                        }
                        const nextDisplay = res.normalized ?? '';
                        setDrafts((prev) => ({
                          ...prev,
                          [e.rowKey]: { ...(prev[e.rowKey] || {}), [fld]: nextDisplay },
                        }));
                        if (res.normalized !== prevSaved) {
                          saveRowPatch(e, { [fld]: res.normalized }, true);
                        }
                      }}
                      style={{ width: 46, minWidth: 46, maxWidth: 46, scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }}
                      className={`w-[46px] !min-w-0 rounded border border-cyan-700/50 bg-slate-900/90 ${showExtraRates ? "px-0.5 py-0.5 text-[10px]" : "px-0.5 py-1 text-xs"} text-center font-mono text-cyan-100 placeholder-slate-600 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-35`}
                    />
                  </td>
                );
              })}
              <td className={`border-b border-slate-700/80 font-mono text-emerald-300 ${showExtraRates ? "px-1 py-1 text-[10px]" : "px-2 py-1.5 text-xs font-semibold"}`}>${Number(e.base_rate).toFixed(2)}</td>
              {((['st_hours', 'ot_hours', 'dt_hours', 'meals', 'hdr_hours', 'mp_hours', 'num_show_calls', 'show_call_rate', 'num_ext_shows', ...(showExtraRates ? (['sp_sho1_hours', 'sp_sho1_rate', 'sp_sho2_hours', 'sp_sho2_rate', 'special_rate_hours', 'special_rate', 'special_rate2_hours', 'special_rate2', 'ta_rate1', 'ta_rate1_hours', 'ta_rate_spec'] as const) : [])] as const)).map((fld, mIdx) => {
                const cIdx = mIdx + 2;
                const grpBg = fld.startsWith('sp_sho1') ? 'bg-teal-950/25' : fld.startsWith('sp_sho2') ? 'bg-sky-950/25' : (fld === 'special_rate' || fld === 'special_rate_hours') ? 'bg-violet-950/25' : fld.startsWith('special_rate2') ? 'bg-fuchsia-950/25' : fld.startsWith('ta_') ? 'bg-amber-950/20' : '';
                if (fld === 'show_call_rate') return (<td key={fld} title="Locked to Rate Sheet (use SpSho1 / SpSho2 for custom show rates)" className={`border-b border-slate-700/80 ${showExtraRates ? "px-0 py-0.5" : "px-1 py-1.5"} text-center`}><span style={{ width: showExtraRates ? 54 : 42, minWidth: showExtraRates ? 54 : 42, maxWidth: showExtraRates ? 54 : 42 }} className={`inline-flex items-center justify-center rounded border border-emerald-500/30 bg-emerald-950/30 font-mono text-emerald-300/90 select-none ${showExtraRates ? "py-0.5 text-[11px] font-semibold" : "py-1 text-xs"}`}>{Number(e.show_call_rate || 0)}</span></td>);
                if (fld === 'meals') {
                  const hasDraftMeals = Object.prototype.hasOwnProperty.call(drafts[e.rowKey] || {}, 'meals');
                  const mealsDisplay = hasDraftMeals ? (drafts[e.rowKey]?.meals ?? '') : (e.meals == null ? '' : String(e.meals));
                  const navProps = gridCellProps('cell', rIdx, cIdx);
                  const mealsBoxW = showExtraRates ? (String(mealsDisplay).includes('.') ? 34 : 22) : 34;
                  const mealsCellW = showExtraRates ? 28 : 40;
                  return (
                    <td key={fld} style={{ width: mealsCellW, minWidth: mealsCellW, maxWidth: mealsCellW }} className={`border-b border-slate-700/80 ${showExtraRates ? "px-0.5 py-1" : "px-0.5 py-1.5"} text-center`}>
                      <div className="relative inline-flex items-center justify-center">
                        <input
                          {...navProps}
                          type="text"
                          inputMode="decimal"
                          value={mealsDisplay}
                          onFocus={(ev) => ev.currentTarget.select()}
                          onMouseUp={(ev) => ev.preventDefault()}
                          onKeyDown={(ev) => onGridKey(ev, rIdx, cIdx)}
                          onChange={(ev) => {
                            const nextStr = ev.target.value;
                            if (nextStr !== '' && !/^\d*\.?\d*$/.test(nextStr)) return;
                            setDrafts((prev) => ({
                              ...prev,
                              [e.rowKey]: { ...(prev[e.rowKey] || {}), meals: nextStr },
                            }));
                          }}
                          disabled={!e.employee_id}
                          title={!e.employee_id ? 'Assign tech in Dispatch or add as Walk-In first' : 'Number of Meals (count only — blank by default, separate from paid MP hours)'}
                          onBlur={(ev) => {
                            const trimmed = ev.target.value.trim();
                            const nextVal = trimmed === '' ? null : Number(trimmed);
                            if (nextVal !== null && (!Number.isFinite(nextVal) || nextVal < 0)) return;
                            const prevVal = e.meals == null || e.meals === '' ? null : Number(e.meals);
                            if (nextVal !== prevVal) saveRowPatch(e, { meals: nextVal }, true);
                          }}
                          style={{ width: mealsBoxW, minWidth: mealsBoxW, maxWidth: mealsBoxW, scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }}
                          className={`${showExtraRates ? "px-0 py-0.5 text-[10px]" : "w-[34px] px-0.5 py-1 text-xs"} !min-w-0 rounded border border-sky-700/60 bg-slate-900/90 text-center font-mono text-sky-200 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-35`}
                        />
                      </div>
                    </td>
                  );
                }
                const rawVal = drafts[e.rowKey]?.[fld] ?? e[fld] ?? 0;
                const strVal = String(rawVal);
                const isRateFld = (fld.includes('rate') || fld === 'ta_rate_spec') && !fld.endsWith('_hours'); const isHalfHrContract = Number(activeContract?.parsing_rules?.hour_increment || 1) === 0.5; const isHourFld = ['st_hours', 'ot_hours', 'dt_hours', 'hdr_hours', 'special_rate_hours', 'special_rate2_hours', 'ta_rate1_hours'].includes(fld);
                const dotIdx = strVal.indexOf('.');
                const hasDec = (isRateFld || isHourFld) && dotIdx >= 0;
                const isCoreHourCol = fld === 'st_hours' || fld === 'ot_hours' || fld === 'dt_hours';
                const boxW = showExtraRates ? (isRateFld ? 50 : (isHourFld && (isHalfHrContract || dotIdx >= 0) ? 34 : 22)) : 34;
                const cellStyle = showExtraRates
                  ? { width: isRateFld ? 54 : 28, minWidth: isRateFld ? 54 : 28, ...(isCoreHourCol ? { maxWidth: 28 } : {}) }
                  : isCoreHourCol
                    ? { width: 40, minWidth: 40, maxWidth: 40 }
                    : undefined;
                return (<td key={fld} style={cellStyle} className={`border-b border-slate-700/80 ${showExtraRates ? "px-0.5 py-1 text-center" : isCoreHourCol ? "px-0.5 py-1.5 text-center" : "px-1 py-1.5 text-center"} ${grpBg}`}><div className="relative inline-flex items-center justify-center">{hasDec && (<div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] tracking-tight"><span className="font-bold text-amber-200">{strVal.slice(0, dotIdx)}</span><span className="font-semibold text-cyan-300">{strVal.slice(dotIdx)}</span></div>)}<input {...gridCellProps('cell', rIdx, cIdx)} type="text" inputMode="decimal" step={fld === 'mp_hours' || fld === 'num_show_calls' || fld === 'num_ext_shows' || fld === 'sp_sho1_hours' || fld === 'sp_sho2_hours' ? '1' : String(Number(activeContract?.parsing_rules?.hour_increment || 1))} min="0" value={rawVal} onFocus={(ev) => { ev.currentTarget.style.color = ''; ev.currentTarget.select(); }} onMouseUp={(ev) => ev.preventDefault()} onKeyDown={(ev) => onGridKey(ev, rIdx, cIdx)} onChange={(ev) => { ev.currentTarget.style.color = ''; setDrafts((prev) => ({ ...prev, [e.rowKey]: { ...(prev[e.rowKey] || {}), [fld]: ev.target.value.replace(/^0+(?=\d)/, '') } })); }} disabled={!e.employee_id} title={fld === 'ta_rate1' ? 'Manual Entry: Enter Turn Around hourly dollar rate ($) per contract rules' : (!e.employee_id ? 'Assign tech in Dispatch or add as Walk-In first' : '')} onBlur={(ev) => { const val = Number(ev.target.value || 0); if (String(val).includes('.')) ev.currentTarget.style.color = 'transparent'; if (val !== Number(e[fld] ?? 0)) saveRowPatch(e, { [fld]: val }, true); }} style={{ width: boxW, minWidth: boxW, maxWidth: boxW, color: hasDec ? 'transparent' : undefined, caretColor: '#fde68a', scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }} className={`${showExtraRates ? (isRateFld ? "px-0.5 py-0.5 text-[11px] font-semibold text-amber-200" : "px-0 py-0.5 text-[10px]") : "w-[34px] px-0.5 py-1 text-xs"} !min-w-0 rounded border text-center font-mono focus:border-cyan-400 focus:outline-none border-slate-700/80 bg-slate-900/90 disabled:cursor-not-allowed disabled:opacity-35`} /></div></td>);
              })}
              <td style={stickySubTotCell} className={`sticky right-[76px] z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${rightDividerCls} px-2 py-1 text-right font-mono font-bold text-emerald-300 ${showExtraRates ? "text-[11px]" : "text-xs"}`}>${c.sub.toFixed(2)}</td>
              <td style={stickyVacCell} className={`sticky right-0 z-20 bg-[#0b2538] group-hover:bg-[#0f334d] border-b border-slate-700/80 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1 text-right font-mono ${showExtraRates ? "text-[11px]" : "text-[13px]"} font-bold text-cyan-300 tracking-tight`}>${c.vac.toFixed(2)}</td>
              <td className={`border-b border-slate-700/80 border-r border-slate-700 px-2 py-1 text-right font-mono font-bold text-amber-300 ${showExtraRates ? "text-[11px]" : "text-xs"}`}>${c.gross.toFixed(2)}</td>
              <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? "text-[11px]" : "text-xs"}`}>${c.flex.toFixed(2)}</td>
              <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? "text-[11px]" : "text-xs"}`}>${c.ret.toFixed(2)}</td>
              <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? "text-[11px]" : "text-xs"}`}>${c.dues.toFixed(2)}</td>
            </tr>)}
            {!isCollapsed && (
              <StewardSplitShiftRows
                rowKey={e.rowKey}
                mainRowIdx={rIdx}
                splits={splitsByRowKey[e.rowKey] || []}
                positions={positions}
                resolvePosRate={resolvePosRate}
                onAddSplit={handleAddSplitShift}
                onRemoveSplit={handleRemoveSplitShift}
                onUpdateSplit={handleUpdateSplitShift}
                showExtraRates={showExtraRates}
                stickyAdpCell={stickyAdpCell}
                stickyPosCell={stickyPosCell}
                stickyDateCell={stickyDateCell}
                stickyTechCell={stickyTechCell}
                stickySubTotCell={stickySubTotCell}
                stickyVacCell={stickyVacCell}
                leftDividerCls={leftDividerCls}
                rightDividerCls={rightDividerCls}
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