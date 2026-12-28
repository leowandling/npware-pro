'use client'
import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { ArrowLeft, Calendar, EyeOff } from 'lucide-react'
import type { CalendarUserRole } from '@/components/CalendarJobCallsModal'
import {
  formatTimeDisplay,
  isActiveAssignmentStatus,
  toLocalDateKey,
  toLocalHHMM,
} from '@/lib/dispatchCandidates'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface ShowHeaderRecord {
  id: string
  project_name: string
  job_number?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  venue_id?: string | null
  employer_id?: string | null
  payroll_company_id?: string | null
  owner_steward_id?: string | null
}

interface RawCallAssignment {
  id: string | number
  employee_id?: string | number | null
  status?: string | null
  override_by?: string | null
  crew_members?: CrewInfo | CrewInfo[] | null
}

interface RawLaborCall {
  id: string | number
  call_start: string
  call_end?: string | null
  headcount_needed?: number | null
  published_by?: string | null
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
}

interface CallCardRow {
  key: string
  dateKey: string
  startSort: string
  startTime: string
  endTime: string
  position: string
  employeeLabel: string
  statusLabel: 'Confirmed' | 'Unconfirmed' | 'Open'
  confirmedBy: string
  isUnassigned: boolean
}

type SortField = 'START_TIME' | 'POSITION' | 'EMPLOYEE' | 'STATUS'

function ordinalSuffix(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return 'th'
  const mod10 = day % 10
  if (mod10 === 1) return 'st'
  if (mod10 === 2) return 'nd'
  if (mod10 === 3) return 'rd'
  return 'th'
}

function formatOrdinalDateBanner(dateKey: string): string {
  if (!dateKey || dateKey === 'UNSCHEDULED') return 'Unscheduled'
  const d = new Date(`${dateKey}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateKey
  const weekday = d.toLocaleDateString('en-US', { weekday: 'long' })
  const day = d.getDate()
  const month = d.toLocaleDateString('en-US', { month: 'long' })
  const year = d.getFullYear()
  return `${weekday} ${day}${ordinalSuffix(day)}, ${month} ${year}`
}

function formatShortTabDate(dateKey: string): string {
  if (!dateKey || dateKey === 'UNSCHEDULED') return 'Unscheduled'
  const d = new Date(`${dateKey}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateKey
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatSummaryDate(iso?: string | null): string {
  if (!iso) return 'TBD'
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return String(iso)
  const day = String(d.getDate()).padStart(2, '0')
  const mon = d.toLocaleDateString('en-US', { month: 'short' })
  return `${day} ${mon} ${d.getFullYear()}`
}

function formatLowerAmPmTime(iso?: string | null, fallback = '08:00'): string {
  return formatTimeDisplay(iso, fallback).toLowerCase()
}

function formatLastFirst(c?: CrewInfo): string {
  if (!c) return 'Assigned Tech'
  const last = String(c.last_name || '').trim()
  const first = String(c.first_name || '').trim()
  if (last && first) return `${last}, ${first}`
  if (last || first) return last || first
  const full = String(c.full_name || '').trim()
  return full || 'Assigned Tech'
}

function formatFirstLast(c?: CrewInfo): string | null {
  if (!c) return null
  const first = String(c.first_name || '').trim()
  const last = String(c.last_name || '').trim()
  if (first && last) return `${first} ${last}`
  if (last || first) return last || first
  return String(c.full_name || '').trim() || null
}

function CalendarShowCallsInner() {
  const params = useParams<{ showId: string }>()
  const showId = String(params?.showId || '')

  const [userRole, setUserRole] = useState<CalendarUserRole>('tech')
  const [roleChecked, setRoleChecked] = useState(false)
  const [showCalendarCalls, setShowCalendarCalls] = useState(true)

  const [show, setShow] = useState<ShowHeaderRecord | null>(null)
  const [venueName, setVenueName] = useState<string>('Venue TBD')
  const [employerName, setEmployerName] = useState<string>('Employer TBD')
  const [payrollName, setPayrollName] = useState<string>('—')
  const [stewardName, setStewardName] = useState<string>('Unassigned')
  const [createdByName, setCreatedByName] = useState<string>('—')
  const [calls, setCalls] = useState<RawLaborCall[]>([])
  const [crewMap, setCrewMap] = useState<Record<string, CrewInfo>>({})
  const [selectedDay, setSelectedDay] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<SortField>('START_TIME')
  const [loading, setLoading] = useState(true)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const isStaff = userRole === 'admin' || userRole === 'dispatcher' || userRole === 'steward'
  const isAdmin = userRole === 'admin'
  const canViewCalls = isStaff || showCalendarCalls

  // Resolve authenticated role cleanly (localhost dev = admin; prod = app_metadata / crew_members)
  useEffect(() => {
    let active = true
    const resolveRole = async () => {
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      if (isLocalhost) {
        if (active) {
          setUserRole('admin')
          setRoleChecked(true)
        }
        return
      }

      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (active) {
          setUserRole('tech')
          setRoleChecked(true)
        }
        return
      }

      const appRole = String(user.app_metadata?.role || '').toLowerCase()
      if (appRole === 'admin' || appRole === 'dispatcher' || appRole === 'steward') {
        if (active) {
          setUserRole(appRole)
          setRoleChecked(true)
        }
        return
      }

      if (user.email) {
        const { data: cm } = await supabase
          .from('crew_members')
          .select('is_admin, role')
          .ilike('email', user.email)
          .limit(1)
          .maybeSingle()
        if (!active) return
        if (cm?.is_admin === true || String(cm?.role || '').toLowerCase() === 'admin') {
          setUserRole('admin')
          setRoleChecked(true)
          return
        }
        const r = String(cm?.role || '').toLowerCase()
        if (r === 'dispatcher' || r === 'steward') {
          setUserRole(r)
          setRoleChecked(true)
          return
        }
      }

      if (active) {
        setUserRole('tech')
        setRoleChecked(true)
      }
    }

    void resolveRole()
    return () => {
      active = false
    }
  }, [])

  // Single Promise.all round-trip fired immediately on mount (in parallel with role check)
  useEffect(() => {
    if (!showId) return
    let active = true

    ;(async () => {
      await Promise.resolve()
      if (!active) return
      setLoading(true)
      setErrMsg(null)
      const errs: string[] = []
      const [orgRes, showRes, callRes] = await Promise.all([
        supabase.from('org_settings').select('show_calendar_calls').limit(1).maybeSingle(),
        supabase
          .from('shows')
          .select(
            'id, project_name, job_number, status, start_date, end_date, venue_id, employer_id, payroll_company_id, owner_steward_id, venues(id, venue_name), employers!shows_employer_id_fkey(id, legal_name, payroll_portal_name), payroll:employers!shows_payroll_company_id_fkey(id, legal_name, payroll_portal_name), steward:crew_members!shows_owner_steward_id_fkey(id, first_name, last_name, full_name)'
          )
          .eq('id', showId)
          .maybeSingle(),
        supabase
          .from('labor_calls')
          .select(
            'id, call_start, call_end, headcount_needed, published_by, archived_position_title, positions(position_title), skills(skill_name), call_assignments(id, employee_id, status, override_by, crew_members!call_assignments_employee_id_fkey(id, first_name, last_name, full_name))'
          )
          .eq('show_id', showId)
          .is('cancelled_at', null)
          .order('call_start', { ascending: true }),
      ])

      if (!active) return
      if (orgRes.error) errs.push(`Org settings error: ${orgRes.error.message}`)
      if (showRes.error) errs.push(`Show load error: ${showRes.error.message}`)
      if (callRes.error) errs.push(`Labor calls load error: ${callRes.error.message}`)

      const callsAllowedForCrew = orgRes.data?.show_calendar_calls !== false
      setShowCalendarCalls(callsAllowedForCrew)

      const rawShow = (showRes.data || null) as
        | (ShowHeaderRecord & {
            venues?: { id: string; venue_name?: string | null } | Array<{ id: string; venue_name?: string | null }> | null
            employers?: { id: string; legal_name?: string | null; payroll_portal_name?: string | null } | Array<{ id: string; legal_name?: string | null; payroll_portal_name?: string | null }> | null
            payroll?: { id: string; legal_name?: string | null; payroll_portal_name?: string | null } | Array<{ id: string; legal_name?: string | null; payroll_portal_name?: string | null }> | null
            steward?: CrewInfo | CrewInfo[] | null
          })
        | null

      setShow(rawShow)
      if (!rawShow) {
        setErrMsg(errs.length > 0 ? errs.join(' | ') : 'Show not found.')
        setLoading(false)
        return
      }

      const venObj = Array.isArray(rawShow.venues) ? rawShow.venues[0] : rawShow.venues
      const primaryEmp = Array.isArray(rawShow.employers) ? rawShow.employers[0] : rawShow.employers
      const payrollEmp =
        (Array.isArray(rawShow.payroll) ? rawShow.payroll[0] : rawShow.payroll) || primaryEmp
      const stewardObj = Array.isArray(rawShow.steward) ? rawShow.steward[0] : rawShow.steward

      setVenueName(venObj?.venue_name || 'Venue TBD')
      setEmployerName(primaryEmp?.legal_name || 'Employer TBD')
      setPayrollName(
        payrollEmp
          ? payrollEmp.payroll_portal_name
            ? `${payrollEmp.legal_name} (${payrollEmp.payroll_portal_name})`
            : payrollEmp.legal_name || 'NA'
          : 'NA'
      )
      setStewardName(formatFirstLast(stewardObj || undefined) || 'Unassigned')

      const callRows = (callRes.data || []) as RawLaborCall[]
      setCalls(callRows)

      const nextCrewMap: Record<string, CrewInfo> = {}
      if (stewardObj?.id) nextCrewMap[String(stewardObj.id)] = stewardObj
      const overrideIds = new Set<string>()
      for (const c of callRows) {
        for (const a of c.call_assignments || []) {
          const cm = Array.isArray(a.crew_members) ? a.crew_members[0] : a.crew_members
          if (cm?.id) nextCrewMap[String(cm.id)] = cm
          if (a.override_by && !nextCrewMap[String(a.override_by)]) {
            overrideIds.add(String(a.override_by))
          }
        }
      }
      if (overrideIds.size > 0) {
        const { data: ovCrew } = await supabase
          .from('crew_members')
          .select('id, first_name, last_name, full_name')
          .in('id', Array.from(overrideIds))
        if (active && ovCrew) {
          for (const oc of ovCrew as CrewInfo[]) {
            if (oc.id) nextCrewMap[String(oc.id)] = oc
          }
        }
      }
      setCrewMap(nextCrewMap)

      const pubId = callRows.find((c) => Boolean(c.published_by))?.published_by || null
      if (pubId && nextCrewMap[String(pubId)]) {
        setCreatedByName(formatFirstLast(nextCrewMap[String(pubId)]) || '—')
      } else if (pubId) {
        void supabase
          .from('crew_members')
          .select('id, first_name, last_name, full_name')
          .eq('id', pubId)
          .maybeSingle()
          .then(({ data }) => {
            if (active && data) setCreatedByName(formatFirstLast(data as CrewInfo) || '—')
          })
      } else {
        setCreatedByName('—')
      }

      setErrMsg(errs.length > 0 ? errs.join(' | ') : null)
      setLoading(false)
    })()

    return () => {
      active = false
    }
  }, [showId])

  // Build individual call rows (assigned employees + open slots) grouped by date
  const allRows = useMemo<CallCardRow[]>(() => {
    const out: CallCardRow[] = []

    for (const c of calls) {
      const dateKey = toLocalDateKey(c.call_start) || 'UNSCHEDULED'
      const startSort = toLocalHHMM(c.call_start, '00:00')
      const startTime = formatLowerAmPmTime(c.call_start, '08:00')
      const endTime = formatLowerAmPmTime(c.call_end, '23:59')
      const posObj = Array.isArray(c.positions) ? c.positions[0] : c.positions
      const skObj = Array.isArray(c.skills) ? c.skills[0] : c.skills
      const position =
        posObj?.position_title || c.archived_position_title || skObj?.skill_name || 'Stagehand'

      const activeAssigns = (c.call_assignments || []).filter((a) =>
        isActiveAssignmentStatus(a.status)
      )

      for (const a of activeAssigns) {
        const emp = a.employee_id ? crewMap[String(a.employee_id)] : undefined
        const rawStatus = String(a.status || '').trim().toLowerCase()
        const isConfirmed = rawStatus === 'confirmed' || rawStatus === 'accepted'
        const overrideCrew = a.override_by ? crewMap[String(a.override_by)] : undefined
        const confirmedBy = isConfirmed
          ? formatFirstLast(overrideCrew) || formatFirstLast(emp) || '---'
          : '---'
        out.push({
          key: `${c.id}::${a.id}`,
          dateKey,
          startSort,
          startTime,
          endTime,
          position,
          employeeLabel: formatLastFirst(emp),
          statusLabel: isConfirmed ? 'Confirmed' : 'Unconfirmed',
          confirmedBy,
          isUnassigned: false,
        })
      }

      const needed = Math.max(1, Number(c.headcount_needed) || 1)
      const openSlots = Math.max(0, needed - activeAssigns.length)
      for (let i = 0; i < openSlots; i += 1) {
        out.push({
          key: `${c.id}::open-${i}`,
          dateKey,
          startSort,
          startTime,
          endTime,
          position,
          employeeLabel: 'Open / Unassigned',
          statusLabel: 'Open',
          confirmedBy: '---',
          isUnassigned: true,
        })
      }
    }

    return out
  }, [calls, crewMap])

  const dayKeys = useMemo(
    () => Array.from(new Set(allRows.map((r) => r.dateKey))).sort(),
    [allRows]
  )

  const visibleDayKeys = useMemo(() => {
    if (selectedDay === 'ALL' || !dayKeys.includes(selectedDay)) return dayKeys
    return [selectedDay]
  }, [dayKeys, selectedDay])

  const groupedByDay = useMemo(() => {
    const compareRows = (a: CallCardRow, b: CallCardRow) => {
      if (sortBy === 'POSITION') {
        return (
          a.position.localeCompare(b.position) ||
          a.startSort.localeCompare(b.startSort) ||
          a.employeeLabel.localeCompare(b.employeeLabel)
        )
      }
      if (sortBy === 'EMPLOYEE') {
        if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1
        return (
          a.employeeLabel.localeCompare(b.employeeLabel) ||
          a.startSort.localeCompare(b.startSort) ||
          a.position.localeCompare(b.position)
        )
      }
      if (sortBy === 'STATUS') {
        return (
          a.statusLabel.localeCompare(b.statusLabel) ||
          a.startSort.localeCompare(b.startSort) ||
          a.employeeLabel.localeCompare(b.employeeLabel)
        )
      }
      return (
        a.startSort.localeCompare(b.startSort) ||
        a.position.localeCompare(b.position) ||
        a.employeeLabel.localeCompare(b.employeeLabel)
      )
    }

    return visibleDayKeys.map((dk) => ({
      dateKey: dk,
      dateBanner: formatOrdinalDateBanner(dk),
      rows: allRows.filter((r) => r.dateKey === dk).sort(compareRows),
    }))
  }, [visibleDayKeys, allRows, sortBy])

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/calendar"
          prefetch={true}
          className="inline-flex items-center gap-1.5 rounded-md border border-teal-800/80 bg-[#0F2433] px-3 py-1.5 text-xs font-bold text-cyan-200 transition hover:border-cyan-500/60 hover:bg-[#143045] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>

        {isAdmin && !showCalendarCalls && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-950/50 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
            <EyeOff className="h-3.5 w-3.5" />
            Admin Preview — View Calls is hidden for non-admin crew
          </span>
        )}
      </div>

      {errMsg && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
          {errMsg}
        </div>
      )}

      {/* 4-Column Show Summary Header with Vertical Dividers */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '12px',
          borderRadius: '8px',
          border: '1px solid rgba(20, 83, 99, 0.55)',
          backgroundColor: '#131b22',
          padding: '14px 16px',
          fontSize: '13px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            borderRight: '1px solid rgba(148, 163, 184, 0.2)',
            paddingRight: '12px',
          }}
        >
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Jobs / Events: </span>
            <span style={{ color: '#ffffff', fontWeight: 700 }}>
              {show
                ? `${show.project_name}${show.job_number ? ` ${show.job_number}` : ''}`
                : loading
                  ? 'Loading...'
                  : '—'}
            </span>
          </div>
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Venue: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{venueName}</span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            borderRight: '1px solid rgba(148, 163, 184, 0.2)',
            paddingRight: '12px',
          }}
        >
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Start Date: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>
              {formatSummaryDate(show?.start_date)}
            </span>
          </div>
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>End Date: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>
              {formatSummaryDate(show?.end_date || show?.start_date)}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            borderRight: '1px solid rgba(148, 163, 184, 0.2)',
            paddingRight: '12px',
          }}
        >
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Employer: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{employerName}</span>
          </div>
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Payroll: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{payrollName}</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Steward: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{stewardName}</span>
          </div>
          <div style={{ lineHeight: 1.35 }}>
            <span style={{ color: '#60a5fa', fontWeight: 600 }}>Created by: </span>
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{createdByName}</span>
          </div>
        </div>
      </div>

      {/* Role-Gated Calls Roster */}
      {!loading && roleChecked && !canViewCalls ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-6 py-12 text-center">
          <EyeOff className="h-6 w-6 text-slate-400" />
          <div className="text-sm font-bold text-white">Call Sheet Hidden</div>
          <p className="max-w-md text-xs text-slate-400">
            Viewing call times and assigned crew rosters from the calendar is currently disabled by administrator settings.
          </p>
        </div>
      ) : loading || !roleChecked ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-10 w-full rounded-lg border border-teal-900/60 bg-[#0D1E2B]" />
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-11 w-full rounded-lg border border-teal-900/40 bg-[#0B1B27]" />
          ))}
        </div>
      ) : dayKeys.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 bg-[#0D1E2B]/60 py-10 text-center text-xs text-slate-400">
          No active labor calls scheduled for this show.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Optional Multi-Day Switcher */}
          {dayKeys.length > 1 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedDay('ALL')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                  selectedDay === 'ALL'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-teal-900 bg-slate-950/70 text-slate-300 hover:text-white'
                }`}
              >
                All Days ({dayKeys.length})
              </button>
              {dayKeys.map((dk) => (
                <button
                  key={dk}
                  type="button"
                  onClick={() => setSelectedDay(dk)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    selectedDay === dk
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-teal-900 bg-slate-950/70 text-slate-300 hover:text-white'
                  }`}
                >
                  {formatShortTabDate(dk)}
                </button>
              ))}
            </div>
          )}

          {/* Day-Grouped Call Cards */}
          {groupedByDay.map((group) => (
            <section
              key={group.dateKey}
              style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
              {/* Ordinal Date Heading + Inline Sort By Dropdown */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '14px',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '14px',
                    fontWeight: 700,
                    color: '#f8fafc',
                  }}
                >
                  <Calendar style={{ width: '15px', height: '15px', color: '#94a3b8' }} />
                  <span>{group.dateBanner}</span>
                </div>

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12.5px',
                    color: '#cbd5e1',
                  }}
                >
                  <span style={{ fontWeight: 500 }}>Sort by:</span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortField)}
                    style={{
                      borderRadius: '5px',
                      border: '1px solid #334155',
                      backgroundColor: '#1b222c',
                      color: '#f8fafc',
                      padding: '4px 10px',
                      fontSize: '12px',
                      fontWeight: 600,
                      colorScheme: 'dark',
                    }}
                  >
                    <option value="START_TIME">Start Time</option>
                    <option value="POSITION">Position</option>
                    <option value="EMPLOYEE">Employee</option>
                    <option value="STATUS">Status</option>
                  </select>
                </label>
              </div>

              {/* Clean 6-Column Teal Horizontal Call Cards with Vertical Column Dividers */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {group.rows.map((row) => (
                  <div
                    key={row.key}
                    style={{
                      display: 'grid',
                      gridTemplateColumns:
                        'minmax(86px, 0.8fr) minmax(86px, 0.8fr) minmax(130px, 1.35fr) minmax(130px, 1.1fr) minmax(110px, 1.15fr) minmax(130px, 1.05fr)',
                      alignItems: 'center',
                      borderRadius: '6px',
                      border: '1px solid rgba(45, 212, 191, 0.28)',
                      background:
                        'linear-gradient(180deg, rgba(11, 56, 66, 0.92) 0%, rgba(12, 46, 62, 0.92) 100%)',
                      padding: '10px 14px',
                      fontSize: '12.5px',
                      boxSizing: 'border-box',
                      overflowX: 'auto',
                    }}
                  >
                    <div
                      style={{
                        borderRight: '1px solid rgba(148, 163, 184, 0.24)',
                        paddingRight: '12px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        Start:
                      </div>
                      <div style={{ marginTop: '2px', color: '#f8fafc', fontWeight: 600 }}>
                        {row.startTime}
                      </div>
                    </div>

                    <div
                      style={{
                        borderRight: '1px solid rgba(148, 163, 184, 0.24)',
                        padding: '0 12px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        End:
                      </div>
                      <div style={{ marginTop: '2px', color: '#f8fafc', fontWeight: 600 }}>
                        {row.endTime}
                      </div>
                    </div>

                    <div
                      style={{
                        borderRight: '1px solid rgba(148, 163, 184, 0.24)',
                        padding: '0 12px',
                        minWidth: 0,
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        Position:
                      </div>
                      <div
                        style={{
                          marginTop: '2px',
                          color: '#f8fafc',
                          fontWeight: 600,
                          overflowWrap: 'break-word',
                        }}
                      >
                        {row.position}
                      </div>
                    </div>

                    <div
                      style={{
                        borderRight: '1px solid rgba(148, 163, 184, 0.24)',
                        padding: '0 12px',
                        minWidth: 0,
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        Employee:
                      </div>
                      <div
                        style={{
                          marginTop: '2px',
                          color: row.isUnassigned ? '#94a3b8' : '#ffffff',
                          fontStyle: row.isUnassigned ? 'italic' : 'normal',
                          fontWeight: row.isUnassigned ? 400 : 600,
                          overflowWrap: 'break-word',
                        }}
                      >
                        {row.employeeLabel}
                      </div>
                    </div>

                    <div
                      style={{
                        borderRight: '1px solid rgba(148, 163, 184, 0.24)',
                        padding: '0 12px',
                        minWidth: 0,
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        Status:
                      </div>
                      <div
                        style={{
                          marginTop: '2px',
                          fontWeight: 600,
                          color:
                            row.statusLabel === 'Confirmed'
                              ? '#86efac'
                              : row.statusLabel === 'Unconfirmed'
                                ? '#fde68a'
                                : '#94a3b8',
                        }}
                      >
                        {row.statusLabel}
                      </div>
                    </div>

                    <div style={{ paddingLeft: '12px', minWidth: 0 }}>
                      <div style={{ fontSize: '11px', color: '#60a5fa', fontWeight: 600 }}>
                        Confirmed By:
                      </div>
                      <div
                        style={{
                          marginTop: '2px',
                          color: row.confirmedBy === '---' ? '#94a3b8' : '#f8fafc',
                          fontWeight: 500,
                          overflowWrap: 'break-word',
                        }}
                      >
                        {row.confirmedBy}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CalendarShowCallsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl py-12 text-center text-xs text-slate-400">
          Loading call sheet...
        </div>
      }
    >
      <CalendarShowCallsInner />
    </Suspense>
  )
}
