'use client'

import React from 'react'
import type { OrgReportTemplateSource } from '@/lib/reportTemplates'

export interface EmployerHeaderInfo {
  company_name?: string | null
  legal_name?: string | null
  address?: string | null
  phone?: string | null
}

export interface ReportHeaderProps {
  org?: (OrgReportTemplateSource & {
    badge_monogram?: string | null
    logo_url?: string | null
  }) | null
  title?: string | null
  subtitle?: string | null
  employerMode?: boolean
  employer?: EmployerHeaderInfo | null
  className?: string
  /** Custom terminology override (e.g. 'Manager' vs 'Steward') */
  terminologyLabel?: string | null
}

/**
 * Shared ReportHeader component pulling dynamically from org_settings.
 * Respects multi-tenant rules: ZERO hardcoded union names, addresses, or officer contacts.
 */
export function ReportHeader({
  org,
  title,
  subtitle,
  employerMode = false,
  employer,
  className = '',
}: ReportHeaderProps) {
  if (employerMode && employer) {
    const empName = employer.company_name || employer.legal_name || 'EMPLOYER'
    return (
      <header
        className={`flex items-center justify-between border-b-2 border-black pb-2 mb-2 text-black ${className}`}
      >
        <div className="w-16 text-center font-black text-xs border border-black p-1 shrink-0">
          {empName.slice(0, 6)}
        </div>
        <div className="text-center flex-1 px-3">
          <div className="text-base font-extrabold uppercase">
            {empName} {employer.address ? `• ${employer.address}` : ''}
          </div>
          {(employer.phone || org?.office_phone) && (
            <div className="text-[11px] font-bold">
              Office: {employer.phone || org?.office_phone}
            </div>
          )}
          <div className="text-[10px] font-semibold tracking-wide text-neutral-800 mt-0.5">
            All Rates include Workers Compensation, Payroll Taxes and Benefits
          </div>
        </div>
        <div className="w-16 text-center font-black text-xs border border-black p-1 shrink-0">
          {empName.slice(0, 6)}
        </div>
      </header>
    )
  }

  const monogram = org?.badge_monogram || org?.local_code || 'NP'
  const orgName = org?.org_name || org?.local_code || 'ORGANIZATION'
  const officerTitle = org?.officer_title || 'Business Agent'
  const officerName = org?.officer_name
  const officePhone = org?.office_phone

  return (
    <header className={`flex items-center justify-between pb-2 mb-2 text-black ${className}`}>
      {/* Left Badge / Logo */}
      <div className="w-16 h-16 flex items-center justify-center shrink-0">
        {org?.logo_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={org.logo_url} alt="Logo" className="max-h-16 max-w-16 object-contain" />
        ) : (
          <div className="h-14 w-14 rounded-full border-2 border-black flex items-center justify-center font-black text-xs tracking-wider">
            {monogram}
          </div>
        )}
      </div>

      {/* Center Details */}
      <div className="text-center flex-1 px-3">
        <div className="text-xl sm:text-2xl font-serif font-bold tracking-wide uppercase">
          {orgName}
        </div>
        {org?.office_address && (
          <div className="text-[11px] font-serif text-neutral-800">{org.office_address}</div>
        )}
        {(officerName || officePhone) && (
          <div className="text-[11px] font-serif font-bold mt-0.5">
            {officerName ? `${officerTitle}: ${officerName}` : ''}
            {officerName && officePhone ? '  •  ' : ''}
            {officePhone ? `Office: ${officePhone}` : ''}
          </div>
        )}
        {title && (
          <div className="text-xs sm:text-sm font-serif font-extrabold uppercase mt-1 tracking-wider">
            {title}
          </div>
        )}
        {subtitle && (
          <div className="text-xs sm:text-sm font-serif font-semibold text-neutral-900">
            {subtitle}
          </div>
        )}
      </div>

      {/* Right Badge / Logo for symmetry */}
      <div className="w-16 h-16 flex items-center justify-center shrink-0">
        {org?.logo_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={org.logo_url} alt="Logo" className="max-h-16 max-w-16 object-contain" />
        ) : (
          <div className="h-14 w-14 rounded-full border-2 border-black flex items-center justify-center font-black text-xs tracking-wider">
            {monogram}
          </div>
        )}
      </div>
    </header>
  )
}
export default ReportHeader
