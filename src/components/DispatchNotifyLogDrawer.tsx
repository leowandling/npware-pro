'use client'
import { useState } from 'react'
import { BellRing, Clock, Mail, Phone, Send, X } from 'lucide-react'
import type {
  CrewMemberRecord,
  DispatchActionLogEntry,
  DispatchNotificationRecord,
  LaborCallRecord,
} from '@/lib/dispatchCandidates'

interface DispatchNotifyLogDrawerProps {
  open: boolean
  notifications: DispatchNotificationRecord[]
  actionLog: DispatchActionLogEntry[]
  crewMap: Map<string, CrewMemberRecord>
  callMap: Map<string, LaborCallRecord>
  resolveCallLabel: (c?: LaborCallRecord | null) => string
  onClose: () => void
}

function ChannelBadge({ channel }: { channel: string }) {
  const ch = String(channel || '').toUpperCase()
  if (ch.includes('PUSH')) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-950/70 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
        <BellRing className="h-2.5 w-2.5" />
        Web Push
      </span>
    )
  }
  if (ch.includes('EMAIL')) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/40 bg-indigo-950/70 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
        <Mail className="h-2.5 w-2.5" />
        Email
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/40 bg-teal-950/70 px-2 py-0.5 text-[10px] font-semibold text-teal-200">
      <Phone className="h-2.5 w-2.5" />
      SMS / Phone
    </span>
  )
}

export function DispatchNotifyLogDrawer({
  open,
  notifications,
  actionLog,
  crewMap,
  callMap,
  resolveCallLabel,
  onClose,
}: DispatchNotifyLogDrawerProps) {
  const [tab, setTab] = useState<'NOTIFY' | 'ACTION'>('NOTIFY')

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-cyan-500/40 bg-[#0B1220] text-xs text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-cyan-300">Dispatch Notify &amp; Action Log</h2>
            <p className="text-[11px] text-slate-400">
              Reconfirmation notices, channel deliveries, and live dispatcher actions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="Close Notify Log"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800 bg-slate-900/70 px-4 py-2">
          <button
            type="button"
            onClick={() => setTab('NOTIFY')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 font-bold transition ${
              tab === 'NOTIFY'
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Send className="h-3 w-3" />
            Notify Log ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ACTION')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 font-bold transition ${
              tab === 'ACTION'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Clock className="h-3 w-3" />
            Action Log ({actionLog.length})
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {tab === 'NOTIFY' ? (
            notifications.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
                No dispatch notifications sent for this show yet.
              </div>
            ) : (
              notifications.map((n, idx) => {
                const w = crewMap.get(String(n.employee_id))
                const call = n.call_id ? callMap.get(String(n.call_id)) : null
                const statusUpper = String(n.delivery_status || 'SENT').toUpperCase()
                return (
                  <div
                    key={String(n.id ?? `notif-${idx}`)}
                    className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {w ? `${w.last_name}, ${w.first_name}` : `Tech #${String(n.employee_id).slice(0, 8)}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <ChannelBadge channel={n.channel} />
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            statusUpper === 'FAILED'
                              ? 'bg-rose-950 text-rose-300 border border-rose-500/50'
                              : 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          {statusUpper}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        <strong className="text-amber-300">{String(n.notification_type || '').replace(/_/g, ' ').toUpperCase()}</strong>
                        {call ? ` • ${resolveCallLabel(call)}` : ''}
                        {n.recipient_address ? ` • ${n.recipient_address}` : ''}
                      </span>
                      <span className="font-mono text-[10px]">
                        {n.created_at ? new Date(n.created_at).toLocaleString() : 'Just now'}
                      </span>
                    </div>
                    {n.message_body && (
                      <p className="rounded bg-slate-950/70 px-2 py-1 text-[11px] text-slate-300">
                        {n.message_body}
                      </p>
                    )}
                  </div>
                )
              })
            )
          ) : actionLog.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
              No dispatch actions recorded in this session yet.
            </div>
          ) : (
            actionLog.map((entry) => {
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-cyan-200">{entry.action}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200">{entry.summary}</p>
                </div>
              )
            })
          )}
        </div>
      </aside>
    </div>
  )
}
