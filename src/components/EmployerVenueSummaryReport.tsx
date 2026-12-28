'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  Calendar,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Building2,
  MapPin,
  Briefcase,
  Users,
} from 'lucide-react'
import { getUnionDateRangePreset, type UnionDatePreset } from '@/lib/unionReportPresets'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface EmployerItem {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
  [key: string]: unknown
}

interface VenueItem {
  id: string | number
  venue_name?: string | null
  name?: string | null
  [key: string]: unknown
}

interface ShowItem {
  id: string
  project_name?: string | null
  employer_id?: string | number | null
  venue_id?: string | number | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
}

interface TimeEntryItem {
  id: string
  employee_id?: string | null
  show_id?: string | null
  date_worked: string
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  hdr_hours?: number | null
  mp_hours?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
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
  level_number?: number | null
  position_id?: number | null
}

interface ContractItem {
  id: string | number
  vac_plan_rate?: number | null
  flex_plan_rate?: number | null
  ret_plan_rate?: number | null
  training_fund_rate?: number | null
  dues_rate?: number | null
}

interface LevelRateItem {
  contract_id?: string | number | null
  level_number?: number | null
  level?: number | null
  base_pay_rate?: number | null
  base_rate?: number | null
  show_call_rate?: number | null
  sho_rate?: number | null
}

interface PositionOverrideItem {
  rate_sheet_id?: string | number | null
  position_id?: number | string | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

interface GroupSummaryRow {
  key: string
  name: string
  subName?: string
  showIds: Set<string>
  crewIds: Set<string>
  shiftCount: number
  stHours: number
  otHours: number
  dtHdtHours: number
  totalHours: number
  grossWages: number
  benefits: number
}

type GroupByType = 'employer' | 'venue' | 'employer_venue'

export function EmployerVenueSummaryReport() {
  const initialRange = useMemo(() => getUnionDateRangePreset('CURRENT_MONTH'), [])
  const [dateFrom, setDateFrom] = useState(initialRange.startDate)
  const [dateTo, setDateTo] = useState(initialRange.endDate)
  const [activePreset, setActivePreset] = useState<UnionDatePreset | 'CUSTOM'>('CURRENT_MONTH')
  const [groupBy, setGroupBy] = useState<GroupByType>('employer')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const [employers, setEmployers] = useState<EmployerItem[]>([])
  const [venues, setVenues] = useState<VenueItem[]>([])
  const [shows, setShows] = useState<ShowItem[]>([])
  const [entries, setEntries] = useState<TimeEntryItem[]>([])
  const [contracts, setContracts] = useState<ContractItem[]>([])
  const [levelRates, setLevelRates] = useState<LevelRateItem[]>([])
  const [posOverrides, setPosOverrides] = useState<PositionOverrideItem[]>([])

  // Load auxiliary reference tables on mount
  useEffect(() => {
    let active = true
    Promise.all([
      supabase.from('employers').select('*'),
      supabase.from('venues').select('*'),
      supabase.from('shows').select('id, project_name, employer_id, venue_id, rate_sheet_id, contract_id'),
      supabase.from('contracts').select('id, vac_plan_rate, flex_plan_rate, ret_plan_rate, training_fund_rate, dues_rate'),
      supabase.from('contract_level_rates').select('*'),
      supabase.from('rate_sheet_position_overrides').select('*'),
    ]).then(([empRes, venRes, shRes, ctRes, lrRes, ovRes]) => {
      if (!active) return
      setEmployers((empRes.data || []) as EmployerItem[])
      setVenues((venRes.data || []) as VenueItem[])
      setShows((shRes.data || []) as ShowItem[])
      setContracts((ctRes.data || []) as ContractItem[])
      setLevelRates((lrRes.data || []) as LevelRateItem[])
      setPosOverrides((ovRes.data || []) as PositionOverrideItem[])
    })
    return () => {
      active = false
    }
  }, [])

  // Fetch entries for date range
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
      setEntries(data as TimeEntryItem[])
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

  const employersMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of employers) {
      const name = String(e.legal_name || e.company_name || e.name || 'Unknown Employer')
      m.set(String(e.id), name)
    }
    return m
  }, [employers])

  const venuesMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const v of venues) {
      const name = String(v.venue_name || v.name || 'Unknown Venue')
      m.set(String(v.id), name)
    }
    return m
  }, [venues])

  const showsMap = useMemo(() => new Map(shows.map((s) => [String(s.id), s])), [shows])
  const contractsMap = useMemo(() => new Map(contracts.map((c) => [String(c.id), c])), [contracts])

  const pct = (v: unknown) => {
    const n = Number(v || 0)
    return n > 1 ? n / 100 : n
  }

  // Group and aggregate data
  const aggregatedRows = useMemo(() => {
    const groups = new Map<string, GroupSummaryRow>()

    for (const entry of entries) {
      const showId = String(entry.show_id || '')
      const show = showsMap.get(showId)
      const empId = String(show?.employer_id || 'unassigned')
      const venId = String(show?.venue_id || 'unassigned')

      const empName = employersMap.get(empId) || (empId === 'unassigned' ? 'Unassigned Employer' : `Employer #${empId}`)
      const venName = venuesMap.get(venId) || (venId === 'unassigned' ? 'Unassigned Venue' : `Venue #${venId}`)

      let groupKey = empId
      let primaryName = empName
      let subName: string | undefined = undefined

      if (groupBy === 'venue') {
        groupKey = venId
        primaryName = venName
      } else if (groupBy === 'employer_venue') {
        groupKey = `${empId}__${venId}`
        primaryName = empName
        subName = venName
      }

      let row = groups.get(groupKey)
      if (!row) {
        row = {
          key: groupKey,
          name: primaryName,
          subName,
          showIds: new Set<string>(),
          crewIds: new Set<string>(),
          shiftCount: 0,
          stHours: 0,
          otHours: 0,
          dtHdtHours: 0,
          totalHours: 0,
          grossWages: 0,
          benefits: 0,
        }
        groups.set(groupKey, row)
      }

      if (showId) row.showIds.add(showId)
      if (entry.employee_id) row.crewIds.add(String(entry.employee_id))
      row.shiftCount += 1

      const st = Number(entry.st_hours || 0)
      const ot = Number(entry.ot_hours || 0)
      const dt = Number(entry.dt_hours || 0)
      const hdr = Number(entry.hdr_hours || 0)
      const mp = Number(entry.mp_hours || 0)
      const totalH = st + ot + dt + hdr + mp + Number(entry.num_show_calls || 0)

      row.stHours += st
      row.otHours += ot
      row.dtHdtHours += dt + hdr
      row.totalHours += totalH

      // Calculate pay & benefits
      const contractId = String(show?.rate_sheet_id || show?.contract_id || '')
      const contract = contractsMap.get(contractId)
      const pid = Number(entry.position_id || 0)
      const ov = posOverrides.find(
        (o) => String(o.rate_sheet_id) === contractId && Number(o.position_id) === pid
      )
      const lvl = Number(ov?.override_level || entry.level_number || 1)
      const lr = levelRates.find(
        (r) => String(r.contract_id) === contractId && Number(r.level_number ?? r.level) === lvl
      )
      const base = ov?.override_hourly_rate != null
        ? Number(ov.override_hourly_rate)
        : Number(lr?.base_pay_rate ?? lr?.base_rate ?? entry.base_rate ?? 0)
      const showRate = Number(lr?.show_call_rate ?? lr?.sho_rate ?? entry.show_call_rate ?? 0)

      const sub =
        st * base +
        ot * base * 1.5 +
        dt * base * 2 +
        hdr * base * 2.5 +
        mp * base +
        Number(entry.num_show_calls || 0) * showRate +
        Number(entry.num_ext_shows || 0) * base * 1.5 +
        Number(entry.sp_sho1_hours || 0) * Number(entry.sp_sho1_rate || 0) +
        Number(entry.sp_sho2_hours || 0) * Number(entry.sp_sho2_rate || 0) +
        Number(entry.special_rate_hours || 0) * Number(entry.special_rate || 0) +
        Number(entry.special_rate2_hours || 0) * Number(entry.special_rate2 || 0) +
        Number(entry.ta_rate1_hours || 0) * Number(entry.ta_rate1 || 0) +
        Number(entry.ta_rate_spec || 0)

      const vac = sub * pct(contract?.vac_plan_rate)
      const gross = sub + vac
      const flex = gross * pct(contract?.flex_plan_rate)
      const ret = gross * pct(contract?.ret_plan_rate)
      const training = gross * pct(contract?.training_fund_rate)
      const totalBenefits = vac + flex + ret + training

      row.grossWages += gross
      row.benefits += totalBenefits
    }

    let list = Array.from(groups.values())

    // Apply search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.subName && r.subName.toLowerCase().includes(q))
      )
    }

    // Sort alphabetically by primary name
    return list.sort((a, b) => a.name.localeCompare(b.name))
  }, [entries, showsMap, employersMap, venuesMap, groupBy, searchQuery, contractsMap, levelRates, posOverrides])

  // Grand totals
  const grandTotals = useMemo(() => {
    const allShows = new Set<string>()
    const allCrew = new Set<string>()
    let shifts = 0
    let st = 0
    let ot = 0
    let dtHdt = 0
    let totalH = 0
    let gross = 0
    let benefits = 0

    for (const r of aggregatedRows) {
      r.showIds.forEach((id) => allShows.add(id))
      r.crewIds.forEach((id) => allCrew.add(id))
      shifts += r.shiftCount
      st += r.stHours
      ot += r.otHours
      dtHdt += r.dtHdtHours
      totalH += r.totalHours
      gross += r.grossWages
      benefits += r.benefits
    }

    return {
      shows: allShows.size,
      crew: allCrew.size,
      shifts,
      stHours: st,
      otHours: ot,
      dtHdtHours: dtHdt,
      totalHours: totalH,
      grossWages: gross,
      benefits,
    }
  }, [aggregatedRows])

  function exportCsv() {
    const headers = [
      groupBy === 'venue' ? 'Venue Name' : groupBy === 'employer_venue' ? 'Employer Name' : 'Employer Name',
      ...(groupBy === 'employer_venue' ? ['Venue Name'] : []),
      'Shows',
      'Crew',
      'Shifts',
      'ST Hrs',
      'OT Hrs',
      'DT/HDT Hrs',
      'Total Hrs',
      'Gross Wages ($)',
      'Benefits ($)',
    ]

    const rows = aggregatedRows.map((r) => [
      `"${r.name}"`,
      ...(groupBy === 'employer_venue' ? [`"${r.subName || ''}"`] : []),
      r.showIds.size,
      r.crewIds.size,
      r.shiftCount,
      r.stHours.toFixed(2),
      r.otHours.toFixed(2),
      r.dtHdtHours.toFixed(2),
      r.totalHours.toFixed(2),
      r.grossWages.toFixed(2),
      r.benefits.toFixed(2),
    ])

    const totalRow = [
      '"GRAND TOTALS"',
      ...(groupBy === 'employer_venue' ? ['""'] : []),
      grandTotals.shows,
      grandTotals.crew,
      grandTotals.shifts,
      grandTotals.stHours.toFixed(2),
      grandTotals.otHours.toFixed(2),
      grandTotals.dtHdtHours.toFixed(2),
      grandTotals.totalHours.toFixed(2),
      grandTotals.grossWages.toFixed(2),
      grandTotals.benefits.toFixed(2),
    ]

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(',')), totalRow.join(',')].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `employer-venue-summary-${dateFrom}-to-${dateTo}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-4 text-xs text-white">
      {/* Top Filter Bar */}
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1.5">
              <Calendar className="h-4 w-4 text-amber-400" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value)
                  setActivePreset('CUSTOM')
                }}
                className="bg-transparent text-white focus:outline-none [color-scheme:dark]"
              />
              <span className="text-slate-400">&rarr;</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value)
                  setActivePreset('CUSTOM')
                }}
                className="bg-transparent text-white focus:outline-none [color-scheme:dark]"
              />
            </div>

            {/* Presets */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['CURRENT_MONTH', 'Current Month'],
                  ['LAST_QUARTER', 'Last Quarter'],
                  ['YTD', 'Year-to-Date'],
                  ['LAST_12_MONTHS', 'Last 12 Months'],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`rounded px-2.5 py-1.5 font-bold transition ${
                    activePreset === preset
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500 transition shadow"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Secondary Controls: Group By & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-300 flex items-center gap-1">
              <Filter className="h-3.5 w-3.5 text-amber-400" /> Group By:
            </span>
            <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5">
              {(
                [
                  ['employer', 'By Employer', Building2],
                  ['venue', 'By Venue', MapPin],
                  ['employer_venue', 'Employer -> Venue', Briefcase],
                ] as const
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setGroupBy(mode)}
                  className={`flex items-center gap-1.5 rounded px-3 py-1 font-bold transition ${
                    groupBy === mode
                      ? 'bg-cyan-600 text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="relative min-w-[280px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by employer or venue name..."
              className="w-full rounded border border-slate-700 bg-slate-900 py-1.5 pl-9 pr-3 text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Total Shows</div>
          <div className="mt-1 text-lg font-black text-amber-300 font-mono">{grandTotals.shows}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Distinct Crew</div>
          <div className="mt-1 text-lg font-black text-cyan-300 font-mono">{grandTotals.crew}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Total Shifts</div>
          <div className="mt-1 text-lg font-black text-emerald-300 font-mono">{grandTotals.shifts}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Total Hours</div>
          <div className="mt-1 text-lg font-black text-white font-mono">{grandTotals.totalHours.toFixed(1)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Gross Wages</div>
          <div className="mt-1 text-lg font-black text-amber-400 font-mono">${grandTotals.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-3 text-center">
          <div className="text-[11px] font-semibold text-slate-400">Benefits Total</div>
          <div className="mt-1 text-lg font-black text-cyan-400 font-mono">${grandTotals.benefits.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
      </div>

      {/* Main Data Table */}
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                <th className="p-3">
                  {groupBy === 'venue' ? 'Venue Name' : groupBy === 'employer_venue' ? 'Employer / Venue' : 'Employer Name'}
                </th>
                <th className="p-3 text-center">Shows</th>
                <th className="p-3 text-center">Crew</th>
                <th className="p-3 text-center">Shifts</th>
                <th className="p-3 text-right">ST Hrs</th>
                <th className="p-3 text-right">OT Hrs</th>
                <th className="p-3 text-right">DT/HDT Hrs</th>
                <th className="p-3 text-right">Total Hrs</th>
                <th className="p-3 text-right">Gross Wages</th>
                <th className="p-3 text-right">Benefits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                      <span>Loading shift hours and payroll aggregates...</span>
                    </div>
                  </td>
                </tr>
              ) : aggregatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-slate-400">
                    No shift records found for the selected date range and filters.
                  </td>
                </tr>
              ) : (
                aggregatedRows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-900/50 transition">
                    <td className="p-3 font-sans font-bold text-white">
                      <div>{r.name}</div>
                      {r.subName && (
                        <div className="text-[11px] font-normal text-cyan-300 mt-0.5 flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {r.subName}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-center text-amber-300">{r.showIds.size}</td>
                    <td className="p-3 text-center text-cyan-300">{r.crewIds.size}</td>
                    <td className="p-3 text-center text-slate-300">{r.shiftCount}</td>
                    <td className="p-3 text-right text-slate-200">{r.stHours.toFixed(2)}</td>
                    <td className="p-3 text-right text-slate-200">{r.otHours.toFixed(2)}</td>
                    <td className="p-3 text-right text-slate-200">{r.dtHdtHours.toFixed(2)}</td>
                    <td className="p-3 text-right font-bold text-amber-300">{r.totalHours.toFixed(2)}</td>
                    <td className="p-3 text-right font-bold text-emerald-300">
                      ${r.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right text-cyan-300">
                      ${r.benefits.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {aggregatedRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-700 bg-slate-900 font-mono text-xs font-bold text-amber-300">
                  <td className="p-3">GRAND TOTALS ({aggregatedRows.length} {groupBy === 'venue' ? 'Venues' : 'Employers'})</td>
                  <td className="p-3 text-center">{grandTotals.shows}</td>
                  <td className="p-3 text-center">{grandTotals.crew}</td>
                  <td className="p-3 text-center">{grandTotals.shifts}</td>
                  <td className="p-3 text-right">{grandTotals.stHours.toFixed(2)}</td>
                  <td className="p-3 text-right">{grandTotals.otHours.toFixed(2)}</td>
                  <td className="p-3 text-right">{grandTotals.dtHdtHours.toFixed(2)}</td>
                  <td className="p-3 text-right">{grandTotals.totalHours.toFixed(2)}</td>
                  <td className="p-3 text-right text-emerald-400">
                    ${grandTotals.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="p-3 text-right text-cyan-400">
                    ${grandTotals.benefits.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  )
}
