import * as XLSX from 'xlsx'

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
export function extractMatrixCalls(
  buf: Buffer,
  opts: { anchorDate: string; defaultEndTime: string }
): MatrixCallRow[] {
  const wb = XLSX.read(buf, { type: 'buffer' })
  const out: MatrixCallRow[] = []
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws['!ref']) continue
    const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false, raw: false }) as string[][]
    const find = (re: RegExp) => raw.findIndex((r) => re.test(String(r[0] ?? '').trim()))
    const daysIdx = find(/^days?\s*out/i)
    const actIdx = find(/^activity/i)
    const callIdx = find(/^call\s*time/i)
    const headerEnd = Math.max(callIdx, actIdx, daysIdx)
    if (daysIdx < 0) continue
    const width = Math.max(...raw.map((r) => r.length))

    const cols: { c: number; daysOut: number; start: string; activity: string }[] = []
    let lastDays: number | null = null
    for (let c = 1; c < width; c++) {
      const dv = String(raw[daysIdx][c] ?? '').trim()
      if (/^-?\d+$/.test(dv)) lastDays = parseInt(dv, 10)
      if (lastDays === null) continue
      cols.push({
        c,
        daysOut: lastDays,
        start: (callIdx >= 0 ? parseHHMM(String(raw[callIdx][c] ?? '')) : '') || '08:00',
        activity: actIdx >= 0 ? String(raw[actIdx][c] ?? '').replace(/\s+/g, ' ').trim() : '',
      })
    }

    for (let r = headerEnd + 1; r < raw.length; r++) {
      const role = String(raw[r][0] ?? '').split(/\r?\n/)[0].replace(/\s+/g, ' ').trim()
      if (!role || NOTE_ROW.test(role)) continue
      for (const col of cols) {
        const cell = String(raw[r][col.c] ?? '').trim()
        const m = cell.match(/^\(?\s*(\d+)/)
        const qty = m ? parseInt(m[1], 10) : 0
        if (qty <= 0) continue
        out.push({
          date: addDays(opts.anchorDate, -col.daysOut),
          start_time: col.start,
          end_time: opts.defaultEndTime,
          phase: col.daysOut > 0 ? 'LOAD_IN' : col.daysOut === 0 ? 'SHOW' : 'STRIKE',
          role_name: role,
          qty,
          silo: sheetName,
          notes: [col.activity, /[a-z]/i.test(cell) ? cell.replace(/\s+/g, ' ') : ''].filter(Boolean).join(' - '),
        })
      }
    }
  }
  return out
}
