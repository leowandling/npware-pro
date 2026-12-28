'use client'

import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export const PAYROLL_PIPELINE_STAGES = [
  { id: 'call_received', label: '1. Call Received' },
  { id: 'dispatched', label: '2. Dispatched' },
  { id: 'confirmed', label: '3. Confirmed' },
  { id: 'show_live', label: '4. Show Live' },
  { id: 'hours_submitted', label: '5. Hours In' },
  { id: 'steward_audited', label: '6. Audited' },
  { id: 'payroll_exported', label: '7. Payroll Sent' },
  { id: 'invoiced_closed', label: '8. Closed' },
] as const

export type PipelineStageId = (typeof PAYROLL_PIPELINE_STAGES)[number]['id']

interface ShowPipelineBarProps {
  showId: string
  stage?: string | null
  onStageChanged?: (nextStage: PipelineStageId) => void
}

export function ShowPipelineBar({ showId, stage, onStageChanged }: ShowPipelineBarProps) {
  const [busy, setBusy] = useState(false)
  const activeIdx = Math.max(
    0,
    PAYROLL_PIPELINE_STAGES.findIndex((s) => s.id === (stage || 'dispatched'))
  )

  async function selectStage(nextId: PipelineStageId) {
    if (busy || !showId) return
    setBusy(true)
    const { error } = await sb
      .from('shows')
      .update({ pipeline_stage: nextId })
      .eq('id', showId)
    setBusy(false)
    if (!error) onStageChanged?.(nextId)
  }

  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-slate-800/80 pt-2 text-[10px]">
      <span className="mr-1 font-bold uppercase tracking-wide text-slate-400">Pipeline:</span>
      {PAYROLL_PIPELINE_STAGES.map((s, idx) => {
        const isCurrent = idx === activeIdx
        const isPast = idx < activeIdx
        return (
          <button
            key={s.id}
            type="button"
            disabled={busy}
            onClick={() => void selectStage(s.id)}
            className={`rounded-full border px-2 py-0.5 font-semibold transition ${
              isCurrent
                ? 'border-cyan-400 bg-cyan-500 text-slate-950 font-black shadow-sm shadow-cyan-500/30'
                : isPast
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200'
            }`}
          >
            {s.label}
          </button>
        )
      })}
    </div>
  )
}
