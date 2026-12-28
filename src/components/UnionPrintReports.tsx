'use client'

import {
  resolveCoverSheetTexts,
  type OrgReportTemplateSource,
  type RateSheetReportTemplateSource,
} from '@/lib/reportTemplates'

export interface OrgPrintInfo extends OrgReportTemplateSource {
  logo_url?: string | null
  badge_monogram?: string | null
  local_code?: string | null
  org_name?: string | null
  office_address?: string | null
  officer_title?: string | null
  officer_name?: string | null
  office_phone?: string | null
}

export interface EmployerPrintInfo {
  company_name?: string | null
  legal_name?: string | null
  address?: string | null
  phone?: string | null
}

export interface ShowPrintInfo {
  project_name?: string | null
  start_date?: string | null
  end_date?: string | null
  emp_job_number?: string | null
  vendor_job_number?: string | null
  job_number?: string | null
  pay_start_1?: string | null
  pay_end_1?: string | null
  pay_start_2?: string | null
  pay_end_2?: string | null
  event_id_p1?: string | null
  event_id_p2?: string | null
}

export interface VenuePrintInfo {
  venue_name?: string | null
  name?: string | null
}

export interface PrintTotals {
  sub: number
  vac: number
  gross: number
  flex: number
  ret: number
  training?: number
  dues: number
}

export interface WorkerPrintInfo {
  id?: string | number
  first_name?: string | null
  last_name?: string | null
  last4_ssn?: string | null
  ssn_last4?: string | null
  ssn?: string | null
  sen_number?: number | string | null
  mobile_phone?: string | null
  phone?: string | null
  home_phone?: string | null
}

export interface PayrollReportRow {
  id?: string | number
  employee_id?: string | number | null
  w?: WorkerPrintInfo | null
  date_worked?: string | null
  posTitle?: string
  mp_hours?: number | string | null
  base: number
  st_hours?: number | string | null
  ot_hours?: number | string | null
  dt_hours?: number | string | null
  sub: number
  vac: number
  gross: number
  flex: number
  ret: number
  training?: number
  dues: number
}

export interface RosterPrintRow {
  w?: WorkerPrintInfo | null
  date?: string | null
  startTime?: string | null
  posTitle?: string | null
  notes?: string | null
}

interface ContributionEmpSummary {
  w?: WorkerPrintInfo | null
  sub: number
  vac: number
  gross: number
  flex: number
  ret: number
  training: number
  dues: number
}

interface TechTearOffGroup {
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
  dues: number
}

export interface UnionHeaderProps {
  org?: OrgPrintInfo | null
  title?: string | null
  subtitle?: string | null
  employerMode?: boolean
  employer?: EmployerPrintInfo | null
}

export function UnionHeader({ org, title, subtitle, employerMode = false, employer }: UnionHeaderProps) {
  if (employerMode && employer) {
    return (
      <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-2 text-black">
        <div className="w-16 text-center font-black text-xs border border-black p-1">{(employer.company_name || employer.legal_name || 'EMP').slice(0, 6)}</div>
        <div className="text-center flex-1 px-2">
          <div className="text-base font-extrabold uppercase">{employer.company_name || employer.legal_name} {employer.address || ''}</div>
          <div className="text-[11px] font-bold">Office: {employer.phone || org?.office_phone || ''}</div>
          <div className="text-xs font-extrabold mt-0.5">All Rates include Workers Compensation, Payroll Taxes and Benefits</div>
        </div>
        <div className="w-16 text-center font-black text-xs border border-black p-1">{(employer.company_name || employer.legal_name || 'EMP').slice(0, 6)}</div>
      </div>
    )
  }
  return (
    <div className="flex items-center justify-between pb-1.5 mb-1.5 text-black">
      <div className="w-16 h-16 flex items-center justify-center shrink-0">
        {org?.logo_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={org.logo_url} alt="Logo" className="max-h-16 max-w-16 object-contain" />
        ) : <div className="h-14 w-14 rounded-full border-2 border-black flex items-center justify-center font-black text-sm">{org?.badge_monogram || org?.local_code || 'NP'}</div>}
      </div>
      <div className="text-center flex-1 px-2">
        <div className="text-2xl font-serif font-bold tracking-wide">{org?.org_name || 'UNION LOCAL'}</div>
        {org?.office_address && <div className="text-[11px] font-serif">{org.office_address}</div>}
        {(org?.officer_name || org?.office_phone) && (
          <div className="text-[11px] font-serif font-bold mt-0.5">
            {org?.officer_name ? `${org?.officer_title || 'Business Agent'}: ${org.officer_name}` : ''}
            {org?.officer_name && org?.office_phone ? '  •  ' : ''}
            {org?.office_phone ? `Office: ${org.office_phone}` : ''}
          </div>
        )}
        {title && <div className="text-sm font-serif font-extrabold uppercase mt-1">{title}</div>}
        {subtitle && <div className="text-sm font-serif font-bold">{subtitle}</div>}
      </div>
      <div className="w-16 h-16 flex items-center justify-center shrink-0">
        {org?.logo_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={org.logo_url} alt="Logo" className="max-h-16 max-w-16 object-contain" />
        ) : <div className="h-14 w-14 rounded-full border-2 border-black flex items-center justify-center font-black text-sm">{org?.badge_monogram || org?.local_code || 'NP'}</div>}
      </div>
    </div>
  )
}

export interface CoverSheetPrintProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rateSheet?: RateSheetReportTemplateSource | null
  totals: PrintTotals
}

export function CoverSheetPrint({
  org,
  show,
  employer,
  payrollCo,
  venue,
  rateSheet,
  totals,
}: CoverSheetPrintProps) {
  const money = (n: number) =>
    `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const grandTotal = totals.gross + totals.flex + totals.ret + Number(totals.training || 0)
  const localLabel = org?.local_code || org?.org_name || 'Local'
  const vendorJobNo = show?.vendor_job_number || show?.emp_job_number || ''
  const hasPayroll1 = Boolean(show?.pay_start_1 || show?.pay_end_1 || show?.event_id_p1)
  const hasPayroll2 = Boolean(show?.pay_start_2 || show?.pay_end_2 || show?.event_id_p2)

  const { certificationText, paymentInstruction } = resolveCoverSheetTexts({
    org,
    rateSheet,
  })
  const certificationParagraphs = certificationText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

  return (
    <div className="bg-white text-black p-6 font-serif text-[12px] leading-snug max-w-[8.5in] mx-auto">
      <UnionHeader org={org} title="EMPLOYER COVER SHEET" subtitle={show?.project_name} />
      <div className="grid grid-cols-2 gap-y-1.5 text-[13px] my-3">
        <div><strong>Presented By:</strong> &nbsp;{employer?.company_name || employer?.legal_name || '—'}</div>
        <div className="text-right"><strong>Begin Date:</strong> &nbsp;{show?.start_date || '—'}</div>
        <div><strong>Venue:</strong> &nbsp;{venue?.venue_name || venue?.name || '—'}</div>
        <div className="text-right"><strong>End Date:</strong> &nbsp;{show?.end_date || show?.start_date || '—'}</div>
        <div><strong>Vendor Job Number:</strong> &nbsp;{vendorJobNo || '—'}</div>
        <div className="text-right"><strong>Payroll Company:</strong> &nbsp;{payrollCo?.company_name || payrollCo?.legal_name || employer?.company_name || employer?.legal_name || '—'}</div>
        <div><strong>Job Number {org?.local_code || ''}:</strong> &nbsp;{show?.job_number || '—'}</div>
        <div className="text-right">
          {rateSheet?.contract_name || rateSheet?.name ? (
            <><strong>Rate Sheet:</strong> &nbsp;{rateSheet.contract_name || rateSheet.name}</>
          ) : null}
        </div>
        {(hasPayroll1 || hasPayroll2) && (
          <div className="col-span-2 mt-1 grid grid-cols-2 gap-3 border border-black bg-gray-50 px-2.5 py-1.5 text-[11.5px]">
            <div>
              <strong>Payroll 1:</strong>{' '}
              {show?.pay_start_1 || show?.pay_end_1
                ? `${show?.pay_start_1 || '—'} to ${show?.pay_end_1 || '—'}`
                : '—'}
              {show?.event_id_p1 ? (
                <span className="ml-2 font-mono text-[10.5px]">(Event ID: {show.event_id_p1})</span>
              ) : null}
            </div>
            <div className="text-right">
              <strong>Payroll 2:</strong>{' '}
              {show?.pay_start_2 || show?.pay_end_2
                ? `${show?.pay_start_2 || '—'} to ${show?.pay_end_2 || '—'}`
                : '—'}
              {show?.event_id_p2 ? (
                <span className="ml-2 font-mono text-[10.5px]">(Event ID: {show.event_id_p2})</span>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <table className="w-full border-collapse border border-black text-[12px] my-2">
        <thead><tr className="bg-gray-100"><th className="border border-black p-1.5 text-left">Description</th><th className="border border-black p-1.5 text-right w-32">Totals</th></tr></thead>
        <tbody>
          <tr><td className="border border-black px-2 py-1">SUBTOTAL WAGES:</td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.sub)}</td></tr>
          <tr><td className="border border-black px-2 py-1">VACATION PAY:</td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.vac)}</td></tr>
          <tr className="font-bold"><td className="border border-black px-2 py-1">GROSS WAGES:</td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.gross)}</td></tr>
          <tr><td className="border border-black px-2 py-1">HEALTH PLAN: &nbsp;<span className="text-[11px]">(CONTRIBUTION — PAY HEALTH / FLEX PLAN DIRECT)</span></td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.flex)}</td></tr>
          <tr><td className="border border-black px-2 py-1">401k PLAN: &nbsp;<span className="text-[11px]">(CONTRIBUTION — PAY 401k / RETIREMENT PLAN DIRECTLY)</span></td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.ret)}</td></tr>
          <tr><td className="border border-black px-2 py-1">TRAINING FUND: &nbsp;<span className="text-[11px]">(CONTRIBUTION / DEDUCTION — Separate check to Training Fund)</span></td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.training || 0)}</td></tr>
          <tr><td className="border border-black px-2 py-1">UNION DUES: &nbsp;<span className="text-[11px]">(DEDUCTION FROM GROSS WAGES, Separate check to {localLabel})</span></td><td className="border border-black px-2 py-1 text-right font-mono">{money(totals.dues)}</td></tr>
          <tr className="font-bold bg-gray-100"><td className="border border-black px-2 py-1.5">GRAND TOTAL: &nbsp;<span className="text-[11px] font-normal">(GROSS WAGES + HEALTH PLAN + 401k + TRAINING FUND)</span></td><td className="border border-black px-2 py-1.5 text-right font-mono">{money(grandTotal)}</td></tr>
        </tbody>
      </table>
      <div className="mt-2 space-y-1.5 text-[10.5px] text-justify">
        {certificationParagraphs.map((para, idx) => (
          <p key={idx} className="whitespace-pre-line">{para}</p>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-8 mt-6 font-bold text-[12px]">
        <div>X______________________________ Date________<div className="pl-4 text-[11px]">For {org?.org_name || 'Union Local'}</div></div>
        <div>X______________________________ Date________<div className="pl-4 text-[11px]">For {employer?.company_name || employer?.legal_name || 'Employer'}</div></div>
      </div>
      <div className="mt-4 border-4 border-double border-black p-2.5 text-[10.5px]">
        <div className="text-center font-bold underline mb-1">PAYMENT INSTRUCTION</div>
        <div className="whitespace-pre-line">{paymentInstruction}</div>
      </div>
    </div>
  )
}
export interface ContributionSheetPrintProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rows: PayrollReportRow[]
  totals: PrintTotals
  fmtSsn: (w?: WorkerPrintInfo | null) => string
}

export function ContributionSheetPrint({ org, show, employer, payrollCo, venue, rows, totals, fmtSsn }: ContributionSheetPrintProps) {
  const money = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const byEmp = Array.from(rows.reduce((m, r) => {
    const k = String(r.employee_id || r.id)
    const cur = m.get(k) || { w: r.w, sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, training: 0, dues: 0 }
    cur.sub += r.sub; cur.vac += r.vac; cur.gross += r.gross; cur.flex += r.flex; cur.ret += r.ret; cur.training += Number(r.training || 0); cur.dues += r.dues
    m.set(k, cur); return m
  }, new Map<string, ContributionEmpSummary>()).values()).sort((a, b) => (a.w?.last_name || '').localeCompare(b.w?.last_name || ''))
  return (
    <div className="bg-white text-black p-5 font-serif text-[11px] max-w-[8.5in] mx-auto">
      <UnionHeader org={org} />
      <div className="flex justify-between items-center border-b-2 border-black pb-1 mb-1.5">
        <span className="font-bold text-sm uppercase">EMPLOYER CONTRIBUTION WORK SHEET</span>
        <span className="border border-black px-2 py-0.5 font-sans"><strong>Payroll:</strong> {payrollCo?.legal_name || payrollCo?.company_name || employer?.legal_name || employer?.company_name || '—'}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 border border-black p-1.5 mb-2">
        <div><strong>Company:</strong> {employer?.legal_name || employer?.company_name || '—'}</div><div><strong>Project:</strong> {show?.project_name}</div><div><strong>Begin:</strong> {show?.start_date || '—'}</div>
        <div><strong>Venue:</strong> {venue?.venue_name || venue?.name || '—'}</div><div><strong>Job #:</strong> {show?.job_number || ''}</div><div><strong>End:</strong> {show?.end_date || show?.start_date || '—'}</div>
      </div>
      <table className="w-full border-collapse border border-black text-[10.5px]">
        <thead><tr className="bg-gray-100"><th className="border border-black p-1">#</th><th className="border border-black p-1 text-left">Project</th><th className="border border-black p-1">SS-NUM</th><th className="border border-black p-1 text-left">Employee</th><th className="border border-black p-1 text-right">SubTotal</th><th className="border border-black p-1 text-right">Vac</th><th className="border border-black p-1 text-right">Gross</th><th className="border border-black p-1 text-right">Flex</th><th className="border border-black p-1 text-right">401k</th><th className="border border-black p-1 text-right">TF</th><th className="border border-black p-1 text-right">Dues</th></tr></thead>
        <tbody>{byEmp.map((r, i) => (<tr key={i}><td className="border border-black p-1 text-center">{i + 1}</td><td className="border border-black p-1">{show?.project_name}</td><td className="border border-black p-1 text-center font-mono">{fmtSsn(r.w)}</td><td className="border border-black p-1 font-bold">{r.w ? `${r.w.last_name} ${r.w.first_name}` : 'Tech'}</td><td className="border border-black p-1 text-right font-mono">{money(r.sub)}</td><td className="border border-black p-1 text-right font-mono">{money(r.vac)}</td><td className="border border-black p-1 text-right font-mono">{money(r.gross)}</td><td className="border border-black p-1 text-right font-mono">{money(r.flex)}</td><td className="border border-black p-1 text-right font-mono">{money(r.ret)}</td><td className="border border-black p-1 text-right font-mono">{money(r.training)}</td><td className="border border-black p-1 text-right font-mono">{money(r.dues)}</td></tr>))}</tbody>
      </table>
      <table className="w-full border-collapse border-2 border-black text-center font-mono text-[11px] mt-3">
        <thead><tr className="bg-gray-100 font-serif"><th className="border border-black py-1">Calc.SubT GT</th><th className="border border-black py-1">Vacation GT</th><th className="border border-black py-1">Gross GT</th><th className="border border-black py-1">Flex GT</th><th className="border border-black py-1">401k GT</th><th className="border border-black py-1">T.F. GT</th><th className="border border-black py-1">Dues GT</th></tr></thead>
        <tbody><tr className="font-bold"><td className="border border-black py-1">${money(totals.sub)}</td><td className="border border-black py-1">${money(totals.vac)}</td><td className="border border-black py-1">${money(totals.gross)}</td><td className="border border-black py-1">${money(totals.flex)}</td><td className="border border-black py-1">${money(totals.ret)}</td><td className="border border-black py-1">${money(totals.training || 0)}</td><td className="border border-black py-1">${money(totals.dues)}</td></tr></tbody>
      </table>
    </div>
  )
}
export interface TechTearOffsPrintProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rows: PayrollReportRow[]
  singleEmpId?: string | number | null
  employerMode?: boolean
}

export function TechTearOffsPrint({ org, show, employer, payrollCo, venue, rows, singleEmpId, employerMode = false }: TechTearOffsPrintProps) {
  const money = (n: number) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const grouped = Array.from(rows.filter((r) => !singleEmpId || String(r.employee_id) === String(singleEmpId)).reduce((m, r) => {
    const k = String(r.employee_id || r.id)
    const cur = m.get(k) || { w: r.w, shifts: [], stH: 0, stPay: 0, otH: 0, otPay: 0, dtH: 0, dtPay: 0, sub: 0, vac: 0, gross: 0, flex: 0, ret: 0, dues: 0 }
    cur.shifts.push(r); cur.stH += Number(r.st_hours || 0); cur.stPay += Number(r.st_hours || 0) * r.base
    cur.otH += Number(r.ot_hours || 0); cur.otPay += Number(r.ot_hours || 0) * r.base * 1.5
    cur.dtH += Number(r.dt_hours || 0); cur.dtPay += Number(r.dt_hours || 0) * r.base * 2
    cur.sub += r.sub; cur.vac += r.vac; cur.gross += r.gross; cur.flex += r.flex; cur.ret += r.ret; cur.dues += r.dues
    m.set(k, cur); return m
  }, new Map<string, TechTearOffGroup>()).values()).sort((a, b) => (a.w?.last_name || '').localeCompare(b.w?.last_name || ''))
  return (
    <div className="bg-white text-black p-5 font-sans text-[11px] max-w-[8.5in] mx-auto space-y-4">
      <div className="flex justify-between text-xs font-bold"><span>Tech Time Report</span><span>{new Date().toLocaleDateString()}</span></div>
      <UnionHeader org={org} employerMode={employerMode} employer={employer} />
      {grouped.map((g, idx) => (
        <div key={idx} className="border-b-2 border-black pb-3 break-inside-avoid">
          <div className="flex justify-between font-bold text-xs"><span>{g.w ? `${g.w.last_name} ${g.w.first_name}` : 'Tech'} <span className="font-mono ml-2">{String(g.w?.last4_ssn || g.w?.ssn_last4 || g.w?.ssn || '').replace(/\D/g, '').slice(-4)}</span></span><span>Job# {show?.job_number || ''}</span><span>Payroll: {payrollCo?.legal_name || payrollCo?.company_name || employer?.legal_name || employer?.company_name || '—'}</span></div>
          <div className="flex justify-between text-[10.5px] mb-1"><span className="font-bold">{show?.project_name}</span><span>Venue: {venue?.venue_name || venue?.name || '—'}</span><span>Vendor: {employer?.legal_name || employer?.company_name || '—'}</span></div>
          {g.shifts.map((s, sIdx) => (
            <div key={sIdx} className="grid grid-cols-12 border border-black text-[10px] mb-1 font-mono">
              <div className="col-span-3 border-r border-black px-1 py-0.5">Date: <strong>{s.date_worked}</strong></div>
              <div className="col-span-5 border-r border-black px-1 py-0.5 font-sans font-semibold truncate">{s.posTitle} {Number(s.mp_hours || 0) > 0 ? `(MP ${s.mp_hours})` : ''}</div>
              <div className="col-span-2 border-r border-black px-1 py-0.5 text-right">RATE: <strong>${s.base.toFixed(2)}</strong></div>
              <div className="col-span-2 px-1 py-0.5 text-center">ST <strong>{s.st_hours || 0}</strong> OT <strong>{s.ot_hours || 0}</strong> DT <strong>{s.dt_hours || 0}</strong></div>
            </div>
          ))}
          <table className="w-full border-collapse border border-black font-mono text-[10.5px] mt-0.5">
            <tbody>
              <tr><td className="border border-black px-1 py-0.5 font-sans font-bold">ST</td><td className="border border-black px-1 py-0.5 text-center">{g.stH}</td><td className="border border-black px-1 py-0.5 text-right">{money(g.stPay)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">OT</td><td className="border border-black px-1 py-0.5 text-center">{g.otH}</td><td className="border border-black px-1 py-0.5 text-right">{money(g.otPay)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">DT</td><td className="border border-black px-1 py-0.5 text-center">{g.dtH}</td><td className="border border-black px-1 py-0.5 text-right">{money(g.dtPay)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">SubToT</td><td className="border border-black px-1 py-0.5 text-right font-bold">{money(g.sub)}</td></tr>
              <tr><td className="border border-black px-1 py-0.5 font-sans font-bold">Flex</td><td colSpan={2} className="border border-black px-1 py-0.5 text-right">{money(g.flex)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">401k</td><td colSpan={2} className="border border-black px-1 py-0.5 text-right">{money(g.ret)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">Dues</td><td className="border border-black px-1 py-0.5 text-right">{money(g.dues)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">Vac {money(g.vac)}</td><td className="border border-black px-1 py-0.5 font-sans font-bold">Gross</td><td className="border border-black px-1 py-0.5 text-right font-bold">{money(g.gross)}</td></tr>
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
export interface SignInSheetPrintProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  venue?: VenuePrintInfo | null
  rosterRows: RosterPrintRow[]
  sortMode?: string
}

export function SignInSheetPrint({ org, show, venue, rosterRows, sortMode = 'NAME' }: SignInSheetPrintProps) {
  const sorted = [...rosterRows].sort((a, b) => sortMode === 'TIME'
    ? String(a.startTime || '').localeCompare(String(b.startTime || '')) || (a.w?.last_name || '').localeCompare(b.w?.last_name || '')
    : (a.w?.last_name || '').localeCompare(b.w?.last_name || '') || String(a.date || '').localeCompare(String(b.date || '')))
  return (
    <div className="bg-white text-black p-5 font-sans text-[11px] max-w-[8.5in] mx-auto">
      <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-2">
        <div className="flex items-center gap-3">
          {org?.logo_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={org.logo_url} alt="Logo" className="h-12 w-12 object-contain" />
          ) : <div className="h-11 w-11 rounded-full border-2 border-black flex items-center justify-center font-black">{org?.badge_monogram || org?.local_code || 'NP'}</div>}
          <div>
            <div className="text-lg font-bold">Sign In Sheet <span className="font-normal text-sm ml-2">Job:</span> <span className="border border-gray-400 px-2 py-0.5">{show?.project_name}</span></div>
            <div className="text-xs mt-1"><span className="border border-gray-400 px-2 py-0.5">{venue?.venue_name || venue?.name || 'Venue'}</span> <span className="ml-3">Job #: <strong>{show?.job_number || ''}</strong></span></div>
          </div>
        </div>
        <div className="text-right text-xs">Date: <strong className="border border-gray-400 px-2 py-0.5">{show?.start_date || ''}</strong></div>
      </div>
      <table className="w-full border-collapse text-[10.5px]">
        <thead><tr className="border-b-2 border-black text-left"><th className="py-1 w-10">L4</th><th className="py-1">Technician</th><th className="py-1">Date</th><th className="py-1">Assignment</th><th className="py-1">Job Notes</th><th className="py-1">StartTime</th><th className="py-1 text-center">End-Time</th><th className="py-1 text-center">S</th><th className="py-1 text-center">O</th><th className="py-1 text-center">DT</th><th className="py-1 text-center">M#</th><th className="py-1 text-center">MP</th><th className="py-1 text-center">Sen#</th><th className="py-1 w-28">Sign-In Here</th></tr></thead>
        <tbody className="divide-y divide-gray-300">
          {sorted.map((r, i) => (
            <tr key={i}>
              <td className="py-1 font-mono text-[9px] text-gray-600">{String(r.w?.last4_ssn || r.w?.ssn_last4 || r.w?.ssn || '').replace(/\D/g, '').slice(-4)}</td>
              <td className="py-1 font-bold">{r.w ? `${r.w.last_name} ${r.w.first_name}` : 'OPEN'}</td>
              <td className="py-1 font-mono">{r.date}</td><td className="py-1">{r.posTitle}</td><td className="py-1 text-gray-700">{r.notes || ''}</td><td className="py-1 font-bold">{r.startTime}</td>
              <td className="py-1"><div className="h-5 w-14 border-2 border-black mx-auto" /></td>
              <td className="py-1"><div className="h-5 w-6 border-2 border-black mx-auto" /></td><td className="py-1"><div className="h-5 w-6 border-2 border-black mx-auto" /></td><td className="py-1"><div className="h-5 w-6 border-2 border-black mx-auto" /></td><td className="py-1"><div className="h-5 w-6 border-2 border-black mx-auto" /></td><td className="py-1"><div className="h-5 w-6 border-2 border-black mx-auto" /></td>
              <td className="py-1 text-center font-mono text-[9px]"><span className="border border-gray-500 px-1">{r.w?.sen_number ?? ''}</span></td>
              <td className="py-1"><div className="border-b border-black h-4 w-24" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export interface DeptHeadSheetPrintProps {
  show?: ShowPrintInfo | null
  venue?: VenuePrintInfo | null
  rosterRows: RosterPrintRow[]
}

export function DeptHeadSheetPrint({ show, venue, rosterRows }: DeptHeadSheetPrintProps) {
  const sorted = [...rosterRows].sort((a, b) => String(a.posTitle || '').localeCompare(String(b.posTitle || '')) || String(a.notes || '').localeCompare(String(b.notes || '')) || (Number(a.w?.sen_number ?? 99999) - Number(b.w?.sen_number ?? 99999)))
  return (
    <div className="bg-white text-black p-5 font-sans text-[11px] max-w-[8.5in] mx-auto">
      <div className="flex justify-between items-center border-b-2 border-black pb-2 mb-2">
        <div>
          <div className="text-base font-bold text-slate-800">Dept Head Sheet <span className="text-black font-normal ml-2">Job:</span> <strong className="border border-gray-400 px-2 py-0.5">{show?.project_name}</strong></div>
          <div className="text-xs mt-1"><span className="border border-gray-400 px-2 py-0.5">{venue?.venue_name || venue?.name || ''}</span> <span className="ml-2">Job #: <strong>{show?.job_number || ''}</strong></span></div>
        </div>
        <div className="text-xs">Date: <strong className="border border-gray-400 px-2 py-0.5">{show?.start_date || ''}</strong></div>
      </div>
      <table className="w-full border-collapse text-[11px]">
        <thead><tr className="border-b-2 border-black text-left"><th className="py-1 w-12">L4</th><th className="py-1">Employee</th><th className="py-1">Assignment</th><th className="py-1">StartTime</th><th className="py-1 text-center">Seniority #</th><th className="py-1">Phone #</th><th className="py-1">Job Notes</th></tr></thead>
        <tbody className="divide-y divide-gray-300">
          {sorted.map((r, i) => (
            <tr key={i}>
              <td className="py-1 font-mono text-gray-600">{String(r.w?.last4_ssn || r.w?.ssn_last4 || r.w?.ssn || '').replace(/\D/g, '').slice(-4)}</td>
              <td className="py-1 font-semibold">{r.w ? `${r.w.last_name} ${r.w.first_name}` : 'OPEN'}</td>
              <td className="py-1">{r.posTitle}</td><td className="py-1">{r.startTime}</td>
              <td className="py-1 text-center font-mono">{r.w?.sen_number ?? ''}</td>
              <td className="py-1 font-mono">{r.w?.mobile_phone || r.w?.phone || r.w?.home_phone || ''}</td>
              <td className="py-1"><span className="inline-block min-w-[110px] border border-gray-400 bg-gray-50 px-1.5 py-0.5">{r.notes || '\u00A0'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}