'use client'

import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { ChevronDown, ChevronUp, Eye, FileText, RotateCcw, Save } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { appToast } from '@/components/AppDialogHost'
import {
  COVER_SHEET_TOKENS,
  DEFAULT_LOCAL_HOLIDAYS,
  STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE,
  STANDARD_COVER_SHEET_PAYMENT_TEMPLATE,
  parseHolidayListInput,
  resolveCoverSheetTexts,
  resolveLocalHolidays,
  type OrgReportTemplateSource,
} from '@/lib/reportTemplates'
import type { TableRow } from '@/lib/supabase'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export interface CoverSheetDefaultsPanelProps {
  orgSettings: TableRow<'org_settings'> | null
  onSaved?: () => void
}

export function CoverSheetDefaultsPanel({
  orgSettings,
  onSaved,
}: CoverSheetDefaultsPanelProps) {
  const [expanded, setExpanded] = useState(false)
  const [showPreview, setShowPreview] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const orgSource = orgSettings as unknown as OrgReportTemplateSource | null
  const orgRules = asRecord(orgSettings?.default_rules_json)

  const initialCert = String(
    orgSettings?.cover_sheet_certification_text ??
      orgRules.cover_sheet_certification_text ??
      ''
  )
  const initialPay = String(
    orgSettings?.cover_sheet_payment_instruction ??
      orgRules.cover_sheet_payment_instruction ??
      ''
  )
  const initialHolidays = resolveLocalHolidays({ org: orgSource }).join('\n')

  const [certDraft, setCertDraft] = useState<string | null>(null)
  const [payDraft, setPayDraft] = useState<string | null>(null)
  const [holidaysDraft, setHolidaysDraft] = useState<string | null>(null)

  const effectiveCert = certDraft !== null ? certDraft : initialCert
  const effectivePay = payDraft !== null ? payDraft : initialPay
  const effectiveHolidaysText = holidaysDraft !== null ? holidaysDraft : initialHolidays

  const previewResolved = resolveCoverSheetTexts({
    org: {
      ...(orgSource || {}),
      cover_sheet_certification_text: effectiveCert.trim() || null,
      cover_sheet_payment_instruction: effectivePay.trim() || null,
    },
  })
  const previewParagraphs = previewResolved.certificationText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

  const hasCustomCert = Boolean(initialCert.trim())
  const hasCustomPay = Boolean(initialPay.trim())
  const holidaysCount = parseHolidayListInput(effectiveHolidaysText).length

  async function handleSave() {
    if (!orgSettings?.id) {
      setStatusMsg('Error: Organization settings record not found.')
      return
    }
    setSaving(true)
    setStatusMsg(null)

    const cleanCert = effectiveCert.trim() || null
    const cleanPay = effectivePay.trim() || null
    const cleanHolidays = parseHolidayListInput(effectiveHolidaysText)

    const nextRulesJson: Record<string, unknown> = {
      ...orgRules,
      cover_sheet_certification_text: cleanCert,
      cover_sheet_payment_instruction: cleanPay,
      local_holidays: cleanHolidays.length > 0 ? cleanHolidays : [...DEFAULT_LOCAL_HOLIDAYS],
    }

    const fullPayload: Record<string, unknown> = {
      cover_sheet_certification_text: cleanCert,
      cover_sheet_payment_instruction: cleanPay,
      local_holidays: cleanHolidays.length > 0 ? cleanHolidays : [...DEFAULT_LOCAL_HOLIDAYS],
      default_rules_json: nextRulesJson,
      updated_at: new Date().toISOString(),
    }

    let { error } = await sb
      .from('org_settings')
      .update(fullPayload)
      .eq('id', orgSettings.id)

    // Graceful fallback if the latest migration columns aren't applied yet
    if (error && /(42703|PGRST204|column .* does not exist|schema cache)/i.test(error.message)) {
      const fallback = await sb
        .from('org_settings')
        .update({
          default_rules_json: nextRulesJson,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orgSettings.id)
      error = fallback.error
    }

    setSaving(false)
    if (error) {
      setStatusMsg(`Save failed: ${error.message}`)
      return
    }

    setCertDraft(null)
    setPayDraft(null)
    setHolidaysDraft(null)
    setStatusMsg('Saved Report & Cover Sheet Defaults!')
    appToast('Saved Report & Cover Sheet Defaults')
    onSaved?.()
  }

  return (
    <div className="rounded-xl border border-slate-700/90 bg-[#1E293B] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-xs font-extrabold transition ${
              expanded
                ? 'border-cyan-400 bg-slate-950 text-cyan-200 hover:bg-cyan-950/60'
                : 'border-cyan-500/60 bg-slate-900 text-cyan-200 hover:border-cyan-300 hover:text-white'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>Report &amp; Cover Sheet Defaults</span>
            {expanded ? (
              <ChevronUp className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" />
            )}
          </button>
          <HelpBubble
            title="Report & Cover Sheet Defaults"
            align="left"
            text="Customize the certification paragraphs, trust remittance notice, and bordered PAYMENT INSTRUCTION box printed on Employer Cover Sheets, plus your Local Holidays list for printable Rate Sheets. Individual Rate Sheets can also override these fields."
          />
          <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
            Certification: {hasCustomCert ? 'Custom' : 'Standard Template'}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
            Payment Box: {hasCustomPay ? 'Custom' : 'Standard Template'}
          </span>
          <span className="rounded-full border border-cyan-500/40 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
            {holidaysCount} Local Holiday{holidaysCount === 1 ? '' : 's'}
          </span>
        </div>
        {!expanded && (
          <span className="text-xs text-slate-200">
            Click to edit Employer Cover Sheet footer &amp; printable Rate Sheet holidays
          </span>
        )}
      </div>

      {expanded && (
        <div className="border-t border-slate-800 p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-slate-300">
              Scoped to{' '}
              <strong className="text-cyan-200">
                {orgSettings?.org_name || orgSettings?.local_code || 'Active Organization'}
              </strong>
              . Leave a text box blank to use the dynamic standard template, or customize freely.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-bold text-slate-200 hover:border-cyan-400/60"
              >
                <Eye className="h-3.5 w-3.5 text-cyan-300" />
                <span>{showPreview ? 'Hide Preview' : 'Show Preview'}</span>
              </button>
              <button
                type="button"
                disabled={saving || !orgSettings?.id}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Defaults'}</span>
              </button>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`rounded-lg border px-3 py-2 font-semibold ${
                statusMsg.startsWith('Error') || statusMsg.startsWith('Save failed')
                  ? 'border-rose-500/60 bg-rose-950/70 text-rose-200'
                  : 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
              }`}
            >
              {statusMsg}
            </div>
          )}

          <div className={`grid grid-cols-1 gap-4 ${showPreview ? 'lg:grid-cols-12' : ''}`}>
            {/* Left: Editable Fields */}
            <div className={`${showPreview ? 'lg:col-span-7' : ''} space-y-3`}>
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-[11px] text-slate-300">
                <span className="font-semibold text-slate-400">Dynamic Tokens:</span>
                {COVER_SHEET_TOKENS.map((t) => (
                  <span
                    key={t.token}
                    title={`Auto-fills ${t.label} from Organization Information`}
                    className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10.5px] text-cyan-200"
                  >
                    {t.token}
                  </span>
                ))}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="org-cover-cert"
                    className="font-bold text-amber-300"
                  >
                    Certification, Trust Remittance &amp; 15-Day Payment Paragraphs
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCertDraft(STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset to Standard Template</span>
                  </button>
                </div>
                <textarea
                  id="org-cover-cert"
                  rows={5}
                  value={effectiveCert}
                  onChange={(e) => {
                    setStatusMsg(null)
                    setCertDraft(e.target.value)
                  }}
                  placeholder={STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE}
                  className="w-full rounded-lg border-2 border-slate-500 bg-slate-800 p-2.5 text-sm font-medium text-white placeholder-slate-300 focus:border-cyan-300 focus:bg-slate-800 focus:outline-none"
                />
                <p className="text-xs text-slate-200">
                  Printed directly above the X signature lines on Employer Cover Sheets. Separate paragraphs with a blank line.
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="org-cover-pay"
                    className="font-bold text-amber-300"
                  >
                    PAYMENT INSTRUCTION Box Text
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPayDraft(STANDARD_COVER_SHEET_PAYMENT_TEMPLATE)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset to Standard Template</span>
                  </button>
                </div>
                <textarea
                  id="org-cover-pay"
                  rows={4}
                  value={effectivePay}
                  onChange={(e) => {
                    setStatusMsg(null)
                    setPayDraft(e.target.value)
                  }}
                  placeholder={STANDARD_COVER_SHEET_PAYMENT_TEMPLATE}
                  className="w-full rounded-lg border-2 border-slate-500 bg-slate-800 p-2.5 text-sm font-medium text-white placeholder-slate-300 focus:border-cyan-300 focus:bg-slate-800 focus:outline-none"
                />
                <p className="text-xs text-slate-200">
                  Printed inside the double-bordered PAYMENT INSTRUCTION box at the bottom of the Employer Cover Sheet.
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="org-local-holidays"
                    className="font-bold text-cyan-300"
                  >
                    Local Holidays (4-Column Grid on Printable Rate Sheets)
                  </label>
                  <button
                    type="button"
                    onClick={() => setHolidaysDraft(DEFAULT_LOCAL_HOLIDAYS.join('\n'))}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Standard Holidays</span>
                  </button>
                </div>
                <textarea
                  id="org-local-holidays"
                  rows={3}
                  value={effectiveHolidaysText}
                  onChange={(e) => {
                    setStatusMsg(null)
                    setHolidaysDraft(e.target.value)
                  }}
                  placeholder="One holiday per line (or comma-separated)..."
                  className="w-full rounded-lg border-2 border-slate-500 bg-slate-800 p-2.5 text-sm font-medium text-white placeholder-slate-300 focus:border-cyan-300 focus:bg-slate-800 focus:outline-none"
                />
              </div>
            </div>

            {/* Right: Live Print Footer Preview */}
            {showPreview && (
              <div className="lg:col-span-5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Live Employer Cover Sheet Footer Preview</span>
                  <span className="text-cyan-300">
                    {effectiveCert.trim() || effectivePay.trim() ? 'Custom Text' : 'Standard Default'}
                  </span>
                </div>
                <div className="rounded-lg border-2 border-slate-600 bg-white p-4 font-serif text-[10.5px] leading-snug text-black shadow-lg">
                  <div className="border-b border-black pb-1 mb-2 text-center">
                    <div className="font-bold text-xs uppercase">
                      {orgSettings?.org_name || 'Organization Name'}
                    </div>
                    {orgSettings?.office_address && (
                      <div className="text-[9.5px]">{orgSettings.office_address}</div>
                    )}
                  </div>
                  <div className="space-y-1.5 text-justify">
                    {previewParagraphs.map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4 font-bold text-[10px]">
                    <div>
                      X_____________________ Date______
                      <div className="pl-3 text-[9.5px] font-normal">
                        For {orgSettings?.org_name || 'Local'}
                      </div>
                    </div>
                    <div>
                      X_____________________ Date______
                      <div className="pl-3 text-[9.5px] font-normal">For Employer</div>
                    </div>
                  </div>
                  <div className="mt-3 border-4 border-double border-black p-2 text-[9.5px] leading-snug">
                    <div className="mb-1 text-center font-bold underline">
                      PAYMENT INSTRUCTION
                    </div>
                    <div className="whitespace-pre-line">{previewResolved.paymentInstruction}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
