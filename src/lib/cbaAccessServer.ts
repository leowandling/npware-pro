import { NextRequest, NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  CBA_AUTH_COOKIE_NAME,
  canAccessMasterContract,
  evaluateCbaAccess,
  isActiveStewardAssignmentStatus,
  isStewardSlotLabel,
  type CbaAccessDecision,
} from '@/lib/cbaAccess'

interface ShowCbaRow {
  id: string
  master_contract_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
  status?: string | null
}

interface AssignmentRow {
  call_id?: string | null
  status?: string | null
}

interface LaborCallRow {
  id: string
  show_id?: string | null
  archived_position_title?: string | null
  position_title_snapshot?: string | null
  position_id?: string | number | null
  required_skill_id?: string | number | null
}

export interface ServerCbaAccessResult {
  ok: boolean
  status: number
  error?: string
  authenticated: boolean
  isLocalDevPreview: boolean
  userId: string | null
  crewId: string | null
  decision: CbaAccessDecision
}

function createServerSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or Supabase API key')
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function isLocalhostRequest(req: NextRequest): boolean {
  const rawHost = (req.headers.get('host') || req.nextUrl?.hostname || '').toLowerCase()
  const hostOnly = rawHost.replace(/:\d+$/, '')
  return hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly === '::1'
}

function tryExtractTokenFromSupabaseCookie(rawVal: string): string | null {
  const trimmed = rawVal.trim()
  if (!trimmed) return null

  const decodeCandidates: string[] = [trimmed]
  if (trimmed.startsWith('base64-')) {
    try {
      const decoded = Buffer.from(trimmed.slice('base64-'.length), 'base64').toString('utf8')
      decodeCandidates.unshift(decoded)
    } catch {
      // Ignore malformed base64
    }
  }

  for (const candidate of decodeCandidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed[0].length > 20) {
        return parsed[0]
      }
      if (
        parsed &&
        typeof parsed === 'object' &&
        'access_token' in parsed &&
        typeof (parsed as { access_token?: unknown }).access_token === 'string'
      ) {
        return (parsed as { access_token: string }).access_token
      }
    } catch {
      // Not JSON; fall through
    }
  }
  return null
}

export function extractSupabaseAccessToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || ''
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i)
  if (bearerMatch?.[1]?.trim()) {
    return bearerMatch[1].trim()
  }

  const directCookie = req.cookies.get(CBA_AUTH_COOKIE_NAME)?.value?.trim()
  if (directCookie) {
    return decodeURIComponent(directCookie)
  }

  // Fallback: standard Supabase SSR cookies (`sb-<ref>-auth-token` or chunked `.0`, `.1`, ...)
  const allCookies = req.cookies.getAll()
  const authBases = new Map<string, Map<number, string>>()
  for (const c of allCookies) {
    if (!c.name.startsWith('sb-')) continue
    const singleMatch = c.name.match(/^(sb-[^-]+-auth-token)$/)
    if (singleMatch) {
      const tok = tryExtractTokenFromSupabaseCookie(c.value)
      if (tok) return tok
    }
    const chunkMatch = c.name.match(/^(sb-[^-]+-auth-token)\.(\d+)$/)
    if (chunkMatch) {
      const base = chunkMatch[1]
      const idx = Number(chunkMatch[2])
      if (!authBases.has(base)) authBases.set(base, new Map())
      authBases.get(base)!.set(idx, c.value)
    }
  }

  for (const chunks of authBases.values()) {
    const joined = Array.from(chunks.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v)
      .join('')
    const tok = tryExtractTokenFromSupabaseCookie(joined)
    if (tok) return tok
  }

  return null
}

/**
 * Resolves all unique Master CBA IDs attached to shows where `crewId` is assigned as Steward
 * (either via `shows.owner_steward_id` or via an active `call_assignments` row on a Steward `labor_calls` slot).
 */
export async function fetchAssignedStewardCbaIds(
  sb: SupabaseClient,
  crewId: string
): Promise<string[]> {
  const cleanCrewId = String(crewId || '').trim()
  if (!cleanCrewId) return []

  const [ownedShowsRes, assignRes] = await Promise.all([
    sb
      .from('shows')
      .select('id, master_contract_id, rate_sheet_id, contract_id, status')
      .eq('owner_steward_id', cleanCrewId),
    sb.from('call_assignments').select('call_id, status').eq('employee_id', cleanCrewId),
  ])

  const showsById = new Map<string, ShowCbaRow>()
  for (const row of (ownedShowsRes.data || []) as ShowCbaRow[]) {
    if (String(row.status || '').toUpperCase() === 'DELETED') continue
    if (row.id) showsById.set(String(row.id), row)
  }

  const activeCallIds = Array.from(
    new Set(
      ((assignRes.data || []) as AssignmentRow[])
        .filter((a) => isActiveStewardAssignmentStatus(a.status) && a.call_id)
        .map((a) => String(a.call_id))
    )
  )

  if (activeCallIds.length > 0) {
    const { data: callsData } = await sb
      .from('labor_calls')
      .select('id, show_id, archived_position_title, position_title_snapshot, position_id, required_skill_id')
      .in('id', activeCallIds)

    const calls = (callsData || []) as LaborCallRow[]
    const posIds = Array.from(
      new Set(calls.map((c) => c.position_id).filter((v): v is string | number => v != null))
    )
    const skillIds = Array.from(
      new Set(calls.map((c) => c.required_skill_id).filter((v): v is string | number => v != null))
    )

    const [posRes, skillRes] = await Promise.all([
      posIds.length > 0
        ? sb.from('positions').select('id, position_title').in('id', posIds)
        : Promise.resolve({ data: [] as Array<{ id: string | number; position_title?: string | null }> }),
      skillIds.length > 0
        ? sb.from('skills').select('id, skill_name').in('id', skillIds)
        : Promise.resolve({ data: [] as Array<{ id: string | number; skill_name?: string | null }> }),
    ])

    const posTitleById = new Map<string, string>()
    for (const p of (posRes.data || []) as Array<{ id: string | number; position_title?: string | null }>) {
      posTitleById.set(String(p.id), String(p.position_title || ''))
    }
    const skillNameById = new Map<string, string>()
    for (const s of (skillRes.data || []) as Array<{ id: string | number; skill_name?: string | null }>) {
      skillNameById.set(String(s.id), String(s.skill_name || ''))
    }

    const extraShowIds = new Set<string>()
    for (const call of calls) {
      if (!call.show_id) continue
      const labels = [
        call.archived_position_title,
        call.position_title_snapshot,
        call.position_id != null ? posTitleById.get(String(call.position_id)) : null,
        call.required_skill_id != null ? skillNameById.get(String(call.required_skill_id)) : null,
      ]
      if (labels.some((lbl) => isStewardSlotLabel(lbl))) {
        const sid = String(call.show_id)
        if (!showsById.has(sid)) extraShowIds.add(sid)
      }
    }

    if (extraShowIds.size > 0) {
      const { data: extraShows } = await sb
        .from('shows')
        .select('id, master_contract_id, rate_sheet_id, contract_id, status')
        .in('id', Array.from(extraShowIds))
      for (const row of (extraShows || []) as ShowCbaRow[]) {
        if (String(row.status || '').toUpperCase() === 'DELETED') continue
        if (row.id) showsById.set(String(row.id), row)
      }
    }
  }

  const cbaIds = new Set<string>()
  const sheetIds = new Set<string>()
  for (const show of showsById.values()) {
    if (show.master_contract_id) cbaIds.add(String(show.master_contract_id))
    if (show.rate_sheet_id) sheetIds.add(String(show.rate_sheet_id))
    if (show.contract_id) sheetIds.add(String(show.contract_id))
  }

  if (sheetIds.size > 0) {
    const { data: sheetsData } = await sb
      .from('contracts')
      .select('id, parent_contract_id')
      .in('id', Array.from(sheetIds))
    for (const sheet of (sheetsData || []) as Array<{ id: string; parent_contract_id?: string | null }>) {
      if (sheet.parent_contract_id) cbaIds.add(String(sheet.parent_contract_id))
    }
  }

  return Array.from(cbaIds)
}

export async function resolveServerCbaAccess(req: NextRequest): Promise<ServerCbaAccessResult> {
  const sb = createServerSupabaseClient()
  const token = extractSupabaseAccessToken(req)

  const { data: orgRow } = await sb
    .from('org_settings')
    .select('show_cbas_to_dispatch, ask_cba_access')
    .limit(1)
    .maybeSingle()
  const showCbasToDispatch = orgRow?.show_cbas_to_dispatch !== false
  const askCbaAccess = String(orgRow?.ask_cba_access || 'scoped').trim().toLowerCase()

  if (!token) {
    if (isLocalhostRequest(req)) {
      return {
        ok: true,
        status: 200,
        authenticated: false,
        isLocalDevPreview: true,
        userId: null,
        crewId: null,
        decision: evaluateCbaAccess({
          role: 'ADMIN',
          isCommitteeMember: false,
          showCbasToDispatch,
          askCbaAccess,
        }),
      }
    }

    return {
      ok: false,
      status: 401,
      error: 'Authentication required to access Master CBAs.',
      authenticated: false,
      isLocalDevPreview: false,
      userId: null,
      crewId: null,
      decision: evaluateCbaAccess({
        role: 'CREW',
        isCommitteeMember: false,
        showCbasToDispatch,
        askCbaAccess,
        assignedStewardCbaIds: [],
      }),
    }
  }

  const { data: authData, error: authErr } = await sb.auth.getUser(token)
  const user = authData?.user
  if (authErr || !user) {
    return {
      ok: false,
      status: 401,
      error: 'Session expired or invalid. Please sign in again to access Master CBAs.',
      authenticated: false,
      isLocalDevPreview: false,
      userId: null,
      crewId: null,
      decision: evaluateCbaAccess({
        role: 'CREW',
        isCommitteeMember: false,
        showCbasToDispatch,
        assignedStewardCbaIds: [],
      }),
    }
  }

  // Look up authoritative roster row by auth_user_id first, then fallback to verified email
  let crewRow: { id: string; role?: string | null; is_committee_member?: boolean | null } | null =
    null
  const { data: byAuth } = await sb
    .from('crew_members')
    .select('id, role, is_committee_member')
    .eq('auth_user_id', user.id)
    .limit(1)
    .maybeSingle()

  if (byAuth) {
    crewRow = byAuth as { id: string; role?: string | null; is_committee_member?: boolean | null }
  } else if (user.email) {
    const { data: byEmail } = await sb
      .from('crew_members')
      .select('id, role, is_committee_member')
      .ilike('email', user.email)
      .limit(1)
      .maybeSingle()
    if (byEmail) {
      crewRow = byEmail as { id: string; role?: string | null; is_committee_member?: boolean | null }
    }
  }

  const appMetaRole =
    typeof user.app_metadata?.role === 'string' ? user.app_metadata.role : null
  const rawRole = crewRow?.role || appMetaRole || 'CREW'
  const isCommitteeMember = Boolean(crewRow?.is_committee_member)

  // Only query steward show assignments if the user isn't already granted ALL via Admin/Committee/Dispatcher
  const prelim = evaluateCbaAccess({
    role: rawRole,
    isCommitteeMember,
    showCbasToDispatch,
    askCbaAccess,
    assignedStewardCbaIds: [],
  })

  let assignedStewardCbaIds: string[] = []
  if (
    prelim.scope === 'NONE' &&
    prelim.role !== 'DISPATCHER' &&
    crewRow?.id
  ) {
    assignedStewardCbaIds = await fetchAssignedStewardCbaIds(sb, String(crewRow.id))
  }

  const decision = evaluateCbaAccess({
    role: rawRole,
    isCommitteeMember,
    showCbasToDispatch,
    askCbaAccess,
    assignedStewardCbaIds,
  })

  return {
    ok: true,
    status: 200,
    authenticated: true,
    isLocalDevPreview: false,
    userId: user.id,
    crewId: crewRow?.id ? String(crewRow.id) : null,
    decision,
  }
}

/**
 * Validates that the caller is permitted to read/ask a specific Master CBA.
 * Returns a 401/403 NextResponse if denied, or `null` if permitted.
 */
export async function assertServerMasterContractAccess(
  req: NextRequest,
  masterContractId: string
): Promise<NextResponse | null> {
  const access = await resolveServerCbaAccess(req)
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error || 'Authentication required.' },
      { status: access.status }
    )
  }
  if (!canAccessMasterContract(access.decision, masterContractId)) {
    return NextResponse.json(
      {
        error:
          access.decision.reason ||
          'You do not have permission to view or query this Master CBA.',
      },
      { status: 403 }
    )
  }
  return null
}
