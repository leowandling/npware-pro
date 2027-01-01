'use client'

import React from 'react'
import { ReportHeader } from '@/components/ReportHeader'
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

export function formatMoney(val: number): string {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function pctFormat(val: unknown): string {
  const n = Number(val || 0)
  if (!Number.isFinite(n) || n <= 0) return '0.0%'
  const p = n > 1 ? n : n * 100
  return `${p.toFixed(1)}%`
}

/* -------------------------------------------------------------------------- */
/* 1. TECH COVER SHEET (EMPLOYER COVER SHEET)                                */
/* -------------------------------------------------------------------------- */

export interface TechCoverSheetProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rateSheet?: RateSheetReportTemplateSource | null
  totals: PrintTotals
  className?: string
}

export function TechCoverSheetReport({
  org,
  show,
  employer,
  payrollCo,
  venue,
  rateSheet,
  totals,
  className = '',
}: TechCoverSheetProps) {
  const { certificationText, paymentInstruction } = resolveCoverSheetTexts({
    org,
    rateSheet,
  })
  const grandTotal =
    totals.gross + totals.flex + totals.ret + (totals.training || 0)

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'
  const orgName = org?.org_name || org?.local_code || 'Organization'

  return (
    <div
      className={`bg-white text-black p-6 font-sans text-xs max-w-[8.5in] mx-auto space-y-4 border border-slate-300 print:border-none print:p-0 ${className}`}
    >
      <ReportHeader
        org={org}
        title="EMPLOYER COVER SHEET"
        subtitle={show?.project_name || undefined}
      />

      {/* Metadata Box */}
      <table className="w-full border-collapse border border-black text-xs">
        <tbody>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1 w-28">
              SHOW:
            </td>
            <td className="border border-black px-2 py-1 font-semibold">
              {show?.project_name || '—'}
            </td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1 w-28">
              BEGIN DATE:
            </td>
            <td className="border border-black px-2 py-1 font-mono">
              {show?.start_date || '—'}
            </td>
          </tr>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              EMPLOYER:
            </td>
            <td className="border border-black px-2 py-1">{employerName}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              END DATE:
            </td>
            <td className="border border-black px-2 py-1 font-mono">
              {show?.end_date || show?.start_date || '—'}
            </td>
          </tr>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              VENUE:
            </td>
            <td className="border border-black px-2 py-1">{venueName}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              JOB #:
            </td>
            <td className="border border-black px-2 py-1 font-mono font-bold">
              {show?.job_number || '—'}
            </td>
          </tr>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              PAYROLL CO:
            </td>
            <td className="border border-black px-2 py-1">{payrollName}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              RATE SHEET:
            </td>
            <td className="border border-black px-2 py-1 font-semibold truncate max-w-xs">
              {rateSheet?.contract_name || rateSheet?.name || 'Standard Agreement'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Totals Table */}
      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-neutral-200">
            <th className="border border-black px-2 py-1 text-left font-bold uppercase">
              Description
            </th>
            <th className="border border-black px-2 py-1 text-right font-bold w-36 uppercase">
              Totals
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black">
          <tr>
            <td className="border border-black px-2 py-1 font-semibold">
              SUBTOTAL WAGES:
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono font-semibold">
              {formatMoney(totals.sub)}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1 font-semibold">
              VACATION PAY:
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono font-semibold">
              {formatMoney(totals.vac)}
            </td>
          </tr>
          <tr className="font-bold bg-neutral-50">
            <td className="border border-black px-2 py-1.5">GROSS WAGES:</td>
            <td className="border border-black px-2 py-1.5 text-right font-mono text-sm">
              {formatMoney(totals.gross)}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1">
              HEALTH PLAN:{' '}
              <span className="text-[10.5px] text-neutral-600 font-normal">
                (CONTRIBUTION — PAY HEALTH / FLEX PLAN DIRECT)
              </span>
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono">
              {formatMoney(totals.flex)}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1">
              401k PLAN:{' '}
              <span className="text-[10.5px] text-neutral-600 font-normal">
                (CONTRIBUTION — PAY 401k / RETIREMENT PLAN DIRECTLY)
              </span>
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono">
              {formatMoney(totals.ret)}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1">
              TRAINING FUND:{' '}
              <span className="text-[10.5px] text-neutral-600 font-normal">
                (CONTRIBUTION / DEDUCTION — Separate check to Training Fund)
              </span>
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono">
              {formatMoney(totals.training || 0)}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-1">
              UNION DUES:{' '}
              <span className="text-[10.5px] text-neutral-600 font-normal">
                (DEDUCTION FROM GROSS WAGES, Separate check to {orgName})
              </span>
            </td>
            <td className="border border-black px-2 py-1 text-right font-mono">
              {formatMoney(totals.dues)}
            </td>
          </tr>
          <tr className="font-black bg-neutral-100">
            <td className="border border-black px-2 py-2 text-xs uppercase tracking-wide">
              GRAND TOTAL:{' '}
              <span className="text-[10.5px] font-normal text-neutral-700">
                (GROSS WAGES + HEALTH PLAN + 401k + TRAINING FUND)
              </span>
            </td>
            <td className="border border-black px-2 py-2 text-right font-mono text-base font-black">
              {formatMoney(grandTotal)}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Certification Text */}
      <div className="border border-black/40 bg-neutral-50/50 p-2 text-[10.5px] text-justify leading-relaxed whitespace-pre-line text-neutral-800">
        {certificationText}
      </div>

      {/* Dual Signature Lines */}
      <div className="grid grid-cols-2 gap-8 pt-4 pb-2 font-bold text-xs">
        <div>
          <div className="border-b border-black pb-1 mb-1">
            X____________________________________ &nbsp; Date: _____________
          </div>
          <div className="text-[11px] font-semibold text-neutral-700">
            For {orgName}
          </div>
        </div>
        <div>
          <div className="border-b border-black pb-1 mb-1">
            X____________________________________ &nbsp; Date: _____________
          </div>
          <div className="text-[11px] font-semibold text-neutral-700">
            For {employerName}
          </div>
        </div>
      </div>

      {/* Payment Instruction */}
      {paymentInstruction && (
        <div className="border-2 border-dashed border-black p-2 text-[11px] text-neutral-900 bg-neutral-50">
          <div className="font-bold uppercase text-[10px] tracking-wider mb-0.5 text-neutral-700">
            Remittance &amp; Payment Instructions:
          </div>
          <p className="whitespace-pre-line leading-snug">{paymentInstruction}</p>
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* 2. TECH HOURS SHEET (TECH TIME REPORT)                                    */
/* -------------------------------------------------------------------------- */

export interface TechHoursSheetProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rateSheet?: RateSheetReportTemplateSource | null
  rows: PayrollReportRow[]
  stewardName?: string | null
  singleEmpId?: string | number | null
  employerMode?: boolean
  className?: string
  pageNumber?: number
  totalPages?: number
}

interface WorkerHourGroup {
  workerId: string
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

export function TechHoursSheetReport({
  org,
  show,
  employer,
  payrollCo,
  venue,
  rateSheet,
  rows,
  stewardName,
  singleEmpId,
  employerMode = false,
  className = '',
  pageNumber = 1,
  totalPages = 1,
}: TechHoursSheetProps) {
  const filtered = singleEmpId
    ? rows.filter((r) => String(r.employee_id) === String(singleEmpId))
    : rows

  const grouped: WorkerHourGroup[] = Array.from(
    filtered.reduce((acc, r) => {
      const k = String(r.employee_id || r.id)
      const cur = acc.get(k) || {
        workerId: k,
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
    }, new Map<string, WorkerHourGroup>()).values()
  ).sort((a, b) =>
    (a.w?.last_name || '').localeCompare(b.w?.last_name || '') ||
    (a.w?.first_name || '').localeCompare(b.w?.first_name || '')
  )

  const benefitSummaryPill = `Vac ${pctFormat(rateSheet?.vac_plan_rate)} • Flex ${pctFormat(rateSheet?.flex_plan_rate)} • 401k ${pctFormat(rateSheet?.ret_plan_rate)} • Dues ${pctFormat(rateSheet?.dues_rate)}${rateSheet?.training_fund_rate ? ` • TF ${pctFormat(rateSheet.training_fund_rate)}` : ''}`

  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'

  return (
    <div
      className={`bg-white text-black p-6 font-sans text-xs max-w-[8.5in] mx-auto space-y-4 border border-slate-300 print:border-none print:p-0 ${className}`}
    >
      {/* Top Header bar with Run date & Page count */}
      <div className="flex items-center justify-between border-b border-black pb-1 text-xs">
        <span className="font-bold uppercase tracking-wider text-neutral-800">
          Tech Time Report
        </span>
        <div className="flex items-center gap-4 text-neutral-600 font-mono text-[11px]">
          <span>Run Date: {new Date().toLocaleDateString('en-US')}</span>
          <span className="font-bold text-black">
            Page {pageNumber} of {totalPages}
          </span>
        </div>
      </div>

      <ReportHeader
        org={org}
        employerMode={employerMode}
        employer={employer}
        subtitle={show?.project_name || undefined}
      />

      {grouped.map((g, gIdx) => {
        const ssnDigits = String(
          g.w?.last4_ssn || g.w?.ssn_last4 || g.w?.ssn || ''
        ).replace(/\D/g, '')
        const maskedL4 = ssnDigits ? `***-**-${ssnDigits.slice(-4)}` : '—'
        const memberLabel = ((org as unknown as { member_label?: string })?.member_label || 'Employee').toUpperCase()

        // Group shifts by day
        const dayMap = new Map<string, PayrollReportRow[]>()
        g.shifts.forEach((s) => {
          const d = String(s.date_worked || 'Undated')
          const arr = dayMap.get(d) || []
          arr.push(s)
          dayMap.set(d, arr)
        })
        const sortedDays = Array.from(dayMap.keys()).sort()

        return (
          <section
            key={g.workerId || gIdx}
            className="border-2 border-black p-3 space-y-3 break-inside-avoid"
          >
            {/* Employee Metadata Header Bar */}
            <div className="bg-neutral-100 p-2 border border-black grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-neutral-600 block">{memberLabel}:</span>
                <span className="font-bold text-sm">
                  {g.w ? `${g.w.last_name}, ${g.w.first_name}` : 'Technician'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">L4 / ID:</span>
                <span className="font-mono font-bold text-xs">{maskedL4}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">JOB #:</span>
                <span className="font-mono font-bold text-xs">
                  {show?.job_number || '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">
                  STEWARD / MGR:
                </span>
                <span className="font-semibold text-xs">{stewardName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">EMPLOYER / VENDOR:</span>
                <span className="font-semibold truncate block">{employerName}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">PAYROLL CO:</span>
                <span className="font-semibold truncate block">{payrollName}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">VENUE:</span>
                <span className="font-semibold truncate block">{venueName}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-600 block">BENEFIT %:</span>
                <span className="font-mono text-[10px] text-neutral-800 block truncate">
                  {benefitSummaryPill}
                </span>
              </div>
            </div>

            {/* Daily Shift Blocks Table */}
            <table className="w-full border-collapse border border-black font-mono text-[11px]">
              <thead>
                <tr className="bg-neutral-200 text-left font-sans text-[10px] uppercase">
                  <th className="border border-black px-1.5 py-0.5 w-20">Date</th>
                  <th className="border border-black px-1.5 py-0.5 w-24">Start/End</th>
                  <th
                    className="border border-black px-1 py-0.5 text-center w-8"
                    title="Meals Count"
                  >
                    M
                  </th>
                  <th className="border border-black px-1.5 py-0.5">Assignment</th>
                  <th className="border border-black px-1.5 py-0.5 text-right w-16">
                    Rate
                  </th>
                  <th className="border border-black px-1 py-0.5 text-center w-10">
                    ST
                  </th>
                  <th className="border border-black px-1 py-0.5 text-center w-10">
                    OT
                  </th>
                  <th className="border border-black px-1 py-0.5 text-center w-10">
                    DT
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black">
                {sortedDays.map((dayKey) => {
                  const dayShifts = dayMap.get(dayKey) || []
                  let dayStH = 0
                  let dayOtH = 0
                  let dayDtH = 0
                  let daySub = 0

                  return (
                    <React.Fragment key={dayKey}>
                      {dayShifts.map((s, sIdx) => {
                        const startEnd = `${(s as unknown as Record<string, unknown>).start_time || '—'} - ${(s as unknown as Record<string, unknown>).end_time || '—'}`
                        const mealsVal =
                          (s as unknown as Record<string, unknown>).meals != null && String((s as unknown as Record<string, unknown>).meals) !== '' ? String((s as unknown as Record<string, unknown>).meals) : '-'
                        const mpNote =
                          Number(s.mp_hours || 0) > 0 ? ` (MP: ${s.mp_hours})` : ''
                        dayStH += Number(s.st_hours || 0)
                        dayOtH += Number(s.ot_hours || 0)
                        dayDtH += Number(s.dt_hours || 0)
                        daySub += Number(s.sub || 0)

                        return (
                          <tr key={sIdx}>
                            <td className="border border-black px-1.5 py-0.5 font-bold">
                              {s.date_worked}
                            </td>
                            <td className="border border-black px-1.5 py-0.5 text-[10px]">
                              {startEnd}
                            </td>
                            <td className="border border-black px-1 py-0.5 text-center">
                              {mealsVal}
                            </td>
                            <td className="border border-black px-1.5 py-0.5 font-sans font-medium">
                              {s.posTitle}
                              {mpNote}
                            </td>
                            <td className="border border-black px-1.5 py-0.5 text-right font-bold">
                              ${s.base.toFixed(2)}
                            </td>
                            <td className="border border-black px-1 py-0.5 text-center">
                              {s.st_hours || 0}
                            </td>
                            <td className="border border-black px-1 py-0.5 text-center">
                              {s.ot_hours || 0}
                            </td>
                            <td className="border border-black px-1 py-0.5 text-center">
                              {s.dt_hours || 0}
                            </td>
                          </tr>
                        )
                      })}
                      {/* Daily Subtotal Row */}
                      <tr className="bg-neutral-100 font-sans text-[10px] font-bold border-b border-black">
                        <td colSpan={5} className="border border-black px-2 py-0.5 text-neutral-800">
                          Daily Subtotal ({dayKey}): &nbsp;
                          <span className="font-mono font-normal">ST: {dayStH}h &middot; OT: {dayOtH}h &middot; DT: {dayDtH}h</span>
                        </td>
                        <td colSpan={3} className="border border-black px-2 py-0.5 text-right font-mono font-bold">
                          Day Pay: {formatMoney(daySub)}
                        </td>
                      </tr>
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>

            {/* Worker Summary Grid */}
            <table className="w-full border-collapse border border-black font-mono text-[11px] bg-neutral-50">
              <tbody>
                <tr>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold w-12">
                    ST:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {g.stH}h &nbsp; {formatMoney(g.stPay)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold w-12">
                    OT:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {g.otH}h &nbsp; {formatMoney(g.otPay)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold w-12">
                    DT:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {g.dtH}h &nbsp; {formatMoney(g.dtPay)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-black bg-neutral-200 w-16">
                    SubToT:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right font-bold bg-neutral-100">
                    {formatMoney(g.sub)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold">
                    Flex:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatMoney(g.flex)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold">
                    401k:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatMoney(g.ret)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold">
                    Dues:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatMoney(g.dues)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-sans font-bold">
                    T.F.:
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatMoney(g.training)}
                  </td>
                </tr>
                <tr className="bg-neutral-200 font-bold">
                  <td
                    colSpan={4}
                    className="border border-black px-2 py-1 text-right font-sans"
                  >
                    Vacation ({pctFormat(rateSheet?.vac_plan_rate)}):{' '}
                    <span className="font-mono">{formatMoney(g.vac)}</span>
                  </td>
                  <td
                    colSpan={2}
                    className="border border-black px-2 py-1 text-right font-sans font-black uppercase text-xs"
                  >
                    GROSS WAGES:
                  </td>
                  <td
                    colSpan={2}
                    className="border border-black px-2 py-1 text-right font-mono font-black text-sm bg-neutral-300"
                  >
                    {formatMoney(g.gross)}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* 3. TECH BENEFITS INVOICE (EMPLOYER CONTRIBUTION WORK SHEET)               */
/* -------------------------------------------------------------------------- */

export interface TechBenefitsInvoiceProps {
  org?: OrgPrintInfo | null
  show?: ShowPrintInfo | null
  employer?: EmployerPrintInfo | null
  payrollCo?: EmployerPrintInfo | null
  venue?: VenuePrintInfo | null
  rows: PayrollReportRow[]
  totals: PrintTotals
  fmtSsn?: (w?: WorkerPrintInfo | null) => string
  className?: string
}

export function TechBenefitsInvoiceReport({
  org,
  show,
  employer,
  payrollCo,
  venue,
  rows,
  totals,
  fmtSsn,
  className = '',
}: TechBenefitsInvoiceProps) {
  const employerName = employer?.company_name || employer?.legal_name || '—'
  const payrollName = payrollCo?.company_name || payrollCo?.legal_name || employerName
  const venueName = venue?.venue_name || venue?.name || '—'

  return (
    <div
      className={`bg-white text-black p-6 font-sans text-xs max-w-[8.5in] mx-auto space-y-4 border border-slate-300 print:border-none print:p-0 ${className}`}
    >
      <ReportHeader
        org={org}
        title="EMPLOYER CONTRIBUTION WORK SHEET"
        subtitle={show?.project_name ? `Project: ${show.project_name}` : undefined}
      />

      {/* Header Metadata Box */}
      <table className="w-full border-collapse border border-black text-xs">
        <tbody>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1 w-24">
              COMPANY:
            </td>
            <td className="border border-black px-2 py-1 font-semibold">{employerName}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1 w-24">
              BEGIN:
            </td>
            <td className="border border-black px-2 py-1 font-mono">{show?.start_date || '—'}</td>
          </tr>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              PROJECT:
            </td>
            <td className="border border-black px-2 py-1">{show?.project_name || '—'}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              VENUE:
            </td>
            <td className="border border-black px-2 py-1">{venueName}</td>
          </tr>
          <tr>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              PAYROLL:
            </td>
            <td className="border border-black px-2 py-1">{payrollName}</td>
            <td className="border border-black bg-neutral-100 font-bold px-2 py-1">
              JOB #:
            </td>
            <td className="border border-black px-2 py-1 font-mono font-bold">
              {show?.job_number || '—'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Tabular Rows */}
      <table className="w-full border-collapse border border-black font-mono text-[10px]">
        <thead>
          <tr className="bg-neutral-200 font-sans font-bold text-center">
            <th className="border border-black px-1 py-1 w-6">#</th>
            <th className="border border-black px-1 py-1 text-left w-24">Project</th>
            <th className="border border-black px-1 py-1 w-20">SS-NUM</th>
            <th className="border border-black px-1 py-1 text-left">Employee</th>
            <th className="border border-black px-1 py-1 text-right w-14">SubTotal</th>
            <th className="border border-black px-1 py-1 text-right w-12">Vac</th>
            <th className="border border-black px-1 py-1 text-right w-14">Gross</th>
            <th className="border border-black px-1 py-1 text-right w-12">Flex</th>
            <th className="border border-black px-1 py-1 text-right w-12">401k</th>
            <th className="border border-black px-1 py-1 text-right w-12">TF</th>
            <th className="border border-black px-1 py-1 text-right w-12">Dues</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black">
          {rows.map((r, i) => {
            const formattedSsn = fmtSsn
              ? fmtSsn(r.w)
              : r.w?.last4_ssn
                ? `***-**-${r.w.last4_ssn}`
                : '—'
            const empName = r.w ? `${r.w.last_name}, ${r.w.first_name}` : 'Technician'

            return (
              <tr key={r.id || i} className={i % 2 === 1 ? 'bg-neutral-50' : 'bg-white'}>
                <td className="border border-black px-1 py-0.5 text-center">{i + 1}</td>
                <td className="border border-black px-1 py-0.5 truncate max-w-[6rem]">
                  {show?.project_name || '—'}
                </td>
                <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">
                  {formattedSsn}
                </td>
                <td className="border border-black px-1 py-0.5 font-sans font-semibold truncate max-w-[8rem]">
                  {empName}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.sub)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.vac)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right font-bold">
                  {formatMoney(r.gross)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.flex)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.ret)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.training || 0)}
                </td>
                <td className="border border-black px-1 py-0.5 text-right">
                  {formatMoney(r.dues)}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="bg-neutral-200 font-bold border-t-2 border-black">
            <td colSpan={4} className="border border-black px-2 py-1 text-right font-sans">
              GRAND TOTALS:
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.sub)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.vac)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono font-black text-black">
              {formatMoney(totals.gross)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.flex)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.ret)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.training || 0)}
            </td>
            <td className="border border-black px-1 py-1 text-right font-mono">
              {formatMoney(totals.dues)}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Totals Summary Footer Box */}
      <div className="border-2 border-black p-3 bg-neutral-50 space-y-2">
        <div className="font-bold text-xs uppercase tracking-wider border-b border-black pb-1">
          Contribution Grand Totals Summary (GT)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
          <div>
            <span className="text-[10px] text-neutral-600 block">Calc.SubT GT:</span>
            <span className="font-bold">{formatMoney(totals.sub)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">Vacation GT:</span>
            <span className="font-bold">{formatMoney(totals.vac)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">Gross GT:</span>
            <span className="font-black text-sm text-black">
              {formatMoney(totals.gross)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">Flex GT:</span>
            <span className="font-bold">{formatMoney(totals.flex)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">401k GT:</span>
            <span className="font-bold">{formatMoney(totals.ret)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">T.F. GT:</span>
            <span className="font-bold">{formatMoney(totals.training || 0)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-600 block">Dues GT:</span>
            <span className="font-bold">{formatMoney(totals.dues)}</span>
          </div>
          <div className="bg-neutral-200 p-1 border border-black">
            <span className="text-[9px] text-neutral-700 block font-sans uppercase font-bold">
              Total Fringes &amp; Remit:
            </span>
            <span className="font-black text-xs">
              {formatMoney(
                totals.flex + totals.ret + (totals.training || 0) + totals.dues
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
