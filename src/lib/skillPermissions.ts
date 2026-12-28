import { normalizeRole, type AppRole } from '@/lib/ssnGovernance'

export type SkillEditLevel =
  | 'admin_only'
  | 'admin_dispatch'
  | 'admin_dispatch_steward'
  | 'all_users'

export type StaffSkillEditLevel = Exclude<SkillEditLevel, 'all_users'>

export interface SkillEditPermissionSettings {
  allow_employee_skill_self_edit: boolean
  skill_edit_level: SkillEditLevel
}

export const SKILL_EDIT_RESTRICTED_TOOLTIP = 'Skill editing restricted by Admin'

export const SKILL_EDIT_LEVEL_OPTIONS: ReadonlyArray<{
  value: SkillEditLevel
  label: string
  description: string
}> = [
  {
    value: 'admin_only',
    label: 'Admin Only',
    description: 'Only Admins can add or remove employee skills.',
  },
  {
    value: 'admin_dispatch',
    label: 'Admin & Dispatchers',
    description: 'Admins and Dispatchers can edit employee skills.',
  },
  {
    value: 'admin_dispatch_steward',
    label: 'Admin, Dispatchers & Stewards',
    description: 'Admins, Dispatchers, and Stewards can edit employee skills.',
  },
  {
    value: 'all_users',
    label: 'All Users (Crew Self-Service)',
    description: 'Staff can manage crew skills, and employees can add or remove their own skills.',
  },
] as const

export const DEFAULT_SKILL_EDIT_SETTINGS: SkillEditPermissionSettings = {
  allow_employee_skill_self_edit: false,
  skill_edit_level: 'admin_only',
}

export function normalizeSkillEditLevel(
  raw: unknown,
  fallback: SkillEditLevel = 'admin_only'
): SkillEditLevel {
  const norm = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  if (
    norm === 'admin_only' ||
    norm === 'admin_dispatch' ||
    norm === 'admin_dispatch_steward' ||
    norm === 'all_users'
  ) {
    return norm
  }
  return fallback
}

export function normalizeSkillEditSettings(
  orgSettingsRow?: {
    allow_employee_skill_self_edit?: unknown
    skill_edit_level?: unknown
    default_rules_json?: unknown
  } | null
): SkillEditPermissionSettings {
  if (!orgSettingsRow || typeof orgSettingsRow !== 'object') {
    return { ...DEFAULT_SKILL_EDIT_SETTINGS }
  }

  const rulesObj =
    orgSettingsRow.default_rules_json &&
    typeof orgSettingsRow.default_rules_json === 'object' &&
    !Array.isArray(orgSettingsRow.default_rules_json)
      ? (orgSettingsRow.default_rules_json as Record<string, unknown>)
      : {}

  const rawLevel =
    orgSettingsRow.skill_edit_level !== undefined && orgSettingsRow.skill_edit_level !== null
      ? orgSettingsRow.skill_edit_level
      : rulesObj.skill_edit_level

  const rawSelfEdit =
    orgSettingsRow.allow_employee_skill_self_edit !== undefined &&
    orgSettingsRow.allow_employee_skill_self_edit !== null
      ? orgSettingsRow.allow_employee_skill_self_edit
      : rulesObj.allow_employee_skill_self_edit

  const level = normalizeSkillEditLevel(
    rawLevel,
    rawSelfEdit === true ? 'all_users' : 'admin_only'
  )
  const allowSelfEdit =
    typeof rawSelfEdit === 'boolean' ? rawSelfEdit : level === 'all_users'

  return {
    allow_employee_skill_self_edit: allowSelfEdit || level === 'all_users',
    skill_edit_level: level,
  }
}

/**
 * Toggling the "Allow Employees to Add/Remove Own Skills" switch ON selects
 * `'all_users'`; toggling it OFF reverts to `lastStaffLevel` (default `'admin_only'`).
 */
export function applySelfEditToggle(
  enabled: boolean,
  lastStaffLevel: StaffSkillEditLevel = 'admin_only'
): SkillEditPermissionSettings {
  if (enabled) {
    return {
      allow_employee_skill_self_edit: true,
      skill_edit_level: 'all_users',
    }
  }
  const safeStaff =
    lastStaffLevel === 'admin_dispatch' || lastStaffLevel === 'admin_dispatch_steward'
      ? lastStaffLevel
      : 'admin_only'
  return {
    allow_employee_skill_self_edit: false,
    skill_edit_level: safeStaff,
  }
}

/**
 * Selecting one of the 4 permission levels keeps `allow_employee_skill_self_edit`
 * synchronized (`true` for `'all_users'`, `false` for staff-only tiers).
 */
export function applySkillEditLevelSelection(
  level: SkillEditLevel
): SkillEditPermissionSettings {
  const safe = normalizeSkillEditLevel(level, 'admin_only')
  return {
    allow_employee_skill_self_edit: safe === 'all_users',
    skill_edit_level: safe,
  }
}

export function canUserEditEmployeeSkills(params: {
  role?: AppRole | string | null
  currentUserCrewId?: string | number | null
  targetEmployeeId?: string | number | null
  settings: SkillEditPermissionSettings
}): boolean {
  const role = normalizeRole(params.role)
  const { settings } = params
  const level = normalizeSkillEditLevel(settings?.skill_edit_level, 'admin_only')
  const allowSelf = Boolean(settings?.allow_employee_skill_self_edit)

  if (role === 'ADMIN') return true

  const curId = params.currentUserCrewId != null ? String(params.currentUserCrewId).trim() : ''
  const targetId = params.targetEmployeeId != null ? String(params.targetEmployeeId).trim() : ''
  const isSelf = Boolean(curId && targetId && curId === targetId)

  if (level === 'admin_only') {
    return allowSelf && isSelf
  }

  if (level === 'admin_dispatch') {
    return role === 'DISPATCHER' || (allowSelf && isSelf)
  }

  if (level === 'admin_dispatch_steward') {
    return role === 'DISPATCHER' || role === 'STEWARD' || (allowSelf && isSelf)
  }

  if (level === 'all_users') {
    if (role === 'DISPATCHER' || role === 'STEWARD') return true
    return isSelf
  }

  return false
}
