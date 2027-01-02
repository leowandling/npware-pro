'use client'
import { appPrompt, appToast } from '@/components/AppDialogHost'
import HelpTip from '@/components/HelpTip'
import { gridCellProps } from '@/lib/tableNav'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState, useCallback, useMemo, startTransition } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllEmployeeSkills, type NormalizedEmployeeSkill } from '@/lib/fetchSkills'
import { getSwrCached, invalidateSwrCache, readSwrSync, SWR_KEYS } from '@/lib/swrCache'
import type { TableRow } from '@/lib/supabase'
import { useCanManageSkills, useIsAdmin } from '@/lib/useUserRole'

type RosterWorker = TableRow<'crew_members'> & { tier: number }

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default function SkillsPage() {
  const [skills, setSkills] = useState<TableRow<'skills'>[]>(() => readSwrSync<TableRow<'skills'>[]>(SWR_KEYS.SKILLS) || [])
  const [empSkills, setEmpSkills] = useState<NormalizedEmployeeSkill[]>(() => readSwrSync<NormalizedEmployeeSkill[]>(SWR_KEYS.EMPLOYEE_SKILLS) || [])
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>(() => readSwrSync<TableRow<'crew_members'>[]>(SWR_KEYS.CREW) || [])
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | ''>(() => {
    const cached = readSwrSync<TableRow<'skills'>[]>(SWR_KEYS.SKILLS)
    return cached && cached.length > 0 ? cached[0].id : ''
  })
  const [newName, setNewName] = useState('')
  const [newLvl, setNewLvl] = useState<number | ''>('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const canManageSkills = useCanManageSkills(supabase)
  const isAdmin = useIsAdmin(supabase)

  const load = useCallback(async (forceRefresh = false) => {
    const [list, es, cr] = await Promise.all([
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
      getSwrCached<TableRow<'crew_members'>[]>(
        SWR_KEYS.CREW,
        () => fetchAllCrew<TableRow<'crew_members'>>(supabase),
        { forceRefresh, onRevalidate: (fresh) => setCrew(fresh) }
      ),
    ])
    setSkills(list); setEmpSkills(es); setCrew(cr)
    if (!selectedId && list.length > 0) setSelectedId(list[0].id)
  }, [selectedId])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const { skillToEmpMap, empToSkillMap, tierByEmpSkill } = useMemo(() => {
    const s2e = new Map<string, Set<string>>()
    const e2s = new Map<string, Set<string>>()
    const tiers = new Map<string, number>()
    for (const es of empSkills) {
      const sid = String(es.skill_id)
      const eid = String(es.employee_id)
      if (!crewMap.has(eid)) continue
      let empSet = s2e.get(sid)
      if (!empSet) { empSet = new Set<string>(); s2e.set(sid, empSet) }
      empSet.add(eid)
      let skSet = e2s.get(eid)
      if (!skSet) { skSet = new Set<string>(); e2s.set(eid, skSet) }
      skSet.add(sid)
      tiers.set(`${eid}:${sid}`, es.priority_tier || 1)
    }
    return { skillToEmpMap: s2e, empToSkillMap: e2s, tierByEmpSkill: tiers }
  }, [empSkills, crewMap])
  void empToSkillMap

  async function addSkill(e?: React.FormEvent) {
    e?.preventDefault?.(); const title = (newName.trim() || search.trim()); if (!title) return; setNewName(title); setNewLvl(""); setConfirmOpen(true)
  }
  async function commitNewSkill() {
    const rawT = newName.trim()
    const title = rawT ? rawT.charAt(0).toUpperCase() + rawT.slice(1) : ''
    if (!title || !newLvl) { appToast("Please select a Pay Level (1-12) first."); return }
    const lvl = Number(newLvl)
    const code = title.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 32)
    let res = await supabase.from("skills").insert({ skill_name: title, skill_code: code, level_number: lvl }).select().single()
    if (res.error) res = await supabase.from("skills").insert({ skill_name: title, skill_code: code }).select().single()
    if (res.error) { appToast("Add failed: " + res.error.message); return }
    await supabase.from("positions").insert({ position_code: code, position_title: title, department: "Stagehand", level_number: lvl })
    await Promise.all([invalidateSwrCache(SWR_KEYS.SKILLS), invalidateSwrCache(SWR_KEYS.POSITIONS)])
    setConfirmOpen(false); setNewLvl(""); setNewName(""); setSearch("")
    await load(true)
    if (res.data?.id) setSelectedId(res.data.id)
    appToast("Saved " + title + " at Level " + lvl)
  }

  async function renameSkill(sk: TableRow<'skills'>) {
    const next = (await appPrompt('Rename Skill', sk.skill_name))?.trim()
    if (!next || next === sk.skill_name) return
    const code = next.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32)
    await supabase.from('skills').update({ skill_name: next, skill_code: code }).eq('id', sk.id)
    await supabase.from('positions').update({ position_title: next, position_code: code }).ilike('position_title', sk.skill_name)
    setSkills((prev) => prev.map((x) => (x.id === sk.id ? { ...x, skill_name: next, skill_code: code } : x)))
    void invalidateSwrCache(SWR_KEYS.SKILLS)
    void invalidateSwrCache(SWR_KEYS.POSITIONS)
  }

  async function updateSkillLevel(sk: TableRow<'skills'>, lvl: number) {
    await supabase.from('skills').update({ level_number: lvl }).eq('id', sk.id)
    await supabase.from('positions').update({ level_number: lvl }).ilike('position_title', sk.skill_name)
    setSkills((prev) => prev.map((x) => (x.id === sk.id ? { ...x, level_number: lvl } : x)))
    void invalidateSwrCache(SWR_KEYS.SKILLS)
    void invalidateSwrCache(SWR_KEYS.POSITIONS)
  }

  const filteredSkills = useMemo(
    () => skills.filter((s) => !search.trim() || `${s.skill_name} ${s.skill_code}`.toLowerCase().includes(search.toLowerCase())),
    [skills, search]
  )
  const activeSkill = useMemo(() => skills.find((s) => s.id === selectedId), [skills, selectedId])
  const roster = useMemo((): RosterWorker[] => {
    if (typeof selectedId !== 'number') return []
    const sid = String(selectedId)
    const empIds = skillToEmpMap.get(sid)
    if (!empIds || empIds.size === 0) return []
    const list: RosterWorker[] = []
    empIds.forEach((eid) => {
      const w = crewMap.get(eid)
      if (w) list.push({ ...w, tier: tierByEmpSkill.get(`${eid}:${sid}`) || 1 })
    })
    return list.sort((a, b) => (a.sen_number ?? 99999) - (b.sen_number ?? 99999))
  }, [selectedId, skillToEmpMap, crewMap, tierByEmpSkill])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4 lg:col-span-5">
        <h1 className="flex items-center gap-1.5 text-lg font-bold text-white"><span>Skills Matrix ({skills.length})</span><HelpTip title="Skills Matrix & Dispatch Eligibility">Select any skill on the left to view all qualified active crew sorted by seniority. Dispatchers filter eligible crew by these skills when filling calls.</HelpTip></h1>
        <input value={search} onChange={(e) => { setSearch(e.target.value); setNewName(e.target.value) }} placeholder="Search skills or type a new one to add..." className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" />
        {canManageSkills && <form onSubmit={addSkill} className="flex gap-1.5">
          <input value={newName} onChange={(e) => { setNewName(e.target.value); setSearch(e.target.value) }} placeholder="New skill or cert..." className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <button type="button" onClick={() => addSkill()} className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950">+ Add</button>
        </form>}
        <div className="max-h-[65vh] space-y-1 overflow-y-auto pr-1">
          {filteredSkills.map((sk, idx) => {
            const count = skillToEmpMap.get(String(sk.id))?.size || 0
            return (
              <button key={sk.id} type="button" {...gridCellProps('skills-matrix', idx, 0)} onFocus={() => startTransition(() => setSelectedId(sk.id))} onClick={() => startTransition(() => setSelectedId(sk.id))} className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs ${selectedId === sk.id ? 'bg-amber-500 font-bold text-slate-950' : 'bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>
                <span className="truncate"><span className="mr-1.5 rounded bg-slate-950/40 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">L{sk.level_number || 1}</span>{sk.skill_name}</span>
                <span className={`ml-2 rounded px-2 py-0.5 font-mono text-[11px] ${selectedId === sk.id ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-cyan-300'}`}>{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4 lg:col-span-7">
        <div className="border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-white">{activeSkill?.skill_name || 'Select a Skill'}</h2>{activeSkill && (<div className="flex flex-wrap items-center gap-2">{isAdmin ? (<label className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300"><span>Default Level:</span><select value={Number(activeSkill.level_number || 1)} onChange={async (e) => { const lvl = Number(e.target.value); if (!window.confirm(`Change global default pay level for ${activeSkill.skill_name} across ALL venues from L${activeSkill.level_number || 1} to L${lvl}?`)) return; await updateSkillLevel(activeSkill, lvl); appToast(`Updated ${activeSkill.skill_name} to Level ${lvl}`); }} className="rounded bg-slate-950 px-1.5 py-0.5 text-amber-300 focus:outline-none [color-scheme:dark]">{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>L{n}</option>)}</select><HelpTip title="Default Pay Level">Sets the default pay level (L1-L12) across Skills &amp; Positions. To override a rate for one contract only, use Admin -&gt; Rate Sheets.</HelpTip></label>) : (<span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300">Pay Level: L{activeSkill.level_number || 1}<HelpTip title="Locked Default Pay Level">Global default pay levels are locked to Admin only so rates stay consistent across all venues. Stewards can adjust one-off rates directly on a show row.</HelpTip></span>)}<button type="button" onClick={() => renameSkill(activeSkill)} className="rounded bg-slate-800 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-slate-700">Rename</button></div>)}</div>
          <p className="text-xs text-slate-400">{roster.length} qualified active workers &bull; Sorted by Seniority #</p>
        </div>
        <div className="space-y-1.5">
          {roster.map((w) => (
            <div key={w.id} className="flex items-center justify-between rounded bg-slate-900 px-3 py-2 text-xs">
              <div className="flex items-center gap-2.5">
                <span className="w-12 font-mono font-bold text-amber-400">#{w.sen_number ?? '—'}</span>
                {!w.is_overhire && <span className="rounded bg-cyan-900/80 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">MEMBER</span>}
                <span className="font-bold text-white">{w.last_name || ''}, {w.first_name || w.full_name}</span>
              </div>
              {w.phone && <a href={`tel:${w.phone}`} className="text-slate-300 hover:text-cyan-300">{w.phone}</a>}
            </div>
          ))}
        </div>
      </div>
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-md space-y-3 rounded-xl border border-amber-500/50 bg-slate-900 p-4 text-slate-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-amber-300">Confirm New Skill &amp; Default Pay Level</h3>
            <p className="text-xs text-slate-300">Select the required Pay Level (1&ndash;12) before saving. Once saved, the level locks here to protect active rate sheets.</p>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white" />
            <select value={newLvl} onChange={(e) => setNewLvl(e.target.value ? Number(e.target.value) : '')} className="w-full rounded border border-amber-500/50 bg-slate-950 px-3 py-2 text-xs font-bold text-amber-300 [color-scheme:dark]">
              <option value="">-- Select Required Pay Level (Level 1 - Level 12) --</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Level {n}</option>)}
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setConfirmOpen(false)} className="rounded bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300">Cancel</button>
              <button type="button" onClick={commitNewSkill} className="rounded bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400">Save New Skill</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
