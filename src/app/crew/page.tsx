'use client'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState, useCallback, useMemo, startTransition } from 'react'
import { createClient } from '@/lib/Supabase/client'
import { EmployeeCard } from '@/components/EmployeeCard'
import type { EmployeeEditorRecord } from '@/components/EmployeeEditor'
import { InfractionDrawer } from '@/components/InfractionDrawer'
import { fetchAllEmployeeSkills, type NormalizedEmployeeSkill } from '@/lib/fetchSkills'
import { getSwrCached, invalidateSwrCache, readSwrSync, SWR_KEYS } from '@/lib/swrCache'
import { useSkillEditPermission } from '@/lib/useSkillEditPermission'
import { useCanManageSkills } from '@/lib/useUserRole'
import type { TableRow } from '@/lib/supabase'
import { Eye, EyeOff } from 'lucide-react'
import { formatDbError } from '@/lib/friendlyErrors'
import { appAlert } from '@/components/AppDialogHost'

type StatusLevel = 'ALL' | 'MEMBER' | 'WR' | '911' | 'INACTIVE'
type SortBy = 'NAME' | 'SEN' | 'MEMBER'
type ShowSummary = Pick<TableRow<'shows'>, 'id' | 'job_number' | 'project_name'>

const supabase = createClient()
const PAGE_SIZE = 30

const STANDARD_TIERS = [
  { value: 'MEMBER', label: 'Member' },
  { value: 'A-LIST', label: 'A-List' },
  { value: 'B-LIST', label: 'B-List' },
  { value: 'C-LIST', label: 'C-List' },
  { value: 'OVERHIRE', label: 'Overhire / WR' },
  { value: 'PERMIT', label: 'Permit' },
]

export default function EmployeesPage() {
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>(() => readSwrSync<TableRow<'crew_members'>[]>(SWR_KEYS.CREW) || [])
  const [skills, setSkills] = useState<TableRow<'skills'>[]>(() => readSwrSync<TableRow<'skills'>[]>(SWR_KEYS.SKILLS) || [])
  const [empSkills, setEmpSkills] = useState<NormalizedEmployeeSkill[]>(() => readSwrSync<NormalizedEmployeeSkill[]>(SWR_KEYS.EMPLOYEE_SKILLS) || [])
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

  // Quick-Add form state
  const [nFirst, setNFirst] = useState('')
  const [nLast, setNLast] = useState('')
  const [nPhone, setNPhone] = useState('')
  const [nEmail, setNEmail] = useState('')
  const [nCity, setNCity] = useState('')
  const [nSen, setNSen] = useState('')
  const [nTier, setNTier] = useState('MEMBER')
  const [nSsn, setNSsn] = useState('')
  const [showNssn, setShowNssn] = useState(false)
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<number>>(new Set())
  const [quickSkillSearch, setQuickSkillSearch] = useState('')
  const [formErr, setFormErr] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [savingWorker, setSavingWorker] = useState(false)

  const load = useCallback(async (forceRefresh = false) => {
    const [cr, sk, es, sh] = await Promise.all([
      getSwrCached<TableRow<'crew_members'>[]>(
        SWR_KEYS.CREW,
        () => fetchAllCrew<TableRow<'crew_members'>>(supabase),
        { forceRefresh, onRevalidate: (fresh) => setCrew(fresh) }
      ),
      getSwrCached<TableRow<'skills'>[]>(
        SWR_KEYS.SKILLS,
        async () => {
          const { data } = await supabase.from('skills').select('*').neq('active', false).order('skill_name')
          return (data || []) as TableRow<'skills'>[]
        },
        { forceRefresh, onRevalidate: (fresh) => setSkills(fresh) }
      ),
      getSwrCached<NormalizedEmployeeSkill[]>(
        SWR_KEYS.EMPLOYEE_SKILLS,
        () => fetchAllEmployeeSkills(supabase),
        { forceRefresh, onRevalidate: (fresh) => setEmpSkills(fresh) }
      ),
      supabase.from('shows').select('id, job_number, project_name').order('start_date', { ascending: false }).limit(200),
    ])
    setCrew(cr || []); setSkills(sk || []); setEmpSkills(es || []); setShows((sh.data || []) as ShowSummary[])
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
  const { skillToEmpMap, empToSkillMap, empSkillIdsMap } = useMemo(() => {
    const s2e = new Map<string, Set<string>>()
    const e2s = new Map<string, Set<string>>()
    const arrMap = new Map<string, string[]>()
    for (const es of empSkills) {
      const eid = String(es.employee_id)
      const sid = String(es.skill_id)
      let empSet = s2e.get(sid)
      if (!empSet) { empSet = new Set<string>(); s2e.set(sid, empSet) }
      empSet.add(eid)
      let skSet = e2s.get(eid)
      if (!skSet) { skSet = new Set<string>(); e2s.set(eid, skSet) }
      skSet.add(sid)
      const arr = arrMap.get(eid)
      if (arr) arr.push(sid)
      else arrMap.set(eid, [sid])
    }
    return { skillToEmpMap: s2e, empToSkillMap: e2s, empSkillIdsMap: arrMap }
  }, [empSkills])
  void empToSkillMap

  async function toggleNotify(emp: EmployeeEditorRecord) {
    const next = emp.notify_enabled === false
    setCrew((prev) => prev.map((c) => (String(c.id) === String(emp.id) ? { ...c, notify_enabled: next } : c)))
    const { error } = await supabase.from('crew_members').update({ notify_enabled: next }).eq('id', String(emp.id))
    if (error) {
      const friendly = formatDbError(error)
      await appAlert(friendly.message, { title: friendly.title })
      load()
    }
  }

  async function toggleActive(emp: EmployeeEditorRecord) {
    if (!confirm(`${emp.active === false ? 'Reactivate' : 'Deactivate'} ${emp.last_name}, ${emp.first_name}?`)) return
    const { error } = await supabase.from('crew_members').update({ active: emp.active === false }).eq('id', String(emp.id))
    if (error) {
      const friendly = formatDbError(error)
      await appAlert(friendly.message, { title: friendly.title })
    }
    load()
  }

  function handleSsnInput(val: string) {
    const digits = val.replace(/\D/g, '').slice(0, 9)
    let formatted = digits
    if (digits.length > 5) {
      formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
    } else if (digits.length > 3) {
      formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`
    }
    setNSsn(formatted)
  }

  function toggleQuickSkill(id: number) {
    setSelectedSkillIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function addWorker(e: React.FormEvent) {
    e.preventDefault()
    if (!nLast.trim()) {
      setFormErr('Last Name is required.')
      return
    }
    const digits = nSsn.replace(/\D/g, '')
    if (digits.length > 0 && digits.length !== 9 && digits.length !== 4) {
      setFormErr('SSN must be 9 digits (or last 4 digits) if entered.')
      return
    }
    if (selectedSkillIds.size === 0) {
      setFormErr('Please select at least one skill for this technician.')
      return
    }

    setFormErr(null)
    setSavingWorker(true)

    const isMemberTier = ['MEMBER', 'A-LIST', 'B-LIST', 'C-LIST'].includes(nTier.toUpperCase())
    const last4 = digits.length >= 4 ? digits.slice(-4) : (digits || null)

    const { data: insData, error: insErr } = await supabase
      .from('crew_members')
      .insert({
        first_name: nFirst.trim(),
        last_name: nLast.trim(),
        phone: nPhone.trim() || null,
        email: nEmail.trim() ? nEmail.trim() : null,
        city: nCity.trim() || null,
        sen_number: nSen.trim() ? Number(nSen.trim()) : null,
        roster_classification: nTier.trim().toUpperCase(),
        is_overhire: !isMemberTier,
        home_local_code: isMemberTier ? '134' : null,
        last4_ssn: last4,
        active: true,
        notify_enabled: true,
      })
      .select('id')
      .single()

    if (insErr || !insData) {
      setSavingWorker(false)
      const friendly = formatDbError(insErr)
      setFormErr(friendly.message)
      await appAlert(friendly.message, { title: friendly.title })
      return
    }

    const newEmpId = String(insData.id)
    if (selectedSkillIds.size > 0) {
      const { error: skillErr } = await supabase.from('employee_skills').insert(
        Array.from(selectedSkillIds).map((sid) => ({
          employee_id: newEmpId,
          skill_id: Number(sid),
          priority_tier: 1,
        }))
      )
      if (skillErr) {
        setSavingWorker(false)
        const friendly = formatDbError(skillErr)
        setFormErr(friendly.message)
        await appAlert(friendly.message, { title: friendly.title })
        return
      }
    }

    setSavingWorker(false)
    setFormSuccess(`Successfully added ${nLast}, ${nFirst} with ${selectedSkillIds.size} skill(s).`)
    setNFirst('')
    setNLast('')
    setNPhone('')
    setNEmail('')
    setNCity('')
    setNSen('')
    setNTier('MEMBER')
    setNSsn('')
    setSelectedSkillIds(new Set())
    setAdding(false)
    await Promise.all([invalidateSwrCache(SWR_KEYS.CREW), invalidateSwrCache(SWR_KEYS.EMPLOYEE_SKILLS)])
    load(true)
    setTimeout(() => setFormSuccess(null), 4000)
  }

  const filtered = useMemo(() => {
    const skillEmpSet = skillFilter ? skillToEmpMap.get(String(skillFilter)) : null
    const q = search.trim().toLowerCase()
    return crew.filter((c) => {
      if (statusLevel === 'INACTIVE') { if (c.active !== false) return false } else if (c.active === false) return false
      if (statusLevel === 'MEMBER' && c.is_overhire) return false
      if (statusLevel === 'WR' && !c.is_overhire) return false
      if (statusLevel === '911' && !c.available_911) return false
      if (skillFilter && !skillEmpSet?.has(String(c.id))) return false
      if (q) {
        const hay = `${c.full_name || ''} ${c.first_name || ''} ${c.last_name || ''} ${c.sen_number || ''} ${c.phone || ''} ${c.email || ''} ${c.cs_notes || ''} ${c.city || ''} ${c.postal_code || ''} ${c.certifications || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    }).sort((a, b) => sortBy === 'SEN' ? (a.sen_number ?? 99999) - (b.sen_number ?? 99999) : sortBy === 'MEMBER' ? Number(Boolean(a.is_overhire)) - Number(Boolean(b.is_overhire)) : (a.last_name || '').localeCompare(b.last_name || ''))
  }, [crew, statusLevel, sortBy, skillFilter, skillToEmpMap, search])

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
            <select value={statusLevel} onChange={(e) => { const v = e.target.value as StatusLevel; startTransition(() => { setStatusLevel(v); setPage(1) }) }} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-white">
              <option value="ALL">All Active</option><option value="MEMBER">Member List</option><option value="WR">WR List (Overhire)</option><option value="911">911 Opt-In Only</option><option value="INACTIVE">Inactive</option>
            </select>
            <select value={sortBy} onChange={(e) => { const v = e.target.value as SortBy; startTransition(() => setSortBy(v)) }} className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-white">
              <option value="NAME">Sort: Last, First</option><option value="SEN">Sort: Seniority #</option><option value="MEMBER">Sort: Members First</option>
            </select>
            <select value={skillFilter} onChange={(e) => { const v = e.target.value; startTransition(() => { setSkillFilter(v); setPage(1) }) }} className="max-w-[200px] rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-cyan-200">
              <option value="">All 250 Skills...</option>
              {skills.map((s) => <option key={s.id} value={String(s.id)}>{s.skill_name}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={showSkillsRow} onChange={(e) => setShowSkillsRow(e.target.checked)} /> Show Skill Badges</label>
        </div>
        {formSuccess && (
          <div className="rounded border border-emerald-500/60 bg-emerald-950/70 px-3 py-2 text-xs text-emerald-200">
            {formSuccess}
          </div>
        )}
        {formErr && (
          <div className="rounded border border-rose-500/60 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
            {formErr}
          </div>
        )}
        {canManage && adding && (
          <form onSubmit={addWorker} className="space-y-3 rounded-lg border border-emerald-500/40 bg-slate-900 p-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-emerald-400">+ Quick Add New Technician (Roster Intake)</h3>
              <button type="button" onClick={() => setAdding(false)} className="text-slate-400 hover:text-white text-xs">Cancel</button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
              <input
                value={nFirst}
                onChange={(e) => setNFirst(e.target.value)}
                placeholder="First Name"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                required
                value={nLast}
                onChange={(e) => setNLast(e.target.value)}
                placeholder="Last Name *"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                value={nPhone}
                onChange={(e) => setNPhone(e.target.value)}
                placeholder="Cell Phone"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                value={nEmail}
                onChange={(e) => setNEmail(e.target.value)}
                placeholder="Email Address"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
              <input
                value={nCity}
                onChange={(e) => setNCity(e.target.value)}
                placeholder="City"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <select
                value={nTier}
                onChange={(e) => setNTier(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                {STANDARD_TIERS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
              <input
                type="number"
                value={nSen}
                onChange={(e) => setNSen(e.target.value)}
                placeholder="Seniority # (optional)"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <div className="relative flex items-center">
                <input
                  type={showNssn ? 'text' : 'password'}
                  value={nSsn}
                  onChange={(e) => handleSsnInput(e.target.value)}
                  placeholder="SSN (XXX-XX-XXXX)"
                  maxLength={11}
                  className="w-full rounded border border-slate-700 bg-slate-950 py-1.5 pl-2.5 pr-8 text-xs text-white placeholder-slate-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowNssn(!showNssn)}
                  className="absolute right-2 text-slate-400 hover:text-white"
                  title={showNssn ? 'Hide SSN' : 'Show SSN'}
                >
                  {showNssn ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Initial Skill Picker */}
            <div className="space-y-1.5 rounded border border-slate-800 bg-slate-950 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-cyan-300">
                  Initial Skill(s) Assignment * <span className="font-normal text-slate-400">({selectedSkillIds.size} selected)</span>
                </span>
                <input
                  value={quickSkillSearch}
                  onChange={(e) => setQuickSkillSearch(e.target.value)}
                  placeholder="Filter skills..."
                  className="w-48 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                />
              </div>
              <div className="max-h-36 overflow-y-auto rounded border border-slate-800 bg-slate-900 p-2 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                {skills
                  .filter((s) => {
                    const q = quickSkillSearch.trim().toLowerCase()
                    if (!q) return true
                    return (s.skill_name || '').toLowerCase().includes(q) || (s.skill_code || '').toLowerCase().includes(q)
                  })
                  .map((s) => {
                    const sId = Number(s.id)
                    const isSelected = selectedSkillIds.has(sId)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleQuickSkill(sId)}
                        className={`flex items-center justify-between rounded px-2 py-1 text-left text-[11px] transition ${
                          isSelected
                            ? 'bg-cyan-500/20 border border-cyan-400 text-cyan-200 font-bold'
                            : 'bg-slate-800/80 border border-slate-700/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{s.skill_name}</span>
                        <span className="ml-1 text-[10px] font-mono">{isSelected ? '✓' : '+'}</span>
                      </button>
                    )
                  })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingWorker}
                className="rounded bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {savingWorker ? 'Saving...' : 'Save Technician & Skills'}
              </button>
            </div>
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
