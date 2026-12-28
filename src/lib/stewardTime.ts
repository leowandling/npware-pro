/**
 * Compact 24-hour HH:MM time normalization and inheritance helpers for the
 * Steward Reconciliation Grid (ANTI-08).
 *
 * Rules:
 * - Fast shorthand on blur: "800" / "0800" -> "08:00", "2230" -> "22:30", "8" -> "08:00", "8:30pm" -> "20:30"
 * - Blank input normalizes to `null` (stored as NULL in steward_time_entries)
 * - Start pre-fills from linked labor_calls.call_start (or start_time), editable by steward
 * - End ALWAYS defaults blank (NEVER inherits dispatch's 23:59 conflict-lock end time)
 */

export interface CompactTimeResult {
  valid: boolean
  normalized: string | null
}

function formatHHMM(h: number, m: number): CompactTimeResult {
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return { valid: false, normalized: null }
  }
  return {
    valid: true,
    normalized: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
  }
}

export function normalizeCompactTimeInput(raw?: string | null): CompactTimeResult {
  const s = String(raw ?? '').trim()
  if (!s) return { valid: true, normalized: null }

  const lower = s.toLowerCase().replace(/\./g, '')
  const apMatch = lower.match(/\s*(am|pm|a|p)$/)
  const meridiem = apMatch ? apMatch[1] : ''
  const core = (apMatch ? lower.slice(0, apMatch.index) : lower).trim()

  const applyMeridiem = (h: number): number => {
    if (!meridiem) return h
    if (h < 1 || h > 12) return -1
    if (meridiem.startsWith('p')) return h === 12 ? 12 : h + 12
    return h === 12 ? 0 : h
  }

  // Colon form: "8:00", "08:30", "22:30", "8:00pm"
  const colonMatch = core.match(/^(\d{1,2}):(\d{2})$/)
  if (colonMatch) {
    const h = applyMeridiem(parseInt(colonMatch[1], 10))
    const m = parseInt(colonMatch[2], 10)
    return formatHHMM(h, m)
  }

  // Pure digit shorthand: "8" -> 08:00, "14" -> 14:00, "800" -> 08:00, "830" -> 08:30, "0800" -> 08:00, "2230" -> 22:30
  if (/^\d{1,4}$/.test(core)) {
    let h = -1
    let m = 0
    if (core.length <= 2) {
      h = parseInt(core, 10)
      m = 0
    } else if (core.length === 3) {
      h = parseInt(core.slice(0, 1), 10)
      m = parseInt(core.slice(1, 3), 10)
    } else {
      h = parseInt(core.slice(0, 2), 10)
      m = parseInt(core.slice(2, 4), 10)
    }
    h = applyMeridiem(h)
    return formatHHMM(h, m)
  }

  return { valid: false, normalized: null }
}

/**
 * Extracts a 24-hour HH:MM string from a labor_call's start_time or ISO call_start timestamp.
 * Uses local time for full ISO timestamps so it aligns with `toLocaleDateString('en-CA')`.
 */
export function extractCallStartHHMM(
  call?: { start_time?: string | null; call_start?: string | null } | null
): string {
  if (!call) return ''

  if (call.start_time) {
    const direct = normalizeCompactTimeInput(call.start_time)
    if (direct.valid && direct.normalized) return direct.normalized
  }

  const raw = String(call.call_start || '').trim()
  if (!raw) return ''

  // If raw is already HH:MM shorthand rather than an ISO timestamp
  const maybeShort = normalizeCompactTimeInput(raw)
  if (maybeShort.valid && maybeShort.normalized) return maybeShort.normalized

  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Resolves initial Start & End display values for a Steward Grid row:
 * - Start: saved steward_time_entries.start_time, falling back to linked labor_calls start time
 * - End: ONLY saved steward_time_entries.end_time (blank by default — never inherits dispatch 23:59)
 */
export function resolveStewardRowTimes(params: {
  savedStart?: string | null
  savedEnd?: string | null
  callStart?: string | null
  callStartTime?: string | null
}): { start_time: string; end_time: string } {
  const savedStartRes = normalizeCompactTimeInput(params.savedStart)
  const start_time =
    savedStartRes.valid && savedStartRes.normalized
      ? savedStartRes.normalized
      : extractCallStartHHMM({
          start_time: params.callStartTime,
          call_start: params.callStart,
        })

  const savedEndRes = normalizeCompactTimeInput(params.savedEnd)
  const end_time = savedEndRes.valid && savedEndRes.normalized ? savedEndRes.normalized : ''

  return { start_time, end_time }
}

/**
 * Formats an ISO YYYY-MM-DD date string directly into zero-padded MM-DD-YY
 * (e.g., "2026-10-09" -> "10-09-26") without Date/timezone parsing to prevent
 * UTC day-shift bugs while keeping underlying state/sorting/persistence in ISO YYYY-MM-DD.
 */
export function formatCompactDateMMDDYY(isoDate?: string | null): string {
  const raw = String(isoDate || '').trim()
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return raw
  return `${m[2]}-${m[3]}-${m[1].slice(-2)}`
}
