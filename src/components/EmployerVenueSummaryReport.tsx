'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  Download,
  Filter,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { calculateCustomBenefits, type CustomBenefitDefinition } from '@/lib/payrollMath'
import { matchesTestJobForCleanup, normalizeTestPrefix } from '@/lib/testModeJobs'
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

interface ShiftSplitItem {
  id: string
  show_id: string
  employee_id?: string | null
  date_worked: string
  row_key?: string | null
  entry_id?: string | null
  position_id?: number | null
  split_index?: number | null
  start_time?: string | null
  end_time?: string | null
  meals?: number | null
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  base_rate?: number | null
}

interface ContractItem {
  id: string | number
  vac_plan_rate?: number | null
  flex_plan_rate?: number | null
  ret_plan_rate?: number | null
  training_fund_rate?: number | null
  dues_rate?: number | null
  custom_benefits?: CustomBenefitDefinition[] | null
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

interface OrgSettingsItem {
  test_job_prefix?: string | null
  hdr_multiplier?: number | null
  default_custom_benefits?: CustomBenefitDefinition[] | null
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
  dtHours: number
  totalHours: number
  grossWages: number
  benefitDuesRevenue: number
}

export type ViewMode = 'employer' | 'venue' | 'employer_venue'

export type SortField =
  | 'name'
  | 'shows'
  | 'shifts'
  | 'crew'
  | 'stHours'
  | 'otHours'
  | 'dtHours'
  | 'totalHours'
  | 'grossWages'
  | 'benefitDues'

export type SortDir = 'asc' | 'desc'

export function EmployerVenueSummaryReport() {
  const initialRange = useMemo(() => getUnionDateRangePreset('CURRENT_MONTH'), [])
  const [dateFrom, setDateFrom] = useState(initialRange.startDate)
  const [dateTo, setDateTo] = useState(initialRange.endDate)
  const [activePreset, setActivePreset] = useState<UnionDatePreset | 'CUSTOM'>('CURRENT_MONTH')
  const [viewMode, setViewMode] = useState<ViewMode>('employer')
  const [searchQuery, setSearchQuery] = useState('')
  const [hideTestJobs, setHideTestJobs] = useState(false)
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [loading, setLoading] = useState(false)

  // Reference tables
  const [employers, setEmployers] = useState<EmployerItem[]>([])
  const [venues, setVenues] = useState<VenueItem[]>([])
  const [shows, setShows] = useState<ShowItem[]>([])
  const [contracts, setContracts] = useState<ContractItem[]>([])
  const [levelRates, setLevelRates] = useState<LevelRateItem[]>([])
  const [posOverrides, setPosOverrides] = useState<PositionOverrideItem[]>([])
  const [orgSettings, setOrgSettings] = useState<OrgSettingsItem | null>(null)

  // Shift entries & splits for selected date range
  const [entries, setEntries] = useState<TimeEntryItem[]>([])
  const [splits, setSplits] = useState<ShiftSplitItem[]>([])

  // Load auxiliary reference tables once on mount
  useEffect(() => {
    let active = true
    Promise.all([
      supabase.from('employers').select('*'),
      supabase.from('venues').select('*'),
      supabase.from('shows').select('id, project_name, employer_id, venue_id, rate_sheet_id, contract_id'),
      supabase.from('contracts').select('id, vac_plan_rate, flex_plan_rate, ret_plan_rate, training_fund_rate, dues_rate, custom_benefits'),
      supabase.from('contract_level_rates').select('*'),
      supabase.from('rate_sheet_position_overrides').select('*'),
      supabase.from('org_settings').select('test_job_prefix, hdr_multiplier, default_custom_benefits').limit(1).maybeSingle(),
    ]).then(([empRes, venRes, shRes, ctRes, lrRes, ovRes, orgRes]) => {
      if (!active) return
      setEmployers((empRes.data || []) as EmployerItem[])
      setVenues((venRes.data || []) as VenueItem[])
      setShows((shRes.data || []) as ShowItem[])
      setContracts((ctRes.data || []) as ContractItem[])
      setLevelRates((lrRes.data || []) as LevelRateItem[])
      setPosOverrides((ovRes.data || []) as PositionOverrideItem[])
      setOrgSettings((orgRes.data || null) as OrgSettingsItem | null)
    })
    return () => {
      active = false
    }
  }, [])

  // Fetch shift entries and splits for the active date range
  const fetchEntries = async () => {
    if (!dateFrom || !dateTo) return
    setLoading(true)
    const [entRes, splitRes] = await Promise.all([
      supabase
        .from('steward_time_entries')
        .select('*')
        .gte('date_worked', dateFrom)
        .lte('date_worked', dateTo),
      supabase
        .from('steward_shift_splits')
        .select('*')
        .gte('date_worked', dateFrom)
        .lte('date_worked', dateTo),
    ])

    setLoading(false)
    if (!entRes.error && Array.isArray(entRes.data)) {
      setEntries(entRes.data as TimeEntryItem[])
    }
    if (!splitRes.error && Array.isArray(splitRes.data)) {
      setSplits(splitRes.data as ShiftSplitItem[])
    } else {
      setSplits([])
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
  const testPrefix = normalizeTestPrefix(orgSettings?.test_job_prefix)
  const hdrMultiplier = Number(orgSettings?.hdr_multiplier || 2.5)

  const pct = (v: unknown) => {
    const n = Number(v || 0)
    return n > 1 ? n / 100 : n
  }

  // Aggregate across shows and consolidated shift entries (including steward_shift_splits)
  const aggregatedRows = useMemo(() => {
    // 1. Group splits by entry_id, or by (show_id, employee_id, date_worked)
    const splitsByEntryId = new Map<string, ShiftSplitItem[]>()
    const splitsByCompositeKey = new Map<string, ShiftSplitItem[]>()
    const matchedSplitIds = new Set<string>()

    for (const sp of splits) {
      if (sp.entry_id) {
        const cur = splitsByEntryId.get(String(sp.entry_id)) || []
        cur.push(sp)
        splitsByEntryId.set(String(sp.entry_id), cur)
      } else if (sp.show_id && sp.employee_id && sp.date_worked) {
        const key = `${sp.show_id}__${sp.employee_id}__${sp.date_worked}`
        const cur = splitsByCompositeKey.get(key) || []
        cur.push(sp)
        splitsByCompositeKey.set(key, cur)
      }
    }

    const groups = new Map<string, GroupSummaryRow>()

    const getOrCreateGroupRow = (empId: string, venId: string) => {
      const empName = employersMap.get(empId) || (empId === 'unassigned' ? 'Unassigned Employer' : `Employer #${empId}`)
      const venName = venuesMap.get(venId) || (venId === 'unassigned' ? 'Unassigned Venue' : `Venue #${venId}`)

      let groupKey = empId
      let primaryName = empName
      let subName: string | undefined = undefined

      if (viewMode === 'venue') {
        groupKey = venId
        primaryName = venName
      } else if (viewMode === 'employer_venue') {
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
          dtHours: 0,
          totalHours: 0,
          grossWages: 0,
          benefitDuesRevenue: 0,
        }
        groups.set(groupKey, row)
      }
      return row
    }

    // 2. Process all steward_time_entries and consolidate with attached splits
    for (const entry of entries) {
      const showId = String(entry.show_id || '')
      const show = showsMap.get(showId)

      // Test Mode filter
      if (hideTestJobs && show && matchesTestJobForCleanup(String(show.project_name || ''), testPrefix)) {
        continue
      }

      const empId = String(show?.employer_id || 'unassigned')
      const venId = String(show?.venue_id || 'unassigned')
      const row = getOrCreateGroupRow(empId, venId)

      if (showId) row.showIds.add(showId)
      if (entry.employee_id) row.crewIds.add(String(entry.employee_id))
      row.shiftCount += 1

      // Find any attached splits for this entry
      const entrySplits: ShiftSplitItem[] = []
      if (entry.id && splitsByEntryId.has(String(entry.id))) {
        const sps = splitsByEntryId.get(String(entry.id))!
        entrySplits.push(...sps)
        sps.forEach((s) => matchedSplitIds.add(s.id))
      }
      const compKey = `${entry.show_id}__${entry.employee_id}__${entry.date_worked}`
      if (splitsByCompositeKey.has(compKey)) {
        const sps = splitsByCompositeKey.get(compKey)!
        for (const s of sps) {
          if (!matchedSplitIds.has(s.id)) {
            entrySplits.push(s)
            matchedSplitIds.add(s.id)
          }
        }
      }

      // Resolve rates & contract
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

      // Entry hours
      const eSt = Number(entry.st_hours || 0)
      const eOt = Number(entry.ot_hours || 0)
      const eDt = Number(entry.dt_hours || 0)
      const eHdr = Number(entry.hdr_hours || 0)
      const eMp = Number(entry.mp_hours || 0)
      const numShowCalls = Number(entry.num_show_calls || 0)
      const numExtShows = Number(entry.num_ext_shows || 0)

      // Splits hours & earnings
      let splitSt = 0
      let splitOt = 0
      let splitDt = 0
      let splitEarnings = 0

      for (const sp of entrySplits) {
        const sSt = Number(sp.st_hours || 0)
        const sOt = Number(sp.ot_hours || 0)
        const sDt = Number(sp.dt_hours || 0)
        const sRate = Number(sp.base_rate || base || 0)
        splitSt += sSt
        splitOt += sOt
        splitDt += sDt
        splitEarnings += sSt * sRate + sOt * sRate * 1.5 + sDt * sRate * 2.0
      }

      const totalShiftSt = eSt + splitSt
      const totalShiftOt = eOt + splitOt
      const totalShiftDt = eDt + eHdr + splitDt
      const totalShiftHours = totalShiftSt + totalShiftOt + totalShiftDt + eMp + numShowCalls

      row.stHours += totalShiftSt
      row.otHours += totalShiftOt
      row.dtHours += totalShiftDt
      row.totalHours += totalShiftHours

      // Main entry earnings
      const entrySub =
        eSt * base +
        eOt * base * 1.5 +
        eDt * base * 2.0 +
        eHdr * base * hdrMultiplier +
        eMp * base +
        numShowCalls * showRate +
        numExtShows * base * 1.5 +
        Number(entry.sp_sho1_hours || 0) * Number(entry.sp_sho1_rate || 0) +
        Number(entry.sp_sho2_hours || 0) * Number(entry.sp_sho2_rate || 0) +
        Number(entry.special_rate_hours || 0) * Number(entry.special_rate || 0) +
        Number(entry.special_rate2_hours || 0) * Number(entry.special_rate2 || 0) +
        Number(entry.ta_rate1_hours || 0) * Number(entry.ta_rate1 || 0) +
        Number(entry.ta_rate_spec || 0)

      const consolidatedSub = entrySub + splitEarnings
      const vac = consolidatedSub * pct(contract?.vac_plan_rate)
      const gross = consolidatedSub + vac
      const flex = gross * pct(contract?.flex_plan_rate)
      const ret = gross * pct(contract?.ret_plan_rate)
      const training = gross * pct(contract?.training_fund_rate)
      const dues = gross * pct(contract?.dues_rate)

      // Custom benefits
      const customDefs = (contract?.custom_benefits && contract.custom_benefits.length > 0)
        ? contract.custom_benefits
        : (orgSettings?.default_custom_benefits || [])

      const customRes = calculateCustomBenefits(
        {
          cRate: base,
          stHours: totalShiftSt,
          otHours: totalShiftOt,
          dtHours: totalShiftDt,
          hdtHours: eHdr,
          numShowCalls,
        },
        gross,
        customDefs
      )

      const benefitDuesRevenue = vac + flex + ret + training + dues + customRes.total

      row.grossWages += gross
      row.benefitDuesRevenue += benefitDuesRevenue
    }

    // 3. Process any standalone unattached splits
    for (const sp of splits) {
      if (matchedSplitIds.has(sp.id)) continue

      const showId = String(sp.show_id || '')
      const show = showsMap.get(showId)

      if (hideTestJobs && show && matchesTestJobForCleanup(String(show.project_name || ''), testPrefix)) {
        continue
      }

      const empId = String(show?.employer_id || 'unassigned')
      const venId = String(show?.venue_id || 'unassigned')
      const row = getOrCreateGroupRow(empId, venId)

      if (showId) row.showIds.add(showId)
      if (sp.employee_id) row.crewIds.add(String(sp.employee_id))
      row.shiftCount += 1

      const contractId = String(show?.rate_sheet_id || show?.contract_id || '')
      const contract = contractsMap.get(contractId)
      const sRate = Number(sp.base_rate || 0)
      const sSt = Number(sp.st_hours || 0)
      const sOt = Number(sp.ot_hours || 0)
      const sDt = Number(sp.dt_hours || 0)
      const totalH = sSt + sOt + sDt

      row.stHours += sSt
      row.otHours += sOt
      row.dtHours += sDt
      row.totalHours += totalH

      const sub = sSt * sRate + sOt * sRate * 1.5 + sDt * sRate * 2.0
      const vac = sub * pct(contract?.vac_plan_rate)
      const gross = sub + vac
      const flex = gross * pct(contract?.flex_plan_rate)
      const ret = gross * pct(contract?.ret_plan_rate)
      const training = gross * pct(contract?.training_fund_rate)
      const dues = gross * pct(contract?.dues_rate)

      const customDefs = (contract?.custom_benefits && contract.custom_benefits.length > 0)
        ? contract.custom_benefits
        : (orgSettings?.default_custom_benefits || [])

      const customRes = calculateCustomBenefits(
        {
          cRate: sRate,
          stHours: sSt,
          otHours: sOt,
          dtHours: sDt,
        },
        gross,
        customDefs
      )

      row.grossWages += gross
      row.benefitDuesRevenue += vac + flex + ret + training + dues + customRes.total
    }

    return Array.from(groups.values())
  }, [
    entries,
    splits,
    showsMap,
    employersMap,
    venuesMap,
    viewMode,
    hideTestJobs,
    testPrefix,
    contractsMap,
    levelRates,
    posOverrides,
    orgSettings,
    hdrMultiplier,
  ])

  // Apply search query filter and column sorting
  const filteredAndSortedRows = useMemo(() => {
    let list = aggregatedRows

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.subName && r.subName.toLowerCase().includes(q))
      )
    }

    const mult = sortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'name':
          return a.name.localeCompare(b.name) * mult || (a.subName || '').localeCompare(b.subName || '') * mult
        case 'shows':
          return (a.showIds.size - b.showIds.size) * mult
        case 'shifts':
          return (a.shiftCount - b.shiftCount) * mult
        case 'crew':
          return (a.crewIds.size - b.crewIds.size) * mult
        case 'stHours':
          return (a.stHours - b.stHours) * mult
        case 'otHours':
          return (a.otHours - b.otHours) * mult
        case 'dtHours':
          return (a.dtHours - b.dtHours) * mult
        case 'totalHours':
          return (a.totalHours - b.totalHours) * mult
        case 'grossWages':
          return (a.grossWages - b.grossWages) * mult
        case 'benefitDues':
          return (a.benefitDuesRevenue - b.benefitDuesRevenue) * mult
        default:
          return 0
      }
    })
  }, [aggregatedRows, searchQuery, sortField, sortDir])

  // Grand totals across all filtered rows
  const grandTotals = useMemo(() => {
    const allShows = new Set<string>()
    const allCrew = new Set<string>()
    let shifts = 0
    let st = 0
    let ot = 0
    let dt = 0
    let totalH = 0
    let gross = 0
    let benefitDues = 0

    for (const r of filteredAndSortedRows) {
      r.showIds.forEach((id) => allShows.add(id))
      r.crewIds.forEach((id) => allCrew.add(id))
      shifts += r.shiftCount
      st += r.stHours
      ot += r.otHours
      dt += r.dtHours
      totalH += r.totalHours
      gross += r.grossWages
      benefitDues += r.benefitDuesRevenue
    }

    return {
      shows: allShows.size,
      crew: allCrew.size,
      shifts,
      stHours: st,
      otHours: ot,
      dtHours: dt,
      totalHours: totalH,
      grossWages: gross,
      benefitDuesRevenue: benefitDues,
    }
  }, [filteredAndSortedRows])

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'name' ? 'asc' : 'desc')
    }
  }

  function exportCsv() {
    const isBreakdown = viewMode === 'employer_venue'
    const headers = [
      isBreakdown ? 'Employer Name' : viewMode === 'venue' ? 'Venue Name' : 'Employer Name',
      ...(isBreakdown ? ['Venue Name'] : []),
      'Total Shows',
      'Total Shifts Worked',
      'Unique Crew Count',
      'ST Hrs',
      'OT Hrs',
      'DT Hrs',
      'Total Hours',
      'Gross Wages ($)',
      'Total Benefit & Dues Revenue ($)',
    ]

    const rows = filteredAndSortedRows.map((r) => [
      `"${r.name.replace(/"/g, '""')}"`,
      ...(isBreakdown ? [`"${(r.subName || '').replace(/"/g, '""')}"`] : []),
      r.showIds.size,
      r.shiftCount,
      r.crewIds.size,
      r.stHours.toFixed(2),
      r.otHours.toFixed(2),
      r.dtHours.toFixed(2),
      r.totalHours.toFixed(2),
      r.grossWages.toFixed(2),
      r.benefitDuesRevenue.toFixed(2),
    ])

    const totalRow = [
      '"GRAND TOTALS"',
      ...(isBreakdown ? ['""'] : []),
      grandTotals.shows,
      grandTotals.shifts,
      grandTotals.crew,
      grandTotals.stHours.toFixed(2),
      grandTotals.otHours.toFixed(2),
      grandTotals.dtHours.toFixed(2),
      grandTotals.totalHours.toFixed(2),
      grandTotals.grossWages.toFixed(2),
      grandTotals.benefitDuesRevenue.toFixed(2),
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

  const sortableHeaders: { field: SortField; label: string; align?: 'left' | 'center' | 'right' }[] = [
    {
      field: 'name',
      label: viewMode === 'venue' ? 'Venue Name' : viewMode === 'employer_venue' ? 'Employer / Venue' : 'Employer Name',
      align: 'left',
    },
    { field: 'shows', label: 'Total Shows', align: 'center' },
    { field: 'shifts', label: 'Total Shifts Worked', align: 'center' },
    { field: 'crew', label: 'Unique Crew Count', align: 'center' },
    { field: 'stHours', label: 'ST Hrs', align: 'right' },
    { field: 'otHours', label: 'OT Hrs', align: 'right' },
    { field: 'dtHours', label: 'DT Hrs', align: 'right' },
    { field: 'totalHours', label: 'Total Hours', align: 'right' },
    { field: 'grossWages', label: 'Gross Wages ($)', align: 'right' },
    { field: 'benefitDues', label: 'Total Benefit & Dues Revenue ($)', align: 'right' },
  ]

  return (
    <div className="space-y-4 text-xs text-white">
      {/* Top Filter and Controls Card */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3.5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Building2 className="h-4 w-4 text-amber-400" />
                <span>Employer &amp; Venue Shift Count &amp; Hours Summary</span>
              </h2>
              <span className="rounded-full border border-amber-500/40 bg-amber-950/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                {filteredAndSortedRows.length}{' '}
                {viewMode === 'venue' ? 'venue' : viewMode === 'employer' ? 'employer' : 'record'}
                {filteredAndSortedRows.length === 1 ? '' : 's'}
              </span>
              <HelpBubble
                title="Employer & Venue Shift & Hours Summary"
                align="left"
                text="Aggregates total shows, shifts worked, unique crew headcount, straight-time/overtime/double-time hours, gross payroll wages, and union benefit & dues revenue grouped by Employer, Venue, or Employer -> Venue breakdown across consolidated shift entries and split shifts."
              />
            </div>
            <p className="text-xs text-slate-400">
              Audit employer billing volume, venue activity, and union benefit funds across custom dates or quick union presets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold text-xs transition ${
              hideTestJobs
                ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
            }`}>
              <input
                type="checkbox"
                checked={hideTestJobs}
                onChange={(e) => setHideTestJobs(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Hide Test Jobs</span>
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchEntries()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-800 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredAndSortedRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition shadow"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Date Presets + Custom Date Pickers */}
        <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-800">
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
                { id: 'YTD', label: 'YTD' },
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
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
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
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white">
              <Calendar className="h-3.5 w-3.5 text-amber-400" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value)
                  setActivePreset('CUSTOM')
                }}
                className="bg-transparent text-white [color-scheme:dark] focus:outline-none"
              />
              <span className="text-slate-500">&rarr;</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value)
                  setActivePreset('CUSTOM')
                }}
                className="bg-transparent text-white [color-scheme:dark] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* View Mode Toggle & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Filter className="h-3.5 w-3.5 text-amber-400" /> View Mode:
            </span>
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setViewMode('employer')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-bold text-xs transition ${
                  viewMode === 'employer'
                    ? 'bg-amber-500 text-slate-950 shadow font-extrabold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Group by Employer</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('venue')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-bold text-xs transition ${
                  viewMode === 'venue'
                    ? 'bg-cyan-600 text-white shadow font-extrabold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Group by Venue</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('employer_venue')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-bold text-xs transition ${
                  viewMode === 'employer_venue'
                    ? 'bg-indigo-600 text-white shadow font-extrabold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Employer &rarr; Venue Breakdown</span>
              </button>
            </div>
          </div>

          <div className="relative min-w-[280px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by employer or venue..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-3.5 pr-10 text-xs text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2 text-slate-400 hover:text-white"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Search className="absolute right-3 top-2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            )}
          </div>
        </div>
      </div>

      {/* Summary KPI Stat Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-center gap-1">
            <Building2 className="h-3 w-3 text-amber-400" />
            <span>Total Shows</span>
          </div>
          <div className="mt-1 text-lg font-black text-amber-300 font-mono">{grandTotals.shows}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-center gap-1">
            <Users className="h-3 w-3 text-cyan-400" />
            <span>Unique Crew</span>
          </div>
          <div className="mt-1 text-lg font-black text-cyan-300 font-mono">{grandTotals.crew}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400">Total Shifts Worked</div>
          <div className="mt-1 text-lg font-black text-emerald-300 font-mono">{grandTotals.shifts}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400">Total Hours</div>
          <div className="mt-1 text-lg font-black text-white font-mono">{grandTotals.totalHours.toFixed(1)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400">Gross Wages ($)</div>
          <div className="mt-1 text-lg font-black text-amber-400 font-mono">
            ${grandTotals.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3 text-center shadow">
          <div className="text-[11px] font-semibold text-slate-400">Total Benefit &amp; Dues ($)</div>
          <div className="mt-1 text-lg font-black text-cyan-400 font-mono">
            ${grandTotals.benefitDuesRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Main Aggregated Data Table */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/95 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                {sortableHeaders.map((h) => {
                  const isActive = sortField === h.field
                  return (
                    <th
                      key={h.field}
                      onClick={() => toggleSort(h.field)}
                      className={`p-3 cursor-pointer select-none transition hover:bg-slate-800 ${
                        h.align === 'center' ? 'text-center' : h.align === 'right' ? 'text-right' : 'text-left'
                      } ${isActive ? 'text-amber-300' : 'text-slate-300'}`}
                    >
                      <div
                        className={`inline-flex items-center gap-1 ${
                          h.align === 'right'
                            ? 'justify-end w-full'
                            : h.align === 'center'
                            ? 'justify-center w-full'
                            : 'justify-start'
                        }`}
                      >
                        <span>{h.label}</span>
                        {isActive ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-500 opacity-60 shrink-0" />
                        )}
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                      <span>Loading shift hours and payroll aggregates...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredAndSortedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-slate-400">
                    No shift records found for the selected date range and filters.
                  </td>
                </tr>
              ) : (
                filteredAndSortedRows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-900/60 transition">
                    <td className="p-3 font-sans font-bold text-white">
                      <div className="flex items-center gap-1.5">
                        {viewMode === 'venue' ? (
                          <MapPin className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        ) : (
                          <Building2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        )}
                        <span>{r.name}</span>
                      </div>
                      {r.subName && (
                        <div className="text-[11px] font-normal text-cyan-300 mt-0.5 ml-5 flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{r.subName}</span>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-center text-amber-300">{r.showIds.size}</td>
                    <td className="p-3 text-center text-emerald-300">{r.shiftCount}</td>
                    <td className="p-3 text-center text-cyan-300">{r.crewIds.size}</td>
                    <td className="p-3 text-right text-slate-200">{r.stHours.toFixed(2)}</td>
                    <td className="p-3 text-right text-slate-200">{r.otHours.toFixed(2)}</td>
                    <td className="p-3 text-right text-slate-200">{r.dtHours.toFixed(2)}</td>
                    <td className="p-3 text-right font-bold text-amber-300">{r.totalHours.toFixed(2)}</td>
                    <td className="p-3 text-right font-bold text-emerald-300 font-mono">
                      ${r.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right text-cyan-300 font-mono">
                      ${r.benefitDuesRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredAndSortedRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-700 bg-slate-900 font-mono text-xs font-bold text-amber-300">
                  <td className="p-3 font-sans">
                    GRAND TOTALS ({filteredAndSortedRows.length}{' '}
                    {viewMode === 'venue' ? 'Venues' : viewMode === 'employer' ? 'Employers' : 'Breakdown Pairs'})
                  </td>
                  <td className="p-3 text-center">{grandTotals.shows}</td>
                  <td className="p-3 text-center text-emerald-400">{grandTotals.shifts}</td>
                  <td className="p-3 text-center text-cyan-400">{grandTotals.crew}</td>
                  <td className="p-3 text-right">{grandTotals.stHours.toFixed(2)}</td>
                  <td className="p-3 text-right">{grandTotals.otHours.toFixed(2)}</td>
                  <td className="p-3 text-right">{grandTotals.dtHours.toFixed(2)}</td>
                  <td className="p-3 text-right text-amber-300">{grandTotals.totalHours.toFixed(2)}</td>
                  <td className="p-3 text-right text-emerald-400">
                    ${grandTotals.grossWages.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="p-3 text-right text-cyan-400">
                    ${grandTotals.benefitDuesRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
