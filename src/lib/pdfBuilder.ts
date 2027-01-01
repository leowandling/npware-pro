/**
 * Pure TypeScript PDF Document Builder.
 * Generates standard PDF 1.4 binary documents without any external npm dependencies.
 * Supports:
 * - Standard 14 Type 1 vector fonts
 * - Multi-page portrait and landscape canvases
 * - Tables, text wrapping, vectors (rect, line, circle)
 * - PDF XObject /Image embedding for PNG (with alpha SMask) and JPEG
 */

import zlib from 'zlib'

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

export interface PdfImageRef {
  name: string // e.g. '/Im1'
  width: number
  height: number
  aspectRatio: number
}

interface InternalImageRecord {
  id: string
  width: number
  height: number
  format: 'jpeg' | 'flate'
  colorSpace: '/DeviceRGB' | '/DeviceGray'
  data: Buffer
  smaskData?: Buffer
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
  const normalized = String(str ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, '--')
    .replace(/–/g, '-')
    .replace(/•/g, '*')
    .replace(/…/g, '...')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()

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
        out += '?'
      }
    }
  }
  return out
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

export class PdfDocument {
  private pages: {
    width: number
    height: number
    commands: string[]
  }[] = []
  private images: InternalImageRecord[] = []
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
    const width = isLandscape ? 792 : 612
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

  public getStringWidth(str: string, font = this.currentFont, size = this.currentFontSize): number {
    const clean = String(str ?? '')
    if (font.startsWith('Courier')) {
      return clean.length * size * 0.6
    }
    const isBold = font.includes('Bold')
    let w = 0
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i]
      if (/[ijl\s.,:;!'|()]/.test(c)) {
        w += size * 0.28
      } else if (/[mwWMQ@#%&]/.test(c)) {
        w += size * (isBold ? 0.82 : 0.75)
      } else if (/[0-9]/.test(c)) {
        w += size * 0.55
      } else if (/[A-Z]/.test(c)) {
        w += size * (isBold ? 0.68 : 0.62)
      } else {
        w += size * (isBold ? 0.55 : 0.5)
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

  /**
   * Registers a PNG or JPEG image and returns a reference that can be drawn with drawImage().
   */
  public addImage(rawBuffer: Buffer | Uint8Array): PdfImageRef | null {
    try {
      const buf = Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer)
      if (buf.length < 8) return null

      // Check JPEG: 0xFF, 0xD8
      if (buf[0] === 0xff && buf[1] === 0xd8) {
        let offset = 2
        let width = 0
        let height = 0
        while (offset < buf.length) {
          if (buf[offset] !== 0xff) {
            offset++
            continue
          }
          const marker = buf[offset + 1]
          if (
            (marker >= 0xc0 && marker <= 0xc3) ||
            (marker >= 0xc5 && marker <= 0xc7) ||
            (marker >= 0xc9 && marker <= 0xcb) ||
            (marker >= 0xcd && marker <= 0xcf)
          ) {
            height = (buf[offset + 5] << 8) | buf[offset + 6]
            width = (buf[offset + 7] << 8) | buf[offset + 8]
            break
          }
          const len = (buf[offset + 2] << 8) | buf[offset + 3]
          offset += 2 + len
        }

        if (width > 0 && height > 0) {
          const id = `Im${this.images.length + 1}`
          this.images.push({
            id,
            width,
            height,
            format: 'jpeg',
            colorSpace: '/DeviceRGB',
            data: buf,
          })
          return {
            name: `/${id}`,
            width,
            height,
            aspectRatio: width / height,
          }
        }
      }

      // Check PNG: 137 80 78 71 13 10 26 10
      if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      ) {
        let width = 0
        let height = 0
        let bitDepth = 8
        let colorType = 6
        const idatChunks: Buffer[] = []
        let palette: Buffer | null = null

        let pos = 8
        while (pos < buf.length) {
          const chunkLen = buf.readUInt32BE(pos)
          const chunkType = buf.toString('ascii', pos + 4, pos + 8)
          const chunkData = buf.subarray(pos + 8, pos + 8 + chunkLen)

          if (chunkType === 'IHDR') {
            width = chunkData.readUInt32BE(0)
            height = chunkData.readUInt32BE(4)
            bitDepth = chunkData[8]
            colorType = chunkData[9]
          } else if (chunkType === 'PLTE') {
            palette = Buffer.from(chunkData)
          } else if (chunkType === 'IDAT') {
            idatChunks.push(Buffer.from(chunkData))
          } else if (chunkType === 'IEND') {
            break
          }
          pos += 12 + chunkLen
        }

        if (width > 0 && height > 0 && idatChunks.length > 0) {
          const uncompressed = zlib.inflateSync(Buffer.concat(idatChunks))

          let bpp = 4 // bytes per pixel
          if (colorType === 2) bpp = 3 // RGB
          else if (colorType === 6) bpp = 4 // RGBA
          else if (colorType === 3) bpp = 1 // Palette
          else if (colorType === 0) bpp = 1 // Grayscale

          const scanlineLen = width * bpp
          const rgbBuf = Buffer.alloc(width * height * 3)
          let alphaBuf: Buffer | null = colorType === 6 ? Buffer.alloc(width * height) : null

          let rawPos = 0
          let prevScanline: Buffer | null = null

          for (let y = 0; y < height; y++) {
            const filterType = uncompressed[rawPos++]
            const scanline = Buffer.alloc(scanlineLen)

            for (let i = 0; i < scanlineLen; i++) {
              const rawByte = uncompressed[rawPos++]
              const a = i >= bpp ? scanline[i - bpp] : 0
              const b = prevScanline ? prevScanline[i] : 0
              const c = prevScanline && i >= bpp ? prevScanline[i - bpp] : 0

              let val = rawByte
              if (filterType === 1) val = (rawByte + a) & 0xff
              else if (filterType === 2) val = (rawByte + b) & 0xff
              else if (filterType === 3) val = (rawByte + Math.floor((a + b) / 2)) & 0xff
              else if (filterType === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff

              scanline[i] = val
            }

            // Unpack scanline into RGB and Alpha buffers
            for (let x = 0; x < width; x++) {
              const pixelIndex = y * width + x
              if (colorType === 6) {
                // RGBA
                rgbBuf[pixelIndex * 3] = scanline[x * 4]
                rgbBuf[pixelIndex * 3 + 1] = scanline[x * 4 + 1]
                rgbBuf[pixelIndex * 3 + 2] = scanline[x * 4 + 2]
                if (alphaBuf) alphaBuf[pixelIndex] = scanline[x * 4 + 3]
              } else if (colorType === 2) {
                // RGB
                rgbBuf[pixelIndex * 3] = scanline[x * 3]
                rgbBuf[pixelIndex * 3 + 1] = scanline[x * 3 + 1]
                rgbBuf[pixelIndex * 3 + 2] = scanline[x * 3 + 2]
              } else if (colorType === 3 && palette) {
                // Palette
                const palIdx = scanline[x]
                rgbBuf[pixelIndex * 3] = palette[palIdx * 3] || 0
                rgbBuf[pixelIndex * 3 + 1] = palette[palIdx * 3 + 1] || 0
                rgbBuf[pixelIndex * 3 + 2] = palette[palIdx * 3 + 2] || 0
              } else {
                // Grayscale
                const g = scanline[x]
                rgbBuf[pixelIndex * 3] = g
                rgbBuf[pixelIndex * 3 + 1] = g
                rgbBuf[pixelIndex * 3 + 2] = g
              }
            }

            prevScanline = scanline
          }

          const compressedRgb = zlib.deflateSync(rgbBuf)
          const compressedAlpha = alphaBuf ? zlib.deflateSync(alphaBuf) : undefined

          const id = `Im${this.images.length + 1}`
          this.images.push({
            id,
            width,
            height,
            format: 'flate',
            colorSpace: '/DeviceRGB',
            data: compressedRgb,
            smaskData: compressedAlpha,
          })

          return {
            name: `/${id}`,
            width,
            height,
            aspectRatio: width / height,
          }
        }
      }
    } catch {
      // Return null on corrupted image buffer to trigger fallback
      return null
    }

    return null
  }

  /**
   * Draws a registered image reference onto the current page.
   */
  public drawImage(img: PdfImageRef, x: number, y: number, w: number, h: number): this {
    const py = this.toPdfY(y + h)
    this.cmd('q')
    this.cmd(`${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${py.toFixed(2)} cm`)
    this.cmd(`${img.name} Do`)
    this.cmd('Q')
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
    const chunks: Buffer[] = []
    const offsets: number[] = []
    let currentLength = 0

    const append = (buf: Buffer | string) => {
      const b = typeof buf === 'string' ? Buffer.from(buf, 'utf-8') : buf
      chunks.push(b)
      currentLength += b.length
    }

    append('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')

    const catalogObjIndex = 1
    const pagesObjIndex = 2
    const fontObjIndices: Record<string, number> = {}

    const fonts: { name: StandardPdfFont; base: string }[] = [
      { name: 'Helvetica', base: 'Helvetica' },
      { name: 'Helvetica-Bold', base: 'Helvetica-Bold' },
      { name: 'Helvetica-Oblique', base: 'Helvetica-Oblique' },
      { name: 'Courier', base: 'Courier' },
      { name: 'Courier-Bold', base: 'Courier-Bold' },
      { name: 'Times-Roman', base: 'Times-Roman' },
      { name: 'Times-Bold', base: 'Times-Bold' },
    ]

    let nextIdx = 3
    for (const f of fonts) {
      fontObjIndices[f.name] = nextIdx++
    }
    const resourcesObjIndex = nextIdx++

    // Allocate object numbers for images
    const imageObjMap: Record<string, { mainIdx: number; smaskIdx?: number }> = {}
    for (const img of this.images) {
      let smaskIdx: number | undefined
      if (img.smaskData) {
        smaskIdx = nextIdx++
      }
      const mainIdx = nextIdx++
      imageObjMap[img.id] = { mainIdx, smaskIdx }
    }

    // Page object indices
    const pageObjStartIdx = nextIdx

    // 1: Catalog
    offsets.push(currentLength)
    append(`1 0 obj\n<< /Type /Catalog /Pages ${pagesObjIndex} 0 R >>\nendobj\n`)

    // 2: Pages
    const pageKidsRefs: string[] = []
    for (let i = 0; i < this.pages.length; i++) {
      pageKidsRefs.push(`${pageObjStartIdx + i * 2} 0 R`)
    }
    offsets.push(currentLength)
    append(`2 0 obj\n<< /Type /Pages /Kids [${pageKidsRefs.join(' ')}] /Count ${this.pages.length} >>\nendobj\n`)

    // Fonts
    for (const f of fonts) {
      offsets.push(currentLength)
      append(
        `${fontObjIndices[f.name]} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${f.base} /Encoding /WinAnsiEncoding >>\nendobj\n`
      )
    }

    // Shared Resources
    let fontDictStr = ''
    for (const f of fonts) {
      const alias = FONT_MAP[f.name].slice(1)
      fontDictStr += `/${alias} ${fontObjIndices[f.name]} 0 R `
    }

    let xobjDictStr = ''
    for (const img of this.images) {
      const idxs = imageObjMap[img.id]
      if (idxs) {
        xobjDictStr += `/${img.id} ${idxs.mainIdx} 0 R `
      }
    }

    offsets.push(currentLength)
    append(
      `${resourcesObjIndex} 0 obj\n<< /Font << ${fontDictStr}>> ${xobjDictStr ? `/XObject << ${xobjDictStr}>>` : ''} >>\nendobj\n`
    )

    // Write Image XObjects
    for (const img of this.images) {
      const idxs = imageObjMap[img.id]

      if (idxs.smaskIdx && img.smaskData) {
        // SMask object
        offsets.push(currentLength)
        append(
          `${idxs.smaskIdx} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.smaskData.length} >>\nstream\n`
        )
        append(img.smaskData)
        append('\nendstream\nendobj\n')
      }

      // Main Image object
      offsets.push(currentLength)
      const filter = img.format === 'jpeg' ? '/DCTDecode' : '/FlateDecode'
      const smaskRef = idxs.smaskIdx ? `/SMask ${idxs.smaskIdx} 0 R ` : ''
      append(
        `${idxs.mainIdx} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace ${img.colorSpace} /BitsPerComponent 8 /Filter ${filter} ${smaskRef}/Length ${img.data.length} >>\nstream\n`
      )
      append(img.data)
      append('\nendstream\nendobj\n')
    }

    // Page and Content stream objects
    this.pages.forEach((page, i) => {
      const pageObjNum = pageObjStartIdx + i * 2
      const contentObjNum = pageObjNum + 1

      offsets.push(currentLength)
      append(
        `${pageObjNum} 0 obj\n<< /Type /Page /Parent ${pagesObjIndex} 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources ${resourcesObjIndex} 0 R /Contents ${contentObjNum} 0 R >>\nendobj\n`
      )

      const streamContent = page.commands.join('\n') + '\n'
      const streamBuf = Buffer.from(streamContent, 'utf-8')
      offsets.push(currentLength)
      append(`${contentObjNum} 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n`)
      append(streamBuf)
      append('endstream\nendobj\n')
    })

    // XREF Table
    const startXref = currentLength
    const totalObjects = offsets.length
    append(`xref\n0 ${totalObjects + 1}\n`)
    append('0000000000 65535 f \n')
    for (const off of offsets) {
      append(`${String(off).padStart(10, '0')} 00000 n \n`)
    }

    // Trailer
    append(`trailer\n<< /Size ${totalObjects + 1} /Root ${catalogObjIndex} 0 R >>\n`)
    append(`startxref\n${startXref}\n%%EOF\n`)

    return new Uint8Array(Buffer.concat(chunks))
  }
}
