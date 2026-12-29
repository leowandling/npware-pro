'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { AlertCircle, Clock, Plus, Sparkles, Trash2, X, Zap } from 'lucide-react'
import { buildIsoFromDateAndTime } from '@/lib/dispatchCandidates'
import { enforceDefaultEndTime } from '@/lib/parserCore'
import { normalizeCompactTimeInput } from '@/lib/stewardTime'
import {
  appendOrIncrementRole,
  parseQuickCallLine,
  type DynamicPositionRef,
} from '@/lib/quickCallLineParser'
import { resolveCallLinePay, type RateEngineOverrideRef } from '@/lib/rateSheetRules'
import { gridCellProps } from '@/lib/tableNav'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface QuickCallSkill {
  id: string | number
  skill_name?: string | null
}

export interface QuickCallPosition extends DynamicPositionRef {
  id: string | number
  position_title?: string | null
  level_number?: number | null
  skill_id?: string | number | null
  aliases?: string[] | null
}

export interface QuickCallLevelRate {
  contract_id?: string | number | null
  level_number?: number | null
  base_pay_rate?: number | null
  show_call_rate?: number | null
}

export interface CallBuilderRow {
  skill_id: string
  position_id: string
  role_name?: string
  qty: number | string
  rate: string
  notes: string
  date?: string
  start_time?: string
  end_time?: string
  phase?: string
}

export interface QuickCallBuilderProps {
  id?: string
  showId?: string
  contractId?: string | number | null
  defaultDate?: string | null
  defaultCallEndTime?: string
  skills?: QuickCallSkill[]
  positions?: QuickCallPosition[]
  levelRates?: QuickCallLevelRate[]
  overrides?: RateEngineOverrideRef[]
  onClose?: () => void
  onCreated?: () => void
  onAddCalls?: (calls: any[]) => void
  isInline?: boolean
}

function getTodayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function QuickCallBuilder({
  id = 'fast-call-builder',
  showId,
  contractId,
  defaultDate,
  defaultCallEndTime = '23:59',
  skills = [],
  positions = [],
  levelRates = [],
  overrides = [],
  onClose,
  onCreated,
  onAddCalls,
  isInline = false,
}: QuickCallBuilderProps) {
  const effectiveDefaultEnd = /^\d{1,2}:\d{2}$/.test(defaultCallEndTime.trim())
    ? defaultCallEndTime.trim()
    : '23:59'
  const parseFlex = (raw: string, fallback: string) => {
    const res = normalizeCompactTimeInput(raw)
    return res.valid && res.normalized ? res.normalized : fallback
  }
const [callDate, setCallDate] = useState(defaultDate || '')
  const [startTime, setStartTime] = useState('08:00')
  const [endTime, setEndTime] = useState(effectiveDefaultEnd)
  const [phase, setPhase] = useState('LOAD_IN')
  const [shorthandText, setShorthandText] = useState('')
  const [unmatchedNotice, setUnmatchedNotice] = useState<string | null>(null)
  const [rows, setRows] = useState<CallBuilderRow[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (defaultDate) {
      setCallDate(defaultDate)
    } else {
      setCallDate((prev) => prev || getTodayLocalDate())
    }
  }, [defaultDate])

  useEffect(() => {
    if (effectiveDefaultEnd) {
      setEndTime((prev) => (prev === '23:59' || !prev ? effectiveDefaultEnd : prev))
    }
  }, [effectiveDefaultEnd])

  const shorthandInputRef = useRef<HTMLInputElement>(null)

  // Clean distinct active positions for quick chips
  const activeChips = useMemo(() => {
    const seen = new Set<string>()
    return positions
      .filter((p) => {
        const title = (p.position_title || '').trim()
        if (!title || seen.has(title.toLowerCase())) return false
        seen.add(title.toLowerCase())
        return true
      })
      .slice(0, 16)
  }, [positions])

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
      roleName: pos?.position_title || '',
      lvl: pay.levelNumber,
      rate: pay.basePayRate > 0 ? pay.basePayRate.toFixed(2) : '',
    }
  }

  function handleAddShorthandLines() {
    if (!shorthandText.trim()) return

    const parsed = parseQuickCallLine(shorthandText, positions, {
      rateSheetId: contractId,
      levelRates,
      overrides,
    })

    const newRows: CallBuilderRow[] = []
    const effectiveDate = callDate || getTodayLocalDate()

    // 1. Process matched positions
    for (const m of parsed.matched) {
      const meta = resolveRowMeta(m.skill_id ? String(m.skill_id) : '', String(m.position_id))
      newRows.push({
        skill_id: meta.skillId,
        position_id: String(m.position_id),
        role_name: m.role_name,
        qty: m.headcount,
        rate: m.base_pay_rate != null ? m.base_pay_rate.toFixed(2) : meta.rate,
        notes: '',
        date: effectiveDate,
        start_time: startTime,
        end_time: endTime,
        phase,
      })
    }

    // 2. Handle unmatched tokens with a manual line and user warning
    if (parsed.unmatched.length > 0) {
      for (const u of parsed.unmatched) {
        newRows.push({
          skill_id: '',
          position_id: '',
          role_name: u.token,
          qty: u.headcount,
          rate: '',
          notes: u.token,
          date: effectiveDate,
          start_time: startTime,
          end_time: endTime,
          phase,
        })
      }

      const roleList = parsed.unmatched.map((u) => `"${u.token}" (qty ${u.headcount})`).join(', ')
      setUnmatchedNotice(
        `Could not match ${roleList} to a configured position. Manual rows were added below so you can assign their position or rate level.`
      )
    } else {
      setUnmatchedNotice(null)
    }

    if (newRows.length > 0) {
      setRows((prev) => [...prev, ...newRows])
      setShorthandText('')
    }
  }

  function handleChipClick(chipTitle?: string | null) {
    if (!chipTitle) return
    const next = appendOrIncrementRole(shorthandText, chipTitle, positions)
    setShorthandText(next)
    if (shorthandInputRef.current) {
      shorthandInputRef.current.focus()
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
          if (!next.role_name && res.roleName) next.role_name = res.roleName
          if (res.rate) next.rate = res.rate
        }
        return next
      })
    )
  }

  function addEmptyRow() {
    const effectiveDate = callDate || getTodayLocalDate()
    setRows((prev) => [
      ...prev,
      {
        skill_id: '',
        position_id: '',
        qty: 1,
        rate: '',
        notes: '',
        date: effectiveDate,
        start_time: startTime,
        end_time: endTime,
        phase,
      },
    ])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (rows.length === 0) return

    setSaving(true)
    const cleanStart = parseFlex(startTime, '08:00')
    const cleanEnd = enforceDefaultEndTime(cleanStart, endTime.trim() ? parseFlex(endTime, effectiveDefaultEnd) : effectiveDefaultEnd, effectiveDefaultEnd)
    const effectiveDate = callDate || getTodayLocalDate()

    // Mode A: onAddCalls prop (used in jobs/new draft intake)
    if (onAddCalls) {
      const draftCalls = rows
        .filter((r) => (r.position_id || r.skill_id || r.role_name) && Number(r.qty) > 0)
        .map((r) => {
          const meta = resolveRowMeta(r.skill_id, r.position_id)
          return {
            date: r.date || effectiveDate,
            start_time: r.start_time ? parseFlex(r.start_time, cleanStart) : cleanStart,
            end_time: r.end_time ? parseFlex(r.end_time, cleanEnd) : cleanEnd,
            phase: r.phase || phase,
            role_name: r.role_name || meta.roleName || 'Crew',
            qty: Number(r.qty) || 1,
            notes: r.notes.trim(),
            position_id: meta.posId || '',
            skill_id: meta.skillId || '',
            silo: 'Main Call',
          }
        })

      onAddCalls(draftCalls)
      setRows([])
      setSaving(false)
      if (onClose) onClose()
      return
    }

    // Mode B: showId provided (direct Supabase database insertion in dispatch)
    if (showId) {
      const { callStartIso, callEndIso } = buildIsoFromDateAndTime(
        effectiveDate,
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
            call_phase: r.phase || phase,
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
      if (onCreated) onCreated()
    }
  }

  const totalHeadcount = rows.reduce((s, r) => s + (Number(r.qty) || 0), 0)

  return (
    <div
      id={id || 'fast-call-builder'}
      className={`space-y-3 rounded-xl border border-emerald-500/50 bg-[#0F172A] p-4 text-xs text-white shadow-xl ${
        isInline ? 'mt-3' : ''
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-emerald-300">
              Fast Manual Call Builder &amp; Shorthand Entry
            </h3>
            <p className="text-[11px] text-slate-400">
              End time defaults to{' '}
              <span className="font-mono font-bold text-amber-300">{effectiveDefaultEnd}</span> to prevent
              same-day double bookings unless explicitly specified.
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* 1-Line "Fast Call Entry" Bar */}
      <div className="rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 space-y-2.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 items-end">
          {/* Call Date */}
          <label className="space-y-1 lg:col-span-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Call Date
            </span>
            <input
              type="date"
              required
              value={callDate}
              onChange={(e) => setCallDate(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-emerald-400 focus:outline-none"
            />
          </label>

          {/* Start Time */}
          <label className="space-y-1 lg:col-span-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Start
            </span>
            <input
              type="text"
              required
              placeholder="08:00"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              onBlur={(e) => setStartTime(parseFlex(e.target.value, '08:00'))}
              className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
            />
          </label>

          {/* End Time */}
          <label className="space-y-1 lg:col-span-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              End ({effectiveDefaultEnd})
            </span>
            <input
              type="text"
              placeholder={effectiveDefaultEnd}
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              onBlur={(e) =>
                setEndTime(enforceDefaultEndTime(parseFlex(startTime, '08:00'), e.target.value.trim() ? parseFlex(e.target.value, effectiveDefaultEnd) : '', effectiveDefaultEnd))
              }
              className="w-full rounded border border-amber-500/50 bg-slate-800 px-2 py-1.5 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none"
            />
          </label>

          {/* Phase */}
          <label className="space-y-1 lg:col-span-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Phase
            </span>
            <select
              value={phase}
              onChange={(e) => setPhase(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-white [color-scheme:dark] focus:border-emerald-400 focus:outline-none"
            >
              <option value="LOAD_IN">Load-In</option>
              <option value="REHEARSAL">Rehearsal</option>
              <option value="SHOW">Show Call</option>
              <option value="STRIKE">Strike</option>
            </select>
          </label>

          {/* Shorthand Input */}
          <div className="space-y-1 lg:col-span-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-cyan-400" /> Shorthand Entry
            </span>
            <input
              ref={shorthandInputRef}
              id="quick-call-shorthand-input"
              type="text"
              placeholder="e.g., 8 riggers, 24 hands, 8 loaders or 4 x Audio A1, 2 V1"
              value={shorthandText}
              onChange={(e) => setShorthandText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddShorthandLines()
                }
              }}
              className="w-full rounded border border-cyan-500/50 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Add Lines Button */}
          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={handleAddShorthandLines}
              disabled={!shorthandText.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 transition shadow"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Lines</span>
            </button>
          </div>
        </div>

        {/* Clickable Role Quick-Chips */}
        {activeChips.length > 0 && (
          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Quick Role Chips:
              </span>
              {activeChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleChipClick(chip.position_title)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-400 hover:bg-cyan-950/60 hover:text-cyan-200 transition"
                >
                  <span>{chip.position_title}</span>
                  {chip.level_number && (
                    <span className="text-[10px] font-mono text-cyan-400">L{chip.level_number}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Unmatched Warning Banner */}
      {unmatchedNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-950/60 p-2.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">{unmatchedNotice}</p>
          </div>
          <button
            type="button"
            onClick={() => setUnmatchedNotice(null)}
            className="text-amber-400 hover:text-amber-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Editable Call Rows Table */}
      {rows.length > 0 ? (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/60">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="p-2">Skill / Qualification</th>
                  <th className="p-2">Position &amp; Rate Level</th>
                  <th className="p-2 text-center w-16">Qty</th>
                  <th className="p-2 text-right w-24">$/hr</th>
                  <th className="p-2">Notes / Silo</th>
                  <th className="p-2 text-center w-12">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
                {rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/40">
                    <td className="p-2 font-sans">
                      <select
                        {...gridCellProps('qcb-call', idx, 0)}
                        value={r.skill_id}
                        onChange={(e) => updateRow(idx, { skill_id: e.target.value })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                      >
                        <option value="">Skill / Qualification...</option>
                        {skills.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.skill_name}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="p-2 font-sans">
                      <select
                        {...gridCellProps('qcb-call', idx, 1)}
                        value={r.position_id}
                        onChange={(e) => updateRow(idx, { position_id: e.target.value })}
                        className={`w-full rounded border bg-slate-900 px-2 py-1 text-xs text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none ${
                          !r.position_id
                            ? 'border-amber-500/80 text-amber-200'
                            : 'border-slate-700'
                        }`}
                      >
                        <option value="">Rate Level / Position...</option>
                        {positions.map((p) => (
                          <option key={p.id} value={p.id}>
                            Lvl {p.level_number || 1} • {p.position_title}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="p-2 text-center">
                      <input
                        {...gridCellProps('qcb-call', idx, 2)}
                        type="number"
                        min="1"
                        max="100"
                        value={r.qty}
                        onChange={(e) => updateRow(idx, { qty: e.target.value })}
                        className="w-16 rounded border border-slate-700 bg-slate-900 px-1 py-1 text-center font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                      />
                    </td>

                    <td className="p-2 text-right">
                      <input
                        {...gridCellProps('qcb-call', idx, 3)}
                        type="number"
                        step="0.01"
                        value={r.rate}
                        onChange={(e) => updateRow(idx, { rate: e.target.value })}
                        placeholder="0.00"
                        className="w-20 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-right font-mono text-emerald-300 focus:border-emerald-400 focus:outline-none"
                      />
                    </td>

                    <td className="p-2 font-sans">
                      <input
                        {...gridCellProps('qcb-call', idx, 4)}
                        type="text"
                        value={r.notes}
                        onChange={(e) => updateRow(idx, { notes: e.target.value })}
                        placeholder="Notes / instructions..."
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </td>

                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-rose-400 hover:bg-rose-950/80 hover:text-rose-200 transition"
                        title="Remove row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={addEmptyRow}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-slate-700 transition"
            >
              <Plus className="h-3 w-3" />
              <span>+ Add Blank Row</span>
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving || rows.length === 0}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 transition shadow"
            >
              {saving ? (
                'Processing...'
              ) : onAddCalls ? (
                `Apply ${totalHeadcount} Slots to Call Sheet`
              ) : (
                `Create ${totalHeadcount} Slots in Dispatch`
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-800 py-4 text-center text-slate-400">
          <p className="text-xs">
            Enter shorthand above (e.g., <span className="font-mono text-cyan-300">&ldquo;8 riggers, 24 hands, 8 loaders&rdquo;</span>) or click the role chips to quickly draft calls.
          </p>
        </div>
      )}
    </div>
  )
}
