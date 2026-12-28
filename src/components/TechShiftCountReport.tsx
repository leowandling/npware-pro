'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'
import { getUnionDateRangePreset, type UnionDatePreset } from '@/lib/unionReportPresets'
import { useUserPermissions } from '@/lib/useUserRole'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface TechCrewItem {
  id: string
  first_name?: string | null
  last_name?: string | null
  sen_number?: number | string | null
  is_overhire?: boolean | null
  roster_classification?: string | null
  ssn?: string | null
  full_ssn?: string | null
  last4_ssn?: string | null
  ssn_last4?: string | null
  [key: string]: unknown
}

interface StewardEntryItem {
  id: string
  employee_id?: string | null
  show_id?: string | null
  date_worked: string
  start_time?: string | null
  end_time?: string | null
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  hdr_hours?: number | null
  mp_hours?: number | null
  meals?: number | string | null
  num_show_calls?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  position_id?: number | null
  archived_position_title?: string | null
}

interface ShowItem {
  id: string
  project_name?: string | null
  job_number?: string | null
}

interface PositionItem {
  id: number
  position_title?: string | null
}

interface TechAggregatedSummary {
  employeeId: string
  tech: TechCrewItem | null
  name: string
  senNumber: number | null
  ssnDisplay: string
  classification: string
  shiftCount: number
  showCount: number
  uniqueDatesCount: number
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  totalHours: number
  mealsCount: number
  estGross: number
  shifts: Array<{
    id: string
    date: string
    showName: string
    positionTitle: string
    st: number
    ot: number
    dt: number
    hdr: number
    total: number
    rate: number
  }>
}

type SortField = 'sen' | 'name' | 'shifts' | 'hours' | 'gross'
type SortDir = 'asc' | 'desc'

export function TechShiftCountReport({
  crew,
  orgSettings,
}: {
  crew: TechCrewItem[]
  orgSettings?: { ssn_mask_default?: boolean | null; [key: string]: unknown } | null
}) {
  const userPerms = useUserPermissions(supabase)
  const canRevealFullSsn = userPerms.canViewFullSsn

  const initialRange = useMemo(() => getUnionDateRangePreset('CURRENT_MONTH'), [])
  const [dateFrom, setDateFrom] = useState(initialRange.startDate)
  const [dateTo, setDateTo] = useState(initialRange.endDate)
  const [activePreset, setActivePreset] = useState<UnionDatePreset | 'CUSTOM'>('CURRENT_MONTH')
  const [showFullSsn, setShowFullSsn] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [entries, setEntries] = useState<StewardEntryItem[]>([])
  const [showsMap, setShowsMap] = useState<Map<string, string>>(new Map())
  const [positionsMap, setPositionsMap] = useState<Map<number, string>>(new Map())
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('sen')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])

  // Load supporting shows and positions names
  useEffect(() => {
    let active = true
    Promise.all([
      supabase.from('shows').select('id, project_name, job_number'),
      supabase.from('positions').select('id, position_title'),
    ]).then(([shRes, posRes]) => {
      if (!active) return
      const sMap = new Map<string, string>()
      for (const s of (shRes.data || []) as ShowItem[]) {
        sMap.set(String(s.id), s.project_name ? `${s.project_name}${s.job_number ? ` (#${s.job_number})` : ''}` : 'Show')
      }
      setShowsMap(sMap)
      const pMap = new Map<number, string>()
      for (const p of (posRes.data || []) as PositionItem[]) {
        pMap.set(Number(p.id), String(p.position_title || 'Stagehand'))
      }
      setPositionsMap(pMap)
    })
    return () => {
      active = false
    }
  }, [])

  // Fetch entries for the date range
  const fetchEntries = async () => {
    if (!dateFrom || !dateTo) return
    setLoading(true)
    const { data, error } = await supabase
      .from('steward_time_entries')
      .select('*')
      .gte('date_worked', dateFrom)
      .lte('date_worked', dateTo)

    setLoading(false)
    if (!error && Array.isArray(data)) {
      setEntries(data as StewardEntryItem[])
    }
  }

  useEffect(() => {
    void fetchEntries()
  }, [dateFrom, dateTo])

  const applyPreset = (preset: UnionDatePreset) => {
    const r = getUnionDateRangePreset(preset)
    setDateFrom(r.startDate)
    setDateTo(r.endDate)
    setActivePreset(preset)
  }

  const handleCustomDateChange = (from: string, to: string) => {
    setDateFrom(from)
    setDateTo(to)
    setActivePreset('CUSTOM')
  }

  const handleToggleSsn = () => {
    const next = !showFullSsn
    setShowFullSsn(next)
    void supabase.from('security_audit_logs').insert({
      actor_crew_id: userPerms.crewId || null,
      target_crew_id: null,
      action: next ? 'REPORT_FULL_SSN_REVEALED' : 'REPORT_FULL_SSN_MASKED',
      details: { report: 'Technician Shift Count & Hours Report', dateFrom, dateTo },
    })
  }

  const fmtSsn = (w?: TechCrewItem | null) =>
    formatMaskedSsn(extractRawSsn(w), {
      canViewFullSsn: canRevealFullSsn,
      showFull: showFullSsn,
      maskDefault: orgSettings?.ssn_mask_default !== false,
    })

  // Aggregate by technician
  const aggregatedRows = useMemo(() => {
    const byEmp = new Map<string, StewardEntryItem[]>()
    for (const e of entries) {
      const empId = String(e.employee_id || '')
      if (!empId) continue
      const list = byEmp.get(empId) || []
      list.push(e)
      byEmp.set(empId, list)
    }

    const summaries: TechAggregatedSummary[] = []

    for (const [empId, empEntries] of byEmp.entries()) {
      const w = crewMap.get(empId) || null
      const lastName = w?.last_name || ''
      const firstName = w?.first_name || ''
      const name = lastName || firstName ? `${lastName}, ${firstName}`.trim() : 'Unknown Tech'
      const senNumber = w?.sen_number != null ? Number(w.sen_number) : null
      const classification = w?.roster_classification || (w?.is_overhire ? 'Overhire' : 'Member')

      const uniqueDates = new Set(empEntries.map((x) => x.date_worked))
      const uniqueShows = new Set(empEntries.map((x) => String(x.show_id || '')).filter(Boolean))

      let stHours = 0
      let otHours = 0
      let dtHours = 0
      let hdrHours = 0
      let mealsCount = 0
      let estGross = 0

      const shifts = empEntries
        .map((entry) => {
          const st = Number(entry.st_hours || 0)
          const ot = Number(entry.ot_hours || 0)
          const dt = Number(entry.dt_hours || 0)
          const hdr = Number(entry.hdr_hours || 0)
          const total = st + ot + dt + hdr
          const rate = Number(entry.base_rate || 0)
          const showRate = Number(entry.show_call_rate || 0)
          const showCalls = Number(entry.num_show_calls || 0)

          stHours += st
          otHours += ot
          dtHours += dt
          hdrHours += hdr
          mealsCount += Number(entry.meals || 0) + Number(entry.mp_hours || 0)

          const shiftPay = st * rate + ot * rate * 1.5 + dt * rate * 2 + hdr * rate * 2.5 + showCalls * showRate
          estGross += shiftPay

          const showName = entry.show_id ? showsMap.get(String(entry.show_id)) || 'Show' : 'Show'
          const posTitle = entry.position_id
            ? positionsMap.get(Number(entry.position_id)) || entry.archived_position_title || 'Stagehand'
            : entry.archived_position_title || 'Stagehand'

          return {
            id: entry.id,
            date: entry.date_worked,
            showName,
            positionTitle: posTitle,
            st,
            ot,
            dt,
            hdr,
            total,
            rate,
          }
        })
        .sort((a, b) => b.date.localeCompare(a.date))

      summaries.push({
        employeeId: empId,
        tech: w,
        name,
        senNumber,
        ssnDisplay: fmtSsn(w),
        classification,
        shiftCount: empEntries.length,
        showCount: uniqueShows.size,
        uniqueDatesCount: uniqueDates.size,
        stHours: Math.round(stHours * 100) / 100,
        otHours: Math.round(otHours * 100) / 100,
        dtHours: Math.round(dtHours * 100) / 100,
        hdrHours: Math.round(hdrHours * 100) / 100,
        totalHours: Math.round((stHours + otHours + dtHours + hdrHours) * 100) / 100,
        mealsCount,
        estGross: Math.round(estGross * 100) / 100,
        shifts,
      })
    }

    return summaries
  }, [entries, crewMap, showsMap, positionsMap, showFullSsn, canRevealFullSsn, orgSettings])

  // Filtered and sorted rows
  const filteredAndSortedRows = useMemo(() => {
    let result = aggregatedRows

    const q = searchQuery.trim().toLowerCase()
    if (q) {
      result = result.filter((r) => {
        const hay = `${r.name} ${r.senNumber ?? ''} ${r.classification} ${r.ssnDisplay}`.toLowerCase()
        return hay.includes(q)
      })
    }

    return result.sort((a, b) => {
      let cmp = 0
      if (sortField === 'sen') {
        const aSen = a.senNumber ?? 999999
        const bSen = b.senNumber ?? 999999
        cmp = aSen - bSen
      } else if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name)
      } else if (sortField === 'shifts') {
        cmp = a.shiftCount - b.shiftCount
      } else if (sortField === 'hours') {
        cmp = a.totalHours - b.totalHours
      } else if (sortField === 'gross') {
        cmp = a.estGross - b.estGross
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [aggregatedRows, searchQuery, sortField, sortDir])

  const totals = useMemo(() => {
    return filteredAndSortedRows.reduce(
      (acc, r) => ({
        techCount: acc.techCount + 1,
        totalShifts: acc.totalShifts + r.shiftCount,
        totalSt: acc.totalSt + r.stHours,
        totalOt: acc.totalOt + r.otHours,
        totalDt: acc.totalDt + r.dtHours,
        totalHdr: acc.totalHdr + r.hdrHours,
        totalHours: acc.totalHours + r.totalHours,
        totalGross: acc.totalGross + r.estGross,
      }),
      {
        techCount: 0,
        totalShifts: 0,
        totalSt: 0,
        totalOt: 0,
        totalDt: 0,
        totalHdr: 0,
        totalHours: 0,
        totalGross: 0,
      }
    )
  }, [filteredAndSortedRows])

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'shifts' || field === 'hours' || field === 'gross' ? 'desc' : 'asc')
    }
  }

  const exportCsv = () => {
    const headers = [
      'Sen#',
      'Last Name',
      'First Name',
      'SSN',
      'Classification',
      'Shift Count',
      'Shows Worked',
      'ST Hours',
      'OT Hours',
      'DT Hours',
      'HDR Hours',
      'Total Hours',
      'Est Gross',
    ]

    const csvRows = filteredAndSortedRows.map((r) => [
      r.senNumber ?? '',
      `"${r.tech?.last_name || ''}"`,
      `"${r.tech?.first_name || ''}"`,
      r.ssnDisplay,
      `"${r.classification}"`,
      r.shiftCount,
      r.showCount,
      r.stHours.toFixed(2),
      r.otHours.toFixed(2),
      r.dtHours.toFixed(2),
      r.hdrHours.toFixed(2),
      r.totalHours.toFixed(2),
      r.estGross.toFixed(2),
    ])

    const summaryRow = [
      'TOTALS',
      `"${filteredAndSortedRows.length} Techs"`,
      '',
      '',
      '',
      totals.totalShifts,
      '',
      totals.totalSt.toFixed(2),
      totals.totalOt.toFixed(2),
      totals.totalDt.toFixed(2),
      totals.totalHdr.toFixed(2),
      totals.totalHours.toFixed(2),
      totals.totalGross.toFixed(2),
    ]

    const csvContent = [headers.join(','), ...csvRows.map((row) => row.join(',')), summaryRow.join(',')].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Technician_Shift_Count_Report_${dateFrom}_to_${dateTo}.csv`
    a.click()
  }

  return (
    <div className="space-y-3.5 text-xs text-slate-100">
      {/* Controls Card */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-cyan-400" />
                <span>Technician Shift Count &amp; Hours Report</span>
              </h2>
              <span className="rounded-full border border-cyan-500/40 bg-cyan-950/80 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200">
                {filteredAndSortedRows.length} technician{filteredAndSortedRows.length === 1 ? '' : 's'} active
              </span>
              <HelpBubble
                title="Technician Shift Count & Hours Report"
                align="left"
                text="Audits total work shifts and straight-time, overtime, and double-time hours per technician across all steward time entries in the selected date range. Click column headers to sort by Seniority #, Shifts, or Total Hours."
              />
            </div>
            <p className="text-xs text-slate-400">
              Select a custom date range or use union presets to audit members and overhires by shifts worked, total hours, and seniority ranking.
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
              onClick={() => void fetchEntries()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredAndSortedRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Date Presets + Custom Date Pickers */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Union Presets:
            </span>
            {(
              [
                { id: 'CURRENT_MONTH', label: 'Current Month' },
                { id: 'LAST_MONTH', label: 'Last Month' },
                { id: 'CURRENT_QUARTER', label: 'Current Quarter' },
                { id: 'LAST_QUARTER', label: 'Last Quarter' },
                { id: 'YTD', label: 'Year-to-Date' },
                { id: 'LAST_YEAR', label: 'Last Year' },
                { id: 'LAST_12_MONTHS', label: 'Last 12 Months' },
              ] as const
            ).map((p) => {
              const active = activePreset === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Custom Range:
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => handleCustomDateChange(e.target.value, dateTo)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            />
            <span className="text-slate-500">&rarr;</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => handleCustomDateChange(dateFrom, e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="relative min-w-[200px] flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search technician, sen #, or roster tier..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 pr-8 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <Search className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-500" />
            )}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950/90 uppercase tracking-wider text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-3 w-8"></th>
                <th
                  onClick={() => toggleSort('sen')}
                  className="p-3 cursor-pointer hover:text-cyan-300 transition"
                >
                  <div className="flex items-center gap-1">
                    <span>Sen #</span>
                    {sortField === 'sen' && (
                      sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-amber-400" /> : <ArrowDown className="h-3 w-3 text-amber-400" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('name')}
                  className="p-3 cursor-pointer hover:text-cyan-300 transition"
                >
                  <div className="flex items-center gap-1">
                    <span>Technician</span>
                    {sortField === 'name' && (
                      sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-cyan-400" /> : <ArrowDown className="h-3 w-3 text-cyan-400" />
                    )}
                  </div>
                </th>
                <th className="p-3">SSN</th>
                <th className="p-3">Classification</th>
                <th
                  onClick={() => toggleSort('shifts')}
                  className="p-3 text-right cursor-pointer hover:text-cyan-300 transition"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Shifts</span>
                    {sortField === 'shifts' && (
                      sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-cyan-400" /> : <ArrowDown className="h-3 w-3 text-cyan-400" />
                    )}
                  </div>
                </th>
                <th className="p-3 text-right">Shows</th>
                <th className="p-3 text-right">ST Hrs</th>
                <th className="p-3 text-right">OT Hrs</th>
                <th className="p-3 text-right">DT Hrs</th>
                <th
                  onClick={() => toggleSort('hours')}
                  className="p-3 text-right cursor-pointer hover:text-cyan-300 transition"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span className="text-cyan-300">Total Hours</span>
                    {sortField === 'hours' && (
                      sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-cyan-400" /> : <ArrowDown className="h-3 w-3 text-cyan-400" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('gross')}
                  className="p-3 text-right cursor-pointer hover:text-cyan-300 transition"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span className="text-emerald-300">Est. Gross</span>
                    {sortField === 'gross' && (
                      sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-emerald-400" /> : <ArrowDown className="h-3 w-3 text-emerald-400" />
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-[#0F172A]">
              {loading ? (
                <tr>
                  <td colSpan={12} className="p-8 text-center text-slate-400">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-cyan-400" />
                    Loading technician shift history...
                  </td>
                </tr>
              ) : filteredAndSortedRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-8 text-center text-slate-400">
                    No technician shifts recorded between {dateFrom} and {dateTo}.
                  </td>
                </tr>
              ) : (
                filteredAndSortedRows.map((r) => {
                  const isExpanded = expandedEmpId === r.employeeId
                  return (
                    <tr
                      key={r.employeeId}
                      className={`hover:bg-slate-900/90 transition ${isExpanded ? 'bg-slate-900/75' : ''}`}
                    >
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => setExpandedEmpId(isExpanded ? null : r.employeeId)}
                          title="View shift detail"
                          className="text-slate-400 hover:text-white"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </td>
                      <td className="p-3 font-mono font-bold text-amber-400">
                        {r.senNumber != null ? `#${r.senNumber}` : '—'}
                      </td>
                      <td className="p-3 font-bold text-white whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedEmpId(isExpanded ? null : r.employeeId)}
                          className="text-left hover:text-cyan-300 hover:underline"
                        >
                          {r.name}
                        </button>
                      </td>
                      <td className="p-3 font-mono text-slate-300 whitespace-nowrap">
                        {r.ssnDisplay}
                      </td>
                      <td className="p-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            r.classification === 'Member'
                              ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
                          }`}
                        >
                          {r.classification}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-white">
                        {r.shiftCount}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-300">
                        {r.showCount}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-300">
                        {r.stHours > 0 ? r.stHours.toFixed(1) : '-'}
                      </td>
                      <td className="p-3 text-right font-mono text-amber-300">
                        {r.otHours > 0 ? r.otHours.toFixed(1) : '-'}
                      </td>
                      <td className="p-3 text-right font-mono text-rose-300">
                        {r.dtHours > 0 ? r.dtHours.toFixed(1) : '-'}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-cyan-300">
                        {r.totalHours.toFixed(1)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-300">
                        ${r.estGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
            {filteredAndSortedRows.length > 0 && (
              <tfoot className="bg-slate-950 font-mono font-bold border-t border-slate-800 text-slate-200">
                <tr>
                  <td colSpan={5} className="p-3 text-right uppercase tracking-wider text-slate-400">
                    Totals ({totals.techCount} Techs):
                  </td>
                  <td className="p-3 text-right text-white">{totals.totalShifts}</td>
                  <td className="p-3 text-right text-slate-400">—</td>
                  <td className="p-3 text-right text-slate-300">{totals.totalSt.toFixed(1)}</td>
                  <td className="p-3 text-right text-amber-300">{totals.totalOt.toFixed(1)}</td>
                  <td className="p-3 text-right text-rose-300">{totals.totalDt.toFixed(1)}</td>
                  <td className="p-3 text-right text-cyan-300 font-extrabold">
                    {totals.totalHours.toFixed(1)}
                  </td>
                  <td className="p-3 text-right text-emerald-300 font-extrabold">
                    ${totals.totalGross.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Expanded Technician Shifts Detail Drawer / Accordion */}
      {expandedEmpId && (() => {
        const item = filteredAndSortedRows.find((r) => r.employeeId === expandedEmpId)
        if (!item) return null
        return (
          <div className="rounded-xl border border-cyan-500/50 bg-[#0F172A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-white text-sm">
                  {item.name}
                </span>
                {item.senNumber != null && (
                  <span className="rounded bg-amber-400/20 border border-amber-400/50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                    Sen #{item.senNumber}
                  </span>
                )}
                <span className="text-slate-400 font-mono text-xs">
                  SSN: {item.ssnDisplay}
                </span>
                <span className="rounded bg-cyan-950/80 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                  {item.shiftCount} shifts &bull; {item.totalHours.toFixed(1)} hrs total
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpandedEmpId(null)}
                className="rounded bg-slate-800 px-2.5 py-1 text-slate-300 hover:text-white"
              >
                Close Shift Details &times;
              </button>
            </div>

            <div className="overflow-x-auto rounded border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="p-2">Date</th>
                    <th className="p-2">Show / Event</th>
                    <th className="p-2">Position</th>
                    <th className="p-2 text-right">ST Hrs</th>
                    <th className="p-2 text-right">OT Hrs</th>
                    <th className="p-2 text-right">DT Hrs</th>
                    <th className="p-2 text-right text-cyan-300">Total Hrs</th>
                    <th className="p-2 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950/80 font-mono">
                  {item.shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-900">
                      <td className="p-2 text-cyan-300">{s.date}</td>
                      <td className="p-2 font-sans font-semibold text-white">{s.showName}</td>
                      <td className="p-2 font-sans text-slate-300">{s.positionTitle}</td>
                      <td className="p-2 text-right">{s.st > 0 ? s.st.toFixed(1) : '-'}</td>
                      <td className="p-2 text-right text-amber-300">{s.ot > 0 ? s.ot.toFixed(1) : '-'}</td>
                      <td className="p-2 text-right text-rose-300">{s.dt > 0 ? s.dt.toFixed(1) : '-'}</td>
                      <td className="p-2 text-right font-bold text-cyan-300">{s.total.toFixed(1)}</td>
                      <td className="p-2 text-right text-emerald-300">${s.rate.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
