import {
  normalizeAliasKey,
  parseDollarAmount,
  resolveCanonicalSkillName,
  sanitizeRateSheetLevels,
  type SkillAliasRecord,
} from '@/lib/parserCore'

export interface NormalizedLevelRate {
  level_number: number
  label: string
  level_name: string
  base_pay_rate: number
  ot_rate: number
  dt_rate: number
  show_call_rate: number
}

export interface GlobalPositionAnchor {
  id?: number | null
  title: string
  level: number
}

export interface NormalizedPositionOverride {
  title: string
  level_number: number
  hourly_rate: number | null
  position_id?: number | null
}

export interface NormalizedUnmatchedRole {
  raw_title: string
  suggested_level: number
  hourly_rate: number
}

function roundMoney(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0
  return Number(val.toFixed(2))
}

function clampLevel(val: unknown, fallback = 1): number {
  const n = Math.round(Number(val))
  if (!Number.isFinite(n) || n < 1) return fallback
  return Math.min(30, n)
}

function singularNorm(raw: string): string {
  return normalizeAliasKey(raw).replace(/\bs\b/g, '').replace(/s$/, '').trim()
}

const ROLE_SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ['stagehand', 'hand', 'general hand', 'general stagehand', 'all hands', 'stage hand', 'crew'],
  ['department head', 'dept head', 'head', 'dept lead', 'department lead'],
  ['steward', 'job steward', 'shop steward', 'union steward', 'head steward'],
  ['head rigger', 'etcp head rigger', 'high rigger', 'up rigger', 'lead rigger', 'rigging head'],
  ['rigger', 'ground rigger', 'down rigger', 'rigging'],
  ['loader', 'truck loader', 'truck', 'loading', 'pusher'],
  ['audio a1', 'a1', 'head audio', 'audio head', 'sound engineer', 'foh engineer', 'audio engineer'],
  ['audio a2', 'a2', 'audio tech', 'audio assistant', 'sound tech'],
  ['lighting l1', 'l1', 'head lighting', 'master electrician', 'head electrician', 'lighting board op', 'lighting designer'],
  ['lighting l2', 'l2', 'electrician', 'lighting tech', 'electrics'],
  ['video v1', 'v1', 'head video', 'video engineer', 'video director', 'projectionist'],
  ['video v2', 'v2', 'video tech', 'camera operator', 'camera op'],
  ['carpenter', 'carpentry', 'head carpenter', 'carp', 'flyman'],
  ['props', 'property', 'head props', 'properties'],
  ['wardrobe', 'wardrobe head', 'dresser', 'costume'],
  ['forklift', 'forklift operator', 'lift operator', 'high reach', 'boom lift'],
  ['spot op', 'spotlight', 'followspot', 'follow spot', 'spot operator'],
]

const FALLBACK_TIER_HINTS: ReadonlyArray<{ re: RegExp; level: number }> = [
  { re: /\b(etcp|head\s*rigger|high\s*rigger|up\s*rigger)\b/i, level: 3 },
  { re: /\b(steward|dept\s*head|department\s*head|crew\s*chief|a1|l1|v1|master\s*electrician|head\s*(?:carpenter|audio|video|lighting|props|wardrobe))\b/i, level: 3 },
  { re: /\b(rigger|loader|truck\s*loader|forklift|spot|followspot|a2|l2|v2|carpenter|electrician|audio|video|lighting|props|wardrobe)\b/i, level: 2 },
  { re: /\b(stagehand|stage\s*hand|hand|general|all[\s-]*hands|pusher)\b/i, level: 1 },
]

export function matchGlobalPositionAnchor(
  cleanTitle: string,
  globalPositions: readonly GlobalPositionAnchor[]
): GlobalPositionAnchor | null {
  const norm = normalizeAliasKey(cleanTitle)
  const sing = singularNorm(cleanTitle)
  if (!norm) return null

  for (const gp of globalPositions) {
    const gNorm = normalizeAliasKey(gp.title)
    if (gNorm === norm || singularNorm(gp.title) === sing) return gp
  }

  // Check union department/role synonym groups against live global positions
  for (const group of ROLE_SYNONYM_GROUPS) {
    const matchesInput = group.some((g) => g === norm || g === sing)
    if (!matchesInput) continue
    for (const candidate of group) {
      const hit = globalPositions.find((gp) => {
        const gNorm = normalizeAliasKey(gp.title)
        return gNorm === candidate || singularNorm(gp.title) === candidate
      })
      if (hit) return hit
    }
  }

  return null
}

function inferFallbackLevelForRole(title: string): number {
  for (const hint of FALLBACK_TIER_HINTS) {
    if (hint.re.test(title)) return hint.level
  }
  return 1
}

/**
 * Normalizes any sparse or partial level array into a complete 30-row Levels 1-30 array
 * with explicit `base_pay_rate`, `ot_rate`, `dt_rate`, and `show_call_rate`.
 */
export function buildFull30NormalizedLevels(
  rawLevels: unknown,
  options?: { otMultiplier?: number; dtMultiplier?: number }
): NormalizedLevelRate[] {
  const otMult =
    Number.isFinite(Number(options?.otMultiplier)) && Number(options?.otMultiplier) > 0
      ? Number(options?.otMultiplier)
      : 1.5
  const dtMult =
    Number.isFinite(Number(options?.dtMultiplier)) && Number(options?.dtMultiplier) > 0
      ? Number(options?.dtMultiplier)
      : 2.0

  const sanitized = sanitizeRateSheetLevels(rawLevels)
  const explicitByLevel = new Map<
    number,
    { label: string; base: number; show: number; ot: number; dt: number }
  >()

  for (const s of sanitized) {
    explicitByLevel.set(s.level_number, {
      label: s.label || `Level ${s.level_number}`,
      base: s.base_pay_rate,
      show: s.show_call_rate,
      ot: 0,
      dt: 0,
    })
  }

  // Preserve explicit ot_rate / dt_rate if present on raw input rows
  if (Array.isArray(rawLevels)) {
    for (const item of rawLevels) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const lvl = Math.round(Number(rec.level_number ?? rec.level ?? 0))
      if (!Number.isFinite(lvl) || lvl < 1 || lvl > 30) continue
      const existing = explicitByLevel.get(lvl)
      if (!existing) continue
      const ot = parseDollarAmount(rec.ot_rate ?? rec.overtime_rate)
      const dt = parseDollarAmount(rec.dt_rate ?? rec.double_time_rate)
      if (ot > 0) existing.ot = ot
      if (dt > 0) existing.dt = dt
    }
  }

  return Array.from({ length: 30 }, (_, idx) => {
    const n = idx + 1
    const found = explicitByLevel.get(n)
    const base = roundMoney(found?.base ?? 0)
    const show = roundMoney(found?.show ?? 0)
    const ot = found && found.ot > 0 ? roundMoney(found.ot) : roundMoney(base * otMult)
    const dt = found && found.dt > 0 ? roundMoney(found.dt) : roundMoney(base * dtMult)
    const label = found?.label || `Level ${n}`
    return {
      level_number: n,
      label,
      level_name: label,
      base_pay_rate: base,
      ot_rate: ot,
      dt_rate: dt,
      show_call_rate: show,
    }
  })
}

export interface SynthesizeRateSheetInput {
  rawLevels: unknown
  rawPositionMappings?: unknown
  rawUnmatchedRoles?: unknown
  globalPositions: readonly GlobalPositionAnchor[]
  aliases?: SkillAliasRecord[]
  knownPrefixes?: string[]
  stripPrefixes?: boolean
  otMultiplier?: number
  dtMultiplier?: number
}

export interface SynthesizeRateSheetOutput {
  levels: NormalizedLevelRate[]
  position_mappings: NormalizedPositionOverride[]
  unmatched_roles: NormalizedUnmatchedRole[]
  parsed_level_numbers: number[]
  backfilled_from_roles: boolean
}

/**
 * Standardizes parser output into:
 * 1. Full Levels 1-30 with `level_number`, `base_pay_rate`, `ot_rate`, `dt_rate`, `show_call_rate`.
 * 2. Canonical `position_mappings` with zero venue/employer prefixes.
 * 3. Automatic backfilling of Level rows from department/job-title schedules (e.g., Stagehand,
 *    Dept Head, Steward, Rigger, Loader) mapped to matching global default levels so the main
 *    Level grid is never left blank.
 */
export function synthesizeRateSheetLevelsAndOverrides(
  input: SynthesizeRateSheetInput
): SynthesizeRateSheetOutput {
  const {
    rawLevels,
    rawPositionMappings,
    rawUnmatchedRoles,
    globalPositions,
    aliases = [],
    knownPrefixes = [],
    stripPrefixes = true,
    otMultiplier = 1.5,
    dtMultiplier = 2.0,
  } = input

  const otMult = Number.isFinite(otMultiplier) && otMultiplier > 0 ? otMultiplier : 1.5
  const dtMult = Number.isFinite(dtMultiplier) && dtMultiplier > 0 ? dtMultiplier : 2.0

  const fullLevels = buildFull30NormalizedLevels(rawLevels, {
    otMultiplier: otMult,
    dtMultiplier: dtMult,
  })
  const hadExplicitPricedLevels = fullLevels.some(
    (l) => l.base_pay_rate > 0 || l.show_call_rate > 0
  )

  interface CleanRoleCandidate {
    cleanTitle: string
    normKey: string
    matchedGlobal: GlobalPositionAnchor | null
    matchedAliasPosId: number | null
    rawLevel: number | null
    hourlyRate: number
    showCallRate: number
    otRate: number
    dtRate: number
    source: 'mapping' | 'unmatched'
  }

  const candidates: CleanRoleCandidate[] = []
  const seenCandidateKeys = new Set<string>()

  const ingestCandidate = (
    rec: Record<string, unknown>,
    source: 'mapping' | 'unmatched'
  ) => {
    const rawTitle = String(
      rec.title ?? rec.position_title ?? rec.raw_title ?? rec.department ?? rec.role ?? ''
    ).trim()
    if (!rawTitle) return

    const resolved = resolveCanonicalSkillName({
      rawRole: rawTitle,
      aliases,
      knownPrefixes,
      stripPrefixes,
    })
    const cleanTitle = resolved.canonical.trim()
    const normKey = normalizeAliasKey(cleanTitle)
    if (!normKey || seenCandidateKeys.has(normKey)) return
    seenCandidateKeys.add(normKey)

    const matchedGlobal = matchGlobalPositionAnchor(cleanTitle, globalPositions)
    const rawLvlVal = Number(rec.level_number ?? rec.suggested_level ?? rec.level ?? 0)
    const rawLevel =
      Number.isFinite(rawLvlVal) && rawLvlVal >= 1 && rawLvlVal <= 30
        ? Math.round(rawLvlVal)
        : null

    const hourlyRate = parseDollarAmount(
      rec.hourly_rate ?? rec.base_pay_rate ?? rec.rate
    )
    const showCallRate = parseDollarAmount(
      rec.show_call_rate ?? rec.performance_rate ?? rec.show_rate
    )
    const otRate = parseDollarAmount(rec.ot_rate ?? rec.overtime_rate)
    const dtRate = parseDollarAmount(rec.dt_rate ?? rec.double_time_rate)

    candidates.push({
      cleanTitle: matchedGlobal ? matchedGlobal.title : cleanTitle,
      normKey,
      matchedGlobal,
      matchedAliasPosId:
        resolved.matchedAlias?.position_id ?? matchedGlobal?.id ?? null,
      rawLevel,
      hourlyRate,
      showCallRate,
      otRate,
      dtRate,
      source,
    })
  }

  if (Array.isArray(rawPositionMappings)) {
    for (const item of rawPositionMappings) {
      if (item && typeof item === 'object') {
        ingestCandidate(item as Record<string, unknown>, 'mapping')
      }
    }
  }
  if (Array.isArray(rawUnmatchedRoles)) {
    for (const item of rawUnmatchedRoles) {
      if (item && typeof item === 'object') {
        ingestCandidate(item as Record<string, unknown>, 'unmatched')
      }
    }
  }

  let backfilledFromRoles = false

  // Pass 1: Backfill any empty Level rows from department/role schedules so the Level grid is populated
  for (const c of candidates) {
    if (c.hourlyRate <= 0 && c.showCallRate <= 0) continue

    const targetLevel = !hadExplicitPricedLevels && c.matchedGlobal
      ? clampLevel(c.matchedGlobal.level)
      : clampLevel(
          c.rawLevel ??
            c.matchedGlobal?.level ??
            inferFallbackLevelForRole(c.cleanTitle)
        )

    const lvlRow = fullLevels[targetLevel - 1]
    if (!lvlRow) continue

    if (lvlRow.base_pay_rate === 0 && c.hourlyRate > 0) {
      lvlRow.base_pay_rate = roundMoney(c.hourlyRate)
      lvlRow.ot_rate =
        c.otRate > 0 ? roundMoney(c.otRate) : roundMoney(lvlRow.base_pay_rate * otMult)
      lvlRow.dt_rate =
        c.dtRate > 0 ? roundMoney(c.dtRate) : roundMoney(lvlRow.base_pay_rate * dtMult)
      backfilledFromRoles = true
    }
    if (lvlRow.show_call_rate === 0 && c.showCallRate > 0) {
      lvlRow.show_call_rate = roundMoney(c.showCallRate)
      backfilledFromRoles = true
    }
  }

  // Pass 2: Build canonical position_mappings & unmatched_roles
  const position_mappings: NormalizedPositionOverride[] = []
  const unmatched_roles: NormalizedUnmatchedRole[] = []
  const seenMappings = new Set<string>()
  const seenUnmatched = new Set<string>()

  for (const c of candidates) {
    if (c.matchedGlobal) {
      const globalLvl = clampLevel(c.matchedGlobal.level)
      const effectiveLevel =
        !hadExplicitPricedLevels
          ? globalLvl
          : clampLevel(c.rawLevel ?? globalLvl)

      const lvlRow = fullLevels[effectiveLevel - 1]
      const lvlBase = lvlRow?.base_pay_rate ?? 0
      const hasDistinctHourlyRate =
        c.hourlyRate > 0 && Math.abs(c.hourlyRate - lvlBase) > 0.005

      // If this role's hourly rate matches a DIFFERENT already-priced level, map to that level cleanly
      const matchingPricedLevel = hasDistinctHourlyRate
        ? fullLevels.find(
            (l) => l.base_pay_rate > 0 && Math.abs(l.base_pay_rate - c.hourlyRate) <= 0.005
          )
        : null

      const finalLevel =
        matchingPricedLevel && !c.rawLevel
          ? matchingPricedLevel.level_number
          : effectiveLevel
      const finalLvlBase = fullLevels[finalLevel - 1]?.base_pay_rate ?? 0
      const needsCustomHourly =
        c.hourlyRate > 0 && Math.abs(c.hourlyRate - finalLvlBase) > 0.005
      const needsLevelOverride = finalLevel !== globalLvl

      if ((needsLevelOverride || needsCustomHourly) && !seenMappings.has(c.normKey)) {
        seenMappings.add(c.normKey)
        position_mappings.push({
          title: c.matchedGlobal.title,
          level_number: finalLevel,
          hourly_rate: needsCustomHourly ? roundMoney(c.hourlyRate) : null,
          position_id: c.matchedAliasPosId ?? c.matchedGlobal.id ?? null,
        })
      }
    } else if (c.source === 'mapping') {
      const effLvl = clampLevel(
        c.rawLevel ?? inferFallbackLevelForRole(c.cleanTitle)
      )
      const lvlBase = fullLevels[effLvl - 1]?.base_pay_rate ?? 0
      const customHr =
        c.hourlyRate > 0 && Math.abs(c.hourlyRate - lvlBase) > 0.005
          ? roundMoney(c.hourlyRate)
          : null
      if (!seenMappings.has(c.normKey)) {
        seenMappings.add(c.normKey)
        position_mappings.push({
          title: c.cleanTitle,
          level_number: effLvl,
          hourly_rate: customHr,
          position_id: c.matchedAliasPosId ?? null,
        })
      }
    } else {
      if (!seenUnmatched.has(c.normKey)) {
        seenUnmatched.add(c.normKey)
        unmatched_roles.push({
          raw_title: c.cleanTitle,
          suggested_level: clampLevel(
            c.rawLevel ?? inferFallbackLevelForRole(c.cleanTitle)
          ),
          hourly_rate: roundMoney(c.hourlyRate),
        })
      }
    }
  }

  const parsed_level_numbers = fullLevels
    .filter((l) => l.base_pay_rate > 0 || l.show_call_rate > 0)
    .map((l) => l.level_number)

  return {
    levels: fullLevels,
    position_mappings,
    unmatched_roles,
    parsed_level_numbers,
    backfilled_from_roles: backfilledFromRoles,
  }
}
