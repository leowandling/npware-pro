'use client'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'
import { EmployeeCard } from '@/components/EmployeeCard'
import type { EmployeeEditorRecord } from '@/components/EmployeeEditor'
import { InfractionDrawer } from '@/components/InfractionDrawer'
import { fetchAllEmployeeSkills, type NormalizedEmployeeSkill } from '@/lib/fetchSkills'
import { useSkillEditPermission } from '@/lib/useSkillEditPermission'
import { useCanManageSkills } from '@/lib/useUserRole'
import type { TableRow } from '@/lib/supabase'

type StatusLevel = 'ALL' | 'MEMBER' | 'WR' | '911' | 'INACTIVE'
type SortBy = 'NAME' | 'SEN' | 'MEMBER'
type ShowSummary = Pick<TableRow<'shows'>, 'id' | 'job_number' | 'project_name'>

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const PAGE_SIZE = 30

export default function EmployeesPage() {
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>([])
  const [skills, setSkills] = useState<TableRow<'skills'>[]>([])
  const [empSkills, setEmpSkills] = useState<NormalizedEmployeeSkill[]>([])
  const [statusLevel, setStatusLevel] = useState<StatusLevel>('ALL')
  const [sortBy, setSortBy] = useState<SortBy>('NAME')
  const [skillFilter, setSkillFilter] = useState('')
  const [showSkillsRow, setShowSkillsRow] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [shows, setShows] = useState<ShowSummary[]>([])
  const [infModal, setInfModal] = useState<{ empId?: string } | null>(null)
  const canManage = useCanManageSkills(supabase)
  const skillPerm = useSkillEditPermission(supabase)
  const [nFirst, setNFirst] = useState(''); const [nLast, setNLast] = useState(''); const [nPhone, setNPhone] = useState(''); const [nEmail, setNEmail] = useState(''); const [nMember, setNMember] = useState(false)

  const load = useCallback(async () => {
    const [cr, sk, es, sh] = await Promise.all([
      fetchAllCrew<TableRow<'crew_members'>>(supabase).then((data) => ({ data })),
      supabase.from('skills').select('*').neq('active', false).order('skill_name'),
      fetchAllEmployeeSkills(supabase).then((data) => ({ data })),
      supabase.from('shows').select('id, job_number, project_name').order('start_date', { ascending: false }).limit(200),
    ])
    setCrew(cr.data || []); setSkills((sk.data || []) as TableRow<'skills'>[]); setEmpSkills(es.data || []); setShows((sh.data || []) as ShowSummary[])
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    const h = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail
      setSearch(detail || '')
      setPage(1)
    }
    window.addEventListener('npware-search', h)
    return () => {
      active = false
      window.removeEventListener('npware-search', h)
    }
  }, [load])

  const skillNameMap = useMemo(() => new Map(skills.map((s) => [String(s.id), s.skill_name || s.skill_code])), [skills])
  const empSkillIdsMap = useMemo(() => {
    const m = new Map<string, string[]>()
    empSkills.forEach((es) => { const k = String(es.employee_id); const arr = m.get(k) || []; arr.push(String(es.skill_id)); m.set(k, arr) })
    return m
  }, [empSkills])

  async function toggleNotify(emp: EmployeeEditorRecord) {
    const next = emp.notify_enabled === false
    setCrew((prev) => prev.map((c) => (String(c.id) === String(emp.id) ? { ...c, notify_enabled: next } : c)))
    await supabase.from('crew_members').update({ notify_enabled: next }).eq('id', emp.id)
  }

  async function toggleActive(emp: EmployeeEditorRecord) {
    if (!confirm(`${emp.active === false ? 'Reactivate' : 'Deactivate'} ${emp.last_name}, ${emp.first_name}?`)) return
    await supabase.from('crew_members').update({ active: emp.active === false }).eq('id', emp.id)
    load()
  }

  async function addWorker(e: React.FormEvent) {
    e.preventDefault()
    if (!nLast.trim()) return
    await supabase.from('crew_members').insert({
      first_name: nFirst.trim(), last_name: nLast.trim(), phone: nPhone.trim() || null, email: nEmail.trim() || null, is_overhire: !nMember,
      roster_classification: nMember ? 'MEMBER' : 'OVERHIRE', home_local_code: nMember ? 'MEMBER' : null, active: true, notify_enabled: true,
    })
    setNFirst(''); setNLast(''); setNPhone(''); setNEmail(''); setAdding(false); load()
  }

  const filtered = useMemo(() => {
    return crew.filter((c) => {
      if (statusLevel === 'INACTIVE') { if (c.active !== false) return false } else if (c.active === false) return false
      if (statusLevel === 'MEMBER' && c.is_overhire) return false
      if (statusLevel === 'WR' && !c.is_overhire) return false
      if (statusLevel === '911' && !c.available_911) return false
      if (skillFilter && !(empSkillIdsMap.get(String(c.id)) || []).includes(String(skillFilter))) return false
      if (search.trim()) {
        const hay = `${c.full_name || ''} ${c.first_name || ''} ${c.last_name || ''} ${c.sen_number || ''} ${c.phone || ''} ${c.email || ''} ${c.cs_notes || ''} ${c.city || ''} ${c.postal_code || ''} ${c.certifications || ''}`.toLowerCase()
        if (!hay.includes(search.toLowerCase())) return false
      }
      return true
    }).sort((a, b) => sortBy === 'SEN' ? (a.sen_number ?? 99999) - (b.sen_number ?? 99999) : sortBy === 'MEMBER' ? Number(Boolean(a.is_overhire)) - Number(Boolean(b.is_overhire)) : (a.last_name || '').localeCompare(b.last_name || ''))
  }, [crew, statusLevel, sortBy, skillFilter, empSkillIdsMap, search])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-white">Employees <span className="ml-1 text-xs font-normal text-slate-400">({filtered.length})</span></h1>
          <div className="flex flex-wrap items-center gap-2">
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search Name, Sen#, Email, Cell, Notes..." autoFocus className="w-60 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" />
            <button type="button" onClick={() => setInfModal({})} className="rounded border border-rose-500/60 bg-rose-950/70 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900">! Infractions</button>{canManage && <button type="button" onClick={() => setAdding(!adding)} className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950">+ Add new Employee</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select value={statusLevel} onChange={(e) => { setStatusLevel(e.target.value as StatusLevel); setPage(1) }} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-white">
              <option value="ALL">All Active</option><option value="MEMBER">Member List</option><option value="WR">WR List (Overhire)</option><option value="911">911 Opt-In Only</option><option value="INACTIVE">Inactive</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-white">
              <option value="NAME">Sort: Last, First</option><option value="SEN">Sort: Seniority #</option><option value="MEMBER">Sort: Members First</option>
            </select>
            <select value={skillFilter} onChange={(e) => { setSkillFilter(e.target.value); setPage(1) }} className="max-w-[200px] rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-cyan-200">
              <option value="">All 250 Skills...</option>
              {skills.map((s) => <option key={s.id} value={String(s.id)}>{s.skill_name}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={showSkillsRow} onChange={(e) => setShowSkillsRow(e.target.checked)} /> Show Skill Badges</label>
        </div>
        {canManage && adding && (
          <form onSubmit={addWorker} className="grid grid-cols-1 gap-2 rounded border border-emerald-500/40 bg-slate-900 p-3 md:grid-cols-6">
            <input value={nFirst} onChange={(e) => setNFirst(e.target.value)} placeholder="First Name" className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white" />
            <input required value={nLast} onChange={(e) => setNLast(e.target.value)} placeholder="Last Name *" className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white" />
            <input value={nPhone} onChange={(e) => setNPhone(e.target.value)} placeholder="Cell Phone" className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white" />
            <input value={nEmail} onChange={(e) => setNEmail(e.target.value)} placeholder="Email ID" className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white" />
            <label className="flex items-center gap-1.5 px-2 text-xs text-cyan-300"><input type="checkbox" checked={nMember} onChange={(e) => setNMember(e.target.checked)} /> Union Member</label>
            <button type="submit" className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950">Save</button>
          </form>
        )}
      </div>
      <div className="space-y-2">
        {visible.map((c) => <EmployeeCard key={c.id} c={c} mySkillIds={empSkillIdsMap.get(String(c.id)) || []} skillNameMap={skillNameMap} allSkills={skills} showSkillsRow={showSkillsRow} canManage={canManage} canEditSkills={skillPerm.canEditSkillsFor(c.id)} onToggleNotify={toggleNotify} onToggleActive={toggleActive} onReload={load} />)}
      </div>
      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#1E293B] px-4 py-2.5 text-xs text-slate-300">
        <span>Showing {visible.length} of {filtered.length} employees</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Prev</button>
          <span>Page <strong>{safePage}</strong> of {totalPages}</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>
      {infModal && <InfractionDrawer defaultEmpId={infModal.empId} crew={crew} shows={shows} readOnly={!canManage} onClose={() => setInfModal(null)} />}
    </div>
  )
}
