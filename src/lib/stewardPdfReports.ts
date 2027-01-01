/**
 * Steward 3-Report PDF Packet Generator.
 * Compiles Tech Cover Sheet, Tech Hours Sheet, and Tech Benefits Invoice
 * into professional, standards-compliant PDF 1.4 binary documents.
 * Adheres to:
 * - Multi-tenant rules: ZERO hardcoded union names or rates (all from org_settings / contracts).
 * - SSN Privacy: Default to masked L4 (***-**-1234); reveal full SSN only when user has permission.
 * - MS Access / NPware payroll math parity.
 */

import { PdfDocument, type PdfImageRef } from '@/lib/pdfBuilder'
import {
  resolveCoverSheetTexts,
  type OrgReportTemplateSource,
  type RateSheetReportTemplateSource,
} from '@/lib/reportTemplates'
import type {
  OrgPrintInfo,
  EmployerPrintInfo,
  ShowPrintInfo,
  VenuePrintInfo,
  PrintTotals,
  WorkerPrintInfo,
  PayrollReportRow,
} from '@/components/UnionPrintReports'

export type StewardReportType = 'packet' | 'cover' | 'hours' | 'benefits' | 'employer'

export interface StewardPdfData {
  org?: (OrgPrintInfo & { ssn_mask_default?: boolean; member_label?: string | null }) | null
  show?: (ShowPrintInfo & { owner_steward_id?: string | null }) | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rateSheet?: RateSheetReportTemplateSource | null
  stewardName?: string | null
  rows: PayrollReportRow[]
  totals: PrintTotals
  fmtSsn?: (w?: WorkerPrintInfo | null) => string
  singleEmpId?: string | number | null
  logoBuffer?: Buffer | Uint8Array | null
  employerLogoBuffer?: Buffer | Uint8Array | null
  startDate?: string | null
  endDate?: string | null
}

function fmtMoney(val: number): string {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function pctStr(val: unknown): string {
  const n = Number(val || 0)
  if (!Number.isFinite(n) || n <= 0) return '0.0%'
  const p = n > 1 ? n : n * 100
  return `${p.toFixed(1)}%`
}

/**
 * Draws the standardized ReportHeader at the top of a PDF page.
 * Uses the uploaded org logo XObject when available, otherwise falls back to monogram badge.
 */
function drawPdfHeader(
  doc: PdfDocument,
  org: StewardPdfData['org'],
  title: string,
  subtitle?: string | null,
  pageWidth = 612,
  logoImg?: PdfImageRef | null
): number {
  const centerX = pageWidth / 2
  const monogram = org?.badge_monogram || org?.local_code || 'NP'
  const orgName = String(org?.org_name || org?.local_code || 'ORGANIZATION').toUpperCase()
  const officeAddress = org?.office_address || ''
  const officerTitle = org?.officer_title || 'Business Agent'
  const officerName = org?.officer_name || ''
  const officePhone = org?.office_phone || ''

  // Left Slot: Logo or Monogram Badge
  if (logoImg) {
    const boxX = 36
    const boxY = 24
    const maxW = 55
    const maxH = 48
    const scale = Math.min(maxW / logoImg.width, maxH / logoImg.height)
    const drawW = logoImg.width * scale
    const drawH = logoImg.height * scale
    const drawX = boxX + (maxW - drawW) / 2
    const drawY = boxY + (maxH - drawH) / 2
    doc.drawImage(logoImg, drawX, drawY, drawW, drawH)
  } else {
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(1)
    doc.circle(58, 44, 16, 'S')
    doc.setFont('Helvetica-Bold', 10)
    doc.setTextColor(0, 0, 0)
    doc.text(monogram, 58, 47.5, { align: 'center' })
  }

  // Right Slot: Logo or Symmetrical Badge
  if (logoImg) {
    const boxX = pageWidth - 36 - 55
    const boxY = 24
    const maxW = 55
    const maxH = 48
    const scale = Math.min(maxW / logoImg.width, maxH / logoImg.height)
    const drawW = logoImg.width * scale
    const drawH = logoImg.height * scale
    const drawX = boxX + (maxW - drawW) / 2
    const drawY = boxY + (maxH - drawH) / 2
    doc.drawImage(logoImg, drawX, drawY, drawW, drawH)
  } else {
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(1)
    doc.circle(pageWidth - 58, 44, 16, 'S')
    doc.setFont('Helvetica-Bold', 10)
    doc.setTextColor(0, 0, 0)
    doc.text(monogram, pageWidth - 58, 47.5, { align: 'center' })
  }

  // Center Details
  doc.setFont('Times-Bold', 14)
  doc.setTextColor(0, 0, 0)
  doc.text(orgName, centerX, 35, { align: 'center' })

  let currentY = 46
  if (officeAddress) {
    doc.setFont('Times-Roman', 8.5)
    doc.setTextColor(60, 60, 60)
    doc.text(officeAddress, centerX, currentY, { align: 'center' })
    currentY += 10
  }

  const officerLineParts: string[] = []
  if (officerName) officerLineParts.push(`${officerTitle}: ${officerName}`)
  if (officePhone) officerLineParts.push(`Office: ${officePhone}`)
  if (officerLineParts.length > 0) {
    doc.setFont('Times-Bold', 8.5)
    doc.setTextColor(0, 0, 0)
    doc.text(officerLineParts.join('   *   '), centerX, currentY, { align: 'center' })
    currentY += 12
  } else {
    currentY += 4
  }

  // Document Title
  doc.setFont('Helvetica-Bold', 11)
  doc.setTextColor(0, 0, 0)
  doc.text(title.toUpperCase(), centerX, currentY, { align: 'center' })
  currentY += 12

  // Subtitle
  if (subtitle) {
    doc.setFont('Helvetica', 9)
    doc.setTextColor(40, 40, 40)
    doc.text(subtitle, centerX, currentY, { align: 'center' })
    currentY += 11
  }

  // Separator line
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.75)
  doc.line(36, currentY, pageWidth - 36, currentY)

  return currentY + 12
}

/**
 * 1. TECH COVER SHEET (EMPLOYER COVER SHEET)
 * Reflowed to fill Letter Portrait (612 x 792 pt) evenly from top to bottom.
 */
export function renderCoverSheet(
  doc: PdfDocument,
  data: StewardPdfData,
  logoImg?: PdfImageRef | null
) {
  const { org, show, employer, payrollCo, venue, rateSheet, totals, startDate, endDate } = data
  const { certificationText, paymentInstruction } = resolveCoverSheetTexts({
    org,
    rateSheet,
  })

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
  const orgName = org?.org_name || org?.local_code || 'Organization'
  const effectiveBegin = startDate || show?.start_date || '—'
  const effectiveEnd = endDate || show?.end_date || show?.start_date || '—'
  const grandTotal = totals.gross + totals.flex + totals.ret + (totals.training || 0)

  let y = drawPdfHeader(doc, org, 'EMPLOYER COVER SHEET', show?.project_name, 612, logoImg)

  // Metadata Box (4 rows x 4 columns, spacious 18pt row height)
  const metaMargin = 36
  const metaWidth = 540
  const col1W = 85
  const col2W = 185
  const col3W = 85
  const col4W = 185
  const metaRowH = 17.5

  const metaData = [
    [
      { label: 'SHOW:', val: show?.project_name || '—', bold: true },
      { label: 'BEGIN DATE:', val: effectiveBegin, mono: true },
    ],
    [
      { label: 'EMPLOYER:', val: employerName },
      { label: 'END DATE:', val: effectiveEnd, mono: true },
    ],
    [
      { label: 'VENUE:', val: venueName },
      { label: 'JOB #:', val: show?.job_number || '—', mono: true, bold: true },
    ],
    [
      { label: 'PAYROLL CO:', val: payrollName },
      {
        label: 'RATE SHEET:',
        val: rateSheet?.contract_name || rateSheet?.name || 'Standard Agreement',
      },
    ],
  ]

  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(metaMargin, y, metaWidth, metaRowH * 4, 'S')

  metaData.forEach((row, rIdx) => {
    const rowY = y + rIdx * metaRowH
    if (rIdx > 0) {
      doc.line(metaMargin, rowY, metaMargin + metaWidth, rowY)
    }

    // Col 1 label
    doc.setFillColor(242, 244, 247)
    doc.rect(metaMargin, rowY, col1W, metaRowH, 'DF')
    doc.setFont('Helvetica-Bold', 7.5)
    doc.setTextColor(0, 0, 0)
    doc.text(row[0].label, metaMargin + 5, rowY + 12)

    // Col 2 value
    doc.setFont((row[0] as { bold?: boolean }).bold ? 'Helvetica-Bold' : 'Helvetica', 8)
    doc.text(String(row[0].val).slice(0, 36), metaMargin + col1W + 5, rowY + 12)

    // Col 3 label
    const col3X = metaMargin + col1W + col2W
    doc.setFillColor(242, 244, 247)
    doc.rect(col3X, rowY, col3W, metaRowH, 'DF')
    doc.setFont('Helvetica-Bold', 7.5)
    doc.text(row[1].label, col3X + 5, rowY + 12)

    // Col 4 value
    const col4X = col3X + col3W
    doc.setFont(
      (row[1] as { bold?: boolean; mono?: boolean }).bold ? 'Helvetica-Bold' : (row[1] as { mono?: boolean }).mono ? 'Courier-Bold' : 'Helvetica',
      8
    )
    doc.text(String(row[1].val).slice(0, 36), col4X + 5, rowY + 12)
  })

  y += metaRowH * 4 + 14

  // Totals Box Table (spacious 18pt row height, 22pt for grand total)
  const totalsTableW = 540
  const totalsH = 17.5
  const totalsRows: { label: string; sub?: string; val: number; bold?: boolean; bg?: boolean }[] = [
    { label: 'SUBTOTAL WAGES:', val: totals.sub },
    { label: 'VACATION PAY:', val: totals.vac },
    { label: 'GROSS WAGES:', val: totals.gross, bold: true, bg: true },
    {
      label: 'HEALTH PLAN:',
      sub: '(CONTRIBUTION -- PAY HEALTH / FLEX PLAN DIRECT)',
      val: totals.flex,
    },
    {
      label: '401k PLAN:',
      sub: '(CONTRIBUTION -- PAY 401k / RETIREMENT PLAN DIRECTLY)',
      val: totals.ret,
    },
    {
      label: 'TRAINING FUND:',
      sub: '(CONTRIBUTION / DEDUCTION -- Separate check to Training Fund)',
      val: totals.training || 0,
    },
    {
      label: 'UNION DUES:',
      sub: `(DEDUCTION FROM GROSS WAGES, Separate check to ${orgName})`,
      val: totals.dues,
    },
    {
      label: 'GRAND TOTAL: (GROSS WAGES + HEALTH PLAN + 401k + TRAINING FUND)',
      val: grandTotal,
      bold: true,
      bg: true,
    },
  ]

  // Header
  doc.setFillColor(230, 233, 238)
  doc.rect(metaMargin, y, totalsTableW, 18, 'DF')
  doc.setFont('Helvetica-Bold', 8.5)
  doc.setTextColor(0, 0, 0)
  doc.text('DESCRIPTION', metaMargin + 6, y + 12.5)
  doc.text('TOTALS', metaMargin + totalsTableW - 6, y + 12.5, { align: 'right' })
  y += 18

  totalsRows.forEach((tr, i) => {
    const isGrand = i === totalsRows.length - 1
    const rowH = isGrand ? 21 : totalsH

    if (tr.bg) {
      const [r, g, b] = isGrand ? [236, 239, 244] : [248, 249, 251]
      doc.setFillColor(r, g, b)
      doc.rect(metaMargin, y, totalsTableW, rowH, 'F')
    }

    doc.setDrawColor(180, 180, 180)
    doc.setLineWidth(0.4)
    doc.line(metaMargin, y + rowH, metaMargin + totalsTableW, y + rowH)

    if (isGrand) {
      // Fix clipped label: print full combined string without overlap
      doc.setFont('Helvetica-Bold', 8)
      doc.setTextColor(0, 0, 0)
      doc.text(tr.label, metaMargin + 6, y + 13.5)
    } else {
      doc.setFont(tr.bold ? 'Helvetica-Bold' : 'Helvetica', 8)
      doc.setTextColor(0, 0, 0)
      doc.text(tr.label, metaMargin + 6, y + 12)

      if (tr.sub) {
        const labelW = doc.getStringWidth(tr.label, tr.bold ? 'Helvetica-Bold' : 'Helvetica', 8)
        doc.setFont('Helvetica', 7)
        doc.setTextColor(70, 70, 70)
        doc.text(tr.sub, metaMargin + 10 + labelW, y + 12)
      }
    }

    doc.setFont('Courier-Bold', isGrand ? 10.5 : 9)
    doc.setTextColor(0, 0, 0)
    doc.text(fmtMoney(tr.val), metaMargin + totalsTableW - 6, y + (isGrand ? 14 : 12), {
      align: 'right',
    })

    y += rowH
  })

  // Border around totals table
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(metaMargin, y - (18 + totalsH * 7 + 21), totalsTableW, 18 + totalsH * 7 + 21, 'S')

  y += 14

  // Legal / Certification Paragraphs (full unwrapped text)
  doc.setFont('Times-Roman', 8)
  doc.setTextColor(40, 40, 40)
  const certLines = doc.wrapText(certificationText, metaWidth - 8)
  certLines.forEach((line) => {
    doc.text(line, metaMargin + 4, y)
    y += 10
  })

  y += 14

  // Dual Signatures (spacious lines with signing room)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.8)

  const sigColW = 240
  // Left: Org
  doc.line(metaMargin, y + 10, metaMargin + sigColW, y + 10)
  doc.setFont('Helvetica-Bold', 8)
  doc.setTextColor(0, 0, 0)
  doc.text(`X____________________________________   Date: ________`, metaMargin, y + 6)
  doc.setFont('Helvetica', 8)
  doc.text(`For ${orgName}`, metaMargin, y + 22)

  // Right: Employer
  const rightSigX = metaMargin + totalsTableW - sigColW
  doc.line(rightSigX, y + 10, rightSigX + sigColW, y + 10)
  doc.setFont('Helvetica-Bold', 8)
  doc.text(`X____________________________________   Date: ________`, rightSigX, y + 6)
  doc.setFont('Helvetica', 8)
  doc.text(`For ${employerName}`, rightSigX, y + 22)

  y += 34

  // Remittance / Payment Instruction Box (clean full container filling to bottom)
  if (paymentInstruction) {
    const payLines = doc.wrapText(paymentInstruction, metaWidth - 14)
    const boxHeight = Math.max(48, 20 + payLines.length * 10)

    doc.setFillColor(252, 252, 253)
    doc.setDrawColor(120, 120, 120)
    doc.setLineWidth(0.5)
    doc.rect(metaMargin, y, metaWidth, boxHeight, 'DF')

    doc.setFont('Helvetica-Bold', 7.5)
    doc.setTextColor(60, 60, 60)
    doc.text('REMITTANCE & PAYMENT INSTRUCTIONS:', metaMargin + 7, y + 11)

    doc.setFont('Helvetica', 7.5)
    doc.setTextColor(0, 0, 0)
    let py = y + 22
    payLines.forEach((pl) => {
      doc.text(pl, metaMargin + 7, py)
      py += 10
    })
  }
}

/**
 * 2. TECH BENEFITS INVOICE (EMPLOYER CONTRIBUTION WORK SHEET)
 * Rendered in Letter Landscape (792 x 612 pt) with wide, generous columns and clean GT summary.
 */
export function renderBenefitsInvoice(
  doc: PdfDocument,
  data: StewardPdfData,
  logoImg?: PdfImageRef | null
) {
  const { org, show, employer, payrollCo, venue, rows, totals, fmtSsn, startDate, endDate } = data

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
  const effectiveBegin = startDate || show?.start_date || '—'
  const effectiveEnd = endDate || show?.end_date || show?.start_date || '—'

  const pageWidth = 792
  const margin = 36
  const usableWidth = pageWidth - margin * 2 // 720 pt

  let y = drawPdfHeader(
    doc,
    org,
    'EMPLOYER CONTRIBUTION WORK SHEET',
    show?.project_name ? `Project: ${show.project_name}` : undefined,
    pageWidth,
    logoImg
  )

  // Header metadata box
  const boxW = usableWidth
  const boxH = 26
  doc.setFillColor(245, 247, 250)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(margin, y, boxW, boxH, 'DF')

  doc.setFont('Helvetica-Bold', 7.5)
  doc.setTextColor(0, 0, 0)
  doc.text(`COMPANY: ${employerName}`, margin + 6, y + 10)
  doc.text(`PROJECT: ${show?.project_name || '—'}`, margin + 6, y + 20)

  doc.text(`PAYROLL: ${payrollName}`, margin + 260, y + 10)
  doc.text(`VENUE: ${venueName}`, margin + 260, y + 20)

  doc.text(`DATES: ${effectiveBegin} to ${effectiveEnd}`, margin + 500, y + 10)
  doc.text(`JOB #: ${show?.job_number || '—'}`, margin + 500, y + 20)

  y += boxH + 8

  // Tabular Columns (totals exact 720 pt with generous currency widths)
  const cols = [
    { header: '#', width: 24, align: 'center' as const },
    { header: 'Project', width: 96, align: 'left' as const },
    { header: 'SS-NUM', width: 70, align: 'center' as const },
    { header: 'Employee', width: 125, align: 'left' as const },
    { header: 'SubTotal', width: 65, align: 'right' as const },
    { header: 'Vac', width: 56, align: 'right' as const },
    { header: 'Gross', width: 70, align: 'right' as const },
    { header: 'Flex', width: 58, align: 'right' as const },
    { header: '401k', width: 58, align: 'right' as const },
    { header: 'TF', width: 50, align: 'right' as const },
    { header: 'Dues', width: 48, align: 'right' as const },
  ]
  const tableTotalW = cols.reduce((a, b) => a + b.width, 0)

  const rowHeight = 13
  const maxRowsPerPage = 20
  let rowIdx = 0

  while (rowIdx < rows.length) {
    if (rowIdx > 0) {
      doc.addPage({ landscape: true })
      y = drawPdfHeader(
        doc,
        org,
        'EMPLOYER CONTRIBUTION WORK SHEET (CONT.)',
        show?.project_name,
        pageWidth,
        logoImg
      )
    }

    const pageRows = rows.slice(rowIdx, rowIdx + maxRowsPerPage)

    const tableRows = pageRows.map((r, i) => {
      const idxNum = rowIdx + i + 1
      const ssnStr = fmtSsn
        ? fmtSsn(r.w)
        : r.w?.last4_ssn
          ? `***-**-${r.w.last4_ssn}`
          : '—'
      const empName = r.w ? `${r.w.last_name}, ${r.w.first_name}` : 'Technician'

      return [
        idxNum,
        String(show?.project_name || '—').slice(0, 16),
        ssnStr,
        empName.slice(0, 22),
        fmtMoney(r.sub),
        fmtMoney(r.vac),
        fmtMoney(r.gross),
        fmtMoney(r.flex),
        fmtMoney(r.ret),
        fmtMoney(r.training || 0),
        fmtMoney(r.dues),
      ]
    })

    y = doc.table({
      startY: y,
      columns: cols,
      rows: tableRows,
      rowHeight,
      headerHeight: 15,
      fontSize: 7.5,
      headerFontSize: 7.5,
      margin,
    })

    rowIdx += maxRowsPerPage
  }

  // Grand Totals Table Row
  y += 4
  doc.setFillColor(230, 233, 238)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(margin, y, tableTotalW, 15, 'DF')

  doc.setFont('Helvetica-Bold', 7.5)
  doc.setTextColor(0, 0, 0)
  doc.text('GRAND TOTALS:', margin + 310, y + 10.5, { align: 'right' })

  let runningX = margin + 24 + 96 + 70 + 125
  const totalsCols = [
    { w: 65, val: totals.sub },
    { w: 56, val: totals.vac },
    { w: 70, val: totals.gross, bold: true },
    { w: 58, val: totals.flex },
    { w: 58, val: totals.ret },
    { w: 50, val: totals.training || 0 },
    { w: 48, val: totals.dues },
  ]
  totalsCols.forEach((tc) => {
    doc.setFont(tc.bold ? 'Courier-Bold' : 'Courier', 8)
    doc.text(fmtMoney(tc.val), runningX + tc.w - 3, y + 10.5, { align: 'right' })
    runningX += tc.w
  })

  // Contribution Grand Totals Summary (GT) Box (2-row grid to avoid overlapping)
  y += 20
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.5)
  doc.rect(margin, y, tableTotalW, 46, 'DF')

  doc.setFont('Helvetica-Bold', 7.5)
  doc.setTextColor(0, 0, 0)
  doc.text('CONTRIBUTION GRAND TOTALS SUMMARY (GT)', margin + 8, y + 10)
  doc.setLineWidth(0.4)
  doc.line(margin + 8, y + 14, margin + tableTotalW - 8, y + 14)

  doc.setFont('Courier-Bold', 7.5)
  const gtRow1Y = y + 26
  doc.text(`Calc.SubT GT: ${fmtMoney(totals.sub)}`, margin + 12, gtRow1Y)
  doc.text(`Vacation GT: ${fmtMoney(totals.vac)}`, margin + 195, gtRow1Y)
  doc.text(`Gross GT: ${fmtMoney(totals.gross)}`, margin + 375, gtRow1Y)
  doc.text(`Dues GT: ${fmtMoney(totals.dues)}`, margin + 555, gtRow1Y)

  const gtRow2Y = y + 38
  doc.text(`Flex / Health GT: ${fmtMoney(totals.flex)}`, margin + 12, gtRow2Y)
  doc.text(`401k Plan GT: ${fmtMoney(totals.ret)}`, margin + 195, gtRow2Y)
  doc.text(`Training Fund GT: ${fmtMoney(totals.training || 0)}`, margin + 375, gtRow2Y)
  doc.text(
    `Total Remit: ${fmtMoney(totals.flex + totals.ret + (totals.training || 0) + totals.dues)}`,
    margin + 555,
    gtRow2Y
  )
}

/**
 * 3. TECH HOURS SHEET (TECH TIME REPORT)
 * Renamed WORKER -> Employee and broken down by day with daily subtotals.
 */
export function renderHoursSheet(
  doc: PdfDocument,
  data: StewardPdfData,
  logoImg?: PdfImageRef | null
) {
  const { org, show, employer, payrollCo, venue, rateSheet, rows, stewardName, singleEmpId, startDate, endDate } = data

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
  const memberLabel = (org?.member_label || 'Employee').toUpperCase()
  const benefitSummaryPill = `Vac ${pctStr(rateSheet?.vac_plan_rate)} * Flex ${pctStr(rateSheet?.flex_plan_rate)} * 401k ${pctStr(rateSheet?.ret_plan_rate)} * Dues ${pctStr(rateSheet?.dues_rate)}${rateSheet?.training_fund_rate ? ` * TF ${pctStr(rateSheet.training_fund_rate)}` : ''}`

  const filtered = singleEmpId
    ? rows.filter((r) => String(r.employee_id) === String(singleEmpId))
    : rows

  interface WorkerGroup {
    w?: WorkerPrintInfo | null
    shifts: PayrollReportRow[]
    stH: number
    stPay: number
    otH: number
    otPay: number
    dtH: number
    dtPay: number
    sub: number
    vac: number
    gross: number
    flex: number
    ret: number
    training: number
    dues: number
  }

  const grouped: WorkerGroup[] = Array.from(
    filtered.reduce((acc, r) => {
      const k = String(r.employee_id || r.id)
      const cur = acc.get(k) || {
        w: r.w,
        shifts: [],
        stH: 0,
        stPay: 0,
        otH: 0,
        otPay: 0,
        dtH: 0,
        dtPay: 0,
        sub: 0,
        vac: 0,
        gross: 0,
        flex: 0,
        ret: 0,
        training: 0,
        dues: 0,
      }
      cur.shifts.push(r)
      cur.stH += Number(r.st_hours || 0)
      cur.stPay += Number(r.st_hours || 0) * r.base
      cur.otH += Number(r.ot_hours || 0)
      cur.otPay += Number(r.ot_hours || 0) * r.base * 1.5
      cur.dtH += Number(r.dt_hours || 0)
      cur.dtPay += Number(r.dt_hours || 0) * r.base * 2
      cur.sub += r.sub
      cur.vac += r.vac
      cur.gross += r.gross
      cur.flex += r.flex
      cur.ret += r.ret
      cur.training += r.training || 0
      cur.dues += r.dues
      acc.set(k, cur)
      return acc
    }, new Map<string, WorkerGroup>()).values()
  ).sort((a, b) =>
    (a.w?.last_name || '').localeCompare(b.w?.last_name || '') ||
    (a.w?.first_name || '').localeCompare(b.w?.first_name || '')
  )

  const margin = 36
  const usableWidth = 540
  const pageBottom = 716
  let currentPage = 1
  const drawPageChrome = (pageNum: number) => {
    doc.setFont("Helvetica-Bold", 8); doc.setTextColor(80, 80, 80)
    doc.text("TECH TIME REPORT", margin, 24)
    doc.setFont("Courier", 8)
    doc.text("Run Date: " + new Date().toLocaleDateString("en-US") + "    Page " + pageNum, margin + usableWidth, 24, { align: "right" })
    return drawPdfHeader(doc, org, "TECH TIME REPORT", show?.project_name, 612, logoImg)
  }
  let y = drawPageChrome(currentPage)
  grouped.forEach((g, gIdx) => {
    const needH = 96 + Math.min(4, Math.max(1, ((g as { rows?: unknown[]; entries?: unknown[] }).rows?.length ?? (g as { entries?: unknown[] }).entries?.length ?? 1))) * 26
    if (gIdx > 0 && y + needH > pageBottom) {
      doc.addPage({ landscape: false }); currentPage++; y = drawPageChrome(currentPage)
    } else if (gIdx > 0) { y += 18; doc.setDrawColor(200, 206, 214); doc.line(margin, y - 9, margin + usableWidth, y - 9) }
    const ssnDigits = String(g.w?.last4_ssn || g.w?.ssn_last4 || g.w?.ssn || "").replace(/\D/g, "")
    const maskedL4 = ssnDigits ? "***-**-" + ssnDigits.slice(-4) : "—"
    const techName = g.w ? `${g.w.last_name}, ${g.w.first_name}` : "Technician"


    // Employee Metadata Bar
    doc.setFillColor(242, 245, 248)
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.6)
    doc.rect(margin, y, usableWidth, 30, 'DF')

    doc.setFont('Helvetica-Bold', 8)
    doc.setTextColor(0, 0, 0)
    doc.text(`${memberLabel}: ${techName}`, margin + 5, y + 10)
    doc.setFont('Courier-Bold', 8)
    doc.text(`L4/ID: ${maskedL4}`, margin + 190, y + 10)
    doc.text(`JOB #: ${show?.job_number || '—'}`, margin + 310, y + 10)
    doc.setFont('Helvetica', 7.5)
    doc.text(`STEWARD: ${stewardName || '—'}`, margin + 410, y + 10)

    doc.setFont('Helvetica', 7.5)
    doc.text(`EMPLOYER: ${employerName.slice(0, 24)}`, margin + 5, y + 21)
    doc.text(`PAYROLL: ${payrollName.slice(0, 22)}`, margin + 170, y + 21)
    doc.text(`VENUE: ${venueName.slice(0, 20)}`, margin + 310, y + 21)
    doc.setFont('Courier', 6.5)
    doc.text(benefitSummaryPill, margin + 5, y + 28)

    y += 34

    // Group shifts by date_worked (sorted ascending)
    const dayMap = new Map<string, PayrollReportRow[]>()
    g.shifts.forEach((s) => {
      const d = String(s.date_worked || 'Undated')
      const arr = dayMap.get(d) || []
      arr.push(s)
      dayMap.set(d, arr)
    })
    const sortedDays = Array.from(dayMap.keys()).sort()

    const shiftCols = [
      { header: 'Date', width: 65, align: 'left' as const },
      { header: 'Start/End', width: 85, align: 'left' as const },
      { header: 'M', width: 25, align: 'center' as const },
      { header: 'Assignment', width: 175, align: 'left' as const },
      { header: 'Rate', width: 50, align: 'right' as const },
      { header: 'ST', width: 35, align: 'center' as const },
      { header: 'OT', width: 35, align: 'center' as const },
      { header: 'DT', width: 35, align: 'center' as const },
    ]

    sortedDays.forEach((dayKey) => {
      const dayShifts = dayMap.get(dayKey) || []
      let dayStH = 0
      let dayOtH = 0
      let dayDtH = 0
      let daySub = 0

      const shiftRows = dayShifts.map((s) => {
        const startEnd = `${(s as unknown as Record<string, unknown>).start_time || '—'} - ${(s as unknown as Record<string, unknown>).end_time || '—'}`
        const mealsVal = (s as unknown as Record<string, unknown>).meals != null && String((s as unknown as Record<string, unknown>).meals) !== '' ? String((s as unknown as Record<string, unknown>).meals) : '-'
        const mpStr = Number(s.mp_hours || 0) > 0 ? ` (MP: ${s.mp_hours})` : ''
        dayStH += Number(s.st_hours || 0)
        dayOtH += Number(s.ot_hours || 0)
        dayDtH += Number(s.dt_hours || 0)
        daySub += Number(s.sub || 0)

        return [
          String(s.date_worked || '—'),
          startEnd,
          mealsVal,
          `${s.posTitle || 'Stagehand'}${mpStr}`,
          fmtMoney(s.base),
          s.st_hours || 0,
          s.ot_hours || 0,
          s.dt_hours || 0,
        ]
      })

      // Shift Table for this Day
      y = doc.table({
        startY: y,
        columns: shiftCols,
        rows: shiftRows,
        rowHeight: 12.5,
        headerHeight: 14,
        fontSize: 7.2,
        headerFontSize: 7.2,
        margin,
      })

      // Daily Subtotal Row
      doc.setFillColor(245, 247, 250)
      doc.setDrawColor(0, 0, 0)
      doc.setLineWidth(0.4)
      doc.rect(margin, y, usableWidth, 13, 'DF')

      doc.setFont('Helvetica-Bold', 7)
      doc.setTextColor(0, 0, 0)
      doc.text(`Daily Subtotal (${dayKey}):`, margin + 6, y + 9.5)
      doc.setFont('Courier-Bold', 7.5)
      doc.text(`ST: ${dayStH}h   OT: ${dayOtH}h   DT: ${dayDtH}h`, margin + 200, y + 9.5)
      doc.text(`Day Pay: ${fmtMoney(daySub)}`, margin + usableWidth - 6, y + 9.5, {
        align: 'right',
      })

      y += 15
    })

    // Overall Period Summary Grid
    y += 2
    const sumH = 15
    doc.setFillColor(248, 249, 251)
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.6)
    doc.rect(margin, y, usableWidth, sumH * 2, 'DF')

    doc.setFont('Helvetica-Bold', 7)
    doc.setTextColor(0, 0, 0)
    // Line 1: Period ST, OT, DT, SubTot
    doc.text(`Period ST: ${g.stH}h  ${fmtMoney(g.stPay)}`, margin + 6, y + 10.5)
    doc.text(`Period OT: ${g.otH}h  ${fmtMoney(g.otPay)}`, margin + 140, y + 10.5)
    doc.text(`Period DT: ${g.dtH}h  ${fmtMoney(g.dtPay)}`, margin + 270, y + 10.5)
    doc.setFont('Helvetica-Bold', 8)
    doc.text(`Period SubToT: ${fmtMoney(g.sub)}`, margin + usableWidth - 6, y + 10.5, {
      align: 'right',
    })

    doc.line(margin, y + sumH, margin + usableWidth, y + sumH)

    // Line 2: Flex, 401k, Dues, TF, Vac, Gross
    doc.setFont('Helvetica', 7)
    doc.text(`Flex: ${fmtMoney(g.flex)}`, margin + 6, y + sumH + 10.5)
    doc.text(`401k: ${fmtMoney(g.ret)}`, margin + 95, y + sumH + 10.5)
    doc.text(`Dues: ${fmtMoney(g.dues)}`, margin + 185, y + sumH + 10.5)
    doc.text(`T.F.: ${fmtMoney(g.training)}`, margin + 275, y + sumH + 10.5)
    doc.text(`Vac: ${fmtMoney(g.vac)}`, margin + 355, y + sumH + 10.5)
    doc.setFont('Helvetica-Bold', 8.5)
    doc.text(`GROSS: ${fmtMoney(g.gross)}`, margin + usableWidth - 6, y + sumH + 10.5, {
      align: 'right',
    })
  })
}

/**
 * Main Entry Point: Builds the requested PDF report or combined 3-report packet.
 */
export function buildStewardPacketPdf(
  data: StewardPdfData,
  reportType: StewardReportType = 'packet'
): Uint8Array {
  const doc = new PdfDocument({ landscape: reportType === 'benefits' })

  // Register uploaded logo image if available
  const logoImg = data.logoBuffer ? doc.addImage(data.logoBuffer) : null

  if (reportType === 'cover') {
    renderCoverSheet(doc, data, logoImg)
    return doc.render()
  }

  if (reportType === 'benefits') {
    renderBenefitsInvoice(doc, data, logoImg)
    return doc.render()
  }

  if (reportType === 'hours') {
    renderHoursSheet(doc, data, logoImg)
    return doc.render()
  }

  // Employer Report:
  // Bundles ONLY 2 reports: Cover Sheet + Employee Hours Report (omits Benefits Invoice)
  // Uses employer's logo (falling back to NP monogram badge if empty)
  if (reportType === 'employer') {
    const empDoc = new PdfDocument({ landscape: false })
    const empLogoImg = data.employerLogoBuffer ? empDoc.addImage(data.employerLogoBuffer) : null
    renderCoverSheet(empDoc, data, empLogoImg)
    empDoc.addPage({ landscape: false })
    renderHoursSheet(empDoc, data, empLogoImg)
    return empDoc.render()
  }

  // Combined 3-Report Packet:
  // 1. Cover Sheet (Portrait)
  renderCoverSheet(doc, data, logoImg)

  // 2. Benefits Invoice (Landscape)
  doc.addPage({ landscape: true })
  renderBenefitsInvoice(doc, data, logoImg)

  // 3. Hours Sheet (Portrait)
  doc.addPage({ landscape: false })
  renderHoursSheet(doc, data, logoImg)

  return doc.render()
doc.setFillColor(248, 249, 251)
}
