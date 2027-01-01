import { describe, it, expect } from 'vitest'
import { PdfDocument } from '@/lib/pdfBuilder'
import {
  buildStewardPacketPdf,
  renderCoverSheet,
  renderBenefitsInvoice,
  renderHoursSheet,
  type StewardPdfData,
} from '@/lib/stewardPdfReports'

describe('PdfDocument pure TypeScript builder', () => {
  it('generates a valid PDF 1.4 binary structure', () => {
    const doc = new PdfDocument({ landscape: false })
    doc.setFont('Helvetica-Bold', 12)
    doc.text('Test Heading', 50, 50)
    doc.setFont('Helvetica', 10)
    doc.text('Sample line of text', 50, 70)
    doc.line(50, 75, 200, 75)
    doc.rect(50, 80, 100, 20, 'S')

    const bytes = doc.render()
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(100)

    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('/Root 1 0 R')).toBe(true)
    expect(str.includes('startxref')).toBe(true)
    expect(str.endsWith('%%EOF\n') || str.endsWith('%%EOF')).toBe(true)
  })

  it('draws tables with headers and rows properly', () => {
    const doc = new PdfDocument()
    const endY = doc.table({
      startY: 50,
      columns: [
        { header: 'Col 1', width: 100 },
        { header: 'Col 2', width: 150, align: 'right' },
      ],
      rows: [
        ['A', '10.00'],
        ['B', '20.00'],
      ],
    })

    expect(endY).toBeGreaterThan(50)
    const bytes = doc.render()
    expect(bytes.length).toBeGreaterThan(0)
  })

  it('embeds a JPEG image XObject cleanly', () => {
    const doc = new PdfDocument()
    // Minimal valid 1x1 JPEG buffer
    const mockJpeg = Buffer.from([
      0xff, 0xd8, // SOI
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, // SOF0: 1x1, 3 channels
      0xff, 0xd9, // EOI
    ])

    const imgRef = doc.addImage(mockJpeg)
    expect(imgRef).not.toBeNull()
    if (imgRef) {
      expect(imgRef.width).toBe(1)
      expect(imgRef.height).toBe(1)
      doc.drawImage(imgRef, 50, 50, 40, 40)
    }

    const bytes = doc.render()
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.includes('/Type /XObject')).toBe(true)
    expect(str.includes('/Subtype /Image')).toBe(true)
    expect(str.includes('/Filter /DCTDecode')).toBe(true)
  })
})

describe('Steward 3-Report PDF Generator', () => {
  const mockData: StewardPdfData = {
    org: {
      org_name: 'IATSE Local 999',
      local_code: 'Local 999',
      badge_monogram: '999',
      office_address: '100 Union Way, Suite 200, Metropolis, NY',
      office_phone: '(555) 123-4567',
      officer_title: 'Business Agent',
      officer_name: 'Alex Vance',
      member_label: 'Employee',
      ssn_mask_default: true,
      cover_sheet_certification_text:
        'I hereby certify that the hours and rates are true and accurate per {{org_name}}.',
      cover_sheet_payment_instruction:
        'Remit all checks to {{org_name}} at {{org_address}}.',
    },
    show: {
      project_name: 'Summer Arena Tour 2026',
      job_number: '26070001',
      start_date: '2026-07-04',
      end_date: '2026-07-06',
    },
    employer: {
      company_name: 'Live Staging Worldwide',
      legal_name: 'Live Staging Worldwide LLC',
      address: '500 Concert Blvd',
      phone: '(555) 987-6543',
    },
    payrollCo: {
      company_name: 'Entertainment Payroll Inc',
      legal_name: 'Entertainment Payroll Inc',
    },
    venue: {
      venue_name: 'Metropolis Arena',
      name: 'Metropolis Arena',
    },
    rateSheet: {
      contract_name: 'Arena Master Agreement 2026',
      vac_plan_rate: 0.1,
      flex_plan_rate: 0.15,
      ret_plan_rate: 0.05,
      training_fund_rate: 0.005,
      dues_rate: 0.035,
    },
    stewardName: 'Sam Steward',
    rows: [
      {
        id: 'entry-1',
        employee_id: 'emp-1',
        date_worked: '2026-07-04',
        st_hours: 8,
        ot_hours: 1,
        dt_hours: 0,
        base: 40.0,
        posTitle: 'Head Audio',
        sub: 380.0,
        vac: 38.0,
        gross: 418.0,
        flex: 62.7,
        ret: 20.9,
        training: 2.09,
        dues: 14.63,
        w: {
          id: 'emp-1',
          first_name: 'Jordan',
          last_name: 'Smith',
          last4_ssn: '4321',
          ssn: '987-65-4321',
        },
      },
    ],
    totals: {
      sub: 380.0,
      vac: 38.0,
      gross: 418.0,
      flex: 62.7,
      ret: 20.9,
      training: 2.09,
      dues: 14.63,
    },
    fmtSsn: (w) => (w?.last4_ssn ? `***-**-${w.last4_ssn}` : '—'),
  }

  it('generates the Tech Cover Sheet PDF with full Grand Total label', () => {
    const bytes = buildStewardPacketPdf(mockData, 'cover')
    expect(bytes).toBeInstanceOf(Uint8Array)
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('EMPLOYER COVER SHEET')).toBe(true)
    expect(str.includes('IATSE LOCAL 999')).toBe(true)
    expect(str.includes('SUBTOTAL WAGES:')).toBe(true)
    expect(str).toContain('GRAND TOTAL:')
  })

  it('generates the Tech Benefits Invoice PDF in landscape with clean summary', () => {
    const bytes = buildStewardPacketPdf(mockData, 'benefits')
    expect(bytes).toBeInstanceOf(Uint8Array)
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('EMPLOYER CONTRIBUTION WORK SHEET')).toBe(true)
    expect(str.includes('/MediaBox [0 0 792 612]')).toBe(true)
    expect(str.includes('Calc.SubT GT:')).toBe(true)
    expect(str.includes('Vacation GT:')).toBe(true)
  })

  it('generates the Tech Hours Sheet PDF with EMPLOYEE label and daily breakdown', () => {
    const bytes = buildStewardPacketPdf(mockData, 'hours')
    expect(bytes).toBeInstanceOf(Uint8Array)
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('TECH TIME REPORT')).toBe(true)
    expect(str.includes('EMPLOYEE: Smith, Jordan')).toBe(true)
    expect(str).toContain('Daily Subtotal')
    expect(str.includes('STEWARD: Sam Steward')).toBe(true)
  })

  it('generates the combined 3-in-1 packet with multiple pages', () => {
    const bytes = buildStewardPacketPdf(mockData, 'packet')
    expect(bytes).toBeInstanceOf(Uint8Array)
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('EMPLOYER COVER SHEET')).toBe(true)
    expect(str.includes('EMPLOYER CONTRIBUTION WORK SHEET')).toBe(true)
    expect(str.includes('TECH TIME REPORT')).toBe(true)
    expect(str).toMatch(/\/Count [3-9]/)
  })

  it('generates the Employer Report bundle with ONLY Cover and Hours sheets', () => {
    const bytes = buildStewardPacketPdf(mockData, 'employer')
    expect(bytes).toBeInstanceOf(Uint8Array)
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.startsWith('%PDF-1.4')).toBe(true)
    expect(str.includes('EMPLOYER COVER SHEET')).toBe(true)
    expect(str.includes('TECH TIME REPORT')).toBe(true)
    expect(str.includes('EMPLOYER CONTRIBUTION WORK SHEET')).toBe(false)
  })

  it('masks SSN by default in compliance with privacy guardrails', () => {
    const bytes = buildStewardPacketPdf(mockData, 'benefits')
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.includes('***-**-4321')).toBe(true)
    expect(str.includes('987-65-4321')).toBe(false)
  })

  it('reveals full SSN only when authorized fmtSsn is provided', () => {
    const authorizedData = {
      ...mockData,
      fmtSsn: () => '987-65-4321',
    }
    const bytes = buildStewardPacketPdf(authorizedData, 'benefits')
    const str = Buffer.from(bytes).toString('utf-8')
    expect(str.includes('987-65-4321')).toBe(true)
  })
})
