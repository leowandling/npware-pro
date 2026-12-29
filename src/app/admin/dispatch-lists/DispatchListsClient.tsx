'use client'
import { useEffect, useState, useMemo } from 'react'
import { createClient } from '@supabase/supabase-js'
import AdminSubNav from '@/components/AdminSubNav'
import { appToast } from '@/components/AppDialogHost'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

type LabelList = {
  id: string
  name: string
  sort_priority: number | null
  active: boolean
  is_default: boolean
}

type CrewMini = {
  id: string
  first_name: string | null
  last_name: string | null
  seniority_rank: number | null
  city: string | null
}

export default function DispatchListsAdminPage() {
  const [lists, setLists] = useState<LabelList[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set())
  const [crew, setCrew] = useState<CrewMini[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [newName, setNewName] = useState('')
  const [search, setSearch] = useState('')
  const [showAllCrew, setShowAllCrew] = useState(false)
  const loadListsAndCrew = async () => {
    setLoading(true)
    const { data: lData } = await sb
      .from('crew_label_lists')
      .select('id, name, sort_priority, active, is_default')
      .order('sort_priority', { ascending: true })
    const allCrew: CrewMini[] = []
    for (let from = 0; ; from += 1000) {
      const { data: c } = await sb
        .from('crew_members')
        .select('*')
        .order('last_name', { ascending: true })
        .range(from, from + 999)
      if (!c?.length) break
      allCrew.push(...c)
      if (c.length < 1000) break
    }
    const rows = (lData || []) as LabelList[]
    setLists(rows)
    setCrew(allCrew)
    setSelectedId((prev) => prev || rows.find((r) => r.is_default)?.id || rows[0]?.id || '')
    setLoading(false)
  }

  useEffect(() => { void loadListsAndCrew() }, [])

  useEffect(() => {
    if (!selectedId) { setMemberIds(new Set()); return }
    let active = true
    ;(async () => {
      const ids = new Set<string>()
      for (let from = 0; ; from += 1000) {
        const { data } = await sb.from('crew_label_members').select('employee_id').eq('list_id', selectedId).range(from, from + 999)
        if (!data?.length) break
        data.forEach((r) => ids.add(String(r.employee_id)))
        if (data.length < 1000) break
      }
      if (active) setMemberIds(ids)
    })()
    return () => { active = false }
  }, [selectedId])

  const setDefaultList = async (listId: string) => {
    setSaving(true)
    await sb.from('crew_label_lists').update({ is_default: false }).neq('id', listId)
    const { error } = await sb.from('crew_label_lists').update({ is_default: true, active: true }).eq('id', listId)
    setSaving(false)
    if (error) { appToast('Could not update default booking list.'); return }
    setLists((prev) => prev.map((l) => ({ ...l, is_default: l.id === listId, active: l.id === listId ? true : l.active })))
    appToast('Default booking list updated.')
  }
  const createList = async () => {
    const trimmed = newName.trim()
    if (!trimmed) return
    setSaving(true)
    const nextPri = (lists.reduce((m, l) => Math.max(m, l.sort_priority ?? 0), 0)) + 10
    const { data, error } = await sb.from('crew_label_lists').insert({ name: trimmed, sort_priority: nextPri, active: true, is_default: false }).select('id, name, sort_priority, active, is_default').single()
    setSaving(false)
    if (error || !data) { appToast('Could not create dispatch list.'); return }
    setLists((prev) => [...prev, data as LabelList])
    setSelectedId(String(data.id))
    setNewName('')
    appToast('Dispatch list created.')
  }

  const moveMember = async (empId: string, targetListId: string) => {
    if (!selectedId || !targetListId || targetListId === selectedId) return
    setMemberIds((prev) => { const n = new Set(prev); n.delete(empId); return n })
    const { error: delErr } = await sb.from('crew_label_members').delete().eq('list_id', selectedId).eq('employee_id', empId)
    if (delErr) { appToast('Could not remove from current list.'); void loadListsAndCrew(); return }
    const { error: insErr } = await sb.from('crew_label_members').upsert({ list_id: targetListId, employee_id: empId }, { onConflict: 'list_id,employee_id' })
    if (insErr) { appToast('Could not add to destination list.'); void loadListsAndCrew(); return }
    const destName = lists.find((l) => l.id === targetListId)?.name || 'target list'
    appToast('Moved employee to ' + destName + '.')
  }

  const toggleMember = async (empId: string) => {
    if (!selectedId) return
    const inList = memberIds.has(empId)
    setMemberIds((prev) => { const n = new Set(prev); inList ? n.delete(empId) : n.add(empId); return n })
    const { error } = inList
      ? await sb.from('crew_label_members').delete().eq('list_id', selectedId).eq('employee_id', empId)
      : await sb.from('crew_label_members').insert({ list_id: selectedId, employee_id: empId })
    if (error) { appToast('Could not update list membership.'); void loadListsAndCrew() }
  }

  const selectedList = lists.find((l) => l.id === selectedId) || null
  const visibleCrew = useMemo(() => {
    const q = search.trim().toLowerCase()
    return crew.filter((c) => {
      if (!showAllCrew && !q && !memberIds.has(c.id)) return false
      if (!q) return true
      const full = `${c.last_name || ''} ${c.first_name || ''} ${(c as Record<string, unknown>).seniority_number ?? (c as Record<string, unknown>).sen_number ?? c.seniority_rank ?? ''} ${c.city || ''}`.toLowerCase()
      return full.includes(q)
    }).slice(0, 200)
  }, [crew, memberIds, search, showAllCrew])

  return (
    <div className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <AdminSubNav />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-5">
          <h1 className="text-lg font-bold text-white">Dispatch & Referral Lists</h1>
          <p className="mt-1 text-xs text-slate-400">Select the default list that opens automatically in the booking window.</p>
          <div className="mt-3 flex gap-2">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New list name..." className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white" />
            <button type="button" disabled={saving || !newName.trim()} onClick={() => void createList()} className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40">+ Add</button>
          </div>
          <div className="mt-3 space-y-1.5">
            {loading ? <p className="text-xs text-slate-400">Loading lists...</p> : lists.map((l) => (
              <div key={l.id} onClick={() => setSelectedId(l.id)} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs ${selectedId === l.id ? 'border-cyan-500/70 bg-slate-800' : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50'}`}>
                <div>
                  <span className="font-bold text-white">{l.name}</span>
                  {l.is_default && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">Default Booking List</span>}
                </div>
                {!l.is_default && (
                  <button type="button" disabled={saving} onClick={(e) => { e.stopPropagation(); void setDefaultList(l.id) }} className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:border-amber-400">Set Default</button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-cyan-300">{selectedList ? `${selectedList.name} (${memberIds.size} members)` : 'Select a list'}</h2>
            <label className="flex items-center gap-1.5 text-xs text-slate-300"><input type="checkbox" checked={showAllCrew} onChange={(e) => setShowAllCrew(e.target.checked)} /> Show all crew to add</label>
          </div>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, seniority #, or city..." className="mt-2 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white" />
          <div className="mt-3 max-h-[60vh] divide-y divide-slate-800 overflow-y-auto rounded border border-slate-800 bg-slate-950/50">
            {visibleCrew.map((c) => {
              const on = memberIds.has(c.id)
              return (
                <div key={c.id} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <div><span className="mr-2 font-mono text-amber-300">#{String((c as Record<string, unknown>).seniority_number ?? (c as Record<string, unknown>).sen_number ?? c.seniority_rank ?? '-')}</span><span className="font-semibold text-white">{c.last_name}, {c.first_name}</span><span className="ml-2 text-slate-400">{c.city || ''}</span></div>
                  <div className="flex items-center gap-1.5">{on && (<select value="" onChange={(e) => { if (e.target.value) void moveMember(c.id, e.target.value) }} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-amber-200"><option value="">Move to...</option>{lists.filter((l) => l.id !== selectedId).map((l) => (<option key={l.id} value={l.id}>{l.name}</option>))}</select>)}<button type="button" onClick={() => void toggleMember(c.id)} className={`rounded px-2 py-0.5 text-[11px] font-bold ${on ? 'bg-emerald-600/30 text-emerald-300 hover:bg-rose-600/30 hover:text-rose-200' : 'bg-slate-800 text-slate-300 hover:bg-cyan-600 hover:text-white'}`}>{on ? 'Remove' : '+ Add'}</button></div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
