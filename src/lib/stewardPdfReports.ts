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

  const employerName = employer?.company_name || employer?.legal_name || ''
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || ''
  const orgName = org?.org_name || org?.local_code || 'Organization'
  const effectiveBegin = startDate || show?.start_date || ''
  const effectiveEnd = endDate || show?.end_date || show?.start_date || ''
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
      { label: 'SHOW:', val: show?.project_name || '', bold: true },
      { label: 'BEGIN DATE:', val: effectiveBegin, mono: true },
    ],
    [
      { label: 'EMPLOYER:', val: employerName },
      { label: 'END DATE:', val: effectiveEnd, mono: true },
    ],
    [
      { label: 'VENUE:', val: venueName },
      { label: 'JOB #:', val: show?.job_number || '', mono: true, bold: true },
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
      y += 20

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

  const employerName = employer?.company_name || employer?.legal_name || ''
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || ''
  const effectiveBegin = startDate || show?.start_date || ''
  const effectiveEnd = endDate || show?.end_date || show?.start_date || ''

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
  doc.text(`PROJECT: ${show?.project_name || ''}`, margin + 6, y + 20)

  doc.text(`PAYROLL: ${payrollName}`, margin + 260, y + 10)
  doc.text(`VENUE: ${venueName}`, margin + 260, y + 20)

  doc.text(`DATES: ${effectiveBegin} to ${effectiveEnd}`, margin + 500, y + 10)
  doc.text(`JOB #: ${show?.job_number || ''}`, margin + 500, y + 20)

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
          : ''
      const empName = r.w ? `${r.w.last_name}, ${r.w.first_name}` : 'Technician'

      return [
        idxNum,
        String(show?.project_name || '').slice(0, 16),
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
  logoImg?: PdfImageRef | null, opts?: { pagePerEmployee?: boolean }
) {
  const { org, show, rateSheet, employer, payrollCo, fmtSsn } = data; const computedRows = (data as unknown as { rows?: PayrollReportRow[]; computedRows?: PayrollReportRow[] }).rows || (data as unknown as { computedRows?: PayrollReportRow[] }).computedRows || []
  const margin = 24
  const pageW = 612
  const pageH = 792
  const usableW = pageW - margin * 2
  const pageBottom = pageH - 36
  const pagePerEmp = opts?.pagePerEmployee === true

  const pctNum = (v: unknown) => {
    const n = Number(v || 0)
    return n > 1 ? n : n * 100
  }
  const vacPct = pctNum(rateSheet?.vac_plan_rate)
  const flexPct = pctNum(rateSheet?.flex_plan_rate)
  const retPct = pctNum(rateSheet?.ret_plan_rate)
  const duesPct = pctNum(rateSheet?.dues_rate)
  const tfPct = pctNum(rateSheet?.training_fund_rate)

  const orgRec = (org || {}) as unknown as Record<string, unknown>; const orgName = String(orgRec.union_name || orgRec.company_name || orgRec.name || 'LOCAL UNION').toUpperCase()
  const showRec = (show || {}) as unknown as Record<string, unknown>; const showTitle = String(showRec.show_name || showRec.project_name || showRec.name || '')
  const jobNum = String(show?.job_number || '')
  const venue = String(data.venue?.venue_name || showRec.venue_name || showRec.venue || '')
  const vendorName = String(employer?.legal_name || '')
  const payrollName = String(payrollCo?.legal_name || employer?.legal_name || '')
  const stewardName = String((data as unknown as Record<string, unknown>).stewardName || showRec.steward_name || showRec.owner_steward_name || showRec.steward || (data as unknown as Record<string, unknown>).steward || '').trim()

  type EmpGroup = {
    key: string
    name: string
    idLabel: string
    shifts: PayrollReportRow[]
    stH: number; otH: number; dtH: number
    stPay: number; otPay: number; dtPay: number
    mpTot: number; taTot: number; hdtTot: number; spShoTot: number; spRateTot: number; spHrs: number; spRate: number; taHrs: number; extShows: number; extTot: number; shoCalls: number; shoTot: number
    sub: number; vac: number; flex: number; ret: number; dues: number; training: number; gross: number
  }

  const groupMap = new Map<string, EmpGroup>()
  for (const r of computedRows) {
    const rec = r as unknown as Record<string, unknown>
    const w = r.w
    const empId = String(r.employee_id || w?.id || 'unknown')
    const last = String(w?.last_name || '').trim()
    const first = String(w?.first_name || '').trim()
    const fullName = last && first ? `${last}, ${first}` : (last || first || 'Employee')
    const idStr = fmtSsn ? fmtSsn(w) : String(w?.last4_ssn || '')

    if (!groupMap.has(empId)) {
      groupMap.set(empId, {
        key: empId, name: fullName, idLabel: idStr, shifts: [],
        stH: 0, otH: 0, dtH: 0, stPay: 0, otPay: 0, dtPay: 0,
        mpTot: 0, taTot: 0, hdtTot: 0, spShoTot: 0, spRateTot: 0, spHrs: 0, spRate: 0, taHrs: 0, extShows: 0, extTot: 0, shoCalls: 0, shoTot: 0,
        sub: 0, vac: 0, flex: 0, ret: 0, dues: 0, training: 0, gross: 0,
      })
    }
    const g = groupMap.get(empId)!
    g.shifts.push(r)

    const base = Number(r.base || 0)
    const stH = Number(r.st_hours || 0)
    const otH = Number(r.ot_hours || 0)
    const dtH = Number(r.dt_hours || 0)
    const mpH = Number(r.mp_hours || 0)
    const hdtH = Number(rec.hdr_hours || 0)
    const hdrMult = Number((org as Record<string, unknown>)?.hdr_multiplier || 2.5)
    const taH = Number(rec.ta_rate1_hours || 0)
    const taR = Number(rec.ta_rate1 || 0)
    const taSpec = Number(rec.ta_rate_spec || 0)
    const spH = Number(rec.sp_sho1_hours || 0) + Number(rec.sp_sho2_hours || 0) + Number(rec.sp_rate1_hours || 0) + Number(rec.sp_rate2_hours || 0) + Number(rec.special_rate_hours || 0) + Number(rec.special_rate2_hours || 0)
    const spR = Number(rec.sp_sho1_rate || rec.sp_sho2_rate || rec.sp_rate1_rate || rec.sp_rate2_rate || rec.special_rate || rec.special_rate2 || 0)
    const extShows = Number(rec.num_ext_shows || 0)
    const shoCalls = Number(rec.num_show_calls || 0)
    const shoRate = Number(rec.show_call_rate || 0)

    g.stH += stH; g.otH += otH; g.dtH += dtH
    g.stPay += stH * base
    g.otPay += otH * base * 1.5
    g.dtPay += dtH * base * 2
    g.mpTot += mpH * base
    g.hdtTot += hdtH * base * hdrMult
    g.taHrs += taH
    g.taTot += taH * taR + taSpec
    g.spShoTot += Number(rec.sp_sho1_hours || 0) * Number(rec.sp_sho1_rate || 0) + Number(rec.sp_sho2_hours || 0) * Number(rec.sp_sho2_rate || 0)
    g.spRateTot += Number(rec.sp_rate1_hours || 0) * Number(rec.sp_rate1_rate || 0) + Number(rec.sp_rate2_hours || 0) * Number(rec.sp_rate2_rate || 0) + Number(rec.special_rate_hours || 0) * Number(rec.special_rate || 0) + Number(rec.special_rate2_hours || 0) * Number(rec.special_rate2 || 0)
    g.spHrs += spH
    if (spR > g.spRate) g.spRate = spR; g.extShows += extShows; g.extTot += extShows * base * 1.5; g.shoCalls += shoCalls; g.shoTot += shoCalls * shoRate
    g.sub += Number(r.sub || 0)
    g.vac += Number(r.vac || 0)
    g.flex += Number(r.flex || 0)
    g.ret += Number(r.ret || 0)
    g.dues += Number(r.dues || 0)
    g.training += Number(r.training || 0)
    g.gross += Number(r.gross || 0)
  }

  for (const g of groupMap.values()) {
    const vRate = vacPct > 1 ? vacPct / 100 : vacPct
    const fRate = flexPct > 1 ? flexPct / 100 : flexPct
    const rRate = retPct > 1 ? retPct / 100 : retPct
    const dRate = duesPct > 1 ? duesPct / 100 : duesPct
    const tRate = tfPct / 100
    g.vac = g.sub * vRate
    g.gross = g.sub + g.vac
    g.flex = g.gross * fRate
    g.ret = g.gross * rRate
    g.dues = g.gross * dRate
    g.training = g.gross * tRate
  }
  const groups = Array.from(groupMap.values())
  const drawPageHeader = () => {
    if (logoImg) { const sc = Math.min(34 / logoImg.width, 26 / logoImg.height); doc.drawImage(logoImg, margin, 14, logoImg.width * sc, logoImg.height * sc) }
    doc.setFont('Helvetica-Bold', 11)
    doc.setTextColor(0, 0, 0)
    doc.text('TECH TIME REPORT', logoImg ? margin + 40 : margin, 26)
    doc.text(orgName, pageW / 2, 26, { align: 'center' })
    doc.setFont('Helvetica', 8)
    doc.text(new Date().toLocaleDateString('en-US'), pageW - margin, 26, { align: 'right' })
    doc.setFont('Helvetica-Bold', 8)
    doc.text(`${showTitle}${jobNum ? '  ' + jobNum : ''}`, pageW / 2, 38, { align: 'center' })
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.8)
    doc.line(margin, 44, pageW - margin, 44)
    return 52
  }

  let y = drawPageHeader()

  groups.forEach((g, idx) => {
    const hasExtras = g.mpTot > 0 || g.taTot > 0 || g.hdtTot > 0 || g.spHrs > 0 || g.spRate > 0 || g.taHrs > 0 || g.extShows > 0 || g.shoCalls > 0 || g.shoTot > 0
    const colsPerRow = 4
    const shiftRows = Math.max(1, Math.ceil(g.shifts.length / colsPerRow))
    const cardH = 34 + shiftRows * 46 + (hasExtras ? 24 : 0) + 50

    if ((pagePerEmp && idx > 0) || (y + cardH > pageBottom && y > 60)) {
      doc.addPage({ landscape: false })
      y = drawPageHeader()
    }

    const startY = y
    doc.setDrawColor(0, 0, 0)
    doc.setLineWidth(0.7)
    doc.rect(margin, y, usableW, cardH)

    // 1. Employee Header Strip
    doc.setFillColor(242, 244, 247)
    doc.rect(margin, y, usableW, 28, 'DF')
    doc.setTextColor(0, 0, 0)
    doc.setFont('Helvetica-Bold', 9.5)
    doc.text(g.name, margin + 6, y + 10.5)
    doc.setFont('Helvetica', 8)
    const nameOffset = Math.min(145, Math.max(85, g.name.length * 5.2 + 16)); if (g.idLabel && g.idLabel.replace(/[-\s*]/g, '').length > 0) doc.text(g.idLabel, margin + nameOffset, y + 10.5)
    if (stewardName) doc.text(`Steward: ${stewardName}`, pageW / 2, y + 10.5, { align: 'center' })
    doc.text(`Job# ${jobNum}`, pageW - margin - 6, y + 10.5, { align: 'right' })

    doc.setFont('Helvetica', 7.2)
    doc.text(`Venue: ${venue}`, margin + 6, y + 21.5)
    doc.text(`Vendor: ${vendorName}`, margin + 170, y + 21.5)
    doc.text(`Payroll: ${payrollName}`, margin + 320, y + 21.5)
    const rateLine = `Vac ${vacPct.toFixed(1)}%  Dues ${duesPct.toFixed(1)}%  Flex ${flexPct.toFixed(1)}%  401k ${retPct.toFixed(1)}%`
    doc.text(rateLine, pageW - margin - 6, y + 21.5, { align: 'right' })
    y += 28

    // 2. Tabular Shift / Split Rows (dynamic height for 1, 2, or 3+ splits)
    const formatPdfTime = (val: unknown): string => {
      if (val == null) return '--'
      const t = String(val).trim()
      if (!t) return '--'
      const hhmm = t.match(/(\d{2}:\d{2})/)
      return hhmm ? hhmm[1] : t
    }
    const cols = [
      { label: 'Date', x: margin + 4, w: 56 },
      { label: 'Start', x: margin + 62, w: 32 },
      { label: 'End', x: margin + 96, w: 32 },
      { label: 'M', x: margin + 130, w: 16 },
      { label: 'Position', x: margin + 148, w: 132 },
      { label: 'Rate', x: margin + 282, w: 46, right: true },
      { label: 'MP', x: margin + 332, w: 22, right: true },
      { label: 'ST', x: margin + 358, w: 26, right: true },
      { label: 'OT', x: margin + 388, w: 26, right: true },
      { label: 'DT', x: margin + 418, w: 26, right: true },
      { label: 'Subtotal', x: margin + 448, w: usableW - 452, right: true },
    ]
    doc.setFillColor(238, 240, 244)
    doc.rect(margin, y, usableW, 12.5, 'DF')
    doc.setFont('Helvetica-Bold', 6.4)
    doc.setTextColor(0, 0, 0)
    for (const c of cols) {
      const tx = c.right ? c.x + c.w : c.x
      doc.text(c.label, tx, y + 8.6, c.right ? { align: 'right' } : undefined)
    }
    y += 12.5
    doc.line(margin, y, pageW - margin, y)
    g.shifts.forEach((s, si) => {
      const sr = s as unknown as Record<string, unknown>
      const rowH = 13
      if (si % 2 === 1) {
        doc.setFillColor(248, 249, 251)
        doc.rect(margin, y, usableW, rowH, 'F')
      }
      const dStr = String(s.date_worked || '').slice(0, 10)
      const stStr = formatPdfTime(sr.start_time)
      const enStr = formatPdfTime(sr.end_time)
      const mStr = sr.meals != null && String(sr.meals) !== '' ? String(sr.meals) : '-'
      const posStr = String(s.posTitle || 'Stagehand').slice(0, 26)
      const mpVal = Number(s.mp_hours || 0)
      const sSub = Number(sr.sub ?? s.sub ?? sr.gross ?? 0)
      doc.setFont('Courier', 6.7)
      doc.setTextColor(0, 0, 0)
      doc.text(dStr, cols[0].x, y + 8.9)
      doc.text(stStr, cols[1].x, y + 8.9)
      doc.text(enStr, cols[2].x, y + 8.9)
      doc.text(mStr, cols[3].x, y + 8.9)
      doc.setFont('Helvetica', 6.7)
      doc.text(posStr, cols[4].x, y + 8.9)
      doc.setFont('Courier', 6.7)
      doc.text(fmtMoney(s.base), cols[5].x + cols[5].w, y + 8.9, { align: 'right' })
      doc.text(mpVal > 0 ? String(mpVal) : '-', cols[6].x + cols[6].w, y + 8.9, { align: 'right' })
      doc.text(String(s.st_hours || 0), cols[7].x + cols[7].w, y + 8.9, { align: 'right' })
      doc.text(String(s.ot_hours || 0), cols[8].x + cols[8].w, y + 8.9, { align: 'right' })
      doc.text(String(s.dt_hours || 0), cols[9].x + cols[9].w, y + 8.9, { align: 'right' })
      doc.setFont('Courier-Bold', 6.7)
      doc.text(sSub > 0 ? fmtMoney(sSub) : '-', cols[10].x + cols[10].w, y + 8.9, { align: 'right' })
      y += rowH
      doc.line(margin, y, pageW - margin, y)
    })

    // 3. Conditional Middle Zone (SP / TA / HDT / MP extras only when present)
    if (hasExtras) {
      const exParts: string[] = []
      if (g.mpTot > 0) exParts.push(`MP TOT ${fmtMoney(g.mpTot)}`)
      if (g.spShoTot > 0) exParts.push(`SP SHO TOT ${fmtMoney(g.spShoTot)}`); if (g.spRateTot > 0) exParts.push(`SP RATE TOT ${fmtMoney(g.spRateTot)}`); if (g.taTot > 0) exParts.push(`TA TOT ${fmtMoney(g.taTot)}`); if (g.hdtTot > 0) exParts.push(`HDT TOT ${fmtMoney(g.hdtTot)}`); if (g.extTot > 0) exParts.push(`EXT (${g.extShows}) ${fmtMoney(g.extTot)}`); if (g.shoTot > 0) exParts.push(`SHO (${g.shoCalls}) ${fmtMoney(g.shoTot)}`)
      doc.setFillColor(250, 251, 253)
      doc.rect(margin, y, usableW, 20, 'DF')
      doc.setFont('Helvetica-Bold', 7.2)
      doc.text(exParts.join(' | '), margin + 6, y + 12.2, { maxWidth: usableW - 12 })
      y += 20
    }

    // 4. Hours Subtotal Row (ST*, OT*, DT*, SubToT)
    doc.setFont('Helvetica-Bold', 7.2)
    doc.text(`ST HOURS ${g.stH}   ST* ${fmtMoney(g.stPay)}`, margin + 6, y + 11.5)
    doc.text(`OT HOURS ${g.otH}   OT* ${fmtMoney(g.otPay)}`, margin + 150, y + 11.5)
    doc.text(`DT HOURS ${g.dtH}   DT* ${fmtMoney(g.dtPay)}`, margin + 295, y + 11.5)
    doc.text(`SubToT  ${fmtMoney(g.sub)}`, pageW - margin - 6, y + 11.5, { align: 'right' })
    y += 17
    doc.line(margin, y, pageW - margin, y)

    // 5. Benefits & Gross Row (Flex, 401k, Dues, T.F., Vac, Gross)
    doc.setFont('Helvetica', 7)
    doc.text(`Flex ${flexPct.toFixed(1)}%  ${fmtMoney(g.flex)}`, margin + 6, y + 11.5)
    doc.text(`401k ${retPct.toFixed(1)}%  ${fmtMoney(g.ret)}`, margin + 106, y + 11.5)
    doc.text(`Dues ${duesPct.toFixed(1)}%  ${fmtMoney(g.dues)}`, margin + 206, y + 11.5)
    doc.text(`T.F. ${tfPct.toFixed(1)}%  ${fmtMoney(g.training)}`, margin + 306, y + 11.5)
    doc.text(`Vac ${vacPct.toFixed(1)}%  ${fmtMoney(g.vac)}`, margin + 392, y + 11.5)
    doc.setFont('Helvetica-Bold', 8)
    doc.text(`Gross  ${fmtMoney(g.gross)}`, pageW - margin - 6, y + 11.5, { align: 'right' })

    y = startY + cardH + 12
  })
}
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
