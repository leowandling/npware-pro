'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface PresenceUser {
  key: string
  name: string
  role: string
  view: 'dispatch' | 'steward'
  onlineAt: string
}

interface ShowPresenceBadgesProps {
  showId: string
  view: 'dispatch' | 'steward'
}

export function ShowPresenceBadges({ showId, view }: ShowPresenceBadgesProps) {
  const [viewers, setViewers] = useState<PresenceUser[]>([])

  useEffect(() => {
    if (!showId) return
    let active = true
    const sessionKey =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem('np_presence_key') ||
          (() => {
            const k = `viewer_${Math.random().toString(36).slice(2, 10)}`
            window.sessionStorage.setItem('np_presence_key', k)
            return k
          })()
        : `viewer_${Math.random().toString(36).slice(2, 10)}`

    const channel = sb.channel(`show-presence:${showId}`, {
      config: { presence: { key: sessionKey } },
    })

    const syncPresence = () => {
      if (!active) return
      const state = channel.presenceState<PresenceUser>()
      const list: PresenceUser[] = []
      for (const [k, metas] of Object.entries(state)) {
        const latest = Array.isArray(metas) ? metas[metas.length - 1] : null
        if (latest) {
          list.push({
            key: k,
            name: String(latest.name || 'Dispatcher'),
            role: String(latest.role || 'STAFF'),
            view: latest.view || view,
            onlineAt: String(latest.onlineAt || ''),
          })
        }
      }
      setViewers(list)
    }

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe(async (status) => {
        if (status !== 'SUBSCRIBED' || !active) return
        let displayName = 'Dispatcher'
        let role = 'DISPATCH'
        try {
          const { data } = await sb.auth.getUser()
          if (data?.user) {
            const { data: me } = await sb
              .from('crew_members')
              .select('first_name, last_name, role')
              .eq('auth_user_id', data.user.id)
              .maybeSingle()
            if (me) {
              displayName = `${me.first_name || ''} ${me.last_name || ''}`.trim() || data.user.email || 'User'
              role = String(me.role || 'STAFF').toUpperCase()
            } else if (data.user.email) {
              displayName = data.user.email.split('@')[0]
            }
          } else if (typeof window !== 'undefined') {
            const localRole = window.localStorage.getItem('npware_role')
            if (localRole) role = localRole.toUpperCase()
            displayName = role === 'ADMIN' ? 'Admin' : role === 'STEWARD' ? 'Steward' : 'Dispatcher'
          }
        } catch {
          // Fallback to generic label
        }

        await channel.track({
          key: sessionKey,
          name: displayName,
          role,
          view,
          onlineAt: new Date().toISOString(),
        })
      })

    return () => {
      active = false
      void sb.removeChannel(channel)
    }
  }, [showId, view])

  if (viewers.length === 0) return null

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-0.5 text-[10px]"
      title={`Live viewers on this show: ${viewers.map((v) => `${v.name} (${v.view})`).join(', ')}`}
    >
      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
      <span className="font-bold text-emerald-300">Who&apos;s viewing this show ({viewers.length}):</span>
      <div className="flex items-center gap-1">
        {viewers.slice(0, 4).map((v) => {
          const initials = v.name
            .split(/\s+/)
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()
          return (
            <span
              key={v.key}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900/90 border border-slate-700 px-1.5 py-0.5 font-semibold text-slate-200"
            >
              <span className="font-mono text-[9px] text-cyan-300">{initials}</span>
              <span className="max-w-[70px] truncate">{v.name}</span>
            </span>
          )
        })}
        {viewers.length > 4 && (
          <span className="text-slate-400 font-bold">+{viewers.length - 4}</span>
        )}
      </div>
    </div>
  )
}
