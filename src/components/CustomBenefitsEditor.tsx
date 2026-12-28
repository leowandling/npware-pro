'use client'

import { useState } from 'react'
import type { CustomBenefitCalcMode, CustomBenefitDefinition } from '@/lib/payrollMath'

const CALC_MODE_LABELS: Record<CustomBenefitCalcMode, string> = {
  pct_gross: '% of Gross',
  pct_st: '% of Straight-Time',
  flat_per_hr: 'Flat $/Hr',
  flat_per_call: 'Flat $/Call',
}

interface CustomBenefitsEditorProps {
  title?: string
  subtitle?: string
  benefits: CustomBenefitDefinition[]
  globalDefaults?: CustomBenefitDefinition[]
  onChange: (next: CustomBenefitDefinition[]) => void
}

export function CustomBenefitsEditor({
  title = 'Custom Benefit Funds',
  subtitle = 'Configure additional funds (% Gross, % Straight-Time, Flat $/Hr, or Flat $/Call) with taxable flags.',
  benefits,
  globalDefaults,
  onChange,
}: CustomBenefitsEditorProps) {
  const [name, setName] = useState('')
  const [calcMode, setCalcMode] = useState<CustomBenefitCalcMode>('pct_gross')
  const [rate, setRate] = useState('')
  const [taxable, setTaxable] = useState(false)

  const list = Array.isArray(benefits) ? benefits : []

  function addFund() {
    const cleanName = name.trim()
    const numRate = Number(rate)
    if (!cleanName || !Number.isFinite(numRate) || numRate <= 0) return
    const nextItem: CustomBenefitDefinition = {
      id: `fund_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      calcMode,
      rate: numRate,
      taxable,
      active: true,
    }
    onChange([...list, nextItem])
    setName('')
    setRate('')
    setTaxable(false)
  }

  function updateItem(id: string, patch: Partial<CustomBenefitDefinition>) {
    onChange(list.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  }

  function removeItem(id: string) {
    onChange(list.filter((b) => b.id !== id))
  }

  function importGlobalDefaults() {
    if (!Array.isArray(globalDefaults) || globalDefaults.length === 0) return
    const existingNames = new Set(list.map((b) => b.name.trim().toLowerCase()))
    const additions = globalDefaults
      .filter((g) => g && g.name && !existingNames.has(g.name.trim().toLowerCase()))
      .map((g) => ({
        ...g,
        id: `fund_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      }))
    if (additions.length) onChange([...list, ...additions])
  }

  return (
    <div className="rounded border border-slate-700 bg-slate-900/60 p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-semibold text-cyan-300">
            {title} ({list.filter((b) => b.active !== false).length} active)
          </h4>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        {Array.isArray(globalDefaults) && globalDefaults.length > 0 && (
          <button
            type="button"
            onClick={importGlobalDefaults}
            className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900"
          >
            + Import Org Global Funds ({globalDefaults.length})
          </button>
        )}
      </div>

      {/* Add new custom benefit fund */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center rounded border border-slate-800 bg-slate-950/70 p-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Fund Name (e.g., Pension, Annuity, Health Flat, Legal)"
          className="sm:col-span-4 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white placeholder-slate-500"
        />
        <select
          value={calcMode}
          onChange={(e) => setCalcMode(e.target.value as CustomBenefitCalcMode)}
          className="sm:col-span-3 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-semibold text-cyan-200"
        >
          {(Object.keys(CALC_MODE_LABELS) as CustomBenefitCalcMode[]).map((m) => (
            <option key={m} value={m}>
              {CALC_MODE_LABELS[m]}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="0.0001"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder={calcMode.startsWith('pct_') ? 'Rate (e.g. 0.05 or 5)' : 'Amount $ (e.g. 3.25)'}
          className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-white"
        />
        <label className="sm:col-span-1 flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={taxable}
            onChange={(e) => setTaxable(e.target.checked)}
            className="accent-amber-400"
          />
          <span>Tax</span>
        </label>
        <button
          type="button"
          onClick={addFund}
          disabled={!name.trim() || !rate || Number(rate) <= 0}
          className="sm:col-span-2 rounded bg-emerald-500 px-2.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
        >
          + Add Fund
        </button>
      </div>

      {/* Configured Funds List */}
      {list.length > 0 && (
        <div className="divide-y divide-slate-800 rounded border border-slate-800 bg-slate-950/50">
          {list.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  checked={b.active !== false}
                  onChange={(e) => updateItem(b.id, { active: e.target.checked })}
                  className="accent-cyan-400"
                  title="Enable / Disable Fund"
                />
                <input
                  value={b.name}
                  onChange={(e) => updateItem(b.id, { name: e.target.value })}
                  className="w-40 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-semibold text-white"
                />
                <select
                  value={b.calcMode}
                  onChange={(e) => updateItem(b.id, { calcMode: e.target.value as CustomBenefitCalcMode })}
                  className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-cyan-200"
                >
                  {(Object.keys(CALC_MODE_LABELS) as CustomBenefitCalcMode[]).map((m) => (
                    <option key={m} value={m}>
                      {CALC_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.0001"
                  value={b.rate}
                  onChange={(e) => updateItem(b.id, { rate: Number(e.target.value || 0) })}
                  className="w-24 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-emerald-300"
                />
                <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(b.taxable)}
                    onChange={(e) => updateItem(b.id, { taxable: e.target.checked })}
                    className="accent-amber-400"
                  />
                  <span>{b.taxable ? 'Taxable' : 'Non-Taxable'}</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => removeItem(b.id)}
                className="rounded px-2 py-0.5 text-rose-400 hover:bg-rose-950/60 font-semibold"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
