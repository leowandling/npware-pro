'use client'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { TableRow } from '@/lib/supabase'

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

type ContactRow = TableRow<'contacts'>
interface LinkedContactRow {
  contact_id: string
  role_label?: string | null
  contacts?: Partial<ContactRow> | null
}

export function ContactLinker({ entityType, entityId }: { entityType: 'employer' | 'venue' | 'show'; entityId: string }) {
  const table = entityType === 'employer' ? 'employer_contacts' : entityType === 'venue' ? 'venue_contacts' : 'show_contacts'
  const fk = entityType === 'employer' ? 'employer_id' : entityType === 'venue' ? 'venue_id' : 'show_id'
  const [linked, setLinked] = useState<LinkedContactRow[]>([])
  const [all, setAll] = useState<ContactRow[]>([])
  const [pickId, setPickId] = useState('')
  const [role, setRole] = useState('')
  const [adding, setAdding] = useState(false)
  const [nf, setNf] = useState({ first_name: '', last_name: '', title_role: '', phone: '', email: '' })

  const load = useCallback(async () => {
    if (!entityId) return
    const [l, c] = await Promise.all([sb.from(table).select('*, contacts(*)').eq(fk, entityId), sb.from('contacts').select('*').order('first_name')])
    setLinked(l.data || []); setAll(c.data || [])
  }, [entityId, table, fk])
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  async function linkExisting() {
    if (!pickId || !entityId) return
    await sb.from(table).upsert({ [fk]: entityId, contact_id: pickId, role_label: role.trim() || null })
    setPickId(''); setRole(''); load()
  }

  async function createAndLink(e: React.FormEvent) {
    e.preventDefault(); if (!nf.first_name.trim()) return
    const { data } = await sb.from('contacts').insert({ first_name: nf.first_name.trim(), last_name: nf.last_name.trim() || null, title_role: nf.title_role.trim() || null, phone: nf.phone.trim() || null, email: nf.email.trim() || null }).select().single()
    if (data) await sb.from(table).insert({ [fk]: entityId, contact_id: data.id, role_label: nf.title_role.trim() || null })
    setNf({ first_name: '', last_name: '', title_role: '', phone: '', email: '' }); setAdding(false); load()
  }
  const linkedIds = new Set(linked.map((x) => String(x.contact_id)))
  const unlinked = all.filter((c) => !linkedIds.has(String(c.id)))

  return (
    <div className="space-y-2 rounded border border-slate-700 bg-slate-950/70 p-2.5 text-xs">
      <div className="flex items-center justify-between"><span className="font-semibold text-cyan-300">Linked Contacts ({linked.length})</span><button type="button" onClick={() => setAdding(!adding)} className="rounded bg-emerald-600/30 border border-emerald-500/40 px-2 py-0.5 text-[11px] font-bold text-emerald-300">{adding ? 'Close' : '+ New Contact'}</button></div>
      <div className="flex flex-wrap gap-1.5">
        {linked.map((l) => { const c = l.contacts || {}; return (
          <span key={l.contact_id} className="inline-flex items-center gap-1.5 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-100">
            <strong>{c.first_name} {c.last_name}</strong>{(l.role_label || c.title_role) && <span className="text-amber-300">({l.role_label || c.title_role})</span>}{c.phone && <span className="text-cyan-300">{c.phone}</span>}
            <button type="button" onClick={async () => { await sb.from(table).delete().eq(fk, entityId).eq('contact_id', l.contact_id); load() }} className="ml-1 text-rose-400 hover:text-rose-200">x</button>
          </span>
        )})}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <select value={pickId} onChange={(e) => setPickId(e.target.value)} className="flex-1 min-w-[160px] rounded border border-slate-700 bg-slate-800 px-2 py-1 [color-scheme:dark]"><option value="">Link existing contact...</option>{unlinked.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''} {c.email ? `(${c.email})` : ''}</option>)}</select>
        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role here (e.g. Prod Mgr)" className="w-36 rounded border border-slate-700 bg-slate-800 px-2 py-1" />
        <button type="button" onClick={linkExisting} className="rounded bg-cyan-600 px-2.5 py-1 font-bold text-white">Link</button>
      </div>
      {adding && (
        <form onSubmit={createAndLink} className="grid grid-cols-2 gap-1.5 pt-1 sm:grid-cols-5">
          <input required value={nf.first_name} onChange={(e) => setNf({ ...nf, first_name: e.target.value })} placeholder="First *" className="rounded border border-slate-700 bg-slate-800 px-2 py-1" />
          <input value={nf.last_name} onChange={(e) => setNf({ ...nf, last_name: e.target.value })} placeholder="Last" className="rounded border border-slate-700 bg-slate-800 px-2 py-1" />
          <input value={nf.title_role} onChange={(e) => setNf({ ...nf, title_role: e.target.value })} placeholder="Title / Role" className="rounded border border-slate-700 bg-slate-800 px-2 py-1" />
          <input value={nf.phone} onChange={(e) => setNf({ ...nf, phone: e.target.value })} placeholder="Phone" className="rounded border border-slate-700 bg-slate-800 px-2 py-1" />
          <div className="flex gap-1"><input value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} placeholder="Email" className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1" /><button type="submit" className="rounded bg-emerald-500 px-2.5 py-1 font-bold text-slate-950">Save</button></div>
        </form>
      )}
    </div>
  )
}