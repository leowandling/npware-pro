'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { ExternalLink, FileText, MapPin, Pencil } from 'lucide-react'
import { getShowPdfHref } from '@/lib/contractPdfStorage'
import { appAlert } from '@/components/AppDialogHost'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

function fmtDate(d: string | null | undefined) {
  if (!d) return 'TBD'
  return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
}

interface JobCardShow {
  id: string | number
  project_name?: string | null
  job_number?: string | null
  legacy_access_id?: string | number | null
  customer_id?: string | number | null
  employer_id?: string | number | null
  venue_id?: string | number | null
  master_contract_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
  owner_steward_id?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
}

interface JobCardHeadcount {
  conf: number
  off: number
  need: number
}

interface JobCardReport {
  id?: string | number | null
  helpful_worker?: string | null
  tardies?: unknown
  no_shows?: unknown
  injuries?: unknown
  job_site_issues?: unknown
  comments?: unknown
}

interface JobCardEmployee {
  id: string | number
  first_name?: string | null
  last_name?: string | null
}

interface ClonedLaborCallRow {
  position_id: number | null
  required_skill_id: number | null
  call_phase: string | null
  call_start: string
  call_end: string | null
  headcount_needed: number
  base_pay_rate: number | null
  call_instructions: string | null
}

export interface JobCardProps {
  show: JobCardShow
  venue?: string | null
  employer?: string | null
  contact?: string
  stewardName?: string | null
  hc: JobCardHeadcount
  report?: JobCardReport | null
  employees: JobCardEmployee[]
  isTestJob?: boolean
  onRefresh: () => void
  onPreview?: () => void
  onEditVenue?: () => void
}

export function JobCard({ show, venue, employer, contact, stewardName, hc, employees, isTestJob = false, onRefresh, onPreview, onEditVenue }: JobCardProps) {
  const router = useRouter()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const prefetchedRef = useRef(false)
  const prefetchRoutes = () => {
    if (prefetchedRef.current || !show?.id) return
    prefetchedRef.current = true
    router.prefetch(`/dispatch/${show.id}`)
    router.prefetch(`/steward/${show.id}`)
  }
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stewardId, setStewardId] = useState(show.owner_steward_id || '')
  const [startDate, setStartDate] = useState(show.start_date || '')
  const [endDate, setEndDate] = useState(show.end_date || '')
  const isPub = ['active', 'open'].includes((show.status || '').toLowerCase())

  async function togglePub() {
    const { error } = await supabase.from('shows').update({ status: isPub ? 'draft' : 'active' }).eq('id', show.id)
    if (error) { alert('Publish toggle error: ' + error.message); return }
    onRefresh()
  }

  async function cloneJob() {
    setBusy(true)
    const { data: copy, error: copyErr } = await supabase.from('shows').insert({
      project_name: `${show.project_name} (Copy)`, job_number: show.job_number ? `${show.job_number}-C` : null,
      customer_id: show.customer_id, employer_id: show.employer_id, venue_id: show.venue_id,
      master_contract_id: show.master_contract_id ?? null, rate_sheet_id: show.rate_sheet_id ?? null, contract_id: show.contract_id ?? null,
      owner_steward_id: show.owner_steward_id, status: 'draft', start_date: show.start_date, end_date: show.end_date,
    }).select().single()
    if (copyErr) { setBusy(false); alert('Clone job error: ' + copyErr.message); return }
    if (copy) {
      const { data: calls, error: cErr } = await supabase
        .from('labor_calls')
        .select('position_id, required_skill_id, call_phase, call_start, call_end, headcount_needed, base_pay_rate, call_instructions')
        .eq('show_id', show.id)
        .is('cancelled_at', null)
      if (cErr) { setBusy(false); alert('Read calls error: ' + cErr.message); onRefresh(); return }
      if (calls?.length) {
        const { error: insErr } = await supabase.from('labor_calls').insert((calls as ClonedLaborCallRow[]).map((c) => ({
          show_id: copy.id, position_id: c.position_id, required_skill_id: c.required_skill_id, call_phase: c.call_phase, call_start: c.call_start,
          call_end: c.call_end, headcount_needed: c.headcount_needed, base_pay_rate: c.base_pay_rate ?? null, dispatch_status: 'open', call_instructions: c.call_instructions,
        })))
        if (insErr) alert('Clone calls error: ' + insErr.message)
      }
    }
    setBusy(false); onRefresh()
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('shows').update({
      owner_steward_id: stewardId || null, start_date: startDate || null, end_date: endDate || startDate || null,
    }).eq('id', show.id)
    if (error) { alert('Save edit error: ' + error.message); return }
    setEditing(false); onRefresh()
  }
  const pillColor = hc.need === 0 ? 'bg-slate-700' : hc.conf >= hc.need ? 'bg-emerald-600' : hc.off > 0 ? 'bg-amber-600' : 'bg-rose-600'
  const totalAssigned = hc.conf + hc.off
  const isAllFilled = hc.need > 0 && totalAssigned >= hc.need
  const hasUnfilled = hc.need > 0 && totalAssigned < hc.need
  const rowTint = isAllFilled ? 'border-emerald-500/45 bg-emerald-950/35' : hasUnfilled ? 'border-amber-500/55 bg-amber-950/35' : 'border-slate-800 bg-[#1E293B]'
  const eventBadgeTint = isAllFilled ? 'bg-emerald-700/90 hover:bg-emerald-600 text-white' : hasUnfilled ? 'bg-amber-600/90 hover:bg-amber-500 text-slate-950' : 'bg-slate-700/90 hover:bg-slate-600 text-white'

  return (
    <div
      onMouseEnter={prefetchRoutes}
      onFocus={prefetchRoutes}
      className={`grid grid-cols-1 items-center gap-3 rounded-lg border p-2.5 transition lg:grid-cols-12 ${rowTint}`}>
      <Link href={`/dispatch/${show.id}`} prefetch={true} title="Open the Dispatch board to assign crew, send call offers, and track confirmations" className={`block rounded px-3 py-2 transition lg:col-span-4 ${eventBadgeTint}`}>
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
          {isTestJob && (
            <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-wide text-slate-950">
              TEST
            </span>
          )}
          <span>Event: {show.project_name} {show.job_number || ''}</span>
        </div>
        <div className={`mt-0.5 text-xs ${hasUnfilled ? 'text-amber-950 font-semibold' : 'text-emerald-100'}`}>- {stewardName || 'Steward Unassigned'}  -{show.legacy_access_id || 'NEW'}</div>
        </Link>

      <div className="flex items-stretch overflow-hidden rounded bg-teal-800/85 text-white lg:col-span-3">
        <button
          type="button"
          onClick={() => onPreview?.()}
          title="View or edit Job Details"
          aria-label="View or edit Job Details"
          className="min-w-0 flex-1 px-3 py-2 text-left transition hover:bg-teal-700"
        >
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">@ {venue || 'Venue TBD'}</span>
          </div>
          <div className="mt-0.5 truncate text-xs text-teal-100">for {employer || 'Employer TBD'}{contact}</div>
        </button>
        {onEditVenue && (
          <button
            type="button"
            onClick={onEditVenue}
            title="Edit Venue details"
            aria-label="Edit Venue details"
            className="flex shrink-0 items-center justify-center border-l border-teal-700/80 px-2.5 text-amber-200 transition hover:bg-teal-700 hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 lg:col-span-5">
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-2 text-slate-200">
            <span>{fmtDate(show.start_date)} to {fmtDate(show.end_date || show.start_date)}</span>
            <button
              type="button"
              onClick={togglePub}
              title="Controls whether crew members can see this show and its open calls in their portal"
              className={`rounded px-2 py-0.5 text-[10px] font-bold ${isPub ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'}`}
            >
              Pub {isPub ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/timecards?show=${show.id}`} prefetch={true} className="text-[11px] text-slate-300 hover:underline">Report: <span className="text-emerald-400">HW</span> &bull; <span className="text-slate-400">Other</span> &bull; <span className="text-slate-400">HTS</span></Link>
            <span className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold text-white ${pillColor}`}>{hc.conf}/{hc.off}/{hc.need}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {show.pdf_storage_path && (
            <a
              href={getShowPdfHref(show.id)}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open stored PDF (${show.pdf_file_name || 'call-sheet.pdf'}) in new tab`}
              className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-950/60 px-2 py-1 font-bold text-amber-200 hover:bg-amber-900/70 hover:underline"
            >
              <FileText className="h-3 w-3" />
              <span>PDF</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
          {onPreview && (
            <button
              type="button"
              onClick={onPreview}
              title="Open the Show Binder popup to view or quick-edit venue, steward, governing CBA/rate sheet, and site logistics"
              aria-label="View or edit Job Details"
              className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-1 font-semibold text-cyan-200 hover:bg-cyan-900"
            >
              Job Details
            </button>
          )}
          <button type="button" onClick={() => setEditing(!editing)} title="Quick-edit dates/steward or open the full job editor" className="rounded bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">Edit</button>
          <button type="button" onClick={cloneJob} disabled={busy} title="Duplicate this show's structure, venue, and call lines onto new dates" className="rounded bg-slate-800 px-2 py-1 text-cyan-300 hover:bg-slate-700">{busy ? '...' : 'Clone'}</button>
          <button type="button" onClick={() => setConfirmDelete(true)} title="Archive/soft-delete this show (can be restored via Show Deleted Jobs)" className="rounded bg-slate-800 px-2 py-1 text-rose-300 hover:bg-slate-700">Del</button>
          <Link href={`/steward/${show.id}`} prefetch={true} title="Open the live Steward & Timesheet reconciliation view for clock-ins and payroll hours" className="rounded bg-teal-900/70 px-2 py-1 font-semibold text-teal-200 hover:bg-teal-800">T/S</Link>
        </div>
      </div>

      {editing && (
        <form onSubmit={saveEdit} className="mt-1 grid grid-cols-1 gap-2 rounded border border-cyan-500/40 bg-slate-900 p-2.5 md:grid-cols-4 lg:col-span-12">
          <select value={stewardId} onChange={(e) => setStewardId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white">
            <option value="">-- Assign Steward --</option>
            {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.last_name || ''}, {emp.first_name || ''}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white" />
          <div className="flex items-center gap-1.5">
            <button type="submit" className="flex-1 rounded bg-cyan-500 px-3 py-1 text-xs font-bold text-slate-950">Save Changes</button>
            <Link href={`/jobs/${show.id}/edit`} className="rounded border border-cyan-500/50 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-cyan-200 hover:bg-slate-700">
              CBA / Full Edit
            </Link>
          </div>
        </form>
      )}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border-2 border-red-500 bg-slate-950 p-5 shadow-[0_0_40px_rgba(239,68,68,0.55)]">
            <div className="mb-3 flex items-center gap-2.5 rounded-lg border border-red-500/70 bg-red-950/80 px-3 py-2 text-red-200 animate-pulse">
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-xs font-black text-white">!</span>
              <span className="text-xs font-black uppercase tracking-wider">Show Deletion Warning</span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              Are you sure you want to remove <strong className="text-white">{show.project_name || 'this show'}</strong>
              {show.job_number ? ` (Job #${show.job_number})` : ''}?
            </p>
            <div className="mt-2.5 rounded border border-red-900/80 bg-red-950/30 p-2.5 text-[11px] text-red-200">
              This show will be moved to deleted jobs and hidden from active dispatch boards (you can restore it later using <strong>Show Deleted Jobs</strong>).
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirmDelete(false)} className="rounded border border-slate-600 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700">
                Cancel (Keep Show)
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true)
                  const { error } = await supabase.from('shows').update({ status: 'deleted' }).eq('id', show.id)
                  setDeleting(false)
                  if (error) {
                    await appAlert('Could not remove this show right now. Please try again or check your permissions.')
                    return
                  }
                  setConfirmDelete(false)
                  onRefresh()
                }}
                className="rounded bg-red-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-lg shadow-red-600/30 hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? 'Removing...' : 'YES, REMOVE SHOW'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
