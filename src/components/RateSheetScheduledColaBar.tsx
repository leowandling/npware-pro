'use client'

import { useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import type { AnnualWageIncrease } from '@/lib/masterContracts'

export interface RateSheetScheduledColaBarProps {
  sheetKey: string
  parentTitle: string
  scheduledIncrease: AnnualWageIncrease
  appliedColaPct?: number | null
  hasPricedLevels: boolean
  canUndo: boolean
  onApplyCola: (colaPct: number, applyToShowCalls: boolean) => void
  onUndoCola: () => void
}

function formatSignedPct(val: number): string {
  const clean = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)))
  return val >= 0 ? `+${clean}%` : `${clean}%`
}

export function RateSheetScheduledColaBar(props: RateSheetScheduledColaBarProps) {
  const resetKey = `${props.sheetKey}|${props.scheduledIncrease.effective_date}|${props.scheduledIncrease.year_label}|${props.scheduledIncrease.percent ?? 'cpi'}`
  return <RateSheetScheduledColaBarInner key={resetKey} {...props} />
}

function RateSheetScheduledColaBarInner({
  parentTitle,
  scheduledIncrease,
  appliedColaPct = null,
  hasPricedLevels,
  canUndo,
  onApplyCola,
  onUndoCola,
}: RateSheetScheduledColaBarProps) {
  const scheduledPct = scheduledIncrease.percent
  const [colaInput, setColaInput] = useState<string>(() => {
    if (appliedColaPct != null && Number.isFinite(Number(appliedColaPct))) {
      return String(appliedColaPct)
    }
    return scheduledPct != null ? String(scheduledPct) : ''
  })
  const [applyToShowCalls, setApplyToShowCalls] = useState(true)

  const parsedInput = colaInput.trim() === '' ? Number.NaN : Number(colaInput)
  const hasValidInput = Number.isFinite(parsedInput)
  const isApplied = appliedColaPct != null && Number.isFinite(Number(appliedColaPct))
  const isMatchingApplied = isApplied && hasValidInput && Number(appliedColaPct) === parsedInput

  const cpiTag =
    scheduledIncrease.cpi_mode === 'CPI_PREVIOUS'
      ? 'CPI Previous'
      : scheduledIncrease.cpi_mode === 'CPI_LATEST'
        ? 'CPI Latest'
        : null

  const effectiveDisplay =
    scheduledIncrease.effective_date || scheduledIncrease.year_label || 'scheduled term'

  const bannerHeadline =
    scheduledPct != null
      ? `Matched Master CBA COLA: ${formatSignedPct(scheduledPct)} effective ${effectiveDisplay}`
      : `Matched Master CBA COLA: CPI (${cpiTag || 'Indexed'}) effective ${effectiveDisplay}`

  return (
    <div className="rounded-xl border-2 border-amber-400/80 bg-amber-950/45 px-3.5 py-2.5 text-xs space-y-2 shadow-md shadow-amber-950/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-400 px-2.5 py-1 text-xs font-extrabold text-slate-950">
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            <span>{bannerHeadline}</span>
          </span>
          <HelpBubble
            title="Matched Master CBA COLA Preview"
            align="left"
            text="Pulled automatically from the linked Master CBA's Annual Wage / COLA Schedule matching this rate sheet's effective dates. Adjust the percentage if needed, then click Apply to preview the bumped Level 1–30 wages before saving."
          />
          {cpiTag && (
            <span className="rounded border border-cyan-500/50 bg-cyan-950 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
              {cpiTag}
            </span>
          )}
          <span className="text-[11px] text-slate-200">
            from <strong className="text-cyan-200">{parentTitle}</strong>
          </span>
          {isApplied && (
            <span className="rounded-full border border-emerald-400/70 bg-emerald-950 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              Applied {formatSignedPct(Number(appliedColaPct))} to Levels 1&ndash;30
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 font-semibold text-amber-100">
            <span>COLA %:</span>
            <input
              type="number"
              step="0.1"
              aria-label="Scheduled CBA COLA percentage"
              value={colaInput}
              onChange={(e) => setColaInput(e.target.value)}
              placeholder={scheduledPct != null ? String(scheduledPct) : '0.0'}
              className="w-20 rounded border border-amber-500/60 bg-slate-950 px-2 py-1 font-mono text-xs font-bold text-amber-200 focus:border-cyan-400 focus:outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1 text-[11px] text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToShowCalls}
              onChange={(e) => setApplyToShowCalls(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Show Calls</span>
          </label>

          <button
            type="button"
            disabled={!hasPricedLevels || !hasValidInput || parsedInput === 0}
            onClick={() => {
              if (!hasValidInput) return
              onApplyCola(parsedInput, applyToShowCalls)
            }}
            title={
              !hasPricedLevels
                ? 'Enter or parse Level 1–30 rates first to apply COLA'
                : 'Apply editable COLA bump across Levels 1–30 (all individual rates remain editable)'
            }
            className="rounded bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isApplied
              ? isMatchingApplied
                ? `Re-Apply ${formatSignedPct(parsedInput)}`
                : `Adjust to ${hasValidInput ? formatSignedPct(parsedInput) : 'COLA'}`
              : `Apply ${hasValidInput ? formatSignedPct(parsedInput) : 'COLA'} to Levels 1–30`}
          </button>

          {scheduledPct != null && hasValidInput && parsedInput !== scheduledPct && (
            <button
              type="button"
              onClick={() => setColaInput(String(scheduledPct))}
              className="rounded border border-cyan-500/50 bg-cyan-950/70 px-2 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900"
            >
              Reset to {formatSignedPct(scheduledPct)}
            </button>
          )}

          {canUndo && (
            <button
              type="button"
              onClick={() => {
                onUndoCola()
                if (scheduledPct != null) setColaInput(String(scheduledPct))
              }}
              className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
            >
              Undo COLA
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300/90">
        <span>
          {scheduledIncrease.notes ? (
            <>
              <strong className="text-amber-200/90">CBA Clause Note:</strong> {scheduledIncrease.notes}
            </>
          ) : (
            <>All Level 1&ndash;30 rates remain fully editable before saving.</>
          )}
        </span>
        {!hasPricedLevels && (
          <span className="font-semibold text-amber-300">
            Enter or parse Level 1&ndash;30 base/show rates first to apply COLA.
          </span>
        )}
      </div>
    </div>
  )
}
