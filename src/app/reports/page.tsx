'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { calculateCustomBenefits, type CustomBenefitDefinition } from '@/lib/payrollMath'
import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'
import { matchesTestJobForCleanup, normalizeTestPrefix } from '@/lib/testModeJobs'
import { useUserPermissions } from '@/lib/useUserRole'
import { ContractRenewalRadarWidget } from '@/components/ContractRenewalRadarWidget'
import { CoverSheetPrint, ContributionSheetPrint, TechTearOffsPrint, SignInSheetPrint, DeptHeadSheetPrint, type OrgPrintInfo, type WorkerPrintInfo } from '@/components/UnionPrintReports'
import { TechShiftCountReport } from '@/components/TechShiftCountReport'
import { AbiQuickEntryReport } from '@/components/AbiQuickEntryReport'
import { EmployerVenueSummaryReport } from '@/components/EmployerVenueSummaryReport'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

const REPORT_TILES = [
  { id: 'emp_export', title: 'Employee Export & ABI Quick-Entry', desc: 'A-Z employee payroll, instant Rate Sheet switcher, SSN toggle & CSV', active: true },
  { id: 'employer_export', title: 'Employer Contribution / Billing Export', desc: 'Employer billing worksheet & fringe breakdown' },
  { id: 'shift_count', title: 'Technician Shift Count & Hours', desc: 'Custom date range shift & seniority audit' },
  { id: 'abi_quick_entry', title: 'A–Z ABI Quick-Entry Report', desc: 'Payroll period scoped ABI batch entry & CSV export' },
  { id: 'employer_venue_summary', title: 'Employer & Venue Shift & Hours Summary', desc: 'Aggregated hours, gross wages, and benefits by employer and venue' },
  { id: 'eboard_inf', title: 'E-Board / Stagecraft Infractions', desc: 'Audit crew_infractions by show, tech, or date' },
  { id: 'nlrb', title: 'NLRB & Card Check Report', desc: 'Bargaining unit hours & eligibility export' },
  { id: 'job_details', title: 'Monthly / Yearly Job Details', desc: 'Show volume, headcount & revenue summary' },
]

interface ReportShowRow {
  id: string
  project_name?: string | null
  job_number?: string | null
  vendor_job_number?: string | null
  emp_job_number?: string | null
  start_date?: string | null
  end_date?: string | null
  pay_start_1?: string | null
  pay_end_1?: string | null
  pay_start_2?: string | null
  pay_end_2?: string | null
  event_id_p1?: string | null
  event_id_p2?: string | null
  employer_id?: string | number | null
  payroll_company_id?: string | number | null
  venue_id?: string | number | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
}

interface ReportContractRow {
  id: string | number
  contract_name?: string | null
  name?: string | null
  vac_plan_rate?: number | null
  flex_plan_rate?: number | null
  ret_plan_rate?: number | null
  training_fund_rate?: number | null
  dues_rate?: number | null
  custom_benefits?: CustomBenefitDefinition[] | null
  cover_sheet_certification_text?: string | null
  cover_sheet_payment_instruction?: string | null
  rules_json?: Record<string, unknown> | null
}

interface ReportLevelRateRow {
  contract_id?: string | number | null
  level_number?: number | null
  level?: number | null
  base_pay_rate?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  sho_rate?: number | null
}

interface ReportPosOverrideRow {
  rate_sheet_id?: string | number | null
  position_id?: number | string | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

interface ReportPositionRow {
  id: number
  position_title?: string | null
  level_number?: number | null
}

interface ReportCrewRow {
  id: string
  first_name?: string | null
  last_name?: string | null
  sen_number?: string | number | null
  full_ssn?: string | null
  ssn?: string | null
  last4_ssn?: string | null
  ssn_last4?: string | null
  [key: string]: unknown
}

interface ReportTimeEntryRow {
  id: string
  employee_id?: string | number | null
  position_id?: number | string | null
  date_worked?: string | null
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
  sp_sho1_hours?: number | null
  sp_sho1_rate?: number | null
  sp_sho2_hours?: number | null
  sp_sho2_rate?: number | null
  special_rate?: number | null
  special_rate_hours?: number | null
  special_rate2?: number | null
  special_rate2_hours?: number | null
  ta_rate1?: number | null
  ta_rate1_hours?: number | null
  ta_rate_spec?: number | null
}

interface ReportOrgSettingsRow extends OrgPrintInfo {
  test_job_prefix?: string | null
  hdr_multiplier?: number | null
  ssn_mask_default?: boolean | null
  default_custom_benefits?: CustomBenefitDefinition[] | null
  [key: string]: unknown
}

interface ReportEmployerRow {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
  [key: string]: unknown
}

interface ReportVenueRow {
  id: string | number
  venue_name?: string | null
  name?: string | null
  [key: string]: unknown
}

interface ReportLaborCallRow {
  id: string
  call_start?: string | null
  position_id?: number | null
  call_instructions?: string | null
}

interface ReportCallAssignmentRow {
  call_id: string
  employee_id: string
  status?: string | null
}

interface ReportRosterRow {
  callId: string
  employee_id: string
  date: string
  startTime: string
  posId: number | null | undefined
  notes: string
}

export default function ReportsHubPage() {
  const [activeTile, setActiveTile] = useState('emp_export')
  const [shows, setShows] = useState<ReportShowRow[]>([])
  const [selectedShowId, setSelectedShowId] = useState('')
  const [jobQuery, setJobQuery] = useState('')
  const [jobOpen, setJobOpen] = useState(false)
  const [jobHi, setJobHi] = useState(0)
  const [contracts, setContracts] = useState<ReportContractRow[]>([])
  const [overrideContractId, setOverrideContractId] = useState('')
  const [levelRates, setLevelRates] = useState<ReportLevelRateRow[]>([])
  const [posOverrides, setPosOverrides] = useState<ReportPosOverrideRow[]>([])
  const [positions, setPositions] = useState<ReportPositionRow[]>([])
  const [crew, setCrew] = useState<ReportCrewRow[]>([])
  const [entries, setEntries] = useState<ReportTimeEntryRow[]>([])
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showFullSsn, setShowFullSsn] = useState(false)
  const [hideTestJobs, setHideTestJobs] = useState(false)
  const userPerms = useUserPermissions(supabase)
  const canRevealFullSsn = userPerms.canViewFullSsn
  const [abiDone, setAbiDone] = useState<Set<string>>(new Set())
  const [printReport, setPrintReport] = useState('')
  const [empHeaderMode, setEmpHeaderMode] = useState(false)
  const [singleTechId, setSingleTechId] = useState('')
  const [org, setOrg] = useState<ReportOrgSettingsRow | null>(null)
  const [employers, setEmployers] = useState<ReportEmployerRow[]>([])
  const [venues, setVenues] = useState<ReportVenueRow[]>([])
  const [rosterRows, setRosterRows] = useState<ReportRosterRow[]>([])

  useEffect(() => {
    ;(async () => {
      const [shRes, ctRes, posRes, crw] = await Promise.all([
        supabase.from('shows').select('*').order('start_date', { ascending: false }).limit(200),
        supabase.from('contracts').select('*').order('contract_name'),
        supabase.from('positions').select('id, position_title, level_number'),
        fetchAllCrew<ReportCrewRow>(supabase),
      ])
      setShows((shRes.data || []) as ReportShowRow[])
      if (shRes.data?.[0]?.id) setSelectedShowId(String(shRes.data[0].id))
      setContracts((ctRes.data || []) as ReportContractRow[])
      setPositions((posRes.data || []) as ReportPositionRow[])
      setCrew(crw || [])
      const [oRes, eRes, vRes] = await Promise.all([supabase.from('org_settings').select('*').limit(1).maybeSingle(), supabase.from('employers').select('*'), supabase.from('venues').select('*')])
      setOrg((oRes.data as ReportOrgSettingsRow | null) || null); setEmployers((eRes.data || []) as ReportEmployerRow[]); setVenues((vRes.data || []) as ReportVenueRow[])
    })()
  }, [])
  const testPrefix = normalizeTestPrefix(org?.test_job_prefix)
  const testShowsCount = useMemo(
    () =>
      shows.filter((s) => matchesTestJobForCleanup(String(s.project_name || ''), testPrefix))
        .length,
    [shows, testPrefix]
  )
  const selectedShow = useMemo(() => shows.find((s) => String(s.id) === String(selectedShowId)), [shows, selectedShowId])
  const selectedShowIsTest = Boolean(
    selectedShow && matchesTestJobForCleanup(String(selectedShow.project_name || ''), testPrefix)
  )
  const filteredShows = useMemo(() => {
    const baseShows = hideTestJobs
      ? shows.filter((s) => !matchesTestJobForCleanup(String(s.project_name || ''), testPrefix))
      : shows
    const tokens = jobQuery.toLowerCase().trim().split(/\s+/).filter(Boolean)
    if (!tokens.length) return baseShows.slice(0, 80)
    return baseShows.map((s) => {
      const emp = employers.find((e) => String(e.id) === String(s.employer_id))
      const hay = `${s.job_number || ''} ${s.vendor_job_number || ''} ${s.project_name || ''} ${s.start_date || ''} ${emp?.legal_name || emp?.company_name || emp?.name || ''}`.toLowerCase()
      let score = 0
      for (const t of tokens) {
        if (!hay.includes(t)) return null
        if (String(s.job_number || '').toLowerCase().startsWith(t)) score += 10
        else if (String(s.project_name || '').toLowerCase().includes(t)) score += 5
        else score += 1
      }
      return { s, score }
    }).filter((x): x is { s: ReportShowRow; score: number } => x !== null).sort((a, b) => b.score - a.score).slice(0, 80).map((x) => x.s)
  }, [shows, hideTestJobs, testPrefix, employers, jobQuery])
  const effectiveContractId = overrideContractId || selectedShow?.rate_sheet_id || selectedShow?.contract_id || ''
  const activeContract = useMemo(() => contracts.find((c) => String(c.id) === String(effectiveContractId)), [contracts, effectiveContractId])

  useEffect(() => {
    if (!selectedShowId) return
    Promise.all([supabase.from('steward_time_entries').select('*').eq('show_id', selectedShowId), supabase.from('labor_calls').select('*').eq('show_id', selectedShowId)]).then(async ([te, lc]) => {
      setEntries((te.data || []) as ReportTimeEntryRow[])
      const lcRows = (lc.data || []) as ReportLaborCallRow[]
      const cIds = lcRows.map((x) => x.id)
      const { data: asgs } = cIds.length ? await supabase.from('call_assignments').select('*').in('call_id', cIds) : { data: [] }
      const asgRows = (asgs || []) as ReportCallAssignmentRow[]
      setRosterRows(lcRows.flatMap((call) => asgRows.filter((a) => a.call_id === call.id && !['DECLINED', 'PASSED', 'CANCELLED'].includes((a.status || '').toUpperCase())).map((a) => ({ callId: call.id, employee_id: a.employee_id, date: call.call_start ? new Date(call.call_start).toLocaleDateString('en-CA') : '', startTime: call.call_start ? new Date(call.call_start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '', posId: call.position_id, notes: call.call_instructions || '' }))))
    })
  }, [selectedShowId])

  useEffect(() => {
    let active = true
    if (!effectiveContractId) {
      void Promise.resolve().then(() => {
        if (active) {
          setLevelRates([])
          setPosOverrides([])
        }
      })
      return () => {
        active = false
      }
    }
    void Promise.all([
      supabase.from('contract_level_rates').select('*').eq('contract_id', effectiveContractId),
      supabase.from('rate_sheet_position_overrides').select('*').eq('rate_sheet_id', effectiveContractId),
    ]).then(([lr, ov]) => {
      if (!active) return
      setLevelRates((lr.data || []) as ReportLevelRateRow[])
      setPosOverrides((ov.data || []) as ReportPosOverrideRow[])
    })
    return () => {
      active = false
    }
  }, [effectiveContractId])

  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const pct = (v: unknown) => { const n = Number(v || 0); return n > 1 ? n / 100 : n }

  const hdrMult = Number(org?.hdr_multiplier || 2.5)
  const activeCustomBenefits: CustomBenefitDefinition[] = useMemo(() => {
    const sheetFunds = Array.isArray(activeContract?.custom_benefits) ? activeContract.custom_benefits : []
    if (sheetFunds.length > 0) return sheetFunds
    return Array.isArray(org?.default_custom_benefits) ? org.default_custom_benefits : []
  }, [activeContract, org])

  const computedRows = useMemo(() => {
    return entries
      .filter((e) => (!dateFrom || String(e.date_worked) >= dateFrom) && (!dateTo || String(e.date_worked) <= dateTo))
      .map((e) => {
        const pid = Number(e.position_id || 0); const p = posMap.get(pid); const ov = posOverrides.find((o) => Number(o.position_id) === pid)
        const lvl = effectiveContractId ? Number(ov?.override_level || p?.level_number || e.level_number || 1) : Number(e.level_number || 1)
        const lr = levelRates.find((r) => Number(r.level_number ?? r.level) === lvl)
        const base = effectiveContractId ? (ov?.override_hourly_rate != null ? Number(ov.override_hourly_rate) : Number(lr?.base_pay_rate ?? lr?.base_rate ?? e.base_rate ?? 0)) : Number(e.base_rate || 0)
        const showRate = effectiveContractId ? Number(lr?.show_call_rate ?? lr?.sho_rate ?? e.show_call_rate ?? 0) : Number(e.show_call_rate || 0)
        const sub = (Number(e.st_hours || 0) * base) + (Number(e.ot_hours || 0) * base * 1.5) + (Number(e.dt_hours || 0) * base * 2) + (Number(e.hdr_hours || 0) * base * hdrMult) + (Number(e.mp_hours || 0) * base) + (Number(e.num_show_calls || 0) * showRate) + (Number(e.num_ext_shows || 0) * base * 1.5) + (Number(e.sp_sho1_hours || 0) * Number(e.sp_sho1_rate || 0)) + (Number(e.sp_sho2_hours || 0) * Number(e.sp_sho2_rate || 0)) + (Number(e.special_rate_hours || 0) * Number(e.special_rate || 0)) + (Number(e.special_rate2_hours || 0) * Number(e.special_rate2 || 0)) + (Number(e.ta_rate1_hours || 0) * Number(e.ta_rate1 || 0)) + Number(e.ta_rate_spec || 0)
        const vac = sub * pct(activeContract?.vac_plan_rate); const gross = sub + vac
        const customRes = calculateCustomBenefits(
          {
            cRate: base,
            stHours: Number(e.st_hours || 0),
            otHours: Number(e.ot_hours || 0),
            dtHours: Number(e.dt_hours || 0),
            hdtHours: Number(e.hdr_hours || 0),
            numShowCalls: Number(e.num_show_calls || 0),
          },
          gross,
          activeCustomBenefits
        )
        const w = crewMap.get(String(e.employee_id))
        return { ...e, w, posTitle: p?.position_title || 'Archived', lvl, base, showRate, sub, vac, gross, flex: gross * pct(activeContract?.flex_plan_rate), ret: gross * pct(activeContract?.ret_plan_rate), training: gross * pct(activeContract?.training_fund_rate), dues: gross * pct(activeContract?.dues_rate), customTotal: customRes.total, customItems: customRes.items }
      })
      .sort((a, b) => (a.w?.last_name || '').localeCompare(b.w?.last_name || '') || (a.w?.first_name || '').localeCompare(b.w?.first_name || '') || String(a.date_worked).localeCompare(String(b.date_worked)))
  }, [entries, dateFrom, dateTo, posMap, posOverrides, levelRates, effectiveContractId, activeContract, activeCustomBenefits, crewMap, hdrMult])
  const fmtSsn = (w?: WorkerPrintInfo | ReportCrewRow | null) =>
    formatMaskedSsn(extractRawSsn(w), {
      canViewFullSsn: canRevealFullSsn,
      showFull: showFullSsn,
      maskDefault: org?.ssn_mask_default !== false,
    })
  const totals = computedRows.reduce((a, r) => ({ vac: a.vac + r.vac, sub: a.sub + r.sub, gross: a.gross + r.gross, flex: a.flex + r.flex, ret: a.ret + r.ret, training: a.training + r.training, dues: a.dues + r.dues, customTotal: a.customTotal + (r.customTotal || 0) }), { vac: 0, sub: 0, gross: 0, flex: 0, ret: 0, training: 0, dues: 0, customTotal: 0 })
  const hasCustomFunds = activeCustomBenefits.some((b) => b.active !== false && Number(b.rate || 0) > 0)

  function exportEmpCsv() {
    const hdr = ['Job#', 'Show', 'Date', 'Sen#', 'Employee', 'SSN', 'Position', 'Lvl', 'Start', 'End', 'Rate', 'ST', 'OT', 'DT', 'Meals', 'HDR', 'MP', 'Sho#', 'Sho$', 'Vac', 'SubTot', 'Gross', 'Flex', '401k', 'Dues', ...(hasCustomFunds ? ['CustomFunds'] : [])]
    const rows = computedRows.map((r) => [selectedShow?.job_number || '', `"${selectedShow?.project_name || ''}"`, r.date_worked, r.w?.sen_number || '', `"${r.w?.last_name || ''}, ${r.w?.first_name || ''}"`, fmtSsn(r.w), `"${r.posTitle}"`, r.lvl, r.start_time || '', r.end_time || '', r.base.toFixed(2), r.st_hours || 0, r.ot_hours || 0, r.dt_hours || 0, r.meals != null && r.meals !== '' ? r.meals : '', r.hdr_hours || 0, r.mp_hours || 0, r.num_show_calls || 0, r.showRate.toFixed(2), r.vac.toFixed(2), r.sub.toFixed(2), r.gross.toFixed(2), r.flex.toFixed(2), r.ret.toFixed(2), r.dues.toFixed(2), ...(hasCustomFunds ? [(r.customTotal || 0).toFixed(2)] : [])].join(','))
    const blob = new Blob([[hdr.join(','), ...rows].join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Employee_Report_${selectedShow?.job_number || selectedShowId}.csv`; a.click()
  }

  return (
    <div className="space-y-4 text-xs text-white">
      {(userPerms.isAdmin || userPerms.role === 'STEWARD' || userPerms.isCommitteeMember) && (
        <ContractRenewalRadarWidget className="print:hidden mb-2" />
      )}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6 print:hidden">
        {REPORT_TILES.map((t) => (
          <button key={t.id} type="button" onClick={() => setActiveTile(t.id)} className={`rounded-lg border p-2.5 text-left transition ${activeTile === t.id ? 'border-amber-400 bg-amber-500/15' : 'border-slate-800 bg-[#1E293B] hover:border-slate-700'}`}>
            <div className="font-bold text-amber-300">{t.title}</div>
            <div className="mt-0.5 text-[11px] text-slate-400">{t.desc}</div>
          </button>
        ))}
      </div>

      {activeTile === 'shift_count' ? (
        <TechShiftCountReport crew={crew} orgSettings={org} />
      ) : activeTile === 'abi_quick_entry' ? (
        <AbiQuickEntryReport />
      ) : activeTile === 'employer_venue_summary' ? (
        <EmployerVenueSummaryReport />
      ) : activeTile !== 'emp_export' ? (
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-8 text-center space-y-3">
          <h3 className="text-base font-bold text-amber-300">
            {REPORT_TILES.find((t) => t.id === activeTile)?.title}
          </h3>
          <p className="text-slate-300 max-w-md mx-auto">
            This specialized report module is available in the NPware Pro reporting suite. Select <strong>Employee Export &amp; ABI Quick-Entry</strong> or <strong>Technician Shift Count &amp; Hours</strong> above to view live data and exports.
          </p>
          <button
            type="button"
            onClick={() => setActiveTile('emp_export')}
            className="rounded bg-amber-500 px-4 py-2 font-bold text-slate-950 hover:bg-amber-400"
          >
            Switch to Employee Export
          </button>
        </div>
      ) : (
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
                          <div className="relative min-w-[340px]">
                <input type="text" value={jobOpen ? jobQuery : (selectedShow ? `${selectedShow.start_date || ''} • ${selectedShow.project_name}${selectedShow.job_number ? ` (#${selectedShow.job_number})` : ''}` : 'Search job #, show name, employer, or date...')} onFocus={() => { setJobOpen(true); setJobQuery(''); setJobHi(0) }} onBlur={() => setTimeout(() => setJobOpen(false), 180)} onChange={(e) => { setJobQuery(e.target.value); setJobOpen(true); setJobHi(0) }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setJobHi((h) => Math.min(h + 1, Math.max(0, filteredShows.length - 1))) } else if (e.key === 'ArrowUp') { e.preventDefault(); setJobHi((h) => Math.max(0, h - 1)) } else if (e.key === 'Enter' && filteredShows[jobHi]) { e.preventDefault(); setSelectedShowId(String(filteredShows[jobHi].id)); setOverrideContractId(''); setJobOpen(false) } else if (e.key === 'Escape') setJobOpen(false) }} placeholder="Type Job #, Show (e.g. OCP), Employer, or Date..." className="w-full rounded border border-cyan-500/60 bg-slate-900 px-2.5 py-1.5 font-bold text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none" />
                {jobOpen && (
                  <div className="absolute left-0 top-full z-50 mt-1 max-h-72 w-[480px] overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 shadow-2xl">
                    {filteredShows.length === 0 ? <div className="p-3 text-slate-400">No matching shows found.</div> : filteredShows.map((s, idx) => {
                      const emp = employers.find((e) => String(e.id) === String(s.employer_id))
                      return (<button key={s.id} type="button" onMouseDown={() => { setSelectedShowId(String(s.id)); setOverrideContractId(''); setJobOpen(false) }} className={`flex w-full items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2 text-left ${idx === jobHi ? 'bg-cyan-950/90 text-white' : String(s.id) === String(selectedShowId) ? 'bg-slate-900 text-cyan-200' : 'text-slate-200 hover:bg-slate-900'}`}>
                        <div><div className="flex items-center gap-1.5 font-bold">{matchesTestJobForCleanup(String(s.project_name || ''), testPrefix) && <span className="rounded bg-amber-400 px-1 py-0.2 font-mono text-[9px] font-black uppercase text-slate-950">TEST</span>}<span>{s.project_name}</span> {s.job_number && <span className="font-mono text-amber-300">#{s.job_number}</span>}</div><div className="text-[10px] text-slate-400">{emp?.legal_name || emp?.company_name || emp?.name || 'No Employer'}</div></div>
                        <span className="shrink-0 font-mono text-[11px] text-cyan-300">{s.start_date || ''}</span>
                      </button>)
                    })}
                  </div>
                )}
              </div>
            {selectedShowIsTest && (
              <span className="rounded bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950">
                TEST SHOW
              </span>
            )}
            <label className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 font-semibold transition ${hideTestJobs ? 'border-amber-400 bg-amber-950/60 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50'}`}>
              <input type="checkbox" checked={hideTestJobs} onChange={(e) => setHideTestJobs(e.target.checked)} className="accent-amber-400" />
              <span>Hide Test Jobs{testShowsCount > 0 ? ` (${testShowsCount})` : ''}</span>
            </label>
            <label className="flex items-center gap-1.5 rounded border border-cyan-500/50 bg-cyan-950/30 px-2.5 py-1 text-cyan-200 font-bold">
              Rate Sheet Override:
              <select value={overrideContractId} onChange={(e) => setOverrideContractId(e.target.value)} className="rounded bg-slate-900 px-2 py-0.5 text-cyan-200">
                <option value="">Show Default Rate Sheet</option>
                {contracts.map((c) => <option key={c.id} value={c.id}>{c.contract_name || c.name}</option>)}
              </select>
            </label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 [color-scheme:dark]" />
            <span className="text-slate-400">&rarr;</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 [color-scheme:dark]" />
          </div>
          <div className="flex items-center gap-2">
            {canRevealFullSsn ? (
              <button
                type="button"
                onClick={() => {
                  const next = !showFullSsn
                  setShowFullSsn(next)
                  void supabase.from('security_audit_logs').insert({
                    actor_crew_id: userPerms.crewId || null,
                    target_crew_id: null,
                    action: next ? 'REPORT_FULL_SSN_REVEALED' : 'REPORT_FULL_SSN_MASKED',
                    details: { show_id: selectedShowId || null, show_name: selectedShow?.project_name || null },
                  })
                }}
                className={`rounded border px-2.5 py-1 font-bold ${showFullSsn ? 'border-rose-500 bg-rose-950/60 text-rose-200' : 'border-slate-700 bg-slate-900 text-slate-300'}`}
              >
                {showFullSsn ? 'Full SSN Visible' : 'SSN Masked (L4)'}
              </button>
            ) : (
              <span className="rounded border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                SSN Masked (L4)
              </span>
            )}
            <button type="button" onClick={exportEmpCsv} className="rounded bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500">Export CSV</button>
          </div>
        </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5 print:hidden">
          <span className="font-bold text-amber-300">PDF / Print Reports:</span>
          <button type="button" onClick={() => setPrintReport(printReport === 'cover' ? '' : 'cover')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'cover' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>1. Employer Cover Sheet</button>
          <button type="button" onClick={() => setPrintReport(printReport === 'contrib' ? '' : 'contrib')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'contrib' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>2. Contribution Work Sheet</button>
          <button type="button" onClick={() => setPrintReport(printReport === 'tearoffs' ? '' : 'tearoffs')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'tearoffs' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>3. Tech Time Tear-Offs</button>
          <button type="button" onClick={() => setPrintReport(printReport === 'signin_name' ? '' : 'signin_name')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'signin_name' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>4a. Sign-In (By Name)</button>
          <button type="button" onClick={() => setPrintReport(printReport === 'signin_time' ? '' : 'signin_time')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'signin_time' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>4b. Sign-In (By Time)</button>
          <button type="button" onClick={() => setPrintReport(printReport === 'dept' ? '' : 'dept')} className={`rounded border px-2.5 py-1 font-bold ${printReport === 'dept' ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>5. Dept Head Sheet</button>
          {printReport === 'tearoffs' && (
            <>
              <select value={singleTechId} onChange={(e) => setSingleTechId(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200"><option value="">ALL Techs Tear-Offs</option>{Array.from(new Map(computedRows.filter((r): r is typeof r & { w: ReportCrewRow } => Boolean(r.w)).map((r) => [String(r.employee_id), r.w])).values()).map((w) => <option key={w.id} value={w.id}>{w.last_name}, {w.first_name}</option>)}</select>
              <label className="flex items-center gap-1 text-cyan-200"><input type="checkbox" checked={empHeaderMode} onChange={(e) => setEmpHeaderMode(e.target.checked)} /> Employer Header</label>
            </>
          )}
          {printReport && (
            <div className="ml-auto flex items-center gap-2">
              <a
                href={`/api/reports/steward-packet/pdf?showId=${selectedShowId}&type=${printReport === 'cover' ? 'cover' : printReport === 'contrib' ? 'benefits' : printReport === 'tearoffs' ? 'hours' : 'packet'}${canRevealFullSsn && showFullSsn ? '&reveal_ssn=true' : ''}${singleTechId ? `&single_emp_id=${singleTechId}` : ''}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded bg-rose-600 px-3 py-1 font-bold text-white shadow hover:bg-rose-500 transition"
                title="Download real binary PDF"
              >
                Download PDF
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded bg-cyan-600 px-3 py-1 font-bold text-white shadow hover:bg-cyan-500"
              >
                Print / Save PDF
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto rounded border border-slate-800 print:hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr><th className="p-2">ABI</th><th className="p-2">Employee (A–Z)</th><th className="p-2">SSN</th><th className="p-2">Date</th><th className="p-2">Position</th><th className="p-2 text-cyan-300">Start</th><th className="p-2 text-cyan-300">End</th><th className="p-2">Rate</th><th className="p-2">ST</th><th className="p-2">OT</th><th className="p-2">DT</th><th title="Number of Meals" className="p-2 text-sky-300">Meals</th><th className="p-2">MP</th><th className="p-2">Sho#</th><th className="bg-cyan-950/80 p-2 text-cyan-200 font-extrabold">Vac</th><th className="p-2">SubTot</th><th className="p-2">Gross</th><th className="p-2">Flex</th><th className="p-2">401k</th><th className="p-2">Dues</th>{hasCustomFunds && <th className="p-2 text-cyan-300">Custom Funds</th>}</tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-[#0F172A]">
              {computedRows.map((r) => {
                const done = abiDone.has(String(r.id))
                return (
                  <tr key={r.id} className={done ? 'opacity-45' : ''}>
                    <td className="p-2"><input type="checkbox" checked={done} onChange={() => { const n = new Set(abiDone); if (done) n.delete(String(r.id)); else n.add(String(r.id)); setAbiDone(n) }} /></td>
                    <td className="p-2 font-bold text-white">{r.w ? `${r.w.last_name}, ${r.w.first_name}` : 'Tech'} <span className="font-mono text-[10px] text-amber-400">#{r.w?.sen_number ?? '?'}</span></td>
                    <td className="p-2 font-mono">{fmtSsn(r.w)}</td><td className="p-2 font-mono">{r.date_worked}</td><td className="p-2 text-cyan-200">{r.posTitle} (L{r.lvl})</td>
                    <td className="p-2 font-mono text-cyan-200">{r.start_time || ''}</td><td className="p-2 font-mono text-cyan-200">{r.end_time || ''}</td><td className="p-2 font-mono text-emerald-300">${r.base.toFixed(2)}</td><td className="p-2 font-mono">{r.st_hours || 0}</td><td className="p-2 font-mono">{r.ot_hours || 0}</td><td className="p-2 font-mono">{r.dt_hours || 0}</td><td className="p-2 font-mono text-sky-300">{r.meals != null && r.meals !== '' ? r.meals : ''}</td><td className="p-2 font-mono text-amber-300">{r.mp_hours || 0}</td><td className="p-2 font-mono">{r.num_show_calls || 0}</td>
                    <td className="bg-cyan-950/35 p-2 font-mono font-extrabold text-cyan-200">${r.vac.toFixed(2)}</td><td className="p-2 font-mono">${r.sub.toFixed(2)}</td><td className="p-2 font-mono font-bold text-amber-300">${r.gross.toFixed(2)}</td><td className="p-2 font-mono">${r.flex.toFixed(2)}</td><td className="p-2 font-mono">${r.ret.toFixed(2)}</td><td className="p-2 font-mono">${r.dues.toFixed(2)}</td>{hasCustomFunds && <td className="p-2 font-mono text-cyan-300">${(r.customTotal || 0).toFixed(2)}</td>}
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="bg-slate-900 font-mono font-bold text-emerald-300"><tr><td colSpan={14} className="p-2 text-right text-slate-300">TOTALS:</td><td className="bg-cyan-950/70 p-2 font-extrabold text-cyan-200">${totals.vac.toFixed(2)}</td><td className="p-2">${totals.sub.toFixed(2)}</td><td className="p-2 text-amber-300">${totals.gross.toFixed(2)}</td><td className="p-2">${totals.flex.toFixed(2)}</td><td className="p-2">${totals.ret.toFixed(2)}</td><td className="p-2">${totals.dues.toFixed(2)}</td>{hasCustomFunds && <td className="p-2 text-cyan-300">${totals.customTotal.toFixed(2)}</td>}</tr></tfoot>
          </table>
        </div>
      </div>
      )}
      {printReport && (() => {
        const empObj = employers.find((x) => String(x.id) === String(selectedShow?.employer_id))
        const payObj = employers.find((x) => String(x.id) === String(selectedShow?.payroll_company_id)) || empObj
        const venObj = venues.find((x) => String(x.id) === String(selectedShow?.venue_id))
        const hydratedRoster = rosterRows.map((r) => ({ ...r, w: crewMap.get(String(r.employee_id)), posTitle: posMap.get(Number(r.posId))?.position_title || '' }))
        return (
          <div className="rounded-lg border-2 border-amber-400 bg-white p-2 shadow-2xl">
            <style>{`@media print { body * { visibility: hidden; } #np-print-area, #np-print-area * { visibility: visible; } #np-print-area { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
            <div id="np-print-area">
              {printReport === 'cover' && <CoverSheetPrint org={org} show={selectedShow} employer={empObj} payrollCo={payObj} venue={venObj} rateSheet={activeContract} totals={totals} />}
              {printReport === 'contrib' && <ContributionSheetPrint org={org} show={selectedShow} employer={empObj} payrollCo={payObj} venue={venObj} rows={computedRows} totals={totals} fmtSsn={fmtSsn} />}
              {printReport === 'tearoffs' && <TechTearOffsPrint org={org} show={selectedShow} employer={empObj} payrollCo={payObj} venue={venObj} rows={computedRows} singleEmpId={singleTechId} employerMode={empHeaderMode} />}
              {printReport === 'signin_name' && <SignInSheetPrint org={org} show={selectedShow} venue={venObj} rosterRows={hydratedRoster} sortMode="NAME" />}
              {printReport === 'signin_time' && <SignInSheetPrint org={org} show={selectedShow} venue={venObj} rosterRows={hydratedRoster} sortMode="TIME" />}
              {printReport === 'dept' && <DeptHeadSheetPrint show={selectedShow} venue={venObj} rosterRows={hydratedRoster} />}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
