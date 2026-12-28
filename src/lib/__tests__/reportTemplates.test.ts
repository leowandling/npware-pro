import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCAL_HOLIDAYS,
  STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE,
  STANDARD_COVER_SHEET_PAYMENT_TEMPLATE,
  buildDepartmentPerformanceColumns,
  interpolateCoverSheetTokens,
  normalizePrintTemplateStyle,
  resolveCoverSheetTexts,
  resolveEtcpHeadRiggerRate,
  resolveLocalHolidays,
  resolvePrintableAssignedSkills,
} from '@/lib/reportTemplates'

describe('reportTemplates helpers', () => {
  it('interpolates dynamic organization tokens cleanly with zero hardcoded contact info', () => {
    const org = {
      org_name: 'Stagehands Local 999',
      local_code: 'Local 999',
      office_address: '100 Union Way, Suite 200',
      officer_title: 'Business Agent',
      officer_name: 'Alex Rivera',
      office_phone: '(555) 234-5678',
    }

    const interpolated = interpolateCoverSheetTokens(
      'Remit to {{org_name}} at {{org_address}}. Questions? Call {{business_agent}} at {{office_phone}}.',
      org
    )
    expect(interpolated).toBe(
      'Remit to Stagehands Local 999 at 100 Union Way, Suite 200. Questions? Call Business Agent Alex Rivera at (555) 234-5678.'
    )

    expect(STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE).toContain('{{org_name}}')
    expect(STANDARD_COVER_SHEET_PAYMENT_TEMPLATE).toContain('{{org_address}}')
    expect(STANDARD_COVER_SHEET_PAYMENT_TEMPLATE).toContain('{{business_agent}}')
    expect(STANDARD_COVER_SHEET_PAYMENT_TEMPLATE).toContain('{{office_phone}}')
  })

  it('resolves cover sheet certification and payment instruction in 3-tier priority order with token interpolation', () => {
    const org = {
      org_name: 'Stagehands Local 999',
      local_code: 'Local 999',
      office_address: '100 Union Way',
      officer_title: 'Business Agent',
      officer_name: 'Alex Rivera',
      office_phone: '(555) 234-5678',
      cover_sheet_certification_text: 'Org default for {{org_name}}.',
      cover_sheet_payment_instruction: 'Mail to {{org_address}} or call {{office_phone}}.',
    }

    const fromOrg = resolveCoverSheetTexts({ org, rateSheet: null })
    expect(fromOrg.certificationText).toBe('Org default for Stagehands Local 999.')
    expect(fromOrg.certificationSource).toBe('org_default')
    expect(fromOrg.paymentInstruction).toBe('Mail to 100 Union Way or call (555) 234-5678.')
    expect(fromOrg.paymentInstructionSource).toBe('org_default')

    const fromSheet = resolveCoverSheetTexts({
      org,
      rateSheet: {
        cover_sheet_certification_text: 'Custom rate sheet for {{business_agent}}.',
        cover_sheet_payment_instruction: null,
      },
    })
    expect(fromSheet.certificationText).toBe('Custom rate sheet for Business Agent Alex Rivera.')
    expect(fromSheet.certificationSource).toBe('rate_sheet')
    expect(fromSheet.paymentInstruction).toBe('Mail to 100 Union Way or call (555) 234-5678.')
    expect(fromSheet.paymentInstructionSource).toBe('org_default')

    const systemDefault = resolveCoverSheetTexts({
      org: { org_name: 'IATSE Local 777', local_code: 'Local 777' },
      rateSheet: null,
    })
    expect(systemDefault.certificationSource).toBe('system_default')
    expect(systemDefault.certificationText).toContain('IATSE Local 777')
    expect(systemDefault.paymentInstruction).toContain('IATSE Local 777')
  })

  it('resolves local holidays from rate sheet, org settings, or standard defaults', () => {
    expect(resolveLocalHolidays({ org: null, rateSheet: null })).toEqual([
      ...DEFAULT_LOCAL_HOLIDAYS,
    ])
    expect(
      resolveLocalHolidays({
        org: { local_holidays: ['New Year Day', 'Labor Day'] },
        rateSheet: null,
      })
    ).toEqual(['New Year Day', 'Labor Day'])
    expect(
      resolveLocalHolidays({
        org: { local_holidays: ['New Year Day'] },
        rateSheet: { rules_json: { local_holidays: ['Custom Holiday'] } },
      })
    ).toEqual(['Custom Holiday'])
  })

  it('normalizes print_template_style and builds level/head-rigger and department performance grids', () => {
    expect(normalizePrintTemplateStyle('department_performance')).toBe('department_performance')
    expect(normalizePrintTemplateStyle('anything_else')).toBe('level_schedule')

    const levels = [
      { level_number: 1, label: 'Level 1', base_pay_rate: 42, show_call_rate: 170 },
      { level_number: 2, label: 'Level 2', base_pay_rate: 48, show_call_rate: 195 },
      { level_number: 3, label: 'Level 3', base_pay_rate: 54, show_call_rate: 220 },
    ]
    const positions = [
      { id: 1, position_title: 'Stagehand', department: 'Stagehand', level_number: 1 },
      { id: 2, position_title: 'Audio A1', department: 'Audio', level_number: 2 },
      { id: 3, position_title: 'Head Rigger', department: 'Rigging', level_number: 3 },
    ]
    const overrides = [
      { rate_sheet_id: 'rs-1', position_id: 3, override_level: 3, override_hourly_rate: 62 },
    ]

    const assigned = resolvePrintableAssignedSkills({
      positions,
      overrides,
      levels,
      sheetId: 'rs-1',
    })
    expect(assigned.find((s) => s.title === 'Head Rigger')?.hourlyRate).toBe(62)

    const headRigger = resolveEtcpHeadRiggerRate({ assignedSkills: assigned, levels })
    expect(headRigger?.hourlyRate).toBe(62)

    const deptCols = buildDepartmentPerformanceColumns({ assignedSkills: assigned, levels })
    expect(deptCols.map((c) => c.department)).toEqual(['Audio', 'Rigging', 'Stagehand'])
    expect(deptCols.find((c) => c.department === 'Audio')?.showCallRate).toBe(195)
    expect(deptCols.find((c) => c.department === 'Rigging')?.hourlyRate).toBe(62)
  })
})
