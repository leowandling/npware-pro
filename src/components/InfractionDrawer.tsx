'use client'
import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { TableRow } from '@/lib/supabase'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface InfractionCrewOption {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  sen_number?: string | number | null
}

interface InfractionShowOption {
  id: string | number
  job_number?: string | null
  project_name?: string | null
}

type InfractionRow = TableRow<'crew_infractions'> & {
  shows?: Pick<TableRow<'shows'>, 'job_number' | 'project_name'> | null
  crew_members?: Pick<TableRow<'crew_members'>, 'first_name' | 'last_name' | 'sen_number'> | null
}

export interface InfractionDrawerProps {
  showId?: string | number | null
  defaultEmpId?: string | number | null
  defaultDate?: string | null
  crew?: InfractionCrewOption[]
  shows?: InfractionShowOption[]
  readOnly?: boolean
  onClose: () => void
}

export function InfractionDrawer({ showId, defaultEmpId, defaultDate, crew = [], shows = [], readOnly = false, onClose }: InfractionDrawerProps) {
  const [rows, setRows] = useState<InfractionRow[]>([])
  const [empId, setEmpId] = useState(defaultEmpId ? String(defaultEmpId) : '')
  const [jobId, setJobId] = useState(showId ? String(showId) : '')
  const [infDate, setInfDate] = useState(defaultDate || new Date().toISOString().slice(0, 10))
  const [category, setCategory] = useState('Attendance / Late')
  const [severity, setSeverity] = useState('Warning')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    let q = supabase.from('crew_infractions').select('*, shows(job_number, project_name), crew_members(first_name, last_name, sen_number)').order('infraction_date', { ascending: false })
    if (showId) q = q.eq('show_id', showId)
    else if (defaultEmpId) q = q.eq('employee_id', defaultEmpId)
    const { data } = await q
    setRows(data || [])
  }, [showId, defaultEmpId])
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  async function addInfraction(e: React.FormEvent) {
    e.preventDefault()
    if (!empId) return
    setSaving(true)
    const { error } = await supabase.from('crew_infractions').insert({
      employee_id: empId,
      show_id: jobId || null,
      infraction_date: infDate,
      category,
      severity,
      notes: notes.trim() || null,
    })
    setSaving(false)
    if (error) { alert('Infraction error: ' + error.message); return }
    setNotes(''); load()
  }

  async function toggleResolved(r: InfractionRow) {
    await supabase.from('crew_infractions').update({ resolved: !r.resolved }).eq('id', r.id)
    load()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-lg border border-rose-500/40 bg-[#0B1220] p-4 text-xs text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="text-sm font-bold text-rose-300">Job &amp; Crew Infractions Log</h2>
            <p className="text-[11px] text-slate-400">Linked directly to Technician &amp; Show Job Record</p>
          </div>
          <button type="button" onClick={onClose} className="rounded bg-slate-800 px-2.5 py-1 text-slate-300 hover:text-white">?</button>
        </div>

        {!readOnly && (<form onSubmit={addInfraction} className="mt-3 grid grid-cols-1 gap-2 rounded border border-slate-800 bg-slate-900/80 p-3 sm:grid-cols-2">
          {!defaultEmpId && (
            <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-white">
              <option value="">Select Technician...</option>
              {crew.map((w) => <option key={w.id} value={w.id}>{w.last_name}, {w.first_name} (#{w.sen_number ?? '?'})</option>)}
            </select>
          )}
          {!showId && (
            <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-cyan-200">
              <option value="">Optional: Link to Show / Job...</option>
              {shows.map((s) => <option key={s.id} value={s.id}>#{s.job_number || '-'} ? {s.project_name}</option>)}
            </select>
          )}
          <input type="date" value={infDate} onChange={(e) => setInfDate(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-white [color-scheme:dark]" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-amber-200">
            <option>Attendance / Late</option><option>No Show</option><option>Safety / PPE</option><option>Conduct / Professionalism</option><option>Equipment Damage</option><option>Client Complaint / DND</option><option>Other</option>
          </select>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-bold text-rose-300">
            <option>Warning</option><option>Written Write-Up</option><option>Suspension</option><option>Employer DND</option>
          </select>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Incident details, witness, steward notes..." className="sm:col-span-2 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-white" />
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" disabled={saving || !empId} className="rounded bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-500 disabled:opacity-40">+ Record Infraction</button>
          </div>
        </form>)}

        <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {rows.length === 0 ? <div className="py-4 text-center text-slate-500">No infractions recorded yet.</div> : rows.map((r) => (
            <div key={r.id} className={`flex items-start justify-between gap-2 rounded border p-2.5 ${r.resolved ? 'border-slate-800 bg-slate-950/50 opacity-60' : 'border-rose-500/30 bg-slate-900'}`}>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{r.severity}</span>
                  <span className="font-bold text-amber-200">{r.category}</span>
                  <span className="font-mono text-[10px] text-slate-400">{r.infraction_date}</span>
                  {r.crew_members && <span className="font-semibold text-white">? {r.crew_members.last_name}, {r.crew_members.first_name} (#{r.crew_members.sen_number ?? '?'})</span>}
                  {r.shows && <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">Job #{r.shows.job_number} {r.shows.project_name}</span>}
                </div>
                {r.notes && <div className="text-[11px] text-slate-300">{r.notes}</div>}
              </div>
              {!readOnly ? (<button type="button" onClick={() => toggleResolved(r)} className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${r.resolved ? 'bg-emerald-900/60 text-emerald-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{r.resolved ? 'Resolved ?' : 'Mark Resolved'}</button>) : (<span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${r.resolved ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}`}>{r.resolved ? 'Resolved' : 'Active'}</span>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
