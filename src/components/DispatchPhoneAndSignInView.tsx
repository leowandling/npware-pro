'use client'

import React, { useState, useMemo, useCallback } from 'react'
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  MinusCircle,
  Phone,
  Printer,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import {
  type CallAssignmentRecord,
  type CrewMemberRecord,
  type LaborCallRecord,
  formatTimeDisplay,
  toLocalDateKey,
} from '@/lib/dispatchCandidates'
import { gridCellProps } from '@/lib/tableNav'

export interface PositionRecordRef {
  id: number
  position_title: string
  level_number?: number | null
  skill_id?: number | null
}

export interface SkillRecordRef {
  id: number
  skill_name: string
}

export interface VenueRecordRef {
  id?: string | number
  venue_name?: string | null
  address?: string | null
  phone?: string | null
}

export interface EmployerRecordRef {
  id?: string | number
  legal_name?: string | null
}

export interface DispatchPhoneAndSignInViewProps {
  show: {
    id: string
    project_name: string
    job_number?: string | null
    start_date?: string | null
    end_date?: string | null
    owner_steward_id?: string | null
  }
  calls: LaborCallRecord[]
  assignments: CallAssignmentRecord[]
  crew: CrewMemberRecord[]
  positions: PositionRecordRef[]
  skills: SkillRecordRef[]
  venue?: VenueRecordRef | null
  employer?: EmployerRecordRef | null
  stewardName?: string | null
  orgName?: string | null
  defaultCallEndTime?: string
  resolveCallLabel?: (c?: LaborCallRecord | null) => string
  onUpdateStatus?: (
    assignment: CallAssignmentRecord,
    status: 'confirmed' | 'passed' | 'declined' | 'offered'
  ) => Promise<void> | void
  onClearAssignment?: (assignment: CallAssignmentRecord) => Promise<void> | void
  onUpdateNotes?: (
    assignmentId: string | number,
    notes: string
  ) => Promise<void> | void
  onClose?: () => void
  initialTab?: 'phone' | 'signin'
}

export interface PhoneSheetCrewRow {
  assignmentId: string | number
  callId: string | number
  employeeId: string | number
  dateKey: string
  startTime: string
  endTime: string
  positionTitle: string
  employeeName: string
  lastName: string
  firstName: string
  senNumber: number | null
  status: 'confirmed' | 'offered' | 'passed' | 'declined' | string
  phone: string
  notes: string
  assignment: CallAssignmentRecord
  call: LaborCallRecord
  worker?: CrewMemberRecord | null
}

export function formatFullDayHeader(dayKey: string): string {
  if (!dayKey) return 'Date TBA'
  const [y, m, d] = dayKey.split('-').map(Number)
  if (!y || !m || !d) return dayKey
  const dateObj = new Date(y, m - 1, d)
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

export function buildPhoneSheetCsv(rows: PhoneSheetCrewRow[], projectName: string): string {
  const headers = [
    'Date',
    'Start Time',
    'End Time',
    'Position',
    'Employee Name',
    'Sen #',
    'Status',
    'Phone',
    'Notes',
  ]
  const escapeCsv = (val: unknown) => {
    const s = String(val ?? '').trim()
    return `"${s.replace(/"/g, '""')}"`
  }
  const lines = [
    headers.map(escapeCsv).join(','),
    ...rows.map((r) =>
      [
        r.dateKey,
        r.startTime,
        r.endTime,
        r.positionTitle,
        r.employeeName,
        r.senNumber ?? '',
        r.status.toUpperCase(),
        r.phone,
        r.notes,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ]
  return lines.join('\r\n')
}

export function downloadPhoneSheetCsv(
  rows: PhoneSheetCrewRow[],
  projectName: string,
  dateLabel?: string
) {
  const csvContent = buildPhoneSheetCsv(rows, projectName)
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const cleanProj = (projectName || 'Show').replace(/[^a-zA-Z0-9_-]/g, '_')
  const cleanDate = (dateLabel || 'All_Dates').replace(/[^a-zA-Z0-9_-]/g, '_')
  a.href = url
  a.download = `Phone_Sheet_${cleanProj}_${cleanDate}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function DispatchPhoneAndSignInView({
  show,
  calls,
  assignments,
  crew,
  positions,
  skills,
  venue,
  employer,
  stewardName,
  orgName,
  defaultCallEndTime = '23:59',
  resolveCallLabel,
  onUpdateStatus,
  onClearAssignment,
  onUpdateNotes,
  onClose,
  initialTab = 'phone',
}: DispatchPhoneAndSignInViewProps) {
  const [activeTab, setActiveTab] = useState<'phone' | 'signin'>(initialTab)
  const [selectedDay, setSelectedDay] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<'time' | 'sen' | 'pos' | 'name'>('time')
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null)
  const [blankRowsCount, setBlankRowsCount] = useState<number>(3)
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({})

  // Crew and call maps for fast lookup
  const crewMap = useMemo(() => new Map(crew.map((c) => [String(c.id), c])), [crew])
  const callMap = useMemo(() => new Map(calls.map((c) => [String(c.id), c])), [calls])
  const posMap = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions])
  const skillMap = useMemo(() => new Map(skills.map((s) => [s.id, s.skill_name])), [skills])

  // Resolve position/skill label
  const getCallLabel = useCallback(
    (c?: LaborCallRecord | null) => {
      if (!c) return 'Call'
      if (resolveCallLabel) return resolveCallLabel(c)
      return (
        posMap.get(Number(c.position_id))?.position_title ||
        c.archived_position_title ||
        skillMap.get(Number(c.required_skill_id)) ||
        'Call'
      )
    },
    [posMap, skillMap, resolveCallLabel]
  )

  // Build assigned crew rows
  const allCrewRows: PhoneSheetCrewRow[] = useMemo(() => {
    const list: PhoneSheetCrewRow[] = []

    for (const asg of assignments) {
      if (!asg.call_id) continue
      const call = callMap.get(String(asg.call_id))
      if (!call) continue
      const w = asg.employee_id ? crewMap.get(String(asg.employee_id)) : null
      const dateKey = toLocalDateKey(call.call_start)
      const startTime = formatTimeDisplay(call.call_start, '08:00')
      const endTime = formatTimeDisplay(call.call_end, defaultCallEndTime)
      const positionTitle = getCallLabel(call)

      let employeeName = '— Unassigned —'
      let lastName = 'zzz'
      let firstName = 'zzz'
      if (w) {
        lastName = (w.last_name || '').trim()
        firstName = (w.first_name || '').trim()
        if (lastName && firstName) {
          employeeName = `${lastName}, ${firstName}`
        } else {
          employeeName = w.full_name || `${lastName} ${firstName}`.trim() || 'Tech'
        }
      }

      const rawStatus = (asg.status || 'offered').toLowerCase()
      const status =
        rawStatus === 'accepted' ? 'confirmed' : rawStatus

      const phone = (w?.phone || (w as { mobile_phone?: string })?.mobile_phone || '').trim()
      const notes = (asg.notes || '').trim()

      list.push({
        assignmentId: asg.id,
        callId: call.id,
        employeeId: asg.employee_id,
        dateKey,
        startTime,
        endTime,
        positionTitle,
        employeeName,
        lastName,
        firstName,
        senNumber: w?.sen_number ?? null,
        status,
        phone,
        notes,
        assignment: asg,
        call,
        worker: w,
      })
    }

    return list
  }, [assignments, callMap, crewMap, defaultCallEndTime, getCallLabel])

  // Extract all distinct dates
  const availableDays = useMemo(() => {
    const daySet = new Set<string>()
    for (const c of calls) {
      const dk = toLocalDateKey(c.call_start)
      if (dk) daySet.add(dk)
    }
    for (const r of allCrewRows) {
      if (r.dateKey) daySet.add(r.dateKey)
    }
    return Array.from(daySet).sort()
  }, [calls, allCrewRows])

  // Filter and sort rows
  const filteredRows = useMemo(() => {
    let rows = allCrewRows

    if (selectedDay !== 'ALL') {
      rows = rows.filter((r) => r.dateKey === selectedDay)
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      rows = rows.filter(
        (r) =>
          r.employeeName.toLowerCase().includes(q) ||
          r.positionTitle.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          String(r.senNumber ?? '').includes(q)
      )
    }

    // Sort
    return [...rows].sort((a, b) => {
      // Primary date sort when viewing all days
      if (selectedDay === 'ALL' && a.dateKey !== b.dateKey) {
        return a.dateKey.localeCompare(b.dateKey)
      }

      if (sortBy === 'time') {
        const timeDiff = a.startTime.localeCompare(b.startTime)
        if (timeDiff !== 0) return timeDiff
        return a.employeeName.localeCompare(b.employeeName)
      } else if (sortBy === 'sen') {
        const senA = a.senNumber ?? 99999
        const senB = b.senNumber ?? 99999
        if (senA !== senB) return senA - senB
        return a.employeeName.localeCompare(b.employeeName)
      } else if (sortBy === 'pos') {
        const posDiff = a.positionTitle.localeCompare(b.positionTitle)
        if (posDiff !== 0) return posDiff
        return a.employeeName.localeCompare(b.employeeName)
      } else {
        // Name A-Z
        const lastDiff = a.lastName.localeCompare(b.lastName)
        if (lastDiff !== 0) return lastDiff
        return a.firstName.localeCompare(b.firstName)
      }
    })
  }, [allCrewRows, selectedDay, searchQuery, sortBy])

  // Group filtered rows by day for day-grouped view
  const dayGroups = useMemo(() => {
    const groups: Array<{ dayKey: string; rows: PhoneSheetCrewRow[] }> = []
    const map = new Map<string, PhoneSheetCrewRow[]>()

    for (const r of filteredRows) {
      const list = map.get(r.dateKey) || []
      list.push(r)
      map.set(r.dateKey, list)
    }

    const sortedDayKeys = Array.from(map.keys()).sort()
    for (const dk of sortedDayKeys) {
      groups.push({
        dayKey: dk,
        rows: map.get(dk) || [],
      })
    }

    return groups
  }, [filteredRows])

  // Metrics for summary badges
  const stats = useMemo(() => {
    let conf = 0
    let off = 0
    let pass = 0
    let decl = 0
    for (const r of filteredRows) {
      if (r.status === 'confirmed') conf++
      else if (r.status === 'offered') off++
      else if (r.status === 'passed') pass++
      else if (r.status === 'declined') decl++
    }
    return { conf, off, pass, decl, total: filteredRows.length }
  }, [filteredRows])

  const handleCopyPhone = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!phone) return
    void navigator.clipboard.writeText(phone)
    setCopiedPhone(phone)
    setTimeout(() => setCopiedPhone(null), 2000)
  }

  const handleNoteBlur = (assignmentId: string | number) => {
    const val = editingNotes[String(assignmentId)]
    if (val !== undefined && onUpdateNotes) {
      void onUpdateNotes(assignmentId, val)
    }
  }

  // Resolved Steward Name
  const resolvedSteward = useMemo(() => {
    if (stewardName) return stewardName
    if (show.owner_steward_id) {
      const w = crewMap.get(String(show.owner_steward_id))
      if (w) return `${w.last_name}, ${w.first_name}`
    }
    return 'Unassigned'
  }, [stewardName, show.owner_steward_id, crewMap])

  // Organization name from admin settings (zero hardcoding)
  const resolvedOrgName = orgName || 'NPware Pro'

  return (
    <div className="flex flex-col h-full max-h-[88vh] bg-[#0F172A] text-slate-100 rounded-xl border border-slate-700 shadow-2xl overflow-hidden">
      {/* Styles for clean window.print output */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              body * {
                visibility: hidden !important;
              }
              #dispatch-signin-sheet-print, #dispatch-signin-sheet-print * {
                visibility: visible !important;
              }
              #dispatch-signin-sheet-print {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                background: white !important;
                color: black !important;
                margin: 0 !important;
                padding: 16px !important;
                font-size: 11px !important;
              }
              @page {
                size: letter portrait;
                margin: 0.4in;
              }
            }
          `,
        }}
      />

      {/* Modal / View Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#1E293B] px-4 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-9 w-9 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30">
            {activeTab === 'phone' ? (
              <Phone className="h-5 w-5" />
            ) : (
              <Printer className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">
                {activeTab === 'phone' ? 'Phone Sheet View' : 'Printable Sign-In Sheet'}
              </h2>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-amber-400 border border-slate-700">
                Job #{show.job_number || '—'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {show.project_name} &bull; {venue?.venue_name || 'Venue TBA'} &bull; Steward: {resolvedSteward}
            </p>
          </div>
        </div>

        {/* Tab switchers + Close */}
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-900/90 p-1 border border-slate-700/80">
            <button
              type="button"
              onClick={() => setActiveTab('phone')}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-md transition ${
                activeTab === 'phone'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Phone Sheet</span>
              <span className="ml-1 rounded-full bg-slate-800/80 px-1.5 py-0.2 text-[10px] font-mono text-amber-300">
                {allCrewRows.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('signin')}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-md transition ${
                activeTab === 'signin'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Printable Sign-In Sheet</span>
            </button>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
              title="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PHONE SHEET VIEW */}
      {activeTab === 'phone' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Top Filter and Actions Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#162032] p-3 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Day Selector */}
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-400">Day:</span>
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                >
                  <option value="ALL">All Dates ({allCrewRows.length} calls)</option>
                  {availableDays.map((d) => (
                    <option key={d} value={d}>
                      {formatFullDayHeader(d)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sort By */}
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-400">Sort By:</span>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'time' | 'sen' | 'pos' | 'name')
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="time">Start Time</option>
                  <option value="sen">Seniority #</option>
                  <option value="pos">Position / Skill</option>
                  <option value="name">Name (Last, First)</option>
                </select>
              </div>

              {/* Search input with icon on the RIGHT per GEMINI.md */}
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, position, phone..."
                  className="w-56 rounded-md border border-slate-700 bg-slate-900 pl-3 pr-9 py-1 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                )}
              </div>
            </div>

            {/* Quick Metrics & CSV Export */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden sm:flex items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded bg-emerald-950/70 border border-emerald-500/40 px-2 py-0.5 text-emerald-300 font-bold">
                  {stats.conf} Confirmed
                </span>
                <span className="rounded bg-sky-950/70 border border-sky-500/40 px-2 py-0.5 text-sky-300 font-bold">
                  {stats.off} Offered
                </span>
                {stats.pass > 0 && (
                  <span className="rounded bg-amber-950/70 border border-amber-500/40 px-2 py-0.5 text-amber-300 font-bold">
                    {stats.pass} Passed
                  </span>
                )}
                {stats.decl > 0 && (
                  <span className="rounded bg-rose-950/70 border border-rose-500/40 px-2 py-0.5 text-rose-300 font-bold">
                    {stats.decl} Declined
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  downloadPhoneSheetCsv(
                    filteredRows,
                    show.project_name,
                    selectedDay === 'ALL' ? 'All_Dates' : selectedDay
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-950/80 px-3 py-1 font-bold text-emerald-200 hover:bg-emerald-900 transition shadow-sm"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>Export Phone Sheet CSV</span>
              </button>
            </div>
          </div>

          {/* Phone Sheet Data Table (Day-Grouped) */}
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {dayGroups.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400">
                <Users className="h-10 w-10 text-slate-600 mb-2" />
                <p className="font-semibold text-slate-300">No crew calls found</p>
                <p className="text-xs text-slate-500 mt-1">
                  {searchQuery
                    ? 'Try clearing your search query.'
                    : 'Assign crew to labor calls on this show to view them here.'}
                </p>
              </div>
            ) : (
              dayGroups.map((group, groupIdx) => {
                const dayConf = group.rows.filter((r) => r.status === 'confirmed').length
                return (
                  <div
                    key={group.dayKey || `group-${groupIdx}`}
                    className="rounded-lg border border-slate-800 bg-[#141E2E] overflow-hidden shadow"
                  >
                    {/* Day Group Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#1E293B] px-4 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-amber-400" />
                        <span className="text-sm font-extrabold text-amber-300">
                          {formatFullDayHeader(group.dayKey)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          ({group.rows.length} call{group.rows.length === 1 ? '' : 's'})
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-400 font-semibold">
                        {dayConf} / {group.rows.length} Confirmed
                      </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold">Start</th>
                            <th className="py-2.5 px-3 font-semibold">End</th>
                            <th className="py-2.5 px-3 font-semibold">Position / Skill</th>
                            <th className="py-2.5 px-3 font-semibold">Employee Name</th>
                            <th className="py-2.5 px-3 font-semibold text-center">Sen#</th>
                            <th className="py-2.5 px-3 font-semibold">Status</th>
                            <th className="py-2.5 px-3 font-semibold">Phone Number</th>
                            <th className="py-2.5 px-3 font-semibold">Notes</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Quick Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {group.rows.map((row, rowIdx) => {
                            const isConf = row.status === 'confirmed'
                            const isOff = row.status === 'offered'
                            const isPass = row.status === 'passed'
                            const isDecl = row.status === 'declined'

                            const currentNote =
                              editingNotes[String(row.assignmentId)] !== undefined
                                ? editingNotes[String(row.assignmentId)]
                                : row.notes

                            return (
                              <tr
                                key={String(row.assignmentId)}
                                className="hover:bg-slate-800/40 transition"
                              >
                                {/* Start Time */}
                                <td className="py-2 px-3 font-mono font-bold text-cyan-300 whitespace-nowrap">
                                  {row.startTime}
                                </td>

                                {/* End Time */}
                                <td className="py-2 px-3 font-mono text-slate-400 whitespace-nowrap">
                                  {row.endTime}
                                </td>

                                {/* Position / Skill */}
                                <td className="py-2 px-3 font-semibold text-amber-200 whitespace-nowrap">
                                  {row.positionTitle}
                                </td>

                                {/* Employee Name (Last, First) */}
                                <td className="py-2 px-3 font-bold text-white whitespace-nowrap">
                                  {row.employeeName}
                                </td>

                                {/* Sen# */}
                                <td className="py-2 px-3 font-mono text-center text-amber-400 whitespace-nowrap">
                                  {row.senNumber != null ? `#${row.senNumber}` : '—'}
                                </td>

                                {/* Status badge */}
                                <td className="py-2 px-3 whitespace-nowrap">
                                  {isConf && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-950/70 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Confirmed
                                    </span>
                                  )}
                                  {isOff && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/50 bg-sky-950/70 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                                      <Clock className="h-3 w-3" />
                                      Offered
                                    </span>
                                  )}
                                  {isPass && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-950/70 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                                      <MinusCircle className="h-3 w-3" />
                                      Passed
                                    </span>
                                  )}
                                  {isDecl && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/70 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                                      <X className="h-3 w-3" />
                                      Declined
                                    </span>
                                  )}
                                  {!isConf && !isOff && !isPass && !isDecl && (
                                    <span className="inline-flex items-center rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                                      {row.status}
                                    </span>
                                  )}
                                </td>

                                {/* Phone Number */}
                                <td className="py-2 px-3 whitespace-nowrap">
                                  {row.phone ? (
                                    <div className="flex items-center gap-1.5 font-mono">
                                      <a
                                        href={`tel:${row.phone}`}
                                        className="text-cyan-300 hover:text-cyan-100 hover:underline font-bold"
                                        title="Click to dial"
                                      >
                                        {row.phone}
                                      </a>
                                      <button
                                        type="button"
                                        onClick={(e) => handleCopyPhone(row.phone, e)}
                                        className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white transition"
                                        title="Copy phone number"
                                      >
                                        <Copy className="h-3 w-3" />
                                      </button>
                                      {copiedPhone === row.phone && (
                                        <span className="text-[10px] text-emerald-400 font-bold">
                                          Copied!
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-500 font-mono">No phone</span>
                                  )}
                                </td>

                                {/* Notes (Editable via tableNav) */}
                                <td className="py-2 px-3 min-w-[140px]">
                                  <input
                                    type="text"
                                    value={currentNote}
                                    onChange={(e) =>
                                      setEditingNotes((prev) => ({
                                        ...prev,
                                        [String(row.assignmentId)]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => handleNoteBlur(row.assignmentId)}
                                    placeholder="Add note..."
                                    className="w-full rounded border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 text-xs text-slate-200 placeholder-slate-600 focus:border-cyan-400 focus:outline-none"
                                    {...gridCellProps('phone-notes', groupIdx * 100 + rowIdx, 0)}
                                  />
                                </td>

                                {/* Quick Status Action Buttons */}
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1 justify-end">
                                    {/* Confirm */}
                                    <button
                                      type="button"
                                      disabled={isConf}
                                      onClick={() =>
                                        onUpdateStatus?.(row.assignment, 'confirmed')
                                      }
                                      title={isConf ? 'Already Confirmed' : 'Confirm Assignment'}
                                      className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 transition disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      <Check className="h-3 w-3" />
                                      <span>Confirm</span>
                                    </button>

                                    {/* Pass */}
                                    <button
                                      type="button"
                                      disabled={isPass}
                                      onClick={() =>
                                        onUpdateStatus?.(row.assignment, 'passed')
                                      }
                                      title={isPass ? 'Already Passed' : 'Mark as Passed'}
                                      className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      <MinusCircle className="h-3 w-3" />
                                      <span>Pass</span>
                                    </button>

                                    {/* Decline */}
                                    <button
                                      type="button"
                                      disabled={isDecl}
                                      onClick={() =>
                                        onUpdateStatus?.(row.assignment, 'declined')
                                      }
                                      title={isDecl ? 'Already Declined' : 'Mark as Declined'}
                                      className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      <X className="h-3 w-3" />
                                      <span>Decline</span>
                                    </button>

                                    {/* Clear */}
                                    <button
                                      type="button"
                                      onClick={() => onClearAssignment?.(row.assignment)}
                                      title="Clear Assignment from Call"
                                      className="inline-flex items-center rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-400 hover:bg-rose-950 hover:text-rose-200 hover:border-rose-700 transition"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PRINTABLE SIGN-IN SHEET */}
      {activeTab === 'signin' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* On-screen Print Controls Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#162032] p-3 text-xs shrink-0 print:hidden">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Day filter */}
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-400">Date:</span>
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                >
                  <option value="ALL">All Dates ({allCrewRows.length} calls)</option>
                  {availableDays.map((d) => (
                    <option key={d} value={d}>
                      {formatFullDayHeader(d)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sort By */}
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-400">Order:</span>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'time' | 'sen' | 'pos' | 'name')
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="time">By Start Time</option>
                  <option value="pos">By Position</option>
                  <option value="name">By Employee Name (A-Z)</option>
                  <option value="sen">By Seniority #</option>
                </select>
              </div>

              {/* Extra Blank Walk-In Rows */}
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-400">Walk-In Lines:</span>
                <select
                  value={blankRowsCount}
                  onChange={(e) => setBlankRowsCount(Number(e.target.value))}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value={0}>0 blank rows</option>
                  <option value={3}>+ 3 blank rows</option>
                  <option value={5}>+ 5 blank rows</option>
                  <option value={10}>+ 10 blank rows</option>
                </select>
              </div>
            </div>

            {/* Print Action Button */}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300 shadow-md shadow-cyan-500/25 transition"
            >
              <Printer className="h-4 w-4" />
              <span>Print Sign-In Sheet</span>
            </button>
          </div>

          {/* Printable Layout Container */}
          <div className="flex-1 overflow-y-auto p-4 bg-slate-900">
            <div
              id="dispatch-signin-sheet-print"
              className="max-w-[8.5in] mx-auto bg-white text-black p-6 rounded shadow-lg font-sans text-[11px] leading-tight"
            >
              {/* Header Box */}
              <div className="border-b-2 border-black pb-3 mb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-xl font-black uppercase tracking-wider text-black">
                      {resolvedOrgName}
                    </h1>
                    <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700 mt-0.5">
                      Crew Sign-In & Out Sheet
                    </h2>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold text-gray-800">
                      Job #: <span className="font-mono text-sm underline">{show.job_number || '—'}</span>
                    </div>
                    <div className="text-[10px] text-gray-600 mt-0.5">
                      Printed: {new Date().toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {/* Show Details Grid */}
                <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-gray-300 text-[11px]">
                  <div>
                    <span className="font-bold text-gray-600">Show / Event:</span>{' '}
                    <span className="font-bold">{show.project_name}</span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-600">Venue:</span>{' '}
                    <span className="font-semibold">{venue?.venue_name || '—'}</span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-600">Steward:</span>{' '}
                    <span className="font-semibold">{resolvedSteward}</span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-600">Call Date:</span>{' '}
                    <span className="font-bold">
                      {selectedDay === 'ALL'
                        ? availableDays.length > 0
                          ? `${formatFullDayHeader(availableDays[0])}${
                              availableDays.length > 1
                                ? ` – ${formatFullDayHeader(availableDays[availableDays.length - 1])}`
                                : ''
                            }`
                          : 'Show Dates'
                        : formatFullDayHeader(selectedDay)}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-600">Employer:</span>{' '}
                    <span>{employer?.legal_name || '—'}</span>
                  </div>
                  <div>
                    <span className="font-bold text-gray-600">Total Crew:</span>{' '}
                    <span className="font-mono font-bold">{filteredRows.length}</span>
                  </div>
                </div>
              </div>

              {/* Table with EXACT requested columns:
                  Position, Employee Name, Sen#, Phone, In, Out, In, Out, and Signature line */}
              <table className="w-full border-collapse border border-black text-[10.5px]">
                <thead>
                  <tr className="border-b-2 border-black bg-gray-100 text-left">
                    <th className="border border-black py-1.5 px-2 font-bold w-[130px]">
                      Position
                    </th>
                    <th className="border border-black py-1.5 px-2 font-bold">
                      Employee Name
                    </th>
                    <th className="border border-black py-1.5 px-1 font-bold text-center w-[44px]">
                      Sen#
                    </th>
                    <th className="border border-black py-1.5 px-2 font-bold w-[110px]">
                      Phone
                    </th>
                    <th className="border border-black py-1.5 px-1 font-bold text-center w-[54px]">
                      In
                    </th>
                    <th className="border border-black py-1.5 px-1 font-bold text-center w-[54px]">
                      Out
                    </th>
                    <th className="border border-black py-1.5 px-1 font-bold text-center w-[54px]">
                      In
                    </th>
                    <th className="border border-black py-1.5 px-1 font-bold text-center w-[54px]">
                      Out
                    </th>
                    <th className="border border-black py-1.5 px-2 font-bold w-[140px]">
                      Signature
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, idx) => (
                    <tr key={String(r.assignmentId)} className="border-b border-black">
                      {/* Position */}
                      <td className="border border-black py-1 px-2 font-semibold">
                        {r.positionTitle}
                      </td>

                      {/* Employee Name */}
                      <td className="border border-black py-1 px-2 font-bold">
                        {r.employeeName}
                      </td>

                      {/* Sen# */}
                      <td className="border border-black py-1 px-1 font-mono text-center">
                        {r.senNumber != null ? r.senNumber : ''}
                      </td>

                      {/* Phone */}
                      <td className="border border-black py-1 px-2 font-mono text-[9.5px]">
                        {r.phone || ''}
                      </td>

                      {/* In */}
                      <td className="border border-black py-1 px-1 text-center font-mono">
                        <div className="h-4 w-full" />
                      </td>

                      {/* Out */}
                      <td className="border border-black py-1 px-1 text-center font-mono">
                        <div className="h-4 w-full" />
                      </td>

                      {/* In */}
                      <td className="border border-black py-1 px-1 text-center font-mono">
                        <div className="h-4 w-full" />
                      </td>

                      {/* Out */}
                      <td className="border border-black py-1 px-1 text-center font-mono">
                        <div className="h-4 w-full" />
                      </td>

                      {/* Signature line */}
                      <td className="border border-black py-1 px-2">
                        <div className="border-b border-black/70 h-4 w-full" />
                      </td>
                    </tr>
                  ))}

                  {/* Optional blank walk-in lines */}
                  {Array.from({ length: blankRowsCount }).map((_, bIdx) => (
                    <tr
                      key={`blank-${bIdx}`}
                      className="border-b border-black bg-gray-50/50"
                    >
                      <td className="border border-black py-2 px-2 text-gray-400 italic">
                        Walk-in
                      </td>
                      <td className="border border-black py-2 px-2" />
                      <td className="border border-black py-2 px-1 text-center" />
                      <td className="border border-black py-2 px-2" />
                      <td className="border border-black py-2 px-1" />
                      <td className="border border-black py-2 px-1" />
                      <td className="border border-black py-2 px-1" />
                      <td className="border border-black py-2 px-1" />
                      <td className="border border-black py-2 px-2">
                        <div className="border-b border-black/70 h-3 w-full" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Certification & Steward Sign-Off */}
              <div className="mt-4 pt-3 border-t-2 border-black flex justify-between items-end text-[10px]">
                <div className="max-w-[420px] text-gray-700 italic">
                  I certify that the above hours and signatures represent the actual time worked by each technician on this call.
                </div>
                <div className="flex items-center gap-4">
                  <div>
                    Steward Signature: <span className="inline-block w-40 border-b border-black" />
                  </div>
                  <div>
                    Date: <span className="inline-block w-20 border-b border-black" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Thin Modal Shell Wrapper around DispatchPhoneAndSignInView
 * Adheres to GEMINI.md: "Wrap those inner components in thin, generic Modal or SlideOverDrawer shells
 * only at the page/trigger level so every form works identically in modals, drawers, page tabs, and mobile views."
 */
export function DispatchPhoneAndSignInModal(
  props: DispatchPhoneAndSignInViewProps & { open?: boolean }
) {
  const { open = true, onClose } = props

  // Escape key handler
  React.useEffect(() => {
    if (!open || !onClose) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-sm print:p-0 print:bg-white"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] flex flex-col print:max-w-none print:max-h-none print:w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <DispatchPhoneAndSignInView {...props} />
      </div>
    </div>
  )
}
