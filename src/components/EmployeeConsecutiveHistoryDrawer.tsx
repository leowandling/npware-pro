'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import {
  addDaysIso,
  buildConsecutiveHistoryDays,
  buildRollingTenDayDates,
  type ConsecutiveHistoryShowRef,
  type RawDispatchAssignmentEntry,
  type RawStewardHistoryEntry,
} from '@/lib/consecutiveHistory'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface ConsecutiveHistoryTarget {
  employeeId: string
  employeeName: string
  senNumber?: string | number | null
  phone?: string | null
  targetDate: string
  kind: 'EVENT' | 'EMPLOYER'
  streak: number
}

interface EmployeeConsecutiveHistoryDrawerProps {
  target: ConsecutiveHistoryTarget | null
  activeShow: ConsecutiveHistoryShowRef | null
  onClose: () => void
}

function formatShiftHoursSummary(shift: {
  source: 'STEWARD' | 'DISPATCH'
  startTime: string
  endTime: string
  stHours: number
  otHours: number
  dtHours: number
  hdrHours: number
  numShowCalls: number
}) {
  const timeRange =
    shift.startTime && shift.endTime
      ? `${shift.startTime}–${shift.endTime}`
      : shift.startTime
        ? `${shift.startTime}–`
        : ''

  const hourParts: string[] = []
  if (shift.stHours > 0) hourParts.push(`${shift.stHours} ST`)
  if (shift.otHours > 0) hourParts.push(`${shift.otHours} OT`)
  if (shift.dtHours > 0) hourParts.push(`${shift.dtHours} DT`)
  if (shift.hdrHours > 0) hourParts.push(`${shift.hdrHours} HDR`)
  if (shift.numShowCalls > 0) hourParts.push(`${shift.numShowCalls} Sho`)

  return {
    timeRange,
    hoursLabel:
      hourParts.length > 0
        ? hourParts.join(' · ')
        : shift.source === 'DISPATCH'
          ? 'Confirmed Call'
          : '0h logged',
  }
}

export default function EmployeeConsecutiveHistoryDrawer({
  target,
  activeShow,
  onClose,
}: EmployeeConsecutiveHistoryDrawerProps) {
  const [stewardEntries, setStewardEntries] = useState<RawStewardHistoryEntry[]>([])
  const [callAssignments, setCallAssignments] = useState<RawDispatchAssignmentEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const targetDateIso = target?.targetDate ? String(target.targetDate).slice(0, 10) : ''
  const windowDates = useMemo(
    () => (targetDateIso ? buildRollingTenDayDates(targetDateIso, 10) : []),
    [targetDateIso]
  )
  const windowStart = windowDates[0] || targetDateIso
  const windowEnd = windowDates[windowDates.length - 1] || targetDateIso

  useEffect(() => {
    if (!target) return
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [target, onClose])

  useEffect(() => {
    if (!target?.employeeId || !windowStart || !windowEnd) return
    let active = true

    ;(async () => {
      setLoading(true)
      setErrorMsg(null)

      // Pad call_start UTC bounds by +/- 1 day so local-timezone shifts on boundary dates are never clipped
      const paddedStartIso = `${addDaysIso(windowStart, -1)}T00:00:00Z`
      const paddedEndIso = `${addDaysIso(windowEnd, 1)}T23:59:59Z`

      const [stewardRes, dispatchRes] = await Promise.all([
        supabase
          .from('steward_time_entries')
          .select(
            'id, show_id, date_worked, position_id, start_time, end_time, st_hours, ot_hours, dt_hours, hdr_hours, num_show_calls, meals, archived_position_title, positions(position_title), shows(id, project_name, job_number, event_series, employer_id, venues(venue_name), employers!shows_employer_id_fkey(legal_name))'
          )
          .eq('employee_id', target.employeeId)
          .gte('date_worked', windowStart)
          .lte('date_worked', windowEnd)
          .order('date_worked', { ascending: true }),
        supabase
          .from('call_assignments')
          .select(
            'id, status, labor_calls!inner(id, show_id, position_id, call_start, call_end, archived_position_title, cancelled_at, positions(position_title), shows(id, project_name, job_number, event_series, employer_id, venues(venue_name), employers!shows_employer_id_fkey(legal_name)))'
          )
          .eq('employee_id', target.employeeId)
          .gte('labor_calls.call_start', paddedStartIso)
          .lte('labor_calls.call_start', paddedEndIso),
      ])

      if (!active) return
      if (stewardRes.error) {
        setErrorMsg(`Time entries lookup failed: ${stewardRes.error.message}`)
      } else if (dispatchRes.error) {
        setErrorMsg(`Dispatch calls lookup failed: ${dispatchRes.error.message}`)
      }
      setStewardEntries((stewardRes.data || []) as RawStewardHistoryEntry[])
      setCallAssignments((dispatchRes.data || []) as RawDispatchAssignmentEntry[])
      setLoading(false)
    })()

    return () => {
      active = false
    }
  }, [target?.employeeId, windowStart, windowEnd])

  const days = useMemo(
    () =>
      targetDateIso
        ? buildConsecutiveHistoryDays({
            targetDateIso,
            activeShow,
            stewardEntries,
            callAssignments,
            windowDays: 10,
          })
        : [],
    [targetDateIso, activeShow, stewardEntries, callAssignments]
  )

  if (!target) return null

  const targetDaySummary = days.find((d) => d.isTargetDate)
  const workedDaysCount = days.filter((d) => !d.isGap).length

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="6th/7th Consecutive Day Job History Verification"
    >
      <div
        className="flex h-full w-full max-w-4xl flex-col border-l border-slate-700 bg-[#0F172A] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">{target.employeeName}</h2>
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                Sen #{target.senNumber ?? '—'}
              </span>
              {target.kind === 'EVENT' ? (
                <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950 shadow">
                  EVT DAY {target.streak}
                </span>
              ) : (
                <span className="rounded border border-slate-500 bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                  EMP DAY {target.streak}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>
                10-Day Rolling Window:{' '}
                <span className="font-mono font-semibold text-cyan-200">
                  {windowStart} &rarr; {windowEnd}
                </span>
              </span>
              <span>&bull;</span>
              <span>
                Flagged Date:{' '}
                <span className="font-mono font-semibold text-amber-300">{targetDateIso}</span>
              </span>
              {target.phone && (
                <>
                  <span>&bull;</span>
                  <a href={`tel:${target.phone}`} className="font-mono text-emerald-300 underline">
                    {target.phone}
                  </a>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            Close &times;
          </button>
        </div>

        {/* Manual Steward Verification Guardrail + Summary Strip */}
        <div className="space-y-2 border-b border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs">
          <div className="rounded border border-amber-500/50 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100">
            <span className="font-bold text-amber-300">Manual Verification Required:</span>{' '}
            6th &amp; 7th consecutive-day pay is{' '}
            <span className="font-bold underline">never auto-calculated</span> or auto-populated
            into OT/DT. Review the technician&apos;s rolling 10-day history across all shows,
            venues, and employers below, then manually enter OT/DT per the active CBA.
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
              Worked Days in Window:{' '}
              <strong className="font-mono text-white">{workedDaysCount} / 10</strong>
            </span>
            {targetDaySummary && (
              <>
                <span className="rounded border border-amber-500/40 bg-amber-950/40 px-2 py-0.5 text-amber-200">
                  Event Streak on {targetDateIso}:{' '}
                  <strong className="font-mono">
                    {targetDaySummary.eventStreak > 0
                      ? `Day ${targetDaySummary.eventStreak}`
                      : '—'}
                  </strong>
                </span>
                <span className="rounded border border-cyan-500/40 bg-cyan-950/40 px-2 py-0.5 text-cyan-200">
                  Employer Streak on {targetDateIso}:{' '}
                  <strong className="font-mono">
                    {targetDaySummary.employerStreak > 0
                      ? `Day ${targetDaySummary.employerStreak}`
                      : '—'}
                  </strong>
                </span>
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200">
                  All-Shows Streak:{' '}
                  <strong className="font-mono">
                    {targetDaySummary.overallStreak > 0
                      ? `Day ${targetDaySummary.overallStreak}`
                      : '—'}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Chronological 10-Day Table */}
        <div className="flex-1 overflow-y-auto p-4">
          {errorMsg && (
            <div className="mb-3 rounded border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="space-y-2 py-4">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div key={idx} className="h-8 w-full animate-pulse rounded bg-slate-800/70" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="border-b border-slate-800 px-2.5 py-2">Date</th>
                    <th className="border-b border-slate-800 px-2 py-2">Day</th>
                    <th className="border-b border-slate-800 px-2 py-2">Streak</th>
                    <th className="border-b border-slate-800 px-2.5 py-2">Show / Event Series</th>
                    <th className="border-b border-slate-800 px-2 py-2">Employer</th>
                    <th className="border-b border-slate-800 px-2 py-2">Venue</th>
                    <th className="border-b border-slate-800 px-2 py-2">Position</th>
                    <th className="border-b border-slate-800 px-2.5 py-2 text-right">
                      Times / Hours
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {days.map((day) => {
                    const primaryStreak =
                      target.kind === 'EVENT'
                        ? day.eventStreak || day.overallStreak
                        : day.employerStreak || day.overallStreak
                    const streakLabel =
                      day.isGap || primaryStreak <= 0
                        ? 'Off / Gap'
                        : primaryStreak >= 7
                          ? `Day ${primaryStreak} (7th+)`
                          : `Day ${primaryStreak}`

                    const streakBadgeCls = day.isGap
                      ? 'border border-slate-700 bg-slate-900 text-slate-500'
                      : primaryStreak >= 7
                        ? 'bg-rose-500 text-white font-black'
                        : primaryStreak === 6
                          ? 'bg-amber-400 text-slate-950 font-black'
                          : 'border border-emerald-500/40 bg-emerald-950/60 text-emerald-200 font-semibold'

                    const rowHighlight = day.isTargetDate
                      ? 'bg-amber-950/35'
                      : day.isGap
                        ? 'bg-slate-950/50 text-slate-500'
                        : 'bg-[#0F172A] hover:bg-slate-900/70'

                    if (day.isGap) {
                      return (
                        <tr key={day.date} className={rowHighlight}>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px]">
                            {day.date}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px]">
                            {day.dayOfWeek}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${streakBadgeCls}`}
                            >
                              {streakLabel}
                            </span>
                          </td>
                          <td colSpan={5} className="px-2.5 py-2 italic text-slate-600">
                            No recorded shifts or confirmed calls
                          </td>
                        </tr>
                      )
                    }

                    return day.shifts.map((shift, sIdx) => {
                      const { timeRange, hoursLabel } = formatShiftHoursSummary(shift)
                      const isOtherShow =
                        activeShow?.id && shift.showId && String(shift.showId) !== String(activeShow.id)

                      return (
                        <tr key={`${day.date}-${shift.id}`} className={rowHighlight}>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px] font-semibold text-white">
                            {sIdx === 0 ? (
                              <span className="inline-flex items-center gap-1">
                                {day.date}
                                {day.isTargetDate && (
                                  <span className="rounded bg-cyan-500/20 px-1 py-0.2 text-[9px] font-bold text-cyan-300">
                                    FLAGGED
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-600">&rdsh;</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] text-slate-300">
                            {sIdx === 0 ? day.dayOfWeek : ''}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2">
                            {sIdx === 0 && (
                              <div className="flex flex-col items-start gap-0.5">
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${streakBadgeCls}`}
                                >
                                  {streakLabel}
                                </span>
                                {target.kind === 'EVENT' && day.eventStreak === 0 && day.overallStreak > 0 && (
                                  <span className="text-[9px] text-slate-400">Other Event</span>
                                )}
                                {target.kind === 'EMPLOYER' && day.employerStreak === 0 && day.overallStreak > 0 && (
                                  <span className="text-[9px] text-slate-400">Other Employer</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isOtherShow ? (
                                <Link
                                  href={`/steward/${shift.showId}`}
                                  onClick={onClose}
                                  className="font-semibold text-cyan-200 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-100"
                                >
                                  {shift.showName}
                                </Link>
                              ) : (
                                <span className="font-semibold text-white">{shift.showName}</span>
                              )}
                              {shift.jobNumber && (
                                <span className="font-mono text-[10px] text-slate-400">
                                  #{shift.jobNumber}
                                </span>
                              )}
                              {shift.eventSeries && (
                                <span className="rounded border border-amber-500/40 bg-amber-950/60 px-1.5 py-0.2 text-[9px] font-bold text-amber-200">
                                  Series: {shift.eventSeries}
                                </span>
                              )}
                              {shift.isSameEvent && (
                                <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold text-amber-300">
                                  Same Event
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-slate-200">
                            <span className={shift.isSameEmployer ? 'font-semibold text-cyan-200' : ''}>
                              {shift.employerName}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-slate-300">{shift.venueName}</td>
                          <td className="px-2 py-2 text-cyan-200">{shift.positionTitle}</td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-right font-mono text-[11px]">
                            {timeRange && (
                              <div className="text-cyan-200">{timeRange}</div>
                            )}
                            <div
                              className={
                                shift.source === 'DISPATCH'
                                  ? 'text-[10px] text-amber-300'
                                  : 'text-emerald-300'
                              }
                            >
                              {hoursLabel}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900/90 px-4 py-2.5 text-[11px] text-slate-400">
          <span>
            Sources: <strong className="text-emerald-300">Steward Time Entries</strong> +{' '}
            <strong className="text-amber-300">Confirmed Dispatch Calls</strong> (all shows, venues &amp; employers)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 bg-slate-800 px-3 py-1 font-bold text-slate-200 hover:bg-slate-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
