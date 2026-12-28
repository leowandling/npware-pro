'use client'
import { ContactLinker } from '@/components/ContactLinker'
import { VenueMapField, VenueMapPreviewCard, parseCoord } from '@/components/VenueMapField'
import { VenueEditModal } from '@/components/VenueEditModal'
import {
  DEFAULT_VENUE_COLOR,
  VenueColorPicker,
  normalizeHexColor,
} from '@/components/VenueColorPicker'
import { appToast } from '@/components/AppDialogHost'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface VenueRecord {
  id: string
  venue_name: string
  address?: string | null
  phone?: string | null
  dock_instructions?: string | null
  parking_instructions?: string | null
  calendar_color?: string | null
  latitude?: number | null
  longitude?: number | null
  map_url?: string | null
}

interface EmployerRecord {
  id: string
  legal_name: string
}

interface EmployerVenueLink {
  employer_id: string
  venue_id: string
  is_primary?: boolean | null
}

interface VenueFormState {
  venue_name: string
  address: string
  phone: string
  dock_instructions: string
  parking_instructions: string
  employer_id: string
  calendar_color: string
  latitude: number | null
  longitude: number | null
  map_url: string | null
}

const EMPTY: VenueFormState = {
  venue_name: '',
  address: '',
  phone: '',
  dock_instructions: '',
  parking_instructions: '',
  employer_id: '',
  calendar_color: DEFAULT_VENUE_COLOR,
  latitude: null,
  longitude: null,
  map_url: null,
}

export default function VenuesPage() {
  const [rows, setRows] = useState<VenueRecord[]>([])
  const [employers, setEmployers] = useState<EmployerRecord[]>([])
  const [links, setLinks] = useState<EmployerVenueLink[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<VenueFormState>({ ...EMPTY })
  const [editId, setEditId] = useState<string | null>(null)
  const [modalVenue, setModalVenue] = useState<VenueRecord | null>(null)
  const [saving, setSaving] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [v, e, ev] = await Promise.all([
      sb.from('venues').select('*').order('venue_name'),
      sb.from('employers').select('id,legal_name').order('legal_name'),
      sb.from('employer_venues').select('employer_id,venue_id,is_primary'),
    ])
    if (v.error) setErrMsg(`Venues load error: ${v.error.message}`)
    else if (ev.error) setErrMsg(`Employer-venue link error: ${ev.error.message}`)
    setRows((v.data || []) as VenueRecord[])
    setEmployers((e.data || []) as EmployerRecord[])
    setLinks((ev.data || []) as EmployerVenueLink[])
  }, [])

  useEffect(() => {
    let active = true
    const run = async () => {
      if (active) await load()
    }
    void run()
    return () => {
      active = false
    }
  }, [load])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form.venue_name.trim()) return
    setSaving(true)
    setErrMsg(null)

    const payload = {
      venue_name: form.venue_name.trim(),
      address: form.address.trim() || null,
      phone: form.phone.trim() || null,
      dock_instructions: form.dock_instructions.trim() || null,
      parking_instructions: form.parking_instructions.trim() || null,
      calendar_color: normalizeHexColor(form.calendar_color, DEFAULT_VENUE_COLOR),
      latitude: parseCoord(form.latitude),
      longitude: parseCoord(form.longitude),
      map_url: form.map_url?.trim() || null,
    }

    let vid = editId
    if (editId) {
      const { error } = await sb.from('venues').update(payload).eq('id', editId)
      if (error) {
        setSaving(false)
        setErrMsg(`Update venue failed: ${error.message}`)
        return
      }
    } else {
      const { data, error } = await sb.from('venues').insert(payload).select('id').single()
      if (error) {
        setSaving(false)
        setErrMsg(`Create venue failed: ${error.message}`)
        return
      }
      vid = data?.id ? String(data.id) : null
    }

    if (vid) {
      const { error: delErr } = await sb.from('employer_venues').delete().eq('venue_id', vid)
      if (delErr) {
        setSaving(false)
        setErrMsg(`Saved venue, but failed clearing default employer link: ${delErr.message}`)
        await load()
        return
      }
      if (form.employer_id) {
        const { error: insErr } = await sb
          .from('employer_venues')
          .insert({ venue_id: vid, employer_id: form.employer_id, is_primary: true })
        if (insErr) {
          setSaving(false)
          setErrMsg(`Saved venue, but default employer link failed: ${insErr.message}`)
          await load()
          return
        }
      }
    }

    setSaving(false)
    appToast(editId ? 'Venue updated' : 'Venue added')
    setEditId(null)
    setForm({ ...EMPTY })
    await load()
  }

  const filtered = rows.filter(
    (r) =>
      !search.trim() ||
      `${r.venue_name || ''} ${r.address || ''} ${r.dock_instructions || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-white">
            {editId ? 'Edit Venue' : `Venues (${filtered.length})`}
          </h1>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search venue, address, dock..."
            className="w-64 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
          />
        </div>

        {errMsg && (
          <div className="rounded border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
            {errMsg}
          </div>
        )}

        <form onSubmit={save} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <input
              required
              value={form.venue_name}
              onChange={(e) => setForm({ ...form, venue_name: e.target.value })}
              placeholder="Venue Name *"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Venue Phone"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
            <select
              value={form.employer_id}
              onChange={(e) => setForm({ ...form, employer_id: e.target.value })}
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
            >
              <option value="">Default Employer (Optional)</option>
              {employers.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.legal_name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                {saving ? 'Saving...' : editId ? 'Save Venue' : '+ Add Venue'}
              </button>
              {editId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditId(null)
                    setForm({ ...EMPTY })
                    setErrMsg(null)
                  }}
                  className="rounded bg-slate-700 px-2.5 py-1.5 text-xs text-white"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-700/80 bg-slate-950/60 p-2.5">
            <VenueColorPicker
              label="Venue Signature Calendar Color"
              value={form.calendar_color}
              onChange={(hex) => setForm((prev) => ({ ...prev, calendar_color: hex }))}
            />
          </div>

          <VenueMapField
            venueName={form.venue_name}
            address={form.address}
            latitude={form.latitude}
            longitude={form.longitude}
            mapUrl={form.map_url}
            onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          />

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <input
              value={form.dock_instructions}
              onChange={(e) => setForm({ ...form, dock_instructions: e.target.value })}
              placeholder="Loading Dock Instructions"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              value={form.parking_instructions}
              onChange={(e) => setForm({ ...form, parking_instructions: e.target.value })}
              placeholder="Crew Parking Instructions"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
        </form>

        {editId && <ContactLinker entityType="venue" entityId={editId} />}
      </div>

      <div className="space-y-2">
        {filtered.map((r) => {
          const link = links.find((l) => String(l.venue_id) === String(r.id))
          const emp = employers.find((e) => String(e.id) === String(link?.employer_id))
          return (
            <div
              key={r.id}
              className="space-y-2 rounded-lg border border-cyan-900/60 bg-[#0F293A] p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="h-8 w-2 rounded-full"
                    style={{ backgroundColor: normalizeHexColor(r.calendar_color, DEFAULT_VENUE_COLOR) }}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-white">
                      <button
                        type="button"
                        onClick={() => setModalVenue(r)}
                        title="Click to quick-edit venue"
                        className="text-left underline decoration-amber-400/40 underline-offset-2 hover:text-amber-300"
                      >
                        {r.venue_name}
                      </button>
                      <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-300">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: normalizeHexColor(r.calendar_color, DEFAULT_VENUE_COLOR) }}
                        />
                        {normalizeHexColor(r.calendar_color, DEFAULT_VENUE_COLOR)}
                      </span>
                      {emp && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          Default: {emp.legal_name}
                        </span>
                      )}
                    </div>
                    <div className="text-cyan-200">
                      {r.address || 'No address'} {r.phone ? `| ${r.phone}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-amber-300">Dock: {r.dock_instructions || '-'}</div>
                    <div className="text-slate-300">Parking: {r.parking_instructions || '-'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalVenue(r)}
                    className="rounded bg-slate-800 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditId(r.id)
                      setErrMsg(null)
                      setForm({
                        venue_name: r.venue_name || '',
                        address: r.address || '',
                        phone: r.phone || '',
                        dock_instructions: r.dock_instructions || '',
                        parking_instructions: r.parking_instructions || '',
                        employer_id: link?.employer_id || '',
                        calendar_color: normalizeHexColor(r.calendar_color, DEFAULT_VENUE_COLOR),
                        latitude: parseCoord(r.latitude),
                        longitude: parseCoord(r.longitude),
                        map_url: r.map_url || null,
                      })
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    Contacts
                  </button>
                </div>
              </div>

              <VenueMapPreviewCard
                venueName={r.venue_name}
                address={r.address}
                latitude={r.latitude}
                longitude={r.longitude}
                mapUrl={r.map_url}
              />
            </div>
          )
        })}
      </div>
      <VenueEditModal
        isOpen={Boolean(modalVenue)}
        venueId={modalVenue?.id || null}
        venue={modalVenue}
        onClose={() => setModalVenue(null)}
        onSaved={(updated) => {
          if (updated.id) {
            setRows((prev) =>
              prev.map((row) =>
                String(row.id) === String(updated.id)
                  ? {
                      ...row,
                      ...updated,
                      id: row.id,
                      venue_name: updated.venue_name || row.venue_name,
                      latitude: parseCoord(updated.latitude),
                      longitude: parseCoord(updated.longitude),
                    }
                  : row
              )
            )
          }
          setModalVenue(null)
          void load()
        }}
      />
    </div>
  )
}
