'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { MapPin } from 'lucide-react'
import {
  JobQuickPreviewModal,
  type QuickPreviewCallLine,
  type QuickPreviewShow,
} from '@/components/JobQuickPreviewModal'
import type { VenueMapRecord } from '@/components/VenueMapField'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface ScheduleCallRow {
  id: string
  show_id: string
  position_id?: number | null
  required_skill_id?: number | null
  call_phase?: string | null
  call_start: string
  call_end?: string | null
  headcount_needed?: number | null
  call_instructions?: string | null
  archived_position_title?: string | null
}

interface SchedulePosition {
  id: number
  position_title: string
}

interface ScheduleSkill {
  id: number
  skill_name: string
}

interface ScheduleAssignment {
  id: string
  call_id: string
  status?: string | null
}

interface ScheduleEmployer {
  id: string
  legal_name?: string | null
}

interface ScheduleVenue extends VenueMapRecord {
  id: string
}

export default function SchedulePage() {
  const [calls, setCalls] = useState<ScheduleCallRow[]>([])
  const [shows, setShows] = useState<QuickPreviewShow[]>([])
  const [venues, setVenues] = useState<ScheduleVenue[]>([])
  const [employers, setEmployers] = useState<ScheduleEmployer[]>([])
  const [positions, setPositions] = useState<SchedulePosition[]>([])
  const [skills, setSkills] = useState<ScheduleSkill[]>([])
  const [assignments, setAssignments] = useState<ScheduleAssignment[]>([])
  const [showId, setShowId] = useState('')
  const [posId, setPosId] = useState('')
  const [skillId, setSkillId] = useState('')
  const [phase, setPhase] = useState('SHOW')
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [headcount, setHeadcount] = useState(1)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [previewTarget, setPreviewTarget] = useState<{
    show: QuickPreviewShow
    callLine: QuickPreviewCallLine
  } | null>(null)

  const load = useCallback(async () => {
    setErrMsg(null)
    const [lc, sh, ve, em, po, sk, asg] = await Promise.all([
      supabase.from('labor_calls').select('*').is('cancelled_at', null).order('call_start', { ascending: true }).limit(500),
      supabase.from('shows').select('id, project_name, job_number, status, start_date, end_date, venue_id, employer_id, owner_steward_id, notes').order('start_date', { ascending: false }).limit(300),
      supabase.from('venues').select('id, venue_name, address, phone, dock_instructions, parking_instructions, latitude, longitude, map_url'),
      supabase.from('employers').select('id, legal_name'),
      supabase.from('positions').select('id, position_title').order('skill_display_priority'),
      supabase.from('skills').select('id, skill_name').neq('active', false).order('skill_name'),
      supabase.from('call_assignments').select('id, call_id, status').limit(5000),
    ])
    const firstErr = lc.error || sh.error || ve.error || em.error || po.error || sk.error || asg.error
    if (firstErr) setErrMsg(`Schedule load error: ${firstErr.message}`)
    setCalls((lc.data || []) as ScheduleCallRow[])
    setShows((sh.data || []) as QuickPreviewShow[])
    setVenues((ve.data || []) as ScheduleVenue[])
    setEmployers((em.data || []) as ScheduleEmployer[])
    setPositions((po.data || []) as SchedulePosition[])
    setSkills((sk.data || []) as ScheduleSkill[])
    setAssignments((asg.data || []) as ScheduleAssignment[])
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      if (active) await load()
    })()
    return () => {
      active = false
    }
  }, [load])

  const showMap = useMemo(() => new Map(shows.map((s) => [String(s.id), s])), [shows])
  const venueMap = useMemo(() => new Map(venues.map((v) => [String(v.id), v])), [venues])
  const empMap = useMemo(() => new Map(employers.map((e) => [String(e.id), e.legal_name || ''])), [employers])
  const posMap = useMemo(() => new Map(positions.map((p) => [Number(p.id), p])), [positions])
  const skillMap = useMemo(() => new Map(skills.map((s) => [Number(s.id), s.skill_name])), [skills])

  async function addLaborCall(e: React.FormEvent) {
    e.preventDefault()
    if (!showId || !startAt) return
    setErrMsg(null)
    const { error } = await supabase.from('labor_calls').insert({
      show_id: showId,
      position_id: posId ? Number(posId) : null,
      required_skill_id: skillId ? Number(skillId) : null,
      call_phase: phase,
      call_start: new Date(startAt).toISOString(),
      call_end: endAt ? new Date(endAt).toISOString() : null,
      headcount_needed: Number(headcount) || 1,
      dispatch_status: 'OPEN',
    })
    if (error) {
      setErrMsg(`Add call error: ${error.message}`)
      return
    }
    setStartAt('')
    setEndAt('')
    setHeadcount(1)
    await load()
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <h1 className="text-xl font-bold text-white">Master Labor Schedule ({calls.length} calls)</h1>
        {errMsg && (
          <div className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
            {errMsg}
          </div>
        )}
        <form onSubmit={addLaborCall} className="grid grid-cols-1 gap-2 md:grid-cols-8">
          <select
            required
            value={showId}
            onChange={(e) => setShowId(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white md:col-span-2"
          >
            <option value="">Select Show / Event *</option>
            {shows.map((s) => (
              <option key={s.id} value={s.id}>
                {s.project_name} {s.job_number ? `(#${s.job_number})` : ''}
              </option>
            ))}
          </select>
          <select
            value={posId}
            onChange={(e) => setPosId(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="">Position...</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.position_title}
              </option>
            ))}
          </select>
          <select
            value={skillId}
            onChange={(e) => setSkillId(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-cyan-200"
          >
            <option value="">Required Skill...</option>
            {skills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.skill_name}
              </option>
            ))}
          </select>
          <select
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="LOAD_IN">Load In</option>
            <option value="SHOW">Show</option>
            <option value="LOAD_OUT">Load Out</option>
            <option value="RIGGING">Rigging</option>
          </select>
          <input
            required
            type="datetime-local"
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
          />
          <input
            type="number"
            min={1}
            max={100}
            value={headcount}
            onChange={(e) => setHeadcount(Number(e.target.value))}
            placeholder="Qty"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            + Add Call
          </button>
        </form>
      </div>

      <div className="space-y-2">
        {calls.map((c) => {
          const sh = showMap.get(String(c.show_id))
          const ven = sh?.venue_id ? venueMap.get(String(sh.venue_id)) : null
          const pos = c.position_id ? posMap.get(Number(c.position_id)) : null
          const posLabel =
            pos?.position_title ||
            c.archived_position_title ||
            (c.required_skill_id ? skillMap.get(Number(c.required_skill_id)) : null) ||
            'Archived'
          const filled = assignments.filter(
            (a) =>
              a.call_id === c.id &&
              ['CONFIRMED', 'ACCEPTED', 'ASSIGNED'].includes(String(a.status || '').toUpperCase())
          ).length
          const needed = Number(c.headcount_needed) || 1
          return (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-900/60 bg-[#0F293A] p-3 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-amber-300">
                    {c.call_start
                      ? new Date(c.call_start).toLocaleString([], {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })
                      : '—'}
                  </span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                    {c.call_phase || 'SHOW'}
                  </span>
                  <span className="text-sm font-bold text-white">{posLabel}</span>
                </div>
                <div className="mt-0.5 text-slate-300">
                  {sh?.project_name || 'Unknown Show'} &bull;{' '}
                  {ven?.venue_name ? `@ ${ven.venue_name} • ` : ''}
                  Skill:{' '}
                  <span className="text-cyan-200">
                    {c.required_skill_id ? skillMap.get(Number(c.required_skill_id)) || 'Any' : 'Any'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-2 py-1 font-mono font-bold ${
                    filled >= needed
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  Filled: {filled} / {needed}
                </span>
                {sh && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewTarget({
                        show: sh,
                        callLine: {
                          id: c.id,
                          call_start: c.call_start,
                          call_end: c.call_end,
                          call_phase: c.call_phase,
                          headcount_needed: c.headcount_needed,
                          position_title: posLabel,
                          call_instructions: c.call_instructions,
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-slate-900 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-slate-800"
                  >
                    <MapPin className="h-3.5 w-3.5 text-amber-300" />
                    Shift &amp; Map
                  </button>
                )}
                <Link
                  href={`/dispatch/${c.show_id}`}
                  className="rounded bg-amber-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-400"
                >
                  Dispatch Call &rarr;
                </Link>
              </div>
            </div>
          )
        })}
      </div>

      <JobQuickPreviewModal
        show={previewTarget?.show || null}
        venue={
          previewTarget?.show.venue_id
            ? venueMap.get(String(previewTarget.show.venue_id)) || null
            : null
        }
        employerName={
          previewTarget?.show.employer_id
            ? empMap.get(String(previewTarget.show.employer_id)) || null
            : null
        }
        highlightCall={previewTarget?.callLine || null}
        onVenueUpdated={(updated) => {
          if (!updated.id) return
          setVenues((prev) =>
            prev.map((v) =>
              String(v.id) === String(updated.id) ? { ...v, ...updated, id: v.id } : v
            )
          )
        }}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  )
}
