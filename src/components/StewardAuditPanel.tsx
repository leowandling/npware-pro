'use client'

import { useState } from 'react'
import type {
  AnomalyCode,
  ExposureWorkerAlert,
  MultiVenueExposureSummary,
  StewardAuditSummary,
} from '@/lib/stewardAudit'

interface StewardAuditPanelProps {
  audit: StewardAuditSummary
  exposure: MultiVenueExposureSummary
  eventSeries: string
  onSaveEventSeries: (nextSeries: string) => Promise<void> | void
  onSelectExposureAlert?: (alert: ExposureWorkerAlert) => void
}

const CODE_LABELS: Record<AnomalyCode, string> = {
  ZERO_RATE: '$0 Rates',
  MISSING_MEAL_REVIEW: 'Meal Window',
  OVERNIGHT_DT_WINDOW: 'Overnight DT',
  UNVERIFIED_WALK_IN: 'Walk-Ins',
  OT_SPIKE: 'OT Spikes',
}

export function StewardAuditPanel({
  audit,
  exposure,
  eventSeries,
  onSaveEventSeries,
  onSelectExposureAlert,
}: StewardAuditPanelProps) {
  const [expanded, setExpanded] = useState(false)
  const [filterCode, setFilterCode] = useState<'ALL' | AnomalyCode>('ALL')
  const [seriesDraft, setSeriesDraft] = useState(eventSeries)

  const visibleAnomalies =
    filterCode === 'ALL'
      ? audit.anomalies
      : audit.anomalies.filter((a) => a.code === filterCode)

  const hasExposure = exposure.eventAlerts.length > 0 || exposure.employerAlerts.length > 0

  return (
    <div className="space-y-2 text-xs">
      {/* Compact Dual Guardrail Strip: Pre-Payroll Anomaly Audit (#9) + Multi-Venue 6th/7th Radar (#10) */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {/* #9 Pre-Payroll Anomaly Audit Card */}
        <div
          className={`rounded-lg border p-2.5 ${
            audit.criticalCount > 0
              ? 'border-rose-500/70 bg-rose-950/35'
              : audit.warningCount > 0
                ? 'border-amber-500/50 bg-amber-950/25'
                : 'border-emerald-500/40 bg-emerald-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              <span
                className={
                  audit.criticalCount > 0
                    ? 'text-rose-300'
                    : audit.warningCount > 0
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }
              >
                Pre-Payroll Audit:
              </span>
              {audit.isClean ? (
                <span className="rounded bg-emerald-950/80 border border-emerald-500/40 px-2 py-0.5 text-[10px] text-emerald-200">
                  All Clear for ABI/ADP Export
                </span>
              ) : (
                <>
                  {audit.criticalCount > 0 && (
                    <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
                      {audit.criticalCount} Critical
                    </span>
                  )}
                  {audit.warningCount > 0 && (
                    <span className="rounded bg-amber-500/20 border border-amber-400/60 px-2 py-0.5 text-[10px] text-amber-200">
                      {audit.warningCount} Review Alert{audit.warningCount === 1 ? '' : 's'}
                    </span>
                  )}
                </>
              )}
            </div>
            {!audit.isClean && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-800"
              >
                {expanded ? 'Hide Details' : `Inspect (${audit.anomalies.length})`}
              </button>
            )}
          </div>

          {!audit.isClean && (
            <div className="mt-1.5 flex flex-wrap gap-1 text-[10px]">
              {(Object.keys(CODE_LABELS) as AnomalyCode[])
                .filter((code) => audit.countsByCode[code] > 0)
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setExpanded(true)
                      setFilterCode(filterCode === code ? 'ALL' : code)
                    }}
                    className={`rounded border px-1.5 py-0.5 font-semibold transition ${
                      filterCode === code
                        ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                        : code === 'ZERO_RATE'
                          ? 'border-rose-500/50 bg-rose-950/70 text-rose-200'
                          : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-amber-400/50'
                    }`}
                  >
                    {CODE_LABELS[code]}: {audit.countsByCode[code]}
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* #10 Multi-Venue 6th/7th-Day Exposure Radar Card */}
        <div
          className={`rounded-lg border p-2.5 ${
            exposure.eventAlerts.length > 0
              ? 'border-amber-400 bg-amber-950/40'
              : exposure.employerAlerts.length > 0
                ? 'border-slate-600 bg-slate-900/90'
                : 'border-slate-800 bg-slate-900/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              <span className={exposure.eventAlerts.length > 0 ? 'text-amber-300' : 'text-cyan-300'}>
                6th/7th-Day Radar:
              </span>
              {exposure.eventAlerts.length > 0 && (
                <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 animate-pulse">
                  {exposure.eventAlerts.length} Event Day 6/7
                </span>
              )}
              {exposure.employerAlerts.length > 0 && (
                <span className="rounded border border-slate-500 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  {exposure.employerAlerts.length} Employer Day 6/7
                </span>
              )}
              {!hasExposure && (
                <span className="text-[10px] font-normal text-slate-400">
                  No 6th/7th consecutive-day exposure detected
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 text-[10px]">
              <input
                value={seriesDraft}
                onChange={(e) => setSeriesDraft(e.target.value)}
                onBlur={() => {
                  if (seriesDraft.trim() !== eventSeries.trim()) {
                    void onSaveEventSeries(seriesDraft.trim())
                  }
                }}
                placeholder="Event Series tag (multi-venue)..."
                title="Optional shared Event Series tag to link multi-venue shows under Matching / Similar Event Names for 6th/7th-day tracking"
                className="w-40 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-cyan-200 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          {hasExposure && (
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
              {exposure.eventAlerts.slice(0, 6).map((a) => (
                <button
                  key={`evt-${a.employeeId}-${a.dateWorked}`}
                  type="button"
                  onClick={() => onSelectExposureAlert?.(a)}
                  title="Matching / Similar Event Names — click to verify 6th/7th consecutive day job history"
                  className="cursor-pointer rounded bg-amber-400 px-1.5 py-0.5 font-extrabold text-slate-950 transition hover:ring-2 hover:ring-amber-200 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                >
                  {a.employeeName} &bull; EVT D{a.streak}
                  {a.venuesOrShows.length > 1 ? ` (${a.venuesOrShows.length} venues)` : ''}
                </button>
              ))}
              {exposure.employerAlerts.slice(0, 6).map((a) => (
                <button
                  key={`emp-${a.employeeId}-${a.dateWorked}`}
                  type="button"
                  onClick={() => onSelectExposureAlert?.(a)}
                  title="Employer-Wide consecutive days — click to verify 6th/7th consecutive day job history"
                  className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-semibold text-amber-200 transition hover:ring-2 hover:ring-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                >
                  {a.employeeName} &bull; EMP D{a.streak}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Expandable Anomaly Details List */}
      {expanded && visibleAnomalies.length > 0 && (
        <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950/90 divide-y divide-slate-800 text-[11px]">
          {visibleAnomalies.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    a.severity === 'critical'
                      ? 'bg-rose-600 text-white'
                      : 'border border-amber-500/50 bg-amber-950/70 text-amber-200'
                  }`}
                >
                  {a.badge}
                </span>
                <span className="text-slate-200">{a.message}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-500">{a.dateWorked}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
