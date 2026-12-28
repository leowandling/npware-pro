'use client'

import React, { useState } from 'react'
import { normalizeCompactTimeInput } from '@/lib/stewardTime'
import { handleTableArrowKey, type GridCellElement } from '@/lib/tableNav'

export interface SplitShiftItem {
  id?: string
  row_key: string
  show_id?: string
  employee_id?: string | null
  date_worked: string
  entry_id?: string | null
  position_id?: number | null
  split_index: number
  start_time?: string | null
  end_time?: string | null
  meals?: number | null
  st_hours?: number
  ot_hours?: number
  dt_hours?: number
  base_rate?: number
}

export interface AddSplitShiftButtonProps {
  rowKey: string
  disabled?: boolean
  splitCount: number
  onAdd: (rowKey: string) => void
}

/**
 * Visible "+ Add Shift" button rendered on each main employee row.
 * Disabled once 3 split shifts are added for that row.
 */
export function AddSplitShiftButton({
  rowKey,
  disabled,
  splitCount,
  onAdd,
}: AddSplitShiftButtonProps) {
  const atMax = splitCount >= 3
  return (
    <button
      type="button"
      disabled={disabled || atMax}
      onClick={() => onAdd(rowKey)}
      title={
        disabled
          ? 'Assign a technician to add split shifts'
          : atMax
            ? 'Maximum 3 split shifts reached for this employee row'
            : 'Add Multi-Skill / Split-Department Shift'
      }
      className="shrink-0 rounded border border-cyan-500/50 bg-cyan-950/80 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200 hover:bg-cyan-800 disabled:opacity-35 disabled:cursor-not-allowed transition focus:outline-none focus:ring-1 focus:ring-cyan-400"
    >
      + Add Shift
    </button>
  )
}

export interface StewardSplitShiftRowsProps {
  rowKey: string
  mainRowIdx: number
  splits: SplitShiftItem[]
  positions: Array<{ id: number; position_title: string; level_number?: number | null }>
  resolvePosRate: (
    posId: string | number | null | undefined,
    fallbackLvl?: number,
    explicitLevelOverride?: number | null
  ) => { lvl: number; base: number; showRate: number; isOverride?: boolean }
  onAddSplit: (rowKey: string) => void
  onRemoveSplit: (rowKey: string, splitIndex: number) => void
  onUpdateSplit: (rowKey: string, splitIndex: number, patch: Partial<SplitShiftItem>) => void
  showExtraRates?: boolean
  stickyAdpCell?: React.CSSProperties
  stickyPosCell?: React.CSSProperties
  stickyDateCell?: React.CSSProperties
  stickyTechCell?: React.CSSProperties
  stickySubTotCell?: React.CSSProperties
  stickyVacCell?: React.CSSProperties
  leftDividerCls?: string
  rightDividerCls?: string
}

/**
 * Multi-Skill / Split-Department Shift sub-rows for the Steward Reconciliation Grid.
 *
 * Rules:
 * - Up to 3 compact added split-shift sub-rows directly underneath that employee's main row.
 * - Displays ONLY:
 *   1. Skill dropdown (canonical skills from positions / active rate sheet, resolving exact base pay rate)
 *   2. Start time input (to24h text input so 10:30 never snaps to 10:00)
 *   3. # Meals input (number, default 0, never auto-populated)
 *   4. End time input (to24h text input)
 * - Includes a compact "+" button (to add another split shift up to 3 max) and a "×" remove button.
 * - Consolidated totals & benefits remain on the single main employee row (never duplicated onto sub-rows).
 * - Wires gridCellProps and handleTableArrowKey from src/lib/tableNav.ts.
 */
export function StewardSplitShiftRows({
  rowKey,
  mainRowIdx,
  splits,
  positions,
  resolvePosRate,
  onAddSplit,
  onRemoveSplit,
  onUpdateSplit,
  showExtraRates = false,
  stickyAdpCell,
  stickyPosCell,
  stickyDateCell,
  stickyTechCell,
  stickySubTotCell,
  stickyVacCell,
  leftDividerCls = '',
  rightDividerCls = '',
}: StewardSplitShiftRowsProps) {
  // Local drafts for active keystrokes in time & meal inputs
  const [drafts, setDrafts] = useState<Record<string, { start?: string; end?: string; meals?: string }>>({})

  if (!splits || splits.length === 0) {
    return null
  }

  const prefix = `split-${rowKey}`

  return (
    <>
      {splits.slice(0, 3).map((split, sIdx) => {
        const splitKey = `${rowKey}-split-${sIdx}`
        const draft = drafts[splitKey] || {}

        const activePosId = split.position_id ?? null
        const resolved = resolvePosRate(activePosId, 1)
        const resolvedBaseRate = resolved.base || 0

        const startTimeDisplay =
          draft.start !== undefined ? draft.start : (split.start_time ?? '')
        const endTimeDisplay =
          draft.end !== undefined ? draft.end : (split.end_time ?? '')
        const mealsDisplay =
          draft.meals !== undefined
            ? draft.meals
            : split.meals == null
              ? ''
              : String(split.meals)

        const handleSubRowKey = (
          ev: React.KeyboardEvent<GridCellElement>,
          colIdx: number
        ) => {
          // If moving Up on the first split sub-row, focus corresponding main row input
          if (ev.key === 'ArrowUp' && sIdx === 0) {
            const mainCol = colIdx === 1 ? 0 : colIdx === 2 ? 1 : colIdx === 3 ? 5 : 0
            const mainEl = document.getElementById(`cell-${mainRowIdx}-${mainCol}`)
            if (mainEl) {
              ev.preventDefault()
              mainEl.focus()
              if (mainEl.tagName === 'INPUT') (mainEl as HTMLInputElement).select()
              return
            }
          }
          handleTableArrowKey(ev, prefix, sIdx, colIdx)
        }

        return (
          <tr
            key={splitKey}
            className="border-b border-cyan-900/30 bg-[#0a1222] hover:bg-[#0e1a30] transition-colors text-xs text-slate-300"
          >
            {/* 1. ADP Column (Indented split marker) */}
            <td
              style={stickyAdpCell}
              className="sticky left-0 z-20 bg-[#0a1222] border-b border-cyan-900/40 px-1 py-1 text-center font-mono text-[11px] font-bold text-cyan-400 select-none"
            >
              ↳
            </td>

            {/* 2. Pos Column (Canonical Skill Dropdown) */}
            <td
              style={stickyPosCell}
              className={`sticky z-20 bg-[#0a1222] border-b border-cyan-900/40 ${
                showExtraRates ? 'px-1 py-1' : 'px-1.5 py-1'
              } whitespace-nowrap overflow-hidden`}
            >
              <select
                id={`${prefix}-${sIdx}-0`}
                aria-label={`Split shift ${sIdx + 1} skill`}
                value={activePosId ?? ''}
                onChange={(ev) => {
                  const nextPosId = Number(ev.target.value) || null
                  const nextResolved = resolvePosRate(nextPosId, 1)
                  onUpdateSplit(rowKey, sIdx, {
                    position_id: nextPosId,
                    base_rate: nextResolved.base,
                  })
                }}
                onKeyDown={(ev) => handleSubRowKey(ev, 0)}
                className={`truncate rounded border border-cyan-800/60 bg-slate-900/90 font-medium text-cyan-200 focus:border-cyan-400 focus:outline-none ${
                  showExtraRates
                    ? 'w-[140px] px-1 py-0.5 text-[10px]'
                    : 'w-[170px] max-w-[170px] px-1.5 py-1 text-xs font-semibold'
                }`}
              >
                <option value="">Select Split Skill / Dept...</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.position_title}
                  </option>
                ))}
              </select>
            </td>

            {/* 3. Date Column (Split index badge) */}
            <td
              style={stickyDateCell}
              className={`sticky z-20 w-[74px] bg-[#0a1222] border-b border-cyan-900/40 font-mono text-[10px] text-cyan-400/90 whitespace-nowrap text-center ${
                showExtraRates ? 'px-1 py-1' : 'px-1.5 py-1'
              }`}
            >
              <span className="rounded bg-cyan-950/80 border border-cyan-800/40 px-1 py-0.5 font-bold">
                Split #{sIdx + 1}
              </span>
            </td>

            {/* 4. Tech Column (Resolved Rate pill + sub-row compact + and × buttons) */}
            <td
              style={stickyTechCell}
              className={`sticky z-20 bg-[#0a1222] border-b border-cyan-900/40 ${leftDividerCls} px-1.5 py-1 overflow-hidden`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span
                  title={`Resolved base rate for ${positions.find((p) => p.id === activePosId)?.position_title || 'Skill'}`}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-400 truncate"
                >
                  ${resolvedBaseRate.toFixed(2)}/hr
                  <span className="text-[10px] text-slate-400 font-normal">
                    (L{resolved.lvl})
                  </span>
                </span>

                <div className="shrink-0 inline-flex items-center gap-1">
                  {/* Compact + button to add another split shift up to 3 max */}
                  <button
                    type="button"
                    disabled={splits.length >= 3}
                    onClick={() => onAddSplit(rowKey)}
                    title={
                      splits.length >= 3
                        ? 'Maximum 3 split shifts reached'
                        : 'Add another split shift (up to 3 max)'
                    }
                    className="h-5 w-5 rounded border border-cyan-500/50 bg-cyan-950/80 text-[12px] leading-none font-bold text-cyan-300 hover:bg-cyan-800 disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center justify-center transition"
                  >
                    +
                  </button>
                  {/* Compact × remove button */}
                  <button
                    type="button"
                    onClick={() => onRemoveSplit(rowKey, sIdx)}
                    title="Remove this split shift"
                    className="h-5 w-5 rounded border border-rose-500/50 bg-rose-950/80 text-[12px] leading-none font-bold text-rose-300 hover:bg-rose-800 inline-flex items-center justify-center transition"
                  >
                    ×
                  </button>
                </div>
              </div>
            </td>

            {/* 5. Start Time Input (to24h text input, e.g. 10:30 never snaps to 10:00) */}
            <td
              style={{ width: 60, minWidth: 60 }}
              className={`border-b border-cyan-900/30 ${
                showExtraRates ? 'px-0.5 py-1' : 'px-1 py-1'
              } text-center`}
            >
              <input
                id={`${prefix}-${sIdx}-1`}
                type="text"
                inputMode="numeric"
                maxLength={7}
                placeholder="HH:MM"
                value={startTimeDisplay}
                onFocus={(ev) => ev.currentTarget.select()}
                onKeyDown={(ev) => handleSubRowKey(ev, 1)}
                onChange={(ev) => {
                  const val = ev.target.value
                  setDrafts((prev) => ({
                    ...prev,
                    [splitKey]: { ...(prev[splitKey] || {}), start: val },
                  }))
                }}
                onBlur={(ev) => {
                  const res = normalizeCompactTimeInput(ev.target.value)
                  const normalized = res.valid ? res.normalized : null
                  setDrafts((prev) => {
                    const next = { ...prev }
                    if (next[splitKey]) {
                      delete next[splitKey].start
                      if (Object.keys(next[splitKey]).length === 0) delete next[splitKey]
                    }
                    return next
                  })
                  if (normalized !== split.start_time) {
                    onUpdateSplit(rowKey, sIdx, { start_time: normalized })
                  }
                }}
                title="Split shift start time (24h HH:MM — e.g. 10:30, 800 -> 08:00)"
                style={{ width: 54, minWidth: 54, maxWidth: 54 }}
                className={`w-[54px] !min-w-0 rounded border border-cyan-700/50 bg-slate-900/90 ${
                  showExtraRates ? 'px-0.5 py-0.5 text-[10px]' : 'px-0.5 py-1 text-xs'
                } text-center font-mono text-cyan-100 placeholder-slate-600 focus:border-cyan-400 focus:outline-none`}
              />
            </td>

            {/* 6. End Time Input (to24h text input, e.g. 10:30 never snaps to 10:00) */}
            <td
              style={{ width: 60, minWidth: 60 }}
              className={`border-b border-cyan-900/30 ${
                showExtraRates ? 'px-0.5 py-1' : 'px-1 py-1'
              } text-center`}
            >
              <input
                id={`${prefix}-${sIdx}-2`}
                type="text"
                inputMode="numeric"
                maxLength={7}
                placeholder="HH:MM"
                value={endTimeDisplay}
                onFocus={(ev) => ev.currentTarget.select()}
                onKeyDown={(ev) => handleSubRowKey(ev, 2)}
                onChange={(ev) => {
                  const val = ev.target.value
                  setDrafts((prev) => ({
                    ...prev,
                    [splitKey]: { ...(prev[splitKey] || {}), end: val },
                  }))
                }}
                onBlur={(ev) => {
                  const res = normalizeCompactTimeInput(ev.target.value)
                  const normalized = res.valid ? res.normalized : null
                  setDrafts((prev) => {
                    const next = { ...prev }
                    if (next[splitKey]) {
                      delete next[splitKey].end
                      if (Object.keys(next[splitKey]).length === 0) delete next[splitKey]
                    }
                    return next
                  })
                  if (normalized !== split.end_time) {
                    onUpdateSplit(rowKey, sIdx, { end_time: normalized })
                  }
                }}
                title="Split shift end time (24h HH:MM — e.g. 14:30, 2230 -> 22:30)"
                style={{ width: 54, minWidth: 54, maxWidth: 54 }}
                className={`w-[54px] !min-w-0 rounded border border-cyan-700/50 bg-slate-900/90 ${
                  showExtraRates ? 'px-0.5 py-0.5 text-[10px]' : 'px-0.5 py-1 text-xs'
                } text-center font-mono text-cyan-100 placeholder-slate-600 focus:border-cyan-400 focus:outline-none`}
              />
            </td>

            {/* 7. Rate Column (displays resolved base rate) */}
            <td
              className={`border-b border-cyan-900/30 font-mono text-emerald-300 text-center ${
                showExtraRates ? 'px-1 py-1 text-[10px]' : 'px-2 py-1 text-xs font-semibold'
              }`}
            >
              ${resolvedBaseRate.toFixed(2)}
            </td>

            {/* 8, 9, 10. ST, OT, DT Columns (Consolidated on main row — never duplicated on sub-rows) */}
            <td
              style={
                showExtraRates
                  ? { width: 28, minWidth: 28, maxWidth: 28 }
                  : { width: 50, minWidth: 50, maxWidth: 50 }
              }
              className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none"
            >
              —
            </td>
            <td
              style={
                showExtraRates
                  ? { width: 28, minWidth: 28, maxWidth: 28 }
                  : { width: 50, minWidth: 50, maxWidth: 50 }
              }
              className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none"
            >
              —
            </td>
            <td
              style={
                showExtraRates
                  ? { width: 28, minWidth: 28, maxWidth: 28 }
                  : { width: 50, minWidth: 50, maxWidth: 50 }
              }
              className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none"
            >
              —
            </td>

            {/* 11. # Meals Input (number, default 0, never auto-populated) */}
            <td
              style={
                showExtraRates
                  ? { width: 28, minWidth: 28, maxWidth: 28 }
                  : { width: 50, minWidth: 50, maxWidth: 50 }
              }
              className={`border-b border-cyan-900/30 ${
                showExtraRates ? 'px-0.5 py-1' : 'px-0.5 py-1'
              } text-center`}
            >
              <div className="relative inline-flex items-center justify-center">
                <input
                  id={`${prefix}-${sIdx}-3`}
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={mealsDisplay}
                  onFocus={(ev) => ev.currentTarget.select()}
                  onKeyDown={(ev) => handleSubRowKey(ev, 3)}
                  onChange={(ev) => {
                    const nextStr = ev.target.value
                    if (nextStr !== '' && !/^\d*\.?\d*$/.test(nextStr)) return
                    setDrafts((prev) => ({
                      ...prev,
                      [splitKey]: { ...(prev[splitKey] || {}), meals: nextStr },
                    }))
                  }}
                  onBlur={(ev) => {
                    const trimmed = ev.target.value.trim()
                    const nextVal = trimmed === '' ? 0 : Number(trimmed)
                    setDrafts((prev) => {
                      const next = { ...prev }
                      if (next[splitKey]) {
                        delete next[splitKey].meals
                        if (Object.keys(next[splitKey]).length === 0) delete next[splitKey]
                      }
                      return next
                    })
                    if (Number.isFinite(nextVal) && nextVal >= 0 && nextVal !== (split.meals ?? 0)) {
                      onUpdateSplit(rowKey, sIdx, { meals: nextVal })
                    }
                  }}
                  title="Number of Meals on this split shift (count only, default 0, never auto-populated)"
                  style={{ width: showExtraRates ? 24 : 44, minWidth: showExtraRates ? 24 : 44, maxWidth: showExtraRates ? 24 : 44 }}
                  className={`${
                    showExtraRates ? 'px-0 py-0.5 text-[10px]' : 'w-[44px] px-1 py-1 text-xs'
                  } !min-w-0 rounded border border-sky-700/60 bg-slate-900/90 text-center font-mono text-sky-200 focus:border-cyan-400 focus:outline-none`}
                />
              </div>
            </td>

            {/* Remaining standard columns: HDR, MP, Sho#, Sho$, Ext# */}
            <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
            <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
            <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
            <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
            <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>

            {/* Extra rate columns if expanded (11 columns) */}
            {showExtraRates && (
              <>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
                <td className="border-b border-cyan-900/30 px-0.5 py-1 text-center font-mono text-[11px] text-slate-600 select-none">—</td>
              </>
            )}

            {/* Pinned Totals & Benefits: Never duplicated on sub-rows (empty/dash placeholders to maintain sticky layout) */}
            <td
              style={stickySubTotCell}
              className={`sticky right-[76px] z-20 bg-[#0a1222] border-b border-cyan-900/40 ${rightDividerCls} px-2 py-1 text-right font-mono text-slate-600 select-none`}
            >
              —
            </td>
            <td
              style={stickyVacCell}
              className="sticky right-0 z-20 bg-[#0a1222] border-b border-cyan-900/40 border-l border-cyan-500/40 border-r border-slate-700 px-2 py-1 text-right font-mono text-slate-600 select-none"
            >
              —
            </td>
            <td className="border-b border-cyan-900/30 border-r border-slate-700 px-2 py-1 text-right font-mono text-slate-600 select-none">
              —
            </td>
            <td className="border-b border-cyan-900/30 px-2 py-1 text-right font-mono text-slate-600 select-none">
              —
            </td>
            <td className="border-b border-cyan-900/30 px-2 py-1 text-right font-mono text-slate-600 select-none">
              —
            </td>
            <td className="border-b border-cyan-900/30 px-2 py-1 text-right font-mono text-slate-600 select-none">
              —
            </td>
          </tr>
        )
      })}
    </>
  )
}
