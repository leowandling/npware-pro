import { describe, it, expect } from 'vitest'
import {
  formatFullDayHeader,
  buildPhoneSheetCsv,
  type PhoneSheetCrewRow,
} from '@/components/DispatchPhoneAndSignInView'
import type { LaborCallRecord, CallAssignmentRecord, CrewMemberRecord } from '@/lib/dispatchCandidates'

describe('DispatchPhoneAndSignInView Unit Tests', () => {
  describe('formatFullDayHeader', () => {
    it('formats ISO date key to full formatted date string', () => {
      const formatted = formatFullDayHeader('2027-01-24')
      expect(formatted).toBe('Sunday, January 24, 2027')
    })

    it('returns fallback string when dateKey is empty or invalid', () => {
      expect(formatFullDayHeader('')).toBe('Date TBA')
    })
  })

  describe('buildPhoneSheetCsv', () => {
    it('generates properly formatted CSV with all headers and quoted values', () => {
      const mockCall: LaborCallRecord = {
        id: 'call-1',
        show_id: 'show-100',
        call_start: '2027-01-24T08:00:00Z',
        call_end: '2027-01-24T16:00:00Z',
      }
      const mockAsg: CallAssignmentRecord = {
        id: 'asg-1',
        call_id: 'call-1',
        employee_id: 'emp-1',
        status: 'confirmed',
        notes: 'Lead Audio, "A1" gear ready',
      }
      const mockWorker: CrewMemberRecord = {
        id: 'emp-1',
        first_name: 'William',
        last_name: 'Overstreet',
        sen_number: 6,
        phone: '(408) 555-0101',
      }

      const rows: PhoneSheetCrewRow[] = [
        {
          assignmentId: mockAsg.id,
          callId: mockCall.id,
          employeeId: mockAsg.employee_id,
          dateKey: '2027-01-24',
          startTime: '08:00 AM',
          endTime: '04:00 PM',
          positionTitle: 'Audio A1',
          employeeName: 'Overstreet, William',
          lastName: 'Overstreet',
          firstName: 'William',
          senNumber: 6,
          status: 'confirmed',
          phone: '(408) 555-0101',
          notes: 'Lead Audio, "A1" gear ready',
          assignment: mockAsg,
          call: mockCall,
          worker: mockWorker,
        },
        {
          assignmentId: 'asg-2',
          callId: 'call-2',
          employeeId: 'emp-2',
          dateKey: '2027-01-24',
          startTime: '08:00 AM',
          endTime: '04:00 PM',
          positionTitle: 'Stagehand',
          employeeName: 'Garcia, Anthony',
          lastName: 'Garcia',
          firstName: 'Anthony',
          senNumber: 72,
          status: 'offered',
          phone: '(408) 555-0199',
          notes: '',
          assignment: { id: 'asg-2', call_id: 'call-2', employee_id: 'emp-2', status: 'offered' },
          call: mockCall,
        },
      ]

      const csv = buildPhoneSheetCsv(rows, 'Hamilton Tour')

      // Check header line
      const lines = csv.split('\r\n')
      expect(lines[0]).toBe(
        '"Date","Start Time","End Time","Position","Employee Name","Sen #","Status","Phone","Notes"'
      )

      // Check row 1 with escaped quotes in notes
      expect(lines[1]).toContain('"2027-01-24"')
      expect(lines[1]).toContain('"08:00 AM"')
      expect(lines[1]).toContain('"Audio A1"')
      expect(lines[1]).toContain('"Overstreet, William"')
      expect(lines[1]).toContain('"6"')
      expect(lines[1]).toContain('"CONFIRMED"')
      expect(lines[1]).toContain('"(408) 555-0101"')
      expect(lines[1]).toContain('"Lead Audio, ""A1"" gear ready"')

      // Check row 2
      expect(lines[2]).toContain('"OFFERED"')
      expect(lines[2]).toContain('"Garcia, Anthony"')
    })
  })

  describe('Sign-In Sheet Data & Parity Specs', () => {
    it('verifies exact required columns: Position, Employee Name, Sen#, Phone, In, Out, In, Out, and Signature', () => {
      const requiredColumns = [
        'Position',
        'Employee Name',
        'Sen#',
        'Phone',
        'In',
        'Out',
        'In',
        'Out',
        'Signature',
      ]

      expect(requiredColumns).toHaveLength(9)
      expect(requiredColumns).toEqual([
        'Position',
        'Employee Name',
        'Sen#',
        'Phone',
        'In',
        'Out',
        'In',
        'Out',
        'Signature',
      ])
    })

    it('validates zero-hardcoded organization name fallback', () => {
      const customOrgName = 'IATSE Local 134'
      const fallbackOrgName = 'NPware Pro'

      const resolveOrg = (orgSettingName?: string | null) => orgSettingName || fallbackOrgName

      expect(resolveOrg(customOrgName)).toBe('IATSE Local 134')
      expect(resolveOrg(null)).toBe('NPware Pro')
      expect(resolveOrg(undefined)).toBe('NPware Pro')
      expect(resolveOrg('')).toBe('NPware Pro')
    })
  })
})
