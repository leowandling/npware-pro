'use client'
import { useEffect, useState } from 'react'
import { SupabaseClient } from '@supabase/supabase-js'
import { normalizeRole, type AppRole } from '@/lib/ssnGovernance'

export interface UserPermissions {
  role: AppRole
  isAdmin: boolean
  isCommitteeMember: boolean
  canManageSkills: boolean
  canViewFullSsn: boolean
  crewId: string | null
  loaded: boolean
}

export function useUserPermissions(sb: SupabaseClient): UserPermissions {
  const [perms, setPerms] = useState<UserPermissions>({
    role: 'CREW',
    isAdmin: false,
    isCommitteeMember: false,
    canManageSkills: true,
    canViewFullSsn: false,
    crewId: null,
    loaded: false,
  })

  useEffect(() => {
    let active = true
    ;(async () => {
      await Promise.resolve()
      if (!active) return
      const localRole = typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null

      if (localRole === 'TECH') {
        setPerms({
          role: 'CREW',
          isAdmin: false,
          isCommitteeMember: false,
          canManageSkills: false,
          canViewFullSsn: false,
          crewId: null,
          loaded: true,
        })
        return
      }

      const { data } = await sb.auth.getUser()
      if (!active) return
      if (!data?.user) {
        const isLocalAdmin = localRole === 'ADMIN'
        setPerms({
          role: isLocalAdmin ? 'ADMIN' : 'CREW',
          isAdmin: isLocalAdmin,
          isCommitteeMember: false,
          canManageSkills: true,
          canViewFullSsn: false,
          crewId: null,
          loaded: true,
        })
        return
      }

      const { data: me } = await sb
        .from('crew_members')
        .select('id, role, can_view_full_ssn, is_committee_member')
        .eq('auth_user_id', data.user.id)
        .maybeSingle()

      if (!active) return
      const resolvedRole = localRole ? normalizeRole(localRole) : normalizeRole(me?.role)
      const isAdmin = resolvedRole === 'ADMIN'
      const isCommitteeMember = Boolean(me?.is_committee_member)
      const canManageSkills = !me?.role || resolvedRole === 'ADMIN' || resolvedRole === 'DISPATCHER'
      // Full SSN visibility is strictly governed by the explicit can_view_full_ssn flag
      const canViewFullSsn = Boolean(me?.can_view_full_ssn) && resolvedRole !== 'CREW'

      setPerms({
        role: resolvedRole,
        isAdmin,
        isCommitteeMember,
        canManageSkills,
        canViewFullSsn,
        crewId: me?.id ? String(me.id) : null,
        loaded: true,
      })
    })()

    return () => {
      active = false
    }
  }, [sb])

  return perms
}

export function useCanManageSkills(sb: SupabaseClient) {
  return useUserPermissions(sb).canManageSkills
}

export function useIsAdmin(sb: SupabaseClient) {
  return useUserPermissions(sb).isAdmin
}

export function useCanViewFullSsn(sb: SupabaseClient) {
  return useUserPermissions(sb).canViewFullSsn
}
