'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { CalendarClock, ChevronDown, ChevronUp, CopyPlus, ExternalLink, FileSpreadsheet, FileText } from 'lucide-react'
import { CbaExpiryBadge } from '@/components/CbaExpiryBadge'
import { HelpBubble } from '@/components/HelpBubble'
import { daysUntilContractExpiry } from '@/lib/masterContracts'
import { isRateSheetExpired } from '@/lib/rateSheetFilter'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface BaCbaAlertItem {
  id: string
  title: string
  employer_id?: string | number | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_test?: boolean | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
}

export interface BaRateSheetAlertItem {
  id: string | number
  contract_name: string
  employer_id?: string | number | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_active?: boolean | null
  parent_contract_id?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
}

export interface BaEmployerItem {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
  company?: string | null
}

export interface BaExpirationAlertBannerProps {
  masterContracts?: BaCbaAlertItem[]
  rateSheets?: BaRateSheetAlertItem[]
  employers?: BaEmployerItem[]
  onCloneRateSheet?: (sheet: BaRateSheetAlertItem) => void
  onSelectCba?: (cbaId: string) => void
  className?: string
  defaultOpen?: boolean
}

function daysLeft(d?: string | null) {
  if (!d) return null
  const t = new Date(d + 'T00:00:00')
  if (Number.isNaN(t.getTime())) return null
  const n = new Date()
  n.setHours(0, 0, 0, 0)
  return Math.round((t.getTime() - n.getTime()) / 86400000)
}

export function BaExpirationAlertBanner({
  masterContracts: propMasterContracts,
  rateSheets: propRateSheets,
  employers: propEmployers,
  onCloneRateSheet,
  onSelectCba,
  className = '',
  defaultOpen = true,
}: BaExpirationAlertBannerProps) {
  const router = useRouter()
  const [internalCbas, setInternalCbas] = useState<BaCbaAlertItem[]>([])
  const [internalSheets, setInternalSheets] = useState<BaRateSheetAlertItem[]>([])
  const [internalEmployers, setInternalEmployers] = useState<BaEmployerItem[]>([])
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [showExpired, setShowExpired] = useState(false)

  const needsFetch = !propMasterContracts || !propRateSheets || !propEmployers

  useEffect(() => {
    if (!needsFetch) return
    let active = true
    Promise.all([
      supabase
        .from('master_contracts')
        .select('id, title, employer_id, contract_start_date, contract_end_date, is_test, pdf_storage_path, pdf_file_name')
        .order('contract_end_date', { ascending: true }),
      supabase
        .from('contracts')
        .select('id, contract_name, employer_id, contract_start_date, contract_end_date, is_active, parent_contract_id, pdf_storage_path, pdf_file_name')
        .order('contract_end_date', { ascending: true }),
      supabase.from('employers').select('id, legal_name, company_name, name, company'),
    ]).then(([mcRes, rsRes, empRes]) => {
      if (!active) return
      if (Array.isArray(mcRes.data)) setInternalCbas(mcRes.data as BaCbaAlertItem[])
      if (Array.isArray(rsRes.data)) setInternalSheets(rsRes.data as BaRateSheetAlertItem[])
      if (Array.isArray(empRes.data)) setInternalEmployers(empRes.data as BaEmployerItem[])
    })
    return () => {
      active = false
    }
  }, [needsFetch])

  const masterContracts = propMasterContracts || internalCbas
  const rateSheets = propRateSheets || internalSheets
  const employers = propEmployers || internalEmployers

  const employerMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of employers) {
      map.set(
        String(e.id),
        String(e.legal_name || e.company_name || e.name || e.company || 'Multi-Employer / General')
      )
    }
    return map
  }, [employers])

  // Master CBAs expiring within 365 days
  const { upcomingCbas, expiredCbas } = useMemo(() => {
    const items = masterContracts
      .filter((c) => !c.is_test && c.contract_end_date)
      .map((c) => ({ cba: c, days: daysUntilContractExpiry(c.contract_end_date) }))
      .filter((x): x is { cba: BaCbaAlertItem; days: number } => x.days !== null)

    const upcoming = items
      .filter((x) => x.days >= 0 && x.days <= 365)
      .sort((a, b) => a.days - b.days)

    const expired = items
      .filter((x) => x.days < 0)
      .sort((a, b) => b.days - a.days)

    return { upcomingCbas: upcoming, expiredCbas: expired }
  }, [masterContracts])

  // Rate Sheets expiring within 90 days
  const { upcomingSheets, expiredSheets } = useMemo(() => {
    const items = rateSheets
      .filter(
        (s) =>
          s.is_active !== false &&
          s.contract_end_date &&
          !/^zz/i.test(String(s.contract_name || '').trim())
      )
      .map((s) => ({ sheet: s, days: daysLeft(s.contract_end_date) }))
      .filter((x): x is { sheet: BaRateSheetAlertItem; days: number } => x.days !== null)

    const upcoming = items
      .filter((x) => x.days >= 0 && x.days <= 90)
      .sort((a, b) => a.days - b.days)

    const expired = items
      .filter((x) => x.days < 0)
      .sort((a, b) => b.days - a.days)

    return { upcomingSheets: upcoming, expiredSheets: expired }
  }, [rateSheets])

  const displayedCbas = showExpired ? [...upcomingCbas, ...expiredCbas] : upcomingCbas
  const displayedSheets = showExpired ? [...upcomingSheets, ...expiredSheets] : upcomingSheets

  const totalUpcomingCount = upcomingCbas.length + upcomingSheets.length
  const totalExpiredCount = expiredCbas.length + expiredSheets.length

  const handleCloneClick = (sheet: BaRateSheetAlertItem) => {
    if (onCloneRateSheet) {
      onCloneRateSheet(sheet)
    } else {
      router.push(`/admin/rate-sheets?clone=${encodeURIComponent(String(sheet.id))}`)
    }
  }

  const handleCbaClick = (cbaId: string) => {
    if (onSelectCba) {
      onSelectCba(cbaId)
    } else {
      router.push(`/admin/cbas`)
    }
  }

  if (totalUpcomingCount === 0 && totalExpiredCount === 0) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/25 px-4 py-2 text-xs text-emerald-200 ${className}`}
      >
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-emerald-400" />
          <span className="font-semibold">
            All Master CBAs and Rate Sheets are current (no expirations within 365d / 90d).
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <Link href="/admin/cbas" className="font-bold text-cyan-300 hover:underline">
            View Master CBAs ({masterContracts.length})
          </Link>
          <span className="text-slate-500">&bull;</span>
          <Link href="/admin/rate-sheets" className="font-bold text-cyan-300 hover:underline">
            View Rate Sheets ({rateSheets.length})
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div
      role="region"
      aria-label="Business Agent Expiration Alerts"
      className={`rounded-xl border border-rose-500/50 bg-gradient-to-r from-[#1E293B] via-slate-900 to-rose-950/40 p-3.5 shadow-lg space-y-3 ${className}`}
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarClock className="h-4 w-4 text-pink-400 animate-pulse" />
          <span className="text-sm font-extrabold text-white">
            Business Agent Expiration Alerts
          </span>
          <span className="rounded-full border border-rose-400/60 bg-rose-950/80 px-2 py-0.5 text-[11px] font-bold text-rose-200">
            {upcomingCbas.length} Master CBA{upcomingCbas.length === 1 ? '' : 's'} (365d)
            {' · '}
            {upcomingSheets.length} Rate Sheet{upcomingSheets.length === 1 ? '' : 's'} (90d)
          </span>
          {totalExpiredCount > 0 && (
            <button
              type="button"
              onClick={() => setShowExpired((v) => !v)}
              className="text-[11px] font-semibold text-pink-300 hover:text-pink-200 underline underline-offset-2 ml-1"
            >
              {showExpired ? `Hide Expired (${totalExpiredCount})` : `Show Expired (${totalExpiredCount})`}
            </button>
          )}
          <HelpBubble
            title="Business Agent Expiration Radar"
            align="left"
            text="Highlights active Master CBAs expiring within 365 days (for bargaining preparation) and Rate Sheets expiring within 90 days with a 1-click Clone Annual + COLA % button to roll wages forward."
          />
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300 hover:text-white"
        >
          <span>{isOpen ? 'Collapse Alerts' : 'Expand Alerts'}</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {isOpen && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 pt-1 border-t border-slate-800">
          {/* Column A: Master CBAs (365 days) */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300 text-xs">
                <FileText className="h-3.5 w-3.5" />
                <span>Master CBAs (Expiring within 365 Days)</span>
              </span>
              <Link
                href="/admin/cbas"
                className="text-[10px] font-bold text-cyan-400 hover:underline inline-flex items-center gap-0.5"
              >
                <span>Manage CBAs</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </Link>
            </div>

            {displayedCbas.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">
                No Master CBAs expiring in the next 365 days.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {displayedCbas.map(({ cba, days }) => {
                  const empName = cba.employer_id ? employerMap.get(String(cba.employer_id)) || 'General' : 'Multi-Employer / General'
                  return (
                    <div
                      key={cba.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-500/40 bg-slate-900/90 px-2.5 py-1.5 text-xs hover:border-pink-400 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCbaClick(cba.id)}
                            className="font-bold text-pink-200 hover:text-white hover:underline text-left truncate"
                          >
                            {cba.title}
                          </button>
                          <span className="text-slate-500">&bull;</span>
                          <span className="text-[11px] text-slate-300 truncate">{empName}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-400 mt-0.5">
                          <span>
                            Term: {cba.contract_start_date || '?'} &rarr; {cba.contract_end_date || '?'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <CbaExpiryBadge endDate={cba.contract_end_date} alertDays={365} />
                        <button
                          type="button"
                          onClick={() => handleCbaClick(cba.id)}
                          className="rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-slate-700"
                        >
                          View CBA
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Column B: Rate Sheets (90 days) with 1-click Clone Annual + COLA % */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300 text-xs">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Rate Sheets (Expiring within 90 Days)</span>
              </span>
              <Link
                href="/admin/rate-sheets"
                className="text-[10px] font-bold text-amber-400 hover:underline inline-flex items-center gap-0.5"
              >
                <span>Manage Rate Sheets</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </Link>
            </div>

            {displayedSheets.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">
                No active Rate Sheets expiring in the next 90 days.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {displayedSheets.map(({ sheet, days }) => {
                  const empName = sheet.employer_id ? employerMap.get(String(sheet.employer_id)) || 'General' : 'Unassigned'
                  const isExp = isRateSheetExpired(sheet.contract_end_date)
                  return (
                    <div
                      key={sheet.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-500/40 bg-slate-900/90 px-2.5 py-1.5 text-xs hover:border-pink-400 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-pink-200 truncate">
                            {sheet.contract_name}
                          </span>
                          <span className="text-slate-500">&bull;</span>
                          <span className="text-[11px] text-slate-300 truncate">{empName}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-400 mt-0.5">
                          <span>
                            Term: {sheet.contract_start_date || '?'} &rarr; {sheet.contract_end_date || '?'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                            isExp
                              ? 'border-rose-400 bg-rose-950 text-rose-200'
                              : 'border-amber-400 bg-amber-950 text-amber-200'
                          }`}
                        >
                          {days < 0
                            ? `Expired ${Math.abs(days)}d ago`
                            : days === 0
                              ? 'Expires today'
                              : `in ${days}d`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCloneClick(sheet)}
                          className="inline-flex items-center gap-1 rounded bg-cyan-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-cyan-300 shadow transition"
                        >
                          <CopyPlus className="h-3 w-3" />
                          <span>Clone Annual + COLA %</span>
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
