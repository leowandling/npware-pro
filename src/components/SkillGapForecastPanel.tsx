'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllCrew } from '@/lib/fetchCrew'
import {
  predictCallSheetSkillGaps,
  type SkillGapForecastSummary,
} from '@/lib/intakeIntelligence'
import type {
  CallAssignmentRecord,
  CrewMemberRecord,
  EmployeeBlackoutRecord,
  EmployeeSkillRecord,
  EmployeeUnavailabilityRecord,
  LaborCallRecord,
} from '@/lib/dispatchCandidates'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface ForecastCallInput {
  date?: string
  start_time?: string
  end_time?: string
  qty?: number | string
  position_id?: string | number | null
  skill_id?: string | number | null
  role_name?: string
}

interface ForecastPositionInput {
  id: string | number
  position_title?: string | null
  skill_id?: string | number | null
}

interface ForecastSkillInput {
  id: string | number
  skill_name?: string | null
}

interface SkillGapForecastPanelProps {
  calls: ForecastCallInput[]
  positions: ForecastPositionInput[]
  skills: ForecastSkillInput[]
  startDate: string
  endDate: string
  defaultEndTime?: string
}

export function SkillGapForecastPanel({
  calls,
  positions,
  skills,
  startDate,
  endDate,
  defaultEndTime = '23:59',
}: SkillGapForecastPanelProps) {
  const [loading, setLoading] = useState(false)
  const [loadedRange, setLoadedRange] = useState<string>('')
  const [rosterCache, setRosterCache] = useState<{
    crew: CrewMemberRecord[]
    empSkills: EmployeeSkillRecord[]
    existingCalls: LaborCallRecord[]
    existingAssignments: CallAssignmentRecord[]
    blackouts: EmployeeBlackoutRecord[]
    unavailabilities: EmployeeUnavailabilityRecord[]
  } | null>(null)
  const [expanded, setExpanded] = useState(false)

  const dateBounds = useMemo(() => {
    const dates = calls
      .map((c) => String(c.date || '').trim())
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
    const minD = dates[0] || startDate
    const maxD = dates[dates.length - 1] || endDate || startDate
    return { minD, maxD, key: `${minD}..${maxD}` }
  }, [calls, startDate, endDate])

  const loadAvailabilityData = useCallback(async () => {
    if (!dateBounds.minD || !dateBounds.maxD) return
    setLoading(true)
    try {
      const rangeStartIso = `${dateBounds.minD}T00:00:00`
      const rangeEndIso = `${dateBounds.maxD}T23:59:59`

      const fetchAllEmpSkills = async () => { const all: EmployeeSkillRecord[] = []; for (let from = 0; ; from += 1000) { const { data } = await sb.from('employee_skills').select('employee_id, skill_id, priority_tier').range(from, from + 999); if (!data?.length) break; all.push(...(data as EmployeeSkillRecord[])); if (data.length < 1000) break; } return { data: all }; }
      const [crew, empSkillsRes, callsRes, blackoutsRes, unavailRes] = await Promise.all([
        fetchAllCrew<CrewMemberRecord>(sb, 'id, active, is_overhire, sen_number, last_name, first_name'),
        fetchAllEmpSkills(),
        sb
          .from('labor_calls')
          .select('id, position_id, call_start, call_end, cancelled_at')
          .gte('call_start', rangeStartIso)
          .lte('call_start', rangeEndIso),
        sb
          .from('employee_blackouts')
          .select('employee_id, start_at, end_at, reason')
          .lte('start_at', rangeEndIso)
          .gte('end_at', rangeStartIso),
        sb
          .from('employee_unavailability')
          .select('employee_id, unavailable_date, reason')
          .gte('unavailable_date', dateBounds.minD)
          .lte('unavailable_date', dateBounds.maxD),
      ])

      const existingCalls = (callsRes.data || []) as LaborCallRecord[]
      const callIds = existingCalls.map((c) => String(c.id))
      let existingAssignments: CallAssignmentRecord[] = []
      if (callIds.length > 0) {
        const chunks: string[][] = []
        for (let i = 0; i < callIds.length; i += 200) chunks.push(callIds.slice(i, i + 200))
        const asgResults = await Promise.all(
          chunks.map((chunk) =>
            sb
              .from('call_assignments')
              .select('id, call_id, employee_id, status')
              .in('call_id', chunk)
          )
        )
        existingAssignments = asgResults.flatMap((r) => (r.data || []) as CallAssignmentRecord[])
      }

      setRosterCache({
        crew: crew || [],
        empSkills: (empSkillsRes.data || []) as EmployeeSkillRecord[],
        existingCalls,
        existingAssignments,
        blackouts: (blackoutsRes.data || []) as EmployeeBlackoutRecord[],
        unavailabilities: (unavailRes.data || []) as EmployeeUnavailabilityRecord[],
      })
      setLoadedRange(dateBounds.key)
    } finally {
      setLoading(false)
    }
  }, [dateBounds.minD, dateBounds.maxD, dateBounds.key])

  useEffect(() => {
    const hasMappedCalls = calls.some((c) => Number(c.qty || 0) > 0 && c.position_id)
    if (!hasMappedCalls) return
    if (loadedRange !== dateBounds.key && !loading) {
      let active = true
      void Promise.resolve().then(() => {
        if (active) void loadAvailabilityData()
      })
      return () => {
        active = false
      }
    }
  }, [calls, dateBounds.key, loadedRange, loading, loadAvailabilityData])

  const forecast: SkillGapForecastSummary | null = useMemo(() => {
    if (!rosterCache || calls.length === 0) return null
    const handIds = skills.filter((s) => /^(hand|stagehand|loader\s*\/\s*hand|loader\s*truck)$/i.test(String(s.skill_name || '').trim())).map((s) => Number(s.id))
    const loaderIds = skills.filter((s) => /\bloaders?\b/i.test(String(s.skill_name || '')) && !/\bfly\b/i.test(String(s.skill_name || ''))).map((s) => Number(s.id))
    const baseChiefIds = skills.filter((s) => /^crew\s*chief$/i.test(String(s.skill_name || '').trim())).map((s) => Number(s.id))
    const subChiefIds = skills.filter((s) => /^crew\s*chief\s+.+/i.test(String(s.skill_name || '').trim())).map((s) => Number(s.id))
    const expandedSkills: EmployeeSkillRecord[] = [...rosterCache.empSkills]
    for (const es of rosterCache.empSkills) {
      const sid = Number(es.skill_id)
      if (handIds.includes(sid)) for (const lid of loaderIds) expandedSkills.push({ ...es, skill_id: lid })
      if (baseChiefIds.includes(sid)) for (const cid of subChiefIds) expandedSkills.push({ ...es, skill_id: cid })
    }
    return predictCallSheetSkillGaps({
      calls,
      positions,
      skills,
      crew: rosterCache.crew,
      empSkills: expandedSkills,
      existingCalls: rosterCache.existingCalls,
      existingAssignments: rosterCache.existingAssignments,
      blackouts: rosterCache.blackouts,
      unavailabilities: rosterCache.unavailabilities,
      defaultCallEndTime: defaultEndTime,
    })
  }, [rosterCache, calls, positions, skills, defaultEndTime])

  if (!calls.some((c) => Number(c.qty || 0) > 0 && c.position_id)) return null

  const hasCritical = (forecast?.criticalCount || 0) > 0
  const hasTight = (forecast?.tightCount || 0) > 0

  return (
    <div
      className={`rounded-lg border p-3 space-y-2 text-xs ${
        hasCritical
          ? 'border-yellow-500/60 bg-yellow-950/25'
          : hasTight
            ? 'border-amber-500/50 bg-amber-950/20'
            : 'border-cyan-500/40 bg-cyan-950/15'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-bold">
          <span
            className={
              hasCritical ? 'text-yellow-300' : hasTight ? 'text-amber-300' : 'text-cyan-300'
            }
          >
            Crew Headcount &amp; Skill Gap Prediction:
          </span>
          {loading && <span className="text-slate-400 animate-pulse">Scanning roster availability...</span>}
          {!loading && forecast && (
            <>
              {forecast.criticalCount > 0 && (
                <span className="rounded border border-yellow-500/60 bg-yellow-950/80 px-2 py-0.5 text-[11px] text-yellow-200">
                  {forecast.criticalCount} Short-Handed ({forecast.totalShortfall} head shortfall)
                </span>
              )}
              {forecast.tightCount > 0 && (
                <span className="rounded border border-amber-500/50 bg-amber-950/80 px-2 py-0.5 text-[11px] text-amber-200">
                  {forecast.tightCount} Tight Supply
                </span>
              )}
              <span className="rounded border border-emerald-500/40 bg-emerald-950/70 px-2 py-0.5 text-[11px] text-emerald-200">
                {forecast.healthyCount} Healthy
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAvailabilityData()}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Refresh Forecast
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
          >
            {expanded ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {expanded && forecast && forecast.rows.length > 0 && (
        <div className="max-h-44 overflow-y-auto rounded border border-slate-800 bg-slate-950/70">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 bg-slate-900 text-slate-400">
              <tr>
                <th className="p-1.5">Date</th>
                <th className="p-1.5">Position</th>
                <th className="p-1.5 text-center">Needed</th>
                <th className="p-1.5 text-center">Qualified</th>
                <th className="p-1.5 text-center">Booked / Off</th>
                <th className="p-1.5 text-center">Available</th>
                <th className="p-1.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {forecast.rows.map((r) => (
                <tr key={r.key} className="hover:bg-slate-900/60">
                  <td className="p-1.5 font-mono text-slate-300">{r.date}</td>
                  <td className="p-1.5 font-semibold text-white">{r.positionTitle}</td>
                  <td className="p-1.5 text-center font-mono font-bold text-cyan-200">{r.needed}</td>
                  <td className="p-1.5 text-center font-mono text-slate-300">{r.totalQualified}</td>
                  <td className="p-1.5 text-center font-mono text-slate-400">
                    {r.bookedCount} / {r.vacationCount}
                  </td>
                  <td className="p-1.5 text-center font-mono font-bold text-emerald-300">
                    {r.availableCount}
                  </td>
                  <td className="p-1.5 text-right">
                    {r.severity === 'CRITICAL' ? (
                      <span className="rounded border border-yellow-400/70 bg-yellow-500/25 px-1.5 py-0.5 font-black text-yellow-200">
                        SHORT -{r.shortfall}
                      </span>
                    ) : r.severity === 'TIGHT' ? (
                      <span className="rounded bg-amber-500/20 border border-amber-500/50 px-1.5 py-0.5 font-bold text-amber-200">
                        TIGHT
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/15 border border-emerald-500/40 px-1.5 py-0.5 font-semibold text-emerald-300">
                        OK
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
