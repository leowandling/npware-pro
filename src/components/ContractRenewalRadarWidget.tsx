'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { CalendarClock, ChevronDown, ChevronUp, ExternalLink, FileText, FileSpreadsheet } from 'lucide-react'
import { daysUntilContractExpiry } from '@/lib/masterContracts'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface RadarCbaItem {
  id: string | number
  title?: string | null
  employer_id?: string | number | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_test?: boolean | null
}

export interface RadarRateSheetItem {
  id: string | number
  contract_name?: string | null
  employer_id?: string | number | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_active?: boolean | null
  is_test?: boolean | null
}

export interface RadarEmployerItem {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
  company?: string | null
}

export interface ContractRenewalRadarWidgetProps {
  masterContracts?: RadarCbaItem[]
  rateSheets?: RadarRateSheetItem[]
  employers?: RadarEmployerItem[]
  className?: string
  defaultOpen?: boolean
}

export function ContractRenewalRadarWidget({
  masterContracts: propCbas,
  rateSheets: propSheets,
  employers: propEmployers,
  className = '',
  defaultOpen = true,
}: ContractRenewalRadarWidgetProps) {
  const [internalCbas, setInternalCbas] = useState<RadarCbaItem[]>([])
  const [internalSheets, setInternalSheets] = useState<RadarRateSheetItem[]>([])
  const [internalEmployers, setInternalEmployers] = useState<RadarEmployerItem[]>([])
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [showExpired, setShowExpired] = useState(false)

  const needsFetch = !propCbas || !propSheets || !propEmployers

  useEffect(() => {
    if (!needsFetch) return
    let active = true
    Promise.all([
      supabase
        .from('master_contracts')
        .select('id, title, employer_id, contract_start_date, contract_end_date, is_test')
        .order('contract_end_date', { ascending: true }),
      supabase
        .from('contracts')
        .select('id, contract_name, employer_id, contract_start_date, contract_end_date, is_active, is_test')
        .order('contract_end_date', { ascending: true }),
      supabase.from('employers').select('id, legal_name, company_name, name, company'),
    ]).then(([cbaRes, sheetRes, empRes]) => {
      if (!active) return
      if (Array.isArray(cbaRes.data)) setInternalCbas(cbaRes.data as RadarCbaItem[])
      if (Array.isArray(sheetRes.data)) setInternalSheets(sheetRes.data as RadarRateSheetItem[])
      if (Array.isArray(empRes.data)) setInternalEmployers(empRes.data as RadarEmployerItem[])
    })
    return () => {
      active = false
    }
  }, [needsFetch])

  const masterContracts = propCbas || internalCbas
  const rateSheets = propSheets || internalSheets
  const employers = propEmployers || internalEmployers

  const employerMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of employers) {
      map.set(
        String(e.id),
        String(e.legal_name || e.company_name || e.name || e.company || 'Multi-Employer')
      )
    }
    return map
  }, [employers])

  // Master CBAs expiring within 365 days or expired
  const { upcomingCbas, expiredCbas } = useMemo(() => {
    const items = masterContracts
      .filter((c) => !c.is_test && c.contract_end_date)
      .map((c) => ({ cba: c, days: daysUntilContractExpiry(c.contract_end_date) }))
      .filter((x): x is { cba: RadarCbaItem; days: number } => x.days !== null)

    const upcoming = items
      .filter((x) => x.days >= 0 && x.days <= 365)
      .sort((a, b) => a.days - b.days)

    const expired = items
      .filter((x) => x.days < 0)
      .sort((a, b) => b.days - a.days)

    return { upcomingCbas: upcoming, expiredCbas: expired }
  }, [masterContracts])

  // Rate Sheets expiring within 90 days or expired
  const { upcomingSheets, expiredSheets } = useMemo(() => {
    const items = rateSheets
      .filter(
        (s) =>
          s.is_active !== false &&
          !s.is_test &&
          s.contract_end_date &&
          !/^zz/i.test(String(s.contract_name || '').trim())
      )
      .map((s) => ({ sheet: s, days: daysUntilContractExpiry(s.contract_end_date) }))
      .filter((x): x is { sheet: RadarRateSheetItem; days: number } => x.days !== null)

    const upcoming = items
      .filter((x) => x.days >= 0 && x.days <= 90)
      .sort((a, b) => a.days - b.days)

    const expired = items
      .filter((x) => x.days < 0)
      .sort((a, b) => b.days - a.days)

    return { upcomingSheets: upcoming, expiredSheets: expired }
  }, [rateSheets])

  const totalCount =
    upcomingCbas.length + upcomingSheets.length + (showExpired ? expiredCbas.length + expiredSheets.length : 0)

  if (totalCount === 0 && expiredCbas.length === 0 && expiredSheets.length === 0 && !needsFetch) {
    return null
  }

  return (
    <div className={`rounded-xl border border-amber-500/40 bg-slate-900/90 p-4 shadow-lg text-slate-100 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2.5 text-left font-semibold text-amber-200 hover:text-amber-100 transition-colors"
        >
          <CalendarClock className="h-5 w-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              Contract & Rate Sheet Renewal Radar
              {(upcomingCbas.length > 0 || upcomingSheets.length > 0) && (
                <span className="inline-flex items-center rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                  {upcomingCbas.length} CBA(s) · {upcomingSheets.length} Rate Sheet(s) due soon
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 font-normal">
              365-day Master CBA expirations and 90-day Rate Sheet renewals requiring Business Agent review.
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {(expiredCbas.length > 0 || expiredSheets.length > 0) && (
            <button
              type="button"
              onClick={() => setShowExpired(!showExpired)}
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-950 transition-colors"
            >
              {showExpired ? 'Hide Expired' : `Show Expired (${expiredCbas.length + expiredSheets.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            aria-label="Toggle section"
          >
            {isOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="mt-4 space-y-4 border-t border-slate-800 pt-3">
          {/* Upcoming Master CBAs (<= 365 days) */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-2">
              <span className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-amber-400" />
                Master CBAs Due for Renewal (within 365 Days) ({upcomingCbas.length})
              </span>
              <Link href="/admin/cbas" className="text-cyan-400 hover:underline flex items-center gap-1">
                View All CBAs <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            {upcomingCbas.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-1">No Master CBAs expiring within 365 days.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {upcomingCbas.map(({ cba, days }) => {
                  const empName = cba.employer_id ? employerMap.get(String(cba.employer_id)) : 'General CBA'
                  const isUrgent = days <= 90
                  return (
                    <div
                      key={cba.id}
                      className={`flex items-center justify-between rounded-lg border p-2.5 text-xs transition-all ${
                        isUrgent
                          ? 'border-rose-500/50 bg-rose-950/20 hover:bg-rose-950/30'
                          : 'border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/30'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-slate-100 truncate">{cba.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">{empName} · Ends {cba.contract_end_date}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            isUrgent ? 'border-rose-400 bg-rose-950 text-rose-200' : 'border-amber-400 bg-amber-950 text-amber-200'
                          }`}
                        >
                          Expires in {days}d
                        </span>
                        <Link
                          href="/admin/cbas"
                          className="rounded p-1 bg-slate-800 text-cyan-300 hover:bg-slate-700 transition-colors"
                          title="Manage in CBAs"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Upcoming Rate Sheets (<= 90 days) */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300 mb-2">
              <span className="flex items-center gap-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5 text-amber-400" />
                Rate Sheets Due for Renewal (within 90 Days) ({upcomingSheets.length})
              </span>
              <Link href="/admin/rate-sheets" className="text-cyan-400 hover:underline flex items-center gap-1">
                View All Rate Sheets <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            {upcomingSheets.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-1">No Rate Sheets expiring within 90 days.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {upcomingSheets.map(({ sheet, days }) => {
                  const empName = sheet.employer_id ? employerMap.get(String(sheet.employer_id)) : 'Standard Rate Sheet'
                  return (
                    <div
                      key={sheet.id}
                      className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 text-xs hover:bg-amber-950/30 transition-all"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-slate-100 truncate">{sheet.contract_name}</div>
                        <div className="text-[11px] text-slate-400 truncate">{empName} · Ends {sheet.contract_end_date}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center rounded-full border border-amber-400 bg-amber-950 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          Expires in {days}d
                        </span>
                        <Link
                          href={`/admin/rate-sheets?clone=${sheet.id}`}
                          className="rounded p-1 bg-cyan-950 border border-cyan-500/50 text-cyan-300 hover:bg-cyan-900 transition-colors font-bold text-[10px] px-2 py-0.5"
                          title="Clone + COLA Annual Renewal"
                        >
                          Renew / Clone
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Expired Items (when toggled on) */}
          {showExpired && (expiredCbas.length > 0 || expiredSheets.length > 0) && (
            <div className="border-t border-rose-500/30 pt-3 mt-3 space-y-3">
              <div className="text-xs font-bold text-rose-300 uppercase tracking-wide">
                Expired CBAs & Rate Sheets Requiring Action ({expiredCbas.length + expiredSheets.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {expiredCbas.map(({ cba, days }) => (
                  <div key={cba.id} className="flex items-center justify-between rounded-lg border border-rose-500/50 bg-rose-950/30 p-2.5 text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-rose-200 truncate">[EXPIRED CBA] {cba.title}</div>
                      <div className="text-[11px] text-slate-400">Ended {cba.contract_end_date}</div>
                    </div>
                    <span className="inline-flex items-center rounded-full border border-rose-400 bg-rose-950 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                      Expired {Math.abs(days)}d ago
                    </span>
                  </div>
                ))}
                {expiredSheets.map(({ sheet, days }) => (
                  <div key={sheet.id} className="flex items-center justify-between rounded-lg border border-rose-500/50 bg-rose-950/30 p-2.5 text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-rose-200 truncate">[EXPIRED RATE SHEET] {sheet.contract_name}</div>
                      <div className="text-[11px] text-slate-400">Ended {sheet.contract_end_date}</div>
                    </div>
                    <span className="inline-flex items-center rounded-full border border-rose-400 bg-rose-950 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                      Expired {Math.abs(days)}d ago
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
