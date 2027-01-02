'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import {
  buildAbiBatchCsv,
  type AbiQuickEntryRow,
  type PayrollPeriodBlock,
} from '@/lib/abiQuickEntry'
import { gridCellProps, handleTableArrowKey } from '@/lib/tableNav'

interface AbiQuickEntryViewProps {
  show: { id: string; job_number?: string | null; project_name?: string | null }
  employerName?: string | null
  activePeriod: PayrollPeriodBlock | null
  rows: AbiQuickEntryRow[]
  onOpenTechHistory?: (employeeId: string) => void
  onWarnBeforeExport?: () => boolean | Promise<boolean>
}

const ABI_CHECKED_EVENT = 'npware-abi-checked-change'

function readCheckedRaw(storageKey: string): string {
  if (typeof window === 'undefined') return '[]'
  try {
    return window.localStorage.getItem(storageKey) || '[]'
  } catch {
    return '[]'
  }
}

export default function AbiQuickEntryView({
  show,
  employerName,
  activePeriod,
  rows,
  onOpenTechHistory,
  onWarnBeforeExport,
}: AbiQuickEntryViewProps) {
  const storageKey = `np_abi_done_${show.id}_${activePeriod ? `p${activePeriod.id}` : 'all'}`
  const checkedRaw = useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('storage', onStoreChange)
      window.addEventListener(ABI_CHECKED_EVENT, onStoreChange)
      return () => {
        window.removeEventListener('storage', onStoreChange)
        window.removeEventListener(ABI_CHECKED_EVENT, onStoreChange)
      }
    },
    () => readCheckedRaw(storageKey),
    () => '[]'
  )
  const checkedIds = useMemo(() => {
    try {
      const parsed = JSON.parse(checkedRaw)
      if (Array.isArray(parsed)) return new Set(parsed.map(String))
    } catch {}
    return new Set<string>()
  }, [checkedRaw])
  const [hideEntered, setHideEntered] = useState(false)
  const [search, setSearch] = useState('')

  const persistChecked = (next: Set<string>) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(Array.from(next)))
      window.dispatchEvent(new Event(ABI_CHECKED_EVENT))
    } catch {}
  }

  const toggleChecked = (empId: string) => {
    const next = new Set(checkedIds)
    if (next.has(empId)) next.delete(empId)
    else next.add(empId)
    persistChecked(next)
  }

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (hideEntered && checkedIds.has(r.employeeId)) return false
      if (!q) return true
      return (
        r.displayName.toLowerCase().includes(q) ||
        r.senNumber.toLowerCase().includes(q) ||
        r.maskedSsn.toLowerCase().includes(q) ||
        r.positionsLabel.toLowerCase().includes(q)
      )
    })
  }, [rows, hideEntered, checkedIds, search])

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          st: acc.st + r.stHours,
          ot: acc.ot + r.otHours,
          dt: acc.dt + r.dtHours,
          hdr: acc.hdr + r.hdrHours,
          mp: acc.mp + r.mpHours,
          sho: acc.sho + r.showCalls,
          sub: acc.sub + r.subTotal,
          vac: acc.vac + r.vac,
          gross: acc.gross + r.gross,
          flex: acc.flex + r.flex,
          ret: acc.ret + r.ret401k,
          dues: acc.dues + r.dues,
        }),
        { st: 0, ot: 0, dt: 0, hdr: 0, mp: 0, sho: 0, sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, dues: 0 }
      ),
    [rows]
  )

  const enteredCount = rows.filter((r) => checkedIds.has(r.employeeId)).length

  async function handleExportAbiCsv() {
    if (onWarnBeforeExport && !(await onWarnBeforeExport())) return
    const csv = buildAbiBatchCsv({
      show,
      employerName,
      activePeriod,
      rows,
    })
    const suffix = activePeriod ? `_P${activePeriod.id}` : ''
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ABI_Batch_${show.job_number || show.id}${suffix}.csv`
    a.click()
  }

  return (
    <div className="min-w-0 max-w-full rounded-lg border border-cyan-500/40 bg-[#0F172A] shadow-xl">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-cyan-300">
            A&ndash;Z ABI Quick-Entry ({rows.length} Employee{rows.length === 1 ? '' : 's'})
          </h2>
          {activePeriod ? (
            <span className="rounded border border-cyan-400/60 bg-cyan-950/70 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
              Payroll {activePeriod.id}
              {activePeriod.start || activePeriod.end
                ? `: ${activePeriod.start || '...'} → ${activePeriod.end || '...'}`
                : ''}
              {activePeriod.event_id ? ` · ABI ID: ${activePeriod.event_id}` : ''}
            </span>
          ) : (
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300">
              All Dates (Single-Period Show)
            </span>
          )}
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${
              rows.length > 0 && enteredCount === rows.length
                ? 'border-emerald-500/60 bg-emerald-950/70 text-emerald-300'
                : 'border-amber-500/40 bg-amber-950/50 text-amber-200'
            }`}
          >
            {enteredCount} / {rows.length} Entered
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter A–Z crew, Sen#, L4..."
            className="w-48 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={hideEntered}
              onChange={(e) => setHideEntered(e.target.checked)}
            />
            <span>Hide Entered</span>
          </label>
          {enteredCount > 0 && (
            <button
              type="button"
              onClick={() => persistChecked(new Set())}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700"
            >
              Reset Checks
            </button>
          )}
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportAbiCsv}
            className="rounded bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            1-Click ABI Batch CSV
          </button>
        </div>
      </div>

      {/* Keyboard Tip */}
      <div className="border-b border-slate-800/80 bg-slate-950/60 px-3.5 py-1.5 text-[11px] text-slate-400">
        Sorted strictly A&ndash;Z by <strong className="text-slate-200">Last Name, First Name</strong>.
        Press <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-cyan-200">Space</kbd> to
        mark a row entered into ABI and <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-cyan-200">&darr;</kbd> /{' '}
        <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-cyan-200">Enter</kbd> to jump down row-by-row.
        SSNs are locked to L4 mask (<span className="font-mono text-slate-300">***-**-1234</span>).
      </div>

      {/* A-Z Table */}
      <div className="w-full max-w-full overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-900 text-[11px] uppercase text-slate-400">
            <tr>
              <th className="w-12 border-b border-slate-700 px-2 py-2 text-center">ABI</th>
              <th className="border-b border-slate-700 px-2.5 py-2">Employee (A&ndash;Z)</th>
              <th className="border-b border-slate-700 px-2 py-2">L4 SSN</th>
              <th className="border-b border-slate-700 px-2 py-2 text-cyan-300">Event / ABI ID</th>
              <th className="border-b border-slate-700 px-2 py-2">Position / Rate</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">ST</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">OT</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">DT</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right text-amber-300">HDR</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right text-rose-300">MP</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right text-emerald-300">Sho#</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right font-bold text-emerald-300">SubTot</th>
              <th className="border-b border-slate-700 bg-[#0d2d44] px-2 py-2 text-right font-extrabold text-cyan-200">Vac</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right font-bold text-amber-300">Gross</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">Flex</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">401k</th>
              <th className="border-b border-slate-700 px-2 py-2 text-right">Dues</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={17} className="px-4 py-8 text-center text-slate-400">
                  {rows.length === 0
                    ? 'No assigned employees found in the active payroll period.'
                    : 'All matching employees are hidden or marked entered.'}
                </td>
              </tr>
            ) : (
              visibleRows.map((r, idx) => {
                const done = checkedIds.has(r.employeeId)
                const navProps = gridCellProps('abi-chk', idx, 0)
                return (
                  <tr
                    key={r.employeeId}
                    className={
                      done
                        ? 'bg-[#0c261f] text-slate-300 opacity-65 hover:opacity-100'
                        : idx % 2 === 1
                          ? 'bg-[#131d31] hover:bg-slate-800/80'
                          : 'bg-[#0F172A] hover:bg-slate-800/80'
                    }
                  >
                    <td className="px-2 py-1.5 text-center">
                      <input
                        {...navProps}
                        type="checkbox"
                        checked={done}
                        onChange={() => toggleChecked(r.employeeId)}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') {
                            ev.preventDefault()
                            const nextEl = document.getElementById(`abi-chk-${idx + 1}-0`) as HTMLInputElement | null
                            if (nextEl) nextEl.focus()
                            return
                          }
                          handleTableArrowKey(ev, 'abi-chk', idx, 0)
                        }}
                        aria-label={`Mark ${r.displayName} entered in ABI`}
                        className="h-4 w-4 cursor-pointer accent-emerald-400 focus:ring-2 focus:ring-cyan-400"
                      />
                    </td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenTechHistory?.(r.employeeId)}
                        className="font-bold text-white underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-300"
                      >
                        {r.displayName}
                      </button>
                      {r.senNumber && (
                        <span className="ml-1.5 font-mono text-[10px] text-amber-400">
                          #{r.senNumber}
                        </span>
                      )}
                      {r.shiftCount > 1 && (
                        <span className="ml-1.5 rounded bg-slate-800 px-1 py-0.2 font-mono text-[10px] text-slate-300">
                          {r.shiftCount}d
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 font-mono whitespace-nowrap text-slate-300">
                      {r.maskedSsn}
                    </td>
                    <td className="px-2 py-1.5 font-mono whitespace-nowrap text-cyan-200">
                      {r.eventAbiId || <span className="text-slate-600">—</span>}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <span className="text-cyan-200">{r.positionsLabel}</span>{' '}
                      <span className="font-mono text-[11px] text-emerald-300">{r.rateLabel}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">{r.stHours}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{r.otHours}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{r.dtHours}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-amber-200">{r.hdrHours}</td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {r.mpHours > 0 ? (
                        <span className="rounded bg-rose-950/90 border border-rose-500/60 px-1.5 py-0.5 font-bold text-rose-200">
                          {r.mpHours}
                        </span>
                      ) : (
                        <span className="text-slate-500">0</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-emerald-200">{r.showCalls}</td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold text-emerald-300">
                      ${r.subTotal.toFixed(2)}
                    </td>
                    <td className="bg-[#0b2538] px-2 py-1.5 text-right font-mono font-extrabold text-cyan-200">
                      ${r.vac.toFixed(2)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold text-amber-300">
                      ${r.gross.toFixed(2)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">${r.flex.toFixed(2)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">${r.ret401k.toFixed(2)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">${r.dues.toFixed(2)}</td>
                  </tr>
                )
              })
            )}
          </tbody>
          <tfoot className="bg-slate-900 font-mono font-bold text-emerald-300">
            <tr>
              <td colSpan={5} className="border-t border-slate-700 px-2.5 py-2 text-right text-slate-300">
                PERIOD TOTALS ({rows.length} crew):
              </td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-white">{totals.st.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-white">{totals.ot.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-white">{totals.dt.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-amber-200">{totals.hdr.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-rose-300">{totals.mp.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-emerald-200">{totals.sho.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right">${totals.sub.toFixed(2)}</td>
              <td className="border-t border-slate-700 bg-[#0b2538] px-2 py-2 text-right font-extrabold text-cyan-200">
                ${totals.vac.toFixed(2)}
              </td>
              <td className="border-t border-slate-700 px-2 py-2 text-right text-amber-300">
                ${totals.gross.toFixed(2)}
              </td>
              <td className="border-t border-slate-700 px-2 py-2 text-right">${totals.flex.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right">${totals.ret.toFixed(2)}</td>
              <td className="border-t border-slate-700 px-2 py-2 text-right">${totals.dues.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
