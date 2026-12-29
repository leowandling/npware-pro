import type { ExtractedContractRules } from '@/lib/rateSheetRules'

export interface SkillAliasRecord {
  id?: string
  alias_text: string
  alias_normalized: string
  canonical_skill_name: string
  position_id?: number | null
  skill_id?: number | null
}

export interface AdminGlobalSettingsRecord {
  id?: string
  org_id?: string
  default_call_end_time: string
  default_rules_json: ExtractedContractRules
  strip_venue_prefixes: boolean
  known_venue_employer_prefixes: string[]
  updated_at?: string
}

export interface SanitizedLevelRate {
  level_number: number
  label: string
  base_pay_rate: number
  show_call_rate: number
}

export interface LocalParsedCallRow {
  date: string
  start_time: string
  end_time: string
  phase: 'LOAD_IN' | 'SHOW' | 'STRIKE'
  role_name: string
  qty: number
  silo: string
  notes: string
}

export function normalizeAliasKey(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Builds candidate prefix strings dynamically from configured Venue names, Employer names,
 * and Admin-configured prefixes (zero hardcoded union/venue/employer names).
 * Also derives clean acronyms for multi-word venue/employer names (e.g. "San Jose Convention Center" -> "SJCC").
 */
export function buildDynamicPrefixList(
  venueNames: string[] = [],
  employerNames: string[] = [],
  configuredPrefixes: string[] = []
): string[] {
  const prefixes = new Set<string>()
  const add = (val: string) => {
    const clean = val.trim()
    if (clean.length >= 2) prefixes.add(clean)
  }

  for (const p of configuredPrefixes) add(p)

  for (const raw of [...venueNames, ...employerNames]) {
    const clean = String(raw || '')
      .replace(/\b(inc\.?|llc\.?|corp\.?|ltd\.?|co\.?)\b/gi, '')
      .trim()
    if (!clean) continue
    add(clean)
    const words = clean.split(/\s+/).filter((w) => w.length > 0)
    // Add first distinctive word if >= 3 chars (e.g. "SAP" from "SAP Center", "Encore" from "Encore Global")
    if (words[0] && words[0].length >= 3 && !/^(the|san|los|new|bay|city|civic|main)$/i.test(words[0])) {
      add(words[0])
    }
    // Add acronym for 3+ word names (e.g. "San Jose Convention Center" -> "SJCC")
    if (words.length >= 3) {
      const acro = words
        .filter((w) => !/^(of|the|at|and|for)$/i.test(w))
        .map((w) => w[0])
        .join('')
        .toUpperCase()
      if (acro.length >= 3 && acro.length <= 6) add(acro)
    }
  }

  // Sort longest first so multi-word prefixes strip before shorter tokens
  return Array.from(prefixes).sort((a, b) => b.length - a.length)
}

/**
 * Strictly strips venue/employer prefixes from skill/position names (e.g. "SAP Steward" -> "Steward",
 * "Encore - Audio A1" -> "Audio A1", "SJCC Rigging Lead" -> "Rigging Lead").
 * Never leaves an empty string; falls back to the trimmed original if stripping would erase everything.
 */
export function stripVenueEmployerPrefixes(
  rawName: string,
  knownPrefixes: string[] = []
): string {
  const original = String(rawName || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!original) return ''

  let current = original
  // Strip bracketed venue/employer prefix like "[SAP] Steward" or "(SJCC) Rigger"
  current = current.replace(/^[\[\(][^\]\)]{2,36}[\]\)]\s*[-–—:|]?\s*/i, '').trim()

  // Strip any matching dynamic venue/employer prefix at the start of the role name
  for (const prefix of knownPrefixes) {
    if (!prefix || prefix.length < 2) continue
    const re = new RegExp(`^${escapeRegex(prefix)}(?:\\s*[-–—:|/]\\s*|\\s+)(.+)$`, 'i')
    const m = current.match(re)
    if (m?.[1] && m[1].trim().length >= 2) {
      current = m[1].trim()
      break
    }
  }

  // Clean stray leading/trailing punctuation
  current = current.replace(/^[-–—:|/\s]+|[-–—:|/\s]+$/g, '').trim()
  return current.length >= 2 ? current : original
}

/**
 * Resolves a raw parsed role string through:
 * 1. Dynamic venue/employer prefix stripping (when enabled)
 * 2. Shared `skill_aliases` dictionary lookup
 * Returns the clean canonical skill name and matched alias metadata.
 */
export function resolveCanonicalSkillName(params: {
  rawRole: string
  aliases?: SkillAliasRecord[]
  knownPrefixes?: string[]
  stripPrefixes?: boolean
}): {
  canonical: string
  stripped: string
  matchedAlias: SkillAliasRecord | null
} {
  const { rawRole, aliases = [], knownPrefixes = [], stripPrefixes = true } = params
  let stripped = stripPrefixes
    ? stripVenueEmployerPrefixes(rawRole, knownPrefixes)
    : String(rawRole || '').trim()

  if (/^truck\s*loaders?$|^loaders?$/i.test(stripped)) stripped = 'Loaders'
  const normStripped = normalizeAliasKey(stripped)
  const normRaw = normalizeAliasKey(rawRole)

  const aliasMap = new Map<string, SkillAliasRecord>()
  for (const a of aliases) {
    const k = a.alias_normalized || normalizeAliasKey(a.alias_text)
    if (k) aliasMap.set(k, a)
  }

  const hit = aliasMap.get(normStripped) || aliasMap.get(normRaw) || null
  if (hit) {
    const cleanCanon = stripPrefixes
      ? stripVenueEmployerPrefixes(hit.canonical_skill_name, knownPrefixes)
      : hit.canonical_skill_name.trim()
    const rawHasHead = /\b(head|lead)\b/i.test(stripped)
    const canonHasHead = /\b(head|lead)\b/i.test(cleanCanon || hit.canonical_skill_name)
    if (!rawHasHead || canonHasHead) {
      return {
        canonical: cleanCanon || hit.canonical_skill_name,
        stripped,
        matchedAlias: hit,
      }
    }
  }

  return {
    canonical: stripped,
    stripped,
    matchedAlias: null,
  }
}

/**
 * Safely parses numeric or formatted dollar strings ("$48.50/hr", "1,250.00") into a finite number >= 0.
 */
export function parseDollarAmount(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? Number(val.toFixed(4)) : 0
  if (val == null) return 0
  const cleaned = String(val)
    .replace(/[$,\s]/g, '')
    .replace(/\/(?:hr|hour|call|day|wk|show).*$/i, '')
    .trim()
  if (!cleaned) return 0
  const n = Number(cleaned)
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(4)) : 0
}

/**
 * Safely normalizes fringe / dues percentages into decimals (e.g. "10%" -> 0.10, 4 -> 0.04, 0.08 -> 0.08).
 */
export function normalizeFringeRate(val: unknown): number {
  if (val == null || val === '') return 0
  const cleaned = String(val).replace(/[%\s]/g, '').trim()
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 1 ? Number((n / 100).toFixed(6)) : Number(n.toFixed(6))
}

/**
 * Validates, clamps (Levels 1-30), parses formatted dollar amounts, and deduplicates rate sheet levels.
 */
export function sanitizeRateSheetLevels(rawLevels: unknown): SanitizedLevelRate[] {
  if (!Array.isArray(rawLevels)) return []
  const byLevel = new Map<number, SanitizedLevelRate>()
  for (const item of rawLevels) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const lvl = Math.round(Number(rec.level_number ?? rec.level ?? 0))
    if (!Number.isFinite(lvl) || lvl < 1 || lvl > 30) continue
    const base = parseDollarAmount(rec.base_pay_rate ?? rec.hourly_rate ?? rec.rate)
    const showCall = parseDollarAmount(rec.show_call_rate ?? rec.show_rate)
    const label = String(rec.label || rec.level_name || `Level ${lvl}`).trim() || `Level ${lvl}`
    const existing = byLevel.get(lvl)
    if (!existing || base > existing.base_pay_rate || showCall > existing.show_call_rate) {
      byLevel.set(lvl, {
        level_number: lvl,
        label,
        base_pay_rate: base,
        show_call_rate: showCall,
      })
    }
  }
  return Array.from(byLevel.values()).sort((a, b) => a.level_number - b.level_number)
}

export function normalizeHHMM(raw?: string | null, fallback = ''): string {
  const s = String(raw || '').trim()
  if (!s) return fallback
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)?$/i)
  if (!m) return fallback
  let h = parseInt(m[1], 10)
  const min = m[2] ? m[2].padStart(2, '0') : '00'
  const ap = (m[3] || '').toLowerCase()
  if (ap.startsWith('p') && h < 12) h += 12
  if (ap.startsWith('a') && h === 12) h = 0
  if (h < 0 || h > 23 || parseInt(min, 10) > 59) return fallback
  return `${String(h).padStart(2, '0')}:${min}`
}

/**
 * Enforces the Dispatch default end-time lock (`23:59` unless explicitly specified & distinct from start time).
 */
export function enforceDefaultEndTime(
  startHHMM: string,
  rawEndHHMM?: string | null,
  defaultEndTime = '23:59'
): string {
  const safeDefault = normalizeHHMM(defaultEndTime, '23:59') || '23:59'
  const cleanEnd = normalizeHHMM(rawEndHHMM, '')
  if (!cleanEnd || cleanEnd === startHHMM) return safeDefault
  return cleanEnd
}

/**
 * Splits oversized call sheet text into manageable batches along day/blank-line boundaries
 * for reliable gemini-3.5-flash-lite parsing without output token truncation.
 */
export function chunkLargeCallSheetText(rawText: string, maxChunkChars = 18000): string[] {
  const clean = String(rawText || '').trim()
  if (!clean) return []
  if (clean.length <= maxChunkChars) return [clean]

  const lines = clean.split(/\r?\n/)
  const chunks: string[] = []
  let current: string[] = []
  let curLen = 0

  for (const line of lines) {
    const addLen = line.length + 1
    if (curLen + addLen > maxChunkChars && current.length > 0) {
      chunks.push(current.join('\n'))
      current = [line]
      curLen = addLen
    } else {
      current.push(line)
      curLen += addLen
    }
  }
  if (current.length > 0) chunks.push(current.join('\n'))
  return chunks
}

/**
 * Deterministic local/offline call-sheet parser (used for Local mode, scanned/text PDF fallback,
 * and cloud outage resilience). Preserves dates, room/silo headers, 23:59 end-time lock, and skill aliases.
 */
export function localParseCallSheetText(
  rawText: string,
  options: {
    defaultEndTime?: string
    fallbackDate?: string
    aliases?: SkillAliasRecord[]
    knownPrefixes?: string[]
    stripPrefixes?: boolean
  } = {}
): {
  project_name: string
  start_date: string
  end_date: string
  calls: LocalParsedCallRow[]
} {
  const defaultEnd = normalizeHHMM(options.defaultEndTime, '23:59') || '23:59'
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const project_name = lines[0]?.slice(0, 90) || ''
  let curDate = options.fallbackDate || new Date().toISOString().slice(0, 10)
  let curSilo = 'Main Call'
  let curPhase: 'LOAD_IN' | 'SHOW' | 'STRIKE' = 'LOAD_IN'

  const calls: LocalParsedCallRow[] = []

  for (const ln of lines) {
    // Detect ISO or US dates
    const dm = ln.match(/\b(20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/20\d{2})\b/)
    if (dm) {
      if (dm[1].includes('/')) {
        const [mm, dd, yyyy] = dm[1].split('/')
        curDate = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
      } else {
        curDate = dm[1]
      }
    }

    // Detect phase switches
    if (/\b(strike|load[\s-]?out|tear[\s-]?down)\b/i.test(ln)) curPhase = 'STRIKE'
    else if (/\b(show\s*call|performance|show\s*day)\b/i.test(ln)) curPhase = 'SHOW'
    else if (/\b(load[\s-]?in|set[\s-]?up|rigging\s*in)\b/i.test(ln)) curPhase = 'LOAD_IN'

    // Detect room / silo headers (e.g. "Room: Grand Ballroom", "Hall B", "Main Stage")
    const siloMatch = ln.match(
      /^(?:room|silo|location|area|stage)\s*[:\-–]\s*(.+)$/i
    ) || ln.match(/^((?:grand\s+)?ballroom\s*[a-z0-9]*|hall\s+[a-z0-9]+|main\s+stage|arena\s+bowl|exhibit\s+hall\s*[a-z0-9]*)$/i)
    if (siloMatch?.[1]) {
      curSilo = siloMatch[1].trim().slice(0, 60)
      continue
    }

    // Match time range (e.g., "08:00 - 16:00" or "8:00 AM") and headcount qty
    const rangeMatch = ln.match(
      /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i
    )
    const singleTimeMatch = !rangeMatch ? ln.match(/\b(\d{1,2}:\d{2}\s*(?:am|pm)?)\b/i) : null
    const startRaw = rangeMatch?.[1] || singleTimeMatch?.[1]
    const endRaw = rangeMatch?.[2] || ''

    const qtyMatch =
      ln.match(/\b(\d{1,2})\s*(?:x\b|techs?|hands?|stagehands?|riggers?|audio|video|lighting|carp|loaders?|stewards?|heads?|ops?|a1|a2|v1|l1|ld|elec|fork)/i) ||
      ln.match(/^(\d{1,2})\s+[a-z]/i)

    if (startRaw && qtyMatch) {
      const startTime = normalizeHHMM(startRaw, '08:00')
      const isZeroOnly = /^0+$/.test(endRaw.trim())
      const resolvedEnd = isZeroOnly ? defaultEnd : endRaw
      const endTime = enforceDefaultEndTime(startTime, resolvedEnd, defaultEnd)
      const cleanedRoleRaw = ln
        .replace(rangeMatch?.[0] || singleTimeMatch?.[0] || '', '')
        .replace(qtyMatch[0], qtyMatch[0].replace(/^\d+\s*x?\s*/i, ''))
        .replace(/\b(20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/20\d{2})\b/g, '')
        .replace(/^[-–•|:\s]+|[-–•|:\s]+$/g, '')
        .trim()
        .slice(0, 70)

      const resolved = resolveCanonicalSkillName({
        rawRole: cleanedRoleRaw || 'Stagehand',
        aliases: options.aliases,
        knownPrefixes: options.knownPrefixes,
        stripPrefixes: options.stripPrefixes !== false,
      })

      calls.push({
        date: curDate,
        start_time: startTime,
        end_time: endTime,
        phase: curPhase,
        role_name: resolved.canonical || 'Stagehand',
        qty: Math.max(1, Number(qtyMatch[1]) || 1),
        silo: curSilo,
        notes: cleanedRoleRaw && cleanedRoleRaw !== resolved.canonical ? cleanedRoleRaw : '',
      })
    }
  }

  const dates = calls.map((c) => c.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  return {
    project_name,
    start_date: dates[0] || curDate,
    end_date: dates[dates.length - 1] || curDate,
    calls,
  }
}
