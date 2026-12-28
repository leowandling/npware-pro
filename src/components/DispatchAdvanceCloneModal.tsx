'use client'
import { useState } from 'react'
import { Copy, X } from 'lucide-react'

interface DispatchAdvanceCloneModalProps {
  open: boolean
  days: string[]
  defaultSourceDay: string
  saving: boolean
  onClose: () => void
  onClone: (opts: {
    sourceDay: string
    targetDate: string
    includeCrew: boolean
  }) => Promise<void>
}

function addDaysIso(dayStr: string, delta: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) return new Date().toISOString().slice(0, 10)
  const d = new Date(`${dayStr}T12:00:00`)
  d.setDate(d.getDate() + delta)
  return d.toLocaleDateString('en-CA')
}

export function DispatchAdvanceCloneModal({
  open,
  days,
  defaultSourceDay,
  saving,
  onClose,
  onClone,
}: DispatchAdvanceCloneModalProps) {
  const initialSource = defaultSourceDay || days[0] || ''
  const [sourceDay, setSourceDay] = useState(initialSource)
  const [targetDate, setTargetDate] = useState(() => addDaysIso(initialSource, 1))
  const [includeCrew, setIncludeCrew] = useState(false)

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sourceDay || !targetDate) return
    await onClone({ sourceDay, targetDate, includeCrew })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-xl border border-indigo-500/50 bg-[#0B1220] p-4 text-xs text-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-2.5">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-indigo-300">
              <Copy className="h-4 w-4" />
              <span>Advance Clone Day</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Clone all labor calls from a show day onto any target date, optionally copying assigned crew as offered.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 p-1 text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-slate-300">Source Show Day *</span>
            <select
              required
              value={sourceDay}
              onChange={(e) => {
                const nextSrc = e.target.value
                setSourceDay(nextSrc)
                setTargetDate(addDaysIso(nextSrc, 1))
              }}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
            >
              {days.map((d, idx) => (
                <option key={d} value={d}>
                  Day {idx + 1} • {d}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">Target Clone Date *</span>
            <input
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-cyan-200 [color-scheme:dark]"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 7].map((offset) => (
            <button
              key={offset}
              type="button"
              onClick={() => setTargetDate(addDaysIso(sourceDay, offset))}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-indigo-400 hover:text-indigo-200"
            >
              +{offset} day{offset === 1 ? '' : 's'}
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-800 bg-slate-900/80 px-3 py-2 text-slate-200">
          <input
            type="checkbox"
            checked={includeCrew}
            onChange={(e) => setIncludeCrew(e.target.checked)}
          />
          <span>
            Carry over currently assigned crew as <strong className="text-amber-300">OFFERED</strong> on the cloned day
          </span>
        </label>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 px-3 py-1.5 font-semibold text-slate-300 hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !sourceDay || !targetDate}
            className="rounded bg-indigo-600 px-4 py-1.5 font-bold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            {saving ? 'Cloning...' : 'Clone Calls'}
          </button>
        </div>
      </form>
    </div>
  )
}
