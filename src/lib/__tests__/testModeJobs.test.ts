import { describe, expect, it } from 'vitest'
import {
  applyTestPrefix,
  buildFinalProjectName,
  escapeLikePattern,
  hasTestPrefix,
  isPrefixSafeForCleanup,
  isSafeTestShowToDelete,
  normalizeTestPrefix,
  stripTestPrefix,
} from '../testModeJobs'

describe('testModeJobs helpers', () => {
  it('normalizes blank or null prefixes to zzzzz_', () => {
    expect(normalizeTestPrefix(null)).toBe('zzzzz_')
    expect(normalizeTestPrefix('   ')).toBe('zzzzz_')
    expect(normalizeTestPrefix(' TEST_ ')).toBe('TEST_')
  })

  it('idempotently applies and strips the configured test prefix', () => {
    expect(applyTestPrefix('Spring Gala', 'zzzzz_')).toBe('zzzzz_Spring Gala')
    expect(applyTestPrefix('zzzzz_Spring Gala', 'zzzzz_')).toBe('zzzzz_Spring Gala')
    expect(applyTestPrefix('ZZZZZ_Spring Gala', 'zzzzz_')).toBe('zzzzz_Spring Gala')
    expect(applyTestPrefix('', 'zzzzz_')).toBe('')

    expect(stripTestPrefix('zzzzz_Spring Gala', 'zzzzz_')).toBe('Spring Gala')
    expect(stripTestPrefix('ZZZZZ_Spring Gala', 'zzzzz_')).toBe('Spring Gala')
    expect(stripTestPrefix('Spring Gala', 'zzzzz_')).toBe('Spring Gala')
  })

  it('builds final project names according to testMode state', () => {
    expect(buildFinalProjectName('Concert Load-In', true, 'zzzzz_')).toBe('zzzzz_Concert Load-In')
    expect(buildFinalProjectName('zzzzz_Concert Load-In', true, 'zzzzz_')).toBe(
      'zzzzz_Concert Load-In'
    )
    expect(buildFinalProjectName('Concert Load-In', false, 'zzzzz_')).toBe('Concert Load-In')
  })

  it('escapes SQL LIKE/ILIKE wildcards in prefixes', () => {
    expect(escapeLikePattern('zzzzz_')).toBe('zzzzz\\_')
    expect(escapeLikePattern('100%_test\\')).toBe('100\\%\\_test\\\\')
  })

  it('enforces strict safety guardrails before allowing test-show deletion', () => {
    expect(isPrefixSafeForCleanup('zzzzz_')).toBe(true)
    expect(isPrefixSafeForCleanup('zz')).toBe(false)
    expect(isPrefixSafeForCleanup('___')).toBe(false)

    expect(hasTestPrefix('zzzzz_Dry Run', 'zzzzz_')).toBe(true)
    expect(hasTestPrefix('Real Production Show', 'zzzzz_')).toBe(false)

    expect(isSafeTestShowToDelete({ project_name: 'zzzzz_Dry Run' }, 'zzzzz_')).toBe(true)
    expect(isSafeTestShowToDelete({ project_name: 'Real Production Show' }, 'zzzzz_')).toBe(false)
    expect(isSafeTestShowToDelete({ project_name: 'zz_Short' }, 'zz')).toBe(false)
    expect(isSafeTestShowToDelete(null, 'zzzzz_')).toBe(false)
  })
})
