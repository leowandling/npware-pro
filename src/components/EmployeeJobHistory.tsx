'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { ExternalLink, Flame, Lock } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import {
  buildEmployeeJobHistory,
  filterJobHistoryByDays,
  summarizeEmployeeJobHistory,
  type JobHistoryDaysFilter,
  type RawLaborCallAssignmentHistoryRow,
  type RawStewardJobHistoryRow,
} from '@/lib/employeeJobHistory'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface EmployeeJobHistoryStreakBanner {
  kind: 'EVENT' | 'EMPLOYER'
  streak: number
  targetDate: string
}

export interface EmployeeJobHistoryProps {
  employeeId: string
  defaultDaysFilter?: JobHistoryDaysFilter
  canViewRates?: boolean
  canEdit?: boolean
  /** Optional ISO YYYY-MM-DD anchor date (e.g., flagged 6th/7th-day date from Steward Grid). */
  anchorDate?: string | null
  /** Optional banner context shown when opened from a 6th/7th consecutive-day alert badge. */
  streakBanner?: EmployeeJobHistoryStreakBanner | null
}

const FILTER_OPTIONS: ReadonlyArray<{ value: JobHistoryDaysFilter; label: string }> = [
  { value: 10, label: '10 Days' },
  { value: 30, label: '30 Days' },
  { value: 90, label: '90 Days' },
  { value: 0, label: 'All History' },
]

export function EmployeeJobHistory({
  employeeId,
  defaultDaysFilter = 30,
  canViewRates = false,
  canEdit = false,
  anchorDate = null,
  streakBanner = null,
}: EmployeeJobHistoryProps) {
  const filterKey = `${employeeId}:${defaultDaysFilter}`
  const [filterOverride, setFilterOverride] = useState<{
    key: string
    value: JobHistoryDaysFilter
  } | null>(null)
  const daysFilter: JobHistoryDaysFilter =
    filterOverride && filterOverride.key === filterKey ? filterOverride.value : defaultDaysFilter
  const setDaysFilter = (value: JobHistoryDaysFilter) =>
    setFilterOverride({ key: filterKey, value })
  const [stewardEntries, setStewardEntries] = useState<RawStewardJobHistoryRow[]>([])
  const [callAssignments, setCallAssignments] = useState<RawLaborCallAssignmentHistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!employeeId) return
    let active = true

    ;(async () => {
      setLoading(true)
      setErrorMsg(null)

      const [stewardRes, callsRes] = await Promise.all([
        supabase
          .from('steward_time_entries')
          .select(
            'id, show_id, date_worked, position_id, level_number, base_rate, show_call_rate, start_time, end_time, st_hours, ot_hours, dt_hours, hdr_hours, mp_hours, num_show_calls, meals, reconciled, archived_position_title, positions(position_title), shows(id, project_name, job_number, status, pipeline_stage, venues(venue_name), employers!shows_employer_id_fkey(legal_name))'
          )
          .eq('employee_id', employeeId)
          .order('date_worked', { ascending: false })
          .limit(500),
        supabase
          .from('call_assignments')
          .select(
            'id, status, labor_calls!inner(id, show_id, position_id, resolved_level, base_pay_rate, call_start, call_end, cancelled_at, archived_position_title, positions(position_title), shows(id, project_name, job_number, status, pipeline_stage, venues(venue_name), employers!shows_employer_id_fkey(legal_name)))'
          )
          .eq('employee_id', employeeId)
          .in('status', ['confirmed', 'accepted'])
          .limit(500),
      ])

      if (!active) return
      if (stewardRes.error) {
        setErrorMsg(`Could not load worked shifts: ${stewardRes.error.message}`)
      } else if (callsRes.error) {
        setErrorMsg(`Could not load confirmed assignments: ${callsRes.error.message}`)
      }

      setStewardEntries((stewardRes.data || []) as RawStewardJobHistoryRow[])
      setCallAssignments((callsRes.data || []) as RawLaborCallAssignmentHistoryRow[])
      setLoading(false)
    })()

    return () => {
      active = false
    }
  }, [employeeId])

  const allHistory = useMemo(
    () =>
      buildEmployeeJobHistory({
        stewardEntries,
        callAssignments,
        referenceDateIso: anchorDate,
      }),
    [stewardEntries, callAssignments, anchorDate]
  )

  const visibleHistory = useMemo(
    () => filterJobHistoryByDays(allHistory, daysFilter, anchorDate),
    [allHistory, daysFilter, anchorDate]
  )

  const summary = useMemo(() => summarizeEmployeeJobHistory(visibleHistory), [visibleHistory])

  return (
    <div className="space-y-3 text-xs text-slate-100">
      {/* Optional 6th/7th-Day Manual Verification Banner */}
      {streakBanner && (
        <div className="rounded-lg border border-amber-500/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
              <Flame className="h-3 w-3" />
              {streakBanner.kind === 'EVENT' ? 'EVT' : 'EMP'} DAY {streakBanner.streak}
            </span>
            <span className="font-semibold text-amber-200">
              Manual 6th/7th Consecutive-Day Verification ({streakBanner.targetDate})
            </span>
          </div>
          <p className="mt-1 text-amber-100/90">
            6th &amp; 7th consecutive-day pay is <strong className="underline">never auto-calculated</strong>.
            Verify consecutive worked days below across all shows, venues, and employers, then enter OT/DT per the governing CBA.
          </p>
        </div>
      )}

      {/* Filter Pills + Help */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = daysFilter === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDaysFilter(opt.value)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/30'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/50 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
          <HelpBubble
            title="Employee Job History"
            text="Combines reconciled Steward time entries with confirmed Dispatch calls. When both exist for the same show and date, the reconciled Steward entry takes priority. Highlighted rows mark shifts inside a rolling 10-day consecutive work streak."
          />
        </div>

        {/* Summary Totals */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
            Shifts: <strong className="font-mono text-white">{summary.shiftCount}</strong>
          </span>
          <span className="rounded border border-cyan-500/40 bg-cyan-950/40 px-2 py-0.5 text-cyan-200">
            Total Hours: <strong className="font-mono text-white">{summary.totalHours.toFixed(2)}h</strong>
          </span>
          {summary.otHours + summary.dtHours > 0 && (
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-slate-300">
              ST {summary.stHours} &bull; OT {summary.otHours}
              {summary.dtHours > 0 ? ` • DT ${summary.dtHours}` : ''}
            </span>
          )}
          {summary.maxConsecutiveStreak >= 2 && (
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono font-bold ${
                summary.maxConsecutiveStreak >= 6
                  ? 'border border-amber-400 bg-amber-950/70 text-amber-200'
                  : 'border border-amber-500/40 bg-slate-900 text-amber-300'
              }`}
            >
              <Flame className="h-3 w-3" />
              Max Streak: Day {summary.maxConsecutiveStreak}
            </span>
          )}
          {canViewRates && summary.subtotalAmount > 0 && (
            <span className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 font-mono font-bold text-emerald-200">
              SubTot: ${summary.subtotalAmount.toFixed(2)}
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* History Table */}
      {loading ? (
        <div className="space-y-1.5 py-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-9 w-full animate-pulse rounded bg-slate-800/70" />
          ))}
        </div>
      ) : visibleHistory.length === 0 ? (
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-6 text-center text-slate-400">
          No worked shifts or confirmed assignments found for this time range.
          {daysFilter !== 0 && allHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setDaysFilter(0)}
              className="ml-2 font-bold text-cyan-300 underline hover:text-cyan-200"
            >
              View All History ({allHistory.length})
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
              <tr>
                <th className="border-b border-slate-800 px-2.5 py-2">Date</th>
                <th className="border-b border-slate-800 px-2.5 py-2">Show / Employer / Venue</th>
                <th className="border-b border-slate-800 px-2 py-2">Position</th>
                <th className="border-b border-slate-800 px-2 py-2 text-right">Hours / Time</th>
                <th className="border-b border-slate-800 px-2 py-2 text-center">Meals</th>
                {canViewRates && (
                  <>
                    <th className="border-b border-slate-800 px-2 py-2 text-right">Rate</th>
                    <th className="border-b border-slate-800 px-2 py-2 text-right">SubTot</th>
                  </>
                )}
                {canEdit && <th className="border-b border-slate-800 px-2.5 py-2 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {visibleHistory.map((row) => {
                const isStreakHighlight = row.inRolling10DayStreak
                const rowTone = row.isSixthOrSeventhDay
                  ? 'bg-amber-950/45 border-l-2 border-l-amber-400'
                  : isStreakHighlight
                    ? 'bg-amber-950/20 border-l-2 border-l-amber-500/70'
                    : 'hover:bg-slate-900/70'

                const hourParts: string[] = []
                if (row.stHours > 0) hourParts.push(`${row.stHours} ST`)
                if (row.otHours > 0) hourParts.push(`${row.otHours} OT`)
                if (row.dtHours > 0) hourParts.push(`${row.dtHours} DT`)
                if (row.hdrHours > 0) hourParts.push(`${row.hdrHours} HDR`)
                if (row.numShowCalls > 0) hourParts.push(`${row.numShowCalls} Sho`)

                const timeLabel =
                  row.startTime && row.endTime
                    ? `${row.startTime}–${row.endTime}`
                    : row.startTime
                      ? `${row.startTime}–`
                      : ''

                const canJumpToShow = canEdit && Boolean(row.showId) && !row.isPayrollLocked

                return (
                  <tr key={row.id} className={rowTone}>
                    <td className="whitespace-nowrap px-2.5 py-2 align-top">
                      <div className="font-mono font-bold text-cyan-200">{row.dateDisplay}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        {row.isSixthOrSeventhDay ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black uppercase text-slate-950">
                            <Flame className="h-2.5 w-2.5" />
                            DAY {row.consecutiveDayNumber}
                          </span>
                        ) : isStreakHighlight ? (
                          <span className="rounded border border-amber-500/50 bg-amber-950/60 px-1.5 py-0.2 font-mono text-[9px] font-bold text-amber-200">
                            Streak D{row.consecutiveDayNumber}
                          </span>
                        ) : null}
                        <span
                          className={`rounded px-1.5 py-0.2 text-[9px] font-bold uppercase ${
                            row.source === 'STEWARD'
                              ? row.reconciled
                                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                                : 'bg-cyan-950/80 text-cyan-200 border border-cyan-500/40'
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
                          }`}
                        >
                          {row.source === 'STEWARD'
                            ? row.reconciled
                              ? 'Reconciled'
                              : 'Steward'
                            : 'Confirmed'}
                        </span>
                      </div>
                    </td>

                    <td className="px-2.5 py-2 align-top">
                      <div className="font-semibold text-white">
                        {row.showTitle}
                        {row.jobNumber && (
                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                            #{row.jobNumber}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        <span className="text-slate-300">{row.employerName}</span>
                        {row.venueName !== '—' && <span> &bull; {row.venueName}</span>}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-2 py-2 align-top">
                      <div className="font-medium text-slate-200">{row.positionTitle}</div>
                      {row.skillLevel != null && (
                        <span className="mt-0.5 inline-block rounded bg-slate-800 px-1.5 py-0.2 font-mono text-[10px] text-cyan-300">
                          L{row.skillLevel}
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono">
                      {hourParts.length > 0 ? (
                        <div className="font-semibold text-emerald-300">{hourParts.join(' · ')}</div>
                      ) : (
                        <div className="text-slate-400">Confirmed Call</div>
                      )}
                      {timeLabel && <div className="text-[10px] text-slate-400">{timeLabel}</div>}
                    </td>

                    <td className="whitespace-nowrap px-2 py-2 text-center align-top font-mono text-slate-300">
                      {row.meals != null ? row.meals : '—'}
                    </td>

                    {canViewRates && (
                      <>
                        <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono text-slate-200">
                          {row.rate > 0 ? `$${row.rate.toFixed(2)}` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono font-bold text-emerald-300">
                          {row.subtotal > 0 ? `$${row.subtotal.toFixed(2)}` : '—'}
                        </td>
                      </>
                    )}

                    {canEdit && (
                      <td className="whitespace-nowrap px-2.5 py-2 text-right align-top">
                        {canJumpToShow ? (
                          <Link
                            href={`/steward/${row.showId}`}
                            className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/60 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500 hover:text-slate-950"
                          >
                            Jump to Show
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        ) : row.isPayrollLocked ? (
                          <span
                            title={`Show status "${row.payrollStatus}" is completed/locked`}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-400"
                          >
                            <Lock className="h-3 w-3" />
                            Locked
                          </span>
                        ) : null}
                      </td>
                    )}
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

export default EmployeeJobHistory
