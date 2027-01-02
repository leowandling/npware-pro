import type { SupabaseClient } from '@supabase/supabase-js'

export type ShowAuditTone = 'info' | 'success' | 'warning' | 'error'

export interface ShowAuditActor {
  userId: string | null
  crewId: string | null
  name: string
  initials: string
}

export interface ShowAuditLogPayload {
  actorUserId?: string | null
  actorCrewId?: string | null
  actorName?: string | null
  targetCrewId?: string | null
  action: string
  entityType: string
  entityId?: string | null
  showId?: string | null
  showName?: string | null
  summary: string
  tone?: ShowAuditTone
  details?: Record<string, unknown>
}

export interface ShowAuditLogRecord {
  id: string
  created_at: string
  action: string
  actor_user_id: string | null
  actor_crew_id: string | null
  actor_name: string
  target_crew_id: string | null
  entity_type: string
  entity_id: string | null
  show_id: string | null
  show_name: string | null
  summary: string
  tone: ShowAuditTone
  details: Record<string, unknown>
}

/**
 * Infer a structured entity_type from a human-readable dispatch/steward action label
 * when callers do not pass an explicit entityType.
 */
export function inferAuditEntityType(action: string): string {
  const lower = action.toLowerCase()
  if (lower.includes('steward') || lower.includes('payroll') || lower.includes('hours')) {
    return 'steward_entry'
  }
  if (lower.includes('notify') || lower.includes('reconfirm')) {
    return 'notification'
  }
  if (
    lower.includes('assign') ||
    lower.includes('confirm') ||
    lower.includes('clear') ||
    lower.includes('remove') ||
    lower.includes('status') ||
    lower.includes('autofill') ||
    lower.includes('note')
  ) {
    return 'assignment'
  }
  if (lower.includes('call') || lower.includes('clone') || lower.includes('position')) {
    return 'labor_call'
  }
  if (lower.includes('pipeline') || lower.includes('show')) {
    return 'show'
  }
  return 'dispatch'
}

/**
 * Non-blocking insert into the existing `security_audit_logs` table (no schema changes).
 * Stores structured who-did-what metadata inside the existing `details` JSONB column
 * alongside `actor_crew_id`, `target_crew_id`, `action`, and `created_at`.
 */
export function recordShowAuditLog(
  sb: SupabaseClient,
  payload: ShowAuditLogPayload
): void {
  const createdAt = new Date().toISOString()
  const record = {
    actor_crew_id: payload.actorCrewId || null,
    target_crew_id: payload.targetCrewId || null,
    action: payload.action,
    created_at: createdAt,
    details: {
      actor_user_id: payload.actorUserId || null,
      actor_name: (payload.actorName || '').trim() || 'System',
      action: payload.action,
      entity_type: payload.entityType || inferAuditEntityType(payload.action),
      entity_id: payload.entityId || null,
      show_id: payload.showId || null,
      show_name: payload.showName || null,
      summary: payload.summary,
      tone: payload.tone || 'info',
      ...(payload.details || {}),
    },
  }

  try {
    void Promise.resolve(sb.from('security_audit_logs').insert(record))
      .then((res) => {
        if (res?.error) {
          console.warn('[ShowAuditLog] insert skipped/failed:', res.error.message)
        }
      })
      .catch((err: unknown) => {
        console.warn('[ShowAuditLog] insert error:', err)
      })
  } catch (err) {
    console.warn('[ShowAuditLog] synchronous insert error:', err)
  }
}

/**
 * Fetch persisted show-scoped audit records from `security_audit_logs`.
 */
export async function fetchShowAuditLogs(
  sb: SupabaseClient,
  showId: string,
  limit = 150
): Promise<ShowAuditLogRecord[]> {
  if (!showId) return []
  const { data, error } = await sb
    .from('security_audit_logs')
    .select('id, action, details, created_at, actor_crew_id, target_crew_id')
    .eq('details->>show_id', String(showId))
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error || !Array.isArray(data)) {
    if (error) console.warn('[ShowAuditLog] fetch failed:', error.message)
    return []
  }

  return data.map((row) => {
    const d = (row.details && typeof row.details === 'object' ? row.details : {}) as Record<string, unknown>
    const rawTone = String(d.tone || 'info')
    const tone: ShowAuditTone =
      rawTone === 'success' || rawTone === 'warning' || rawTone === 'error' ? rawTone : 'info'
    return {
      id: String(row.id),
      created_at: String(row.created_at || ''),
      action: String(row.action || d.action || 'Action'),
      actor_user_id: d.actor_user_id ? String(d.actor_user_id) : null,
      actor_crew_id: row.actor_crew_id ? String(row.actor_crew_id) : null,
      actor_name: String(d.actor_name || 'Unknown User'),
      target_crew_id: row.target_crew_id ? String(row.target_crew_id) : null,
      entity_type: String(d.entity_type || inferAuditEntityType(String(row.action || ''))),
      entity_id: d.entity_id ? String(d.entity_id) : null,
      show_id: d.show_id ? String(d.show_id) : showId,
      show_name: d.show_name ? String(d.show_name) : null,
      summary: String(d.summary || ''),
      tone,
      details: d,
    }
  })
}

/**
 * Resolve the currently signed-in actor's user ID, crew ID, display name, and initials.
 */
export async function resolveCurrentActor(
  sb: SupabaseClient,
  fallbackName = 'Staff'
): Promise<ShowAuditActor> {
  try {
    const { data: authRes } = await sb.auth.getUser()
    const u = authRes?.user
    if (!u) {
      return { userId: null, crewId: null, name: fallbackName, initials: fallbackName.slice(0, 2).toUpperCase() }
    }
    const [profByUser, profById, crewByAuth] = await Promise.all([
      sb.from('user_profiles').select('*').eq('user_id', u.id).maybeSingle(),
      sb.from('user_profiles').select('*').eq('id', u.id).maybeSingle(),
      sb.from('crew_members').select('id, first_name, last_name, full_name').eq('auth_user_id', u.id).maybeSingle(),
    ])
    const pr = (profByUser.data || profById.data || {}) as Record<string, unknown>
    const cr = (crewByAuth.data || {}) as Record<string, unknown>
    const profName = String(
      pr.full_name || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || ''
    ).trim()
    const crewName = String(
      cr.full_name || [cr.first_name, cr.last_name].filter(Boolean).join(' ') || ''
    ).trim()
    const metaName = String(
      u.user_metadata?.full_name ||
        u.user_metadata?.name ||
        [u.user_metadata?.first_name, u.user_metadata?.last_name].filter(Boolean).join(' ') ||
        ''
    ).trim()
    const rawName = profName || crewName || metaName || String(u.email?.split('@')[0] || fallbackName).trim()
    const parts = rawName.split(/[\s._-]+/).filter(Boolean)
    const initials = (
      parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : rawName.slice(0, 2)
    ).toUpperCase()
    return {
      userId: u.id,
      crewId: cr.id ? String(cr.id) : null,
      name: rawName,
      initials,
    }
  } catch {
    return { userId: null, crewId: null, name: fallbackName, initials: fallbackName.slice(0, 2).toUpperCase() }
  }
}

const STEWARD_FIELD_LABELS: Record<string, string> = {
  start_time: 'Start',
  end_time: 'End',
  st_hours: 'ST',
  ot_hours: 'OT',
  dt_hours: 'DT',
  meals: 'Meals',
  hdr_hours: 'HDR',
  mp_hours: 'MP',
  num_show_calls: 'Sho#',
  show_call_rate: 'Sho$',
  num_ext_shows: 'Ext#',
  base_rate: 'Rate',
  level_number: 'Level',
  position_id: 'Position',
  attendance_status: 'Attendance',
  late_minutes: 'LateMin',
  special_rate: 'SpRate1$',
  special_rate_hours: 'SpRate1Hrs',
  special_rate2: 'SpRate2$',
  special_rate2_hours: 'SpRate2Hrs',
  sp_sho1_hours: 'SpSho1#',
  sp_sho1_rate: 'SpSho1$',
  sp_sho2_hours: 'SpSho2#',
  sp_sho2_rate: 'SpSho2$',
  ta_rate1: 'TA$',
  ta_rate1_hours: 'TAHrs',
  ta_rate_spec: 'TASpec',
}

export function formatStewardPatchSummary(
  patch: Record<string, string | number | null | undefined>
): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(patch)) {
    const label = STEWARD_FIELD_LABELS[k] || k
    const displayVal = v === null || v === undefined || v === '' ? 'cleared' : String(v)
    parts.push(`${label}=${displayVal}`)
  }
  return parts.join(', ')
}
