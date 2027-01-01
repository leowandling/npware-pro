/**
 * Pure TypeScript PDF Document Builder.
 * Generates standard PDF 1.4 binary documents without any external npm dependencies.
 * Fully compatible with all PDF readers (Chrome, Adobe Acrobat, Edge, Apple Preview).
 */

export type StandardPdfFont =
  | 'Helvetica'
  | 'Helvetica-Bold'
  | 'Helvetica-Oblique'
  | 'Courier'
  | 'Courier-Bold'
  | 'Times-Roman'
  | 'Times-Bold'

export interface PageOptions {
  landscape?: boolean
}

export interface TextOptions {
  align?: 'left' | 'center' | 'right'
  maxWidth?: number
}

export interface TableColumnDef {
  header: string
  width: number
  align?: 'left' | 'center' | 'right'
  dataKey?: string
}

export interface TableOptions {
  startY: number
  columns: TableColumnDef[]
  rows: (string | number)[][] | Record<string, string | number>[]
  rowHeight?: number
  headerHeight?: number
  fontSize?: number
  headerFontSize?: number
  drawBorder?: boolean
  alternateRowBg?: boolean
  margin?: number
}

const FONT_MAP: Record<StandardPdfFont, string> = {
  Helvetica: '/F1',
  'Helvetica-Bold': '/F2',
  'Helvetica-Oblique': '/F3',
  Courier: '/F4',
  'Courier-Bold': '/F5',
  'Times-Roman': '/F6',
  'Times-Bold': '/F7',
}

function escapePdfString(str: string): string {
  // Normalize typography characters to standard ASCII / WinAnsi
  const normalized = String(str ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, '--')
    .replace(/–/g, '-')
    .replace(/•/g, '*')
    .replace(/…/g, '...')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()

  // Escape parentheses and backslashes for PDF string literal
  let out = ''
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += '\\' + ch
    } else {
      const code = ch.charCodeAt(0)
      if (code < 128) {
        out += ch
      } else {
        // Fallback for non-ASCII
        out += '?'
      }
    }
  }
  return out
}

export class PdfDocument {
  private pages: {
    width: number
    height: number
    commands: string[]
  }[] = []
  private currentPageIndex = -1
  private currentFont: StandardPdfFont = 'Helvetica'
  private currentFontSize = 10
  private currentR = 0
  private currentG = 0
  private currentB = 0

  constructor(options: PageOptions = {}) {
    this.addPage(options)
  }

  public addPage(options: PageOptions = {}): this {
    const isLandscape = Boolean(options.landscape)
    const width = isLandscape ? 792 : 612 // Letter size in points (72 pt/in)
    const height = isLandscape ? 612 : 792

    this.pages.push({
      width,
      height,
      commands: [],
    })
    this.currentPageIndex = this.pages.length - 1
    return this
  }

  public setPage(index: number): this {
    if (index >= 0 && index < this.pages.length) {
      this.currentPageIndex = index
    }
    return this
  }

  public getPageCount(): number {
    return this.pages.length
  }

  public getCurrentPageIndex(): number {
    return this.currentPageIndex
  }

  public getPageDimensions(): { width: number; height: number } {
    const p = this.pages[this.currentPageIndex]
    return { width: p.width, height: p.height }
  }

  private cmd(op: string) {
    if (this.currentPageIndex >= 0) {
      this.pages[this.currentPageIndex].commands.push(op)
    }
  }

  private toPdfY(topY: number): number {
    const h = this.pages[this.currentPageIndex]?.height || 792
    return Math.round((h - topY) * 100) / 100
  }

  public setFont(font: StandardPdfFont, size: number): this {
    this.currentFont = font
    this.currentFontSize = Math.max(4, size)
    return this
  }

  public setTextColor(r: number, g = r, b = r): this {
    // Normalizes 0-255 or 0-1
    const nr = r > 1 ? r / 255 : r
    const ng = g > 1 ? g / 255 : g
    const nb = b > 1 ? b / 255 : b
    this.currentR = nr
    this.currentG = ng
    this.currentB = nb
    return this
  }

  public setDrawColor(r: number, g = r, b = r): this {
    const nr = (r > 1 ? r / 255 : r).toFixed(3)
    const ng = (g > 1 ? g / 255 : g).toFixed(3)
    const nb = (b > 1 ? b / 255 : b).toFixed(3)
    this.cmd(`${nr} ${ng} ${nb} RG`)
    return this
  }

  public setFillColor(r: number, g = r, b = r): this {
    const nr = (r > 1 ? r / 255 : r).toFixed(3)
    const ng = (g > 1 ? g / 255 : g).toFixed(3)
    const nb = (b > 1 ? b / 255 : b).toFixed(3)
    this.cmd(`${nr} ${ng} ${nb} rg`)
    return this
  }

  public setLineWidth(w: number): this {
    this.cmd(`${Math.max(0.1, w).toFixed(2)} w`)
    return this
  }

  /**
   * Approximate character width calculation in points.
   */
  public getStringWidth(str: string, font = this.currentFont, size = this.currentFontSize): number {
    const clean = String(str ?? '')
    if (font.startsWith('Courier')) {
      return clean.length * size * 0.6
    }
    // Helvetica / Times proportional estimate
    const isBold = font.includes('Bold')
    let w = 0
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i]
      if (/[ijl\s.,:;!'|()]/.test(c)) {
        w += size * 0.28
      } else if (/[mwWMQ@#%&]/.test(c)) {
        w += size * (isBold ? 0.8 : 0.72)
      } else if (/[0-9]/.test(c)) {
        w += size * 0.55
      } else if (/[A-Z]/.test(c)) {
        w += size * (isBold ? 0.65 : 0.6)
      } else {
        w += size * (isBold ? 0.54 : 0.48)
      }
    }
    return Math.round(w * 10) / 10
  }

  public text(
    str: string,
    x: number,
    y: number,
    options: TextOptions = {}
  ): this {
    const clean = String(str ?? '').trim()
    if (!clean) return this

    let renderX = x
    const strWidth = this.getStringWidth(clean)

    if (options.align === 'center') {
      renderX = x - strWidth / 2
    } else if (options.align === 'right') {
      renderX = x - strWidth
    }

    const pdfY = this.toPdfY(y)
    const fontRef = FONT_MAP[this.currentFont] || '/F1'
    const escaped = escapePdfString(clean)

    this.cmd('q')
    this.cmd(`${this.currentR.toFixed(3)} ${this.currentG.toFixed(3)} ${this.currentB.toFixed(3)} rg`)
    this.cmd('BT')
    this.cmd(`${fontRef} ${this.currentFontSize} Tf`)
    this.cmd(`1 0 0 1 ${renderX.toFixed(2)} ${pdfY.toFixed(2)} Tm`)
    this.cmd(`(${escaped}) Tj`)
    this.cmd('ET')
    this.cmd('Q')
    return this
  }

  public line(x1: number, y1: number, x2: number, y2: number): this {
    const py1 = this.toPdfY(y1)
    const py2 = this.toPdfY(y2)
    this.cmd(`${x1.toFixed(2)} ${py1.toFixed(2)} m ${x2.toFixed(2)} ${py2.toFixed(2)} l S`)
    return this
  }

  public rect(
    x: number,
    y: number,
    w: number,
    h: number,
    style: 'S' | 'F' | 'DF' = 'S'
  ): this {
    const py = this.toPdfY(y + h)
    let op = 'S'
    if (style === 'F') op = 'f'
    else if (style === 'DF') op = 'B'
    this.cmd(`${x.toFixed(2)} ${py.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`)
    return this
  }

  public circle(
    cx: number,
    cy: number,
    r: number,
    style: 'S' | 'F' | 'DF' = 'S'
  ): this {
    // Approximate circle with 4 cubic Bézier curves (k ~ 0.55228475)
    const k = r * 0.55228475
    const py = this.toPdfY(cy)
    const x0 = cx - r
    const x1 = cx - k
    const x2 = cx + k
    const x3 = cx + r
    const y0 = py - r
    const y1 = py - k
    const y2 = py + k
    const y3 = py + r

    let op = 'S'
    if (style === 'F') op = 'f'
    else if (style === 'DF') op = 'B'

    this.cmd(
      `${cx.toFixed(2)} ${y3.toFixed(2)} m ` +
        `${x2.toFixed(2)} ${y3.toFixed(2)} ${x3.toFixed(2)} ${y2.toFixed(2)} ${x3.toFixed(2)} ${py.toFixed(2)} c ` +
        `${x3.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y0.toFixed(2)} ${cx.toFixed(2)} ${y0.toFixed(2)} c ` +
        `${x1.toFixed(2)} ${y0.toFixed(2)} ${x0.toFixed(2)} ${y1.toFixed(2)} ${x0.toFixed(2)} ${py.toFixed(2)} c ` +
        `${x0.toFixed(2)} ${y2.toFixed(2)} ${x1.toFixed(2)} ${y3.toFixed(2)} ${cx.toFixed(2)} ${y3.toFixed(2)} c ${op}`
    )
    return this
  }

  public wrapText(text: string, maxWidth: number): string[] {
    const raw = String(text ?? '')
    if (!raw) return []

    const paragraphs = raw.split(/\r?\n/)
    const lines: string[] = []

    for (const p of paragraphs) {
      const words = p.split(/\s+/).filter(Boolean)
      if (words.length === 0) {
        lines.push('')
        continue
      }

      let currentLine = words[0]
      for (let i = 1; i < words.length; i++) {
        const candidate = currentLine + ' ' + words[i]
        if (this.getStringWidth(candidate) <= maxWidth) {
          currentLine = candidate
        } else {
          lines.push(currentLine)
          currentLine = words[i]
        }
      }
      lines.push(currentLine)
    }
    return lines
  }

  public textBlock(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    options: TextOptions = {}
  ): number {
    const lines = this.wrapText(text, maxWidth)
    let curY = y
    for (const line of lines) {
      this.text(line, x, curY, options)
      curY += lineHeight
    }
    return curY
  }

  /**
   * High-level table renderer.
   * Draws a bordered table with headers, rows, alternating backgrounds, and returns ending Y.
   */
  public table(options: TableOptions): number {
    const {
      startY,
      columns,
      rows,
      rowHeight = 14,
      headerHeight = 16,
      fontSize = 8.5,
      headerFontSize = 8.5,
      drawBorder = true,
      alternateRowBg = true,
      margin = 36,
    } = options

    const totalWidth = columns.reduce((acc, c) => acc + c.width, 0)
    let curY = startY

    // Draw header row
    this.setFillColor(235, 238, 242)
    this.setDrawColor(0, 0, 0)
    this.setLineWidth(0.6)
    this.rect(margin, curY, totalWidth, headerHeight, 'DF')

    this.setFont('Helvetica-Bold', headerFontSize)
    this.setTextColor(0, 0, 0)

    let colX = margin
    for (const col of columns) {
      let textX = colX + 3
      if (col.align === 'right') textX = colX + col.width - 3
      else if (col.align === 'center') textX = colX + col.width / 2

      this.text(col.header, textX, curY + headerHeight - 4, {
        align: col.align || 'left',
      })
      if (drawBorder) {
        this.line(colX + col.width, curY, colX + col.width, curY + headerHeight)
      }
      colX += col.width
    }

    curY += headerHeight

    // Draw rows
    this.setFont('Helvetica', fontSize)
    rows.forEach((row, rIdx) => {
      const isAlt = alternateRowBg && rIdx % 2 === 1
      if (isAlt) {
        this.setFillColor(248, 249, 250)
        this.rect(margin, curY, totalWidth, rowHeight, 'F')
      }

      this.setDrawColor(200, 200, 200)
      this.setLineWidth(0.4)
      if (drawBorder) {
        this.line(margin, curY + rowHeight, margin + totalWidth, curY + rowHeight)
      }

      colX = margin
      columns.forEach((col, cIdx) => {
        let cellVal = ''
        if (Array.isArray(row)) {
          cellVal = String(row[cIdx] ?? '')
        } else if (col.dataKey && row && typeof row === 'object') {
          cellVal = String((row as Record<string, unknown>)[col.dataKey] ?? '')
        }

        let textX = colX + 3
        if (col.align === 'right') textX = colX + col.width - 3
        else if (col.align === 'center') textX = colX + col.width / 2

        this.setTextColor(0, 0, 0)
        this.text(cellVal, textX, curY + rowHeight - 3.5, {
          align: col.align || 'left',
        })

        if (drawBorder) {
          this.setDrawColor(220, 220, 220)
          this.line(colX + col.width, curY, colX + col.width, curY + rowHeight)
        }
        colX += col.width
      })

      curY += rowHeight
    })

    // Outer table border
    if (drawBorder) {
      this.setDrawColor(0, 0, 0)
      this.setLineWidth(0.6)
      this.rect(margin, startY, totalWidth, curY - startY, 'S')
    }

    return curY
  }

  /**
   * Compiles the entire document into standard PDF 1.4 binary bytes.
   */
  public render(): Uint8Array {
    const objects: string[] = []
    const offsets: number[] = []

    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'

    const addObject = (body: string): number => {
      offsets.push(out.length)
      const objNum = objects.length + 1
      const str = `${objNum} 0 obj\n${body}\nendobj\n`
      objects.push(str)
      out += str
      return objNum
    }

    // 1: Catalog
    // 2: Pages tree
    // 3: Font F1 (Helvetica)
    // 4: Font F2 (Helvetica-Bold)
    // 5: Font F3 (Helvetica-Oblique)
    // 6: Font F4 (Courier)
    // 7: Font F5 (Courier-Bold)
    // 8: Font F6 (Times-Roman)
    // 9: Font F7 (Times-Bold)
    // 10: Shared Resources
    // 11+: Page and Content Stream objects

    // Reserve slots
    const catalogObjIndex = 1
    const pagesObjIndex = 2
    const fontObjIndices: Record<string, number> = {}

    // Fonts
    const fonts: { name: StandardPdfFont; base: string }[] = [
      { name: 'Helvetica', base: 'Helvetica' },
      { name: 'Helvetica-Bold', base: 'Helvetica-Bold' },
      { name: 'Helvetica-Oblique', base: 'Helvetica-Oblique' },
      { name: 'Courier', base: 'Courier' },
      { name: 'Courier-Bold', base: 'Courier-Bold' },
      { name: 'Times-Roman', base: 'Times-Roman' },
      { name: 'Times-Bold', base: 'Times-Bold' },
    ]

    // Precalculate indices
    // 1: Catalog
    // 2: Pages
    // 3..9: Fonts
    // 10: Resources
    let nextIdx = 3
    for (const f of fonts) {
      fontObjIndices[f.name] = nextIdx++
    }
    const resourcesObjIndex = nextIdx++

    // Build Catalog
    addObject(`<< /Type /Catalog /Pages ${pagesObjIndex} 0 R >>`)

    // Build Pages Placeholder (will update with kids array)
    const pageKidsRefs: string[] = []
    const pageObjStartIdx = nextIdx
    for (let i = 0; i < this.pages.length; i++) {
      pageKidsRefs.push(`${pageObjStartIdx + i * 2} 0 R`)
    }
    addObject(`<< /Type /Pages /Kids [${pageKidsRefs.join(' ')}] /Count ${this.pages.length} >>`)

    // Add font objects
    for (const f of fonts) {
      addObject(
        `<< /Type /Font /Subtype /Type1 /BaseFont /${f.base} /Encoding /WinAnsiEncoding >>`
      )
    }

    // Add shared resources dict
    let fontDictStr = ''
    for (const f of fonts) {
      const alias = FONT_MAP[f.name].slice(1) // F1, F2...
      fontDictStr += `/${alias} ${fontObjIndices[f.name]} 0 R `
    }
    addObject(`<< /Font << ${fontDictStr}>> >>`)

    // Add Page and Content objects
    this.pages.forEach((page, i) => {
      const contentObjNum = pageObjStartIdx + i * 2 + 1

      // Page object
      addObject(
        `<< /Type /Page /Parent ${pagesObjIndex} 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources ${resourcesObjIndex} 0 R /Contents ${contentObjNum} 0 R >>`
      )

      // Content stream
      const streamContent = page.commands.join('\n') + '\n'
      const streamLen = Buffer.byteLength(streamContent, 'utf-8')
      addObject(
        `<< /Length ${streamLen} >>\nstream\n${streamContent}endstream`
      )
    })

    // XREF Table
    const startXref = out.length
    out += `xref\n0 ${objects.length + 1}\n`
    out += '0000000000 65535 f \n'
    for (const off of offsets) {
      const padded = String(off).padStart(10, '0')
      out += `${padded} 00000 n \n`
    }

    // Trailer
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjIndex} 0 R >>\n`
    out += `startxref\n${startXref}\n%%EOF\n`

    return new Uint8Array(Buffer.from(out, 'utf-8'))
  }
}
