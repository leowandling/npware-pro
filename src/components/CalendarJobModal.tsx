'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import {
  Calendar,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Users,
  X,
} from 'lucide-react'
import { VenueMapCard, type VenueMapRecord } from '@/components/VenueMapField'
import { VenueEditModal } from '@/components/VenueEditModal'
import type { QuickPreviewShow } from '@/components/JobQuickPreviewModal'
import {
  formatTimeDisplay,
  isActiveAssignmentStatus,
  toLocalDateKey,
} from '@/lib/dispatchCandidates'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface RawCallAssignment {
  id: string | number
  employee_id?: string | number | null
  status?: string | null
  crew_members?: CrewInfo | CrewInfo[] | null
}

interface RawLaborCall {
  id: string | number
  call_start: string
  call_end?: string | null
  call_phase?: string | null
  headcount_needed?: number | null
  archived_position_title?: string | null
  positions?: { position_title?: string | null } | Array<{ position_title?: string | null }> | null
  skills?: { skill_name?: string | null } | Array<{ skill_name?: string | null }> | null
  call_assignments?: RawCallAssignment[] | null
}

interface CrewInfo {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: number | string | null
}

interface AssignedTechItem {
  id: string
  name: string
  senNumber?: number | string | null
  badgeLabel: 'Confirmed' | 'Offered' | 'Pending'
  badgeTone: 'confirmed' | 'offered' | 'pending'
}

interface PositionGroupBlock {
  key: string
  positionTitle: string
  startTime: string
  endTime: string
  phase: string | null
  needed: number
  filled: number
  techs: AssignedTechItem[]
}

interface DayBreakdownGroup {
  dayKey: string
  dayLabel: string
  needed: number
  filled: number
  positions: PositionGroupBlock[]
}

export interface CalendarJobModalProps {
  show: QuickPreviewShow | null
  venue?: VenueMapRecord | null
  employerName?: string | null
  stewardName?: string | null
  onVenueUpdated?: (updatedVenue: VenueMapRecord) => void
  onClose: () => void
}

function fmtShortDate(d?: string | null): string {
  if (!d) return 'TBD'
  const parsed = new Date(`${String(d).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return String(d)
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function fmtDayHeading(dayKey: string): string {
  if (!dayKey || dayKey === 'UNSCHEDULED') return 'Unscheduled'
  const parsed = new Date(`${dayKey}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return dayKey
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function classifyStatus(raw?: string | null): {
  badgeLabel: 'Confirmed' | 'Offered' | 'Pending'
  badgeTone: 'confirmed' | 'offered' | 'pending'
} {
  const s = String(raw || '').trim().toLowerCase()
  if (s === 'confirmed' || s === 'accepted') {
    return { badgeLabel: 'Confirmed', badgeTone: 'confirmed' }
  }
  if (s === 'offered' || s === 'mgty_offered' || s === 'asap_offered') {
    return { badgeLabel: 'Offered', badgeTone: 'offered' }
  }
  return { badgeLabel: 'Pending', badgeTone: 'pending' }
}

function formatTechName(c?: CrewInfo): string {
  if (!c) return 'Assigned Tech'
  if (c.last_name || c.first_name) {
    return [c.last_name, c.first_name].filter(Boolean).join(', ')
  }
  return c.full_name || 'Assigned Tech'
}

export function CalendarJobModal({
  show,
  venue: initialVenue,
  employerName,
  stewardName,
  onVenueUpdated,
  onClose,
}: CalendarJobModalProps) {
  const [venueEditOpen, setVenueEditOpen] = useState(false)
  const [venueOverride, setVenueOverride] = useState<{
    venueId: string
    data: VenueMapRecord
  } | null>(null)
  const [breakdownState, setBreakdownState] = useState<{
    showId: string
    calls: RawLaborCall[]
    crewMap: Record<string, CrewInfo>
    error: string | null
  } | null>(null)

  const targetShowId = show?.id ? String(show.id) : ''
  const targetVenueId = show?.venue_id ? String(show.venue_id) : ''

  const handleClose = useCallback(() => {
    setVenueEditOpen(false)
    onClose()
  }, [onClose])

  // Escape key closes CalendarJobModal (only when stacked VenueEditModal is not open)
  useEffect(() => {
    if (!show || venueEditOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [show, venueEditOpen, handleClose])

  // Fetch labor_calls + call_assignments + embedded crew_members in 1 round-trip
  useEffect(() => {
    if (!targetShowId) return
    let active = true
    ;(async () => {
      const { data: callData, error: callErr } = await sb
        .from('labor_calls')
        .select(
          'id, call_start, call_end, call_phase, headcount_needed, archived_position_title, positions(position_title), skills(skill_name), call_assignments(id, employee_id, status, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name, sen_number))'
        )
        .eq('show_id', targetShowId)
        .is('cancelled_at', null)
        .order('call_start', { ascending: true })

      if (!active) return
      if (callErr) {
        setBreakdownState({
          showId: targetShowId,
          calls: [],
          crewMap: {},
          error: `Schedule load error: ${callErr.message}`,
        })
        return
      }

      const calls = (callData || []) as RawLaborCall[]
      const crewMap: Record<string, CrewInfo> = {}
      for (const c of calls) {
        for (const a of c.call_assignments || []) {
          const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members
          if (cm?.id) crewMap[String(cm.id)] = cm
        }
      }

      setBreakdownState({
        showId: targetShowId,
        calls,
        crewMap,
        error: null,
      })
    })()
    return () => {
      active = false
    }
  }, [targetShowId])

  const dayGroups = useMemo<DayBreakdownGroup[]>(() => {
    if (!breakdownState || breakdownState.showId !== targetShowId) return []
    const byDay = new Map<string, Map<string, PositionGroupBlock>>()

    for (const c of breakdownState.calls) {
      const dayKey = toLocalDateKey(c.call_start) || 'UNSCHEDULED'
      const posObj = Array.isArray(c.positions) ? c.positions[0] : c.positions
      const skObj = Array.isArray(c.skills) ? c.skills[0] : c.skills
      const positionTitle =
        posObj?.position_title || c.archived_position_title || skObj?.skill_name || 'Stagehand'
      const startTime = formatTimeDisplay(c.call_start, '08:00')
      const endTime = formatTimeDisplay(c.call_end, '23:59')
      const phase = c.call_phase || null
      const posKey = `${positionTitle}||${startTime}||${endTime}||${phase || ''}`

      if (!byDay.has(dayKey)) byDay.set(dayKey, new Map())
      const dayMap = byDay.get(dayKey)!

      if (!dayMap.has(posKey)) {
        dayMap.set(posKey, {
          key: `${dayKey}::${posKey}`,
          positionTitle,
          startTime,
          endTime,
          phase,
          needed: 0,
          filled: 0,
          techs: [],
        })
      }

      const block = dayMap.get(posKey)!
      block.needed += Math.max(1, Number(c.headcount_needed) || 1)

      const activeAssigns = (c.call_assignments || []).filter((a) =>
        isActiveAssignmentStatus(a.status)
      )
      for (const a of activeAssigns) {
        const crewInfo = a.employee_id ? breakdownState.crewMap[String(a.employee_id)] : undefined
        const statusMeta = classifyStatus(a.status)
        block.filled += 1
        block.techs.push({
          id: String(a.id),
          name: formatTechName(crewInfo),
          senNumber: crewInfo?.sen_number,
          badgeLabel: statusMeta.badgeLabel,
          badgeTone: statusMeta.badgeTone,
        })
      }
    }

    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dayKey, posMap]) => {
        const positions = Array.from(posMap.values()).sort((a, b) => {
          const tCmp = a.startTime.localeCompare(b.startTime)
          return tCmp !== 0 ? tCmp : a.positionTitle.localeCompare(b.positionTitle)
        })
        for (const p of positions) {
          p.techs.sort((a, b) => a.name.localeCompare(b.name))
        }
        return {
          dayKey,
          dayLabel: fmtDayHeading(dayKey),
          needed: positions.reduce((sum, p) => sum + p.needed, 0),
          filled: positions.reduce((sum, p) => sum + p.filled, 0),
          positions,
        }
      })
  }, [breakdownState, targetShowId])

  if (!show || typeof document === 'undefined') return null

  const loadingCalls = !breakdownState || breakdownState.showId !== targetShowId
  const loadError = breakdownState?.showId === targetShowId ? breakdownState.error : null
  const resolvedVenue =
    venueOverride && venueOverride.venueId === targetVenueId
      ? venueOverride.data
      : initialVenue || null
  const totalNeeded = dayGroups.reduce((s, d) => s + d.needed, 0)
  const totalFilled = dayGroups.reduce((s, d) => s + d.filled, 0)

  const modalContent = (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={show.project_name}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9990,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0,0,0,0.75)',
          padding: '16px',
        }}
        onClick={handleClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '520px',
            maxHeight: '82vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          className="rounded-xl border border-cyan-500/50 bg-[#0B1220] text-xs text-white shadow-2xl"
        >
          {/* Pinned Show Header */}
          <div
            style={{ flexShrink: 0, position: 'relative', zIndex: 20 }}
            className="flex items-start justify-between gap-2 border-b border-slate-800 bg-[#0B1220] px-4 py-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-300">
                  Job #{show.job_number || 'TBD'}
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 uppercase text-slate-300">
                  {show.status || 'OPEN'}
                </span>
                {!loadingCalls && totalNeeded > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-bold ${
                      totalFilled >= totalNeeded
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {totalFilled}/{totalNeeded} filled
                  </span>
                )}
              </div>
              <h2 className="truncate text-sm font-bold text-white">{show.project_name}</h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3 text-cyan-400" />
                  <strong className="text-cyan-200">{employerName || 'Employer TBD'}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  <span>
                    {fmtShortDate(show.start_date)}
                    {show.end_date && show.end_date !== show.start_date
                      ? ` – ${fmtShortDate(show.end_date)}`
                      : ''}
                  </span>
                </span>
                {targetVenueId ? (
                  <button
                    type="button"
                    onClick={() => setVenueEditOpen(true)}
                    title="Click to edit venue details"
                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
                  >
                    <MapPin className="h-3 w-3" />
                    <span className="max-w-[160px] truncate">
                      {resolvedVenue?.venue_name || 'Edit Venue'}
                    </span>
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <MapPin className="h-3 w-3" />
                    <span>{resolvedVenue?.venue_name || 'Venue TBD'}</span>
                  </span>
                )}
              </div>
              {stewardName && (
                <div className="text-[10px] text-slate-400">
                  Steward: <span className="font-semibold text-slate-200">{stewardName}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close modal"
              className="shrink-0 rounded-md border border-slate-600 bg-slate-800 p-1.5 text-white transition hover:border-rose-400 hover:bg-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div
            style={{ flex: 1, overflowY: 'auto', minHeight: 0, position: 'relative', zIndex: 0 }}
            className="space-y-3 p-3.5"
          >
            {/* Compact Venue Map Thumbnail & Directions */}
            <VenueMapCard
              compact
              venue={resolvedVenue}
              onEditVenue={targetVenueId ? () => setVenueEditOpen(true) : undefined}
            />

            {/* Day-by-Day & Position Breakdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-cyan-300">
                  <Clock className="h-3.5 w-3.5" />
                  Day-by-Day &amp; Position Breakdown
                </span>
                {!loadingCalls && (
                  <span className="font-mono text-[10px] text-slate-400">
                    {dayGroups.length} day{dayGroups.length === 1 ? '' : 's'} &bull; {totalFilled}/
                    {totalNeeded} filled
                  </span>
                )}
              </div>

              {loadError && (
                <div className="rounded border border-rose-500/50 bg-rose-950/60 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {loadError}
                </div>
              )}

              {loadingCalls ? (
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 py-6 text-center text-slate-400">
                  Loading calls and crew assignments...
                </div>
              ) : dayGroups.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 py-5 text-center text-slate-400">
                  No labor calls scheduled for this show yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dayGroups.map((day, idx) => (
                    <div
                      key={day.dayKey}
                      className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900/75"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-2.5 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                            Day {idx + 1}
                          </span>
                          <span className="font-bold text-white">{day.dayLabel}</span>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            day.filled >= day.needed && day.needed > 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : day.filled > 0
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {day.filled}/{day.needed} filled
                        </span>
                      </div>

                      <div className="divide-y divide-slate-800/80">
                        {day.positions.map((pos) => {
                          const isFull = pos.filled >= pos.needed && pos.needed > 0
                          return (
                            <div key={pos.key} className="space-y-1.5 px-2.5 py-2">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-white">{pos.positionTitle}</span>
                                  <span className="font-mono text-[10px] text-amber-300">
                                    {pos.startTime} – {pos.endTime}
                                  </span>
                                  {pos.phase && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                                      {pos.phase}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                    isFull
                                      ? 'bg-emerald-950/80 text-emerald-300'
                                      : pos.filled > 0
                                        ? 'bg-amber-950/80 text-amber-300'
                                        : 'bg-rose-950/70 text-rose-300'
                                  }`}
                                >
                                  {pos.filled}/{pos.needed} filled
                                </span>
                              </div>

                              {pos.techs.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {pos.techs.map((t) => (
                                    <span
                                      key={t.id}
                                      className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-950/80 px-1.5 py-0.5 text-[11px]"
                                    >
                                      {t.senNumber !== undefined && t.senNumber !== null && (
                                        <span className="font-mono text-[9px] text-slate-400">
                                          #{t.senNumber}
                                        </span>
                                      )}
                                      <span className="font-medium text-slate-100">{t.name}</span>
                                      <span
                                        className={`rounded px-1 py-0.2 text-[9px] font-bold ${
                                          t.badgeTone === 'confirmed'
                                            ? 'bg-emerald-500 text-slate-950'
                                            : t.badgeTone === 'offered'
                                              ? 'bg-amber-400 text-slate-950'
                                              : 'bg-sky-500/30 text-sky-200'
                                        }`}
                                      >
                                        {t.badgeLabel}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[10px] italic text-slate-500">
                                  Open — no crew assigned yet
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Pinned Footer */}
          <div
            style={{ flexShrink: 0, position: 'relative', zIndex: 20 }}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0B1220] px-4 py-2.5"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/dispatch/${show.id}`}
                prefetch={true}
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                Open Dispatch Board
              </Link>
              <Link
                href={`/steward/${show.id}`}
                prefetch={true}
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/60 px-3 py-1.5 font-bold text-cyan-200 hover:bg-cyan-900"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Open Steward Sheet
              </Link>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      <VenueEditModal
        isOpen={Boolean(show && venueEditOpen)}
        venueId={targetVenueId}
        venue={resolvedVenue}
        onClose={() => setVenueEditOpen(false)}
        onSaved={(updated) => {
          setVenueOverride({ venueId: targetVenueId, data: updated })
          onVenueUpdated?.(updated)
        }}
      />
    </>
  )

  return createPortal(modalContent, document.body)
}
