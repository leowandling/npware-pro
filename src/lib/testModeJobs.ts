export const DEFAULT_TEST_JOB_PREFIX = 'zzzzz_'
export const MIN_SAFE_TEST_PREFIX_LEN = 3

/**
 * Normalizes the configurable org_settings.test_job_prefix value.
 * Falls back to 'zzzzz_' when unset or blank.
 */
export function normalizeTestPrefix(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim()
  return trimmed || DEFAULT_TEST_JOB_PREFIX
}

/**
 * Checks whether a prefix is safe for bulk test-job cleanup.
 * Prevents accidental broad matches if someone configured a 1-2 character prefix.
 */
export function isPrefixSafeForCleanup(prefix?: string | null): boolean {
  const clean = String(prefix ?? '').trim()
  return clean.length >= MIN_SAFE_TEST_PREFIX_LEN && !/^[%_*?]+$/.test(clean)
}

/**
 * Resolves the safe prefix stem used when scanning/cleaning existing test jobs.
 * For example, when org_settings.test_job_prefix is 'zzzzz_', this resolves to
 * 'zzzzz' so both 'zzzzz_Show' and legacy 'zzzzzShow' / 'zzzzzz_Show' test jobs
 * are safely matched without ever touching normal production show names.
 */
export function getCleanupMatchPrefix(prefix?: string | null): string {
  const clean = normalizeTestPrefix(prefix)
  if (/[_-]+$/.test(clean)) {
    const stem = clean.replace(/[_-]+$/, '')
    if (stem.length >= 4 && isPrefixSafeForCleanup(stem)) {
      return stem
    }
  }
  return clean
}

/**
 * Escapes Postgres LIKE/ILIKE wildcard characters (%, _, \) so prefix queries
 * only match literal characters at the start of project_name.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

/**
 * Returns true if the show name starts with the configured test prefix (case-insensitive).
 */
export function hasTestPrefix(projectName: string, prefix: string): boolean {
  const cleanPrefix = normalizeTestPrefix(prefix)
  return String(projectName ?? '')
    .trimStart()
    .toLowerCase()
    .startsWith(cleanPrefix.toLowerCase())
}

/**
 * Returns true if the show name matches either the exact configured test prefix
 * or its safe cleanup stem (e.g. 'zzzzz_' or legacy 'zzzzz...').
 */
export function matchesTestJobForCleanup(projectName: string, prefix: string): boolean {
  const matchStem = getCleanupMatchPrefix(prefix)
  if (!isPrefixSafeForCleanup(matchStem)) return false
  return hasTestPrefix(projectName, matchStem)
}

/**
 * Idempotently prepends the test prefix to a project name without ever double-prefixing.
 */
export function applyTestPrefix(projectName: string, prefix: string): string {
  const cleanPrefix = normalizeTestPrefix(prefix)
  const trimmed = String(projectName ?? '').trim()
  if (!trimmed) return ''
  if (hasTestPrefix(trimmed, cleanPrefix)) {
    return `${cleanPrefix}${trimmed.slice(cleanPrefix.length)}`
  }
  return `${cleanPrefix}${trimmed}`
}

/**
 * Removes a single leading test prefix (case-insensitive) when turning Test Mode off.
 */
export function stripTestPrefix(projectName: string, prefix: string): string {
  const cleanPrefix = normalizeTestPrefix(prefix)
  const trimmed = String(projectName ?? '').trim()
  if (!hasTestPrefix(trimmed, cleanPrefix)) return trimmed
  return trimmed.slice(cleanPrefix.length).trimStart()
}

/**
 * Computes the final saved project_name based on Test Mode state.
 */
export function buildFinalProjectName(
  projectName: string,
  testMode: boolean,
  prefix: string
): string {
  const trimmed = String(projectName ?? '').trim()
  if (!trimmed) return ''
  return testMode ? applyTestPrefix(trimmed, prefix) : trimmed
}

/**
 * Final safety guard before deleting any show via the Test Mode cleanup helper.
 */
export function isSafeTestShowToDelete(
  show: { project_name?: string | null } | null | undefined,
  prefix: string
): boolean {
  if (!show || !isPrefixSafeForCleanup(prefix)) return false
  return matchesTestJobForCleanup(String(show.project_name ?? ''), prefix)
}
