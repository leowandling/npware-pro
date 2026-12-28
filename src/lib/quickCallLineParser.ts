import {
  resolveCallLinePay,
  type RateEngineLevelRateRef,
  type RateEngineOverrideRef,
  type RateEnginePositionRef,
} from '@/lib/rateSheetRules'

export interface DynamicPositionRef extends RateEnginePositionRef {
  id: string | number
  position_title?: string | null
  level_number?: number | null
  skill_id?: string | number | null
  aliases?: string[] | null
}

export interface QuickCallParserOptions {
  rateSheetId?: string | number | null
  levelRates?: readonly RateEngineLevelRateRef[]
  overrides?: readonly RateEngineOverrideRef[]
  defaultHeadcount?: number
}

export interface MatchedQuickCallItem {
  position_id: string | number
  role_name: string
  headcount: number
  level: number
  base_pay_rate: number | null
  skill_id?: string | number | null
  matched_token: string
}

export interface UnmatchedQuickCallToken {
  token: string
  raw: string
  headcount: number
}

export interface QuickCallLineParseResult {
  matched: MatchedQuickCallItem[]
  unmatched: UnmatchedQuickCallToken[]
}

/**
 * Normalizes a string for comparison: lowercase, trim, collapses spaces, removes excess punctuation.
 */
export function normalizeToken(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Basic English singular stemming for common union role plurals (riggers -> rigger, hands -> hand, loaders -> loader).
 */
export function stemPlural(s: string): string {
  const norm = normalizeToken(s)
  if (!norm) return ''
  if (norm.endsWith('ies') && norm.length > 4) {
    return norm.slice(0, -3) + 'y'
  }
  if (
    norm.endsWith('es') &&
    norm.length > 3 &&
    (norm.endsWith('ches') || norm.endsWith('shes') || norm.endsWith('sses') || norm.endsWith('xes'))
  ) {
    return norm.slice(0, -2)
  }
  if (norm.endsWith('s') && norm.length > 2 && !norm.endsWith('ss')) {
    return norm.slice(0, -1)
  }
  return norm
}

/**
 * Finds the best matching position from the org's dynamic positions list.
 * Evaluates exact, singular/plural, compound/boundary, and alias matches with zero hardcoded skills.
 */
export function matchPosition(
  token: string,
  positions: readonly DynamicPositionRef[]
): DynamicPositionRef | null {
  const normToken = normalizeToken(token)
  if (!normToken) return null
  const stemToken = stemPlural(normToken)

  let bestPos: DynamicPositionRef | null = null
  let bestScore = 0
  let bestDiff = 999

  for (const pos of positions) {
    const title = pos.position_title || ''
    const normTitle = normalizeToken(title)
    if (!normTitle) continue
    const stemTitle = stemPlural(normTitle)

    let score = 0

    if (normToken === normTitle) {
      score = 100
    } else if (stemToken === stemTitle) {
      score = 95
    } else if (pos.aliases && pos.aliases.some((a) => normalizeToken(a) === normToken || stemPlural(normalizeToken(a)) === stemToken)) {
      score = 92
    } else if (normTitle.endsWith(stemToken) || normTitle.endsWith(normToken)) {
      // e.g. "Stagehand" ends with "hand" or "hands", "Truck Loader" ends with "loader"
      score = 90
    } else if (normTitle.split(' ').includes(stemToken) || normTitle.split(' ').includes(normToken)) {
      // e.g. "Audio A1" includes word "a1", "Video V1" includes "v1", "Spot Op" includes "spot"
      score = 85
    } else if (stemTitle.startsWith(stemToken) || normTitle.startsWith(normToken)) {
      score = 80
    } else if (stemToken.includes(stemTitle) || normToken.includes(normTitle)) {
      score = 75
    } else if (stemTitle.includes(stemToken) || normTitle.includes(normToken)) {
      score = 70
    }

    if (score >= 70) {
      const diff = Math.abs(normTitle.length - normToken.length)
      if (score > bestScore || (score === bestScore && diff < bestDiff)) {
        bestScore = score
        bestDiff = diff
        bestPos = pos
      }
    }
  }

  return bestPos
}

/**
 * Parses a single shorthand token (e.g., "8 riggers", "4 x Audio A1", "V1") into a headcount and role title.
 */
export function extractHeadcountAndRole(
  rawSegment: string,
  defaultHeadcount = 1
): { headcount: number; roleName: string } | null {
  const clean = rawSegment.trim()
  if (!clean) return null

  // 1. Leading quantity: "8 riggers", "4 x Audio A1", "24-hands", "2: V1", "10*Carpenters"
  const leadingMatch = clean.match(/^#?(\d+)\s*(?:x|\*|-|:)?\s*(.+)$/i)
  if (leadingMatch) {
    const qty = parseInt(leadingMatch[1], 10)
    const role = leadingMatch[2].trim()
    if (role && Number.isFinite(qty) && qty > 0) {
      return { headcount: qty, roleName: role }
    }
  }

  // 2. Trailing quantity: "Audio A1 x 4", "Audio A1 (4)", "Riggers: 8", "Hands - 24"
  const trailingMatch = clean.match(/^(.+?)\s*(?:x|\*|-|:|\()\s*(\d+)\s*\)?$/i)
  if (trailingMatch) {
    const qty = parseInt(trailingMatch[2], 10)
    const role = trailingMatch[1].trim()
    if (role && Number.isFinite(qty) && qty > 0) {
      return { headcount: qty, roleName: role }
    }
  }

  // 3. Role name followed by space and count: "Rigger 4", "Stagehand 12"
  const wordCountMatch = clean.match(/^([a-zA-Z\s\/\-_]+?)\s+(\d+)$/i)
  if (wordCountMatch) {
    const qty = parseInt(wordCountMatch[2], 10)
    const role = wordCountMatch[1].trim()
    if (role && Number.isFinite(qty) && qty > 0) {
      return { headcount: qty, roleName: role }
    }
  }

  // 4. No quantity specified: "Rigger", "Audio A1"
  // Make sure it's not purely a number
  if (/^\d+$/.test(clean)) {
    return null
  }

  return { headcount: defaultHeadcount, roleName: clean }
}

/**
 * Parses comma/newline/semicolon-separated shorthand entries like:
 * "8 riggers, 24 hands, 8 loaders" or "4 x Audio A1, 2 V1"
 * against the org's dynamic positions list.
 */
export function parseQuickCallLine(
  input: string,
  positions: readonly DynamicPositionRef[],
  options: QuickCallParserOptions = {}
): QuickCallLineParseResult {
  const result: QuickCallLineParseResult = {
    matched: [],
    unmatched: [],
  }

  if (!input || !input.trim()) return result

  const { rateSheetId = null, levelRates = [], overrides = [], defaultHeadcount = 1 } = options

  // Split by comma, semicolon, newline, pipe, or bullet
  const segments = input
    .split(/[,;\r\n|•]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  for (const seg of segments) {
    const extracted = extractHeadcountAndRole(seg, defaultHeadcount)
    if (!extracted) {
      result.unmatched.push({
        token: seg,
        raw: seg,
        headcount: defaultHeadcount,
      })
      continue
    }

    const matchedPos = matchPosition(extracted.roleName, positions)
    if (matchedPos) {
      const ovr = overrides.find(
        (o) =>
          (rateSheetId === null || String(o.rate_sheet_id || o.contract_id || '') === String(rateSheetId)) &&
          String(o.position_id) === String(matchedPos.id)
      )

      const pay = resolveCallLinePay({
        position: matchedPos,
        override: ovr || null,
        levelRates,
        rateSheetId,
      })

      result.matched.push({
        position_id: matchedPos.id,
        role_name: matchedPos.position_title || extracted.roleName,
        headcount: extracted.headcount,
        level: pay.levelNumber,
        base_pay_rate: pay.basePayRate > 0 ? pay.basePayRate : null,
        skill_id: matchedPos.skill_id ?? null,
        matched_token: extracted.roleName,
      })
    } else {
      result.unmatched.push({
        token: extracted.roleName,
        raw: seg,
        headcount: extracted.headcount,
      })
    }
  }

  return result
}

/**
 * Appends a new role or increments an existing role's headcount in a shorthand line.
 * Useful for Role Quick-Chips:
 * - "" + "Rigger" -> "1 Rigger"
 * - "8 riggers" + "Rigger" -> "9 riggers"
 * - "8 riggers, 24 hands" + "Loader" -> "8 riggers, 24 hands, 1 Loader"
 */
export function appendOrIncrementRole(
  currentShorthand: string,
  roleTitle: string,
  positions: readonly DynamicPositionRef[] = []
): string {
  const clean = currentShorthand.trim()
  if (!clean) {
    return `1 ${roleTitle}`
  }

  // Check if roleTitle is already present in one of the segments
  const segments = clean.split(/([,;\r\n]+)/)
  let found = false

  const updatedSegments = segments.map((seg) => {
    // If it's a delimiter (comma, newline, etc.), keep as is
    if (/^[,;\r\n]+$/.test(seg)) return seg

    const trimmed = seg.trim()
    if (!trimmed) return seg

    const extracted = extractHeadcountAndRole(trimmed)
    if (!extracted) return seg

    // Check if extracted role matches roleTitle
    const normExtracted = normalizeToken(extracted.roleName)
    const normTarget = normalizeToken(roleTitle)
    const stemExtracted = stemPlural(normExtracted)
    const stemTarget = stemPlural(normTarget)

    const matchesDirect =
      normExtracted === normTarget ||
      stemExtracted === stemTarget ||
      normTarget.endsWith(stemExtracted) ||
      normTarget.split(' ').includes(stemExtracted)

    let matchesDynamic = false
    if (!matchesDirect && positions.length > 0) {
      const posExtracted = matchPosition(extracted.roleName, positions)
      const posTarget = matchPosition(roleTitle, positions)
      if (posExtracted && posTarget && String(posExtracted.id) === String(posTarget.id)) {
        matchesDynamic = true
      }
    }

    if (!found && (matchesDirect || matchesDynamic)) {
      found = true
      const newCount = extracted.headcount + 1
      // Replace only the leading or trailing number
      if (/^#?\d+/.test(trimmed)) {
        return trimmed.replace(/^#?\d+/, String(newCount))
      }
      return `${newCount} ${extracted.roleName}`
    }

    return seg
  })

  if (found) {
    return updatedSegments.join('')
  }

  // Not found in existing segments: append with comma
  return `${clean}, 1 ${roleTitle}`
}
