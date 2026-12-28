'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient, type PostgrestError } from '@supabase/supabase-js'
import {
  normalizeAliasKey,
  stripVenueEmployerPrefixes,
  type SkillAliasRecord,
} from '@/lib/parserCore'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface PositionOption {
  id: number
  position_title: string
  level_number: number
}

interface SkillOption {
  id: number
  skill_name: string
  level_number: number
}

interface Props {
  positions: PositionOption[]
  skills: SkillOption[]
  knownPrefixes: string[]
  onFlash?: (msg: string) => void
  onError?: (msg: string | null) => void
}

export default function SkillAliasesManager({
  positions,
  skills,
  knownPrefixes,
  onFlash,
  onError,
}: Props) {
  const [aliases, setAliases] = useState<SkillAliasRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [aliasText, setAliasText] = useState('')
  const [canonicalName, setCanonicalName] = useState('')
  const [selectedPositionId, setSelectedPositionId] = useState<string>('')
  const [selectedSkillId, setSelectedSkillId] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const loadAliases = useCallback(async () => {
    setLoading(true)
    const { data, error } = await sb
      .from('skill_aliases')
      .select('id,alias_text,alias_normalized,canonical_skill_name,position_id,skill_id')
      .order('alias_text')
    setLoading(false)
    if (error) {
      onError?.(`Skill aliases load error: ${error.message}`)
      return
    }
    setAliases((data || []) as SkillAliasRecord[])
  }, [onError])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadAliases()
    })
    return () => {
      active = false
    }
  }, [loadAliases])

  const posById = useMemo(() => {
    const map = new Map<number, PositionOption>()
    for (const p of positions) map.set(p.id, p)
    return map
  }, [positions])

  const skillById = useMemo(() => {
    const map = new Map<number, SkillOption>()
    for (const s of skills) map.set(s.id, s)
    return map
  }, [skills])

  const filteredAliases = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return aliases
    return aliases.filter(
      (a) =>
        a.alias_text.toLowerCase().includes(q) ||
        a.canonical_skill_name.toLowerCase().includes(q)
    )
  }, [aliases, search])

  const resetForm = () => {
    setAliasText('')
    setCanonicalName('')
    setSelectedPositionId('')
    setSelectedSkillId('')
    setEditingId(null)
  }

  const handlePositionPick = (val: string) => {
    setSelectedPositionId(val)
    const pos = positions.find((p) => String(p.id) === val)
    if (pos) {
      const cleanTitle = stripVenueEmployerPrefixes(pos.position_title, knownPrefixes)
      setCanonicalName(cleanTitle)
      const matchedSkill = skills.find(
        (s) => s.skill_name.trim().toLowerCase() === cleanTitle.toLowerCase()
      )
      if (matchedSkill) setSelectedSkillId(String(matchedSkill.id))
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    onError?.(null)

    const rawAlias = aliasText.trim()
    const cleanCanonical = stripVenueEmployerPrefixes(canonicalName.trim(), knownPrefixes)
    const normKey = normalizeAliasKey(rawAlias)

    if (!rawAlias || !normKey) {
      onError?.('Alias text is required (e.g., FOH, Carp, V1).')
      return
    }
    if (!cleanCanonical) {
      onError?.('Canonical skill name is required (without venue/employer prefixes).')
      return
    }

    const autoPos =
      selectedPositionId
        ? Number(selectedPositionId)
        : positions.find(
            (p) => p.position_title.trim().toLowerCase() === cleanCanonical.toLowerCase()
          )?.id ?? null

    const autoSkill =
      selectedSkillId
        ? Number(selectedSkillId)
        : skills.find(
            (s) => s.skill_name.trim().toLowerCase() === cleanCanonical.toLowerCase()
          )?.id ?? null

    setSaving(true)
    const payload = {
      alias_text: rawAlias,
      alias_normalized: normKey,
      canonical_skill_name: cleanCanonical,
      position_id: autoPos,
      skill_id: autoSkill,
    }

    let err: PostgrestError | null = null
    if (editingId) {
      const res = await sb.from('skill_aliases').update(payload).eq('id', editingId)
      err = res.error
    } else {
      const res = await sb
        .from('skill_aliases')
        .upsert(payload, { onConflict: 'alias_normalized' })
      err = res.error
    }
    setSaving(false)

    if (err) {
      onError?.(`Save skill alias failed: ${err.message}`)
      return
    }

    const strippedNote =
      cleanCanonical !== canonicalName.trim()
        ? ` (stripped prefix -> "${cleanCanonical}")`
        : ''
    onFlash?.(`${editingId ? 'Updated' : 'Saved'} alias "${rawAlias}" -> "${cleanCanonical}"${strippedNote}`)
    resetForm()
    await loadAliases()
  }

  const handleEdit = (a: SkillAliasRecord) => {
    setEditingId(a.id || null)
    setAliasText(a.alias_text)
    setCanonicalName(a.canonical_skill_name)
    setSelectedPositionId(a.position_id ? String(a.position_id) : '')
    setSelectedSkillId(a.skill_id ? String(a.skill_id) : '')
  }

  const handleDelete = async (a: SkillAliasRecord) => {
    if (!a.id) return
    if (!confirm(`Delete alias "${a.alias_text}" -> "${a.canonical_skill_name}"?`)) return
    onError?.(null)
    const { error } = await sb.from('skill_aliases').delete().eq('id', a.id)
    if (error) {
      onError?.(`Delete skill alias failed: ${error.message}`)
      return
    }
    setAliases((prev) => prev.filter((x) => x.id !== a.id))
    if (editingId === a.id) resetForm()
    onFlash?.(`Deleted alias "${a.alias_text}"`)
  }

  return (
    <div className="border border-slate-700 rounded p-4 bg-slate-900 text-slate-100 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-amber-300">
            3. Canonical Skill Alias Dictionary ({aliases.length})
          </h2>
          <p className="text-xs text-slate-400">
            Shared by both Rate Sheet AI and Call Sheet AI parsers. Automatically strips venue &amp; employer prefixes so every canonical role stays clean (e.g., &ldquo;FOH&rdquo; &rarr; &ldquo;Audio A1&rdquo;, never &ldquo;Venue Audio A1&rdquo;).
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter aliases or roles..."
          className="border border-slate-700 bg-slate-950 text-slate-100 px-2.5 py-1 rounded text-xs w-56"
        />
      </div>

      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end bg-slate-800/60 p-3 rounded border border-slate-700"
      >
        <label className="lg:col-span-3 space-y-1 text-xs">
          <span className="text-slate-300 block">Shorthand / Alias</span>
          <input
            required
            placeholder="e.g. FOH, Carp, V1, Dept Head"
            value={aliasText}
            onChange={(e) => setAliasText(e.target.value)}
            className="border border-slate-700 bg-slate-900 text-slate-100 px-2.5 py-1.5 rounded w-full"
          />
        </label>

        <label className="lg:col-span-3 space-y-1 text-xs">
          <span className="text-slate-300 block">Canonical Skill Name (No Venue Prefix)</span>
          <input
            required
            placeholder="e.g. Audio A1, Carpenter, Steward"
            value={canonicalName}
            onChange={(e) => setCanonicalName(e.target.value)}
            className="border border-slate-700 bg-slate-900 text-slate-100 px-2.5 py-1.5 rounded w-full"
          />
        </label>

        <label className="lg:col-span-2 space-y-1 text-xs">
          <span className="text-slate-300 block">Link Position (Optional)</span>
          <select
            value={selectedPositionId}
            onChange={(e) => handlePositionPick(e.target.value)}
            className="border border-slate-700 bg-slate-900 text-slate-100 [color-scheme:dark] px-2 py-1.5 rounded w-full"
          >
            <option value="">Auto-match by title</option>
            {positions.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.position_title} (L{p.level_number})
              </option>
            ))}
          </select>
        </label>

        <label className="lg:col-span-2 space-y-1 text-xs">
          <span className="text-slate-300 block">Link Skill (Optional)</span>
          <select
            value={selectedSkillId}
            onChange={(e) => setSelectedSkillId(e.target.value)}
            className="border border-slate-700 bg-slate-900 text-slate-100 [color-scheme:dark] px-2 py-1.5 rounded w-full"
          >
            <option value="">Auto-match by name</option>
            {skills.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.skill_name} (L{s.level_number})
              </option>
            ))}
          </select>
        </label>

        <div className="lg:col-span-2 flex gap-1.5">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded font-semibold text-xs disabled:opacity-50"
          >
            {saving ? 'Saving...' : editingId ? 'Update' : '+ Save Alias'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1.5 rounded text-xs"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <div className="text-xs text-slate-400 py-3">Loading skill aliases...</div>
      ) : filteredAliases.length === 0 ? (
        <div className="text-xs text-slate-400 py-3">
          No skill aliases match your filter. Add shorthand mappings above.
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto rounded border border-slate-800">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-2.5 py-2 border-b border-slate-800">Alias</th>
                <th className="px-2.5 py-2 border-b border-slate-800">Canonical Skill</th>
                <th className="px-2.5 py-2 border-b border-slate-800">Linked Position</th>
                <th className="px-2.5 py-2 border-b border-slate-800">Linked Skill</th>
                <th className="px-2.5 py-2 border-b border-slate-800 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredAliases.map((a) => {
                const pos = a.position_id ? posById.get(a.position_id) : null
                const sk = a.skill_id ? skillById.get(a.skill_id) : null
                return (
                  <tr key={a.id || a.alias_normalized} className="hover:bg-slate-800/50">
                    <td className="px-2.5 py-1.5 font-mono font-semibold text-amber-200">
                      {a.alias_text}
                    </td>
                    <td className="px-2.5 py-1.5 font-semibold text-white">
                      {a.canonical_skill_name}
                    </td>
                    <td className="px-2.5 py-1.5 text-cyan-300">
                      {pos ? `${pos.position_title} (L${pos.level_number})` : <span className="text-slate-500">—</span>}
                    </td>
                    <td className="px-2.5 py-1.5 text-emerald-300">
                      {sk ? `${sk.skill_name} (L${sk.level_number})` : <span className="text-slate-500">—</span>}
                    </td>
                    <td className="px-2.5 py-1.5 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => handleEdit(a)}
                        className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(a)}
                        className="rounded bg-red-950/70 hover:bg-red-700 px-2 py-0.5 text-[10px] font-bold text-red-200"
                      >
                        &times;
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
