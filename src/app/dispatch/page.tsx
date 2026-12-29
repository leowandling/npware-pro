'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { HelpBubble } from '@/components/HelpBubble'
import { JobCard } from '@/components/JobCard'
import { JobQuickPreviewModal } from '@/components/JobQuickPreviewModal'
import { VenueEditModal } from '@/components/VenueEditModal'
import type { VenueMapRecord } from '@/components/VenueMapField'
import { matchesTestJobForCleanup, normalizeTestPrefix } from '@/lib/testModeJobs'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const PAGE_SIZE = 40
const DISPATCH_SHOW_COLS =
  'id, project_name, job_number, status, start_date, end_date, venue_id, employer_id, customer_id, owner_steward_id, payroll_company_id, master_contract_id, rate_sheet_id, contract_id, legacy_access_id, notes, pdf_storage_path, pdf_file_name, onsite_contact_name, onsite_contact_phone, site_logistics_notes, ppe_gear_notes, dispatch_notes, created_at, steward:crew_members!shows_owner_steward_id_fkey(id, first_name, last_name, full_name)'

async function getSessionCached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
const ttlMs = 60000
if (typeof window !== 'undefined') {
try {
  const ver = window.sessionStorage.getItem('np_dispatch_cache_ver') || '0'
  const raw = window.sessionStorage.getItem(key)
  if (raw) {
    const parsed = JSON.parse(raw) as { ver?: string; ts?: number; data?: T }
    const freshEnough = parsed && parsed.ver === ver && typeof parsed.ts === 'number' && (Date.now() - parsed.ts) < ttlMs
    if (freshEnough && Array.isArray(parsed.data) && parsed.data.length > 0) {
      return parsed.data
    }
  }
} catch {
  // Ignore storage errors
}
}
const fresh = await fetcher()
if (typeof window !== 'undefined') {
try {
  const ver = window.sessionStorage.getItem('np_dispatch_cache_ver') || '0'
  if (Array.isArray(fresh) && fresh.length > 0) {
    window.sessionStorage.setItem(key, JSON.stringify({ ver, ts: Date.now(), data: fresh }))
  }
} catch {
  // Ignore storage quota errors
}
}
return fresh
}

interface DispatchStewardRef {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
}

interface DispatchShowRow {
  id: string
  project_name: string
  job_number?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  venue_id?: string | number | null
  employer_id?: string | number | null
  customer_id?: string | number | null
  owner_steward_id?: string | null
  payroll_company_id?: string | number | null
  master_contract_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
  legacy_access_id?: string | number | null
  notes?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  onsite_contact_name?: string | null
  onsite_contact_phone?: string | null
  site_logistics_notes?: string | null
  ppe_gear_notes?: string | null
  dispatch_notes?: string | null
  created_at?: string | null
  steward?: DispatchStewardRef | DispatchStewardRef[] | null
}

interface DispatchVenueRow extends VenueMapRecord {
  id: string | number
  calendar_color?: string | null
}

interface DispatchCustomerRow {
  id: string | number
  company?: string | null
  contact_first_name?: string | null
  contact_last_name?: string | null
}

interface DispatchEmployerRow {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

interface DispatchCallRow {
  id: string
  show_id: string
  headcount_needed?: number | null
  call_assignments?: Array<{ status?: string | null }> | null
}

interface DispatchAssignRow {
  call_id: string
  status?: string | null
}

export default function DispatchPage() {
  const [shows, setShows] = useState<DispatchShowRow[]>([])
  const [venues, setVenues] = useState<DispatchVenueRow[]>([])
  const [customers, setCustomers] = useState<DispatchCustomerRow[]>([])
  const [employers, setEmployers] = useState<DispatchEmployerRow[]>([])
  const [employees, setEmployees] = useState<DispatchStewardRef[]>([])
  const [calls, setCalls] = useState<DispatchCallRow[]>([])
  const [assigns, setAssigns] = useState<DispatchAssignRow[]>([])
  const [loading, setLoading] = useState(true)
  const [jobScope, setJobScope] = useState<'ALL' | 'MINE'>('ALL')
  const [showDeleted, setShowDeleted] = useState(false)
  const [hideTestJobs, setHideTestJobs] = useState(false)
  const [testPrefix, setTestPrefix] = useState('zzzzz_')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [monthCursor, setMonthCursor] = useState<Date | null>(null)
  const [sortBy, setSortBy] = useState('DATE')
  const [page, setPage] = useState(1)
  const [previewShow, setPreviewShow] = useState<DispatchShowRow | null>(null)
  const [editVenueId, setEditVenueId] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)

  const handleVenueUpdated = useCallback((updated: VenueMapRecord) => {
    if (!updated.id) return
    setVenues((prev) => {
      const next = prev.map((v) => (String(v.id) === String(updated.id) ? { ...v, ...updated } : v))
      try {
        window.sessionStorage.setItem('np_dispatch_venues_v1', JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const load = useCallback(async () => {
    setLoadErr(null)
    const [s, venData, custData, empData, orgRes] = await Promise.all([
      supabase.from('shows').select(DISPATCH_SHOW_COLS).order('start_date', { ascending: false }).limit(250),
      getSessionCached<DispatchVenueRow[]>('np_dispatch_venues_v1', async () => {
        const { data, error } = await supabase
          .from('venues')
          .select('id, venue_name, address, phone, dock_instructions, parking_instructions, latitude, longitude, map_url, calendar_color')
        if (error) throw error
        return (data || []) as DispatchVenueRow[]
      }).catch((e: unknown) => {
        const errMsg = e instanceof Error ? e.message : String(e)
        setLoadErr(`Venues load error: ${errMsg}`)
        return [] as DispatchVenueRow[]
      }),
      getSessionCached<DispatchCustomerRow[]>('np_dispatch_customers_v1', async () => {
        const { data } = await supabase.from('customers').select('id, company, contact_first_name, contact_last_name').order('company')
        return (data || []) as DispatchCustomerRow[]
      }),
      getSessionCached<DispatchEmployerRow[]>('np_dispatch_employers_v1', async () => {
        const { data } = await supabase.from('employers').select('id, legal_name')
        return (data || []) as DispatchEmployerRow[]
      }),
      supabase.from('org_settings').select('test_job_prefix').limit(1).maybeSingle(),
    ])
    if (orgRes?.data?.test_job_prefix) {
      setTestPrefix(normalizeTestPrefix(orgRes.data.test_job_prefix))
    }
    if (s.error) setLoadErr(`Shows load error: ${s.error.message}`)
    const showList = (s.data || []) as DispatchShowRow[]
    const stewardMap = new Map<string, DispatchStewardRef>()
    for (const sh of showList) {
      const st = Array.isArray(sh.steward) ? sh.steward[0] : sh.steward
      if (st?.id != null) stewardMap.set(String(st.id), st)
    }
    setShows(showList)
    setVenues(venData)
    setCustomers(custData)
    setEmployers(empData)
    setEmployees(Array.from(stewardMap.values()))
    setLoading(false)

    // Non-blocking headcount aggregation in smaller chunks so it never truncates at PostgREST 1000-row cap or delays initial paint
    const sIds = showList.map((x) => x.id)
    if (sIds.length === 0) {
      setCalls([])
      setAssigns([])
      return
    }
    const lcChunks: string[][] = []
    for (let i = 0; i < sIds.length; i += 35) lcChunks.push(sIds.slice(i, i + 35))
    void Promise.all(
      lcChunks.map((ch) =>
        supabase
          .from('labor_calls')
          .select('id, show_id, headcount_needed, call_assignments(status)')
          .in('show_id', ch)
          .is('cancelled_at', null)
          .limit(1000)
      )
    ).then((lcRes) => {
      const allLc = lcRes.flatMap((r) => (r.data || []) as DispatchCallRow[])
      setCalls(allLc)
      setAssigns(
        allLc.flatMap((lc) =>
          (lc.call_assignments || []).map((a) => ({ call_id: lc.id, status: a.status }))
        )
      )
    })
  }, [])
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      setMonthCursor(new Date())
      void load()
    })
    return () => {
      active = false
    }
  }, [load])

  const venueObjMap = useMemo(() => new Map(venues.map((v) => [String(v.id), v])), [venues])
  const venMap = useMemo(() => new Map(venues.map((v) => [String(v.id), v.venue_name || ''])), [venues])
  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers])
  const empMap = useMemo(() => new Map(employers.map((e) => [e.id, e.company_name || e.legal_name || e.name || ''])), [employers])
  const crewMap = useMemo(() => new Map(employees.map((e) => [e.id, e.full_name || `${e.first_name || ''} ${e.last_name || ''}`.trim()])), [employees])

  const statsMap = useMemo(() => {
    const m = new Map<string, { conf: number; off: number; need: number }>()
    shows.forEach((s) => m.set(s.id, { conf: 0, off: 0, need: 0 }))
    const cToS = new Map(calls.map((c) => [c.id, c.show_id]))
    calls.forEach((c) => { const st = m.get(c.show_id); if (st) st.need += c.headcount_needed || 0 })
    assigns.forEach((a) => {
      const st = m.get(cToS.get(a.call_id) || '')
      if (st) { if (a.status === 'confirmed') st.conf++; if (a.status === 'offered') st.off++ }
    })
    return m
  }, [shows, calls, assigns])

  const testJobsCount = useMemo(
    () =>
      shows.filter(
        (s) =>
          (showDeleted || !['deleted', 'cancelled', 'archived'].includes((s.status || '').toLowerCase())) &&
          matchesTestJobForCleanup(String(s.project_name || ''), testPrefix)
      ).length,
    [shows, showDeleted, testPrefix]
  )

  const filtered = useMemo(() => {
    const today = monthCursor ? monthCursor.toISOString().slice(0, 10) : ''
    const tmrw = monthCursor ? new Date(monthCursor.getTime() + 86400000).toISOString().slice(0, 10) : ''
    const p45 = monthCursor ? new Date(monthCursor.getTime() + 45 * 86400000).toISOString().slice(0, 10) : ''
    return shows.filter((s) => {
      if (!showDeleted && ['deleted', 'cancelled', 'archived'].includes((s.status || '').toLowerCase())) return false
      if (hideTestJobs && matchesTestJobForCleanup(String(s.project_name || ''), testPrefix)) return false
      if (jobScope === 'MINE' && !s.owner_steward_id) return false
      const hc = statsMap.get(s.id) || { conf: 0, off: 0, need: 0 }
      if (filter === 'INCOMPLETE' && (hc.need === 0 || hc.conf >= hc.need)) return false
      if (filter === 'TODAY' && today && s.start_date !== today) return false
      if (filter === 'TOMORROW' && tmrw && s.start_date !== tmrw) return false
      if (filter === 'NEXT45' && today && (!s.start_date || s.start_date < today || s.start_date > p45)) return false
      if (filter === 'MONTH' && monthCursor && s.start_date) {
        const d = new Date(s.start_date + 'T12:00:00Z')
        if (d.getFullYear() !== monthCursor.getFullYear() || d.getMonth() !== monthCursor.getMonth()) return false
      }
      if (search.trim()) {
        const hay = `${s.project_name} ${s.job_number || ''} ${(venMap.get(String(s.venue_id)) || (s.venue_id != null ? custMap.get(s.venue_id)?.company : undefined)) || ''} ${(s.employer_id != null ? empMap.get(s.employer_id) : undefined) || ''}`.toLowerCase()
        if (!hay.includes(search.toLowerCase())) return false
      }
      return true
    }).sort((a, b) => {
      if (sortBy === 'EMPLOYER') return ((a.employer_id != null ? empMap.get(a.employer_id) : undefined) || 'zzz').localeCompare((b.employer_id != null ? empMap.get(b.employer_id) : undefined) || 'zzz')
      if (sortBy === 'STEWARD') return ((a.owner_steward_id != null ? crewMap.get(a.owner_steward_id) : undefined) || 'zzz').localeCompare((b.owner_steward_id != null ? crewMap.get(b.owner_steward_id) : undefined) || 'zzz')
      if (sortBy === 'VENUE') return ((a.venue_id != null ? venMap.get(String(a.venue_id)) : undefined) || 'zzz').localeCompare((b.venue_id != null ? venMap.get(String(b.venue_id)) : undefined) || 'zzz')
      return (b.start_date || '').localeCompare(a.start_date || '')
    })
  }, [shows, showDeleted, hideTestJobs, testPrefix, jobScope, filter, monthCursor, search, sortBy, statsMap, venMap, custMap, empMap, crewMap])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const reportMap = new Map()
  const monthLabel = monthCursor ? monthCursor.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : 'Month'

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold text-white">Jobs / Events</h1>
            <div className="flex items-center gap-1.5">
              <div className="flex rounded bg-slate-900 p-0.5 text-xs">
                <button type="button" onClick={() => { setJobScope('MINE'); setPage(1) }} className={`rounded px-2.5 py-1 font-semibold ${jobScope === 'MINE' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>My Jobs</button>
                <button type="button" onClick={() => { setJobScope('ALL'); setPage(1) }} className={`rounded px-2.5 py-1 font-semibold ${jobScope === 'ALL' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>All Jobs</button>
              </div>
              <HelpBubble
                title="My Jobs vs All Jobs"
                align="left"
                text="Switch between All Jobs or only shows with a Job Steward assigned."
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} />
              <span>Show Deleted Jobs</span>
              <HelpBubble
                title="Show Deleted Jobs"
                align="left"
                text="Include archived or soft-deleted shows in the list so you can inspect or restore them."
              />
            </label>
            <label className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-xs font-semibold transition ${hideTestJobs ? 'border-amber-400 bg-amber-950/60 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50'}`}>
              <input type="checkbox" checked={hideTestJobs} onChange={(e) => { setHideTestJobs(e.target.checked); setPage(1) }} className="accent-amber-400" />
              <span>Hide Test Jobs{testJobsCount > 0 ? ` (${testJobsCount})` : ''}</span>
              <HelpBubble
                title="Hide Test Jobs"
                align="left"
                text="Hides practice shows prefixed with your test prefix so the list stays focused on live events."
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5">
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Job#, Event, Employer, Venue" className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" />
              <HelpBubble
                title="Search & Filter Shows"
                align="right"
                text="Filter upcoming, active, or past shows by date, employer, venue, or job number."
              />
            </div>
            <div className="inline-flex items-center gap-1.5">
              <Link href="/jobs/new" className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400">+ Add New Job</Link>
              <HelpBubble
                title="Add New Job / Intake"
                align="right"
                text="Create a new show manually or drop a call sheet PDF/email to auto-build labor calls."
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'NEXT45', 'INCOMPLETE', 'TODAY', 'TOMORROW'].map((f) => (
              <button key={f} type="button" onClick={() => { setFilter(f); setPage(1) }} className={`rounded px-2.5 py-1 text-xs font-semibold ${filter === f ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{f === 'NEXT45' ? 'Next 45 Days' : f}</button>
            ))}
            <div className="flex items-center rounded border border-slate-700 bg-slate-900 text-xs">
              <button type="button" onClick={() => { if (!monthCursor) return; const d = new Date(monthCursor); d.setMonth(d.getMonth() - 1); setMonthCursor(d); setFilter('MONTH'); setPage(1) }} className="px-2 py-1 text-slate-300">&lt;</button>
              <button type="button" onClick={() => { setFilter('MONTH'); setPage(1) }} className={`px-2 py-1 font-semibold ${filter === 'MONTH' ? 'text-amber-400' : 'text-slate-300'}`}>{monthLabel}</button>
              <button type="button" onClick={() => { if (!monthCursor) return; const d = new Date(monthCursor); d.setMonth(d.getMonth() + 1); setMonthCursor(d); setFilter('MONTH'); setPage(1) }} className="px-2 py-1 text-slate-300">&gt;</button>
            </div>
            <HelpBubble
              title="Date & Quick Filters"
              align="left"
              text="Filter upcoming, active, or past shows by date, employer, or job number."
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-400">Sort By:</span>
            {['DATE', 'EMPLOYER', 'STEWARD', 'VENUE'].map((s) => (
              <button key={s} type="button" onClick={() => setSortBy(s)} className={`rounded px-2 py-1 ${sortBy === s ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-300'}`}>{s}</button>
            ))}
            <HelpBubble
              title="Sort Shows"
              align="right"
              text="Filter upcoming, active, or past shows by date, employer, or job number — click a pill to re-sort by Date, Employer, Steward, or Venue."
            />
          </div>
        </div>

        {/* Compact Row Action Help Legend (keeps job rows clean & uncluttered) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
          <span className="font-bold uppercase tracking-wide text-slate-300">Button Guide:</span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-emerald-300">Pub ON/OFF</span>
            <HelpBubble
              title="Pub ON / Pub OFF"
              align="left"
              text="Controls whether crew members can see this show and its open calls in their portal."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-cyan-200">Job Details</span>
            <HelpBubble
              title="Job Details"
              align="left"
              text="Open the Show Binder popup to view or quick-edit venue, steward, governing CBA/rate sheet, and site logistics."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-emerald-200">Dispatch / View Calls</span>
            <HelpBubble
              title="Dispatch / View Calls"
              text="Open the Dispatch board to assign crew, send call offers, and track confirmations."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-cyan-300">Phone Sheet</span>
            <HelpBubble
              title="Phone Sheet"
              text="Open a printable/callable contact roster of all crew assigned to this show."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-slate-200">Edit</span>
            <HelpBubble
              title="Edit"
              text="Open the full job editor to modify dates, employer, rate sheet, or labor call lines."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-cyan-300">Clone</span>
            <HelpBubble
              title="Clone"
              text="Duplicate this show's structure, venue, and call lines onto new dates."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-teal-300">T/S</span>
            <HelpBubble
              title="T/S (Timesheets / Steward)"
              align="right"
              text="Open the live Steward & Timesheet reconciliation view for clock-ins and payroll hours."
            />
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="font-semibold text-rose-300">Del</span>
            <HelpBubble
              title="Del"
              align="right"
              text="Archive/soft-delete this show (can be restored via Show Deleted Jobs)."
            />
          </span>
        </div>
      </div>

      {loadErr && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">{loadErr}</div>
      )}

      <div className="space-y-2">
        {loading
          ? Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={`disp-skel-${idx}`}
                className="grid animate-pulse grid-cols-1 items-center gap-3 rounded-lg border border-slate-800 bg-[#1E293B] p-3 lg:grid-cols-12"
              >
                <div className="h-12 rounded bg-slate-800 lg:col-span-4" />
                <div className="h-12 rounded bg-slate-800 lg:col-span-3" />
                <div className="h-12 rounded bg-slate-800 lg:col-span-5" />
              </div>
            ))
          : visible.map((s) => {
              const cust = s.customer_id != null ? custMap.get(s.customer_id) : undefined
              const contact = cust?.contact_first_name ? `, ${cust.contact_first_name} ${cust.contact_last_name || ''}` : ''
              return <JobCard key={s.id} show={s} venue={(venMap.get(String(s.venue_id)) || (s.venue_id != null ? custMap.get(s.venue_id)?.company : undefined))} employer={(s.employer_id != null ? empMap.get(s.employer_id) : undefined) || cust?.company} contact={contact} stewardName={s.owner_steward_id != null ? crewMap.get(s.owner_steward_id) : undefined} hc={statsMap.get(s.id) || { conf: 0, off: 0, need: 0 }} report={reportMap.get(s.id)} employees={employees} isTestJob={matchesTestJobForCleanup(String(s.project_name || ''), testPrefix)} onRefresh={load} onPreview={() => setPreviewShow(s)} onEditVenue={s.venue_id ? () => setEditVenueId(String(s.venue_id)) : undefined} />
            })}
      </div>

      <JobQuickPreviewModal
        show={previewShow}
        venue={previewShow?.venue_id ? venueObjMap.get(String(previewShow.venue_id)) || null : null}
        venueNameFallback={previewShow ? (venMap.get(String(previewShow.venue_id)) || (previewShow.venue_id != null ? custMap.get(previewShow.venue_id)?.company : undefined) || null) : null}
        employerName={previewShow ? ((previewShow.employer_id != null ? empMap.get(previewShow.employer_id) : undefined) || (previewShow.customer_id != null ? custMap.get(previewShow.customer_id)?.company : undefined) || null) : null}
        stewardName={previewShow ? ((previewShow.owner_steward_id != null ? crewMap.get(previewShow.owner_steward_id) : undefined) || null) : null}
        headcount={previewShow ? (statsMap.get(previewShow.id) || { conf: 0, off: 0, need: 0 }) : null}
        onVenueUpdated={handleVenueUpdated}
        onShowUpdated={(patch, meta) => {
          if (meta?.venue?.id) {
            handleVenueUpdated(meta.venue)
          }
          setShows((prev) =>
            prev.map((row) =>
              String(row.id) === String(patch.id)
                ? {
                    ...row,
                    ...patch,
                    venue_id:
                      patch.venue_id !== undefined
                        ? patch.venue_id
                          ? String(patch.venue_id)
                          : null
                        : row.venue_id,
                    owner_steward_id:
                      patch.owner_steward_id !== undefined
                        ? patch.owner_steward_id
                          ? String(patch.owner_steward_id)
                          : null
                        : row.owner_steward_id,
                    rate_sheet_id:
                      patch.rate_sheet_id !== undefined
                        ? patch.rate_sheet_id
                          ? String(patch.rate_sheet_id)
                          : null
                        : row.rate_sheet_id,
                    contract_id:
                      patch.contract_id !== undefined
                        ? patch.contract_id
                          ? String(patch.contract_id)
                          : null
                        : row.contract_id,
                  }
                : row
            )
          )
          setPreviewShow((prev) =>
            prev && String(prev.id) === String(patch.id)
              ? {
                  ...prev,
                  ...patch,
                  venue_id:
                    patch.venue_id !== undefined
                      ? patch.venue_id
                        ? String(patch.venue_id)
                        : null
                      : prev.venue_id,
                  owner_steward_id:
                    patch.owner_steward_id !== undefined
                      ? patch.owner_steward_id
                        ? String(patch.owner_steward_id)
                        : null
                      : prev.owner_steward_id,
                  rate_sheet_id:
                    patch.rate_sheet_id !== undefined
                      ? patch.rate_sheet_id
                        ? String(patch.rate_sheet_id)
                        : null
                      : prev.rate_sheet_id,
                  contract_id:
                    patch.contract_id !== undefined
                      ? patch.contract_id
                        ? String(patch.contract_id)
                        : null
                      : prev.contract_id,
                }
              : prev
          )
        }}
        onClose={() => setPreviewShow(null)}
      />

      <VenueEditModal
        isOpen={Boolean(editVenueId)}
        venueId={editVenueId}
        venue={editVenueId ? venueObjMap.get(editVenueId) || null : null}
        onClose={() => setEditVenueId(null)}
        onSaved={handleVenueUpdated}
      />

      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#1E293B] px-4 py-2.5 text-xs text-slate-300">
        <span>Showing {visible.length} of {filtered.length} jobs</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Prev</button>
          <span>Page <strong>{safePage}</strong> of {totalPages}</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>
    </div>
  )
}


