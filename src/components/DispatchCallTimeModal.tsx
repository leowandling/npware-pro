'use client'
import { useState } from 'react'
import { AlertTriangle, Clock, X } from 'lucide-react'
import { toLocalDateKey, toLocalHHMM } from '@/lib/dispatchCandidates'

export interface CallTimeEditTarget {
  label: string
  callIds: string[]
  callStart: string
  callEnd?: string | null
  assignedCrewCount: number
}

interface DispatchCallTimeModalProps {
  target: CallTimeEditTarget | null
  defaultCallEndTime: string
  saving: boolean
  onClose: () => void
  onSave: (next: { date: string; startTime: string; endTime: string }) => Promise<void>
}

export function DispatchCallTimeModal({
  target,
  defaultCallEndTime,
  saving,
  onClose,
  onSave,
}: DispatchCallTimeModalProps) {
  const [date, setDate] = useState(() => toLocalDateKey(target?.callStart))
  const [startTime, setStartTime] = useState(() => toLocalHHMM(target?.callStart, '08:00'))
  const [endTime, setEndTime] = useState(() => toLocalHHMM(target?.callEnd, defaultCallEndTime))

  if (!target) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!date || !/^\d{1,2}:\d{2}$/.test(startTime.trim())) return
    await onSave({
      date,
      startTime: startTime.trim(),
      endTime: endTime.trim() || defaultCallEndTime,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-xl border border-cyan-500/50 bg-[#0B1220] p-4 text-xs text-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-2.5">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-cyan-300">
              <Clock className="h-4 w-4" />
              <span>Edit Call Time {target.callIds.length > 1 ? `(${target.callIds.length} Grouped Calls)` : ''}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">{target.label}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 p-1 text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-slate-300">Call Date *</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white [color-scheme:dark]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">Start (24h) *</span>
            <input
              type="text"
              required
              placeholder="08:00"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-amber-300"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300">End (Default {defaultCallEndTime})</span>
            <input
              type="text"
              placeholder={defaultCallEndTime}
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-200"
            />
          </label>
        </div>

        {target.assignedCrewCount > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong>Automatic Reconfirmation Queue:</strong> Saving a time/date change will automatically flag{' '}
              <strong>{target.assignedCrewCount}</strong> assigned crew member
              {target.assignedCrewCount === 1 ? '' : 's'} as <code>NEEDS_RECONFIRMATION</code> and queue them in the
              Batch Notify bar.
            </div>
          </div>
        )}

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
            disabled={saving}
            className="rounded bg-cyan-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            {saving ? 'Updating...' : 'Save Call Time'}
          </button>
        </div>
      </form>
    </div>
  )
}
