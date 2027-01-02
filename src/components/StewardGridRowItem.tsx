'use client'

import React, { memo } from 'react'
import HelpTip from '@/components/HelpTip'
import {
  AddSplitShiftButton,
  StewardSplitShiftRows,
  type SplitShiftItem,
} from '@/components/StewardSplitShiftRows'
import { formatCompactDateMMDDYY, normalizeCompactTimeInput } from '@/lib/stewardTime'
import { gridCellProps } from '@/lib/tableNav'
import type { EmployeeJobHistoryStreakBanner } from '@/components/EmployeeJobHistory'

export type StewardRowDraftPatch = Record<string, string | number | null | undefined>

export interface StewardRowData {
  rowKey: string
  entryId: string | null
  callId?: string
  slotLabel: string
  employee_id: string | null
  asgStatus: string | null
  position_id: number | null
  archived_position_title?: string | null
  date_worked: string
  start_time: string
  end_time: string
  level_number: number
  base_rate: number
  show_call_rate: number
  st_hours: number | string
  ot_hours: number | string
  dt_hours: number | string
  meals: number | string | null
  hdr_hours: number | string
  mp_hours: number | string
  num_show_calls: number | string
  num_ext_shows: number | string
  attendance_status: string
  late_minutes: number
  special_rate: number | string
  special_rate_hours: number | string
  sp_sho1_hours: number | string
  sp_sho1_rate: number | string
  sp_sho2_hours: number | string
  sp_sho2_rate: number | string
  special_rate2: number | string
  special_rate2_hours: number | string
  ta_rate1: number | string
  ta_rate1_hours: number | string
  ta_rate_spec: number | string
}

export interface StewardRowWorker {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: string | number | null
  phone?: string | null
  mobile_phone?: string | null
  last4_ssn?: string | null
  [key: string]: unknown
}

export interface StewardRowCalc {
  sub: number
  vac: number
  gross: number
  flex: number
  ret: number
  dues: number
}

export interface StewardRowAnomaly {
  id: string
  code: string
  severity: string
  badge: string
  message: string
}

export interface StewardRowPosition {
  id: number
  position_title: string
  level_number?: number | null
}

export interface StewardGridRowItemProps {
  baseRow: StewardRowData
  rowDraft: StewardRowDraftPatch | undefined
  rIdx: number
  worker: StewardRowWorker | null
  isAdp: boolean
  isNewDateBorder: boolean
  showExtraRates: boolean
  hourIncrement: number
  positionTitle: string
  positions: StewardRowPosition[]
  posOptions: React.ReactNode
  levelOptions: React.ReactNode
  splits: SplitShiftItem[]
  hasSplitRateDiff: boolean
  autoSpSho1Rate: number
  autoSpSho2Rate: number
  evtStreak: number
  empStreak: number
  showEvt: boolean
  showEmp: boolean
  rowFlags: StewardRowAnomaly[]
  calcRow: (row: StewardRowData) => StewardRowCalc
  resolvePosRate: (posId: string | number | null | undefined, fallbackLvl?: number, overrideLvl?: number | null) => { lvl: number; base: number; showRate: number }
  stickyAdpCell: React.CSSProperties
  stickyPosCell: React.CSSProperties
  stickyDateCell: React.CSSProperties
  stickyTechCell: React.CSSProperties
  stickySubTotCell: React.CSSProperties
  stickyVacCell: React.CSSProperties
  stickyLeftTotalW: number
  stickyRightTotalW: number
  leftDividerCls: string
  rightDividerCls: string
  onToggleAdp: (rowKey: string) => void
  onUpdateDraftField: (rowKey: string, field: string, value: string | number | null) => void
  onUpdateDraftPatch: (rowKey: string, patch: StewardRowDraftPatch) => void
  onDeleteDraftField: (rowKey: string, field: string) => void
  onSaveRowPatch: (row: StewardRowData, patch: StewardRowDraftPatch, skipReload?: boolean) => void
  onDeleteWalkIn: (row: StewardRowData) => void
  onOpenQuickView: (worker: StewardRowWorker, anchorDate: string | null, streakBanner?: EmployeeJobHistoryStreakBanner | null) => void
  onOpenInfraction: (empId: string, dateWorked: string) => void
  onAddSplitShift: (rowKey: string) => void
  onRemoveSplitShift: (rowKey: string, splitIndex: number) => void
  onUpdateSplitShift: (rowKey: string, splitIndex: number, patch: Partial<SplitShiftItem>) => void
  onGridKey: (ev: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => void
  measureRef?: (node: Element | null) => void
}

const CORE_FIELDS = [
  'st_hours',
  'ot_hours',
  'dt_hours',
  'meals',
  'hdr_hours',
  'mp_hours',
  'num_show_calls',
  'show_call_rate',
  'num_ext_shows',
] as const

const EXTRA_FIELDS = [
  'sp_sho1_hours',
  'sp_sho1_rate',
  'sp_sho2_hours',
  'sp_sho2_rate',
  'special_rate_hours',
  'special_rate',
  'special_rate2_hours',
  'special_rate2',
  'ta_rate1',
  'ta_rate1_hours',
  'ta_rate_spec',
] as const

export const StewardGridRowItem = memo(function StewardGridRowItem(props: StewardGridRowItemProps) {
  const {
    baseRow,
    rowDraft,
    rIdx,
    worker: w,
    isAdp,
    isNewDateBorder,
    showExtraRates,
    hourIncrement,
    positionTitle,
    positions,
    posOptions,
    levelOptions,
    splits,
    hasSplitRateDiff,
    autoSpSho1Rate,
    autoSpSho2Rate,
    evtStreak,
    empStreak,
    showEvt,
    showEmp,
    rowFlags,
    calcRow,
    resolvePosRate,
    stickyAdpCell,
    stickyPosCell,
    stickyDateCell,
    stickyTechCell,
    stickySubTotCell,
    stickyVacCell,
    stickyLeftTotalW,
    stickyRightTotalW,
    leftDividerCls,
    rightDividerCls,
    onToggleAdp,
    onUpdateDraftField,
    onUpdateDraftPatch,
    onDeleteDraftField,
    onSaveRowPatch,
    onDeleteWalkIn,
    onOpenQuickView,
    onOpenInfraction,
    onAddSplitShift,
    onRemoveSplitShift,
    onUpdateSplitShift,
    onGridKey,
    measureRef,
  } = props

  const e: StewardRowData = rowDraft ? ({ ...baseRow, ...rowDraft } as StewardRowData) : baseRow
  const c = calcRow(e)
  const solidRowBg = !w ? 'bg-[#0a101f]' : isAdp ? 'bg-cyan-950/35' : rIdx % 2 === 1 ? 'bg-[#131d31]' : 'bg-[#0F172A]'
  const curDateStr = String(e.date_worked || '').slice(0, 10)
  const fields = showExtraRates ? ([...CORE_FIELDS, ...EXTRA_FIELDS] as const) : CORE_FIELDS
  const isHalfHrContract = hourIncrement === 0.5

  return (
    <>
      <tr
        ref={measureRef}
        data-index={rIdx}
        id={rIdx === 0 ? `day-${curDateStr}` : undefined}
        className={`h-[46px] scroll-mt-12 group ${solidRowBg} ${!w ? 'text-slate-400' : ''} ${isNewDateBorder ? 'border-t-2 border-cyan-500/35' : ''}`}
      >
        <td style={stickyAdpCell} className={`sticky left-0 z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 px-1 py-1 text-center`}>
          <input type="checkbox" title="Select row for batch actions" checked={isAdp} onChange={() => onToggleAdp(e.rowKey)} className="h-3.5 w-3.5 accent-cyan-400 cursor-pointer" />
        </td>
        <td style={stickyPosCell} className={`sticky z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${showExtraRates ? 'px-1.5 py-1' : 'px-2 py-1.5'} whitespace-nowrap overflow-hidden`}>
          <select
            title={positionTitle}
            value={e.position_id || ''}
            onChange={(ev) => {
              const pid = Number(ev.target.value)
              const { lvl, base, showRate } = resolvePosRate(pid, e.level_number || 1)
              const patch = {
                position_id: pid || null,
                level_number: lvl,
                base_rate: base || e.base_rate,
                show_call_rate: showRate || e.show_call_rate,
              }
              onUpdateDraftPatch(e.rowKey, patch)
              onSaveRowPatch(e, patch)
            }}
            className={`mr-1 truncate rounded bg-slate-800 text-cyan-200 ${showExtraRates ? 'w-[70px] px-1 py-0.5 text-[11px]' : 'w-[108px] max-w-[108px] px-1.5 py-1 text-xs font-semibold'}`}
          >
            <option value="">{e.archived_position_title || 'Archived'}</option>
            {posOptions}
          </select>
          <select
            aria-label="Steward Row Pay Level Override"
            title="Pay Level (1–30) — change to override this row's rate from the active Rate Sheet"
            value={Number(e.level_number || 1)}
            disabled={!e.employee_id}
            onChange={(ev) => {
              const nextLvl = Number(ev.target.value)
              const { base, showRate } = resolvePosRate(e.position_id, nextLvl, nextLvl)
              const patch = { level_number: nextLvl, base_rate: base, show_call_rate: showRate }
              onUpdateDraftPatch(e.rowKey, patch)
              onSaveRowPatch(e, patch)
            }}
            className={`mr-1 inline-block rounded border border-amber-500/40 bg-amber-950/60 font-mono font-bold text-amber-300 [color-scheme:dark] disabled:opacity-50 ${showExtraRates ? 'px-0.5 py-0.5 text-[9px]' : 'px-1 py-0.5 text-[11px]'}`}
          >
            {levelOptions}
          </select>
          <span className="font-mono text-[9px] text-slate-400">{e.slotLabel}</span>
          {e.asgStatus === 'WALK-IN' && e.entryId && (
            <button
              type="button"
              title="Remove Walk-In row"
              onClick={() => onDeleteWalkIn(e)}
              className="ml-1 rounded bg-rose-950/80 border border-rose-500/40 px-1 text-[9px] font-bold text-rose-300 hover:bg-rose-800"
            >
              &times;
            </button>
          )}
        </td>
        <td style={stickyDateCell} title={curDateStr} className={`sticky z-20 w-[74px] ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 font-mono text-xs whitespace-nowrap ${showExtraRates ? 'px-1 py-1' : 'px-1.5 py-1.5 font-medium'}`}>
          {formatCompactDateMMDDYY(e.date_worked)}
        </td>
        <td style={stickyTechCell} className={`sticky z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${leftDividerCls} px-1.5 py-1 overflow-hidden`}>
          {w ? (
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="inline-flex items-center gap-1 font-bold text-white min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenQuickView(w, curDateStr || null)}
                  title="Click to open Employee Quick View & Job History"
                  className="truncate text-left underline decoration-cyan-500/50 underline-offset-2 hover:text-cyan-300"
                >
                  <span
                    title="Union Seniority Rank (#Sen)"
                    className={`mr-1 inline-block rounded px-1 py-0.5 font-mono text-[10px] font-bold ${w.sen_number != null ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-400'}`}
                  >
                    #{w.sen_number ?? '—'}
                  </span>
                  {w.last_name}, {w.first_name}
                </button>
                <span
                  title={`Dispatch Status: ${e.asgStatus || 'CONFIRMED'}`}
                  className={`cursor-help shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${(e.asgStatus || '').toUpperCase() === 'CONFIRMED' ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}`}
                >
                  {(e.asgStatus || '').toUpperCase() === 'CONFIRMED' ? 'Conf' : 'Pend'}
                </span>
                <span className="shrink-0 inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenInfraction(String(e.employee_id), e.date_worked)}
                    className="rounded border border-rose-500/50 bg-rose-950/80 px-1 py-0.5 text-[9px] font-bold text-rose-200 hover:bg-rose-800"
                  >
                    ! Inf
                  </button>
                  <HelpTip title="Job Infraction">Log or view attendance, late, no-show, or conduct infractions for this technician on this job.</HelpTip>
                  <AddSplitShiftButton
                    rowKey={e.rowKey}
                    disabled={!e.employee_id}
                    splitCount={splits.length}
                    onAdd={onAddSplitShift}
                  />
                </span>
              </span>
              {(showEvt || showEmp || rowFlags.length > 0) && (
                <div className="flex flex-wrap items-center gap-1">
                  {showEvt && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenQuickView(w, curDateStr, {
                          kind: 'EVENT',
                          streak: evtStreak,
                          targetDate: curDateStr,
                        })
                      }
                      title="Matching / Similar Event Names — click to verify 6th/7th consecutive day job history"
                      className="cursor-pointer rounded bg-amber-400 px-1 py-0.2 text-[9px] font-black uppercase text-slate-950 animate-pulse shadow transition hover:ring-2 hover:ring-amber-200 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                    >
                      EVT DAY {evtStreak}
                    </button>
                  )}
                  {showEmp && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenQuickView(w, curDateStr, {
                          kind: 'EMPLOYER',
                          streak: empStreak,
                          targetDate: curDateStr,
                        })
                      }
                      title="Employer-Wide consecutive days — click to verify 6th/7th consecutive day job history"
                      className="cursor-pointer rounded border border-slate-500 bg-slate-800 px-1 py-0.2 text-[9px] font-semibold uppercase text-amber-200/90 transition hover:ring-2 hover:ring-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                    >
                      EMP DAY {empStreak}
                    </button>
                  )}
                  {rowFlags.slice(0, 3).map((fl) => (
                    <span
                      key={fl.id}
                      title={fl.message}
                      className={`rounded px-1 py-0.2 text-[9px] font-bold ${
                        fl.severity === 'critical'
                          ? 'bg-rose-600 text-white'
                          : 'border border-amber-500/50 bg-amber-950/80 text-amber-200'
                      }`}
                    >
                      {fl.badge}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <span className="rounded border border-dashed border-slate-700 px-2 py-0.5 text-[10px] italic text-slate-500">
              OPEN &mdash; Unassigned
            </span>
          )}
        </td>
        {(['start_time', 'end_time'] as const).map((fld, tIdx) => {
          const hasDraftTime = Boolean(rowDraft && Object.prototype.hasOwnProperty.call(rowDraft, fld))
          const timeDisplay = hasDraftTime ? String(rowDraft?.[fld] ?? '') : String(baseRow[fld] ?? '')
          const navProps = gridCellProps('cell', rIdx, tIdx)
          return (
            <td key={fld} style={{ width: 52, minWidth: 52 }} className={`border-b border-slate-700/80 ${showExtraRates ? 'px-0.5 py-1' : 'px-1 py-1.5'} text-center`}>
              <input
                {...navProps}
                type="text"
                inputMode="text"
                maxLength={10}
                placeholder="HH:MM"
                value={timeDisplay}
                onFocus={(ev) => ev.currentTarget.select()}
                onMouseUp={(ev) => ev.preventDefault()}
                onKeyDown={(ev) => onGridKey(ev, rIdx, tIdx)}
                onChange={(ev) => onUpdateDraftField(e.rowKey, fld, ev.target.value)}
                disabled={!e.employee_id}
                title={
                  !e.employee_id
                    ? 'Assign tech in Dispatch or add as Walk-In first'
                    : fld === 'start_time'
                      ? 'Start time - type 7, 07, 0700, 7a, 7am, or 07:00'
                      : 'End time - type 5p, 5pm, 17, 1700, 2230, or 17:00'
                }
                onBlur={(ev) => {
                  const res = normalizeCompactTimeInput(ev.target.value)
                  const prevSaved = baseRow[fld] ? String(baseRow[fld]) : null
                  if (!res.valid) {
                    onDeleteDraftField(e.rowKey, fld)
                    return
                  }
                  const nextDisplay = res.normalized ?? ''
                  onUpdateDraftField(e.rowKey, fld, nextDisplay)
                  if (res.normalized !== prevSaved) {
                    onSaveRowPatch(e, { [fld]: res.normalized }, true)
                  }
                }}
                style={{ width: 46, minWidth: 46, maxWidth: 46, scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }}
                className={`w-[46px] !min-w-0 rounded border border-cyan-700/50 bg-slate-900/90 ${showExtraRates ? 'px-0.5 py-0.5 text-[10px]' : 'px-0.5 py-1 text-xs'} text-center font-mono text-cyan-100 placeholder-slate-600 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-35`}
              />
            </td>
          )
        })}
        <td className={`border-b border-slate-700/80 font-mono text-emerald-300 ${showExtraRates ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs font-semibold'}`}>
          ${Number(e.base_rate).toFixed(2)}
        </td>
        {fields.map((fld, mIdx) => {
          const cIdx = mIdx + 2
          const grpBg = fld.startsWith('sp_sho1')
            ? 'bg-teal-950/25'
            : fld.startsWith('sp_sho2')
              ? 'bg-sky-950/25'
              : fld === 'special_rate' || fld === 'special_rate_hours'
                ? 'bg-violet-950/25'
                : fld.startsWith('special_rate2')
                  ? 'bg-fuchsia-950/25'
                  : fld.startsWith('ta_')
                    ? 'bg-amber-950/20'
                    : ''
          if (fld === 'show_call_rate') {
            const shoAmt = Number(e.show_call_rate || 0)
            return (
              <td
                key={fld}
                title={hasSplitRateDiff ? 'Split shift uses a different skill show rate — verify Sho# vs SpSho1' : 'Locked to Rate Sheet (use SpSho1 / SpSho2 for custom show rates)'}
                className={`border-b border-slate-700/80 ${showExtraRates ? 'px-0 py-0.5' : 'px-1 py-1.5'} text-center`}
              >
                <span
                  style={{ width: showExtraRates ? 54 : 42, minWidth: showExtraRates ? 54 : 42, maxWidth: showExtraRates ? 54 : 42 }}
                  className={`inline-flex items-center justify-center rounded border font-mono select-none ${hasSplitRateDiff ? 'border-amber-400 ring-1 ring-amber-400/70 bg-amber-950/50 text-amber-200 font-bold' : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-300/90'} ${showExtraRates ? 'py-0.5 text-[11px] font-semibold' : 'py-1 text-xs'}`}
                >
                  {shoAmt > 0 ? shoAmt : ''}
                </span>
              </td>
            )
          }
          if (fld === 'meals') {
            const hasDraftMeals = Boolean(rowDraft && Object.prototype.hasOwnProperty.call(rowDraft, 'meals'))
            const mealsDisplay = hasDraftMeals ? (rowDraft?.meals ?? '') : (baseRow.meals == null ? '' : String(baseRow.meals))
            const navProps = gridCellProps('cell', rIdx, cIdx)
            const mealsBoxW = showExtraRates ? (String(mealsDisplay).includes('.') ? 34 : 22) : 34
            const mealsCellW = showExtraRates ? 28 : 40
            return (
              <td key={fld} style={{ width: mealsCellW, minWidth: mealsCellW, maxWidth: mealsCellW }} className={`border-b border-slate-700/80 ${showExtraRates ? 'px-0.5 py-1' : 'px-0.5 py-1.5'} text-center`}>
                <div className="relative inline-flex items-center justify-center">
                  <input
                    {...navProps}
                    type="text"
                    inputMode="decimal"
                    value={mealsDisplay}
                    onFocus={(ev) => ev.currentTarget.select()}
                    onMouseUp={(ev) => ev.preventDefault()}
                    onKeyDown={(ev) => onGridKey(ev, rIdx, cIdx)}
                    onChange={(ev) => {
                      const nextStr = ev.target.value
                      if (nextStr !== '' && !/^\d*\.?\d*$/.test(nextStr)) return
                      onUpdateDraftField(e.rowKey, 'meals', nextStr)
                    }}
                    disabled={!e.employee_id}
                    title={!e.employee_id ? 'Assign tech in Dispatch or add as Walk-In first' : 'Number of Meals (count only — blank by default, separate from paid MP hours)'}
                    onBlur={(ev) => {
                      const trimmed = ev.target.value.trim()
                      const nextVal = trimmed === '' ? null : Number(trimmed)
                      if (nextVal !== null && (!Number.isFinite(nextVal) || nextVal < 0)) return
                      const prevVal = baseRow.meals == null || baseRow.meals === '' ? null : Number(baseRow.meals)
                      if (nextVal !== prevVal) onSaveRowPatch(e, { meals: nextVal }, true)
                    }}
                    style={{ width: mealsBoxW, minWidth: mealsBoxW, maxWidth: mealsBoxW, scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }}
                    className={`${showExtraRates ? 'px-0 py-0.5 text-[10px]' : 'w-[34px] px-0.5 py-1 text-xs'} !min-w-0 rounded border border-sky-700/60 bg-slate-900/90 text-center font-mono text-sky-200 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-35`}
                  />
                </div>
              </td>
            )
          }

          const hasDraftFld = Boolean(rowDraft && Object.prototype.hasOwnProperty.call(rowDraft, fld))
          const baseNumeric =
            Number(baseRow[fld] ?? 0) ||
            (fld === 'sp_sho1_rate' ? autoSpSho1Rate : fld === 'sp_sho2_rate' ? autoSpSho2Rate : 0)
          const draftRaw = hasDraftFld ? rowDraft?.[fld] : undefined
          const rawVal = hasDraftFld
            ? (draftRaw === 0 || draftRaw === '0' ? '' : (draftRaw ?? ''))
            : (baseNumeric === 0 ? '' : baseNumeric)
          const strVal = String(rawVal)
          const isRateFld = (fld.includes('rate') || fld === 'ta_rate_spec') && !fld.endsWith('_hours')
          const isHourFld = ['st_hours', 'ot_hours', 'dt_hours', 'hdr_hours', 'special_rate_hours', 'special_rate2_hours', 'ta_rate1_hours'].includes(fld)
          const isShoAmber = fld === 'num_show_calls' && hasSplitRateDiff
          const dotIdx = strVal.indexOf('.')
          const hasDec = (isRateFld || isHourFld) && dotIdx >= 0
          const isCoreHourCol = fld === 'st_hours' || fld === 'ot_hours' || fld === 'dt_hours'
          const boxW = showExtraRates ? (isRateFld ? 50 : (isHourFld && (isHalfHrContract || dotIdx >= 0) ? 34 : 22)) : 34
          const cellStyle = showExtraRates
            ? { width: isRateFld ? 54 : 28, minWidth: isRateFld ? 54 : 28, ...(isCoreHourCol ? { maxWidth: 28 } : {}) }
            : isCoreHourCol
              ? { width: 40, minWidth: 40, maxWidth: 40 }
              : undefined

          return (
            <td key={fld} style={cellStyle} className={`border-b border-slate-700/80 ${showExtraRates ? 'px-0.5 py-1 text-center' : isCoreHourCol ? 'px-0.5 py-1.5 text-center' : 'px-1 py-1.5 text-center'} ${grpBg}`}>
              <div className="relative inline-flex items-center justify-center">
                {hasDec && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] tracking-tight">
                    <span className="font-bold text-amber-200">{strVal.slice(0, dotIdx)}</span>
                    <span className="font-semibold text-cyan-300">{strVal.slice(dotIdx)}</span>
                  </div>
                )}
                <input
                  {...gridCellProps('cell', rIdx, cIdx)}
                  type="text"
                  inputMode="decimal"
                  step={fld === 'mp_hours' || fld === 'num_show_calls' || fld === 'num_ext_shows' || fld === 'sp_sho1_hours' || fld === 'sp_sho2_hours' ? '1' : String(hourIncrement)}
                  min="0"
                  value={rawVal}
                  onFocus={(ev) => {
                    ev.currentTarget.style.color = ''
                    ev.currentTarget.select()
                  }}
                  onMouseUp={(ev) => ev.preventDefault()}
                  onKeyDown={(ev) => onGridKey(ev, rIdx, cIdx)}
                  onChange={(ev) => {
                    ev.currentTarget.style.color = ''
                    onUpdateDraftField(e.rowKey, fld, ev.target.value.replace(/^0+(?=\d)/, ''))
                  }}
                  disabled={!e.employee_id}
                  title={
                    isShoAmber
                      ? 'Split shift uses a different skill show rate — verify Sho# vs SpSho1'
                      : fld === 'ta_rate1'
                        ? 'Manual Entry: Enter Turn Around hourly dollar rate ($) per contract rules'
                        : !e.employee_id
                          ? 'Assign tech in Dispatch or add as Walk-In first'
                          : ''
                  }
                  onBlur={(ev) => {
                    const val = Number(ev.target.value || 0)
                    if (val === 0) {
                      onDeleteDraftField(e.rowKey, fld)
                    } else if (String(val).includes('.')) {
                      ev.currentTarget.style.color = 'transparent'
                    }
                    const extraPatch: StewardRowDraftPatch = { [fld]: val }
                    if (
                      fld === 'sp_sho1_hours' &&
                      val > 0 &&
                      Number(baseRow.sp_sho1_rate ?? 0) === 0 &&
                      autoSpSho1Rate > 0 &&
                      !(rowDraft && Object.prototype.hasOwnProperty.call(rowDraft, 'sp_sho1_rate'))
                    ) {
                      extraPatch.sp_sho1_rate = autoSpSho1Rate
                    }
                    if (
                      fld === 'sp_sho2_hours' &&
                      val > 0 &&
                      Number(baseRow.sp_sho2_rate ?? 0) === 0 &&
                      autoSpSho2Rate > 0 &&
                      !(rowDraft && Object.prototype.hasOwnProperty.call(rowDraft, 'sp_sho2_rate'))
                    ) {
                      extraPatch.sp_sho2_rate = autoSpSho2Rate
                    }
                    if (val !== Number(baseRow[fld] ?? 0) || Object.keys(extraPatch).length > 1) {
                      onSaveRowPatch(e, extraPatch, true)
                    }
                  }}
                  style={{ width: boxW, minWidth: boxW, maxWidth: boxW, color: hasDec ? 'transparent' : undefined, caretColor: '#fde68a', scrollMarginLeft: stickyLeftTotalW + 16, scrollMarginRight: stickyRightTotalW + 16 }}
                  className={`${showExtraRates ? (isRateFld ? 'px-0.5 py-0.5 text-[11px] font-semibold text-amber-200' : 'px-0 py-0.5 text-[10px]') : 'w-[34px] px-0.5 py-1 text-xs'} !min-w-0 rounded border text-center font-mono focus:border-cyan-400 focus:outline-none ${isShoAmber ? 'border-amber-400 ring-1 ring-amber-400/70 bg-amber-950/50 text-amber-200 font-bold' : 'border-slate-700/80 bg-slate-900/90'} disabled:cursor-not-allowed disabled:opacity-35`}
                />
              </div>
            </td>
          )
        })}
        <td style={stickySubTotCell} className={`sticky right-[76px] z-20 ${solidRowBg} group-hover:bg-slate-800 border-b border-slate-700/80 ${rightDividerCls} px-2 py-1 text-right font-mono font-bold text-emerald-300 ${showExtraRates ? 'text-[11px]' : 'text-xs'}`}>
          ${c.sub.toFixed(2)}
        </td>
        <td style={stickyVacCell} className={`sticky right-0 z-20 bg-[#0b2538] group-hover:bg-[#0f334d] border-b border-slate-700/80 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1 text-right font-mono ${showExtraRates ? 'text-[11px]' : 'text-[13px]'} font-bold text-cyan-300 tracking-tight`}>
          ${c.vac.toFixed(2)}
        </td>
        <td className={`border-b border-slate-700/80 border-r border-slate-700 px-2 py-1 text-right font-mono font-bold text-amber-300 ${showExtraRates ? 'text-[11px]' : 'text-xs'}`}>
          ${c.gross.toFixed(2)}
        </td>
        <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? 'text-[11px]' : 'text-xs'}`}>
          ${c.flex.toFixed(2)}
        </td>
        <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? 'text-[11px]' : 'text-xs'}`}>
          ${c.ret.toFixed(2)}
        </td>
        <td className={`border-b border-slate-700/80 px-2 py-1 text-right font-mono ${showExtraRates ? 'text-[11px]' : 'text-xs'}`}>
          ${c.dues.toFixed(2)}
        </td>
      </tr>
      <StewardSplitShiftRows
        rowKey={e.rowKey}
        mainRowIdx={rIdx}
        splits={splits}
        positions={positions}
        resolvePosRate={resolvePosRate}
        onAddSplit={onAddSplitShift}
        onRemoveSplit={onRemoveSplitShift}
        onUpdateSplit={onUpdateSplitShift}
        showExtraRates={showExtraRates}
        stickyAdpCell={stickyAdpCell}
        stickyPosCell={stickyPosCell}
        stickyDateCell={stickyDateCell}
        stickyTechCell={stickyTechCell}
        stickySubTotCell={stickySubTotCell}
        stickyVacCell={stickyVacCell}
        leftDividerCls={leftDividerCls}
        rightDividerCls={rightDividerCls}
      />
    </>
  )
})
