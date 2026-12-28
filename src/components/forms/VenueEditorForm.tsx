'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { MapPin } from 'lucide-react'
import { appToast } from '@/components/AppDialogHost'
import {
  VenueAddressAutocompleteInput,
  VenueModalMapBanner,
  parseCoord,
  type VenueMapRecord,
} from '@/components/VenueMapField'
import {
  DEFAULT_VENUE_COLOR,
  VenueColorPicker,
  normalizeHexColor,
} from '@/components/VenueColorPicker'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface VenueEmployerOption {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

export interface VenueEditorFormProps {
  mode?: 'create' | 'edit'
  venueId?: string | number | null
  initialVenue?: VenueMapRecord | null
  employers?: VenueEmployerOption[]
  defaultEmployerId?: string
  canEdit?: boolean
  showMapBanner?: boolean
  onSave?: (savedVenue: VenueMapRecord) => void
  onCancel?: () => void
}

interface VenueFormState {
  venue_name: string
  address: string
  phone: string
  dock_instructions: string
  parking_instructions: string
  calendar_color: string
  employer_id: string
  latitude: number | null
  longitude: number | null
  map_url: string | null
}

function toVenueFormState(
  v?: VenueMapRecord | null,
  defaultEmployerId = ''
): VenueFormState {
  return {
    venue_name: String(v?.venue_name || ''),
    address: String(v?.address || ''),
    phone: String(v?.phone || ''),
    dock_instructions: String(v?.dock_instructions || ''),
    parking_instructions: String(v?.parking_instructions || ''),
    calendar_color: normalizeHexColor(v?.calendar_color, DEFAULT_VENUE_COLOR),
    employer_id: defaultEmployerId,
    latitude: parseCoord(v?.latitude),
    longitude: parseCoord(v?.longitude),
    map_url: v?.map_url ? String(v.map_url) : null,
  }
}

/**
 * Standalone Venue Editor / Quick-Add form (zero modal backdrop or fixed overlay).
 * Usable inline on admin pages or wrapped inside `SlideOverDrawer`.
 */
export function VenueEditorForm({
  mode,
  venueId,
  initialVenue,
  employers,
  defaultEmployerId = '',
  canEdit = true,
  showMapBanner = true,
  onSave,
  onCancel,
}: VenueEditorFormProps) {
  const targetId = String(venueId ?? initialVenue?.id ?? '').trim()
  const resolvedMode: 'create' | 'edit' = mode || (targetId ? 'edit' : 'create')

  const [form, setForm] = useState<VenueFormState>(() =>
    toVenueFormState(initialVenue, defaultEmployerId)
  )
  const [loading, setLoading] = useState(
    resolvedMode === 'edit' && Boolean(targetId) && !initialVenue?.venue_name
  )
  const [saving, setSaving] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  useEffect(() => {
    if (resolvedMode !== 'edit' || !targetId) return
    let active = true
    ;(async () => {
      const { data, error } = await sb
        .from('venues')
        .select(
          'id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url'
        )
        .eq('id', targetId)
        .single()
      if (!active) return
      setLoading(false)
      if (error) {
        setErrMsg(`Venue load error: ${error.message}`)
        return
      }
      if (data) {
        setForm((prev) => ({
          ...toVenueFormState(data as VenueMapRecord, prev.employer_id),
        }))
      }
    })()
    return () => {
      active = false
    }
  }, [resolvedMode, targetId])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canEdit) return
    const cleanName = form.venue_name.trim()
    if (!cleanName) return

    setSaving(true)
    setErrMsg(null)

    const payload = {
      venue_name: cleanName,
      address: form.address.trim() || null,
      phone: form.phone.trim() || null,
      dock_instructions: form.dock_instructions.trim() || null,
      parking_instructions: form.parking_instructions.trim() || null,
      calendar_color: normalizeHexColor(form.calendar_color, DEFAULT_VENUE_COLOR),
      latitude: parseCoord(form.latitude),
      longitude: parseCoord(form.longitude),
      map_url: form.map_url?.trim() || null,
    }

    if (resolvedMode === 'edit' && targetId) {
      const { data, error } = await sb
        .from('venues')
        .update(payload)
        .eq('id', targetId)
        .select(
          'id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url'
        )
        .single()

      setSaving(false)
      if (error) {
        setErrMsg(`Save venue failed: ${error.message}`)
        return
      }
      appToast(`Saved venue: ${cleanName}`)
      onSave?.((data || { id: targetId, ...payload }) as VenueMapRecord)
      return
    }

    const { data, error } = await sb
      .from('venues')
      .insert(payload)
      .select(
        'id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url'
      )
      .single()

    if (error) {
      setSaving(false)
      setErrMsg(`Create venue failed: ${error.message}`)
      return
    }

    const empId = form.employer_id || defaultEmployerId
    if (data && empId) {
      const { error: linkErr } = await sb
        .from('employer_venues')
        .insert({ venue_id: data.id, employer_id: empId, is_primary: true })
      if (linkErr) {
        setSaving(false)
        setErrMsg(`Venue created, but employer link failed: ${linkErr.message}`)
        onSave?.(data as VenueMapRecord)
        return
      }
    }

    setSaving(false)
    appToast(`Created venue: ${cleanName}`)
    setForm(toVenueFormState(null, defaultEmployerId))
    onSave?.(data as VenueMapRecord)
  }

  const titleLabel = resolvedMode === 'edit' ? 'Edit Venue' : '+ Quick Add Venue'
  const hasMapBanner =
    showMapBanner &&
    Boolean(
      form.address.trim() ||
        (parseCoord(form.latitude) !== null && parseCoord(form.longitude) !== null)
    )

  return (
    <form onSubmit={handleSubmit} className="flex h-full flex-col text-white">
      {showMapBanner && (
        <VenueModalMapBanner
          title={titleLabel}
          venueName={form.venue_name}
          address={form.address}
          latitude={form.latitude}
          longitude={form.longitude}
          mapUrl={form.map_url}
          onClose={onCancel || (() => {})}
        />
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        {hasMapBanner && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{titleLabel}</span>
          </div>
        )}

        {errMsg && (
          <div className="rounded border border-rose-500/60 bg-rose-950/60 px-2.5 py-1.5 text-[11px] text-rose-200">
            {errMsg}
          </div>
        )}

        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">Loading venue record...</div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-300">Venue Name *</span>
                <input
                  required
                  disabled={!canEdit}
                  value={form.venue_name}
                  onChange={(e) => setForm((p) => ({ ...p, venue_name: e.target.value }))}
                  placeholder="Venue Name *"
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-300">Phone</span>
                <input
                  disabled={!canEdit}
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="(555) 555-0100"
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-cyan-300">Address</span>
              <VenueAddressAutocompleteInput
                value={form.address}
                onChange={(patch) => {
                  if (!canEdit) return
                  setForm((p) => ({ ...p, ...patch }))
                }}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-amber-300">Dock Instructions</span>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={form.dock_instructions}
                  onChange={(e) => setForm((p) => ({ ...p, dock_instructions: e.target.value }))}
                  placeholder="Dock gate, elevator, load-in notes..."
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none disabled:opacity-60"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-cyan-300">
                  Parking Instructions
                </span>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={form.parking_instructions}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, parking_instructions: e.target.value }))
                  }
                  placeholder="Crew lot, passes, validation..."
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                />
              </label>
            </div>

            <VenueColorPicker
              compact
              value={form.calendar_color}
              onChange={(hex) => {
                if (!canEdit) return
                setForm((p) => ({ ...p, calendar_color: hex }))
              }}
            />

            {resolvedMode === 'create' && employers && employers.length > 0 && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  Default Employer (Optional)
                </span>
                <select
                  disabled={!canEdit}
                  value={form.employer_id || defaultEmployerId || ''}
                  onChange={(e) => setForm((p) => ({ ...p, employer_id: e.target.value }))}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none disabled:opacity-60"
                >
                  <option value="">None</option>
                  {employers.map((em) => (
                    <option key={String(em.id)} value={String(em.id)}>
                      {em.legal_name || em.company_name || em.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-800 bg-[#0B1220] px-4 py-2.5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-slate-500 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Cancel
          </button>
        )}
        {canEdit && (
          <button
            type="submit"
            disabled={loading || saving || !form.venue_name.trim()}
            className="rounded bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            {saving ? 'Saving...' : 'Save Venue'}
          </button>
        )}
      </div>
    </form>
  )
}

export default VenueEditorForm
