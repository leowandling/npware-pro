export type AppRole = 'ADMIN' | 'DISPATCHER' | 'STEWARD' | 'CREW'

export const ROLE_OPTIONS: readonly AppRole[] = ['ADMIN', 'DISPATCHER', 'STEWARD', 'CREW'] as const

export const ELEVATED_ROLES: readonly AppRole[] = ['ADMIN', 'DISPATCHER', 'STEWARD'] as const

export function normalizeRole(role?: string | null): AppRole {
  const upper = String(role || '')
    .trim()
    .toUpperCase()
  if (upper === 'ADMIN' || upper === 'BUSINESS_AGENT') return 'ADMIN'
  if (upper === 'DISPATCHER' || upper === 'DISPATCH') return 'DISPATCHER'
  if (upper === 'STEWARD') return 'STEWARD'
  return 'CREW'
}

export function isElevatedRole(role?: string | null): boolean {
  const norm = normalizeRole(role)
  return norm === 'ADMIN' || norm === 'DISPATCHER' || norm === 'STEWARD'
}

export interface FormatSsnOptions {
  /** Whether the active signed-in user has explicit can_view_full_ssn permission. */
  canViewFullSsn?: boolean
  /** Whether the user has explicitly toggled full SSN visibility in an authorized report. */
  showFull?: boolean
  /** Org-level default masking policy (org_settings.ssn_mask_default; defaults to true). */
  maskDefault?: boolean
}

/**
 * Formats an SSN or L4SS string in compliance with NPware SSN Governance:
 * - Standard UI views always mask to `***-**-1234`.
 * - Full 9-digit SSN (`123-45-6789`) is ONLY returned when `canViewFullSsn === true`
 *   AND (`showFull === true` OR `maskDefault === false`) AND a 9-digit value is present.
 */
export function formatMaskedSsn(
  rawValue?: string | number | null,
  options: FormatSsnOptions = {}
): string {
  const digits = String(rawValue ?? '').replace(/\D/g, '')
  if (!digits) return '—'
  const canReveal = Boolean(options.canViewFullSsn)
  const maskDefault = options.maskDefault !== false
  const wantsFull = options.showFull === true || (!maskDefault && options.showFull !== false)

  if (canReveal && wantsFull && digits.length === 9) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
  }
  const last4 = digits.slice(-4).padStart(Math.min(4, digits.length), '0')
  return `***-**-${last4}`
}

export interface SsnRecordLike {
  full_ssn?: unknown
  ssn?: unknown
  last4_ssn?: unknown
  ssn_last4?: unknown
}

/**
 * Extracts SSN candidate string from a crew member record across legacy/new column aliases.
 */
export function extractRawSsn(worker?: SsnRecordLike | null): string {
  if (!worker) return ''
  return String(worker.full_ssn || worker.ssn || worker.last4_ssn || worker.ssn_last4 || '')
}
