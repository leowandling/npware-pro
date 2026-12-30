'use client'
import { appConfirm } from '@/components/AppDialogHost'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { HelpBubble } from '@/components/HelpBubble'
import { JobQuickPreviewModal, type QuickPreviewShow } from '@/components/JobQuickPreviewModal'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)
const PAGE_SIZE = 20

export interface JobDirectoryRow {
  id: string
  job_number: string | null
  project_name: string
  start_date: string | null
  end_date: string | null
  created_by?: string | null
  venue_name: string | null | undefined
  employer_name: string | null | undefined
  call_rows: number
  crew_total: number
  created_by_name?: string | null
  created_by_initials?: string | null
}

interface RawShowQueryRow {
  id: string
  job_number: string | null
  project_name: string
  start_date: string | null
  end_date: string | null
  created_by?: string | null
  venues?: { venue_name: string | null } | Array<{ venue_name: string | null }> | null
  employers?: { legal_name: string | null } | Array<{ legal_name: string | null }> | null
  labor_calls?: Array<{ headcount_needed: number | null; cancelled_at: string | null }> | null
}

function mapRows(data: RawShowQueryRow[]): JobDirectoryRow[] {
  return (data || []).map((s) => {
    const calls = (Array.isArray(s.labor_calls) ? s.labor_calls : []).filter(
      (c) => !c.cancelled_at
    )
    return {
      id: s.id,
      job_number: s.job_number,
      project_name: s.project_name,
      start_date: s.start_date,
      end_date: s.end_date,
      venue_name: Array.isArray(s.venues) ? s.venues[0]?.venue_name : s.venues?.venue_name,
      employer_name: Array.isArray(s.employers)
        ? s.employers[0]?.legal_name
        : s.employers?.legal_name,
      call_rows: calls.length,
      crew_total: calls.reduce((acc: number, c) => acc + (Number(c.headcount_needed) || 0), 0),
    }
  })
}

export function JobsClient({
  initialShows,
  initialTotal,
  initialTestCount,
  initialError = '',
}: {
  initialShows: JobDirectoryRow[]
  initialTotal: number
  initialTestCount: number
  initialError?: string
}) {
  const router = useRouter()
  const [shows, setShows] = useState<JobDirectoryRow[]>(initialShows)
  const [total, setTotal] = useState(initialTotal)
  const [testCount, setTestCount] = useState(initialTestCount)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDeleteShow, setPendingDeleteShow] = useState<JobDirectoryRow | null>(null)
  const [detailsShow, setDetailsShow] = useState<QuickPreviewShow | null>(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState(initialError)
  const firstRender = useRef(true)
  const prefetchedIds = useRef<Set<string>>(new Set())

  const prefetchShowRoutes = (showId: string) => {
    if (!showId || prefetchedIds.current.has(showId)) return
    prefetchedIds.current.add(showId)
    router.prefetch(`/dispatch/${showId}`)
    router.prefetch(`/steward/${showId}`)
  }

  async function fetchPage(targetPage: number, qText: string) {
    setLoading(true)
    setErr('')
    const from = (targetPage - 1) * PAGE_SIZE
    const to = from + PAGE_SIZE - 1
    const term = qText.trim()
    let q = supabase
      .from('shows')
      .select(
        'id, job_number, project_name, start_date, end_date, created_by, venues(venue_name), employers!shows_employer_id_fkey(legal_name), labor_calls(headcount_needed, cancelled_at)',
        { count: term ? 'exact' : 'estimated' }
      )
      .order('start_date', { ascending: false })
      .range(from, to)
    if (term) q = q.or(`project_name.ilike.%${term}%,job_number.ilike.%${term}%`)
    const { data, count, error } = await q
    setLoading(false)
    if (error) {
      setErr(error.message)
      return
    }
    setShows(mapRows((data || []) as RawShowQueryRow[]))
    if (typeof count === 'number') setTotal(count)
  }

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const t = setTimeout(() => void fetchPage(page, search), search ? 180 : 0)
    return () => clearTimeout(t)
  }, [page, search])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  async function cascadeDeleteShow(sh: { id: string; project_name: string }, skipConfirm = false) {
    if (!skipConfirm && !(await appConfirm('Are you sure you want to delete this?'))) return false
    setBusyId(String(sh.id))
    setErr('')
    setMsg('')
    const [tc, pay, lcsRes] = await Promise.all([
      supabase.from('shift_timecards').select('id').eq('show_id', sh.id).limit(1),
      supabase.from('project_payments').select('id').eq('show_id', sh.id).limit(1),
      supabase.from('labor_calls').select('id').eq('show_id', sh.id),
    ])
    if ((tc.data?.length || 0) > 0 || (pay.data?.length || 0) > 0) {
      setErr(`Blocked: "${sh.project_name}" has timecards or payments recorded.`)
      setBusyId(null)
      return false
    }
    const callIds = (lcsRes.data || []).map((x) => x.id)
    await Promise.all([
      callIds.length
        ? supabase.from('call_assignments').delete().in('call_id', callIds)
        : Promise.resolve(),
      supabase.from('steward_split_shifts').delete().eq('show_id', sh.id),
      supabase.from('steward_time_entries').delete().eq('show_id', sh.id),
      supabase.from('stewards_reports').delete().eq('show_id', sh.id),
      supabase.from('project_expenses').delete().eq('show_id', sh.id),
    ])
    if (callIds.length) {
      await supabase.from('labor_calls').delete().eq('show_id', sh.id)
    }
    const { error } = await supabase.from('shows').delete().eq('id', sh.id)
    setBusyId(null)
    if (error) {
      setErr(error.message)
      return false
    }
    setShows((prev) => prev.filter((x) => String(x.id) !== String(sh.id)))
    setTotal((t) => Math.max(0, t - 1))
    setMsg(`Deleted "${sh.project_name}" and all child records.`)
    void fetchPage(page, search)
    router.refresh()
    return true
  }

  async function purgeTestShows() {
    if (!testCount) return
    if (!(await appConfirm('Are you sure you want to delete this?'))) return
    const { data: tests } = await supabase
      .from('shows')
      .select('id, project_name')
      .ilike('project_name', 'zzzzz%')
    await Promise.all((tests || []).map((t) => cascadeDeleteShow(t, true)))
    setTestCount(0)
    void fetchPage(1, search)
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-xs text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-white">Jobs &amp; Shows Directory ({total})</h1>
        <div className="flex flex-wrap items-center gap-2">
          {testCount > 0 && (
            <button
              type="button"
              onClick={purgeTestShows}
              className="rounded border border-amber-500/50 bg-amber-950/70 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-900"
            >
              Clean {testCount} zzzzz Test Job{testCount === 1 ? '' : 's'}
            </button>
          )}
          <Link
            href="/dispatch"
            prefetch={true}
            className="rounded bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-slate-700"
          >
            Dispatch Board
          </Link>
          <div className="inline-flex items-center gap-1.5">
            <Link
              href="/jobs/new"
              prefetch={true}
              className="rounded bg-cyan-600 px-3 py-1.5 font-semibold text-white hover:bg-cyan-500"
            >
              + New Job / Intake
            </Link>
            <HelpBubble
              title="New Job / Intake"
              align="right"
              text="Create a new show manually or drop a call sheet PDF/email to auto-build labor calls."
            />
          </div>
        </div>
      </div>
      {err && (
        <div className="rounded border border-red-500/50 bg-red-950/60 p-2.5 text-red-200">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded border border-emerald-500/50 bg-emerald-950/60 p-2.5 text-emerald-200">
          {msg}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[260px] flex-1 items-center gap-1.5">
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search by show name or job #..."
            className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2 text-white"
          />
          <HelpBubble
            title="Search & Filter Shows"
            align="left"
            text="Filter upcoming, active, or past shows by date, employer, or job number."
          />
        </div>
        <div className="flex items-center gap-1.5 text-slate-300">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
            className="rounded bg-slate-800 px-2.5 py-1.5 font-bold disabled:opacity-40"
          >
            Prev
          </button>
          <span className="font-mono">
            Page {page}/{totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
            className="rounded bg-slate-800 px-2.5 py-1.5 font-bold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {/* Compact Row Action Help Guide */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded border border-slate-800 bg-slate-900/75 px-3 py-2 text-[11px] text-slate-400">
        <span className="font-bold uppercase tracking-wide text-slate-300">Row Actions:</span>
        <span className="inline-flex items-center gap-1">
          <span className="font-semibold text-cyan-200">Job Details</span>
          <HelpBubble
            title="Job Details"
            align="left"
            text="Open the Show Binder popup to view or quick-edit venue, steward, governing CBA/rate sheet, and site logistics."
          />
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="font-semibold text-indigo-300">Dispatch</span>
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
          <span className="font-semibold text-teal-300">T/S (Steward)</span>
          <HelpBubble
            title="T/S (Timesheets / Steward)"
            align="right"
            text="Open the live Steward & Timesheet reconciliation view for clock-ins and payroll hours."
          />
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="font-semibold text-rose-300">Delete</span>
          <HelpBubble
            title="Delete"
            align="right"
            text="Archive/delete this show (blocked automatically if timecards or payments are recorded)."
          />
        </span>
      </div>
      <div className="overflow-x-auto rounded border border-slate-800 bg-slate-900">
        <table className="w-full text-left">
          <thead className="border-b border-slate-800 bg-slate-950 text-slate-400">
            <tr>
              <th className="p-2.5">Job #</th>
              <th className="p-2.5">Show / Event</th>
              <th className="p-2.5">Venue</th>
              <th className="p-2.5">Employer</th>
              <th className="p-2.5">Dates</th>
              <th className="p-2.5">Calls / Crew</th>`r`n              <th className="p-2.5">Created By</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {loading
              ? Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={`skel-${idx}`} className="animate-pulse">
                    <td className="p-2.5"><div className="h-3.5 w-16 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="h-3.5 w-44 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="h-3.5 w-28 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="h-3.5 w-28 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="h-3.5 w-24 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="h-3.5 w-20 rounded bg-slate-800" /></td>
                    <td className="p-2.5"><div className="ml-auto h-5 w-36 rounded bg-slate-800" /></td>
                  </tr>
                ))
              : shows.map((s) => (
                  <tr
                    key={s.id}
                    onMouseEnter={() => prefetchShowRoutes(String(s.id))}
                    onFocus={() => prefetchShowRoutes(String(s.id))}
                    className="hover:bg-slate-800/40"
                  >
                    <td className="p-2.5 font-mono text-amber-300">{s.job_number || s.id}</td>
                    <td className="p-2.5 font-semibold text-white">
                      <Link
                        href={`/dispatch/${s.id}`}
                        prefetch={true}
                        className="hover:text-cyan-300 hover:underline"
                      >
                        {s.project_name}
                      </Link>
                    </td>
                    <td className="p-2.5 text-cyan-200">{s.venue_name || '—'}</td>
                    <td className="p-2.5 text-slate-300">{s.employer_name || '—'}</td>
                    <td className="p-2.5 text-slate-300">
                      {s.start_date}
                      {s.end_date && s.end_date !== s.start_date ? ` → ${s.end_date}` : ''}
                    </td>
                    <td className="p-2.5 text-emerald-300">
                      {s.call_rows ? `${s.call_rows} calls / ${s.crew_total || 0} crew` : 'Open'}
                    </td>
                    <td className="flex flex-wrap justify-end gap-1.5 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setDetailsShow({
                            id: s.id,
                            project_name: s.project_name,
                            job_number: s.job_number,
                            start_date: s.start_date,
                            end_date: s.end_date,
                          })
                        }
                        title="Open the Show Binder popup to view or quick-edit venue, steward, governing CBA/rate sheet, and site logistics"
                        aria-label="View or edit Job Details"
                        className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-1 font-semibold text-cyan-200 hover:bg-cyan-900"
                      >
                        Job Details
                      </button>
                      <Link
                        href={`/jobs/${s.id}/edit`}
                        prefetch={true}
                        title="Open the full job editor to modify dates, employer, rate sheet, or labor call lines"
                        className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Edit
                      </Link>
                      <Link
                        href={`/dispatch/${s.id}`}
                        prefetch={true}
                        title="Open the Dispatch board to assign crew, send call offers, and track confirmations"
                        className="rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-500"
                      >
                        Dispatch
                      </Link>
                      <Link
                        href={`/reports?show=${s.id}&report=signin_name`}
                        prefetch={true}
                        title="Open a printable/callable contact roster of all crew assigned to this show"
                        className="rounded border border-cyan-500/40 bg-slate-800 px-2.5 py-1 font-semibold text-cyan-200 hover:bg-slate-700"
                      >
                        Phone Sheet
                      </Link>
                      <Link
                        href={`/steward/${s.id}`}
                        prefetch={true}
                        title="Open the live Steward & Timesheet reconciliation view for clock-ins and payroll hours"
                        className="rounded bg-teal-900/70 px-2.5 py-1 font-semibold text-teal-200 hover:bg-teal-800"
                      >
                        T/S
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === String(s.id)}
                        onClick={() => setPendingDeleteShow(s)}
                        title="Archive/delete this show"
                        className="rounded bg-red-950/80 px-2.5 py-1 font-semibold text-red-300 hover:bg-red-900 disabled:opacity-40"
                      >
                        {busyId === String(s.id) ? '...' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {pendingDeleteShow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border-2 border-red-500 bg-slate-950 p-5 shadow-[0_0_40px_rgba(239,68,68,0.55)]">
            <div className="mb-3 flex items-center gap-2.5 rounded-lg border border-red-500/70 bg-red-950/80 px-3 py-2 text-red-200 animate-pulse">
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-xs font-black text-white">!</span>
              <span className="text-xs font-black uppercase tracking-wider">Permanent Show Deletion Warning</span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              You are about to permanently erase <strong className="text-white">{pendingDeleteShow.project_name}</strong>
              {pendingDeleteShow.job_number ? ` (Job #${pendingDeleteShow.job_number})` : ''}.
            </p>
            <div className="mt-2.5 rounded border border-red-900/80 bg-red-950/30 p-2.5 text-[11px] text-red-200">
              All <strong>{pendingDeleteShow.call_rows} call lines</strong> ({pendingDeleteShow.crew_total} crew slots), dispatch assignments, and steward entries for this show will be permanently deleted. This cannot be undone.
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingDeleteShow(null)}
                className="rounded border border-slate-600 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                Cancel (Keep Show)
              </button>
              <button
                type="button"
                disabled={busyId === String(pendingDeleteShow.id)}
                onClick={async () => {
                  const target = pendingDeleteShow
                  setPendingDeleteShow(null)
                  await cascadeDeleteShow(target, true)
                }}
                className="rounded bg-red-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-lg shadow-red-600/30 hover:bg-red-500 disabled:opacity-50"
              >
                {busyId === String(pendingDeleteShow.id) ? 'Deleting...' : 'YES, PERMANENTLY DELETE'}
              </button>
            </div>
          </div>
        </div>
      )}

      <JobQuickPreviewModal
        show={detailsShow}
        venueNameFallback={
          detailsShow ? shows.find((x) => x.id === detailsShow.id)?.venue_name || null : null
        }
        employerName={
          detailsShow ? shows.find((x) => x.id === detailsShow.id)?.employer_name || null : null
        }
        onShowUpdated={(patch, meta) => {
          setShows((prev) =>
            prev.map((row) =>
              row.id === patch.id
                ? {
                    ...row,
                    project_name: patch.project_name || row.project_name,
                    start_date:
                      patch.start_date !== undefined ? patch.start_date || null : row.start_date,
                    end_date: patch.end_date !== undefined ? patch.end_date || null : row.end_date,
                    venue_name:
                      patch.venue_id !== undefined
                        ? meta?.venue?.venue_name || null
                        : row.venue_name,
                  }
                : row
            )
          )
          setDetailsShow((prev) => (prev && prev.id === patch.id ? { ...prev, ...patch } : prev))
        }}
        onClose={() => setDetailsShow(null)}
      />
    </div>
  )
}
