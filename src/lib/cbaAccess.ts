import { normalizeRole, type AppRole } from '@/lib/ssnGovernance'

/**
 * Same-site cookie synced from the client's active Supabase session access_token
 * so native `<a href="/api/contracts/[id]/pdf" target="_blank">` browser navigations
 * transmit a verifiable JWT to server-side CBA access checks.
 */
export const CBA_AUTH_COOKIE_NAME = 'npware_sb_token'

export type CbaAccessScope = 'ALL' | 'STEWARD_ASSIGNED' | 'NONE'

export interface CbaAccessInput {
  role?: AppRole | string | null
  isCommitteeMember?: boolean | null
  showCbasToDispatch?: boolean | null
  askCbaAccess?: string | null
  assignedStewardCbaIds?: Iterable<string | null | undefined> | null
}

export interface CbaAccessDecision {
  scope: CbaAccessScope
  role: AppRole
  isAdmin: boolean
  isCommitteeMember: boolean
  showCbasToDispatch: boolean
  askCbaAccess: string
  canViewAnyCba: boolean
  canBrowseAllCbas: boolean
  /**
   * Populated when `scope === 'STEWARD_ASSIGNED'`.
   * Empty array when `scope === 'ALL'` (unrestricted) or `scope === 'NONE'` (blocked).
   */
  allowedContractIds: string[]
  reason: string
}

const EXCLUDED_ASSIGNMENT_STATUSES = new Set([
  'declined',
  'cancelled',
  'canceled',
  'released',
  'removed',
  'no_show',
  'noshow',
  'deleted',
])

export function isActiveStewardAssignmentStatus(status?: string | null): boolean {
  const norm = String(status || '')
    .trim()
    .toLowerCase()
  if (!norm) return true
  return !EXCLUDED_ASSIGNMENT_STATUSES.has(norm)
}

export function isStewardSlotLabel(label?: string | null): boolean {
  return /\bsteward\b/i.test(String(label || ''))
}

/**
 * Pure role-based Master CBA access evaluator shared by UI components and server API routes.
 *
 * Rules:
 * 1. Admins (`role === 'ADMIN'`) and Named Committee Members (`isCommitteeMember === true`)
 *    always have full access (`scope: 'ALL'`) to all Master CBAs, PDF links, and Ask Your CBA.
 * 2. Dispatchers (`role === 'DISPATCHER'`) follow `org_settings.show_cbas_to_dispatch`:
 *    - When `true` (default): `scope: 'ALL'`.
 *    - When `false`: `scope: 'NONE'` (hide CBA selectors, PDF links, and Ask Your CBA).
 * 3. Stewards & Crew (`role === 'STEWARD' | 'CREW'`, non-committee):
 *    - Restricted strictly to Master CBA(s) attached to show(s) where they are assigned as Steward.
 *    - If >= 1 assigned show CBA: `scope: 'STEWARD_ASSIGNED'`, `canBrowseAllCbas: false`.
 *    - If 0 assigned show CBAs: `scope: 'NONE'`.
 */
export function evaluateCbaAccess(input: CbaAccessInput): CbaAccessDecision {
  const role = normalizeRole(input.role)
  const isAdmin = role === 'ADMIN'
  const isCommitteeMember = Boolean(input.isCommitteeMember)
  const showCbasToDispatch = input.showCbasToDispatch !== false
  const askCbaAccess =
    String(input.askCbaAccess || 'scoped')
      .trim()
      .toLowerCase() || 'scoped'

  const uniqueStewardIds: string[] = []
  const seen = new Set<string>()
  if (input.assignedStewardCbaIds) {
    for (const rawId of input.assignedStewardCbaIds) {
      const clean = String(rawId || '').trim()
      if (clean && !seen.has(clean)) {
        seen.add(clean)
        uniqueStewardIds.push(clean)
      }
    }
  }

  if (isAdmin || isCommitteeMember) {
    return {
      scope: 'ALL',
      role,
      isAdmin,
      isCommitteeMember,
      showCbasToDispatch,
      askCbaAccess,
      canViewAnyCba: true,
      canBrowseAllCbas: true,
      allowedContractIds: [],
      reason: isAdmin
        ? 'Admin role has full Master CBA access.'
        : 'Named Committee Member has full Master CBA access.',
    }
  }

  if (role === 'DISPATCHER') {
    if (showCbasToDispatch) {
      return {
        scope: 'ALL',
        role,
        isAdmin: false,
        isCommitteeMember: false,
        showCbasToDispatch: true,
        askCbaAccess,
        canViewAnyCba: true,
        canBrowseAllCbas: true,
        allowedContractIds: [],
        reason: 'Dispatcher access enabled via Organization Settings.',
      }
    }
    return {
      scope: 'NONE',
      role,
      isAdmin: false,
      isCommitteeMember: false,
      showCbasToDispatch: false,
      askCbaAccess,
      canViewAnyCba: false,
      canBrowseAllCbas: false,
      allowedContractIds: [],
      reason:
        'Master CBA access for Dispatchers is turned off in Admin -> Organization Settings.',
    }
  }

  if (askCbaAccess === 'all') {
    return {
      scope: 'ALL',
      role,
      isAdmin: false,
      isCommitteeMember: false,
      showCbasToDispatch,
      askCbaAccess,
      canViewAnyCba: true,
      canBrowseAllCbas: true,
      allowedContractIds: [],
      reason: 'Open Master CBA access is enabled for all crew via Organization Settings.',
    }
  }

  if (uniqueStewardIds.length > 0) {
    return {
      scope: 'STEWARD_ASSIGNED',
      role,
      isAdmin: false,
      isCommitteeMember: false,
      showCbasToDispatch,
      askCbaAccess,
      canViewAnyCba: true,
      canBrowseAllCbas: false,
      allowedContractIds: uniqueStewardIds,
      reason: `Scoped to ${uniqueStewardIds.length} assigned show Master CBA${uniqueStewardIds.length === 1 ? '' : 's'}.`,
    }
  }

  return {
    scope: 'NONE',
    role,
    isAdmin: false,
    isCommitteeMember: false,
    showCbasToDispatch,
    askCbaAccess,
    canViewAnyCba: false,
    canBrowseAllCbas: false,
    allowedContractIds: [],
    reason:
      'Master CBA access is restricted to Admins, Committee Members, authorized Dispatchers, or Stewards assigned to a show with a linked CBA.',
  }
}

export function canAccessMasterContract(
  decision: CbaAccessDecision,
  masterContractId?: string | null
): boolean {
  if (!decision.canViewAnyCba) return false
  if (decision.scope === 'ALL') return true
  const cleanId = String(masterContractId || '').trim()
  if (!cleanId) return false
  return decision.allowedContractIds.includes(cleanId)
}

export function filterAllowedMasterContracts<T extends { id: string }>(
  contracts: readonly T[],
  decision: CbaAccessDecision
): T[] {
  if (!decision.canViewAnyCba) return []
  if (decision.scope === 'ALL') return [...contracts]
  const allowed = new Set(decision.allowedContractIds)
  return contracts.filter((c) => allowed.has(String(c.id)))
}
