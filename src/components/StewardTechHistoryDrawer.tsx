'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface StewardHistoryEmployee {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  sen_number?: string | number | null
  list_tier?: string | null
  mobile_phone?: string | null
  phone?: string | null
  home_phone?: string | null
  email?: string | null
}

interface StewardHistoryEmployerRef {
  company_name?: string | null
  legal_name?: string | null
}

interface StewardHistoryShowRef {
  id?: string | number
  project_name?: string | null
  job_number?: string | null
  employers?: StewardHistoryEmployerRef | StewardHistoryEmployerRef[] | null
}

interface StewardHistoryRow {
  id: string | number
  date_worked?: string | null
  st_hours?: number | null
  ot_hours?: number | null
  dt_hours?: number | null
  hdr_hours?: number | null
  num_show_calls?: number | null
  shows?: StewardHistoryShowRef | StewardHistoryShowRef[] | null
}

export default function StewardTechHistoryDrawer({ emp, onClose }: { emp: StewardHistoryEmployee | null | undefined; onClose: () => void }) {
  const [rows, setRows] = useState<StewardHistoryRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!emp?.id) return
    let active = true
    ;(async () => {
      setLoading(true)
      const { data } = await supabase
        .from('steward_time_entries')
        .select('id, date_worked, st_hours, ot_hours, dt_hours, hdr_hours, num_show_calls, shows(id, project_name, job_number, employers(company_name, legal_name))')
        .eq('employee_id', emp.id)
        .order('date_worked', { ascending: false })
        .limit(40)
      if (active) { setRows((data as StewardHistoryRow[] | null) || []); setLoading(false) }
    })()
    return () => { active = false }
  }, [emp?.id])

  if (!emp) return null
  const phone = emp.mobile_phone || emp.phone || emp.home_phone || ''
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs" onClick={onClose}>
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-700 bg-[#0F172A] p-4 text-slate-100 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-white">{emp.last_name}, {emp.first_name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 font-mono font-bold text-amber-300">Sen #{emp.sen_number ?? '—'}</span>
              {emp.list_tier && <span className="rounded bg-slate-800 px-2 py-0.5 text-cyan-300">{emp.list_tier}</span>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700">Close &times;</button>
        </div>
        <div className="rounded border border-slate-800 bg-slate-900/80 p-3 text-xs space-y-1.5">
          <div><span className="text-slate-400">Phone:</span> {phone ? <a href={`tel:${phone}`} className="ml-1 font-mono font-bold text-emerald-300 underline">{phone}</a> : <span className="ml-1 text-slate-500">Not on file</span>}</div>
          <div><span className="text-slate-400">Email:</span> <span className="ml-1 text-slate-200">{emp.email || '—'}</span></div>
        </div>
        <div>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-cyan-300">Recent Job &amp; Consecutive-Day History</h3>
          {loading ? <p className="text-xs text-slate-400">Loading work history...</p> : rows.length === 0 ? <p className="text-xs text-slate-500">No recorded time entries yet.</p> : (
            <div className="divide-y divide-slate-800 rounded border border-slate-800 bg-slate-900/50 text-xs">
              {rows.map((r) => {
                const showRef = Array.isArray(r.shows) ? r.shows[0] : r.shows
                const emRaw = showRef?.employers
                const em = Array.isArray(emRaw) ? emRaw[0] : emRaw
                const empName = em?.company_name || em?.legal_name || '—'
                return (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                    <div>
                      <div className="font-mono font-bold text-cyan-200">{String(r.date_worked || '').slice(0, 10)} <span className="font-sans font-semibold text-white">&bull; {showRef?.project_name || 'Show'}</span></div>
                      <div className="text-[11px] text-slate-400">{empName}</div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-emerald-300">
                      {Number(r.st_hours || 0)}h ST {Number(r.ot_hours || 0) > 0 ? `+ ${r.ot_hours} OT` : ''} {Number(r.num_show_calls || 0) > 0 ? `(${r.num_show_calls} Sho)` : ''}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}