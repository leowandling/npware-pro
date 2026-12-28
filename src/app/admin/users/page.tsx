'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import AdminSubNav from '@/components/AdminSubNav'
import { HelpBubble } from '@/components/HelpBubble'
import HelpTip from '@/components/HelpTip'
import {
  formatMaskedSsn,
  isElevatedRole,
  normalizeRole,
  type AppRole,
} from '@/lib/ssnGovernance'
import { useUserPermissions } from '@/lib/useUserRole'
import type { TableRow } from '@/lib/supabase'

type ExtendedRole = AppRole | 'EMPLOYER'

const ROLE_OPTIONS: readonly ExtendedRole[] = ['ADMIN', 'DISPATCHER', 'STEWARD', 'CREW', 'EMPLOYER'] as const

interface UnifiedUserRow {
  id: string // crew_members.id or profile id
  crew_member_id: string | null
  profile_id: string | null
  auth_user_id: string | null
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  preferred_contact_method?: string | null
  sen_number: number | null
  role: ExtendedRole
  can_view_full_ssn: boolean
  is_committee_member: boolean
  last4_ssn: string | null
  active: boolean | null
  has_profile: boolean
  profile_data?: any
}

interface SecurityAuditDetails {
  user_name?: string
  previous_role?: string
  new_role?: string
  previous_can_view_full_ssn?: boolean
  new_can_view_full_ssn?: boolean
  ssn_mask_default?: boolean
  [key: string]: unknown
}

interface SecurityAuditLogRow {
  id: string
  action: string
  details: SecurityAuditDetails | null
  created_at: string
  actor_crew_id: string | null
  target_crew_id: string | null
}

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

function parseBoolean(val: unknown): boolean {
  if (val === true || val === 1 || val === 'true' || val === '1' || val === 'yes' || val === 'YES') {
    return true
  }
  return false
}

const ROLE_BADGE_STYLES: Record<string, string> = {
  ADMIN: 'border-rose-500/50 bg-rose-950/70 text-rose-200',
  DISPATCHER: 'border-cyan-500/50 bg-cyan-950/70 text-cyan-200',
  STEWARD: 'border-amber-500/50 bg-amber-950/70 text-amber-200',
  EMPLOYER: 'border-indigo-500/50 bg-indigo-950/70 text-indigo-200',
  CREW: 'border-slate-700 bg-slate-900 text-slate-300',
}

async function fetchAllCrewMembers(client: typeof sb) {
  let allRows: any[] = []
  let from = 0
  const pageSize = 1000
  let keepFetching = true
  let lastError: any = null

  while (keepFetching && from <= 4000) {
    const { data, error } = await client
      .from('crew_members')
      .select('*')
      .order('last_name', { ascending: true })
      .range(from, from + pageSize - 1)

    if (error) {
      lastError = error
      keepFetching = false
      break
    }
    if (!data || data.length === 0) {
      keepFetching = false
      break
    }
    allRows = allRows.concat(data)
    if (data.length < pageSize) {
      keepFetching = false
    } else {
      from += pageSize
    }
  }
  return { data: allRows, error: lastError }
}

async function fetchAllProfiles(client: typeof sb) {
  try {
    let allRows: any[] = []
    let from = 0
    const pageSize = 1000
    let keepFetching = true

    while (keepFetching) {
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .range(from, from + pageSize - 1)

      if (error || !data || data.length === 0) {
        keepFetching = false
        break
      }
      allRows = allRows.concat(data)
      if (data.length < pageSize) {
        keepFetching = false
      } else {
        from += pageSize
      }
    }
    return allRows
  } catch {
    return []
  }
}

export default function AdminUsersSecurityPage() {
  const perms = useUserPermissions(sb)
  const [org, setOrg] = useState<TableRow<'org_settings'> | null>(null)
  const [unifiedUsers, setUnifiedUsers] = useState<UnifiedUserRow[]>([])
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogRow[]>([])
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ELEVATED' | 'ADMIN' | 'DISPATCHER' | 'STEWARD' | 'CREW' | 'EMPLOYER'>('ALL')
  const [searchTerm, setSearchTerm] = useState('')

  // Smart Combobox State
  const [comboboxQuery, setComboboxQuery] = useState('')
  const [selectedUser, setSelectedUser] = useState<UnifiedUserRow | null>(null)
  const [isComboboxOpen, setIsComboboxOpen] = useState(false)
  const [comboboxHighlightIdx, setComboboxHighlightIdx] = useState(0)
  const comboboxRef = useRef<HTMLDivElement>(null)

  // Assignment / Provisioning state
  const [assignRole, setAssignRole] = useState<ExtendedRole>('ADMIN')
  const [assignSsn, setAssignSsn] = useState(true)
  const [assignCommittee, setAssignCommittee] = useState(false)
  const [assigning, setAssigning] = useState(false)

  const [busyId, setBusyId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 3500)
  }

  const loadData = async () => {
    setErrMsg(null)
    const [orgRes, crewRes, profileRows, logRes] = await Promise.all([
      sb.from('org_settings').select('*').limit(1).maybeSingle(),
      fetchAllCrewMembers(sb),
      fetchAllProfiles(sb),
      sb
        .from('security_audit_logs')
        .select('id, action, details, created_at, actor_crew_id, target_crew_id')
        .order('created_at', { ascending: false })
        .limit(50),
    ])

    if (orgRes.error) setErrMsg(`Org settings load failed: ${orgRes.error.message}`)
    if (crewRes.error) {
      setErrMsg((prev) => (prev ? `${prev} | Crew load failed: ${crewRes.error.message}` : `Crew load failed: ${crewRes.error.message}`))
    }

    const crewRows = crewRes.data || []

    const profileMapByCrewId = new Map<string, any>()
    const profileMapByEmail = new Map<string, any>()
    const profileMapById = new Map<string, any>()

    for (const p of profileRows) {
      if (p.crew_member_id) profileMapByCrewId.set(String(p.crew_member_id), p)
      if (p.email) profileMapByEmail.set(String(p.email).toLowerCase().trim(), p)
      if (p.id) profileMapById.set(String(p.id), p)
    }

    const merged: UnifiedUserRow[] = []
    const matchedProfileIds = new Set<string>()

    for (const c of crewRows) {
      const cId = String(c.id)
      const cEmail = c.email ? String(c.email).toLowerCase().trim() : ''
      const cAuthId = c.auth_user_id ? String(c.auth_user_id) : ''

      let matchedProfile = profileMapByCrewId.get(cId) || (cAuthId ? profileMapById.get(cAuthId) : null) || (cEmail ? profileMapByEmail.get(cEmail) : null)

      if (matchedProfile && matchedProfile.id) {
        matchedProfileIds.add(String(matchedProfile.id))
      }

      const hasProfile = Boolean(matchedProfile)
      const roleStr = String(matchedProfile?.role || c.role || 'CREW').toUpperCase() as ExtendedRole

      let lastName = c.last_name ? String(c.last_name).trim() : ''
      let firstName = c.first_name ? String(c.first_name).trim() : ''
      if (!lastName && !firstName) {
        if (c.full_name) {
          const parts = String(c.full_name).trim().split(/\s+/)
          lastName = parts.pop() || ''
          firstName = parts.join(' ') || ''
        } else if (c.email) {
          lastName = String(c.email)
          firstName = ''
        } else {
          lastName = 'Unknown'
          firstName = 'Crew'
        }
      }

      merged.push({
        id: cId,
        crew_member_id: cId,
        profile_id: matchedProfile?.id || null,
        auth_user_id: c.auth_user_id || matchedProfile?.id || null,
        first_name: firstName,
        last_name: lastName,
        email: c.email || matchedProfile?.email || null,
        phone: c.phone || matchedProfile?.phone || null,
        preferred_contact_method: c.preferred_contact_method || matchedProfile?.preferred_contact_method || null,
        sen_number: c.sen_number != null ? Number(c.sen_number) : null,
        role: roleStr,
        can_view_full_ssn: parseBoolean(c.can_view_full_ssn ?? matchedProfile?.can_view_full_ssn),
        is_committee_member: parseBoolean(c.is_committee_member ?? matchedProfile?.is_committee_member),
        last4_ssn: c.last4_ssn || null,
        active: c.active !== false,
        has_profile: hasProfile,
        profile_data: matchedProfile || null,
      })
    }

    for (const p of profileRows) {
      if (matchedProfileIds.has(String(p.id))) continue
      merged.push({
        id: String(p.id),
        crew_member_id: p.crew_member_id ? String(p.crew_member_id) : null,
        profile_id: String(p.id),
        auth_user_id: String(p.id),
        first_name: p.first_name || 'Auth',
        last_name: p.last_name || 'User',
        email: p.email || null,
        phone: p.phone || null,
        preferred_contact_method: p.preferred_contact_method || null,
        sen_number: null,
        role: String(p.role || 'CREW').toUpperCase() as ExtendedRole,
        can_view_full_ssn: parseBoolean(p.can_view_full_ssn),
        is_committee_member: parseBoolean(p.is_committee_member),
        last4_ssn: null,
        active: true,
        has_profile: true,
        profile_data: p,
      })
    }

    merged.sort((a, b) => {
      const cmp = (a.last_name || '').localeCompare(b.last_name || '', undefined, { sensitivity: 'accent' })
      if (cmp !== 0) return cmp
      return (a.first_name || '').localeCompare(b.first_name || '', undefined, { sensitivity: 'accent' })
    })

    setOrg(orgRes.data || null)
    setUnifiedUsers(merged)
    setAuditLogs(logRes.data || [])
  }

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadData()
    })
    return () => {
      active = false
    }
  }, [])

  // Close combobox when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setIsComboboxOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Ranked search logic for combobox
  const rankedComboboxResults = useMemo(() => {
    const q = comboboxQuery.trim().toLowerCase()
    if (!q) return unifiedUsers.slice(0, 100)

    const scored = unifiedUsers.map((u) => {
      const lastName = (u.last_name || '').toLowerCase()
      const firstName = (u.first_name || '').toLowerCase()
      const email = (u.email || '').toLowerCase()
      const senStr = u.sen_number != null ? String(u.sen_number) : ''
      const fullName = `${lastName} ${firstName}`

      let score = 0
      if (lastName.startsWith(q)) score += 1000
      else if (firstName.startsWith(q)) score += 800
      else if (fullName.startsWith(q)) score += 750
      else if (email.startsWith(q)) score += 700
      else if (lastName.includes(q)) score += 500
      else if (firstName.includes(q)) score += 400
      else if (email.includes(q)) score += 300
      else if (senStr.includes(q)) score += 200
      else score = -1

      return { u, score }
    })

    return scored
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || (a.u.last_name || '').localeCompare(b.u.last_name || ''))
      .map((item) => item.u)
  }, [unifiedUsers, comboboxQuery])

  async function logSecurityAction(
    action: string,
    targetCrewId: string | null,
    details: Record<string, unknown>
  ) {
    await sb.from('security_audit_logs').insert({
      actor_crew_id: perms.crewId || null,
      target_crew_id: targetCrewId,
      action,
      details,
    })
  }

  async function toggleSsnMaskDefault(nextVal: boolean) {
    if (!org?.id) return
    setBusyId('ssn-mask-default')
    setErrMsg(null)
    const { error } = await sb
      .from('org_settings')
      .update({ ssn_mask_default: nextVal })
      .eq('id', org.id)
    setBusyId(null)
    if (error) {
      setErrMsg(`Update failed: ${error.message}`)
      return
    }
    setOrg({ ...org, ssn_mask_default: nextVal })
    await logSecurityAction('ORG_SSN_MASK_DEFAULT_CHANGED', null, { ssn_mask_default: nextVal })
    flash(nextVal ? 'L4 SSN masking enforced by default across standard UI views' : 'Updated default SSN masking policy')
    void loadData()
  }

  async function handleAssignUserPermissions(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedUser) {
      setErrMsg('Please select a valid employee from the combobox.')
      return
    }

    setAssigning(true)
    setErrMsg(null)

    const effectiveFullSsn = assignRole === 'CREW' ? false : assignSsn
    const crewIdToUpdate = selectedUser.crew_member_id || selectedUser.id

    if (crewIdToUpdate) {
      const { error: crewErr } = await sb
        .from('crew_members')
        .update({
          role: assignRole,
          can_view_full_ssn: effectiveFullSsn,
          is_committee_member: assignCommittee,
          active: true,
        })
        .eq('id', crewIdToUpdate)

      if (crewErr) {
        setAssigning(false)
        setErrMsg(`Failed to update crew member: ${crewErr.message}`)
        return
      }
    }

    if (selectedUser.profile_id || selectedUser.auth_user_id) {
      const profileTargetId = selectedUser.profile_id || selectedUser.auth_user_id
      try {
        await sb.from('profiles').update({
          role: assignRole,
          can_view_full_ssn: effectiveFullSsn,
          is_committee_member: assignCommittee,
        }).eq('id', profileTargetId)
      } catch {
        // optional
      }
    } else {
      try {
        await sb.from('profiles').upsert({
          id: crewIdToUpdate,
          crew_member_id: crewIdToUpdate,
          first_name: selectedUser.first_name,
          last_name: selectedUser.last_name,
          email: selectedUser.email,
          role: assignRole,
        }, { onConflict: 'id' })
      } catch {
        // optional
      }
    }

    setAssigning(false)
    await logSecurityAction('USER_ACCOUNT_PROVISIONED', crewIdToUpdate, {
      user_name: `${selectedUser.last_name || ''}, ${selectedUser.first_name || ''}`.trim(),
      role: assignRole,
      email: selectedUser.email,
      can_view_full_ssn: effectiveFullSsn,
      is_committee_member: assignCommittee,
      note: selectedUser.has_profile ? 'Updated existing profile' : 'Crew roster saved; pending Auth profile creation',
    })

    flash(`Successfully assigned ${assignRole} role to ${selectedUser.first_name} ${selectedUser.last_name}!`)
    setSelectedUser(null)
    setComboboxQuery('')
    setAssignRole('ADMIN')
    setAssignSsn(true)
    setAssignCommittee(false)
    void loadData()
  }

  async function updateUserSecurity(
    user: UnifiedUserRow,
    nextRole: ExtendedRole,
    nextCanViewFullSsn: boolean,
    nextIsCommitteeMember?: boolean
  ) {
    const currentAdminCount = unifiedUsers.filter((u) => (u.role || 'crew').toLowerCase().trim() === 'admin').length
    const isDemotingAdmin = (user.role || 'crew').toLowerCase().trim() === 'admin' && nextRole.toLowerCase() !== 'admin'
    if (isDemotingAdmin && currentAdminCount <= 2) {
      setErrMsg(
        `Cannot demote ${user.last_name}, ${user.first_name}: NPware Pro requires at least 2 active Admin accounts to prevent administrative lockout.`
      )
      return
    }

    const effectiveFullSsn = nextRole.toLowerCase() === 'crew' ? false : nextCanViewFullSsn
    const effectiveCommittee =
      nextIsCommitteeMember !== undefined
        ? nextIsCommitteeMember
        : Boolean(user.is_committee_member)
    setBusyId(String(user.id))
    setErrMsg(null)

    const crewMemberId = user.crew_member_id || (!user.has_profile ? user.id : null)
    const profileId = user.profile_id || user.auth_user_id || (user.has_profile ? user.id : null)

    let updateFailed = false

    if (crewMemberId) {
      const { error: crewErr } = await sb
        .from('crew_members')
        .update({
          role: nextRole,
          can_view_full_ssn: effectiveFullSsn,
          is_committee_member: effectiveCommittee,
        })
        .eq('id', crewMemberId)

      if (crewErr) {
        updateFailed = true
        setBusyId(null)
        setErrMsg(`Could not update crew member: ${crewErr.message}`)
        return
      }
    }

    if (profileId) {
      const { error: profileErr } = await sb
        .from('profiles')
        .update({
          role: nextRole,
          can_view_full_ssn: effectiveFullSsn,
          is_committee_member: effectiveCommittee,
        })
        .eq('id', profileId)

      if (profileErr) {
        updateFailed = true
        setBusyId(null)
        setErrMsg(`Could not update profile: ${profileErr.message}`)
        return
      }
    } else if (user.email) {
      const { error: profileErr } = await sb
        .from('profiles')
        .update({
          role: nextRole,
          can_view_full_ssn: effectiveFullSsn,
          is_committee_member: effectiveCommittee,
        })
        .eq('email', user.email)

      if (profileErr) {
        updateFailed = true
        setBusyId(null)
        setErrMsg(`Could not update profile by email: ${profileErr.message}`)
        return
      }
    }

    if (updateFailed) return

    setUnifiedUsers((prev) =>
      prev.map((u) => {
        if (
          u.id === user.id ||
          (user.crew_member_id && u.crew_member_id === user.crew_member_id) ||
          (user.profile_id && u.profile_id === user.profile_id)
        ) {
          return {
            ...u,
            role: nextRole,
            can_view_full_ssn: effectiveFullSsn,
            is_committee_member: effectiveCommittee,
          }
        }
        return u
      })
    )

    setBusyId(null)
    await logSecurityAction('USER_SECURITY_UPDATED', crewMemberId || profileId, {
      user_name: `${user.last_name || ''}, ${user.first_name || ''}`.trim(),
      previous_role: (user.role || 'crew').toLowerCase(),
      new_role: nextRole,
      previous_can_view_full_ssn: Boolean(user.can_view_full_ssn),
      new_can_view_full_ssn: effectiveFullSsn,
      previous_is_committee_member: Boolean(user.is_committee_member),
      new_is_committee_member: effectiveCommittee,
      has_profile: user.has_profile,
    })

    if (nextRole.toLowerCase() === 'crew' && !effectiveFullSsn && !effectiveCommittee) {
      flash(`Successfully reset role for ${user.last_name}, ${user.first_name} to Crew.`)
    } else {
      flash(
        `Updated ${user.last_name}, ${user.first_name} -> ${nextRole}${effectiveCommittee ? ' + Committee' : ''}${effectiveFullSsn ? ' (Full SSN)' : ''}`
      )
    }
    void loadData()
  }

  async function handleSendReset(user: UnifiedUserRow) {
    const pref = String(user.preferred_contact_method || '').toLowerCase()
    const hasPhone = Boolean(user.phone)
    const hasEmail = Boolean(user.email)

    let channel = 'Email'
    let err: any = null

    if ((pref === 'sms' || pref === 'phone') && hasPhone) {
      channel = 'SMS'
      const { error } = await sb.auth.signInWithOtp({ phone: user.phone! })
      err = error
    } else if (hasEmail) {
      channel = 'Email'
      const { error } = await sb.auth.resetPasswordForEmail(user.email!, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      })
      err = error
    } else if (hasPhone) {
      channel = 'SMS'
      const { error } = await sb.auth.signInWithOtp({ phone: user.phone! })
      err = error
    } else {
      setErrMsg(`Cannot send reset: User ${user.last_name}, ${user.first_name} has neither email nor phone configured.`)
      return
    }

    if (err) {
      setErrMsg(`Failed to send password reset via ${channel}: ${err.message}`)
      return
    }

    await logSecurityAction('PASSWORD_RESET_SENT', user.crew_member_id || user.id, {
      user_name: `${user.last_name || ''}, ${user.first_name || ''}`.trim(),
      email: user.email,
      phone: user.phone,
      channel,
    })

    flash(`Password reset sent via ${channel}!`)
    await loadData()
  }

  const filteredUsers = useMemo(() => {
    return unifiedUsers.filter((u) => {
      const normalizedRole = (u.role || 'crew').toLowerCase().trim()
      const isCommittee = parseBoolean(u.is_committee_member)
      const isElevated = ['admin', 'dispatcher', 'steward'].includes(normalizedRole) || isCommittee
      const isEmployer = normalizedRole === 'employer'

      if (roleFilter === 'ELEVATED') {
        if (!isElevated) return false
      } else if (roleFilter === 'ADMIN') {
        if (normalizedRole !== 'admin') return false
      } else if (roleFilter === 'DISPATCHER') {
        if (normalizedRole !== 'dispatcher') return false
      } else if (roleFilter === 'STEWARD') {
        if (normalizedRole !== 'steward') return false
      } else if (roleFilter === 'CREW') {
        if (isElevated || isEmployer || normalizedRole !== 'crew') return false
      } else if (roleFilter === 'EMPLOYER') {
        if (!isEmployer) return false
      }

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase()
        const name = `${u.last_name || ''}, ${u.first_name || ''}`.toLowerCase()
        const email = (u.email || '').toLowerCase()
        const rStr = normalizedRole
        if (!name.includes(q) && !email.includes(q) && !rStr.includes(q)) return false
      }
      return true
    })
  }, [unifiedUsers, roleFilter, searchTerm])

  const counts = useMemo(() => {
    const out = { ADMIN: 0, DISPATCHER: 0, STEWARD: 0, CREW: 0, EMPLOYER: 0, FULL_SSN: 0, ACTIVE_LOGINS: 0 }
    for (const u of unifiedUsers) {
      const r = String(u.role).toUpperCase()
      if (r === 'ADMIN') out.ADMIN++
      else if (r === 'DISPATCHER') out.DISPATCHER++
      else if (r === 'STEWARD') out.STEWARD++
      else if (r === 'EMPLOYER') out.EMPLOYER++
      else out.CREW++

      if (u.can_view_full_ssn) out.FULL_SSN++
      if (u.has_profile || u.auth_user_id) out.ACTIVE_LOGINS++
    }
    return out
  }, [unifiedUsers])

  const userNameMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const u of unifiedUsers) {
      m.set(String(u.crew_member_id || u.id), `${u.last_name || ''}, ${u.first_name || ''}`.trim())
    }
    return m
  }, [unifiedUsers])

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-4 text-xs text-slate-100">
      <AdminSubNav />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-white">Users, Crew Roster &amp; Security Directory</h1>
          <p className="text-xs text-slate-400">
            Unified directory combining full crew roster members and auth profiles with granular permission controls.
          </p>
        </div>
        {msg && (
          <span className="rounded border border-emerald-500/40 bg-emerald-950/80 px-3 py-1 font-semibold text-emerald-300">
            {msg}
          </span>
        )}
      </div>

      {errMsg && (
        <div className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-rose-200 font-semibold">
          {errMsg}
        </div>
      )}

      {counts.ADMIN < 2 && (
        <div className="rounded border border-amber-500/50 bg-amber-950/60 px-3 py-2 text-amber-200">
          ⚠️ <strong>Lockout Protection Warning:</strong> Fewer than 2 active Admin accounts detected ({counts.ADMIN} active). NPware Pro requires at least 2 active Admin accounts to prevent administrative lockout.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-lg border border-rose-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-rose-300">Admins</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.ADMIN}</div>
        </div>
        <div className="rounded-lg border border-cyan-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-cyan-300">Dispatchers</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.DISPATCHER}</div>
        </div>
        <div className="rounded-lg border border-amber-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-amber-300">Stewards</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.STEWARD}</div>
        </div>
        <div className="rounded-lg border border-slate-700 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-slate-300">Crew / Techs</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.CREW}</div>
        </div>
        <div className="rounded-lg border border-emerald-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-emerald-300">Active Logins</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.ACTIVE_LOGINS} / {unifiedUsers.length}</div>
        </div>
      </div>

      {/* SSN Privacy & Masking Policy */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
              SSN Masking &amp; Privacy Governance
              <HelpTip title="SSN Masking Policy">
                All standard UI views (Crew Directory, Dispatch, Steward Grid, and Printable Sign-In Sheets) mask SSNs to L4 (<code>***-**-1234</code>). Only users explicitly granted <code>can_view_full_ssn</code> below see the Full SSN reveal toggle on authorized Admin Payroll Reports.
              </HelpTip>
            </h2>
            <p className="text-[11px] text-slate-400">
              Preview with current policy:{' '}
              <span className="font-mono font-bold text-cyan-300">
                {formatMaskedSsn('123456789', { canViewFullSsn: false, maskDefault: org?.ssn_mask_default !== false })}
              </span>
            </p>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-semibold text-slate-100 cursor-pointer">
            <input
              type="checkbox"
              disabled={!org || busyId === 'ssn-mask-default'}
              checked={org?.ssn_mask_default !== false}
              onChange={(e) => void toggleSsnMaskDefault(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
            <span>Enforce L4-Masked SSN Default (***-**-1234) in Standard UI &amp; Reports</span>
          </label>
        </div>
      </div>

      {/* Smart Type-Ahead Employee / User Combobox Assignment */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-emerald-300">Assign Role &amp; Permissions to Employee / User</h2>
          <span className="text-[11px] text-slate-400">Search roster with type-ahead ranked matching</span>
        </div>

        <form onSubmit={handleAssignUserPermissions} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6 space-y-1.5 relative" ref={comboboxRef}>
            <label className="block text-[11px] font-bold text-slate-300">Employee / User Search</label>
            <div className="relative">
              <input
                type="text"
                value={selectedUser ? `${selectedUser.last_name}, ${selectedUser.first_name} (${selectedUser.email || 'No email'})` : comboboxQuery}
                onChange={(e) => {
                  setSelectedUser(null)
                  setComboboxQuery(e.target.value)
                  setIsComboboxOpen(true)
                  setComboboxHighlightIdx(0)
                }}
                onFocus={() => setIsComboboxOpen(true)}
                onKeyDown={(e) => {
                  if (!isComboboxOpen) {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setIsComboboxOpen(true)
                    return
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setComboboxHighlightIdx((prev) => Math.min(prev + 1, rankedComboboxResults.length - 1))
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setComboboxHighlightIdx((prev) => Math.max(prev - 1, 0))
                  } else if (e.key === 'Enter') {
                    e.preventDefault()
                    const chosen = rankedComboboxResults[comboboxHighlightIdx]
                    if (chosen) {
                      setSelectedUser(chosen)
                      setComboboxQuery('')
                      setIsComboboxOpen(false)
                    }
                  } else if (e.key === 'Escape') {
                    setIsComboboxOpen(false)
                  }
                }}
                placeholder="Type last name, first name, email, or sen #..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
              />
              {selectedUser && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUser(null)
                    setComboboxQuery('')
                  }}
                  className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-white"
                >
                  ✕ Clear
                </button>
              )}
            </div>

            {isComboboxOpen && (
              <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-cyan-500/40 bg-slate-950 shadow-2xl divide-y divide-slate-800">
                <div className="px-3 py-1.5 bg-slate-900 text-[10px] font-bold text-slate-400 border-b border-slate-800 flex justify-between items-center sticky top-0 z-10">
                  <span>Showing {rankedComboboxResults.length} of {unifiedUsers.length} crew/users</span>
                  <span>Use ↑↓ and Enter</span>
                </div>
                {rankedComboboxResults.length === 0 ? (
                  <div className="p-3 text-center text-slate-400">No matching employees found.</div>
                ) : (
                  rankedComboboxResults.map((u, idx) => {
                    const isHighlighted = idx === comboboxHighlightIdx
                    const listSen = u.sen_number != null ? `Sen #${u.sen_number}` : 'No Sen#'
                    return (
                      <div
                        key={u.id}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          setSelectedUser(u)
                          setComboboxQuery('')
                          setIsComboboxOpen(false)
                        }}
                        onMouseEnter={() => setComboboxHighlightIdx(idx)}
                        className={`cursor-pointer px-3 py-2 transition ${
                          isHighlighted ? 'bg-cyan-950/80 text-cyan-200' : 'hover:bg-slate-900 text-slate-200'
                        }`}
                      >
                        <div className="font-bold text-white">
                          {u.last_name}, {u.first_name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {u.email || 'No email'} &bull; {listSen} &bull; Role: <span className="font-semibold text-cyan-300">{u.role}</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            )}
            {!selectedUser && (
              <div className="text-[10px] text-slate-400">Use arrow keys and Enter to select from dropdown.</div>
            )}
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-300">Assigned Role</label>
            <select
              value={assignRole}
              onChange={(e) => setAssignRole(e.target.value as ExtendedRole)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-semibold text-cyan-200"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-300">CBA Committee Access</label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200 cursor-pointer h-[38px]">
              <input
                type="checkbox"
                checked={assignCommittee}
                onChange={(e) => setAssignCommittee(e.target.checked)}
                className="accent-cyan-400 h-4 w-4"
              />
              <span>Committee Member</span>
            </label>
          </div>

          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={assignSsn}
                onChange={(e) => setAssignSsn(e.target.checked)}
                className="accent-rose-400 h-4 w-4"
              />
              <span>Grant Full-SSN Report Access on Assignment</span>
            </label>
            <button
              type="submit"
              disabled={assigning || !selectedUser}
              className="rounded bg-emerald-500 px-4 py-2 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {assigning ? 'Saving Permissions...' : 'Save & Assign Role'}
            </button>
          </div>
        </form>
      </div>

      {/* Security Directory & Crew Roster Table */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-amber-300">
            Security Directory &amp; Crew Roster ({filteredUsers.length} of {unifiedUsers.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by name, email, or role..."
              className="rounded-md border border-slate-700 bg-slate-950 px-3 py-1 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'ELEVATED', 'ADMIN', 'DISPATCHER', 'STEWARD', 'CREW', 'EMPLOYER'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setRoleFilter(tab)}
                  className={`rounded-md px-2.5 py-1 font-bold transition ${
                    roleFilter === tab
                      ? 'bg-cyan-500 text-slate-950'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-700">
          <table className="w-full text-left">
            <thead className="bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="p-2.5">Account Status</th>
                <th className="p-2.5">Name (Last, First)</th>
                <th className="p-2.5">Email</th>
                <th className="p-2.5">List / Sen#</th>
                <th className="p-2.5">Role</th>
                <th className="p-2.5">
                  <span className="inline-flex items-center gap-1">
                    <span>Committee</span>
                    <HelpBubble
                      title="Committee Member (CBA Access)"
                      text="Allows named Bargaining/Executive Committee members on the roster to view all Master CBA PDFs and use Ask Your CBA."
                    />
                  </span>
                </th>
                <th className="p-2.5">Full SSN Report</th>
                <th className="p-2.5">Masked SSN</th>
                <th className="p-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/60">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-400">
                    No users match this filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const role = String(u.role).toUpperCase()
                  const isBusy = busyId === String(u.id)
                  return (
                    <tr key={u.id} className="hover:bg-slate-900/70">
                      <td className="p-2.5">
                        {u.has_profile || u.auth_user_id ? (
                          <span className="rounded border border-emerald-500/40 bg-emerald-950/70 px-2 py-0.5 font-bold text-emerald-300">
                            Active Login
                          </span>
                        ) : (
                          <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400">
                            Crew Roster Only
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-bold text-white">
                        {u.last_name}, {u.first_name}
                      </td>
                      <td className="p-2.5 text-slate-200">{u.email || '—'}</td>
                      <td className="p-2.5 font-mono text-amber-300">
                        {u.sen_number != null ? `#${u.sen_number}` : '—'}
                      </td>
                      <td className="p-2.5">
                        <select
                          disabled={isBusy}
                          value={role}
                          onChange={(e) =>
                            void updateUserSecurity(u, e.target.value as ExtendedRole, Boolean(u.can_view_full_ssn))
                          }
                          className={`rounded border px-2 py-1 font-bold ${ROLE_BADGE_STYLES[role] || ROLE_BADGE_STYLES.CREW}`}
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt} className="bg-slate-900 text-white">
                              {opt.toLowerCase()}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isBusy}
                            checked={Boolean(u.is_committee_member)}
                            onChange={(e) =>
                              void updateUserSecurity(
                                u,
                                role as ExtendedRole,
                                Boolean(u.can_view_full_ssn),
                                e.target.checked
                              )
                            }
                            className="h-4 w-4 accent-cyan-400"
                          />
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              u.is_committee_member
                                ? 'bg-cyan-950/90 border border-cyan-500/50 text-cyan-200'
                                : 'bg-slate-900 border border-slate-700 text-slate-400'
                            }`}
                          >
                            {u.is_committee_member ? 'ON' : 'Default'}
                          </span>
                        </label>
                      </td>
                      <td className="p-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isBusy || role === 'CREW'}
                            checked={Boolean(u.can_view_full_ssn)}
                            onChange={(e) => void updateUserSecurity(u, role as ExtendedRole, e.target.checked)}
                            className="h-4 w-4 accent-rose-400"
                          />
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              u.can_view_full_ssn
                                ? 'bg-rose-950/90 border border-rose-500/50 text-rose-200'
                                : 'bg-slate-900 border border-slate-700 text-slate-400'
                            }`}
                          >
                            {u.can_view_full_ssn ? 'ON' : 'Masked'}
                          </span>
                        </label>
                      </td>
                      <td className="p-2.5 font-mono text-slate-300">
                        {formatMaskedSsn(u.last4_ssn, { canViewFullSsn: false, maskDefault: true })}
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy || (!u.email && !u.phone)}
                          onClick={() => void handleSendReset(u)}
                          className="rounded border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1 font-semibold text-cyan-200 hover:bg-cyan-900 disabled:opacity-50"
                          title={u.email || u.phone ? `Send password reset via ${u.preferred_contact_method === 'sms' || u.preferred_contact_method === 'phone' ? 'SMS' : 'Email'}` : 'No contact info'}
                        >
                          Send Reset
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateUserSecurity(u, 'CREW', false, false)}
                          className="rounded border border-rose-500/40 bg-rose-950/50 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-900 disabled:opacity-50"
                        >
                          Reset Role
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Security Audit Log */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-2.5">
        <h2 className="text-sm font-bold text-slate-200">Recent Security &amp; Permission Audit Log</h2>
        {auditLogs.length === 0 ? (
          <div className="rounded border border-dashed border-slate-700 bg-slate-950/50 p-4 text-center text-slate-400">
            No security or permission changes logged yet.
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950/60">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div className="space-y-0.5">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono font-bold text-cyan-300">
                    {log.action}
                  </span>{' '}
                  <span className="text-slate-200">
                    {log.details?.user_name || (log.target_crew_id ? userNameMap.get(String(log.target_crew_id)) : 'Organization Policy')}
                  </span>
                  {log.details?.new_role && (
                    <span className="ml-2 text-slate-400">
                      Role: {log.details.previous_role} &rarr; <strong className="text-white">{log.details.new_role}</strong>
                      {' | '}Full SSN: {log.details.new_can_view_full_ssn ? 'ON' : 'OFF'}
                    </span>
                  )}
                  {typeof log.details?.ssn_mask_default === 'boolean' && (
                    <span className="ml-2 text-slate-400">
                      ssn_mask_default = <strong className="text-white">{String(log.details.ssn_mask_default)}</strong>
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-500">
                  {log.created_at ? new Date(log.created_at).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
