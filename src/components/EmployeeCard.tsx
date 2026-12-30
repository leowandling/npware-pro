'use client'
import { useState } from 'react'
import { EmployeeEditor, type EmployeeEditorRecord, type EmployeeSkillOption } from '@/components/EmployeeEditor'
import { createClient } from '@/lib/Supabase/client'

export interface EmployeeCardProps<T extends EmployeeEditorRecord = EmployeeEditorRecord> {
  c: T
  mySkillIds: string[]
  skillNameMap: Map<string, string>
  allSkills: EmployeeSkillOption[]
  showSkillsRow: boolean
  canManage: boolean
  canEditSkills?: boolean
  onToggleNotify: (emp: T) => void | Promise<void>
  onToggleActive: (emp: T) => void | Promise<void>
  onReload: () => void | Promise<void>
}

export function EmployeeCard<T extends EmployeeEditorRecord>({ c, mySkillIds, skillNameMap, allSkills, showSkillsRow, canManage, canEditSkills = false, onToggleNotify, onToggleActive, onReload }: EmployeeCardProps<T>) {
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [localNote, setLocalNote] = useState<string | null>(null)
  const activeNote = localNote !== null ? localNote : String(c.cs_notes || '')
  const saveCsNote = async () => { setNoteSaving(true); const val = noteDraft.trim(); const sb = createClient(); const { error } = await sb.from('crew_members').update({ cs_notes: val || null }).eq('id', String(c.id)); setNoteSaving(false); if (!error) { setLocalNote(val); setEditingNote(false); await onReload() } }
  const initials = `${(c.first_name || 'U')[0]}${(c.last_name || 'N')[0]}`.toUpperCase()

  return (
    <div className="rounded-lg border border-cyan-900/60 bg-[#0F293A] p-3 text-xs shadow-sm">
      <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-12">
        <div className="flex items-center gap-3 lg:col-span-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 font-bold text-cyan-300">{initials}</div>
          <div>
            <div className="text-[10px] text-cyan-300/80">Name:</div>
            <div className="text-sm font-bold text-white">{c.last_name || ''}, {c.first_name || c.full_name || ''}</div>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {!c.is_overhire && <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">MEMBER</span>}
              {c.available_911 && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950">911 ON</span>}
            </div>
          </div>
        </div>

        <div className="space-y-0.5 border-cyan-800/50 lg:col-span-2 lg:border-l lg:pl-3">
          <div className="font-semibold text-cyan-200">{!c.is_overhire ? 'Member List' : 'WR List'}</div>
          <div className="font-mono text-amber-300">Sen: {c.sen_number ?? '—'}</div>
          <div className="text-[11px] text-slate-300">DOH: {c.doh || '—'}</div>
        </div>

        <div className="space-y-0.5 border-cyan-800/50 lg:col-span-2 lg:border-l lg:pl-3">
          <div className="flex items-center gap-1.5 text-cyan-200">
            <span>Email ID:</span>
            {c.email && <button type="button" onClick={() => { navigator.clipboard.writeText(c.email || ''); setCopied(true) }} className="text-emerald-400 hover:text-emerald-300">Copy {copied ? '✓' : ''}</button>}
          </div>
          <div className="truncate text-white">{c.email || '—'}</div>
        </div>

        <div className="space-y-0.5 border-cyan-800/50 lg:col-span-2 lg:border-l lg:pl-3">
          <div className="text-cyan-200">Cell / Phone:</div>
          {c.phone ? <a href={`tel:${c.phone}`} className="font-semibold text-white hover:text-cyan-300">{c.phone}</a> : <span className="text-slate-400">—</span>}{(c.city || c.postal_code) && <div className="truncate font-mono text-[10px] text-cyan-200">{[c.city, c.state, c.postal_code].filter(Boolean).join(' ')}</div>}
        </div>

        <div className="flex items-start justify-between gap-2.5 border-cyan-800/50 lg:col-span-3 lg:border-l lg:pl-3">
          <label className="flex shrink-0 flex-col items-center gap-1 pt-0.5 text-[10px] text-cyan-200">
            <span>Notify</span>
            <input type="checkbox" checked={c.notify_enabled !== false} onChange={() => onToggleNotify(c)} className="h-4 w-4 accent-cyan-400" />
          </label>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] text-cyan-200">CS Notes</div>
            {editingNote ? (
              <div className="mt-0.5 flex flex-col gap-1">
                <textarea rows={3} autoFocus value={noteDraft} disabled={noteSaving} onChange={(e) => setNoteDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void saveCsNote() } if (e.key === 'Escape') { e.preventDefault(); setEditingNote(false) } }} className="w-full rounded border border-amber-500/70 bg-slate-950 px-2 py-1 text-[11px] leading-snug text-amber-100 focus:outline-none" />
                <div className="flex items-center gap-1">
                  <button type="button" disabled={noteSaving} onClick={() => void saveCsNote()} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50">{noteSaving ? 'Saving...' : 'Save'}</button>
                  <button type="button" disabled={noteSaving} onClick={() => setEditingNote(false)} className="rounded bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-600">Cancel</button>
                </div>
              </div>
            ) : (canManage || canEditSkills) ? (
              <button type="button" onClick={() => { setNoteDraft(activeNote); setEditingNote(true) }} title="Click to edit CS Notes" className="w-full cursor-pointer rounded px-1 py-0.5 text-left text-[11px] font-semibold leading-snug whitespace-normal break-words text-amber-300 hover:bg-slate-800/90">
                {activeNote || <span className="font-normal italic text-slate-500">+ Add note</span>}
              </button>
            ) : (
              <div className="text-[11px] font-semibold leading-snug whitespace-normal break-words text-amber-300">{activeNote || '—'}</div>
            )}
          </div>
          {(canManage || canEditSkills) && <div className="flex shrink-0 flex-col gap-1">
            <button type="button" onClick={() => setEditing(!editing)} className="rounded bg-cyan-600/30 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500 hover:text-slate-950">{canManage ? 'Edit' : 'Skills'}</button>
            {canManage && <button type="button" onClick={() => onToggleActive(c)} className="rounded bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white">Archive</button>}
          </div>}
        </div>
      </div>

            {(c.emergency_contact_name || c.osha_expiry || c.forklift_expiry || c.cdl_class || c.certifications) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-cyan-900/40 pt-1.5 text-[11px]">
          {c.emergency_contact_name && <span className="rounded bg-rose-950/70 border border-rose-500/30 px-2 py-0.5 text-rose-200">ICE: <strong>{c.emergency_contact_name}</strong> {c.emergency_contact_phone ? `(${c.emergency_contact_phone})` : ''}</span>}
          {c.cdl_class && <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-cyan-200">CDL: {c.cdl_class}</span>}
          {c.osha_expiry && <span className={`rounded px-2 py-0.5 font-mono ${new Date(c.osha_expiry) < new Date() ? 'bg-rose-600 font-bold text-white' : 'bg-emerald-950 text-emerald-300'}`}>OSHA: {c.osha_expiry}</span>}
          {c.forklift_expiry && <span className={`rounded px-2 py-0.5 font-mono ${new Date(c.forklift_expiry) < new Date() ? 'bg-rose-600 font-bold text-white' : 'bg-emerald-950 text-emerald-300'}`}>Forklift: {c.forklift_expiry}</span>}
          {c.certifications && <span className="rounded bg-slate-800/80 px-2 py-0.5 text-amber-200">Certs: {c.certifications}</span>}
        </div>
      )}
      {showSkillsRow && mySkillIds.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 border-t border-cyan-900/50 pt-2">
          {mySkillIds.slice(0, 14).map((sid: string) => <span key={sid} className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-cyan-100">{skillNameMap.get(sid)}</span>)}
          {mySkillIds.length > 14 && <span className="px-1.5 py-0.5 text-[10px] text-slate-400">+{mySkillIds.length - 14} more</span>}
        </div>
      )}

      {(canManage || canEditSkills) && editing && <EmployeeEditor emp={c} allSkills={allSkills} assignedSkillIds={mySkillIds} canEdit={canManage} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onReload() }} />}
    </div>
  )
}
