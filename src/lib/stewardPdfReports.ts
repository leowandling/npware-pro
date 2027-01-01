/**
 * Steward 3-Report PDF Packet Generator.
 * Compiles Tech Cover Sheet, Tech Hours Sheet, and Tech Benefits Invoice
 * into professional, standards-compliant PDF 1.4 binary documents.
 * Adheres to:
 * - Multi-tenant rules: ZERO hardcoded union names or rates (all from org_settings / contracts).
 * - SSN Privacy: Default to masked L4 (***-**-1234); reveal full SSN only when user has permission.
 * - MS Access / NPware payroll math parity.
 */

import { PdfDocument } from '@/lib/pdfBuilder'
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

export type StewardReportType = 'packet' | 'cover' | 'hours' | 'benefits'

export interface StewardPdfData {
  org?: (OrgPrintInfo & { ssn_mask_default?: boolean }) | null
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
 */
function drawPdfHeader(
  doc: PdfDocument,
  org: StewardPdfData['org'],
  title: string,
  subtitle?: string | null,
  pageWidth = 612
): number {
  const centerX = pageWidth / 2
  const monogram = org?.badge_monogram || org?.local_code || 'NP'
  const orgName = String(org?.org_name || org?.local_code || 'ORGANIZATION').toUpperCase()
  const officeAddress = org?.office_address || ''
  const officerTitle = org?.officer_title || 'Business Agent'
  const officerName = org?.officer_name || ''
  const officePhone = org?.office_phone || ''

  // Left badge monogram
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(1)
  doc.circle(48, 44, 15, 'S')
  doc.setFont('Helvetica-Bold', 9.5)
  doc.setTextColor(0, 0, 0)
  doc.text(monogram, 48, 47, { align: 'center' })

  // Right badge monogram
  doc.circle(pageWidth - 48, 44, 15, 'S')
  doc.setFont('Helvetica-Bold', 9.5)
  doc.text(monogram, pageWidth - 48, 47, { align: 'center' })

  // Center text
  doc.setFont('Times-Bold', 14)
  doc.setTextColor(0, 0, 0)
  doc.text(orgName, centerX, 36, { align: 'center' })

  let currentY = 47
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
    currentY += 12
  }

  // Thin separator line
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.75)
  doc.line(36, currentY, pageWidth - 36, currentY)

  return currentY + 10
}

/**
 * 1. TECH COVER SHEET (EMPLOYER COVER SHEET)
 */
export function renderCoverSheet(doc: PdfDocument, data: StewardPdfData) {
  const { org, show, employer, payrollCo, venue, rateSheet, totals } = data
  const { certificationText, paymentInstruction } = resolveCoverSheetTexts({
    org,
    rateSheet,
  })

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
  const orgName = org?.org_name || org?.local_code || 'Organization'
  const grandTotal =
    totals.gross + totals.flex + totals.ret + (totals.training || 0)

  let y = drawPdfHeader(doc, org, 'EMPLOYER COVER SHEET', show?.project_name, 612)

  // Metadata Box (4 rows x 4 columns)
  const metaMargin = 36
  const metaWidth = 540
  const col1W = 85
  const col2W = 185
  const col3W = 85
  const col4W = 185
  const metaRowH = 15

  const metaData = [
    [
      { label: 'SHOW:', val: show?.project_name || '—', bold: true },
      { label: 'BEGIN DATE:', val: show?.start_date || '—', mono: true },
    ],
    [
      { label: 'EMPLOYER:', val: employerName },
      { label: 'END DATE:', val: show?.end_date || show?.start_date || '—', mono: true },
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
    doc.text(row[0].label, metaMargin + 4, rowY + 10.5)

    // Col 2 value
    doc.setFont(row[0].bold ? 'Helvetica-Bold' : 'Helvetica', 8)
    doc.text(String(row[0].val).slice(0, 36), metaMargin + col1W + 4, rowY + 10.5)

    // Col 3 label
    const col3X = metaMargin + col1W + col2W
    doc.setFillColor(242, 244, 247)
    doc.rect(col3X, rowY, col3W, metaRowH, 'DF')
    doc.setFont('Helvetica-Bold', 7.5)
    doc.text(row[1].label, col3X + 4, rowY + 10.5)

    // Col 4 value
    const col4X = col3X + col3W
    doc.setFont(
      row[1].bold ? 'Helvetica-Bold' : row[1].mono ? 'Courier-Bold' : 'Helvetica',
      8
    )
    doc.text(String(row[1].val).slice(0, 36), col4X + 4, rowY + 10.5)
  })

  y += metaRowH * 4 + 10

  // Totals Box Table
  const totalsTableW = 540
  const totalsH = 15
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
      label: 'GRAND TOTAL:',
      sub: '(GROSS WAGES + HEALTH PLAN + 401k + TRAINING FUND)',
      val: grandTotal,
      bold: true,
      bg: true,
    },
  ]

  // Header
  doc.setFillColor(230, 233, 238)
  doc.rect(metaMargin, y, totalsTableW, 16, 'DF')
  doc.setFont('Helvetica-Bold', 8.5)
  doc.setTextColor(0, 0, 0)
  doc.text('DESCRIPTION', metaMargin + 6, y + 11)
  doc.text('TOTALS', metaMargin + totalsTableW - 6, y + 11, { align: 'right' })
  y += 16

  totalsRows.forEach((tr, i) => {
    const isGrand = i === totalsRows.length - 1
    const rowH = isGrand ? 18 : totalsH

    if (tr.bg) {
      const [r, g, b] = isGrand ? [238, 240, 244] : [248, 249, 251]
      doc.setFillColor(r, g, b)
      doc.rect(metaMargin, y, totalsTableW, rowH, 'F')
    }

    doc.setDrawColor(180, 180, 180)
    doc.setLineWidth(0.4)
    doc.line(metaMargin, y + rowH, metaMargin + totalsTableW, y + rowH)

    doc.setFont(tr.bold ? 'Helvetica-Bold' : 'Helvetica', isGrand ? 9 : 8)
    doc.setTextColor(0, 0, 0)
    doc.text(tr.label, metaMargin + 6, y + (isGrand ? 11 : 10))

    if (tr.sub) {
      const labelW = doc.getStringWidth(tr.label, tr.bold ? 'Helvetica-Bold' : 'Helvetica', 8)
      doc.setFont('Helvetica', 7)
      doc.setTextColor(80, 80, 80)
      doc.text(tr.sub, metaMargin + 8 + labelW, y + (isGrand ? 11 : 10))
    }

    doc.setFont('Courier-Bold', isGrand ? 10 : 8.5)
    doc.setTextColor(0, 0, 0)
    doc.text(fmtMoney(tr.val), metaMargin + totalsTableW - 6, y + (isGrand ? 11.5 : 10), {
      align: 'right',
    })

    y += rowH
  })

  // Border around totals table
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(metaMargin, y - (16 + totalsH * 7 + 18), totalsTableW, 16 + totalsH * 7 + 18, 'S')

  y += 10

  // Legal / Certification Paragraphs
  doc.setFont('Times-Roman', 7.5)
  doc.setTextColor(40, 40, 40)
  const certLines = doc.wrapText(certificationText, metaWidth - 8)
  const maxCertLines = Math.min(certLines.length, 6)
  certLines.slice(0, maxCertLines).forEach((line) => {
    doc.text(line, metaMargin + 4, y)
    y += 9
  })

  y += 10

  // Dual Signatures
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.8)

  const sigColW = 240
  // Left: Org
  doc.line(metaMargin, y, metaMargin + sigColW, y)
  doc.setFont('Helvetica-Bold', 8)
  doc.setTextColor(0, 0, 0)
  doc.text(`X______________________________   Date: ________`, metaMargin, y - 3)
  doc.setFont('Helvetica', 7.5)
  doc.text(`For ${orgName}`, metaMargin, y + 10)

  // Right: Employer
  const rightSigX = metaMargin + totalsTableW - sigColW
  doc.line(rightSigX, y, rightSigX + sigColW, y)
  doc.setFont('Helvetica-Bold', 8)
  doc.text(`X______________________________   Date: ________`, rightSigX, y - 3)
  doc.setFont('Helvetica', 7.5)
  doc.text(`For ${employerName}`, rightSigX, y + 10)

  y += 24

  // Remittance / Payment Instruction Box
  if (paymentInstruction) {
    doc.setFillColor(252, 252, 253)
    doc.setDrawColor(120, 120, 120)
    doc.setLineWidth(0.5)
    doc.rect(metaMargin, y, metaWidth, 38, 'DF')

    doc.setFont('Helvetica-Bold', 7)
    doc.setTextColor(60, 60, 60)
    doc.text('REMITTANCE & PAYMENT INSTRUCTIONS:', metaMargin + 6, y + 9)

    doc.setFont('Helvetica', 7.2)
    doc.setTextColor(0, 0, 0)
    const payLines = doc.wrapText(paymentInstruction, metaWidth - 12)
    let py = y + 18
    payLines.slice(0, 2).forEach((pl) => {
      doc.text(pl, metaMargin + 6, py)
      py += 8.5
    })
  }
}

/**
 * 2. TECH BENEFITS INVOICE (EMPLOYER CONTRIBUTION WORK SHEET)
 * Rendered in Letter Landscape for clean, spacious tabular layout.
 */
export function renderBenefitsInvoice(doc: PdfDocument, data: StewardPdfData) {
  const { org, show, employer, payrollCo, venue, rows, totals, fmtSsn } = data

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'

  const pageWidth = 792 // Landscape width
  const pageHeight = 612
  const margin = 36
  const usableWidth = pageWidth - margin * 2 // 720 pt

  let y = drawPdfHeader(
    doc,
    org,
    'EMPLOYER CONTRIBUTION WORK SHEET',
    show?.project_name ? `Project: ${show.project_name}` : undefined,
    pageWidth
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

  doc.text(`BEGIN: ${show?.start_date || '—'}`, margin + 520, y + 10)
  doc.text(`JOB #: ${show?.job_number || '—'}`, margin + 520, y + 20)

  y += boxH + 8

  // Tabular Columns
  const cols = [
    { header: '#', width: 22, align: 'center' as const },
    { header: 'Project', width: 105, align: 'left' as const },
    { header: 'SS-NUM', width: 75, align: 'center' as const },
    { header: 'Employee', width: 130, align: 'left' as const },
    { header: 'SubTotal', width: 55, align: 'right' as const },
    { header: 'Vac', width: 45, align: 'right' as const },
    { header: 'Gross', width: 62, align: 'right' as const },
    { header: 'Flex', width: 48, align: 'right' as const },
    { header: '401k', width: 48, align: 'right' as const },
    { header: 'TF', width: 42, align: 'right' as const },
    { header: 'Dues', width: 48, align: 'right' as const },
  ]
  const tableTotalW = cols.reduce((a, b) => a + b.width, 0)

  // Rows pagination
  const rowHeight = 12.5
  const maxRowsPerPage = 22
  let rowIdx = 0

  while (rowIdx < rows.length) {
    if (rowIdx > 0) {
      doc.addPage({ landscape: true })
      y = drawPdfHeader(doc, org, 'EMPLOYER CONTRIBUTION WORK SHEET (CONT.)', show?.project_name, pageWidth)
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
        String(show?.project_name || '—').slice(0, 18),
        ssnStr,
        empName.slice(0, 24),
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
      headerHeight: 14,
      fontSize: 7.5,
      headerFontSize: 7.5,
      margin,
    })

    rowIdx += maxRowsPerPage
  }

  // Grand Totals row at the bottom of the last page
  y += 4
  doc.setFillColor(230, 233, 238)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.rect(margin, y, tableTotalW, 14, 'DF')

  doc.setFont('Helvetica-Bold', 7.5)
  doc.setTextColor(0, 0, 0)
  doc.text('GRAND TOTALS:', margin + 300, y + 10, { align: 'right' })

  let runningX = margin + 22 + 105 + 75 + 130
  const totalsCols = [
    { w: 55, val: totals.sub },
    { w: 45, val: totals.vac },
    { w: 62, val: totals.gross, bold: true },
    { w: 48, val: totals.flex },
    { w: 48, val: totals.ret },
    { w: 42, val: totals.training || 0 },
    { w: 48, val: totals.dues },
  ]
  totalsCols.forEach((tc) => {
    doc.setFont(tc.bold ? 'Courier-Bold' : 'Courier', 8)
    doc.text(fmtMoney(tc.val), runningX + tc.w - 3, y + 10, { align: 'right' })
    runningX += tc.w
  })

  // Totals Summary Box
  y += 18
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.5)
  doc.rect(margin, y, tableTotalW, 36, 'DF')

  doc.setFont('Helvetica-Bold', 7.5)
  doc.setTextColor(0, 0, 0)
  doc.text('CONTRIBUTION GRAND TOTALS SUMMARY (GT)', margin + 6, y + 9)
  doc.setLineWidth(0.4)
  doc.line(margin + 6, y + 12, margin + tableTotalW - 6, y + 12)

  doc.setFont('Courier-Bold', 7.5)
  const gtRowY = y + 24
  doc.text(`Calc.SubT GT: ${fmtMoney(totals.sub)}`, margin + 10, gtRowY)
  doc.text(`Vacation GT: ${fmtMoney(totals.vac)}`, margin + 115, gtRowY)
  doc.text(`Gross GT: ${fmtMoney(totals.gross)}`, margin + 220, gtRowY)
  doc.text(`Flex GT: ${fmtMoney(totals.flex)}`, margin + 315, gtRowY)
  doc.text(`401k GT: ${fmtMoney(totals.ret)}`, margin + 400, gtRowY)
  doc.text(`T.F. GT: ${fmtMoney(totals.training || 0)}`, margin + 480, gtRowY)
  doc.text(`Dues GT: ${fmtMoney(totals.dues)}`, margin + 560, gtRowY)
}

/**
 * 3. TECH HOURS SHEET (TECH TIME REPORT)
 * Multi-page support with Page X of Y, grouped by technician.
 */
export function renderHoursSheet(doc: PdfDocument, data: StewardPdfData) {
  const { org, show, employer, payrollCo, venue, rateSheet, rows, stewardName, singleEmpId } = data

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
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
  const maxGroupsPerPage = 2
  let groupIdx = 0
  const totalPagesEstimate = Math.max(1, Math.ceil(grouped.length / maxGroupsPerPage))
  let currentPage = 1

  while (groupIdx < grouped.length || grouped.length === 0) {
    if (groupIdx > 0) {
      doc.addPage({ landscape: false })
      currentPage++
    }

    // Top Bar: Tech Time Report, Run Date, Page X of Y
    doc.setFont('Helvetica-Bold', 8)
    doc.setTextColor(80, 80, 80)
    doc.text('TECH TIME REPORT', margin, 24)
    doc.setFont('Courier', 8)
    doc.text(
      `Run Date: ${new Date().toLocaleDateString('en-US')}    Page ${currentPage} of ${totalPagesEstimate}`,
      margin + usableWidth,
      24,
      { align: 'right' }
    )

    let y = drawPdfHeader(doc, org, 'TECH TIME REPORT', show?.project_name, 612)

    const pageGroups = grouped.slice(groupIdx, groupIdx + maxGroupsPerPage)
    if (pageGroups.length === 0) {
      doc.setFont('Helvetica-Oblique', 9)
      doc.setTextColor(100, 100, 100)
      doc.text('No reconciled time entries found for this report.', margin, y + 20)
      break
    }

    pageGroups.forEach((g) => {
      const ssnDigits = String(
        g.w?.last4_ssn || g.w?.ssn_last4 || g.w?.ssn || ''
      ).replace(/\D/g, '')
      const maskedL4 = ssnDigits ? `***-**-${ssnDigits.slice(-4)}` : '—'
      const techName = g.w ? `${g.w.last_name}, ${g.w.first_name}` : 'Technician'

      // Worker Box border
      const startWorkerY = y

      // Worker Metadata Bar
      doc.setFillColor(242, 245, 248)
      doc.setDrawColor(0, 0, 0)
      doc.setLineWidth(0.6)
      doc.rect(margin, y, usableWidth, 28, 'DF')

      doc.setFont('Helvetica-Bold', 8)
      doc.setTextColor(0, 0, 0)
      doc.text(`WORKER: ${techName}`, margin + 4, y + 9)
      doc.setFont('Courier-Bold', 8)
      doc.text(`L4/ID: ${maskedL4}`, margin + 180, y + 9)
      doc.text(`JOB #: ${show?.job_number || '—'}`, margin + 300, y + 9)
      doc.setFont('Helvetica', 7.5)
      doc.text(`STEWARD: ${stewardName || '—'}`, margin + 400, y + 9)

      doc.setFont('Helvetica', 7.5)
      doc.text(`EMPLOYER: ${employerName.slice(0, 24)}`, margin + 4, y + 20)
      doc.text(`PAYROLL: ${payrollName.slice(0, 22)}`, margin + 160, y + 20)
      doc.text(`VENUE: ${venueName.slice(0, 20)}`, margin + 300, y + 20)
      doc.setFont('Courier', 6.5)
      doc.text(benefitSummaryPill, margin + 4, y + 27)

      y += 32

      // Shift Rows Table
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

      const shiftRows = g.shifts.map((s) => {
        const startEnd = `${s.start_time || '—'} - ${s.end_time || '—'}`
        const mealsVal = s.meals != null && String(s.meals) !== '' ? String(s.meals) : '-'
        const mpStr = Number(s.mp_hours || 0) > 0 ? ` (MP: ${s.mp_hours})` : ''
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

      y = doc.table({
        startY: y,
        columns: shiftCols,
        rows: shiftRows,
        rowHeight: 12,
        headerHeight: 13,
        fontSize: 7.2,
        headerFontSize: 7.2,
        margin,
      })

      // Summary Grid Table (ST, OT, DT, SubTot, Flex, 401k, Dues, TF, Vac, Gross)
      y += 2
      const sumH = 14
      doc.setFillColor(248, 249, 251)
      doc.setDrawColor(0, 0, 0)
      doc.setLineWidth(0.5)
      doc.rect(margin, y, usableWidth, sumH * 2, 'DF')

      doc.setFont('Helvetica-Bold', 7)
      doc.setTextColor(0, 0, 0)
      // Line 1: ST, OT, DT, SubTot
      doc.text(`ST: ${g.stH}h  ${fmtMoney(g.stPay)}`, margin + 6, y + 10)
      doc.text(`OT: ${g.otH}h  ${fmtMoney(g.otPay)}`, margin + 140, y + 10)
      doc.text(`DT: ${g.dtH}h  ${fmtMoney(g.dtPay)}`, margin + 270, y + 10)
      doc.setFont('Helvetica-Bold', 8)
      doc.text(`SubToT: ${fmtMoney(g.sub)}`, margin + usableWidth - 6, y + 10, {
        align: 'right',
      })

      doc.line(margin, y + sumH, margin + usableWidth, y + sumH)

      // Line 2: Flex, 401k, Dues, TF, Vac, Gross
      doc.setFont('Helvetica', 7)
      doc.text(`Flex: ${fmtMoney(g.flex)}`, margin + 6, y + sumH + 10)
      doc.text(`401k: ${fmtMoney(g.ret)}`, margin + 95, y + sumH + 10)
      doc.text(`Dues: ${fmtMoney(g.dues)}`, margin + 185, y + sumH + 10)
      doc.text(`T.F.: ${fmtMoney(g.training)}`, margin + 275, y + sumH + 10)
      doc.text(`Vac: ${fmtMoney(g.vac)}`, margin + 355, y + sumH + 10)
      doc.setFont('Helvetica-Bold', 8.5)
      doc.text(`Gross: ${fmtMoney(g.gross)}`, margin + usableWidth - 6, y + sumH + 10, {
        align: 'right',
      })

      y += sumH * 2 + 12
    })

    groupIdx += maxGroupsPerPage
  }
}

/**
 * Main Entry Point: Builds the requested PDF report or combined 3-report packet.
 */
export function buildStewardPacketPdf(
  data: StewardPdfData,
  reportType: StewardReportType = 'packet'
): Uint8Array {
  if (reportType === 'cover') {
    const doc = new PdfDocument({ landscape: false })
    renderCoverSheet(doc, data)
    return doc.render()
  }

  if (reportType === 'benefits') {
    const doc = new PdfDocument({ landscape: true })
    renderBenefitsInvoice(doc, data)
    return doc.render()
  }

  if (reportType === 'hours') {
    const doc = new PdfDocument({ landscape: false })
    renderHoursSheet(doc, data)
    return doc.render()
  }

  // Combined 3-Report Packet:
  // 1. Cover Sheet (Portrait)
  // 2. Benefits Invoice (Landscape)
  // 3. Hours Sheet (Portrait)
  const doc = new PdfDocument({ landscape: false })

  // Page 1: Cover Sheet
  renderCoverSheet(doc, data)

  // Page 2: Benefits Invoice (Landscape)
  doc.addPage({ landscape: true })
  renderBenefitsInvoice(doc, data)

  // Page 3+: Hours Sheet (Portrait)
  doc.addPage({ landscape: false })
  renderHoursSheet(doc, data)

  return doc.render()
}
