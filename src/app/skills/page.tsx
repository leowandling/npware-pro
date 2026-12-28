'use client'
import { appPrompt, appToast } from '@/components/AppDialogHost'
import HelpTip from '@/components/HelpTip'
import { gridCellProps } from '@/lib/tableNav'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllEmployeeSkills, type NormalizedEmployeeSkill } from '@/lib/fetchSkills'
import type { TableRow } from '@/lib/supabase'

type RosterWorker = TableRow<'crew_members'> & { tier: number }
import { useCanManageSkills, useIsAdmin } from '@/lib/useUserRole'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default function SkillsPage() {
  const [skills, setSkills] = useState<TableRow<'skills'>[]>([])
  const [empSkills, setEmpSkills] = useState<NormalizedEmployeeSkill[]>([])
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>([])
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | ''>('')
  const [newName, setNewName] = useState('')
  const [newLvl, setNewLvl] = useState<number | ''>('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const canManageSkills = useCanManageSkills(supabase)
  const isAdmin = useIsAdmin(supabase)

  const load = useCallback(async () => {
    const [sk, es, cr] = await Promise.all([
      supabase.from('skills').select('*').neq('active', false).order('skill_name'),
      fetchAllEmployeeSkills(supabase),
      fetchAllCrew<TableRow<'crew_members'>>(supabase).then((data) => ({ data })),
    ])
    const list = (sk.data || []) as TableRow<'skills'>[]
    setSkills(list); setEmpSkills(es); setCrew(cr.data || [])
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

  const crewMap = useMemo(() => new Map(crew.map((c) => [c.id, c])), [crew])
  const workersBySkill = useMemo(() => {
    const m = new Map<number, RosterWorker[]>()
    empSkills.forEach((es) => {
      const w = crewMap.get(es.employee_id)
      if (!w) return
      const arr = m.get(es.skill_id) || []
      arr.push({ ...w, tier: es.priority_tier || 1 })
      m.set(es.skill_id, arr)
    })
    return m
  }, [empSkills, crewMap])

  async function addSkill(e?: React.FormEvent) {
    e?.preventDefault?.(); const title = (newName.trim() || search.trim()); if (!title) return; setNewName(title); setNewLvl(""); setConfirmOpen(true)
  } async function commitNewSkill() { const rawT = newName.trim(); const title = rawT ? rawT.charAt(0).toUpperCase() + rawT.slice(1) : ''; if (!title || !newLvl) { appToast("Please select a Pay Level (1-12) first."); return } const lvl = Number(newLvl); const code = title.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 32); let res = await supabase.from("skills").insert({ skill_name: title, skill_code: code, level_number: lvl }).select().single(); if (res.error) res = await supabase.from("skills").insert({ skill_name: title, skill_code: code }).select().single(); if (res.error) { appToast("Add failed: " + res.error.message); return } await supabase.from("positions").insert({ position_code: code, position_title: title, department: "Stagehand", level_number: lvl }); setConfirmOpen(false); setNewLvl(""); setNewName(""); setSearch(""); await load(); if (res.data?.id) setSelectedId(res.data.id); appToast("Saved " + title + " at Level " + lvl)
    setNewName(''); load()
  }

  async function renameSkill(sk: TableRow<'skills'>) {
    const next = (await appPrompt('Rename Skill', sk.skill_name))?.trim()
    if (!next || next === sk.skill_name) return
    const code = next.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32)
    await supabase.from('skills').update({ skill_name: next, skill_code: code }).eq('id', sk.id)
    await supabase.from('positions').update({ position_title: next, position_code: code }).ilike('position_title', sk.skill_name)
    setSkills((prev) => prev.map((x) => (x.id === sk.id ? { ...x, skill_name: next, skill_code: code } : x)))
  }

  async function updateSkillLevel(sk: TableRow<'skills'>, lvl: number) {
    await supabase.from('skills').update({ level_number: lvl }).eq('id', sk.id)
    await supabase.from('positions').update({ level_number: lvl }).ilike('position_title', sk.skill_name)
    setSkills((prev) => prev.map((x) => (x.id === sk.id ? { ...x, level_number: lvl } : x)))
  }
  const filteredSkills = skills.filter((s) => !search.trim() || `${s.skill_name} ${s.skill_code}`.toLowerCase().includes(search.toLowerCase()))
  const activeSkill = skills.find((s) => s.id === selectedId)
  const roster = (typeof selectedId === 'number' ? workersBySkill.get(selectedId) || [] : []).sort((a, b) => (a.sen_number ?? 99999) - (b.sen_number ?? 99999))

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
            const count = (workersBySkill.get(sk.id) || []).length
            return (
              <button key={sk.id} type="button" {...gridCellProps('skills-matrix', idx, 0)} onFocus={() => setSelectedId(sk.id)} onClick={() => setSelectedId(sk.id)} className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs ${selectedId === sk.id ? 'bg-amber-500 font-bold text-slate-950' : 'bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>
                <span className="truncate"><span className="mr-1.5 rounded bg-slate-950/40 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">L{sk.level_number || 1}</span>{sk.skill_name}</span>
                <span className={`ml-2 rounded px-2 py-0.5 font-mono text-[11px] ${selectedId === sk.id ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-cyan-300'}`}>{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4 lg:col-span-7">
        <div className="border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-white">{activeSkill?.skill_name || 'Select a Skill'}</h2>{activeSkill && (<div className="flex flex-wrap items-center gap-2">{isAdmin ? (<label className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300"><span>Default Level:</span><select value={Number(activeSkill.level_number || 1)} onChange={async (e) => { const lvl = Number(e.target.value); if (!window.confirm(`Change global default pay level for ${activeSkill.skill_name} across ALL venues from L${activeSkill.level_number || 1} to L${lvl}?`)) return; await updateSkillLevel(activeSkill, lvl); appToast(`Updated ${activeSkill.skill_name} to Level ${lvl}`); }} className="rounded bg-slate-950 px-1.5 py-0.5 text-amber-300 focus:outline-none [color-scheme:dark]">{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>L{n}</option>)}</select><HelpTip title="Default Pay Level">Sets the default pay level (L1?L12) across Skills & Positions. To override a rate for one contract only, use Admin ? Rate Sheets.</HelpTip></label>) : (<span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300">Pay Level: L{activeSkill.level_number || 1}<HelpTip title="Locked Default Pay Level">Global default pay levels are locked to Admin only so rates stay consistent across all venues. Stewards can adjust one-off rates directly on a show row.</HelpTip></span>)}<button type="button" onClick={() => renameSkill(activeSkill)} className="rounded bg-slate-800 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-slate-700">Rename</button></div>)}</div>
          <p className="text-xs text-slate-400">{roster.length} qualified active workers â€¢ Sorted by Seniority #</p>
        </div>
        <div className="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
          {roster.map((w) => (
            <div key={w.id} className="flex items-center justify-between rounded bg-slate-900 px-3 py-2 text-xs">
              <div className="flex items-center gap-2.5">
                <span className="w-12 font-mono font-bold text-amber-400">#{w.sen_number ?? 'â€”'}</span>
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





