import * as XLSX from 'xlsx'
import { normalizeCompactTimeInput } from '@/lib/stewardTime'

const MONTHS_MAP: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}

function parseBannerDate(cell: string, anchorDate: string): string {
  const s = String(cell || '').replace(/\s+/g, ' ').trim()
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) return s
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/)
  const anchorYear = parseInt(anchorDate.slice(0, 4), 10) || new Date().getFullYear()
  if (slash) {
    const m = parseInt(slash[1], 10), d = parseInt(slash[2], 10)
    const y = slash[3] ? (slash[3].length === 2 ? 2000 + parseInt(slash[3], 10) : parseInt(slash[3], 10)) : anchorYear
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }
  const mon = s.match(/^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/i)
  if (mon) {
    const m = MONTHS_MAP[mon[1].toLowerCase()], d = parseInt(mon[2], 10)
    const y = mon[3] ? parseInt(mon[3], 10) : anchorYear
    if (m && d >= 1 && d <= 31) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }
  return ''
}

function inferPhaseFromBanner(banner: string): 'LOAD_IN' | 'SHOW' | 'STRIKE' {
  const b = banner.toLowerCase()
  if (/(strike|load\s*out|steel\s*out|tear\s*down|rollover)/i.test(b)) return 'STRIKE'
  if (/(show\s*day|\bshow\b|performance|event\s*day)/i.test(b)) return 'SHOW'
  return 'LOAD_IN'
}

function extractStackedDailyRows(raw: string[][], sheetName: string, opts: { anchorDate: string; defaultEndTime: string }): MatrixCallRow[] {
  const rowsOut: MatrixCallRow[] = []
  let curDate = '', curBanner = ''
  let colMap: { start: number; end: number; qty: number; role: number; notes: number } | null = null

  for (let r = 0; r < raw.length; r++) {
    const cells = raw[r].map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
    const nonEmpty = cells.filter(Boolean)
    if (nonEmpty.length === 0) continue

    if (nonEmpty.length <= 2) {
      const maybeDate = parseBannerDate(nonEmpty[0], opts.anchorDate)
      if (maybeDate) { curDate = maybeDate; curBanner = ''; continue }
      if (curDate && !/^(mon|tue|wed|thu|fri|sat|sun)/i.test(nonEmpty[0]) && !/^\d+$/.test(nonEmpty[0])) {
        curBanner = nonEmpty[0]
      }
      continue
    }

    const lowerCells = cells.map((c) => c.toLowerCase())
    const qtyCol = lowerCells.findIndex((c) => /^(qty|quantity|headcount|count|#)$/.test(c))
    const roleCol = lowerCells.findIndex((c) => /^(position|role|skill|classification|title)$/.test(c))
    const startCol = lowerCells.findIndex((c) => /^(time|in|start|call|call\s*time|start\s*time)$/.test(c))
    if (qtyCol >= 0 && roleCol >= 0 && startCol >= 0) {
      const endCol = lowerCells.findIndex((c, idx) => idx !== startCol && /^(out|end|end\s*time|off)$/.test(c))
      const notesCol = lowerCells.findIndex((c) => /^(notes?|lead|steward|dept|department|remarks)$/.test(c))
      colMap = { start: startCol, end: endCol, qty: qtyCol, role: roleCol, notes: notesCol }
      continue
    }

    if (!curDate || !colMap) continue
    const rawQty = cells[colMap.qty] || ''
    if (!/^\d+$/.test(rawQty)) continue
    const qty = parseInt(rawQty, 10)
    const role = (cells[colMap.role] || '').trim()
    if (qty <= 0 || !role) continue

    const stRes = normalizeCompactTimeInput(cells[colMap.start] || '')
    if (!stRes.valid || !stRes.normalized) continue
    const endRaw = colMap.end >= 0 ? (cells[colMap.end] || '') : ''
    const isZeroOnly = /^0+$/.test(endRaw.trim())
    const enRes = endRaw && !isZeroOnly ? normalizeCompactTimeInput(endRaw) : { valid: false, normalized: null }
    const noteText = colMap.notes >= 0 ? (cells[colMap.notes] || '') : ''
    const phase = inferPhaseFromBanner(`${curBanner} ${noteText}`)

    rowsOut.push({
      date: curDate,
      start_time: stRes.normalized,
      end_time: enRes.valid && enRes.normalized ? enRes.normalized : opts.defaultEndTime,
      phase,
      role_name: role,
      qty,
      silo: sheetName,
      notes: [curBanner, noteText].filter(Boolean).join(' - '),
    })
  }
  return rowsOut
}

export interface ExtractedSheetBlock {
  sheetName: string
  text: string
  rowCount: number
}

export function extractWorkbookBlocks(buf: Buffer): ExtractedSheetBlock[] {
  const wb = XLSX.read(buf, { type: 'buffer' })
  const blocks: ExtractedSheetBlock[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws['!ref']) continue

    const raw = XLSX.utils.sheet_to_json(ws, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: false,
    }) as string[][]

    // Forward-fill merged cells so day/offset headers align with call-time columns
    const merges = (ws['!merges'] || []) as XLSX.Range[]
    for (const m of merges) {
      const topVal = String(raw[m.s.r]?.[m.s.c] ?? '').trim()
      if (!topVal) continue
      for (let r = m.s.r; r <= m.e.r; r++) {
        if (!raw[r]) continue
        for (let c = m.s.c; c <= m.e.c; c++) {
          if (!String(raw[r][c] ?? '').trim()) raw[r][c] = topVal
        }
      }
    }

    const lines = raw
      .map((row) =>
        row
          .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
          .join(' | ')
          .replace(/(\s*\|\s*)+$/, '')
      )
      .filter((line) => line.replace(/\|/g, '').trim().length > 0)

    if (lines.length === 0) continue

    // Keep text compact per tab
    blocks.push({
      sheetName,
      text: `=== SHEET: ${sheetName} ===\n${lines.join('\n')}`,
      rowCount: lines.length,
    })
  }

  return blocks
}

const NOTE_ROW = /(special note|not acceptable|^other plant|must have)/i

function parseHHMM(v: string): string {
  const m = String(v || '').match(/(\d{1,2})[:.](\d{2})/)
  if (!m) return ''
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

export interface MatrixCallRow {
  date: string
  start_time: string
  end_time: string
  phase: 'LOAD_IN' | 'SHOW' | 'STRIKE'
  role_name: string
  qty: number
  silo: string
  notes: string
}

/**
 * Deterministic parser for tour "matrix" sheets: roles down column A, one column per day,
 * with DAYS OUT FROM SHOW / ACTIVITY / CALL TIME header rows. Plant/equipment tabs (no CALL TIME row) default to 08:00.
 */
function normalizeMatrixRole(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim()
  if (/^stage\s*hands?\s*[-–]\s*lighting/i.test(s)) return "Electrician / Lighting"
  if (/^stage\s*hands?\s*[-–]\s*audio/i.test(s)) return "Audio"
  if (/^stage\s*hands?\s*[-–]\s*video/i.test(s)) return "Video"
  if (/^stage\s*hands?\s*[-–]\s*set\s*carps/i.test(s)) return "Carpenter"
  if (/^stage\s*hands?\s*[-–]\s*sfx/i.test(s)) return "Pyro / SFX"
  if (/riggers?\s*up/i.test(s)) return "Up Rigger"
  if (/riggers?\s*down/i.test(s)) return "Down Rigger"
  if (/barricade/i.test(s)) return "Barricade / Steel Hand"
  if (/fork\s*lift\s*drivers?/i.test(s)) return "Forklift Driver"
  if (/steel\s*fork\s*lifts?/i.test(s)) return "Steel Forklift"
  if (/runner/i.test(s)) return "Runner"
  if (/catering/i.test(s)) return "Catering Hand"
  if (/^local\s*crew\s*[-–]\s*/i.test(s)) return s.replace(/^local\s*crew\s*[-–]\s*/i, "").trim()
  return s
}
export function extractMatrixCalls(buf: Buffer, opts: { anchorDate: string; defaultEndTime: string }): MatrixCallRow[] {
  const wb = XLSX.read(buf, { type: "buffer" })
  const out: MatrixCallRow[] = []
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws["!ref"]) continue
    const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", blankrows: false, raw: false }) as string[][]
    const daysRows = raw.map((r, idx) => (/^days?\s*out/i.test(String(r[0] ?? "").trim()) ? idx : -1)).filter((i) => i >= 0)
    if (daysRows.length === 0) { out.push(...extractStackedDailyRows(raw, sheetName, opts)); continue }
    const width = Math.max(...raw.map((r) => r.length))
    for (let sIdx = 0; sIdx < daysRows.length; sIdx++) {
      const daysIdx = daysRows[sIdx]
      const nextDaysIdx = sIdx + 1 < daysRows.length ? daysRows[sIdx + 1] : raw.length
      const dayBannerIdx = daysIdx > 0 && /^day\b/i.test(String(raw[daysIdx - 1][0] ?? "").trim()) ? daysIdx - 1 : -1
      const actIdx = raw.findIndex((r, idx) => idx > daysIdx && idx < Math.min(daysIdx + 4, nextDaysIdx) && /^activity/i.test(String(r[0] ?? "").trim()))
      const callIdx = raw.findIndex((r, idx) => idx > daysIdx && idx < Math.min(daysIdx + 5, nextDaysIdx) && /^call\s*time/i.test(String(r[0] ?? "").trim()))
      const headerEnd = Math.max(daysIdx, actIdx, callIdx)
      const dataEnd = sIdx + 1 < daysRows.length ? Math.max(headerEnd + 1, nextDaysIdx - 2) : raw.length
      const topTitle = sheetName === "Sheet1" ? (String(raw[0]?.[0] ?? raw[0]?.[1] ?? "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim() || sheetName) : sheetName
      const siloName = sIdx === 0 ? topTitle : topTitle + " - PLANT"
      const cols: { c: number; daysOut: number; dayShift: number; start: string; activity: string }[] = []
      let lastDays: number | null = null, lastStart = "08:00", lastDayBanner = "", showZeroSeen = false, secondShowDay = false
      for (let c = 1; c < width; c++) {
        const dv = String(raw[daysIdx][c] ?? "").trim()
        const bText = dayBannerIdx >= 0 ? String(raw[dayBannerIdx][c] ?? "").replace(/\s+/g, " ").trim() : ""
        if (bText) lastDayBanner = bText
        if (/^-?\d+$/.test(dv)) {
          const parsedDays = parseInt(dv, 10)
          if (parsedDays === 0 && showZeroSeen && /show\s*day\s*2/i.test(lastDayBanner)) secondShowDay = true
          if (parsedDays === 0) showZeroSeen = true
          if (lastDays !== parsedDays) lastStart = "08:00"
          lastDays = parsedDays
        }
        if (lastDays === null) continue
        const rawCall = callIdx >= 0 ? parseHHMM(String(raw[callIdx][c] ?? "")) : ""
        if (rawCall) lastStart = rawCall
        cols.push({ c, daysOut: lastDays, dayShift: secondShowDay && lastDays <= 0 ? 1 : 0, start: rawCall || lastStart || "08:00", activity: actIdx >= 0 ? String(raw[actIdx][c] ?? "").replace(/\s+/g, " ").trim() : "" })
      }
      for (let r = headerEnd + 1; r < dataEnd; r++) {
        const rawRole = String(raw[r][0] ?? "").split(/\r?\n/)[0].replace(/\s+/g, " ").trim()
        if (!rawRole || NOTE_ROW.test(rawRole) || /^(day|days?\s*out|activity|call\s*time|other\s*plant)/i.test(rawRole)) continue
        const role = normalizeMatrixRole(rawRole)
        for (const col of cols) {
          const cell = String(raw[r][col.c] ?? "").trim()
          const m = cell.match(/^\(?\s*(\d+)/)
          const qty = m ? parseInt(m[1], 10) : 0
          if (qty <= 0) continue
          out.push({ date: addDays(opts.anchorDate, -col.daysOut + col.dayShift), start_time: col.start, end_time: opts.defaultEndTime, phase: col.daysOut > 0 ? "LOAD_IN" : col.daysOut === 0 ? "SHOW" : "STRIKE", role_name: role, qty, silo: siloName, notes: col.activity })
        }
      }
    }
  }
  return out
}

export function extractStackedDailyFromText(
  text: string,
  opts: { anchorDate: string; defaultEndTime: string }
): MatrixCallRow[] {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const out: MatrixCallRow[] = []
  let curDate = '', curBanner = ''
  const rowRe = /^(\d{1,2}(?::\d{2})?\s*[ap]m?|\d{1,2}:\d{2})\s+(?:(\d{1,2}(?::\d{2})?\s*[ap]m?|\d{1,2}:\d{2})\s+)?(\d+)\s+(.+)$/i

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s*\|\s*/g, ' ').trim()
    const maybeDate = parseBannerDate(line, opts.anchorDate)
    if (maybeDate) { curDate = maybeDate; curBanner = ''; continue }
    if (/^(day\s*\d+|show\s*day|steel\s*out|load\s*out|prep)/i.test(line)) { curBanner = line; continue }
    if (!curDate) continue

    const m = line.match(rowRe)
    if (!m) continue
    const qty = parseInt(m[3], 10)
    if (qty <= 0) continue
    const stRes = normalizeCompactTimeInput(m[1])
    if (!stRes.valid || !stRes.normalized) continue
    const endRaw = m[2] ? m[2].trim() : ''
    const isZeroOnly = /^0+$/.test(endRaw)
    const enRes = endRaw && !isZeroOnly ? normalizeCompactTimeInput(endRaw) : { valid: false, normalized: null }
    const rest = m[4].trim()
    if (!rest || /^(quantity|position|notes|time|out)\b/i.test(rest)) continue

    out.push({
      date: curDate,
      start_time: stRes.normalized,
      end_time: enRes.valid && enRes.normalized ? enRes.normalized : opts.defaultEndTime,
      phase: inferPhaseFromBanner(`${curBanner} ${rest}`),
      role_name: rest,
      qty,
      silo: 'Main Call',
      notes: curBanner,
    })
  }
  return out
}