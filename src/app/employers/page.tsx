'use client'
import { ContactLinker } from '@/components/ContactLinker'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { TableRow } from '@/lib/supabase'

interface EmployerForm {
  legal_name: string
  contact_first_name: string
  contact_last_name: string
  business_phone: string
  email: string
  payroll_portal_name: string
  abi_company_code: string
  calendar_color: string
  logo_url: string
  notes: string
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
const EMPTY: EmployerForm = { legal_name: '', contact_first_name: '', contact_last_name: '', business_phone: '', email: '', payroll_portal_name: '', abi_company_code: '', calendar_color: '#06b6d4', logo_url: '', notes: '' }

export default function EmployersPage() {
  const [rows, setRows] = useState<TableRow<'employers'>[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<EmployerForm>({ ...EMPTY })
  const [editId, setEditId] = useState<string | null>(null)
  const load = useCallback(async () => { const { data } = await sb.from('employers').select('*').order('legal_name'); setRows(data || []) }, [])
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!form.legal_name.trim()) return
    const curEmp = rows.find((r) => r.id === editId)
    const existingFmt = (curEmp?.format_memory_json as Record<string, unknown>) || {}
    const fmtPayload = { ...existingFmt, logo_url: form.logo_url?.trim() || null }

    const p: Record<string, unknown> = {
      legal_name: form.legal_name.trim(),
      contact_first_name: form.contact_first_name?.trim() || null,
      contact_last_name: form.contact_last_name?.trim() || null,
      business_phone: form.business_phone?.trim() || null,
      email: form.email?.trim() || null,
      payroll_portal_name: form.payroll_portal_name?.trim() || null,
      abi_company_code: form.abi_company_code?.trim() || null,
      calendar_color: form.calendar_color || '#06b6d4',
      format_memory_json: fmtPayload,
      notes: form.notes?.trim() || null,
    }

    if (editId) {
      const res = await sb.from('employers').update({ ...p, logo_url: form.logo_url?.trim() || null }).eq('id', editId)
      if (res.error) {
        // Fallback without logo_url top-level column if column not added yet
        await sb.from('employers').update(p).eq('id', editId)
      }
    } else {
      const res = await sb.from('employers').insert({ ...p, logo_url: form.logo_url?.trim() || null })
      if (res.error) {
        // Fallback without logo_url top-level column
        await sb.from('employers').insert(p)
      }
    }
    setEditId(null); setForm({ ...EMPTY }); load()
  }

  const filtered = rows.filter((r) => !search.trim() || `${r.legal_name || ''} ${r.contact_first_name || ''} ${r.contact_last_name || ''} ${r.email || ''} ${r.payroll_portal_name || ''}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-bold text-white">{editId ? 'Edit Employer' : `Employers (${filtered.length})`}</h1><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employer, contact, payroll..." className="w-64 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" /></div>
        <form onSubmit={save} className="grid grid-cols-1 gap-2 md:grid-cols-5">
          <input required value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} placeholder="Legal Name *" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.contact_first_name} onChange={(e) => setForm({ ...form, contact_first_name: e.target.value })} placeholder="Contact First" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.contact_last_name} onChange={(e) => setForm({ ...form, contact_last_name: e.target.value })} placeholder="Contact Last" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.business_phone} onChange={(e) => setForm({ ...form, business_phone: e.target.value })} placeholder="Business Phone" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.payroll_portal_name} onChange={(e) => setForm({ ...form, payroll_portal_name: e.target.value })} placeholder="Payroll Portal (e.g. ADP)" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <input value={form.abi_company_code} onChange={(e) => setForm({ ...form, abi_company_code: e.target.value })} placeholder="Company / ABI Code" className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <div className="flex items-center gap-2">
            {form.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={form.logo_url} alt="Logo" className="h-8 w-8 object-contain rounded border border-slate-700 bg-white/10 shrink-0" />
            ) : (
              <div className="h-8 w-8 rounded-full border border-cyan-400 bg-slate-900 flex items-center justify-center font-bold text-[10px] text-cyan-300 shrink-0" title="NP Logo / Monogram Fallback">NP</div>
            )}
            <input value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} placeholder="Logo URL (or data:image/...)" className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          </div>
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Billing / Dispatch Notes" className="md:col-span-2 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
          <div className="flex items-center gap-2"><input type="color" value={form.calendar_color} onChange={(e) => setForm({ ...form, calendar_color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-slate-700 bg-slate-900" /><button type="submit" className="flex-1 rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950">{editId ? 'Save' : '+ Add Employer'}</button>{editId && <button type="button" onClick={() => { setEditId(null); setForm({ ...EMPTY }) }} className="rounded bg-slate-700 px-2.5 py-1.5 text-xs text-white">Cancel</button>}</div>
        </form>
        {editId && <ContactLinker entityType="employer" entityId={editId} />}
      </div>
      <div className="space-y-2">{filtered.map((r) => {
        const empLogo = (r as unknown as { logo_url?: string | null }).logo_url || ((r.format_memory_json as Record<string, unknown> | null)?.logo_url as string | null)
        return (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-900/60 bg-[#0F293A] p-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="h-8 w-2 rounded-full" style={{ backgroundColor: r.calendar_color || '#06b6d4' }} />
              {empLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={empLogo} alt="" className="h-8 w-8 object-contain rounded border border-slate-700 bg-white/10 shrink-0" />
              ) : (
                <div className="h-8 w-8 rounded-full border border-cyan-400 bg-slate-900 flex items-center justify-center font-bold text-[10px] text-cyan-300 shrink-0" title="NP Logo / Monogram Fallback">NP</div>
              )}
              <div>
                <div className="text-sm font-bold text-white">{r.legal_name} {r.abi_company_code && <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">Code: {r.abi_company_code}</span>}</div>
                <div className="text-cyan-200">{[r.contact_first_name, r.contact_last_name].filter(Boolean).join(' ') || 'No contact'} | {r.business_phone || r.mobile_phone || '-'} | {r.email || '-'}</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                {r.payroll_portal_name && <div className="font-semibold text-emerald-300">Payroll: {r.payroll_portal_name}</div>}
                <div className="text-slate-300">{r.notes || r.payroll_onboarding_notes || '-'}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditId(r.id)
                  setForm({
                    legal_name: r.legal_name || '',
                    contact_first_name: r.contact_first_name || '',
                    contact_last_name: r.contact_last_name || '',
                    business_phone: r.business_phone || '',
                    email: r.email || '',
                    payroll_portal_name: r.payroll_portal_name || '',
                    abi_company_code: r.abi_company_code || '',
                    calendar_color: r.calendar_color || '#06b6d4',
                    logo_url: empLogo || '',
                    notes: r.notes || '',
                  })
                }}
                className="rounded bg-slate-800 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-slate-700"
              >
                Edit
              </button>
            </div>
          </div>
        )
      })}</div>
    </div>
  )
}