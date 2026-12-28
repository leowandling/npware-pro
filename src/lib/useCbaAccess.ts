'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  CBA_AUTH_COOKIE_NAME,
  canAccessMasterContract,
  evaluateCbaAccess,
  isActiveStewardAssignmentStatus,
  isStewardSlotLabel,
  type CbaAccessDecision,
} from '@/lib/cbaAccess'
import { normalizeRole, type AppRole } from '@/lib/ssnGovernance'

interface ClientShowCbaRow {
  id: string
  master_contract_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
  status?: string | null
}

interface ClientAssignmentRow {
  call_id?: string | null
  status?: string | null
}

interface ClientLaborCallRow {
  id: string
  show_id?: string | null
  archived_position_title?: string | null
  position_title_snapshot?: string | null
  position_id?: string | number | null
  required_skill_id?: string | number | null
}

export function syncCbaAuthCookie(accessToken: string | null | undefined): void {
  if (typeof document === 'undefined') return
  const secureFlag =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''
  if (accessToken && accessToken.trim()) {
    document.cookie = `${CBA_AUTH_COOKIE_NAME}=${encodeURIComponent(accessToken.trim())}; Path=/; SameSite=Lax${secureFlag}`
  } else {
    document.cookie = `${CBA_AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag}`
  }
}

async function fetchClientAssignedStewardCbaIds(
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

  const showsById = new Map<string, ClientShowCbaRow>()
  for (const row of (ownedShowsRes.data || []) as ClientShowCbaRow[]) {
    if (String(row.status || '').toUpperCase() === 'DELETED') continue
    if (row.id) showsById.set(String(row.id), row)
  }

  const activeCallIds = Array.from(
    new Set(
      ((assignRes.data || []) as ClientAssignmentRow[])
        .filter((a) => isActiveStewardAssignmentStatus(a.status) && a.call_id)
        .map((a) => String(a.call_id))
    )
  )

  if (activeCallIds.length > 0) {
    const { data: callsData } = await sb
      .from('labor_calls')
      .select('id, show_id, archived_position_title, position_title_snapshot, position_id, required_skill_id')
      .in('id', activeCallIds)

    const calls = (callsData || []) as ClientLaborCallRow[]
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
      for (const row of (extraShows || []) as ClientShowCbaRow[]) {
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

export interface UseCbaAccessResult extends CbaAccessDecision {
  loaded: boolean
  crewId: string | null
  decision: CbaAccessDecision
  canAccessContract: (masterContractId?: string | null) => boolean
}

const DEFAULT_LOADING_DECISION: CbaAccessDecision = evaluateCbaAccess({
  role: 'CREW',
  isCommitteeMember: false,
  showCbasToDispatch: true,
  assignedStewardCbaIds: [],
})

export function useCbaAccess(sb: SupabaseClient): UseCbaAccessResult {
  const [state, setState] = useState<{
    loaded: boolean
    crewId: string | null
    decision: CbaAccessDecision
  }>({
    loaded: false,
    crewId: null,
    decision: DEFAULT_LOADING_DECISION,
  })

  useEffect(() => {
    let active = true

    const resolveAccess = async () => {
      await Promise.resolve()
      if (!active) return

      const localRoleRaw =
        typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')

      const [sessionRes, orgRes] = await Promise.all([
        sb.auth.getSession(),
        sb.from('org_settings').select('show_cbas_to_dispatch, ask_cba_access').limit(1).maybeSingle(),
      ])
      if (!active) return

      const session = sessionRes.data?.session || null
      syncCbaAuthCookie(session?.access_token || null)

      const showCbasToDispatch = orgRes.data?.show_cbas_to_dispatch !== false
      const askCbaAccess = String(orgRes.data?.ask_cba_access || 'scoped').trim().toLowerCase()
      const user = session?.user || null

      if (localRoleRaw === 'TECH') {
        const decision = evaluateCbaAccess({
          role: 'CREW',
          isCommitteeMember: false,
          showCbasToDispatch,
          askCbaAccess,
          assignedStewardCbaIds: [],
        })
        setState({ loaded: true, crewId: null, decision })
        return
      }

      if (!user) {
        let fallbackRole: AppRole = 'CREW'
        if (localRoleRaw) {
          fallbackRole = normalizeRole(localRoleRaw)
        } else if (isLocalhost) {
          fallbackRole = 'ADMIN'
        }
        const decision = evaluateCbaAccess({
          role: fallbackRole,
          isCommitteeMember: false,
          showCbasToDispatch,
          askCbaAccess,
          assignedStewardCbaIds: [],
        })
        setState({ loaded: true, crewId: null, decision })
        return
      }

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
      if (!active) return

      const appMetaRole =
        typeof user.app_metadata?.role === 'string' ? user.app_metadata.role : null
      const resolvedRole: AppRole = localRoleRaw
        ? normalizeRole(localRoleRaw)
        : normalizeRole(crewRow?.role || appMetaRole)
      const isCommitteeMember = Boolean(crewRow?.is_committee_member)

      const prelim = evaluateCbaAccess({
        role: resolvedRole,
        isCommitteeMember,
        showCbasToDispatch,
        askCbaAccess,
        assignedStewardCbaIds: [],
      })

      let assignedStewardCbaIds: string[] = []
      if (prelim.scope === 'NONE' && prelim.role !== 'DISPATCHER' && crewRow?.id) {
        assignedStewardCbaIds = await fetchClientAssignedStewardCbaIds(sb, String(crewRow.id))
        if (!active) return
      }

      const decision = evaluateCbaAccess({
        role: resolvedRole,
        isCommitteeMember,
        showCbasToDispatch,
        askCbaAccess,
        assignedStewardCbaIds,
      })

      setState({
        loaded: true,
        crewId: crewRow?.id ? String(crewRow.id) : null,
        decision,
      })
    }

    void resolveAccess()

    const { data: sub } = sb.auth.onAuthStateChange((_event, nextSession) => {
      syncCbaAuthCookie(nextSession?.access_token || null)
      void resolveAccess()
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [sb])

  const canAccessContract = useCallback(
    (masterContractId?: string | null) => canAccessMasterContract(state.decision, masterContractId),
    [state.decision]
  )

  return useMemo(
    () => ({
      ...state.decision,
      loaded: state.loaded,
      crewId: state.crewId,
      decision: state.decision,
      canAccessContract,
    }),
    [state, canAccessContract]
  )
}
