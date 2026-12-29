'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import AdminSubNav from '@/components/AdminSubNav'
import { appAlert, appToast, appConfirm } from '@/components/AppDialogHost'
import { formatDbError } from '@/lib/friendlyErrors'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

function bumpDispatchCacheVer() {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem('np_dispatch_cache_ver', String(Date.now()))
  } catch {
    // ignore storage errors
  }
}

export type LabelList = {
  id: string
  name: string
  priority_order: number | null
  sort_priority: number | null
  sort_order: number | null
  sort_mode: string | null
  badge_color: string | null
  local_id: string | null
  active: boolean
  is_default: boolean
  created_at?: string
}

export type CrewMini = {
  id: string
  first_name: string | null
  last_name: string | null
  seniority_rank: number | null
  sen_number?: number | null
  seniority_number?: number | null
  city: string | null
  phone: string | null
  email: string | null
  is_overhire?: boolean | null
}

const PRESET_BADGE_COLORS = [
  { name: 'Cyan', hex: '#06b6d4', bg: 'bg-cyan-500', text: 'text-cyan-300', border: 'border-cyan-500/60' },
  { name: 'Emerald', hex: '#10b981', bg: 'bg-emerald-500', text: 'text-emerald-300', border: 'border-emerald-500/60' },
  { name: 'Amber', hex: '#f59e0b', bg: 'bg-amber-500', text: 'text-amber-300', border: 'border-amber-500/60' },
  { name: 'Indigo', hex: '#6366f1', bg: 'bg-indigo-500', text: 'text-indigo-300', border: 'border-indigo-500/60' },
  { name: 'Purple', hex: '#a855f7', bg: 'bg-purple-500', text: 'text-purple-300', border: 'border-purple-500/60' },
  { name: 'Rose', hex: '#f43f5e', bg: 'bg-rose-500', text: 'text-rose-300', border: 'border-rose-500/60' },
  { name: 'Blue', hex: '#3b82f6', bg: 'bg-blue-500', text: 'text-blue-300', border: 'border-blue-500/60' },
  { name: 'Slate', hex: '#64748b', bg: 'bg-slate-500', text: 'text-slate-300', border: 'border-slate-500/60' },
]

const SORT_MODE_OPTIONS = [
  { value: 'seniority', label: 'Seniority (Lowest to Highest Sen #)' },
  { value: 'alphabetical', label: 'Alphabetical (Last Name, First Name)' },
  { value: 'tier_seniority', label: 'Referral Tier → Seniority' },
  { value: 'best_fit', label: 'Best-Fit Rank (Wishlist + Venue)' },
  { value: 'manual', label: 'Manual / Custom Order' },
]

function getPriorityNumber(item: LabelList): number {
  return Number(item.priority_order ?? item.sort_priority ?? item.sort_order ?? 999)
}

function sortListsByPriorityThenName(items: LabelList[]): LabelList[] {
  return [...items].sort((a, b) => {
    const pDiff = getPriorityNumber(a) - getPriorityNumber(b)
    if (pDiff !== 0) return pDiff
    return String(a.name || '').localeCompare(String(b.name || ''))
  })
}

export default function DispatchListsAdminPage() {
  const [lists, setLists] = useState<LabelList[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set())
  const [listMemberCounts, setListMemberCounts] = useState<Record<string, number>>({})
  const [crew, setCrew] = useState<CrewMini[]>([])
  const [currentLocalId, setCurrentLocalId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [membersLoading, setMembersLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Creation form state
  const [newName, setNewName] = useState('')
  const [newPriority, setNewPriority] = useState<number | ''>('')
  const [newSortMode, setNewSortMode] = useState('seniority')
  const [newBadgeColor, setNewBadgeColor] = useState('#06b6d4')
  const [showAdvancedCreate, setShowAdvancedCreate] = useState(false)

  // Edit modal state
  const [editingList, setEditingList] = useState<LabelList | null>(null)
  const [editName, setEditName] = useState('')
  const [editPriority, setEditPriority] = useState<number>(10)
  const [editSortMode, setEditSortMode] = useState('seniority')
  const [editBadgeColor, setEditBadgeColor] = useState('#06b6d4')
  const [editIsDefault, setEditIsDefault] = useState(false)
  const [editActive, setEditActive] = useState(true)

  // Member search and filtering
  const [search, setSearch] = useState('')
  const [showAllCrew, setShowAllCrew] = useState(false)
  const [memberTabFilter, setMemberTabFilter] = useState<'ALL' | 'IN_LIST' | 'AVAILABLE'>('ALL')
  const [dragId, setDragId] = useState<string | null>(null)

  // Initial data loading
  useEffect(() => {
    let active = true

    const loadData = async () => {
      try {
        // 1. Resolve current local_id
        const { data: orgData } = await sb.from('org_settings').select('org_id').limit(1).maybeSingle()
        const localId = orgData?.org_id ? String(orgData.org_id) : null
        if (active) setCurrentLocalId(localId)

        // 2. Load active lists from public.crew_label_lists
        const { data: rawLists, error: listError } = await sb
          .from('crew_label_lists')
          .select('*')
          .eq('active', true)

        if (listError) {
          const friendly = formatDbError(listError, 'Could not load dispatch lists from the database.')
          await appAlert(friendly.message, { title: friendly.title })
        }

        // 3. Load all crew members (paginated)
        const allCrew: CrewMini[] = []
        for (let from = 0; ; from += 1000) {
          const { data: batch, error: crewError } = await sb
            .from('crew_members')
            .select('*')
            .order('last_name', { ascending: true })
            .range(from, from + 999)

          if (crewError) {
            break
          }
          if (!batch?.length) break
          allCrew.push(...(batch as CrewMini[]))
          if (batch.length < 1000) break
        }

        // 4. Load member counts per list (paginated)
        const counts: Record<string, number> = {}
        for (let from = 0; ; from += 1000) {
          const { data: mBatch } = await sb
            .from('crew_label_members')
            .select('list_id')
            .range(from, from + 999)

          if (!mBatch?.length) break
          for (const row of mBatch) {
            const lid = String(row.list_id)
            counts[lid] = (counts[lid] || 0) + 1
          }
          if (mBatch.length < 1000) break
        }

        if (!active) return

        // Filter by local_id if column exists and is populated
        const filteredLists = (rawLists || []).filter((l) => {
          if (l.local_id && localId && String(l.local_id).trim() !== localId) {
            return false
          }
          return true
        }) as LabelList[]

        const normalized = filteredLists.map((l) => ({
          ...l,
          priority_order: l.priority_order ?? l.sort_priority ?? l.sort_order ?? 10,
          sort_priority: l.sort_priority ?? l.priority_order ?? 10,
          sort_mode: l.sort_mode || 'seniority',
          badge_color: l.badge_color || '#06b6d4',
          active: l.active ?? true,
          is_default: Boolean(l.is_default),
        }))

        const sorted = sortListsByPriorityThenName(normalized)
        setLists(sorted)
        setListMemberCounts(counts)
        setCrew(allCrew)

        const defaultOrFirst = sorted.find((r) => r.is_default)?.id || sorted[0]?.id || ''
        setSelectedId((prev) => prev || defaultOrFirst)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadData()

    return () => {
      active = false
    }
  }, [])

  // Load member IDs whenever the selected list changes
  useEffect(() => {
    if (!selectedId) {
      return
    }

    let active = true

    const loadMembers = async () => {
      setMembersLoading(true)
      const ids = new Set<string>()
      try {
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb
            .from('crew_label_members')
            .select('employee_id')
            .eq('list_id', selectedId)
            .range(from, from + 999)

          if (error) {
            const friendly = formatDbError(error, 'Could not load list members.')
            await appAlert(friendly.message, { title: friendly.title })
            break
          }
          if (!data?.length) break
          for (const r of data) {
            ids.add(String(r.employee_id))
          }
          if (data.length < 1000) break
        }
      } finally {
        if (active) {
          setMemberIds(ids)
          setListMemberCounts((prev) => ({ ...prev, [selectedId]: ids.size }))
          setMembersLoading(false)
        }
      }
    }

    void loadMembers()

    return () => {
      active = false
    }
  }, [selectedId])

  // Persist reordered list priorities
  const persistOrder = async (reordered: LabelList[]) => {
    const updated = reordered.map((item, idx) => {
      const prio = (idx + 1) * 10
      return {
        ...item,
        priority_order: prio,
        sort_priority: prio,
        sort_order: prio,
      }
    })
    setLists(updated)

    // Attempt updating in Supabase
    await Promise.all(
      updated.map(async (item) => {
        const basePayload: Record<string, unknown> = {
          sort_priority: item.sort_priority,
          sort_order: item.sort_order,
        }
        const extendedPayload: Record<string, unknown> = {
          ...basePayload,
          priority_order: item.priority_order,
        }

        const res = await sb.from('crew_label_lists').update(extendedPayload).eq('id', item.id)
        if (res.error && (res.error.message.includes('column') || res.error.code === '42703')) {
          await sb.from('crew_label_lists').update(basePayload).eq('id', item.id)
        }
      })
    )

    bumpDispatchCacheVer()
    appToast('Dispatch list order saved.')
  }

  const reorderByIndex = async (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= lists.length || fromIdx === toIdx) return
    const copy = [...lists]
    const [moved] = copy.splice(fromIdx, 1)
    copy.splice(toIdx, 0, moved)
    await persistOrder(copy)
  }

  // Set default booking list
  const setDefaultList = async (listId: string) => {
    setSaving(true)
    try {
      // Clear previous default
      await sb.from('crew_label_lists').update({ is_default: false }).neq('id', listId)
      // Set new default
      const { error } = await sb.from('crew_label_lists').update({ is_default: true, active: true }).eq('id', listId)
      if (error) {
        const friendly = formatDbError(error, 'Could not set default booking list.')
        await appAlert(friendly.message, { title: friendly.title })
        return
      }

      setLists((prev) =>
        prev.map((l) => ({
          ...l,
          is_default: l.id === listId,
          active: l.id === listId ? true : l.active,
        }))
      )
      bumpDispatchCacheVer()
      appToast('Default booking list updated.')
    } finally {
      setSaving(false)
    }
  }

  // Create new list
  const createList = async () => {
    const trimmed = newName.trim()
    if (!trimmed) {
      await appAlert('Please enter a name for the new dispatch list.', { title: 'Missing List Name' })
      return
    }

    // Client-side duplicate check
    if (lists.some((l) => l.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      await appAlert(`A dispatch list named "${trimmed}" already exists. Please enter a unique name.`, {
        title: 'List Already Exists',
      })
      return
    }

    setSaving(true)
    try {
      const highestPri = lists.reduce((max, l) => Math.max(max, getPriorityNumber(l)), 0)
      const targetPriority = typeof newPriority === 'number' && newPriority > 0 ? newPriority : highestPri + 10

      const basePayload: Record<string, unknown> = {
        name: trimmed,
        sort_priority: targetPriority,
        sort_order: targetPriority,
        active: true,
        is_default: false,
      }

      const extendedPayload: Record<string, unknown> = {
        ...basePayload,
        priority_order: targetPriority,
        sort_mode: newSortMode || 'seniority',
        badge_color: newBadgeColor || '#06b6d4',
        ...(currentLocalId ? { local_id: currentLocalId } : {}),
      }

      let res = await sb
        .from('crew_label_lists')
        .insert(extendedPayload)
        .select('*')
        .single()

      if (res.error && (res.error.message.includes('column') || res.error.code === '42703')) {
        res = await sb.from('crew_label_lists').insert(basePayload).select('*').single()
      }

      if (res.error || !res.data) {
        const friendly = formatDbError(res.error, 'Could not create dispatch list.')
        await appAlert(friendly.message, { title: friendly.title })
        return
      }

      const created = res.data as LabelList
      const normalizedCreated: LabelList = {
        ...created,
        priority_order: created.priority_order ?? targetPriority,
        sort_priority: created.sort_priority ?? targetPriority,
        sort_mode: created.sort_mode || newSortMode,
        badge_color: created.badge_color || newBadgeColor,
        is_default: Boolean(created.is_default),
      }

      const nextLists = sortListsByPriorityThenName([...lists, normalizedCreated])
      setLists(nextLists)
      setSelectedId(normalizedCreated.id)
      setNewName('')
      setNewPriority('')
      setShowAdvancedCreate(false)
      bumpDispatchCacheVer()
      appToast(`Dispatch list "${trimmed}" created successfully.`)
    } finally {
      setSaving(false)
    }
  }

  // Open edit modal for a list
  const openEditModal = (list: LabelList) => {
    setEditingList(list)
    setEditName(list.name)
    setEditPriority(getPriorityNumber(list))
    setEditSortMode(list.sort_mode || 'seniority')
    setEditBadgeColor(list.badge_color || '#06b6d4')
    setEditIsDefault(Boolean(list.is_default))
    setEditActive(list.active ?? true)
  }

  // Save list edits
  const saveListEdit = async () => {
    if (!editingList) return
    const trimmed = editName.trim()
    if (!trimmed) {
      await appAlert('List name cannot be blank.', { title: 'Invalid List Name' })
      return
    }

    // Check duplicate name against other lists
    const isDup = lists.some(
      (l) => l.id !== editingList.id && l.name.trim().toLowerCase() === trimmed.toLowerCase()
    )
    if (isDup) {
      await appAlert(`Another dispatch list named "${trimmed}" already exists. Please choose a different name.`, {
        title: 'List Name In Use',
      })
      return
    }

    setSaving(true)
    try {
      const prio = Number(editPriority) || 10

      // If making default, clear other defaults first
      if (editIsDefault && !editingList.is_default) {
        await sb.from('crew_label_lists').update({ is_default: false }).neq('id', editingList.id)
      }

      const basePayload: Record<string, unknown> = {
        name: trimmed,
        sort_priority: prio,
        sort_order: prio,
        active: editActive,
        is_default: editIsDefault,
      }

      const extendedPayload: Record<string, unknown> = {
        ...basePayload,
        priority_order: prio,
        sort_mode: editSortMode,
        badge_color: editBadgeColor,
      }

      let res = await sb
        .from('crew_label_lists')
        .update(extendedPayload)
        .eq('id', editingList.id)

      if (res.error && (res.error.message.includes('column') || res.error.code === '42703')) {
        res = await sb.from('crew_label_lists').update(basePayload).eq('id', editingList.id)
      }

      if (res.error) {
        const friendly = formatDbError(res.error, 'Could not save changes to the dispatch list.')
        await appAlert(friendly.message, { title: friendly.title })
        return
      }

      setLists((prev) => {
        const updated = prev.map((l) => {
          if (l.id === editingList.id) {
            return {
              ...l,
              name: trimmed,
              priority_order: prio,
              sort_priority: prio,
              sort_mode: editSortMode,
              badge_color: editBadgeColor,
              active: editActive,
              is_default: editIsDefault,
            }
          }
          if (editIsDefault && l.id !== editingList.id) {
            return { ...l, is_default: false }
          }
          return l
        })
        return sortListsByPriorityThenName(updated)
      })

      setEditingList(null)
      bumpDispatchCacheVer()
      appToast(`Saved changes to "${trimmed}".`)
    } finally {
      setSaving(false)
    }
  }

  // Delete list
  const deleteList = async (list: LabelList) => {
    const confirmed = await appConfirm(
      `Are you sure you want to delete the dispatch list "${list.name}"? Technicians will remain on the general roster.`,
      'Delete Dispatch List',
      'Delete List'
    )
    if (!confirmed) return

    setSaving(true)
    try {
      const { error } = await sb.from('crew_label_lists').delete().eq('id', list.id)
      if (error) {
        const friendly = formatDbError(error, 'Could not delete the dispatch list.')
        await appAlert(friendly.message, { title: friendly.title })
        return
      }

      const nextLists = lists.filter((l) => l.id !== list.id)
      setLists(nextLists)
      if (selectedId === list.id) {
        setSelectedId(nextLists[0]?.id || '')
      }
      bumpDispatchCacheVer()
      appToast(`Deleted dispatch list "${list.name}".`)
    } finally {
      setSaving(false)
    }
  }

  // Move member from current list to another list
  const moveMember = async (empId: string, targetListId: string) => {
    if (!selectedId || !targetListId || targetListId === selectedId) return

    setMemberIds((prev) => {
      const n = new Set(prev)
      n.delete(empId)
      return n
    })

    const { error: delErr } = await sb
      .from('crew_label_members')
      .delete()
      .eq('list_id', selectedId)
      .eq('employee_id', empId)

    if (delErr) {
      const friendly = formatDbError(delErr, 'Could not remove member from current list.')
      await appAlert(friendly.message, { title: friendly.title })
      setMemberIds((prev) => new Set(prev).add(empId))
      return
    }

    const { error: insErr } = await sb
      .from('crew_label_members')
      .upsert({ list_id: targetListId, employee_id: empId }, { onConflict: 'list_id,employee_id' })

    if (insErr) {
      const friendly = formatDbError(insErr, 'Could not add member to target list.')
      await appAlert(friendly.message, { title: friendly.title })
      return
    }

    setListMemberCounts((prev) => ({
      ...prev,
      [selectedId]: Math.max(0, (prev[selectedId] || 1) - 1),
      [targetListId]: (prev[targetListId] || 0) + 1,
    }))

    const destName = lists.find((l) => l.id === targetListId)?.name || 'target list'
    bumpDispatchCacheVer()
    appToast(`Moved employee to ${destName}.`)
  }

  // Toggle member membership in current list
  const toggleMember = async (empId: string) => {
    if (!selectedId) return
    const inList = memberIds.has(empId)

    setMemberIds((prev) => {
      const n = new Set(prev)
      if (inList) {
        n.delete(empId)
      } else {
        n.add(empId)
      }
      return n
    })

    const { error } = inList
      ? await sb.from('crew_label_members').delete().eq('list_id', selectedId).eq('employee_id', empId)
      : await sb.from('crew_label_members').insert({ list_id: selectedId, employee_id: empId })

    if (error) {
      const friendly = formatDbError(error, inList ? 'Could not remove employee from list.' : 'Could not add employee to list.')
      await appAlert(friendly.message, { title: friendly.title })
      // Revert state
      setMemberIds((prev) => {
        const n = new Set(prev)
        if (inList) {
          n.add(empId)
        } else {
          n.delete(empId)
        }
        return n
      })
      return
    }

    setListMemberCounts((prev) => ({
      ...prev,
      [selectedId]: Math.max(0, (prev[selectedId] || 0) + (inList ? -1 : 1)),
    }))

    bumpDispatchCacheVer()
  }

  const selectedList = useMemo(() => {
    return lists.find((l) => l.id === selectedId) || null
  }, [lists, selectedId])

  const visibleCrew = useMemo(() => {
    const q = search.trim().toLowerCase()
    return crew.filter((c) => {
      const inList = memberIds.has(c.id)

      if (memberTabFilter === 'IN_LIST' && !inList) return false
      if (memberTabFilter === 'AVAILABLE' && inList) return false
      if (!showAllCrew && !q && memberTabFilter === 'ALL' && !inList) return false

      if (!q) return true

      const senNum = String(c.seniority_number ?? c.sen_number ?? c.seniority_rank ?? '')
      const full = `${c.last_name || ''} ${c.first_name || ''} ${senNum} ${c.city || ''} ${c.phone || ''} ${c.email || ''}`.toLowerCase()
      return full.includes(q)
    })
  }, [crew, memberIds, search, showAllCrew, memberTabFilter])

  const clearSearch = useCallback(() => {
    setSearch('')
  }, [])

  return (
    <div className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <AdminSubNav />

      {/* Main Container */}
      <div className="mx-auto max-w-7xl space-y-4">
        {/* Top Header Card with Quick List Selector Dropdown */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-xl">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-400 font-bold text-sm">
                📋
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white">Dispatch &amp; Referral Lists</h1>
                <p className="text-xs text-slate-400">
                  Manage referral lists, booking priorities, and badge colors for CallAssignDrawer and Dispatch views.
                </p>
              </div>
            </div>
          </div>

          {/* Quick List Selector Dropdown (Requirement 1) */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dispatch-list-select" className="text-xs font-semibold text-slate-300">
              Active List:
            </label>
            <select
              id="dispatch-list-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={loading || lists.length === 0}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-cyan-300 shadow-inner hover:border-cyan-500 focus:border-cyan-400 focus:outline-none disabled:opacity-50"
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.priority_order ? `#${l.priority_order} - ` : ''}
                  {l.name}
                  {l.is_default ? ' ★ (Default)' : ''} ({listMemberCounts[l.id] || 0} crew)
                </option>
              ))}
            </select>

            {selectedList && (
              <button
                type="button"
                onClick={() => openEditModal(selectedList)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400 hover:text-white"
                title="Edit List Settings"
              >
                ⚙ Edit Settings
              </button>
            )}
          </div>
        </div>

        {/* List Cards / Tabs Bar (Requirement 1) */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 shadow-md">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-slate-300">All Active Dispatch Lists ({lists.length})</span>
            <span>Click any tab to view and assign members</span>
          </div>

          <div className="flex flex-wrap gap-2 overflow-x-auto pb-1">
            {loading ? (
              <div className="py-2 text-xs text-slate-400">Loading lists...</div>
            ) : lists.length === 0 ? (
              <div className="py-2 text-xs text-amber-300">No active dispatch lists found. Create one below to get started.</div>
            ) : (
              lists.map((l, idx) => {
                const isSelected = selectedId === l.id
                const count = listMemberCounts[l.id] || 0
                const colorHex = l.badge_color || '#06b6d4'

                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setSelectedId(l.id)}
                    className={`group flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-all ${
                      isSelected
                        ? 'border-cyan-400 bg-slate-800 text-white shadow-lg ring-1 ring-cyan-400/50'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: colorHex }}
                      title={`Color: ${colorHex}`}
                    />
                    <span className="font-mono text-[10px] text-slate-400">#{l.priority_order ?? idx + 1}</span>
                    <span className="font-bold">{l.name}</span>
                    <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {count}
                    </span>
                    {l.is_default && (
                      <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold text-emerald-300">
                        Default
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* 2-Column Working Layout */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Column: List Catalog, Order & Quick Create */}
          <div className="space-y-4 lg:col-span-5">
            {/* Quick Add Form */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">+ Create New Dispatch List</h2>
                <button
                  type="button"
                  onClick={() => setShowAdvancedCreate(!showAdvancedCreate)}
                  className="text-[11px] text-cyan-400 hover:underline"
                >
                  {showAdvancedCreate ? 'Simple' : 'Options'}
                </button>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void createList()
                    }}
                    placeholder="New list name (e.g. Over Hire, WR List)..."
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={saving || !newName.trim()}
                    onClick={() => void createList()}
                    className="rounded bg-cyan-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                  >
                    + Add List
                  </button>
                </div>

                {showAdvancedCreate && (
                  <div className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400">Priority Order</label>
                        <input
                          type="number"
                          value={newPriority}
                          onChange={(e) => setNewPriority(e.target.value === '' ? '' : Number(e.target.value))}
                          placeholder="Auto (next)"
                          className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Sort Mode</label>
                        <select
                          value={newSortMode}
                          onChange={(e) => setNewSortMode(e.target.value)}
                          className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-white"
                        >
                          {SORT_MODE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-400">Badge Color</label>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {PRESET_BADGE_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setNewBadgeColor(c.hex)}
                            className={`h-5 w-5 rounded-full border transition-transform ${
                              newBadgeColor === c.hex ? 'scale-110 border-white ring-2 ring-white/50' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.name}
                          />
                        ))}
                        <input
                          type="color"
                          value={newBadgeColor}
                          onChange={(e) => setNewBadgeColor(e.target.value)}
                          className="h-6 w-7 cursor-pointer rounded border border-slate-700 bg-transparent p-0.5"
                          title="Custom Color"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* List Catalog with Reordering */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-slate-200">Reorder &amp; Manage Lists</span>
                <span>Drag or use ▲▼ to reorder</span>
              </div>

              <div className="mt-3 space-y-1.5">
                {loading ? (
                  <p className="text-xs text-slate-400">Loading lists...</p>
                ) : lists.length === 0 ? (
                  <p className="text-xs text-slate-500">No dispatch lists yet.</p>
                ) : (
                  lists.map((l, idx) => {
                    const isSelected = selectedId === l.id
                    const colorHex = l.badge_color || '#06b6d4'

                    return (
                      <div
                        key={l.id}
                        draggable
                        onDragStart={() => setDragId(l.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault()
                          if (!dragId || dragId === l.id) return
                          const fromIdx = lists.findIndex((x) => x.id === dragId)
                          setDragId(null)
                          void reorderByIndex(fromIdx, idx)
                        }}
                        onClick={() => setSelectedId(l.id)}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          isSelected
                            ? 'border-cyan-500/80 bg-slate-800'
                            : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            title="Drag to reorder"
                            className="cursor-grab select-none text-slate-500 hover:text-slate-300"
                          >
                            ⋮⋮
                          </span>
                          <input
                            type="number"
                            aria-label="Order"
                            value={l.priority_order ?? idx + 1}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const n = Math.max(1, Number(e.target.value) || 1)
                              const copy = [...lists]
                              copy[idx] = { ...copy[idx], priority_order: n, sort_priority: n }
                              const resort = sortListsByPriorityThenName(copy)
                              void persistOrder(resort)
                            }}
                            className="w-11 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-center font-mono text-[10px] text-cyan-300"
                          />
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: colorHex }}
                          />
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-white">{l.name}</span>
                            {l.is_default && (
                              <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                                Default
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation()
                              void reorderByIndex(idx, idx - 1)
                            }}
                            title="Move up"
                            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-400 disabled:opacity-30"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            disabled={idx === lists.length - 1}
                            onClick={(e) => {
                              e.stopPropagation()
                              void reorderByIndex(idx, idx + 1)
                            }}
                            title="Move down"
                            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-400 disabled:opacity-30"
                          >
                            ▼
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              openEditModal(l)
                            }}
                            title="Edit List Metadata"
                            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 hover:border-cyan-400"
                          >
                            Edit
                          </button>

                          {!l.is_default && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={(e) => {
                                e.stopPropagation()
                                void setDefaultList(l.id)
                              }}
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:border-amber-400"
                            >
                              Set Default
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Member Assignment & Live Roster */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow lg:col-span-7">
            {selectedList ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: selectedList.badge_color || '#06b6d4' }}
                    />
                    <h2 className="text-base font-bold text-white">
                      {selectedList.name}
                      <span className="ml-2 font-mono text-xs font-normal text-cyan-300">
                        ({memberIds.size} technicians)
                      </span>
                    </h2>
                    {selectedList.is_default && (
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        Default Booking List
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedList)}
                      className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-400 hover:text-white"
                    >
                      Settings
                    </button>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={showAllCrew}
                        onChange={(e) => setShowAllCrew(e.target.checked)}
                        className="rounded border-slate-700"
                      />
                      Show full roster
                    </label>
                  </div>
                </div>

                {/* Filter Tabs & Search Bar */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setMemberTabFilter('ALL')}
                      className={`rounded px-2.5 py-1 font-semibold ${
                        memberTabFilter === 'ALL' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {showAllCrew ? 'All Roster' : 'In List'} ({memberIds.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberTabFilter('IN_LIST')}
                      className={`rounded px-2.5 py-1 font-semibold ${
                        memberTabFilter === 'IN_LIST' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      In List Only ({memberIds.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberTabFilter('AVAILABLE')}
                      className={`rounded px-2.5 py-1 font-semibold ${
                        memberTabFilter === 'AVAILABLE' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Available to Add ({Math.max(0, crew.length - memberIds.size)})
                    </button>
                  </div>

                  {/* Search with Magnifying Glass / Clear X on the RIGHT per GEMINI.md standard */}
                  <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, sen #, or city..."
                      className="w-full rounded border border-slate-700 bg-slate-950 pl-3 pr-9 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-2.5">
                      {search ? (
                        <button
                          type="button"
                          onClick={clearSearch}
                          className="text-slate-400 hover:text-white text-xs font-bold"
                          title="Clear search"
                        >
                          ✕
                        </button>
                      ) : (
                        <span className="text-slate-500 text-xs">🔍</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Technicians List Grid */}
                <div className="mt-3 max-h-[60vh] divide-y divide-slate-800/80 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/50">
                  {membersLoading ? (
                    <div className="p-4 text-center text-xs text-slate-400">Loading list members...</div>
                  ) : visibleCrew.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      {search ? (
                        <>No technicians matching &quot;{search}&quot;.</>
                      ) : memberTabFilter === 'IN_LIST' && memberIds.size === 0 ? (
                        <>No technicians assigned to this list yet. Check &quot;Show full roster&quot; above to add crew members.</>
                      ) : (
                        <>No technicians found in this view.</>
                      )}
                    </div>
                  ) : (
                    visibleCrew.map((c) => {
                      const on = memberIds.has(c.id)
                      const sen = c.seniority_number ?? c.sen_number ?? c.seniority_rank ?? '-'

                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between px-3 py-2 text-xs transition-colors ${
                            on ? 'bg-cyan-950/10 hover:bg-slate-800/50' : 'hover:bg-slate-800/30'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-12 shrink-0 font-mono text-[11px] font-bold text-amber-300">
                              #{sen}
                            </span>
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-white">
                                {c.last_name}, {c.first_name}
                              </span>
                              {c.city && <span className="ml-2 text-slate-400 text-[11px]">{c.city}</span>}
                              {c.is_overhire && (
                                <span className="ml-1.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                                  Overhire
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {on && (
                              <select
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) void moveMember(c.id, e.target.value)
                                }}
                                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-amber-200 hover:border-amber-400 focus:outline-none"
                              >
                                <option value="">Move to...</option>
                                {lists
                                  .filter((l) => l.id !== selectedId)
                                  .map((l) => (
                                    <option key={l.id} value={l.id}>
                                      {l.name}
                                    </option>
                                  ))}
                              </select>
                            )}

                            <button
                              type="button"
                              onClick={() => void toggleMember(c.id)}
                              className={`rounded px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                on
                                  ? 'bg-emerald-600/20 text-emerald-300 hover:bg-rose-600/30 hover:text-rose-200 border border-emerald-500/40 hover:border-rose-500/50'
                                  : 'bg-slate-800 text-slate-200 hover:bg-cyan-600 hover:text-white border border-slate-700'
                              }`}
                            >
                              {on ? '✓ In List' : '+ Add'}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                Please select or create a dispatch list on the left.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit List Metadata Modal (Requirement 2) */}
      {editingList && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Edit Dispatch List Settings</h3>
              <button
                type="button"
                onClick={() => setEditingList(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-300">List Name</label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="List name (e.g. Over Hire, WR List)..."
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-300">Priority Order</label>
                  <input
                    type="number"
                    value={editPriority}
                    onChange={(e) => setEditPriority(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <p className="mt-0.5 text-[10px] text-slate-500">Lower numbers appear first.</p>
                </div>

                <div>
                  <label className="font-semibold text-slate-300">Sort Mode</label>
                  <select
                    value={editSortMode}
                    onChange={(e) => setEditSortMode(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    {SORT_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-300">Badge Color</label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {PRESET_BADGE_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setEditBadgeColor(c.hex)}
                      className={`h-6 w-6 rounded-full border transition-all ${
                        editBadgeColor === c.hex ? 'scale-110 border-white ring-2 ring-white/60' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                  <div className="flex items-center gap-1.5 ml-2">
                    <input
                      type="color"
                      value={editBadgeColor}
                      onChange={(e) => setEditBadgeColor(e.target.value)}
                      className="h-7 w-8 cursor-pointer rounded border border-slate-700 bg-transparent p-0.5"
                    />
                    <span className="font-mono text-[11px] text-slate-400">{editBadgeColor}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-800 pt-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsDefault}
                    onChange={(e) => setEditIsDefault(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  <span className="font-medium text-slate-200">
                    Set as Default Booking List
                  </span>
                </label>
                <p className="text-[10px] text-slate-400 ml-5">
                  When enabled, this list automatically loads first when opening the dispatch booking drawer.
                </p>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  <span className="font-medium text-slate-200">Active (Visible in Dispatch)</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => void deleteList(editingList)}
                className="text-xs text-rose-400 hover:text-rose-300 font-medium"
              >
                Delete List
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingList(null)}
                  className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || !editName.trim()}
                  onClick={() => void saveListEdit()}
                  className="rounded bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
