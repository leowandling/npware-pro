'use client'

import { useEffect, useMemo, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import {
  findMatchingAnnualIncrease,
  normalizeAnnualIncreases,
  type AnnualWageIncrease,
  type ColaCpiMode,
} from '@/lib/masterContracts'
import { applyColaBump } from '@/lib/payrollMath'

export interface ClonedLevelRateRow {
  level_number: number
  level_name: string
  base_pay_rate: number
  show_call_rate: number
}

export interface CloneAnnualOptions {
  contractName: string
  startDate: string
  endDate: string
  colaPct: number
  cpiMode: ColaCpiMode
  applyToShowCalls: boolean
  applyToPositionOverrides: boolean
  deactivateSource: boolean
  levelRates: ClonedLevelRateRow[]
}

interface ParentMasterContractRef {
  id: string
  title: string
  annual_increases_json?: AnnualWageIncrease[] | null
}

export interface CloneSourceSheet {
  id?: string | number | null
  contract_name?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  parent_contract_id?: string | null
}

export interface CloneSourceLevel {
  level_number: number | string
  level_name?: string | null
  base_pay_rate?: number | string | null
  show_call_rate?: number | string | null
}

interface CloneAnnualColaModalProps {
  open: boolean
  sourceSheet: CloneSourceSheet | null
  sourceLevels: CloneSourceLevel[]
  sourceOverridesCount: number
  parentMasterContract?: ParentMasterContractRef | null
  busy?: boolean
  onClose: () => void
  onConfirm: (opts: CloneAnnualOptions) => Promise<void> | void
}

function addOneYear(dateStr?: string | null): string {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  d.setFullYear(d.getFullYear() + 1)
  return d.toISOString().slice(0, 10)
}

function suggestNextName(name?: string | null): string {
  const raw = String(name || 'Rate Sheet').trim()
  const bumped = raw.replace(/\b(20\d{2})\b/g, (yr) => String(Number(yr) + 1))
  return bumped !== raw ? bumped : `${raw} (NEXT YEAR)`
}

const QUICK_COLA_PRESETS = [0, 2, 2.5, 3, 3.5, 4, 5]

export function CloneAnnualColaModal(props: CloneAnnualColaModalProps) {
  if (!props.open || !props.sourceSheet) return null
  const modalKey = `${props.sourceSheet.id ?? 'new'}-${props.sourceSheet.contract_name ?? ''}-${props.parentMasterContract?.id ?? ''}`
  return <CloneAnnualColaModalInner key={modalKey} {...props} sourceSheet={props.sourceSheet} />
}

function CloneAnnualColaModalInner({
  sourceSheet,
  sourceLevels,
  sourceOverridesCount,
  parentMasterContract = null,
  busy = false,
  onClose,
  onConfirm,
}: Omit<CloneAnnualColaModalProps, 'sourceSheet'> & { sourceSheet: CloneSourceSheet }) {
  const parentIncreases = useMemo(
    () => normalizeAnnualIncreases(parentMasterContract?.annual_increases_json),
    [parentMasterContract?.annual_increases_json]
  )

  const [contractName, setContractName] = useState(() => suggestNextName(sourceSheet.contract_name))
  const [startDate, setStartDate] = useState(
    () => addOneYear(sourceSheet.contract_start_date) || new Date().toISOString().slice(0, 10)
  )
  const [endDate, setEndDate] = useState(
    () =>
      addOneYear(sourceSheet.contract_end_date) ||
      new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
  )
  const [colaPct, setColaPct] = useState<string>(() => {
    const initStart =
      addOneYear(sourceSheet.contract_start_date) || new Date().toISOString().slice(0, 10)
    const initialMatch = findMatchingAnnualIncrease(parentIncreases, initStart)
    return initialMatch?.percent != null ? String(initialMatch.percent) : '0'
  })
  const [cpiMode, setCpiMode] = useState<ColaCpiMode>(() => {
    const initStart =
      addOneYear(sourceSheet.contract_start_date) || new Date().toISOString().slice(0, 10)
    const initialMatch = findMatchingAnnualIncrease(parentIncreases, initStart)
    return initialMatch?.cpi_mode || 'FIXED'
  })
  const [colaManuallyEdited, setColaManuallyEdited] = useState(false)
  const [applyToShowCalls, setApplyToShowCalls] = useState(true)
  const [applyToPositionOverrides, setApplyToPositionOverrides] = useState(true)
  const [deactivateSource, setDeactivateSource] = useState(true)
  const [showAll30Levels, setShowAll30Levels] = useState(false)
  const [rateOverrides, setRateOverrides] = useState<
    Record<number, { base?: string; show?: string }>
  >({})

  const matchedCbaIncrease = useMemo(
    () => findMatchingAnnualIncrease(parentIncreases, startDate),
    [parentIncreases, startDate]
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const parsedCola = Number(colaPct || 0)
  const safeCola = Number.isFinite(parsedCola) ? parsedCola : 0

  const sourceLevelByNum = useMemo(() => {
    const map = new Map<number, CloneSourceLevel>()
    for (const r of sourceLevels || []) {
      map.set(Number(r.level_number), r)
    }
    return map
  }, [sourceLevels])

  const all30Rows = useMemo(() => {
    return Array.from({ length: 30 }, (_, idx) => idx + 1).map((lvl) => {
      const src = sourceLevelByNum.get(lvl)
      const oldBase = Number(src?.base_pay_rate || 0)
      const oldShow = Number(src?.show_call_rate || 0)
      const computedBase = applyColaBump(oldBase, safeCola)
      const computedShow = applyToShowCalls ? applyColaBump(oldShow, safeCola) : oldShow
      const manual = rateOverrides[lvl]
      const baseStr = manual?.base !== undefined ? manual.base : computedBase.toFixed(2)
      const showStr = manual?.show !== undefined ? manual.show : computedShow.toFixed(2)
      const finalBase = Number(baseStr || 0)
      const finalShow = Number(showStr || 0)
      const isActiveSource = oldBase > 0 || oldShow > 0 || Boolean(src)
      const isManuallyEdited = manual?.base !== undefined || manual?.show !== undefined

      return {
        level_number: lvl,
        level_name: String(src?.level_name || `Level ${lvl}`),
        oldBase,
        oldShow,
        computedBase,
        computedShow,
        baseStr,
        showStr,
        finalBase: Number.isFinite(finalBase) && finalBase >= 0 ? finalBase : 0,
        finalShow: Number.isFinite(finalShow) && finalShow >= 0 ? finalShow : 0,
        isActiveSource,
        isManuallyEdited,
      }
    })
  }, [sourceLevelByNum, safeCola, applyToShowCalls, rateOverrides])

  const visiblePreviewRows = useMemo(() => {
    if (showAll30Levels) return all30Rows
    const active = all30Rows.filter(
      (r) => r.oldBase > 0 || r.oldShow > 0 || r.isManuallyEdited || r.level_number <= 12
    )
    return active.length > 0 ? active : all30Rows.slice(0, 12)
  }, [all30Rows, showAll30Levels])

  const activeSourceCount = all30Rows.filter((r) => r.oldBase > 0 || r.oldShow > 0).length
  const manualEditCount = Object.keys(rateOverrides).length
  const isPrefilledFromCba = Boolean(
    matchedCbaIncrease &&
      matchedCbaIncrease.percent != null &&
      safeCola === Number(matchedCbaIncrease.percent)
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-xl border border-cyan-500/60 bg-[#0F172A] p-5 text-xs text-slate-100 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-cyan-300">Clone Annual Rate Sheet (+ Optional COLA %)</h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Source: <strong className="text-white">{sourceSheet.contract_name}</strong> ({activeSourceCount} priced levels, {sourceOverridesCount} position override{sourceOverridesCount === 1 ? '' : 's'})
              {parentMasterContract && (
                <>
                  {' '}
                  &bull; Parent CBA: <strong className="text-cyan-200">{parentMasterContract.title}</strong>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            &times;
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2 space-y-1">
            <span className="font-semibold text-slate-200">New Rate Sheet Name *</span>
            <input
              value={contractName}
              onChange={(e) => setContractName(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-200">New Effective Start Date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                const nextStart = e.target.value
                setStartDate(nextStart)
                if (!colaManuallyEdited) {
                  const nextMatch = findMatchingAnnualIncrease(parentIncreases, nextStart)
                  if (nextMatch) {
                    if (nextMatch.percent != null) setColaPct(String(nextMatch.percent))
                    if (nextMatch.cpi_mode) setCpiMode(nextMatch.cpi_mode)
                  }
                }
              }}
              className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-white [color-scheme:dark]"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-200">New Effective End Date</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-white [color-scheme:dark]"
            />
          </label>
        </div>

        {/* COLA Bump & Parent CBA Auto-Fill Section */}
        <div className="rounded-lg border border-amber-500/50 bg-amber-950/25 p-3 space-y-2.5">
          {matchedCbaIncrease && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-amber-400/80 bg-amber-950/70 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {matchedCbaIncrease.percent != null
                      ? `Matched Master CBA COLA: ${matchedCbaIncrease.percent >= 0 ? '+' : ''}${matchedCbaIncrease.percent}% effective ${matchedCbaIncrease.effective_date || matchedCbaIncrease.year_label || startDate}`
                      : `Matched Master CBA COLA: CPI effective ${matchedCbaIncrease.effective_date || matchedCbaIncrease.year_label || startDate}`}
                  </span>
                </span>
                <HelpBubble
                  title="Matched Master CBA COLA"
                  align="left"
                  text="This annual wage raise was matched automatically from the parent Master CBA's Annual Wage / COLA Schedule based on the New Effective Start Date above. You can still adjust the percentage or individual Level 1–30 dollar rates before cloning."
                />
                {matchedCbaIncrease.notes && (
                  <span className="text-[11px] text-amber-100/90">{matchedCbaIncrease.notes}</span>
                )}
              </div>
              {!isPrefilledFromCba && matchedCbaIncrease.percent != null && (
                <button
                  type="button"
                  onClick={() => {
                    setColaPct(String(matchedCbaIncrease.percent))
                    setCpiMode(matchedCbaIncrease.cpi_mode || 'FIXED')
                    setColaManuallyEdited(false)
                  }}
                  className="rounded border border-cyan-400/70 bg-cyan-950 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900"
                >
                  Apply +{matchedCbaIncrease.percent}% CBA Raise
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                <span>Annual COLA / Wage Bump %</span>
                <HelpBubble
                  title="Annual COLA / Wage Bump %"
                  align="left"
                  text="Enter the percentage wage raise for the new contract year. All Level 1–30 hourly and show call rates preview below and can be fine-tuned individually before cloning."
                />
              </span>
              {isPrefilledFromCba && (
                <span className="rounded-full border border-emerald-400/60 bg-emerald-950/80 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  Pre-filled from Master CBA
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {QUICK_COLA_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setColaPct(String(preset))
                    setColaManuallyEdited(true)
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${
                    safeCola === preset
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50'
                  }`}
                >
                  {preset === 0 ? '0% (Exact)' : `+${preset}%`}
                </button>
              ))}
            </div>
          </div>

          {matchedCbaIncrease?.notes && (
            <div className="rounded border border-cyan-500/30 bg-slate-950/70 px-2.5 py-1.5 text-[11px] text-cyan-100">
              <strong className="text-cyan-300">Parent CBA Schedule Note:</strong> {matchedCbaIncrease.notes}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 font-semibold text-white">
              <span>COLA %:</span>
              <input
                type="number"
                step="0.1"
                value={colaPct}
                onChange={(e) => {
                  setColaPct(e.target.value)
                  setColaManuallyEdited(true)
                }}
                className="w-24 rounded border border-amber-500/60 bg-slate-950 px-2.5 py-1 font-mono font-bold text-amber-200"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-300">CPI Index Mode:</span>
              <div className="flex rounded border border-slate-700 bg-slate-950 p-0.5">
                {(
                  [
                    { id: 'FIXED', label: 'Fixed %' },
                    { id: 'CPI_PREVIOUS', label: 'CPI Previous' },
                    { id: 'CPI_LATEST', label: 'CPI Latest' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCpiMode(m.id)}
                    className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${
                      cpiMode === m.id
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-0.5">
            <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyToShowCalls}
                onChange={(e) => setApplyToShowCalls(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Bump Show Call $ rates</span>
            </label>
            <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyToPositionOverrides}
                onChange={(e) => setApplyToPositionOverrides(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Bump Custom Hourly Overrides</span>
            </label>
          </div>
        </div>

        {/* Editable Levels 1-30 Rate Preview */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-300">
              Editable Levels 1&ndash;{showAll30Levels ? '30' : '12+'} Preview (
              {safeCola === 0 ? 'Exact Copy' : `${safeCola > 0 ? '+' : ''}${safeCola}% Applied`}
              {manualEditCount > 0 ? ` · ${manualEditCount} Manual Override${manualEditCount === 1 ? '' : 's'}` : ''})
            </div>
            <div className="flex items-center gap-2">
              {manualEditCount > 0 && (
                <button
                  type="button"
                  onClick={() => setRateOverrides({})}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-slate-800"
                >
                  Reset Edited Rates
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAll30Levels((v) => !v)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 hover:border-cyan-400/60"
              >
                {showAll30Levels ? 'Compact Levels' : 'Edit All Levels 1–30'}
              </button>
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto rounded border border-slate-800">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400">
                <tr>
                  <th className="p-2">Level</th>
                  <th className="p-2">Old Base $/hr</th>
                  <th className="p-2 text-emerald-300">New Base $/hr (Editable)</th>
                  <th className="p-2">Old Show $</th>
                  <th className="p-2 text-cyan-300">New Show $ (Editable)</th>
                  <th className="p-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950/60">
                {visiblePreviewRows.map((r) => (
                  <tr key={r.level_number} className={r.isManuallyEdited ? 'bg-amber-950/25' : ''}>
                    <td className="p-1.5 px-2 font-bold text-white">L{r.level_number}</td>
                    <td className="p-1.5 px-2 text-slate-400">${r.oldBase.toFixed(2)}</td>
                    <td className="p-1 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={r.baseStr}
                        onChange={(e) =>
                          setRateOverrides((prev) => ({
                            ...prev,
                            [r.level_number]: { ...prev[r.level_number], base: e.target.value },
                          }))
                        }
                        className="w-24 rounded border border-emerald-500/40 bg-slate-900 px-2 py-0.5 font-mono font-bold text-emerald-300 focus:border-cyan-400 focus:outline-none"
                      />
                    </td>
                    <td className="p-1.5 px-2 text-slate-400">${r.oldShow.toFixed(2)}</td>
                    <td className="p-1 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={r.showStr}
                        onChange={(e) =>
                          setRateOverrides((prev) => ({
                            ...prev,
                            [r.level_number]: { ...prev[r.level_number], show: e.target.value },
                          }))
                        }
                        className="w-24 rounded border border-cyan-500/40 bg-slate-900 px-2 py-0.5 font-mono font-bold text-cyan-200 focus:border-cyan-400 focus:outline-none"
                      />
                    </td>
                    <td className="p-1.5 px-2 text-right">
                      {r.isManuallyEdited ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRateOverrides((prev) => {
                              const next = { ...prev }
                              delete next[r.level_number]
                              return next
                            })
                          }
                          className="rounded border border-amber-400/50 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
                        >
                          Edited &times;
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500">Auto</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={deactivateSource}
            onChange={(e) => setDeactivateSource(e.target.checked)}
            className="accent-cyan-400"
          />
          <span>Mark source rate sheet ({sourceSheet.contract_name}) as Inactive after cloning</span>
        </label>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded border border-slate-700 bg-slate-900 px-3.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !contractName.trim()}
            onClick={() => {
              const levelRates: ClonedLevelRateRow[] = all30Rows
                .filter(
                  (r) =>
                    r.isActiveSource ||
                    r.finalBase > 0 ||
                    r.finalShow > 0 ||
                    r.isManuallyEdited
                )
                .map((r) => ({
                  level_number: r.level_number,
                  level_name: r.level_name,
                  base_pay_rate: r.finalBase,
                  show_call_rate: r.finalShow,
                }))

              void onConfirm({
                contractName: contractName.trim(),
                startDate,
                endDate,
                colaPct: safeCola,
                cpiMode,
                applyToShowCalls,
                applyToPositionOverrides,
                deactivateSource,
                levelRates,
              })
            }}
            className="rounded bg-cyan-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {busy ? 'Cloning...' : safeCola ? `Clone Annual (+${safeCola}% COLA)` : 'Clone Annual Sheet'}
          </button>
        </div>
      </div>
    </div>
  )
}
