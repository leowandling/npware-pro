'use client'

import { useMemo, useState } from 'react'
import { History, RefreshCw, User, X } from 'lucide-react'
import type { ShowAuditLogRecord } from '@/lib/showAuditLog'

interface ShowActivityLogDrawerProps {
  open: boolean
  showName?: string | null
  logs: ShowAuditLogRecord[]
  loading?: boolean
  onRefresh?: () => void
  onClose: () => void
}

export function ShowActivityLogDrawer({
  open,
  showName,
  logs,
  loading = false,
  onRefresh,
  onClose,
}: ShowActivityLogDrawerProps) {
  const [scope, setScope] = useState<'ALL' | 'STEWARD' | 'DISPATCH'>('ALL')
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return logs.filter((entry) => {
      const isSteward =
        entry.entity_type.startsWith('steward') ||
        entry.action.toLowerCase().includes('steward')
      if (scope === 'STEWARD' && !isSteward) return false
      if (scope === 'DISPATCH' && isSteward) return false
      if (!q) return true
      return (
        entry.actor_name.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q)
      )
    })
  }, [logs, scope, search])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-cyan-500/40 bg-[#0B1220] text-xs text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-cyan-300">
              <History className="h-4 w-4 text-cyan-400" />
              <span>Show Activity Log</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              {showName ? `${showName} — ` : ''}Audit trail of assignments, confirmations, and edited hours
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="rounded bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-50"
                title="Refresh Activity Log"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              aria-label="Close Activity Log"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-4 py-2">
          {(['ALL', 'STEWARD', 'DISPATCH'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setScope(tab)}
              className={`rounded px-2.5 py-1 text-[11px] font-bold transition ${
                scope === tab
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {tab === 'ALL' ? `All (${logs.length})` : tab === 'STEWARD' ? 'Steward' : 'Dispatch'}
            </button>
          ))}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by user, action, or tech..."
            className="ml-auto min-w-[140px] flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {loading && logs.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
              Loading activity history...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
              No recorded activity for this show yet.
            </div>
          ) : (
            filtered.map((entry) => {
              const toneClass =
                entry.tone === 'error'
                  ? 'border-rose-500/50 bg-rose-950/30'
                  : entry.tone === 'warning'
                    ? 'border-amber-500/50 bg-amber-950/30'
                    : entry.tone === 'success'
                      ? 'border-emerald-500/40 bg-emerald-950/20'
                      : 'border-slate-800 bg-slate-900/90'
              return (
                <div key={entry.id} className={`rounded-lg border p-3 space-y-1 ${toneClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-cyan-200">{entry.action}</span>
                      <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] uppercase text-slate-300">
                        {entry.entity_type}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : ''}
                    </span>
                  </div>
                  {entry.summary && <p className="text-[11px] text-slate-200">{entry.summary}</p>}
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <User className="h-3 w-3 text-cyan-400/80" />
                    <span>{entry.actor_name}</span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </aside>
    </div>
  )
}
