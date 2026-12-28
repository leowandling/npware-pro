'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Download, RefreshCw, Search, ShieldAlert, Users, CheckSquare, Square } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'
import { calculateCustomBenefits, type CustomBenefitDefinition } from '@/lib/payrollMath'
import {
  hydratePayrollPeriods,
  getActivePayrollPeriod,
  isDateInPayrollPeriod,
  buildAbiBatchCsv,
  type PayrollPeriodBlock,
} from '@/lib/abiQuickEntry'
import { gridCellProps, handleTableArrowKey } from '@/lib/tableNav'
import { useUserPermissions } from '@/lib/useUserRole'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const ABI_CHECKED_EVENT = 'npware-abi-checked-change'

function readCheckedRaw(storageKey: string): string {
  if (typeof window === 'undefined') return '[]'
  try {
    return window.localStorage.getItem(storageKey) || '[]'
  } catch {
    return '[]'
  }
}

interface ShowRow {
  id: string
  project_name?: string | null
  job_number?: string | null
  start_date?: string | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  payroll_periods?: unknown
  pay_start_1?: string | null
  pay_end_1?: string | null
  event_id_p1?: string | null
  pay_start_2?: string | null
  pay_end_2?: string | null
  event_id_p2?: string | null
}

interface TimeEntryRow {
  id: string
  employee_id?: string | number | null
  position_id?: number | string | null
  archived_position_title?: string | null
  date_worked?: string | null
  start_time?: string | null
  end_time?: string | null
  level_number?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  hdr_hours?: number | null
  mp_hours?: number | null
  meals?: number | string | null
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

interface ContractRow {
  id: string | number
  contract_name?: string | null
  name?: string | null
  vac_plan_rate?: number | null
  flex_plan_rate?: number | null
  ret_plan_rate?: number | null
  training_fund_rate?: number | null
  dues_rate?: number | null
  custom_benefits?: CustomBenefitDefinition[] | null
}

interface LevelRateRow {
  contract_id?: string | number | null
  level_number?: number | null
  level?: number | null
  base_pay_rate?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  sho_rate?: number | null
}

interface PosOverrideRow {
  rate_sheet_id?: string | number | null
  position_id?: number | string | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

interface PositionRow {
  id: number
  position_title?: string | null
  level_number?: number | null
}

interface CrewRow {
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

export function AbiQuickEntryReport() {
  const userPerms = useUserPermissions(supabase)
  const canRevealFullSsn = userPerms.canViewFullSsn

  const [shows, setShows] = useState<ShowRow[]>([])
  const [selectedShowId, setSelectedShowId] = useState<string>('')
  const [contracts, setContracts] = useState<ContractRow[]>([])
  const [levelRates, setLevelRates] = useState<LevelRateRow[]>([])
  const [posOverrides, setPosOverrides] = useState<PosOverrideRow[]>([])
  const [positions, setPositions] = useState<PositionRow[]>([])
  const [crew, setCrew] = useState<CrewRow[]>([])
  const [entries, setEntries] = useState<TimeEntryRow[]>([])
  const [loading, setLoading] = useState(false)

  // Filters
  const [periodChoice, setPeriodChoice] = useState<'ALL' | '1' | '2'>('ALL')
  const [showFullSsn, setShowFullSsn] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [hideEntered, setHideEntered] = useState(false)

  // Load initial shows, contracts, positions, crew
  useEffect(() => {
    let active = true
    ;(async () => {
      setLoading(true)
      const [shRes, ctRes, posRes, crw] = await Promise.all([
        supabase.from('shows').select('*').order('start_date', { ascending: false }).limit(100),
        supabase.from('contracts').select('*').order('contract_name'),
        supabase.from('positions').select('id, position_title, level_number'),
        fetchAllCrew<CrewRow>(supabase),
      ])
      if (!active) return
      const shList = (shRes.data || []) as ShowRow[]
      setShows(shList)
      if (shList.length > 0 && !selectedShowId) {
        setSelectedShowId(String(shList[0].id))
      }
      setContracts((ctRes.data || []) as ContractRow[])
      setPositions((posRes.data || []) as PositionRow[])
      setCrew(crw || [])
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [])

  const selectedShow = useMemo(
    () => shows.find((s) => String(s.id) === String(selectedShowId)),
    [shows, selectedShowId]
  )

  const payrollPeriods = useMemo(() => hydratePayrollPeriods(selectedShow), [selectedShow])

  const activePeriod: PayrollPeriodBlock | null = useMemo(() => {
    if (periodChoice === '1') return payrollPeriods[0] || null
    if (periodChoice === '2') return payrollPeriods[1] || null
    return null // ALL
  }, [periodChoice, payrollPeriods])

  // Load entries when show changes
  useEffect(() => {
    if (!selectedShowId) {
      setEntries([])
      return
    }
    let active = true
    ;(async () => {
      setLoading(true)
      const { data } = await supabase
        .from('steward_time_entries')
        .select('*')
        .eq('show_id', selectedShowId)
      if (!active) return
      setEntries((data || []) as TimeEntryRow[])
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [selectedShowId])

  const effectiveContractId = selectedShow?.rate_sheet_id || selectedShow?.contract_id || ''
  const activeContract = useMemo(
    () => contracts.find((c) => String(c.id) === String(effectiveContractId)),
    [contracts, effectiveContractId]
  )

  // Load level rates & overrides
  useEffect(() => {
    let active = true
    if (!effectiveContractId) {
      setLevelRates([])
      setPosOverrides([])
      return
    }
    Promise.all([
      supabase.from('contract_level_rates').select('*').eq('contract_id', effectiveContractId),
      supabase.from('rate_sheet_position_overrides').select('*').eq('rate_sheet_id', effectiveContractId),
    ]).then(([lr, ov]) => {
      if (!active) return
      setLevelRates((lr.data || []) as LevelRateRow[])
      setPosOverrides((ov.data || []) as PosOverrideRow[])
    })
    return () => {
      active = false
    }
  }, [effectiveContractId])

  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const pct = (v: unknown) => {
    const n = Number(v || 0)
    return n > 1 ? n / 100 : n
  }

  // LocalStorage storageKey for Entered checkboxes
  const storageKey = `np_abi_report_${selectedShowId || 'none'}_${periodChoice}`
  const checkedRaw = useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('storage', onStoreChange)
      window.addEventListener(ABI_CHECKED_EVENT, onStoreChange)
      return () => {
        window.removeEventListener('storage', onStoreChange)
        window.removeEventListener(ABI_CHECKED_EVENT, onStoreChange)
      }
    },
    () => readCheckedRaw(storageKey),
    () => '[]'
  )

  const checkedIds = useMemo(() => {
    try {
      const parsed = JSON.parse(checkedRaw)
      if (Array.isArray(parsed)) return new Set(parsed.map(String))
    } catch {}
    return new Set<string>()
  }, [checkedRaw])

  const persistChecked = (next: Set<string>) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(Array.from(next)))
      window.dispatchEvent(new Event(ABI_CHECKED_EVENT))
    } catch {}
  }

  const toggleChecked = (empId: string) => {
    const next = new Set(checkedIds)
    if (next.has(empId)) next.delete(empId)
    else next.add(empId)
    persistChecked(next)
  }

  // Filter and aggregate entries into A-Z rows
  const aggregatedRows = useMemo(() => {
    const periodFiltered = entries.filter((e) =>
      isDateInPayrollPeriod(e.date_worked, activePeriod)
    )

    const byEmp = new Map<
      string,
      {
        employeeId: string
        lastName: string
        firstName: string
        senNumber: string
        maskedSsn: string
        positions: Set<string>
        levels: Set<number>
        rates: Set<string>
        shiftCount: number
        stHours: number
        otHours: number
        dtHours: number
        hdrHours: number
        mpHours: number
        showCalls: number
        subTotal: number
        vac: number
        gross: number
        flex: number
        ret401k: number
        dues: number
      }
    >()

    for (const e of periodFiltered) {
      if (!e?.employee_id) continue
      const empId = String(e.employee_id)
      const w = crewMap.get(empId)
      const pid = Number(e.position_id || 0)
      const p = posMap.get(pid)
      const ov = posOverrides.find((o) => Number(o.position_id) === pid)
      const lvl = effectiveContractId
        ? Number(ov?.override_level || p?.level_number || e.level_number || 1)
        : Number(e.level_number || 1)
      const lr = levelRates.find((r) => Number(r.level_number ?? r.level) === lvl)
      const base = effectiveContractId
        ? ov?.override_hourly_rate != null
          ? Number(ov.override_hourly_rate)
          : Number(lr?.base_pay_rate ?? lr?.base_rate ?? e.base_rate ?? 0)
        : Number(e.base_rate || 0)
      const showRate = effectiveContractId
        ? Number(lr?.show_call_rate ?? lr?.sho_rate ?? e.show_call_rate ?? 0)
        : Number(e.show_call_rate || 0)

      const st = Number(e.st_hours || 0)
      const ot = Number(e.ot_hours || 0)
      const dt = Number(e.dt_hours || 0)
      const hdr = Number(e.hdr_hours || 0)
      const mp = Number(e.mp_hours || 0)
      const showCalls = Number(e.num_show_calls || 0)
      const extShows = Number(e.num_ext_shows || 0)

      const sub =
        st * base +
        ot * base * 1.5 +
        dt * base * 2 +
        hdr * base * 2.5 +
        mp * base +
        showCalls * showRate +
        extShows * base * 1.5 +
        Number(e.sp_sho1_hours || 0) * Number(e.sp_sho1_rate || 0) +
        Number(e.sp_sho2_hours || 0) * Number(e.sp_sho2_rate || 0) +
        Number(e.special_rate_hours || 0) * Number(e.special_rate || 0) +
        Number(e.special_rate2_hours || 0) * Number(e.special_rate2 || 0) +
        Number(e.ta_rate1_hours || 0) * Number(e.ta_rate1 || 0) +
        Number(e.ta_rate_spec || 0)

      const vac = sub * pct(activeContract?.vac_plan_rate)
      const gross = sub + vac
      const flex = gross * pct(activeContract?.flex_plan_rate)
      const ret = gross * pct(activeContract?.ret_plan_rate)
      const dues = gross * pct(activeContract?.dues_rate)

      const posTitle = p?.position_title || e.archived_position_title || 'Stagehand'

      let acc = byEmp.get(empId)
      if (!acc) {
        const lastName = String(w?.last_name || '').trim()
        const firstName = String(w?.first_name || '').trim()
        const rawSsn = extractRawSsn(w)
        const ssnDisplay = formatMaskedSsn(rawSsn, {
          canViewFullSsn: canRevealFullSsn,
          showFull: showFullSsn,
          maskDefault: true,
        })

        acc = {
          employeeId: empId,
          lastName,
          firstName,
          senNumber: w?.sen_number != null ? String(w.sen_number) : '',
          maskedSsn: ssnDisplay,
          positions: new Set<string>(),
          levels: new Set<number>(),
          rates: new Set<string>(),
          shiftCount: 0,
          stHours: 0,
          otHours: 0,
          dtHours: 0,
          hdrHours: 0,
          mpHours: 0,
          showCalls: 0,
          subTotal: 0,
          vac: 0,
          gross: 0,
          flex: 0,
          ret401k: 0,
          dues: 0,
        }
        byEmp.set(empId, acc)
      }

      acc.shiftCount += 1
      acc.positions.add(posTitle)
      acc.levels.add(lvl)
      acc.rates.add(base.toFixed(2))
      acc.stHours += st
      acc.otHours += ot
      acc.dtHours += dt
      acc.hdrHours += hdr
      acc.mpHours += mp
      acc.showCalls += showCalls
      acc.subTotal += sub
      acc.vac += vac
      acc.gross += gross
      acc.flex += flex
      acc.ret401k += ret
      acc.dues += dues
    }

    return Array.from(byEmp.values())
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, undefined, { sensitivity: 'base' }) ||
          a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' })
      )
      .map((acc) => {
        const posArr = Array.from(acc.positions)
        const rateArr = Array.from(acc.rates)
        const levelArr = Array.from(acc.levels)
        return {
          ...acc,
          displayName:
            acc.lastName || acc.firstName
              ? `${acc.lastName}, ${acc.firstName}`.replace(/^,\s*|,\s*$/g, '')
              : acc.employeeId.slice(0, 8),
          positionsLabel: posArr.length <= 2 ? posArr.join(' / ') : `${posArr[0]} +${posArr.length - 1}`,
          levelLabel: levelArr.length === 1 ? `L${levelArr[0]}` : `L${levelArr[0]}..`,
          rateLabel: rateArr.length === 1 ? `$${rateArr[0]}` : `Multi`,
        }
      })
  }, [
    entries,
    activePeriod,
    crewMap,
    posMap,
    posOverrides,
    effectiveContractId,
    levelRates,
    activeContract,
    canRevealFullSsn,
    showFullSsn,
  ])

  // Search & Entered filter
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return aggregatedRows.filter((r) => {
      if (hideEntered && checkedIds.has(r.employeeId)) return false
      if (!q) return true
      const hay = `${r.displayName} ${r.senNumber} ${r.maskedSsn} ${r.positionsLabel}`.toLowerCase()
      return hay.includes(q)
    })
  }, [aggregatedRows, searchQuery, hideEntered, checkedIds])

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        st: acc.st + r.stHours,
        ot: acc.ot + r.otHours,
        dt: acc.dt + r.dtHours,
        hdr: acc.hdr + r.hdrHours,
        mp: acc.mp + r.mpHours,
        sho: acc.sho + r.showCalls,
        sub: acc.sub + r.subTotal,
        vac: acc.vac + r.vac,
        gross: acc.gross + r.gross,
        flex: acc.flex + r.flex,
        ret: acc.ret + r.ret401k,
        dues: acc.dues + r.dues,
      }),
      { st: 0, ot: 0, dt: 0, hdr: 0, mp: 0, sho: 0, sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, dues: 0 }
    )
  }, [filteredRows])

  const enteredCount = filteredRows.filter((r) => checkedIds.has(r.employeeId)).length

  const handleExportCsv = () => {
    if (!selectedShow) return
    const csvRows = filteredRows.map((r) => [
      selectedShow.job_number || '',
      `"${selectedShow.project_name || ''}"`,
      periodChoice === 'ALL' ? 'All Dates' : `Payroll ${periodChoice}`,
      r.senNumber,
      `"${r.lastName}"`,
      `"${r.firstName}"`,
      r.maskedSsn,
      r.levelLabel,
      r.rateLabel,
      r.stHours,
      r.otHours,
      r.dtHours,
      r.hdrHours,
      r.mpHours,
      r.showCalls,
      r.subTotal.toFixed(2),
      r.vac.toFixed(2),
      r.gross.toFixed(2),
      r.flex.toFixed(2),
      r.ret401k.toFixed(2),
      r.dues.toFixed(2),
    ])

    const header = [
      'Job#',
      'Show',
      'Period',
      'Sen#',
      'LastName',
      'FirstName',
      'SSN',
      'Level',
      'Rate',
      'ST',
      'OT',
      'DT',
      'HDT',
      'MissedMeal_MP',
      'ShowCalls',
      'SubTotal',
      'Vac',
      'Gross',
      'Flex',
      '401k',
      'Dues',
    ]

    const csvContent = [header.join(','), ...csvRows.map((row) => row.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `abi-batch-${selectedShow.job_number || selectedShow.id}-p${periodChoice.toLowerCase()}.csv`
    a.click()
  }

  const handleToggleSsn = () => {
    const next = !showFullSsn
    setShowFullSsn(next)
    void supabase.from('security_audit_logs').insert({
      actor_crew_id: userPerms.crewId || null,
      target_crew_id: null,
      action: next ? 'REPORT_FULL_SSN_REVEALED' : 'REPORT_FULL_SSN_MASKED',
      details: { report: 'ABI Quick-Entry Report', showId: selectedShowId, period: periodChoice },
    })
  }

  return (
    <div className="space-y-3.5 text-xs text-slate-100">
      {/* Controls Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-cyan-400" />
                <span>A–Z ABI Quick-Entry Screen Report</span>
              </h2>
              <span className="rounded-full border border-cyan-500/40 bg-cyan-950/80 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200">
                {filteredRows.length} technician{filteredRows.length === 1 ? '' : 's'}
              </span>
              <span
                className={`rounded px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  filteredRows.length > 0 && enteredCount === filteredRows.length
                    ? 'border border-emerald-500/60 bg-emerald-950/70 text-emerald-300'
                    : 'border border-amber-500/40 bg-amber-950/50 text-amber-200'
                }`}
              >
                {enteredCount} / {filteredRows.length} Entered
              </span>
              <HelpBubble
                title="A–Z ABI Quick-Entry Report"
                align="left"
                text="Streamlines ABI/ADP payroll entry. Rows are sorted strictly A–Z by Last Name, First Name. Check boxes as you key entries into ABI (persisted in browser storage). Use Up/Down arrows to step through rows."
              />
            </div>
            <p className="text-xs text-slate-400">
              Select a show and payroll period to aggregate shift hours, isolated missed meals (MP), Vacation pay, and fringe contributions for batch data entry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRevealFullSsn ? (
              <button
                type="button"
                onClick={handleToggleSsn}
                className={`rounded-lg border px-3 py-1.5 font-bold transition ${
                  showFullSsn
                    ? 'border-rose-500 bg-rose-950/70 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                }`}
              >
                {showFullSsn ? 'Full SSN Visible' : 'SSN Masked (L4)'}
              </button>
            ) : (
              <span className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-[11px] font-semibold text-slate-400">
                SSN Masked (L4)
              </span>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                if (!selectedShowId) return
                setLoading(true)
                supabase
                  .from('steward_time_entries')
                  .select('*')
                  .eq('show_id', selectedShowId)
                  .then(({ data }) => {
                    setEntries((data || []) as TimeEntryRow[])
                    setLoading(false)
                  })
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>1-Click ABI Batch CSV</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Show:</span>
            <select
              value={selectedShowId}
              onChange={(e) => setSelectedShowId(e.target.value)}
              className="rounded-lg border border-cyan-500/60 bg-slate-900 px-3 py-1.5 font-bold text-cyan-200 focus:border-amber-400 focus:outline-none"
            >
              {shows.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.start_date ? `${s.start_date} • ` : ''}
                  {s.project_name} {s.job_number ? `(#${s.job_number})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Payroll Period:</span>
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setPeriodChoice('ALL')}
                className={`rounded-md px-3 py-1 font-bold transition ${
                  periodChoice === 'ALL' ? 'bg-cyan-600 text-white shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                All Dates
              </button>
              <button
                type="button"
                onClick={() => setPeriodChoice('1')}
                className={`rounded-md px-3 py-1 font-bold transition ${
                  periodChoice === '1' ? 'bg-cyan-600 text-white shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                Payroll 1
                {payrollPeriods[0]?.start ? ` (${payrollPeriods[0].start})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setPeriodChoice('2')}
                className={`rounded-md px-3 py-1 font-bold transition ${
                  periodChoice === '2' ? 'bg-cyan-600 text-white shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                Payroll 2
                {payrollPeriods[1]?.start ? ` (${payrollPeriods[1].start})` : ''}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, Sen#, SSN..."
                className="w-56 rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={hideEntered}
                onChange={(e) => setHideEntered(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Hide Entered</span>
            </label>
            {enteredCount > 0 && (
              <button
                type="button"
                onClick={() => persistChecked(new Set())}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Reset Checks
              </button>
            )}
          </div>
        </div>
      </div>

      {/* A-Z Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0F172A] shadow-2xl">
        <table className="w-full text-left border-collapse">
          <thead className="bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="p-2.5 text-center w-16">Entered</th>
              <th className="p-2.5">Employee (A–Z)</th>
              <th className="p-2.5 font-mono">SSN</th>
              <th className="p-2.5 text-center">Level</th>
              <th className="p-2.5 text-center">Rate</th>
              <th className="p-2.5 text-center font-mono">ST</th>
              <th className="p-2.5 text-center font-mono">OT</th>
              <th className="p-2.5 text-center font-mono">DT</th>
              <th className="p-2.5 text-center font-mono">HDT</th>
              <th className="p-2.5 text-center font-mono text-amber-300" title="Missed Meal Hours (M_P_Hrs / MP_TOT)">
                Missed Meal
              </th>
              <th className="p-2.5 text-center font-mono">Show Calls</th>
              <th className="p-2.5 text-right font-mono">SubTotal</th>
              <th className="bg-cyan-950/60 p-2.5 text-right font-mono text-cyan-200">Vac</th>
              <th className="p-2.5 text-right font-mono text-amber-300">Gross</th>
              <th className="p-2.5 text-right font-mono">Flex</th>
              <th className="p-2.5 text-right font-mono">401k</th>
              <th className="p-2.5 text-right font-mono">Dues</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 bg-[#0F172A]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={17} className="p-8 text-center text-slate-400">
                  {loading ? 'Loading steward time entries...' : 'No crew time entries found for this show and payroll period.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((r, rowIdx) => {
                const isEntered = checkedIds.has(r.employeeId)
                return (
                  <tr
                    key={r.employeeId}
                    className={`transition hover:bg-slate-800/60 ${isEntered ? 'opacity-45 bg-slate-900/40' : ''}`}
                  >
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        {...gridCellProps('abi-rep', rowIdx, 0)}
                        onClick={() => toggleChecked(r.employeeId)}
                        className="inline-flex items-center justify-center p-1 text-cyan-400 hover:text-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-400 rounded"
                        title={isEntered ? 'Mark as Not Entered' : 'Mark as Entered'}
                      >
                        {isEntered ? <CheckSquare className="h-4 w-4 text-emerald-400" /> : <Square className="h-4 w-4 text-slate-500" />}
                      </button>
                    </td>
                    <td className="p-2 font-bold text-white">
                      {r.displayName}
                      {r.senNumber ? <span className="ml-1.5 font-mono text-[10px] text-amber-400">#{r.senNumber}</span> : ''}
                      <div className="text-[10px] text-slate-400 font-normal">{r.positionsLabel}</div>
                    </td>
                    <td className="p-2 font-mono text-slate-300">{r.maskedSsn}</td>
                    <td className="p-2 text-center text-cyan-200">{r.levelLabel}</td>
                    <td className="p-2 text-center text-emerald-300 font-mono">{r.rateLabel}</td>
                    <td className="p-2 text-center font-mono">{r.stHours || 0}</td>
                    <td className="p-2 text-center font-mono">{r.otHours || 0}</td>
                    <td className="p-2 text-center font-mono">{r.dtHours || 0}</td>
                    <td className="p-2 text-center font-mono">{r.hdrHours || 0}</td>
                    <td className="p-2 text-center font-mono font-bold text-amber-300">{r.mpHours || 0}</td>
                    <td className="p-2 text-center font-mono">{r.showCalls || 0}</td>
                    <td className="p-2 text-right font-mono">${r.subTotal.toFixed(2)}</td>
                    <td className="bg-cyan-950/30 p-2 text-right font-mono font-bold text-cyan-200">${r.vac.toFixed(2)}</td>
                    <td className="p-2 text-right font-mono font-bold text-amber-300">${r.gross.toFixed(2)}</td>
                    <td className="p-2 text-right font-mono">${r.flex.toFixed(2)}</td>
                    <td className="p-2 text-right font-mono">${r.ret401k.toFixed(2)}</td>
                    <td className="p-2 text-right font-mono">${r.dues.toFixed(2)}</td>
                  </tr>
                )
              })
            )}
          </tbody>
          <tfoot className="bg-slate-900 font-mono font-bold text-emerald-300">
            <tr>
              <td colSpan={5} className="p-2.5 text-right text-slate-300 uppercase tracking-wider text-[11px]">
                Grand Totals ({filteredRows.length} Techs):
              </td>
              <td className="p-2.5 text-center">{totals.st.toFixed(2)}</td>
              <td className="p-2.5 text-center">{totals.ot.toFixed(2)}</td>
              <td className="p-2.5 text-center">{totals.dt.toFixed(2)}</td>
              <td className="p-2.5 text-center">{totals.hdr.toFixed(2)}</td>
              <td className="p-2.5 text-center text-amber-300">{totals.mp.toFixed(2)}</td>
              <td className="p-2.5 text-center">{totals.sho.toFixed(0)}</td>
              <td className="p-2.5 text-right">${totals.sub.toFixed(2)}</td>
              <td className="bg-cyan-950/70 p-2.5 text-right font-extrabold text-cyan-200">${totals.vac.toFixed(2)}</td>
              <td className="p-2.5 text-right text-amber-300">${totals.gross.toFixed(2)}</td>
              <td className="p-2.5 text-right">${totals.flex.toFixed(2)}</td>
              <td className="p-2.5 text-right">${totals.ret.toFixed(2)}</td>
              <td className="p-2.5 text-right">${totals.dues.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
