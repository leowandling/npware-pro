'use client'
import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { buildIsoFromDateAndTime } from '@/lib/dispatchCandidates'
import { enforceDefaultEndTime } from '@/lib/parserCore'
import { resolveCallLinePay, type RateEngineOverrideRef } from '@/lib/rateSheetRules'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface QuickCallSkill {
  id: string | number
  skill_name?: string | null
}

interface QuickCallPosition {
  id: string | number
  position_title?: string | null
  level_number?: number | null
  skill_id?: string | number | null
}

interface QuickCallLevelRate {
  contract_id?: string | number | null
  level_number?: number | null
  base_pay_rate?: number | null
  show_call_rate?: number | null
}

interface CallBuilderRow {
  skill_id: string
  position_id: string
  qty: number | string
  rate: string
  notes: string
}

export interface QuickCallBuilderProps {
  showId: string
  contractId?: string | number | null
  defaultDate?: string | null
  defaultCallEndTime?: string
  skills: QuickCallSkill[]
  positions?: QuickCallPosition[]
  levelRates?: QuickCallLevelRate[]
  overrides?: RateEngineOverrideRef[]
  onClose: () => void
  onCreated: () => void
}

export function QuickCallBuilder({
  showId,
  contractId,
  defaultDate,
  defaultCallEndTime = '23:59',
  skills,
  positions = [],
  levelRates = [],
  overrides = [],
  onClose,
  onCreated,
}: QuickCallBuilderProps) {
  const effectiveDefaultEnd = /^\d{1,2}:\d{2}$/.test(defaultCallEndTime.trim())
    ? defaultCallEndTime.trim()
    : '23:59'
  const [callDate, setCallDate] = useState(defaultDate || new Date().toISOString().slice(0, 10))
  const [startTime, setStartTime] = useState('08:00')
  const [endTime, setEndTime] = useState(effectiveDefaultEnd)
  const [phase, setPhase] = useState('LOAD_IN')
  const [rows, setRows] = useState<CallBuilderRow[]>([
    { skill_id: '', position_id: '', qty: 1, rate: '', notes: '' },
  ])
  const [saving, setSaving] = useState(false)

  function resolveRowMeta(skillId: string, posId: string) {
    const pos =
      positions.find((p) => String(p.id) === String(posId)) ||
      positions.find((p) => skillId && p.skill_id != null && String(p.skill_id) === String(skillId)) ||
      positions.find(
        (p) =>
          (p.position_title || '').trim().toLowerCase() ===
          (skills.find((s) => String(s.id) === String(skillId))?.skill_name || '').trim().toLowerCase()
      )
    const matchedSkillId =
      skillId ||
      (pos?.skill_id != null ? String(pos.skill_id) : '') ||
      String(
        skills.find(
          (s) =>
            (s.skill_name || '').trim().toLowerCase() ===
            (pos?.position_title || '').trim().toLowerCase()
        )?.id || ''
      )
    const ovr = pos
      ? overrides.find((o) => Number(o.position_id) === Number(pos.id)) || null
      : null
    const pay = resolveCallLinePay({
      position: pos || null,
      override: ovr,
      levelRates,
      rateSheetId: contractId ?? null,
    })
    return {
      posId: pos ? String(pos.id) : posId,
      skillId: matchedSkillId,
      lvl: pay.levelNumber,
      rate: pay.basePayRate > 0 ? pay.basePayRate.toFixed(2) : '',
    }
  }

  function updateRow(idx: number, patch: Partial<CallBuilderRow>) {
    setRows(
      rows.map((r, i) => {
        if (i !== idx) return r
        const next = { ...r, ...patch }
        if (patch.skill_id !== undefined || patch.position_id !== undefined) {
          const res = resolveRowMeta(next.skill_id, next.position_id)
          if (!patch.position_id && res.posId) next.position_id = res.posId
          if (!patch.skill_id && res.skillId) next.skill_id = res.skillId
          if (res.rate) next.rate = res.rate
        }
        return next
      })
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const cleanEnd = enforceDefaultEndTime(startTime, endTime.trim() || effectiveDefaultEnd, effectiveDefaultEnd)
    const { callStartIso, callEndIso } = buildIsoFromDateAndTime(
      callDate,
      startTime,
      cleanEnd,
      effectiveDefaultEnd
    )

    const payload = rows
      .filter((r) => (r.skill_id || r.position_id) && Number(r.qty) > 0)
      .map((r) => {
        const meta = resolveRowMeta(r.skill_id, r.position_id)
        return {
          show_id: showId,
          rate_sheet_id: contractId ? String(contractId) : null,
          position_id: meta.posId ? Number(meta.posId) : null,
          required_skill_id: meta.skillId ? Number(meta.skillId) : null,
          resolved_level: meta.lvl || null,
          call_phase: phase,
          call_start: callStartIso,
          call_end: callEndIso,
          headcount_needed: Number(r.qty),
          base_pay_rate: r.rate ? Number(r.rate) : null,
          call_instructions: r.notes.trim() || null,
          dispatch_status: 'published',
          current_wave_number: 1,
        }
      })
    if (payload.length > 0) {
      const { error } = await supabase.from('labor_calls').insert(payload)
      if (error) {
        alert('Create call error: ' + error.message)
        setSaving(false)
        return
      }
    }
    setSaving(false)
    onCreated()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-emerald-500/50 bg-[#0F172A] p-4 text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-emerald-300">+ Quick Multi-Line Call Builder (Contract Level Rates)</h3>
          <p className="text-[11px] text-slate-400">
            End time defaults to <span className="font-mono font-bold text-amber-300">{effectiveDefaultEnd}</span> to prevent same-day double-bookings unless explicitly overridden.
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">✕ Close</button>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <label className="space-y-0.5">
          <span className="text-[10px] font-semibold text-slate-400">Call Date</span>
          <input type="date" required value={callDate} onChange={(e) => setCallDate(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white [color-scheme:dark]" />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] font-semibold text-slate-400">Start Time (24h)</span>
          <input type="text" required placeholder="08:00" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-white" />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] font-semibold text-amber-300">End Time (default {effectiveDefaultEnd})</span>
          <input
            type="text"
            placeholder={effectiveDefaultEnd}
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            onBlur={(e) => setEndTime(enforceDefaultEndTime(startTime, e.target.value, effectiveDefaultEnd))}
            className="w-full rounded border border-amber-500/50 bg-slate-900 px-2 py-1.5 font-mono text-amber-200"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] font-semibold text-slate-400">Phase</span>
          <select value={phase} onChange={(e) => setPhase(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white [color-scheme:dark]">
            <option value="LOAD_IN">Load-In</option><option value="REHEARSAL">Rehearsal</option><option value="SHOW">Show Call</option><option value="STRIKE">Strike</option>
          </select>
        </label>
      </div>
      <div className="space-y-2">
        {rows.map((r, idx) => (
          <div key={idx} className="grid grid-cols-12 gap-2">
            <select required value={r.skill_id} onChange={(e) => updateRow(idx, { skill_id: e.target.value })} className="col-span-4 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white [color-scheme:dark]">
              <option value="">Skill / Qualification...</option>
              {skills.map((s) => <option key={s.id} value={s.id}>{s.skill_name}</option>)}
            </select>
            <select value={r.position_id} onChange={(e) => updateRow(idx, { position_id: e.target.value })} className="col-span-3 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-cyan-200 [color-scheme:dark]">
              <option value="">Rate Level / Position...</option>
              {positions.map((p) => <option key={p.id} value={p.id}>Lvl {p.level_number} • {p.position_title}</option>)}
            </select>
            <input type="number" min="1" max="100" value={r.qty} onChange={(e) => updateRow(idx, { qty: e.target.value })} placeholder="Qty" className="col-span-1 rounded border border-slate-700 bg-slate-900 px-1 py-1.5 text-center font-bold text-amber-300" />
            <input type="number" step="0.01" value={r.rate} onChange={(e) => updateRow(idx, { rate: e.target.value })} placeholder="$/hr" className="col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-emerald-300" />
            <input value={r.notes} onChange={(e) => updateRow(idx, { notes: e.target.value })} placeholder="Notes" className="col-span-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white" />
            <button type="button" onClick={() => setRows(rows.filter((_, i) => i !== idx))} disabled={rows.length === 1} className="col-span-1 rounded bg-slate-800 text-rose-400 disabled:opacity-30">✕</button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between pt-1">
        <button type="button" onClick={() => setRows([...rows, { skill_id: '', position_id: '', qty: 1, rate: '', notes: '' }])} className="rounded bg-slate-800 px-3 py-1.5 font-semibold text-cyan-300">+ Add Line</button>
        <button type="submit" disabled={saving} className="rounded bg-emerald-500 px-4 py-1.5 font-bold text-slate-950">{saving ? 'Creating...' : `Create ${rows.reduce((a, b) => a + (Number(b.qty) || 0), 0)} Slots`}</button>
      </div>
    </form>
  )
}
