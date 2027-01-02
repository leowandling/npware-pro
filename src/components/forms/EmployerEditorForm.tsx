'use client'

import { useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { appToast } from '@/components/AppDialogHost'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

async function optimizeEmployerLogo(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Logo image must be under 5 MB.')
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read image file.'))
    reader.readAsDataURL(file)
  })
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const maxDim = 512
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) { resolve(rawUrl); return }
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'))
    img.src = rawUrl
  })
}

export interface EmployerEditorRecord {
  id?: string | number | null
  legal_name?: string | null
  contact_first_name?: string | null
  contact_last_name?: string | null
  business_phone?: string | null
  email?: string | null
  payroll_portal_name?: string | null
  abi_company_code?: string | null
  logo_url?: string | null
  format_memory_json?: Record<string, unknown> | null
  notes?: string | null
}

export interface EmployerEditorFormProps {
  employerId?: string | number | null
  initialEmployer?: EmployerEditorRecord | null
  canEdit?: boolean
  onSave?: (savedEmployer: Record<string, unknown>) => void
  onCancel?: () => void
}

/**
 * Standalone Employer Create / Edit form (zero modal backdrop or fixed overlay).
 * Usable inline or wrapped inside `SlideOverDrawer`.
 */
export function EmployerEditorForm({
  employerId,
  initialEmployer,
  canEdit = true,
  onSave,
  onCancel,
}: EmployerEditorFormProps) {
  const targetId = String(employerId ?? initialEmployer?.id ?? '').trim()
  const isEdit = Boolean(targetId)

  const [f, setF] = useState({
    legal_name: String(initialEmployer?.legal_name || ''),
    contact_first_name: String(initialEmployer?.contact_first_name || ''),
    contact_last_name: String(initialEmployer?.contact_last_name || ''),
    business_phone: String(initialEmployer?.business_phone || ''),
    email: String(initialEmployer?.email || ''),
    payroll_portal_name: String(initialEmployer?.payroll_portal_name || ''),
    abi_company_code: String(initialEmployer?.abi_company_code || ''),
    logo_url: String(initialEmployer?.logo_url || (initialEmployer?.format_memory_json as Record<string, unknown> | undefined)?.logo_url || ''),
    notes: String(initialEmployer?.notes || ''),
  })
  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canEdit || !f.legal_name.trim()) return
    setSaving(true)
    setErrMsg(null)

    const existingFmt = (initialEmployer?.format_memory_json as Record<string, unknown>) || {}
    const fmtPayload = { ...existingFmt, logo_url: f.logo_url.trim() || null }

    const payload: Record<string, unknown> = {
      legal_name: f.legal_name.trim(),
      contact_first_name: f.contact_first_name.trim() || null,
      contact_last_name: f.contact_last_name.trim() || null,
      business_phone: f.business_phone.trim() || null,
      email: f.email.trim() || null,
      payroll_portal_name: f.payroll_portal_name.trim() || null,
      abi_company_code: f.abi_company_code.trim() || null,
      format_memory_json: fmtPayload,
      notes: f.notes.trim() || null,
    }

    let res
    if (isEdit) {
      res = await sb
        .from('employers')
        .update({ ...payload, logo_url: f.logo_url.trim() || null })
        .eq('id', targetId)
        .select()
        .single()
      if (res.error) {
        // Fallback without logo_url column
        res = await sb
          .from('employers')
          .update(payload)
          .eq('id', targetId)
          .select()
          .single()
      }
    } else {
      res = await sb
        .from('employers')
        .insert({ ...payload, logo_url: f.logo_url.trim() || null })
        .select()
        .single()
      if (res.error) {
        // Fallback without logo_url column
        res = await sb
          .from('employers')
          .insert(payload)
          .select()
          .single()
      }
    }

    setSaving(false)
    if (res.error) {
      setErrMsg(res.error.message)
      return
    }

    appToast(isEdit ? `Saved employer: ${payload.legal_name}` : `Created employer: ${payload.legal_name}`)
    if (!isEdit) {
      setF({
        legal_name: '',
        contact_first_name: '',
        contact_last_name: '',
        business_phone: '',
        email: '',
        payroll_portal_name: '',
        abi_company_code: '',
        logo_url: '',
        notes: '',
      })
    }
    onSave?.((res.data || { id: targetId, ...payload }) as Record<string, unknown>)
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-xs text-white">
      {errMsg && (
        <div className="rounded border border-rose-500/60 bg-rose-950/60 px-2.5 py-1.5 text-rose-200">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-[11px] font-semibold text-slate-300">Company / Legal Name *</span>
          <input
            required
            disabled={!canEdit}
            value={f.legal_name}
            onChange={(e) => setF({ ...f, legal_name: e.target.value })}
            placeholder="Company / Legal Name *"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Contact First Name</span>
          <input
            disabled={!canEdit}
            value={f.contact_first_name}
            onChange={(e) => setF({ ...f, contact_first_name: e.target.value })}
            placeholder="Contact First Name"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Contact Last Name</span>
          <input
            disabled={!canEdit}
            value={f.contact_last_name}
            onChange={(e) => setF({ ...f, contact_last_name: e.target.value })}
            placeholder="Contact Last Name"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Business Phone</span>
          <input
            disabled={!canEdit}
            value={f.business_phone}
            onChange={(e) => setF({ ...f, business_phone: e.target.value })}
            placeholder="Business Phone"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Billing / Contact Email</span>
          <input
            disabled={!canEdit}
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            placeholder="Billing / Contact Email"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Payroll Portal</span>
          <input
            disabled={!canEdit}
            value={f.payroll_portal_name}
            onChange={(e) => setF({ ...f, payroll_portal_name: e.target.value })}
            placeholder="e.g. ADP, ABI"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-300">Company / ABI Code</span>
          <input
            disabled={!canEdit}
            value={f.abi_company_code}
            onChange={(e) => setF({ ...f, abi_company_code: e.target.value })}
            placeholder="Company / ABI Code"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-[11px] font-semibold text-slate-300">Employer Logo URL / Image</span>
          <div className="flex items-center gap-2">
            {f.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={f.logo_url}
                alt="Logo"
                className="h-9 w-9 object-contain rounded border border-slate-700 bg-white/10 shrink-0"
              />
            ) : (
              <div
                className="h-9 w-9 rounded-full border border-cyan-400 bg-slate-900 flex items-center justify-center font-bold text-xs text-cyan-300 shrink-0"
                title="NP Logo / Monogram Fallback"
              >
                NP
              </div>
            )}
            <input
              disabled={!canEdit}
              value={f.logo_url}
              onChange={(e) => setF({ ...f, logo_url: e.target.value })}
              placeholder="Paste Logo URL or base64 data:image/..."
              className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
            />
            {canEdit && (<>
              <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ''; if (!file) return; setUploadingLogo(true); setErrMsg(null); try { const dataUrl = await optimizeEmployerLogo(file); setF((prev) => ({ ...prev, logo_url: dataUrl })); appToast('Employer logo ready — click Save Employer to apply.') } catch (err) { setErrMsg(err instanceof Error ? err.message : 'Logo upload failed.') } finally { setUploadingLogo(false) } }} />
              <button type="button" disabled={uploadingLogo} onClick={() => logoInputRef.current?.click()} className="shrink-0 rounded border border-cyan-500/60 bg-cyan-950/60 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900 disabled:opacity-40">{uploadingLogo ? 'Loading...' : 'Upload Logo'}</button>
              {f.logo_url && (<button type="button" onClick={() => setF((prev) => ({ ...prev, logo_url: '' }))} className="shrink-0 rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-rose-900/70 hover:text-white">Remove</button>)}
            </>)}
          </div>
        </div>

        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-[11px] font-semibold text-slate-300">Dispatch / Billing Notes</span>
          <textarea
            rows={3}
            disabled={!canEdit}
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            placeholder="Dispatch / Billing Notes"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none disabled:opacity-60"
          />
        </label>
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-slate-500 bg-slate-800 px-3 py-1.5 font-semibold text-white hover:bg-slate-700"
          >
            Cancel
          </button>
        )}
        {canEdit && (
          <button
            type="submit"
            disabled={saving || !f.legal_name.trim()}
            className="rounded bg-emerald-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Employer' : 'Save'}
          </button>
        )}
      </div>
    </form>
  )
}

export default EmployerEditorForm
