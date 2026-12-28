'use client'
import { fetchAllCrew } from '@/lib/fetchCrew'

import { useEffect, useState, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface CallSheetShow {
  id: string
  project_name: string | null
  job_number: string | null
  start_date: string | null
  end_date: string | null
  status: string | null
}

interface CallSheetCrewMember {
  id: string
  first_name: string | null
  last_name: string | null
  sen_number: string | number | null
  active?: boolean | null
}

interface CallSheetAssignment {
  id: string
  call_id: string
  employee_id: string
  status: string
  crew_members?: CallSheetCrewMember | CallSheetCrewMember[] | null
}

interface CallSheetLaborCall {
  id: string
  show_id: string
  position_id: number | null
  call_phase: string | null
  call_start: string
  call_end: string | null
  headcount_needed: number | null
  call_instructions: string | null
  call_assignments?: CallSheetAssignment[] | null
}

interface CallSheetPosition {
  id: number
  position_code: string | null
  position_title: string
}

export function ShowCallSheetClient({ showId }: { showId: string }) {
  const [show, setShow] = useState<CallSheetShow | null>(null)
  const [calls, setCalls] = useState<CallSheetLaborCall[]>([])
  const [assigns, setAssigns] = useState<CallSheetAssignment[]>([])
  const [positions, setPositions] = useState<CallSheetPosition[]>([])
  const [employees, setEmployees] = useState<CallSheetCrewMember[]>([])
  const [selectedCallId, setSelectedCallId] = useState('')
  const [crewSearch, setCrewSearch] = useState('')
  const [msg, setMsg] = useState('')
  const [posId, setPosId] = useState('')
  const [phase, setPhase] = useState('Load-In')
  const [start, setStart] = useState('')
  const [needed, setNeeded] = useState(4)
  const [notes, setNotes] = useState('')

  const [fullRosterLoaded, setFullRosterLoaded] = useState(false)

  const ensureFullRoster = useCallback(async () => {
    if (fullRosterLoaded) return
    setFullRosterLoaded(true)
    const allCrew = await fetchAllCrew<CallSheetCrewMember>(
      supabase,
      'id, first_name, last_name, sen_number, active'
    )
    setEmployees((prev) => {
      const m = new Map(prev.map((e) => [String(e.id), e]))
      allCrew.forEach((e) => m.set(String(e.id), e))
      return Array.from(m.values())
    })
  }, [fullRosterLoaded])

  const loadShow = useCallback(async () => {
    if (!showId) return
    const [sRes, cRes, pRes] = await Promise.all([
      supabase
        .from('shows')
        .select('id, project_name, job_number, start_date, end_date, status')
        .eq('id', showId)
        .single(),
      supabase
        .from('labor_calls')
        .select(
          'id, show_id, position_id, call_phase, call_start, call_end, headcount_needed, call_instructions, call_assignments(id, call_id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, sen_number))'
        )
        .eq('show_id', showId)
        .is('cancelled_at', null)
        .order('call_start'),
      supabase.from('positions').select('id, position_code, position_title').order('skill_display_priority'),
    ])
    setShow((sRes.data as CallSheetShow | null) || null)
    if (sRes.data?.project_name) {
      document.title =
        sRes.data.project_name +
        (sRes.data.job_number ? ' (#' + sRes.data.job_number + ')' : '') +
        ' - Dispatch'
    }
    const list = (cRes.data || []) as CallSheetLaborCall[]
    setCalls(list)
    setPositions((pRes.data || []) as CallSheetPosition[])
    const flatAssigns: CallSheetAssignment[] = []
    const scopedCrew = new Map<string, CallSheetCrewMember>()
    for (const c of list) {
      for (const a of c.call_assignments || []) {
        flatAssigns.push(a)
        const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members
        if (cm?.id != null) scopedCrew.set(String(cm.id), cm)
      }
    }
    setAssigns(flatAssigns)
    setEmployees((prev) => {
      if (prev.length === 0) return Array.from(scopedCrew.values())
      const m = new Map(prev.map((e) => [String(e.id), e]))
      scopedCrew.forEach((v, k) => m.set(k, v))
      return Array.from(m.values())
    })
    if (list.length > 0) {
      setSelectedCallId((prev) => (list.some((c) => c.id === prev) ? prev : list[0].id))
    }
  }, [showId])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadShow()
    })
    return () => {
      active = false
    }
  }, [loadShow])

  const posMap = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions])
  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees])

  async function addCallLine(e: React.FormEvent) {
    e.preventDefault()
    if (!start) return
    const { error } = await supabase.from('labor_calls').insert({
      show_id: showId, position_id: posId ? Number(posId) : null, call_phase: phase,
      call_start: new Date(start).toISOString(), headcount_needed: Number(needed) || 1,
      dispatch_status: 'open', call_instructions: notes || null,
    })
    if (error) { setMsg(error.message); return }
    setNotes(''); loadShow()
  }

  async function dispatchCrew(employeeId: string, status: 'offered' | 'confirmed') {
    if (!selectedCallId) return
    const { error } = await supabase.from('call_assignments').insert({
      call_id: selectedCallId, employee_id: employeeId, status, offer_type: 'direct', wave_number: 1,
      offered_at: new Date().toISOString(), responded_at: status === 'confirmed' ? new Date().toISOString() : null,
    })
    if (error) { setMsg(error.message); return }
    loadShow()
  }

  async function updateAssign(id: string, nextStatus: string) {
    if (nextStatus === 'remove') await supabase.from('call_assignments').delete().eq('id', id)
    else await supabase.from('call_assignments').update({ status: nextStatus, responded_at: new Date().toISOString() }).eq('id', id)
    loadShow()
  }

  const activeCall = calls.find((c) => c.id === selectedCallId) || null
  const callAssigns = assigns.filter((a) => a.call_id === selectedCallId)
  const assignedIds = new Set(callAssigns.map((a) => a.employee_id))
  const availableCrew = employees.filter((emp) => {
    if (assignedIds.has(emp.id)) return false
    if (!crewSearch.trim()) return true
    return `${emp.first_name || ''} ${emp.last_name || ''} ${emp.sen_number || ''}`.toLowerCase().includes(crewSearch.toLowerCase())
  })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div>
          <Link href="/dispatch" className="text-xs font-semibold text-cyan-400 hover:underline">← Back to Jobs / Events</Link>
          <h1 className="mt-1 text-xl font-bold text-white">{show?.project_name || 'Loading...'} {show?.job_number ? `(${show.job_number})` : ''}</h1>
          <p className="text-xs text-slate-400">{show?.start_date || 'TBD'} to {show?.end_date || show?.start_date || 'TBD'}</p>
        </div>
        {msg && <span className="rounded bg-rose-500/20 px-3 py-1 text-xs text-rose-300">{msg}</span>}
      </div>

      <form onSubmit={addCallLine} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4 md:grid-cols-6">
        <select value={posId} onChange={(e) => setPosId(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white">
          <option value="">General Stagehand</option>
          {positions.map((p) => <option key={p.id} value={p.id}>{p.position_code ? `[${p.position_code}] ` : ''}{p.position_title}</option>)}
        </select>
        <select value={phase} onChange={(e) => setPhase(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white">
          <option value="Load-In">Load-In</option><option value="Rehearsal">Rehearsal</option>
          <option value="Show Call">Show Call</option><option value="Strike">Strike / Load-Out</option>
        </select>
        <input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
        <input type="number" min={1} max={300} value={needed} onChange={(e) => setNeeded(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
        <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (Dock, Dress...)" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
        <button type="submit" className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400">+ Add Call Line</button>
      </form>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          <div className="text-xs font-semibold uppercase text-slate-400">Call Lines ({calls.length})</div>
          {calls.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 bg-[#1E293B] p-6 text-center text-xs text-slate-400">No call lines yet. Add one above.</div>
          ) : calls.map((c) => {
            const pos = c.position_id ? posMap.get(c.position_id) : null
            const cList = assigns.filter((a) => a.call_id === c.id)
            const conf = cList.filter((a) => a.status === 'confirmed').length
            const off = cList.filter((a) => a.status === 'offered').length
            return (
              <button key={c.id} type="button" onClick={() => setSelectedCallId(c.id)} className={`w-full rounded-lg border p-3 text-left ${c.id === selectedCallId ? 'border-cyan-400 bg-slate-800' : 'border-slate-800 bg-[#1E293B]'}`}>
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-cyan-300">{pos?.position_title || c.call_phase || 'Stagehand'}</span>
                  <span className="font-mono text-white">{conf}/{off}/{c.headcount_needed}</span>
                </div>
                <div className="mt-1 text-xs text-slate-300">{c.call_phase} • {new Date(c.call_start).toLocaleString()}</div>
                {c.call_instructions && <div className="mt-1 text-xs text-slate-400">{c.call_instructions}</div>}
              </button>
            )
          })}
        </div>

        <div className="space-y-4 lg:col-span-7">
          {!activeCall ? (
            <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-8 text-center text-xs text-slate-400">Select or add a call line on the left.</div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4">
                <div className="mb-2 text-xs font-semibold uppercase text-slate-300">Assigned Crew ({callAssigns.length} / {activeCall.headcount_needed})</div>
                {callAssigns.length === 0 ? <p className="text-xs text-slate-400">No crew assigned yet.</p> : (
                  <div className="divide-y divide-slate-800">
                    {callAssigns.map((a) => {
                      const emp = empMap.get(a.employee_id)
                      return (
                        <div key={a.id} className="flex items-center justify-between py-2 text-xs">
                          <span className="font-medium text-white">{emp ? `${emp.last_name || ''}, ${emp.first_name || ''}` : a.employee_id.slice(0, 8)}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="mr-1 rounded bg-slate-700 px-2 py-0.5 uppercase text-slate-200">{a.status}</span>
                            {a.status !== 'confirmed' && <button type="button" onClick={() => updateAssign(a.id, 'confirmed')} className="rounded bg-emerald-500/20 px-2 py-1 text-emerald-300">Confirm</button>}
                            <button type="button" onClick={() => updateAssign(a.id, 'remove')} className="rounded bg-rose-500/20 px-2 py-1 text-rose-300">Drop</button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase text-slate-300">Active Roster</span>
                  <input type="text" value={crewSearch} onFocus={() => void ensureFullRoster()} onChange={(e) => { void ensureFullRoster(); setCrewSearch(e.target.value) }} placeholder="Search name or Sen#..." className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white" />
                </div>
                <div className="max-h-72 divide-y divide-slate-800 overflow-y-auto">
                  {availableCrew.slice(0, 60).map((emp) => (
                    <div key={emp.id} className="flex items-center justify-between py-2 text-xs">
                      <span className="text-slate-100">{emp.last_name || ''}, {emp.first_name || ''} {emp.sen_number ? `(#${emp.sen_number})` : ''}</span>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => dispatchCrew(emp.id, 'offered')} className="rounded bg-amber-500/20 px-2.5 py-1 text-amber-300">Offer</button>
                        <button type="button" onClick={() => dispatchCrew(emp.id, 'confirmed')} className="rounded bg-emerald-500 px-2.5 py-1 font-semibold text-slate-950">Direct Book</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}