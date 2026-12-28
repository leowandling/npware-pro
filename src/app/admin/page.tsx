'use client'

import AdminSubNav from '@/components/AdminSubNav'
import { ContractRenewalRadarWidget } from '@/components/ContractRenewalRadarWidget'
import Link from 'next/link'
import { ShieldCheck, FileText, FileSpreadsheet, Sliders, Users, ArrowRight } from 'lucide-react'

export default function AdminDashboardPage() {
  return (
    <div className="p-4 max-w-6xl mx-auto space-y-6 text-slate-100">
      <AdminSubNav />

      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50 flex items-center gap-2">
          <ShieldCheck className="h-7 w-7 text-cyan-400" />
          Admin & Business Agent Dashboard
        </h1>
        <p className="text-sm text-slate-400">
          Manage Master CBAs, Rate Sheets, Organization Settings, User Permissions, and Skill Governance.
        </p>
      </div>

      {/* Renewal Radar Widget */}
      <ContractRenewalRadarWidget />

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/admin/cbas"
          className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-cyan-500/50 hover:bg-slate-900 transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <FileText className="h-6 w-6 text-cyan-400" />
            <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
          </div>
          <h2 className="text-base font-bold text-slate-100">Master CBAs (Parent)</h2>
          <p className="text-xs text-slate-400 mt-1">
            Upload and review parent CBA contracts, clauses, articles, and 365-day expiration tracking.
          </p>
        </Link>

        <Link
          href="/admin/rate-sheets"
          className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-cyan-500/50 hover:bg-slate-900 transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <FileSpreadsheet className="h-6 w-6 text-emerald-400" />
            <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
          </div>
          <h2 className="text-base font-bold text-slate-100">Rate Sheets & Levels</h2>
          <p className="text-xs text-slate-400 mt-1">
            Configure Levels 1–30, position overrides, benefits, and Clone Annual + COLA renewals.
          </p>
        </Link>

        <Link
          href="/admin/users"
          className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-cyan-500/50 hover:bg-slate-900 transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <Users className="h-6 w-6 text-rose-400" />
            <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-rose-400 transition-colors" />
          </div>
          <h2 className="text-base font-bold text-slate-100">Users & Security</h2>
          <p className="text-xs text-slate-400 mt-1">
            Manage admin, dispatcher, steward roles, committee CBA access, and full-SSN report permissions.
          </p>
        </Link>

        <Link
          href="/admin/rules"
          className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-cyan-500/50 hover:bg-slate-900 transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <Sliders className="h-6 w-6 text-amber-400" />
            <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
          </div>
          <h2 className="text-base font-bold text-slate-100">Organization Settings</h2>
          <p className="text-xs text-slate-400 mt-1">
            Global overtime rules, meal windows, logo branding, and dispatch CBA visibility toggles.
          </p>
        </Link>
      </div>
    </div>
  )
}
