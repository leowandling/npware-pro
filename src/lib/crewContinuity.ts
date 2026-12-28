import { normalizeAliasKey } from '@/lib/parserCore'

/** Rule key stored in rules_json (Rate Sheet, Master CBA default rules, Global defaults). */
export const CONSOLIDATE_RULE_KEY = 'consolidate_in_show_out_crew'

export const SEPARATE_CREW_TAG = 'Separate Out / Replacement Crew'

const SEPARATE_CREW_RE =
  /\b(separate\s+(?:out|strike|crew)|out\s+only|replacement\s+crew|different\s+crew|new\s+crew|separate\s*\/\s*replacement)\b/i

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/**
 * Resolves `consolidate_in_show_out_crew` (default TRUE) with precedence:
 * Rate Sheet rules_json > legacy parsing_rules > Master CBA default rules > Global defaults.
 * The legacy `same_crew_in_out` key is honored when the new key is absent.
 */
export function isConsolidateInShowOutCrew(
  ...ruleSources: Array<Record<string, unknown> | unknown | null | undefined>
): boolean {
  for (const src of ruleSources) {
    const rec = asRecord(src)
    if (typeof rec[CONSOLIDATE_RULE_KEY] === 'boolean') return rec[CONSOLIDATE_RULE_KEY] as boolean
    if (typeof rec.same_crew_in_out === 'boolean') return rec.same_crew_in_out as boolean
  }
  return true
}

/** Best-effort detection of the crew continuity rule from rate sheet / CBA text. */
export function detectConsolidateInShowOutFromText(rawText?: string | null): boolean | undefined {
  const txt = String(rawText || '')
  if (!txt.trim()) return undefined
  if (
    /(separate|different|new|replacement)\s+(?:out|strike|load[\s-]?out)\s+crew|(?:out|strike|load[\s-]?out)\s+crew\s+(?:is|shall\s+be)\s+(?:separate|different)/i.test(
      txt
    )
  ) {
    return false
  }
  if (
    /same\s+crew\s+(?:for|in|on|works?)\s+(?:load[\s-]?in|in)[\s,/&and]*(?:show)?[\s,/&and]*(?:out|strike|load[\s-]?out)|in\s*[,/&]\s*show\s*[,/&]?\s*(?:and\s*)?out\s+(?:same|one)\s+crew|same\s+crew\s+(?:in|throughout)/i.test(
      txt
    )
  ) {
    return true
  }
  return undefined
}

export interface ContinuityCallRow {
  date: string
  start_time: string
  end_time: string
  phase: string
  role_name: string
  qty: number | string
  silo?: string
  notes?: string
  position_id?: string | number | null
  /** Assignable Show Call (Sho#) headcount recorded against the In-Crew row. */
  show_calls?: number
  /** Set when a Strike / Out call was absorbed into the In-Crew row. */
  out_covered?: boolean
  /** Explicit dispatcher flag: do NOT merge into the In-Crew row. */
  separate_crew?: boolean
}

export interface ContinuityResult<T extends ContinuityCallRow> {
  rows: T[]
  absorbedShowCalls: number
  absorbedOutCalls: number
  extraSlots: number
}

function normalizePhase(phase?: string | null): 'LOAD_IN' | 'SHOW' | 'STRIKE' {
  const p = String(phase || '').trim().toUpperCase().replace(/[\s-]+/g, '_')
  if (p === 'SHOW' || p === 'SHOW_CALL' || p === 'PERFORMANCE') return 'SHOW'
  if (p === 'STRIKE' || p === 'LOAD_OUT' || p === 'LOADOUT' || p === 'OUT' || p === 'CALL_BACK') return 'STRIKE'
  return 'LOAD_IN'
}

const PHASE_ORDER: Record<string, number> = { LOAD_IN: 0, SHOW: 1, STRIKE: 2 }

function phaseRank(phase: string): number {
  return PHASE_ORDER[normalizePhase(phase)] ?? 0
}

function appendNote(existing: string | undefined, add: string): string {
  const base = String(existing || '').trim()
  if (!add || base.includes(add)) return base
  return [base, add].filter(Boolean).join(' | ')
}

/** Parses a persisted `Show Calls: N` tag from call instructions / notes. */
export function parseShowCallsTag(text?: string | null): number {
  const m = String(text || '').match(/Show\s*Calls?\s*\(Sho#\)\s*:\s*(\d+)|Sho#\s*:\s*(\d+)/i)
  const n = Number(m?.[1] ?? m?.[2] ?? 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function buildShowCallsTag(n: number): string {
  return `Sho#: ${n}`
}

/**
 * Collapses In / Show / Out lines for the same role on the same date into ONE dispatchable
 * Load-In crew row. Show Call headcounts become assignable Sho# counts on that row. Separate
 * dispatchable slots are created only for (a) roles with no In-Crew row that day (dedicated
 * show-only roles), (b) headcount exceeding the In-Crew, or (c) lines flagged separate crew.
 * Pure & non-mutating (returns cloned rows); end_time is never altered here.
 */
export function consolidateInShowOutCalls<T extends ContinuityCallRow>(
  rows: readonly T[],
  options: { enabled: boolean; splitBySilo?: boolean }
): ContinuityResult<T> {
  if (!options.enabled) {
    return { rows: rows.map((r) => ({ ...r })), absorbedShowCalls: 0, absorbedOutCalls: 0, extraSlots: 0 }
  }

  const keyOf = (r: T) => {
    const rawNorm = normalizeAliasKey(r.role_name).replace(/lighting/g, 'lights').replace(/pushers?\s*\/\s*backline|backline|fly\s*loaders?/g, 'pushers')
    const roleKey = rawNorm === 'pushers' ? 'role:pushers' : (r.position_id ? `pos:${r.position_id}` : `role:${rawNorm}`)
    const silo = options.splitBySilo ? String(r.silo || 'Main Call').trim().toLowerCase() : ''
    return `${String(r.date || '').slice(0, 10)}|${roleKey}|${silo}`
  }

  const groups = new Map<string, Array<{ row: T; idx: number }>>()
  const passthrough: Array<{ row: T; idx: number }> = []

  rows.forEach((raw, idx) => {
    const row = { ...raw }
    const flagged =
      row.separate_crew === true || SEPARATE_CREW_RE.test(`${row.notes || ''} ${row.role_name || ''}`)
    if (flagged) {
      row.separate_crew = true
      row.notes = appendNote(row.notes, SEPARATE_CREW_TAG)
      passthrough.push({ row, idx })
      return
    }
    const k = keyOf(row)
    const arr = groups.get(k) || []
    arr.push({ row, idx })
    groups.set(k, arr)
  })

  const out: Array<{ row: T; idx: number }> = [...passthrough]
  let absorbedShowCalls = 0
  let absorbedOutCalls = 0
  let extraSlots = 0

  for (const members of groups.values()) {
    const ordered = [...members].sort(
      (a, b) =>
        phaseRank(a.row.phase) - phaseRank(b.row.phase) ||
        String(a.row.start_time).localeCompare(String(b.row.start_time)) ||
        a.idx - b.idx
    )
    const host = ordered[0]
    const hostPhase = normalizePhase(host.row.phase)
    const hostPool = ordered.filter((x) => normalizePhase(x.row.phase) === hostPhase)
    let totalInQty = 0
    for (const h of hostPool) {
      h.row.qty = Math.max(1, Math.round(Number(h.row.qty) || 1))
      totalInQty += Number(h.row.qty)
      out.push(h)
    }
    let remainingShowCover = totalInQty
    let remainingOutCover = totalInQty

    for (const m of ordered) {
      const phase = normalizePhase(m.row.phase)
      if (phase === hostPhase) continue
      const qty = Math.max(1, Math.round(Number(m.row.qty) || 1))
      const poolLeft = phase === 'SHOW' ? remainingShowCover : remainingOutCover
      const covered = Math.min(qty, poolLeft)
      const extra = qty - covered
      if (phase === 'SHOW') remainingShowCover -= covered
      else remainingOutCover -= covered

      if (phase === 'SHOW') {
        host.row.show_calls = (host.row.show_calls || 0) + covered
        absorbedShowCalls += covered
      } else if (phase === 'STRIKE') {
        host.row.out_covered = true
        host.row.notes = appendNote(host.row.notes, 'Covers In + Out (same crew)')
        absorbedOutCalls += covered
      }

      if (extra > 0) {
        extraSlots += 1
        out.push({
          row: {
            ...m.row,
            qty: extra,
            notes: appendNote(
              m.row.notes,
              phase === 'SHOW' ? 'Show Call Only (extra headcount)' : 'Out Add (extra headcount)'
            ),
          },
          idx: m.idx,
        })
      }
    }
  }

  // Normalize the Sho# tag (keep exactly one, final value) on hosts
  const finalRows = out
    .sort((a, b) => a.idx - b.idx)
    .map(({ row }) => {
      if (row.show_calls && row.show_calls > 0) {
        const cleaned = String(row.notes || '')
          .split(' | ')
          .filter((p) => !/^Sho#:\s*\d+/.test(p.trim()))
          .join(' | ')
        row.notes = appendNote(cleaned, buildShowCallsTag(row.show_calls))
      }
      return row
    })

  return { rows: finalRows, absorbedShowCalls, absorbedOutCalls, extraSlots }
}
