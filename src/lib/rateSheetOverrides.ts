export interface DraftLevelRate {
  id?: string | null
  contract_id?: string | null
  level_number: number
  label?: string
  level_name?: string
  base_pay_rate: number
  ot_rate?: number
  dt_rate?: number
  show_call_rate: number
}

export interface PositionRef {
  id: number | string
  position_title: string
  level_number?: number | null
  _isDraftOnly?: boolean
}

export interface DraftOverrideItem {
  id?: string
  position_id?: number | null
  title?: string
  position_title?: string
  level_number: number
  hourly_rate?: number | null
}

export interface NormalizedOverrideRow {
  id: string
  position_id: number | null
  title: string
  override_level: number
  override_hourly_rate: number | null
  global_level: number | null
  is_manual_override: boolean
}

export function normalizeRoleKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/s$/, '')
}

export function clampPayLevel(val: unknown, fallback = 1): number {
  const n = Math.round(Number(val))
  if (!Number.isFinite(n) || n < 1) return fallback
  return Math.min(30, n)
}

/**
 * Formats a Level 1-30 option label using the current draft `contract_level_rates`,
 * e.g. "Level 3 — $58.00/hr" or "Level 5 — $62.50/hr · Show $240.00".
 */
export function formatLevelOptionLabel(
  levelNumber: number,
  levelRates: DraftLevelRate[]
): string {
  const lvl = clampPayLevel(levelNumber)
  const found = levelRates.find((r) => Number(r.level_number) === lvl)
  const hr = Number(found?.base_pay_rate || 0)
  const sc = Number(found?.show_call_rate || 0)
  if (hr > 0 && sc > 0) {
    return `Level ${lvl} — $${hr.toFixed(2)}/hr · Show $${sc.toFixed(2)}`
  }
  if (hr > 0) {
    return `Level ${lvl} — $${hr.toFixed(2)}/hr`
  }
  if (sc > 0) {
    return `Level ${lvl} — Show $${sc.toFixed(2)}`
  }
  return `Level ${lvl} — $0.00/hr`
}

export interface SavedOverrideRecord {
  id?: string | number | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  position_id?: number | string | null
  title?: string | null
  override_level?: number | string | null
  override_hourly_rate?: number | string | null
}

/**
 * Seeds editable draft mappings from saved `rate_sheet_position_overrides` for a sheet
 * so both unsaved parser review mode and saved rate sheet edit mode use one unified draft state.
 */
export function seedDraftMappingsFromOverrides(
  sheetId: string | null | undefined,
  overrides: SavedOverrideRecord[],
  positions: PositionRef[]
): DraftOverrideItem[] {
  if (!sheetId) return []
  return (overrides || [])
    .filter((o: SavedOverrideRecord) => String(o.rate_sheet_id || o.contract_id) === String(sheetId))
    .map((o: SavedOverrideRecord) => {
      const pos = (positions || []).find((p) => Number(p.id) === Number(o.position_id))
      return {
        id: o.id ? String(o.id) : undefined,
        position_id: o.position_id != null ? Number(o.position_id) : null,
        title: pos?.position_title || o.title || '',
        level_number: clampPayLevel(o.override_level ?? 1),
        hourly_rate: o.override_hourly_rate != null ? Number(o.override_hourly_rate) : null,
      }
    })
}

/**
 * Resolves normalized active override rows from either live `_draftMappings` (when present)
 * or saved `overrides`.
 */
export function resolveActiveOverrides(params: {
  sheetId?: string | null
  draftMappings?: DraftOverrideItem[] | null
  savedOverrides?: SavedOverrideRecord[]
  positions: PositionRef[]
}): NormalizedOverrideRow[] {
  const { sheetId, draftMappings, savedOverrides = [], positions = [] } = params
  const useDraft = Array.isArray(draftMappings)
  const source: DraftOverrideItem[] = useDraft
    ? draftMappings!
    : seedDraftMappingsFromOverrides(sheetId, savedOverrides, positions)

  const seen = new Set<string>()
  const out: NormalizedOverrideRow[] = []

  source.forEach((m, idx) => {
    const rawTitle = String(m.title || m.position_title || '').trim()
    const matchedPos =
      m.position_id != null
        ? positions.find((p) => Number(p.id) === Number(m.position_id))
        : positions.find(
            (p) =>
              String(p.position_title || '').trim().toLowerCase() === rawTitle.toLowerCase() ||
              (rawTitle && normalizeRoleKey(p.position_title) === normalizeRoleKey(rawTitle))
          )

    const posId = matchedPos ? Number(matchedPos.id) : m.position_id != null ? Number(m.position_id) : null
    const title = matchedPos?.position_title || rawTitle || 'Role'
    const globalLvl = matchedPos ? clampPayLevel(matchedPos.level_number ?? 1) : null
    const overrideLvl = clampPayLevel(m.level_number ?? 1)
    const customHr =
      m.hourly_rate != null && String(m.hourly_rate) !== '' && Number(m.hourly_rate) > 0
        ? Number(m.hourly_rate)
        : null

    const dedupKey = posId != null ? `pos:${posId}` : `title:${normalizeRoleKey(title)}`
    if (seen.has(dedupKey)) return
    seen.add(dedupKey)

    const isManualOverride =
      globalLvl === null || overrideLvl !== globalLvl || customHr !== null

    out.push({
      id: m.id || `draft-${idx}-${dedupKey}`,
      position_id: posId,
      title,
      override_level: overrideLvl,
      override_hourly_rate: customHr,
      global_level: globalLvl,
      is_manual_override: isManualOverride,
    })
  })

  return out
}

/**
 * Updates or clears a single role's Level override in a draft mappings list without
 * mutating unrelated roles or global positions/skills.
 */
export function upsertDraftMappingLevel(params: {
  currentMappings: DraftOverrideItem[]
  position: PositionRef
  nextLevel: number | null // null = reset to global default
}): DraftOverrideItem[] {
  const { currentMappings, position, nextLevel } = params
  const isDraftOnly = Boolean(position._isDraftOnly)
  const targetPosId = !isDraftOnly && Number.isFinite(Number(position.id)) ? Number(position.id) : null
  const targetTitle = String(position.position_title || '').trim()
  const targetNorm = normalizeRoleKey(targetTitle)
  const globalLvl = !isDraftOnly ? clampPayLevel(position.level_number ?? 1) : null

  const matchesTarget = (m: DraftOverrideItem) => {
    if (targetPosId != null && m.position_id != null && Number(m.position_id) === targetPosId) {
      return true
    }
    const mTitle = String(m.title || m.position_title || '').trim()
    return Boolean(targetNorm && mTitle && normalizeRoleKey(mTitle) === targetNorm)
  }

  const existing = currentMappings.find(matchesTarget)
  const filtered = currentMappings.filter((m) => !matchesTarget(m))

  // Clearing back to default
  if (nextLevel === null) {
    return filtered
  }

  const clamped = clampPayLevel(nextLevel)
  const existingCustomHr =
    existing?.hourly_rate != null && Number(existing.hourly_rate) > 0
      ? Number(existing.hourly_rate)
      : null

  // If picking the exact global default level (and no custom hourly rate), clear override cleanly
  if (globalLvl !== null && clamped === globalLvl && existingCustomHr === null) {
    return filtered
  }

  return [
    ...filtered,
    {
      id: existing?.id,
      position_id: targetPosId,
      title: targetTitle,
      level_number: clamped,
      hourly_rate: existingCustomHr,
    },
  ]
}

/**
 * Computes live Effective Pay (hourly + show call) for a position given active overrides
 * and the current draft `contract_level_rates`.
 */
export function computeEffectivePositionPay(params: {
  position: PositionRef
  activeOverrides: NormalizedOverrideRow[]
  levelRates: DraftLevelRate[]
}): {
  override: NormalizedOverrideRow | null
  effectiveLevel: number
  hourlyRate: number
  showCallRate: number
  isManualOverride: boolean
} {
  const { position, activeOverrides, levelRates } = params
  const targetNorm = normalizeRoleKey(position.position_title)
  const found = activeOverrides.find(
    (o) =>
      (!position._isDraftOnly && o.position_id != null && Number(o.position_id) === Number(position.id)) ||
      (targetNorm && normalizeRoleKey(o.title) === targetNorm) ||
      String(o.id) === String(position.id)
  )

  const globalLvl = clampPayLevel(position.level_number ?? 1)
  const activeOv =
    found && (position._isDraftOnly || found.override_level !== globalLvl || found.override_hourly_rate != null)
      ? found
      : null

  const effectiveLevel = activeOv ? activeOv.override_level : globalLvl
  const lvlObj = levelRates.find((r) => Number(r.level_number) === effectiveLevel)
  const hourlyRate =
    activeOv?.override_hourly_rate != null
      ? Number(activeOv.override_hourly_rate)
      : Number(lvlObj?.base_pay_rate || 0)
  const showCallRate = Number(lvlObj?.show_call_rate || 0)

  return {
    override: activeOv,
    effectiveLevel,
    hourlyRate,
    showCallRate,
    isManualOverride: Boolean(activeOv),
  }
}
