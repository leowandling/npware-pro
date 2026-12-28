'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  canUserEditEmployeeSkills,
  DEFAULT_SKILL_EDIT_SETTINGS,
  normalizeSkillEditSettings,
  type SkillEditPermissionSettings,
} from '@/lib/skillPermissions'
import { useUserPermissions } from '@/lib/useUserRole'
import type { AppRole } from '@/lib/ssnGovernance'

export interface UseSkillEditPermissionResult {
  settings: SkillEditPermissionSettings
  loaded: boolean
  role: AppRole
  isAdmin: boolean
  crewId: string | null
  canEditSkillsFor: (targetEmployeeId: string | number | null | undefined) => boolean
}

export function useSkillEditPermission(sb: SupabaseClient): UseSkillEditPermissionResult {
  const userPerms = useUserPermissions(sb)
  const [settings, setSettings] = useState<SkillEditPermissionSettings>(
    DEFAULT_SKILL_EDIT_SETTINGS
  )
  const [orgLoaded, setOrgLoaded] = useState(false)

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await sb.from('org_settings').select('*').limit(1).maybeSingle()
      if (!active) return
      setSettings(
        normalizeSkillEditSettings(
          data as {
            allow_employee_skill_self_edit?: unknown
            skill_edit_level?: unknown
            default_rules_json?: unknown
          } | null
        )
      )
      setOrgLoaded(true)
    })()

    return () => {
      active = false
    }
  }, [sb])

  const canEditSkillsFor = useCallback(
    (targetEmployeeId: string | number | null | undefined) =>
      canUserEditEmployeeSkills({
        role: userPerms.role,
        currentUserCrewId: userPerms.crewId,
        targetEmployeeId,
        settings,
      }),
    [userPerms.role, userPerms.crewId, settings]
  )

  return {
    settings,
    loaded: userPerms.loaded && orgLoaded,
    role: userPerms.role,
    isAdmin: userPerms.isAdmin,
    crewId: userPerms.crewId,
    canEditSkillsFor,
  }
}
