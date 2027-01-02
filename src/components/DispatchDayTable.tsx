'use client'

import React, { memo, useEffect, useRef, useState, useMemo } from 'react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { CheckCircle2, Clock, MessageSquare, Pencil } from 'lucide-react'
import {
  type CallAssignmentRecord,
  type ConsolidatedCallGroup,
  type CrewMemberRecord,
  type LaborCallRecord,
  formatTimeDisplay,
  isAssignmentNeedingReconfirmation,
  isAssignmentReconfirmSent,
} from '@/lib/dispatchCandidates'
import { isConfirmedStatus, isUnconfirmedAssigned } from '@/lib/dispatchConfirmStewardSync'
import type { CallTimeEditTarget } from '@/components/DispatchCallTimeModal'

export interface DispatchPositionOption {
  id: number
  position_title: string
}

export interface DispatchIndividualRow extends LaborCallRecord {
  _rowKey: string
  _dayKey: string
  _slotIndex: number
  _slotLabel: string
  _slotAsg: CallAssignmentRecord[]
  _origHeadcount: number
  _groupedCalls: LaborCallRecord[]
  _groupedCallIds: string[]
}

export type DispatchDisplayRow = DispatchIndividualRow | ConsolidatedCallGroup

export function isConsolidatedDispatchRow(row: DispatchDisplayRow): row is ConsolidatedCallGroup {
  return '_activeAssignments' in row
}

export interface DispatchDayTableProps {
  dayStr: string
  dayIdx: number
  dayLabel: string
  dayRows: DispatchDisplayRow[]
  fillMode: 'INDIVIDUAL' | 'GROUPED'
  groupMode: 'DATE' | 'POSITION' | 'DISPATCH'
  showDays: string[]
  jumpDay: string
  onChangeFillMode: (m: 'INDIVIDUAL' | 'GROUPED') => void
  onChangeGroupMode: (m: 'DATE' | 'POSITION' | 'DISPATCH') => void
  onJumpDay: (d: string) => void
  checkedEmpIds: string[]
  onNotifyChecked: () => void
  busyAction: string | null
  isStewardLocked?: boolean
  stewardLockName?: string | null
  changingPosRowKey: string | null
  defaultCallEndTime: string
  afSelectedKeys: Set<string>
  posMap: Map<number, DispatchPositionOption>
  activePositions: DispatchPositionOption[]
  positionOptions?: React.ReactNode
  crewMap: Map<string, CrewMemberRecord>
  resolvePositionLabel: (c: LaborCallRecord) => string
  onToggleAllDayAf: (dayOpenRows: DispatchDisplayRow[], checked: boolean) => void
  onToggleAfRow: (rowKey: string) => void
  onCloneDayQuick: (dayStr: string) => void
  onOpenAdvClone: (dayStr: string) => void
  onOpenTimeEdit: (target: CallTimeEditTarget) => void
  onChangeCallPosition: (row: DispatchDisplayRow, newPosId: number) => void
  onSelectEmployee: (empId: string) => void
  onSetAsgStatus: (asg: CallAssignmentRecord, status: 'offered' | 'confirmed' | 'passed' | 'declined' | 'day_off') => void
  onMarkReconfirmed: (asg: CallAssignmentRecord) => void
  onOpenBatchNotify: (asg: CallAssignmentRecord) => void
  onRemoveAssignment: (asg: CallAssignmentRecord) => void
  onOpenAssignDrawer: (row: DispatchDisplayRow) => void
  onAutofillSingleRow: (row: DispatchDisplayRow) => void
  onConfirmRow: (row: DispatchDisplayRow) => void
  onCloneRow: (row: DispatchDisplayRow) => void
  onDeleteRow: (row: DispatchDisplayRow) => void
  empNameMinCh?: number
}
interface DispatchCallRowProps {
  c: DispatchDisplayRow
  fillMode: 'INDIVIDUAL' | 'GROUPED'
  busyAction: string | null
  isStewardLocked?: boolean
  stewardLockName?: string | null
  changingPosRowKey: string | null
  defaultCallEndTime: string
  isAfChecked: boolean
  posMap: Map<number, DispatchPositionOption>
  activePositions: DispatchPositionOption[]
  positionOptions?: React.ReactNode
  crewMap: Map<string, CrewMemberRecord>
  resolvePositionLabel: (c: LaborCallRecord) => string
  onToggleAfRow: (rowKey: string) => void
  onOpenTimeEdit: (target: CallTimeEditTarget) => void
  onChangeCallPosition: (row: DispatchDisplayRow, newPosId: number) => void
  onSelectEmployee: (empId: string) => void
  onSetAsgStatus: (asg: CallAssignmentRecord, status: 'offered' | 'confirmed' | 'passed' | 'declined' | 'day_off') => void
  onMarkReconfirmed: (asg: CallAssignmentRecord) => void
  onOpenBatchNotify: (asg: CallAssignmentRecord) => void
  onRemoveAssignment: (asg: CallAssignmentRecord) => void
  onOpenAssignDrawer: (row: DispatchDisplayRow) => void
  onAutofillSingleRow: (row: DispatchDisplayRow) => void
  onConfirmRow: (row: DispatchDisplayRow) => void
  onCloneRow: (row: DispatchDisplayRow) => void
  onDeleteRow: (row: DispatchDisplayRow) => void
  empNameMinCh?: number
  measureRef?: (el: HTMLTableRowElement | null) => void
  dataIndex?: number
}

function parseConfirmationAudit(a: CallAssignmentRecord): { initials: string; tooltip: string } {
  const noteStr = String(a.notes || '')
  const m = noteStr.match(/\[Conf by ([^()[\]]+?)\s*\(([A-Z0-9]{1,4})\)\s*@\s*([^\]]+)\]/i)
  if (m) {
    return {
      initials: m[2].toUpperCase(),
      tooltip: `Confirmed by ${m[1].trim()} on ${m[3].trim()} — click to set back to Pending / Offered`,
    }
  }
  if (a.responded_at) {
    const dt = new Date(a.responded_at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    return {
      initials: 'Self',
      tooltip: `Confirmed on ${dt} — click to set back to Pending / Offered`,
    }
  }
  return { initials: '', tooltip: 'Confirmed & synced to Steward Grid — click to set back to Pending / Offered' }
}

const DispatchCallRow = memo(function DispatchCallRow(props: DispatchCallRowProps) {
  const { c, fillMode, busyAction, changingPosRowKey, defaultCallEndTime, isAfChecked } = props
  const skName = props.resolvePositionLabel(c)
  const cAsg = isConsolidatedDispatchRow(c) ? c._activeAssignments : c._slotAsg
  const neededCount = Math.max(1, Number(c.headcount_needed) || 1)
  const activeCount = cAsg.length
  const confirmedCount = cAsg.filter((a) => isConfirmedStatus(a.status)).length
  const pctFilled = Math.min(100, Math.round((activeCount / neededCount) * 100))
  const isOpenForAf = activeCount < neededCount
  const isLocked = fillMode === 'INDIVIDUAL' ? confirmedCount > 0 : confirmedCount >= neededCount

  return (
    <tr ref={props.measureRef} data-index={props.dataIndex} className="h-[46px] hover:bg-slate-900/70">
      <td className="py-1 px-2 text-center">
        <input type="checkbox" checked={isAfChecked}
          title={isOpenForAf ? 'Select open row for Autofill (AF)' : 'Select assigned row for Batch Notify'}
          onChange={() => props.onToggleAfRow(c._rowKey)} />
      </td>
      <td className="py-1 px-2 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <div className="font-mono">
            <span className="font-semibold text-amber-300">{formatTimeDisplay(c.call_start, '08:00')}</span>
            <span className="mx-1 text-slate-500">-</span>
            <span className="text-slate-300">{formatTimeDisplay(c.call_end, defaultCallEndTime)}</span>
          </div>
          <button type="button" title="Edit call date/start/end time (auto-flags assigned crew for reconfirmation)"
            onClick={() => props.onOpenTimeEdit({
              label: `${skName}${c._groupedCallIds.length > 1 ? ` (${c._groupedCallIds.length} grouped calls)` : ''}`,
              callIds: c._groupedCallIds, callStart: c.call_start, callEnd: c.call_end, assignedCrewCount: cAsg.length,
            })}
            className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:border-cyan-400 hover:text-cyan-300">
            <Pencil className="h-3 w-3" />
          </button>
        </div>
      </td>
      <td className="py-1 px-2 font-bold text-white">
        <div className="flex flex-nowrap items-center gap-1.5">
          <select aria-label={`Change position for ${skName}`} title="Change Call Position"
            value={c.position_id != null ? Number(c.position_id) : ''}
            disabled={busyAction !== null || changingPosRowKey === c._rowKey}
            onChange={(e) => { const v = Number(e.target.value); if (v > 0) props.onChangeCallPosition(c, v) }}
            className="min-w-0 flex-1 max-w-[165px] truncate rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-semibold text-white [color-scheme:dark] hover:border-slate-500 focus:border-cyan-400 focus:outline-none transition disabled:opacity-50">
            {(!c.position_id || !props.posMap.has(Number(c.position_id))) && (
              <option value="" disabled>{skName || 'Select Position'}</option>
            )}
            {c.position_id != null && !props.activePositions.some((p) => Number(p.id) === Number(c.position_id)) && (
              <option value={Number(c.position_id)}>{props.posMap.get(Number(c.position_id))?.position_title || c.archived_position_title || skName}</option>
            )}
            {props.positionOptions ?? props.activePositions.map((p) => (<option key={p.id} value={p.id}>{p.position_title}</option>))}
          </select>
          {!isConsolidatedDispatchRow(c) && c._slotLabel && (
            <span className="shrink-0 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">{c._slotLabel}</span>
          )}
          {isConsolidatedDispatchRow(c) && c._groupedCallIds.length > 1 && (
            <span className="rounded border border-indigo-500/40 bg-indigo-950/70 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">{c._groupedCallIds.length} calls</span>
          )}
        </div>
      </td>
      <td className="py-1 px-2">
        {cAsg.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {cAsg.map((a) => {
              const w = props.crewMap.get(String(a.employee_id))
              const isConfirmed = isConfirmedStatus(a.status)
              const needsReconf = isAssignmentNeedingReconfirmation(a)
              const reconfSent = isAssignmentReconfirmSent(a)
              return (
                <span key={String(a.id)} className={`inline-flex flex-nowrap items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 ${needsReconf ? 'border-amber-500/80 bg-amber-950/50' : reconfSent ? 'border-cyan-500/60 bg-cyan-950/40' : isConfirmed ? 'border-emerald-600/60 bg-emerald-950/30' : 'border-slate-700 bg-slate-900'}`}>
                  <span title="Union Seniority Rank (#Sen)" className="cursor-help font-mono text-[10px] text-amber-400">#{w?.sen_number ?? '-'}</span>
                  <button type="button" onClick={() => props.onSelectEmployee(String(a.employee_id))} title="View / Edit Employee" style={{ minWidth: `${props.empNameMinCh ?? 14}ch` }} className="truncate text-left font-semibold text-white underline-offset-2 transition hover:text-cyan-300 hover:underline focus:outline-none focus:underline">{w ? `${w.last_name}, ${w.first_name}` : 'Tech'}</button>
                  {isConfirmed ? (
                    (() => { const ca = parseConfirmationAudit(a); return (<button type="button" onClick={() => props.onSetAsgStatus(a, 'offered')} title={ca.tooltip} className="inline-flex items-center gap-0.5 rounded bg-emerald-500 hover:bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-bold transition shadow-sm"><CheckCircle2 className="h-2.5 w-2.5" /><span>{ca.initials ? `Conf · ${ca.initials}` : 'Conf'}</span></button>) })()
                  ) : (
                    <button type="button" onClick={() => props.onSetAsgStatus(a, 'confirmed')} title="Pending / Offered — click to instantly Confirm and sync to Steward Grid" className="inline-flex items-center gap-0.5 rounded bg-amber-400 hover:bg-emerald-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-bold transition shadow-sm"><Clock className="h-2.5 w-2.5" /><span>Pend</span></button>
                  )}
                  {needsReconf && <span title={String(a.notes || 'Call time updated — needs reconfirmation')} className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 border border-amber-400/60 px-1 py-0.5 text-[9px] font-bold text-amber-200"><Clock className="h-2.5 w-2.5" />Reconfirm</span>}
                  {reconfSent && <span title="Reconfirmation notice sent — awaiting crew confirmation" className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 border border-cyan-400/60 px-1 py-0.5 text-[9px] font-bold text-cyan-200">Notice Sent</span>}
                  {(needsReconf || reconfSent) && <button type="button" onClick={() => props.onMarkReconfirmed(a)} title="Mark crew member as reconfirmed on updated time" className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1 py-0.5 text-[9px] font-bold text-white hover:bg-emerald-600"><CheckCircle2 className="h-2.5 w-2.5" />OK</button>}
                  {!isConfirmed && (
                    <>
                      <button type="button" onClick={() => props.onSetAsgStatus(a, 'confirmed')} title="Confirm Call and sync to Steward Grid" className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1 py-0.5 text-[9px] font-bold text-white hover:bg-emerald-600 shadow-sm"><CheckCircle2 className="h-2.5 w-2.5" /><span>C</span></button>
                      <button type="button" onClick={() => props.onSetAsgStatus(a, 'passed')} title="Pass Call (stays open for other calls)" className="rounded bg-slate-700 px-1 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-slate-600">Pass</button>
                      <button type="button" onClick={() => props.onSetAsgStatus(a, 'declined')} title="Decline Call" className="rounded bg-rose-900/80 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-800">Decline</button>
                    </>
                  )}
                  <button type="button" onClick={() => props.onRemoveAssignment(a)} title="Clear employee from this call" className="ml-0.5 inline-flex items-center gap-0.5 rounded border border-rose-500/60 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-950 transition"><span>Clear</span></button>
                  <button type="button" onClick={() => props.onOpenBatchNotify(a)} title="Send Message / Work Call Notice" className="ml-0.5 inline-flex items-center rounded border border-cyan-500/60 bg-cyan-950/50 px-1.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-900/70 transition"><MessageSquare className="h-4 w-4" /></button>
                </span>
              )
            })}
          </div>
        ) : (<span className="text-slate-500">-</span>)}
      </td>
      <td className="py-1 px-2">
        <div className="flex flex-col gap-1 min-w-[68px]">
          <span className={`inline-block w-fit rounded px-2 py-0.5 font-mono font-bold ${activeCount >= neededCount ? 'bg-emerald-500 text-slate-950' : activeCount > 0 ? 'bg-amber-500 text-slate-950' : 'bg-amber-600/30 text-amber-300'}`}>{activeCount}/{neededCount}</span>
          {fillMode === 'GROUPED' && (<div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"><div className={`h-full transition-all ${activeCount >= neededCount ? 'bg-emerald-400' : 'bg-amber-400'}`} style={{ width: `${pctFilled}%` }} /></div>)}
        </div>
      </td>
      <td className="p-2 max-w-[160px] truncate text-slate-400" title={String(c.call_instructions || '')}>{c.call_instructions || '-'}</td>
      <td className="py-1 px-2 whitespace-nowrap">
        <div className="flex items-center gap-1">
          <button type="button" disabled={isLocked || Boolean(props.isStewardLocked)} onClick={() => props.onOpenAssignDrawer(c)} className="rounded bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500">{props.isStewardLocked ? 'Steward Active' : isLocked ? (confirmedCount >= neededCount ? 'Confirmed' : 'Pending') : fillMode === 'GROUPED' ? '+ Bulk' : '+ Assign'}</button>
          {isOpenForAf && !props.isStewardLocked && (<button type="button" disabled={busyAction !== null} title="Autofill open slots with top qualified Available crew" onClick={() => props.onAutofillSingleRow(c)} className="rounded border border-cyan-500/50 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-950 disabled:opacity-40">AF</button>)}
          {cAsg.length > 0 && !props.isStewardLocked && cAsg.some((a) => isUnconfirmedAssigned(a)) && (<button type="button" disabled={busyAction !== null} title="Instant Confirm all assigned crew on this call and sync to Steward Grid" onClick={() => props.onConfirmRow(c)} className="inline-flex items-center gap-0.5 rounded border border-emerald-500/70 bg-emerald-950/80 px-1.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900 disabled:opacity-40"><CheckCircle2 className="h-3 w-3 text-emerald-400" /><span>Confirm Row</span></button>)}
          {cAsg.length > 0 && !cAsg.some((a) => isUnconfirmedAssigned(a)) && (() => { const audits = cAsg.map(parseConfirmationAudit); const uniqInit = Array.from(new Set(audits.map((x) => x.initials).filter(Boolean))).join('/'); const tip = audits.map((x, idx) => `${cAsg[idx] ? (props.crewMap.get(String(cAsg[idx].employee_id))?.last_name || 'Crew') : 'Crew'}: ${x.tooltip.replace(' — click to set back to Pending / Offered', '')}`).join(' | '); return (<span title={tip || 'All assigned crew on this call are confirmed'} className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-1 text-[10px] font-bold text-emerald-400"><CheckCircle2 className="h-3 w-3 text-emerald-400" /><span>{uniqInit ? `Conf · ${uniqInit}` : 'Conf'}</span></span>) })()}
        </div>
      </td>
      <td className="py-1 px-2 text-right whitespace-nowrap">
        <button type="button" disabled={busyAction !== null} onClick={() => props.onCloneRow(c)} title="Clone call (+1 day)" className="mr-1 rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40">+1d</button>
        <button type="button" disabled={busyAction !== null} onClick={() => props.onDeleteRow(c)} title="Delete call" className="rounded bg-slate-800 px-1.5 py-0.5 text-rose-400 hover:bg-rose-950 disabled:opacity-40">x</button>
      </td>
    </tr>
  )
})
export const DispatchDayTable = memo(function DispatchDayTable(props: DispatchDayTableProps) {
  const sectionRef = useRef<HTMLElement | null>(null)
  const tableWrapRef = useRef<HTMLDivElement | null>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  const isInitiallyNear =
    props.dayIdx === 0 || (Boolean(props.jumpDay) && props.jumpDay === props.dayStr)
  const [isNearViewport, setIsNearViewport] = useState(isInitiallyNear)

  useEffect(() => {
    if (props.jumpDay && props.jumpDay === props.dayStr) {
      setIsNearViewport(true)
    }
  }, [props.jumpDay, props.dayStr])

  useEffect(() => {
    const el = sectionRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) setIsNearViewport(true)
      },
      { rootMargin: '900px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const shouldVirt = isNearViewport && props.dayRows.length > 15
  useEffect(() => {
    if (!shouldVirt || !tableWrapRef.current) return
    let rafId = 0
    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        if (!tableWrapRef.current) return
        const rect = tableWrapRef.current.getBoundingClientRect()
        const next = Math.round(rect.top + window.scrollY)
        setScrollMargin((prev) => (Math.abs(prev - next) > 2 ? next : prev))
      })
    }
    scheduleMeasure()
    window.addEventListener('resize', scheduleMeasure, { passive: true })
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', scheduleMeasure)
    }
  }, [shouldVirt, props.dayIdx, props.fillMode, props.dayRows.length])

  const rowVirt = useWindowVirtualizer({
    count: shouldVirt ? props.dayRows.length : 0,
    estimateSize: () => 46,
    overscan: 12,
    scrollMargin,
  })
  const { dayStr, dayIdx, dayLabel, dayRows, fillMode, busyAction, afSelectedKeys } = props

  const dayEmpNameMinCh = useMemo(() => {
    if (!isNearViewport) return 14
    let maxEmpLen = 0
    for (const r of dayRows) {
      const rowObj = r as { _activeAssignments?: CallAssignmentRecord[]; _slotAsg?: CallAssignmentRecord[] }
      const asgs = Array.isArray(rowObj._activeAssignments)
        ? rowObj._activeAssignments
        : Array.isArray(rowObj._slotAsg)
          ? rowObj._slotAsg
          : []
      for (const a of asgs) {
        const cw = props.crewMap.get(String(a.employee_id))
        const nm = cw ? `${cw.last_name}, ` : 'Tech'
        if (nm.length > maxEmpLen) maxEmpLen = nm.length
      }
    }
    return Math.max(14, maxEmpLen + 5)
  }, [isNearViewport, dayRows, props.crewMap])

  const allDayOpenChecked = useMemo(
    () => dayRows.length > 0 && afSelectedKeys.size > 0 && dayRows.every((r) => afSelectedKeys.has(r._rowKey)),
    [dayRows, afSelectedKeys]
  )
  const positionOptions = useMemo(() => props.activePositions.map((p) => (<option key={p.id} value={p.id}>{p.position_title}</option>)), [props.activePositions])


  return (
    <section ref={sectionRef} id={`day-${dayStr}`} className="scroll-mt-20 rounded-lg border border-slate-700 bg-[#0F172A] shadow-lg">
      <div className="sticky top-[52px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-slate-800 bg-slate-900/95 px-3.5 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="rounded bg-cyan-500 px-2 py-0.5 font-mono font-bold text-slate-950">Day {dayIdx + 1}</span>
          <span className="font-bold text-white">{dayLabel}</span>
          <span className="font-mono text-[11px] text-slate-400">({dayRows.length} {fillMode === 'GROUPED' ? 'group' : 'slot'}{dayRows.length === 1 ? '' : 's'})</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {props.showDays.length > 0 && (
            <label className="flex items-center gap-1 text-[11px] text-slate-300">
              <span className="text-slate-400">Day:</span>
              <select value={props.jumpDay} onChange={(e) => props.onJumpDay(e.target.value)} className="h-7 rounded border border-slate-700 bg-slate-950 px-2 font-mono text-[11px] text-cyan-200">
                <option value="">All ({props.showDays.length})</option>
                {props.showDays.map((d, i) => (<option key={d} value={d}>Day {i + 1} • {d}</option>))}
              </select>
            </label>
          )}
          <div className="inline-flex h-7 items-center rounded-md border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
            <button type="button" onClick={() => props.onChangeFillMode('INDIVIDUAL')} className={`h-6 rounded px-2 font-semibold transition ${fillMode === 'INDIVIDUAL' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>Individual</button>
            <button type="button" onClick={() => props.onChangeFillMode('GROUPED')} className={`h-6 rounded px-2 font-semibold transition ${fillMode === 'GROUPED' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>Bulk</button>
          </div>
          <div className="inline-flex h-7 items-center rounded-md border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
            <button type="button" title="Sort calls & assigned crew in Dispatch Order (Union Seniority #Sen or Call List order configured in Admin -> Rules)" onClick={() => props.onChangeGroupMode('DISPATCH')} className={`h-6 rounded px-2 font-bold transition ${props.groupMode === 'DISPATCH' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>Dispatch Order</button>
            <button type="button" onClick={() => props.onChangeGroupMode('DATE')} className={`h-6 rounded px-2 font-semibold transition ${props.groupMode === 'DATE' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>By Time</button>
            <button type="button" onClick={() => props.onChangeGroupMode('POSITION')} className={`h-6 rounded px-2 font-semibold transition ${props.groupMode === 'POSITION' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>By Position</button>
          </div>
          <button
            type="button"
            onClick={props.onNotifyChecked}
            title={props.checkedEmpIds.length > 0 ? `Send work call message to ${props.checkedEmpIds.length} checked crew` : 'Open Batch Notify for show/day crew'}
            className={`inline-flex h-7 items-center gap-1 rounded px-2.5 text-[11px] font-bold transition ${
              props.checkedEmpIds.length > 0
                ? 'bg-cyan-500 text-slate-950 shadow hover:bg-cyan-400'
                : 'border border-cyan-500/50 bg-slate-950 text-cyan-300 hover:bg-cyan-950'
            }`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>{props.checkedEmpIds.length > 0 ? `Notify Checked (${props.checkedEmpIds.length})` : 'Notify Checked'}</span>
          </button>          {dayStr !== 'UNSCHEDULED' && (
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={busyAction !== null} onClick={() => props.onCloneDayQuick(dayStr)} className="rounded bg-indigo-600 px-2.5 py-1 font-bold text-white hover:bg-indigo-500 disabled:opacity-40">Clone Day +1d</button>
              <button type="button" onClick={() => props.onOpenAdvClone(dayStr)} className="rounded border border-indigo-500/50 bg-slate-900 px-2 py-1 font-semibold text-indigo-200 hover:bg-indigo-950">Advance...</button>
            </div>
          )}
        </div>
      </div>
      <div ref={tableWrapRef} className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400">
            <tr>
              <th className="w-10 p-2 text-center" title="Select open calls for Autofill (AF)">
                <label className="inline-flex cursor-pointer items-center gap-1">
                  <input type="checkbox" checked={allDayOpenChecked} disabled={dayRows.length === 0} onChange={(e) => props.onToggleAllDayAf(dayRows, e.target.checked)} />
                  <span className="text-[10px] font-bold text-cyan-300">AF</span>
                </label>
              </th>
              <th className="p-2">Start / End</th>
              <th className="p-2">Position</th>
              <th className="p-2">Employee</th>
              <th className="p-2">Filled / Needed</th>
              <th className="p-2">Notes</th>
              <th className="p-2">Assign</th>
              <th className="p-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {dayRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-xs text-slate-500">
                  No calls scheduled for this day
                </td>
              </tr>
            ) : !isNearViewport ? (
              <tr>
                <td colSpan={8} style={{ height: Math.max(46, Math.min(dayRows.length, 40) * 46) }} />
              </tr>
            ) : (() => {
              const vItems = shouldVirt ? rowVirt.getVirtualItems() : []
              const padTop = shouldVirt && vItems.length > 0 ? Math.max(0, vItems[0].start - scrollMargin) : 0
              const padBot = shouldVirt && vItems.length > 0 ? Math.max(0, rowVirt.getTotalSize() - (vItems[vItems.length - 1].end - scrollMargin)) : 0
              return (
                <>
                  {padTop > 0 && <tr><td colSpan={8} style={{ height: padTop }} /></tr>}
                  {shouldVirt
                    ? vItems.map((vi) => {
                        const c = dayRows[vi.index]
                        if (!c) return null
                        return (
                          <DispatchCallRow key={c._rowKey} c={c} dataIndex={vi.index} measureRef={rowVirt.measureElement} fillMode={fillMode} busyAction={busyAction} changingPosRowKey={props.changingPosRowKey} defaultCallEndTime={props.defaultCallEndTime} isAfChecked={afSelectedKeys.has(c._rowKey)} isStewardLocked={props.isStewardLocked} posMap={props.posMap} activePositions={props.activePositions} positionOptions={positionOptions} crewMap={props.crewMap} resolvePositionLabel={props.resolvePositionLabel} empNameMinCh={dayEmpNameMinCh} onToggleAfRow={props.onToggleAfRow} onOpenTimeEdit={props.onOpenTimeEdit} onChangeCallPosition={props.onChangeCallPosition} onSelectEmployee={props.onSelectEmployee} onSetAsgStatus={props.onSetAsgStatus} onMarkReconfirmed={props.onMarkReconfirmed} onOpenBatchNotify={props.onOpenBatchNotify} onRemoveAssignment={props.onRemoveAssignment} onOpenAssignDrawer={props.onOpenAssignDrawer} onAutofillSingleRow={props.onAutofillSingleRow} onConfirmRow={props.onConfirmRow} onCloneRow={props.onCloneRow} onDeleteRow={props.onDeleteRow} />
                        )
                      })
                    : dayRows.map((c) => (
                        <DispatchCallRow key={c._rowKey} c={c} fillMode={fillMode} busyAction={busyAction} changingPosRowKey={props.changingPosRowKey} defaultCallEndTime={props.defaultCallEndTime} isAfChecked={afSelectedKeys.has(c._rowKey)} isStewardLocked={props.isStewardLocked} posMap={props.posMap} activePositions={props.activePositions} positionOptions={positionOptions} crewMap={props.crewMap} resolvePositionLabel={props.resolvePositionLabel} empNameMinCh={dayEmpNameMinCh} onToggleAfRow={props.onToggleAfRow} onOpenTimeEdit={props.onOpenTimeEdit} onChangeCallPosition={props.onChangeCallPosition} onSelectEmployee={props.onSelectEmployee} onSetAsgStatus={props.onSetAsgStatus} onMarkReconfirmed={props.onMarkReconfirmed} onOpenBatchNotify={props.onOpenBatchNotify} onRemoveAssignment={props.onRemoveAssignment} onOpenAssignDrawer={props.onOpenAssignDrawer} onAutofillSingleRow={props.onAutofillSingleRow} onConfirmRow={props.onConfirmRow} onCloneRow={props.onCloneRow} onDeleteRow={props.onDeleteRow} />
                      ))}
                  {padBot > 0 && <tr><td colSpan={8} style={{ height: padBot }} /></tr>}
                </>
              )
            })()}
          </tbody>
        </table>
      </div>
    </section>
  )
})

