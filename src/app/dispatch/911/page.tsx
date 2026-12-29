'use client'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface Crew911Row {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: string | number | null
  phone?: string | null
  available_911?: boolean | null
  roster_classification?: string | null
}

interface Skill911Row {
  id: string | number
  skill_name?: string | null
  skill_code?: string | null
}

interface EmpSkill911Row {
  employee_id: string
  skill_id: string | number
  priority_tier?: number | null
}

interface Unavail911Row {
  employee_id: string
  unavailable_date: string
  reason?: string | null
}

interface Blackout911Row {
  employee_id: string
  start_at?: string | null
  end_at?: string | null
  reason?: string | null
}

interface Show911Row {
  id: string
  project_name: string
  job_number?: string | null
  start_date?: string | null
}

interface Call911Row {
  id: string
  show_id: string
  call_phase?: string | null
  call_start?: string | null
  headcount_needed?: number | null
}

interface Assign911Row {
  call_id: string
  employee_id: string
  status: string
}

export default function Availability911Page() {
  const [targetDate, setTargetDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [crew, setCrew] = useState<Crew911Row[]>([])
  const [skills, setSkills] = useState<Skill911Row[]>([])
  const [empSkills, setEmpSkills] = useState<EmpSkill911Row[]>([])
  const [unavail, setUnavail] = useState<Unavail911Row[]>([])
  const [blackouts, setBlackouts] = useState<Blackout911Row[]>([])
  const [shows, setShows] = useState<Show911Row[]>([])
  const [calls, setCalls] = useState<Call911Row[]>([])
  const [assigns, setAssigns] = useState<Assign911Row[]>([])
  const [selectedSkill, setSelectedSkill] = useState('')
  const [classFilter, setClassFilter] = useState('ALL')
  const [availOnly, setAvailOnly] = useState(true)
  const [optInOnly, setOptInOnly] = useState(true)
  const [search, setSearch] = useState('')
  const [targetCallId, setTargetCallId] = useState('')

  const load = useCallback(async () => {
    const [cr, sk, es, un, bo, sh, lc, ca] = await Promise.all([
      fetchAllCrew<Crew911Row>(supabase).then((data) => ({ data })),
      supabase.from('skills').select('id, skill_name, skill_code').order('skill_name'),
      supabase.from('employee_skills').select('employee_id, skill_id, priority_tier'),
      supabase.from('employee_unavailability').select('employee_id, unavailable_date, reason'),
      supabase.from('employee_blackouts').select('employee_id, start_at, end_at, reason'),
      supabase.from('shows').select('id, project_name, job_number, start_date').in('status', ['active', 'open', 'draft']).order('start_date', { ascending: false }).limit(60),
      supabase.from('labor_calls').select('id, show_id, call_phase, call_start, headcount_needed'),
      supabase.from('call_assignments').select('call_id, employee_id, status').in('status', ['confirmed', 'offered']),
    ])
    setCrew(cr.data || []); setSkills((sk.data || []) as Skill911Row[]); setEmpSkills((es.data || []) as EmpSkill911Row[])
    setUnavail((un.data || []) as Unavail911Row[]); setBlackouts((bo.data || []) as Blackout911Row[]); setShows((sh.data || []) as Show911Row[]); setCalls((lc.data || []) as Call911Row[]); setAssigns((ca.data || []) as Assign911Row[])
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  async function quick911Dispatch(empId: string, status: 'offered' | 'confirmed') {
    if (!targetCallId) return alert('Select a Target Show & Call at the top first!')
    await supabase.from('call_assignments').insert({ call_id: targetCallId, employee_id: empId, status })
    load()
  }
  const showMap = useMemo(() => new Map(shows.map((s) => [s.id, s])), [shows])
  const callMap = useMemo(() => new Map(calls.map((c) => [c.id, c])), [calls])
  const skillNameMap = useMemo(() => new Map(skills.map((s) => [s.id, s.skill_name || s.skill_code || 'Skill'])), [skills])

  const empSkillMap = useMemo(() => {
    const m = new Map<string, { id: string | number; name: string; tier: number }[]>()
    empSkills.forEach((es) => {
      const list = m.get(es.employee_id) || []
      list.push({ id: es.skill_id, name: skillNameMap.get(es.skill_id) || 'Skill', tier: es.priority_tier || 1 })
      m.set(es.employee_id, list)
    })
    return m
  }, [empSkills, skillNameMap])

  const statusByEmp = useMemo(() => {
    const m = new Map<string, { state: 'AVAILABLE' | 'BOOKED' | 'UNAVAILABLE'; label: string }>()
    if (!targetDate) return m
    unavail.forEach((u) => { if (u.unavailable_date === targetDate) m.set(u.employee_id, { state: 'UNAVAILABLE', label: u.reason || 'Marked Unavailable' }) })
    blackouts.forEach((b) => {
      if (b.start_at && b.start_at.slice(0, 10) <= targetDate && (!b.end_at || b.end_at.slice(0, 10) >= targetDate)) {
        m.set(b.employee_id, { state: 'UNAVAILABLE', label: b.reason || 'Blackout' })
      }
    })
    assigns.forEach((a) => {
      const c = callMap.get(a.call_id)
      const sh = c ? showMap.get(c.show_id) : undefined
      const cDate = c?.call_start ? c.call_start.slice(0, 10) : sh?.start_date
      if (cDate === targetDate) {
        m.set(a.employee_id, { state: 'BOOKED', label: `${a.status === 'confirmed' ? 'Booked' : 'Offered'}: ${sh?.project_name || 'Show'}` })
      }
    })
    return m
  }, [targetDate, unavail, blackouts, assigns, callMap, showMap])

  const filteredCrew = useMemo(() => {
    return crew.filter((c) => {
      const st = statusByEmp.get(c.id)?.state || 'AVAILABLE'
      if (availOnly && st !== 'AVAILABLE') return false
      if (optInOnly && !c.available_911) return false
      if (classFilter !== 'ALL' && (c.roster_classification || '').toUpperCase() !== classFilter) return false
      const mySkills = empSkillMap.get(c.id) || []
      if (selectedSkill && !mySkills.some((s) => s.id === selectedSkill)) return false
      if (search.trim()) {
        const hay = `${c.full_name || ''} ${c.first_name || ''} ${c.last_name || ''} ${c.sen_number || ''} ${c.phone || ''}`.toLowerCase()
        if (!hay.includes(search.toLowerCase())) return false
      }
      return true
    }).sort((a, b) => Number(Boolean(b.available_911)) - Number(Boolean(a.available_911)))
  }, [crew, statusByEmp, availOnly, optInOnly, classFilter, selectedSkill, empSkillMap, search])

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">911 Availability & Emergency Fill</h1>
            <p className="text-xs text-slate-400">Opted-in 911 workers appear first, filtered against live bookings and blackouts</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-amber-400">911 Target Call:</span>
            <select value={targetCallId} onChange={(e) => setTargetCallId(e.target.value)} className="max-w-xs rounded border border-amber-500/50 bg-slate-900 px-3 py-1.5 text-xs text-white">
              <option value="">-- Select Open Call for 1-Click Fill --</option>
              {calls.map((c) => {
                const sh = showMap.get(c.show_id)
                if (!sh) return null
                return <option key={c.id} value={c.id}>{sh.project_name} • {c.call_phase || 'Call'} ({c.call_start?.slice(0, 10) || sh.start_date || 'TBD'})</option>
              })}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 border-t border-slate-800 pt-3 md:grid-cols-6">
          <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <select value={selectedSkill} onChange={(e) => setSelectedSkill(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white">
            <option value="">All Skills</option>
            {skills.map((s) => <option key={s.id} value={s.id}>{s.skill_name || s.skill_code}</option>)}
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white">
            {['ALL', 'A', 'B', 'C', 'OVERHIRE'].map((cl) => <option key={cl} value={cl}>{cl === 'ALL' ? 'All Classes' : `Class ${cl}`}</option>)}
          </select>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, Sen#, Phone..." className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <label className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-400">
            <input type="checkbox" checked={optInOnly} onChange={(e) => setOptInOnly(e.target.checked)} /> 911 Opt-In Only
          </label>
          <label className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-emerald-400">
            <input type="checkbox" checked={availOnly} onChange={(e) => setAvailOnly(e.target.checked)} /> Avail ({filteredCrew.length})
          </label>
        </div>
      </div>

      <div className="space-y-1.5">
        {filteredCrew.slice(0, 60).map((c) => {
          const st = statusByEmp.get(c.id) || { state: 'AVAILABLE', label: 'Ready for 911 Call' }
          const mySkills = empSkillMap.get(c.id) || []
          const badge = st.state === 'AVAILABLE' ? 'bg-emerald-500/20 text-emerald-300' : st.state === 'BOOKED' ? 'bg-amber-500/20 text-amber-300' : 'bg-rose-500/20 text-rose-300'
          return (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#1E293B] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-12 font-mono font-bold text-amber-400">#{c.sen_number || '—'}</span>
                
                {c.available_911 && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950">911 OPT-IN</span>}
                <span className="text-sm font-bold text-white">{c.last_name || ''}, {c.first_name || c.full_name || ''}</span>
                {c.phone && <a href={`tel:${c.phone}`} className="text-slate-300 hover:text-cyan-300">📞 {c.phone}</a>}
                <div className="flex flex-wrap gap-1">
                  {mySkills.map((sk) => <span key={sk.id} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{sk.name} (T{sk.tier})</span>)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded px-2.5 py-1 font-semibold ${badge}`}>{st.label}</span>
                {st.state === 'AVAILABLE' && (
                  <>
                    <button type="button" onClick={() => quick911Dispatch(c.id, 'offered')} className="rounded bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400">+ 911 Offer</button>
                    <button type="button" onClick={() => quick911Dispatch(c.id, 'confirmed')} className="rounded bg-emerald-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-emerald-400">Confirm</button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}