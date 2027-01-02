'use client'

import AdminSubNav from '@/components/AdminSubNav'
import { EmailServerSettingsCard } from '@/components/admin/EmailServerSettingsCard'
import { CustomBenefitsEditor } from '@/components/CustomBenefitsEditor'
import { HelpBubble } from '@/components/HelpBubble'
import HelpTip from '@/components/HelpTip'
import SkillAliasesManager from '@/components/SkillAliasesManager'
import { buildGoogleMapsLinks } from '@/components/VenueMapField'
import { buildDynamicPrefixList, normalizeHHMM, type AdminGlobalSettingsRecord } from '@/lib/parserCore'
import type { CustomBenefitDefinition } from '@/lib/payrollMath'
import type { ExtractedContractRules } from '@/lib/rateSheetRules'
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
import type { Json, TableRow } from '@/lib/supabase'
import { invalidateSwrCache, normalizeDispatchSortMode, SWR_KEYS, type DispatchSortMode } from '@/lib/swrCache'
import Link from 'next/link'

type VenueSummary = Pick<
  TableRow<'venues'>,
  'id' | 'venue_name' | 'address' | 'latitude' | 'longitude' | 'map_url'
>
type EmployerSummary = Pick<TableRow<'employers'>, 'id' | 'legal_name'>
type PositionSummary = Pick<TableRow<'positions'>, 'id' | 'position_title' | 'level_number'>
interface SkillSummary {
  id: number
  skill_name: string
  level_number: number
}

function asRulesObject(val: unknown): ExtractedContractRules {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as ExtractedContractRules)
    : {}
}
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const MAX_LOGO_FILE_BYTES = 5 * 1024 * 1024
const MAX_SVG_BYTES = 250 * 1024
const MAX_LOGO_DIM = 320

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.readAsDataURL(file)
  })
}

async function optimizeLogoImage(file: File): Promise<string> {
  if (file.size > MAX_LOGO_FILE_BYTES) {
    throw new Error('Logo image must be under 5 MB.')
  }
  if (file.type === 'image/svg+xml') {
    if (file.size > MAX_SVG_BYTES) {
      throw new Error('SVG logo must be under 250 KB.')
    }
    return readFileAsDataUrl(file)
  }

  const rawDataUrl = await readFileAsDataUrl(file)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, MAX_LOGO_DIM / Math.max(img.width || 1, img.height || 1))
      const width = Math.max(1, Math.round(img.width * scale))
      const height = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(rawDataUrl)
        return
      }
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'))
    img.src = rawDataUrl
  })
}

export default function AdminRulesPage() {
  const [org, setOrg] = useState<TableRow<'org_settings'> | null>(null)
  const [globalSettings, setGlobalSettings] = useState<AdminGlobalSettingsRecord>({
    default_call_end_time: '23:59',
    default_rules_json: {
      overnight_dt_start: '00:00',
      overnight_dt_end: '07:00',
      daily_ot_after_hours: 8,
      daily_dt_after_hours: 12,
      meal_penalty_after_hours: 5,
      turnaround_hours: 8,
      min_call_hours: 4,
      hour_increment: 1,
      ot_multiplier: 1.5,
      dt_multiplier: 2,
      hdt_multiplier: 2.5,
      alert_6th_day: true,
      alert_7th_day: true,
      consecutive_day_scope: 'EMPLOYER',
    },
    strip_venue_prefixes: true,
    known_venue_employer_prefixes: [],
  })
  const [prefixInput, setPrefixInput] = useState('')
  const [venues, setVenues] = useState<VenueSummary[]>([])
  const [employers, setEmployers] = useState<EmployerSummary[]>([])
  const [positions, setPositions] = useState<PositionSummary[]>([])
  const [skills, setSkills] = useState<SkillSummary[]>([])
  const [newVenueName, setNewVenueName] = useState('')
  const [newVenueCity, setNewVenueCity] = useState('')
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [savingOrg, setSavingOrg] = useState(false)
  const [showCoverPreview, setShowCoverPreview] = useState(false)
  const [holidaysDraft, setHolidaysDraft] = useState<string | null>(null)
  const logoFileInputRef = useRef<HTMLInputElement>(null)

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 3500)
  }

  const loadAll = async () => {
    setErrMsg(null)
    const [o, gs, v, emp, pos, sk] = await Promise.all([
      sb.from('org_settings').select('*').limit(1).maybeSingle(),
      sb.from('admin_global_settings').select('*').limit(1).maybeSingle(),
      sb.from('venues').select('id,venue_name,address,latitude,longitude,map_url').order('venue_name'),
      sb.from('employers').select('id,legal_name').order('legal_name'),
      sb.from('positions').select('id,position_title,level_number').order('level_number'),
      sb.from('skills').select('id,skill_name,level_number').order('level_number'),
    ])
    if (o.error) setErrMsg(`Org settings load error: ${o.error.message}`)
    else if (v.error) setErrMsg(`Venues load error: ${v.error.message}`)
    setOrg(o.data || null)
    if (gs.data) {
      const mergedRules = {
        overnight_dt_start: '00:00',
        overnight_dt_end: '07:00',
        daily_ot_after_hours: 8,
        daily_dt_after_hours: 12,
        meal_penalty_after_hours: 5,
        turnaround_hours: 8,
        min_call_hours: 4,
        hour_increment: 1,
        ot_multiplier: 1.5,
        dt_multiplier: 2,
        hdt_multiplier: 2.5,
        alert_6th_day: true,
        alert_7th_day: true,
        consecutive_day_scope: 'EMPLOYER' as const,
        ...(o.data?.default_rules_json && typeof o.data.default_rules_json === 'object'
          ? o.data.default_rules_json
          : {}),
        ...(gs.data.default_rules_json && typeof gs.data.default_rules_json === 'object'
          ? gs.data.default_rules_json
          : {}),
      }
      const prefixes = Array.isArray(gs.data.known_venue_employer_prefixes)
        ? gs.data.known_venue_employer_prefixes
        : []
      setGlobalSettings({
        id: gs.data.id,
        org_id: gs.data.org_id,
        default_call_end_time: gs.data.default_call_end_time || o.data?.default_call_end_time || '23:59',
        default_rules_json: mergedRules,
        strip_venue_prefixes: gs.data.strip_venue_prefixes !== false,
        known_venue_employer_prefixes: prefixes,
      })
      setPrefixInput(prefixes.join(', '))
    } else if (o.data) {
      setGlobalSettings((prev) => ({
        ...prev,
        org_id: o.data.org_id || undefined,
        default_call_end_time: o.data.default_call_end_time || '23:59',
        default_rules_json: {
          ...prev.default_rules_json,
          ...(o.data.default_rules_json && typeof o.data.default_rules_json === 'object'
            ? o.data.default_rules_json
            : {}),
        },
      }))
    }
    setVenues((v.data || []) as VenueSummary[])
    setEmployers((emp.data || []) as EmployerSummary[])
    setPositions((pos.data || []) as PositionSummary[])
    setSkills(
      ((sk.data || []) as Array<Pick<TableRow<'skills'>, 'id' | 'skill_name' | 'level_number'>>).map(
        (s) => ({
          id: s.id,
          skill_name: s.skill_name,
          level_number: Number(s.level_number ?? 1),
        })
      )
    )
  }

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadAll()
    })
    return () => {
      active = false
    }
  }, [])

  const knownPrefixes = useMemo(() => {
    const manual = prefixInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
    return buildDynamicPrefixList(
      venues.map((v) => String(v.venue_name || '')),
      employers.map((e) => String(e.legal_name || '')),
      manual
    )
  }, [venues, employers, prefixInput])

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !org) return

    setUploadingLogo(true)
    setErrMsg(null)
    try {
      const optimizedDataUrl = await optimizeLogoImage(file)
      const nextOrg = { ...org, logo_url: optimizedDataUrl }
      setOrg(nextOrg)
      const { error } = await sb
        .from('org_settings')
        .update({ logo_url: optimizedDataUrl })
        .eq('id', org.id)
      if (error) {
        setErrMsg(`Logo upload save failed: ${error.message}`)
      } else {
        flash('Uploaded & Saved Union Logo')
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Logo upload failed.')
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleSaveOrg = async () => {
    if (!org) return
    setSavingOrg(true)
    setErrMsg(null)

    const cleanEndTime = normalizeHHMM(
      org.default_call_end_time || globalSettings.default_call_end_time,
      '23:59'
    )
    const manualPrefixes = prefixInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)

    const orgRulesObj = asRulesObject(org.default_rules_json)
    const cleanCoverCert =
      String(
        org.cover_sheet_certification_text ??
          orgRulesObj.cover_sheet_certification_text ??
          ''
      ).trim() || null
    const cleanCoverPay =
      String(
        org.cover_sheet_payment_instruction ??
          orgRulesObj.cover_sheet_payment_instruction ??
          ''
      ).trim() || null
    const cleanHolidays =
      holidaysDraft !== null
        ? parseHolidayListInput(holidaysDraft)
        : resolveLocalHolidays({ org: org as unknown as OrgReportTemplateSource })
    const finalHolidays =
      cleanHolidays.length > 0 ? cleanHolidays : [...DEFAULT_LOCAL_HOLIDAYS]

    const dispatchSortMode: DispatchSortMode = normalizeDispatchSortMode(
      (org as Record<string, unknown>).dispatch_sort_mode ?? orgRulesObj.dispatch_sort_mode
    )

    const mergedRules = {
      ...globalSettings.default_rules_json,
      ...orgRulesObj,
      cover_sheet_certification_text: cleanCoverCert,
      cover_sheet_payment_instruction: cleanCoverPay,
      local_holidays: finalHolidays,
      dispatch_sort_mode: dispatchSortMode,
    }

    const updatedOrgPayload = {
      ...org,
      default_call_end_time: cleanEndTime,
      cover_sheet_certification_text: cleanCoverCert,
      cover_sheet_payment_instruction: cleanCoverPay,
      local_holidays: finalHolidays,
      dispatch_sort_mode: dispatchSortMode,
      default_rules_json: mergedRules as unknown as NonNullable<Json>,
    }

    let orgRes = await sb.from('org_settings').update(updatedOrgPayload as TableRow<'org_settings'>).eq('id', org.id)
    if (
      orgRes.error &&
      /(42703|PGRST204|column .* does not exist|schema cache)/i.test(orgRes.error.message)
    ) {
      const fallbackOrgPayload = { ...updatedOrgPayload } as Record<string, unknown>
      delete fallbackOrgPayload.cover_sheet_certification_text
      delete fallbackOrgPayload.cover_sheet_payment_instruction
      delete fallbackOrgPayload.local_holidays
      delete fallbackOrgPayload.dispatch_sort_mode
      orgRes = await sb.from('org_settings').update(fallbackOrgPayload as TableRow<'org_settings'>).eq('id', org.id)
    }
    if (orgRes.error) {
      setSavingOrg(false)
      setErrMsg(`Save org settings failed: ${orgRes.error.message}`)
      return
    }
    void invalidateSwrCache(SWR_KEYS.ORG_SETTINGS)
    setHolidaysDraft(null)

    const gsPayload = {
      org_id: globalSettings.org_id || org.org_id || '00000000-0000-0000-0000-000000000000',
      default_call_end_time: cleanEndTime,
      default_rules_json: mergedRules,
      strip_venue_prefixes: globalSettings.strip_venue_prefixes !== false,
      known_venue_employer_prefixes: manualPrefixes,
      updated_at: new Date().toISOString(),
    }

    const gsRes = globalSettings.id
      ? await sb.from('admin_global_settings').update(gsPayload).eq('id', globalSettings.id).select().single()
      : await sb
          .from('admin_global_settings')
          .upsert(gsPayload, { onConflict: 'org_id' })
          .select()
          .single()

    setSavingOrg(false)
    if (gsRes.error) {
      setErrMsg(`Saved org_settings, but admin_global_settings sync failed: ${gsRes.error.message}`)
      return
    }

    setOrg(updatedOrgPayload)
    if (gsRes.data) {
      setGlobalSettings({
        id: gsRes.data.id,
        org_id: gsRes.data.org_id,
        default_call_end_time: gsRes.data.default_call_end_time,
        default_rules_json: gsRes.data.default_rules_json,
        strip_venue_prefixes: gsRes.data.strip_venue_prefixes !== false,
        known_venue_employer_prefixes: Array.isArray(gsRes.data.known_venue_employer_prefixes)
          ? gsRes.data.known_venue_employer_prefixes
          : [],
      })
    }
    flash('Saved Org & Shared Global Parser Settings')
  }

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-6 text-sm text-slate-100">
      <AdminSubNav />
      <div className="flex justify-between items-center gap-2">
        <h1 className="text-xl font-bold text-white">Admin Rules Console</h1>
        {msg && (
          <span className="bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 px-3 py-1 rounded font-medium">
            {msg}
          </span>
        )}
      </div>

      {errMsg && (
        <div className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
          {errMsg}
        </div>
      )}

      {org && (
        <div className="border border-slate-700 rounded p-4 bg-slate-800 space-y-4">
          <h2 className="font-semibold text-amber-300">
            1. Organization Branding, Report Headers &amp; Defaults
          </h2>

          {/* Union Logo Upload & Preview Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700/80 bg-slate-800/60 p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-700 bg-slate-800 p-1">
                {org.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={org.logo_url}
                    alt={org.org_name || 'Union Logo'}
                    className="max-h-12 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-sm font-black tracking-wide text-amber-300">
                    {(org.badge_monogram || 'NP').toUpperCase()}
                  </span>
                )}
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-white">Union Logo Image</div>
                <div className="text-[11px] text-slate-400">
                  Displayed on the Calendar header, sidebar, and printed Steward / Employer reports.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleLogoFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoFileInputRef.current?.click()}
                className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
              </button>
              {org.logo_url && (
                <button
                  type="button"
                  onClick={async () => {
                    const { error } = await sb
                      .from('org_settings')
                      .update({ logo_url: '' })
                      .eq('id', org.id)
                    if (error) {
                      setErrMsg(`Remove logo failed: ${error.message}`)
                      return
                    }
                    setOrg({ ...org, logo_url: '' })
                    flash('Removed Union Logo')
                  }}
                  className="rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-rose-900/70 hover:text-white"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Organization Name{' '}
                <HelpTip title="Organization Name">
                  Appears in the top navigation bar, calendar header, browser tabs, and printed Steward / Employer Contribution reports (e.g., I.A.T.S.E. Local ###).
                </HelpTip>
              </span>
              <input
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.org_name || ''}
                onChange={(e) => setOrg({ ...org, org_name: e.target.value })}
                placeholder="I.A.T.S.E. Local ###"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Local # / Code{' '}
                <HelpTip title="Local Number or Short Code">
                  Short local identifier shown next to the organization name and on payroll export headers.
                </HelpTip>
              </span>
              <input
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.local_code || ''}
                onChange={(e) => setOrg({ ...org, local_code: e.target.value })}
                placeholder="Local ###"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Logo URL &amp; Monogram{' '}
                <HelpTip title="Logo Image URL">
                  Upload a logo above or paste a direct PNG/SVG logo URL for the calendar, sidebar, and report headers. If blank, the monogram badge is displayed.
                </HelpTip>
              </span>
              <div className="flex gap-2">
                <input
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                  value={org.logo_url || ''}
                  onChange={(e) => setOrg({ ...org, logo_url: e.target.value })}
                  placeholder="https://.../logo.png or Upload above"
                />
                <input
                  maxLength={3}
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-16 rounded text-center uppercase"
                  value={org.badge_monogram || ''}
                  onChange={(e) => setOrg({ ...org, badge_monogram: e.target.value })}
                  placeholder="NP"
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Office Address{' '}
                <HelpTip title="Union Hall / Office Address">
                  Printed automatically in the header block of Employer Contribution Work Sheets and remittance reports.
                </HelpTip>
              </span>
              <input
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.office_address || ''}
                onChange={(e) => setOrg({ ...org, office_address: e.target.value })}
                placeholder="Street, Suite, City, State ZIP"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Officer Title &amp; Name{' '}
                <HelpTip title="Primary Officer / Business Agent">
                  Displayed on official dispatch and steward reports (e.g., Business Agent: First Last).
                </HelpTip>
              </span>
              <div className="flex gap-2">
                <input
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-1/2 rounded"
                  value={org.officer_title || ''}
                  onChange={(e) => setOrg({ ...org, officer_title: e.target.value })}
                  placeholder="Business Agent"
                />
                <input
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-1/2 rounded"
                  value={org.officer_name || ''}
                  onChange={(e) => setOrg({ ...org, officer_name: e.target.value })}
                  placeholder="Officer Name"
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">
                Office Phone &amp; Badge Label{' '}
                <HelpTip title="Office Phone & Custom Crew ID Label">
                  Office phone printed on reports, plus the custom label for venue/employer badge numbers on crew profiles.
                </HelpTip>
              </span>
              <div className="flex gap-2">
                <input
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-1/2 rounded"
                  value={org.office_phone || ''}
                  onChange={(e) => setOrg({ ...org, office_phone: e.target.value })}
                  placeholder="(555) 555-0100"
                />
                <input
                  className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-1/2 rounded"
                  value={org.external_id_label || ''}
                  onChange={(e) => setOrg({ ...org, external_id_label: e.target.value })}
                  placeholder="Venue / Badge ID"
                />
              </div>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-slate-300 block">Default End Time</span>
              <input
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.default_call_end_time || ''}
                onChange={(e) => setOrg({ ...org, default_call_end_time: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">Job # Seed</span>
              <input
                type="number"
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.job_number_seed || 100000}
                onChange={(e) => setOrg({ ...org, job_number_seed: Number(e.target.value) })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">Job Number Format</span>
              <select
                className="border border-slate-700 bg-slate-800 text-slate-100 [color-scheme:dark] p-1.5 w-full rounded"
                value={org.job_number_format || 'YYMM0001'}
                onChange={(e) => setOrg({ ...org, job_number_format: e.target.value })}
              >
                <option value="YYMM0001">YYMM + Monthly Seq (26120001)</option>
                <option value="YYYYMM0001">YYYYMM + Monthly Seq (2026120001)</option>
                <option value="SEQUENTIAL">Sequential from Seed</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 block">Test Prefix</span>
              <input
                className="border border-slate-700 bg-slate-800 text-slate-100 p-1.5 w-full rounded"
                value={org.test_job_prefix || ''}
                onChange={(e) => setOrg({ ...org, test_job_prefix: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300 flex items-center gap-1">
                <span>Dispatch Order Mode</span>
                <HelpTip title="Dispatch Order Mode">Choose whether Dispatch &amp; Steward &ldquo;Dispatch Order&rdquo; sorts crew by Union Seniority (#Sen) or by Call List / Referral List order (for locals without seniority numbers).</HelpTip>
              </span>
              <select
                className="border border-slate-700 bg-slate-800 text-slate-100 [color-scheme:dark] p-1.5 w-full rounded"
                value={normalizeDispatchSortMode(
                  (org as Record<string, unknown>).dispatch_sort_mode ??
                    asRulesObject(org.default_rules_json).dispatch_sort_mode
                )}
                onChange={(e) =>
                  setOrg({
                    ...org,
                    dispatch_sort_mode: normalizeDispatchSortMode(e.target.value),
                  } as TableRow<'org_settings'>)
                }
              >
                <option value="SENIORITY">Seniority (#Sen Ascending)</option>
                <option value="CALL_LIST">Call List / Referral List Order</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-4 pt-1 text-slate-200">
            {(
              [
                { key: 'enable_union_seniority', label: 'union seniority' },
                { key: 'enable_all_hands_toggle', label: 'all hands toggle' },
                { key: 'enable_steward_grid', label: 'steward grid' },
                { key: 'enable_tech_portal', label: 'tech portal' },
                { key: 'show_calendar_calls', label: 'show calendar calls & crew to non-admins' },
                { key: 'ssn_mask_default', label: 'mask SSNs to L4 (***-**-1234) by default' },
              ] as const
            ).map(({ key, label }) => (
              <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={key === 'show_calendar_calls' || key === 'ssn_mask_default' ? org[key] !== false : !!org[key]}
                  onChange={(e) => setOrg({ ...org, [key]: e.target.checked })}
                />
                <span>{label}</span>
              </label>
            ))}
            <label className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/35 px-2.5 py-1 font-semibold text-cyan-200 cursor-pointer">
              <input
                type="checkbox"
                checked={org.show_cbas_to_dispatch !== false}
                onChange={(e) => setOrg({ ...org, show_cbas_to_dispatch: e.target.checked })}
                className="accent-cyan-400"
              />
              <span>Show Master CBAs &amp; &ldquo;Ask Your CBA&rdquo; to Dispatch</span>
              <HelpBubble
                title="Dispatch Master CBA Visibility"
                align="left"
                text="When ON, Dispatchers can select Master CBAs on Jobs, view linked CBA PDFs, and use Ask Your CBA on Dispatch screens. Turn OFF to restrict Master CBAs to Admins, Named Committee Members, and Stewards assigned to their own show."
              />
            </label>
            <Link
              href="/admin/users"
              className="rounded border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-0.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900"
            >
              Manage Roles &amp; Committee CBA Access &rarr;
            </Link>
          </div>

          {/* Global Rate Sheet Defaults (inherited by contracts unless overridden in contract rules_json) */}
          <div className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-cyan-300">
                  Admin Global Rate Sheet Defaults (Inherited by All Rate Sheets)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Contracts automatically inherit these defaults unless overridden inside each Rate Sheet.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-amber-200 font-semibold">
                <span>Expiry Alert Window (Days):</span>
                <input
                  type="number"
                  min={7}
                  max={365}
                  className="w-20 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-center font-mono text-white"
                  value={org.rate_sheet_expiry_alert_days ?? 90}
                  onChange={(e) =>
                    setOrg({
                      ...org,
                      rate_sheet_expiry_alert_days: Math.max(1, Number(e.target.value || 90)),
                    })
                  }
                />
              </label>
            </div>

            {(() => {
              const gRules: ExtractedContractRules = {
                ...globalSettings.default_rules_json,
                ...asRulesObject(org.default_rules_json),
              }
              const setGRule = (k: string, v: unknown) => {
                const next: ExtractedContractRules = { ...gRules, [k]: v }
                setOrg({ ...org, default_rules_json: next as unknown as NonNullable<Json> })
                setGlobalSettings((prev) => ({ ...prev, default_rules_json: next }))
              }
              return (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Daily OT After (h)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={1}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.daily_ot_after_hours ?? 8}
                        onChange={(e) => setGRule('daily_ot_after_hours', Number(e.target.value || 8))}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Daily DT After (h)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={1}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.daily_dt_after_hours ?? 12}
                        onChange={(e) => setGRule('daily_dt_after_hours', Number(e.target.value || 12))}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Meal Penalty (h)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={1}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.meal_penalty_after_hours ?? 5}
                        onChange={(e) => setGRule('meal_penalty_after_hours', Number(e.target.value || 5))}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Turnaround (h)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.turnaround_hours ?? 8}
                        onChange={(e) => setGRule('turnaround_hours', Number(e.target.value || 8))}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Min Call (h)</span>
                      <input
                        type="number"
                        step="0.5"
                        min={1}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.min_call_hours ?? 4}
                        onChange={(e) => setGRule('min_call_hours', Number(e.target.value || 4))}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400 block">Hour Increment</span>
                      <select
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-cyan-200"
                        value={Number(gRules.hour_increment || 1)}
                        onChange={(e) => setGRule('hour_increment', Number(e.target.value))}
                      >
                        <option value={1}>1.0 hr</option>
                        <option value={0.5}>0.5 hr</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <span className="text-slate-300">Overnight DT Start</span>
                      <input
                        className="w-20 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.overnight_dt_start || '00:00'}
                        onChange={(e) => setGRule('overnight_dt_start', e.target.value)}
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="text-slate-300">End</span>
                      <input
                        className="w-20 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-white"
                        value={gRules.overnight_dt_end || '07:00'}
                        onChange={(e) => setGRule('overnight_dt_end', e.target.value)}
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="text-slate-300">6th/7th Scope</span>
                      <select
                        className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-cyan-200"
                        value={gRules.consecutive_day_scope || 'BOTH'}
                        onChange={(e) => setGRule('consecutive_day_scope', e.target.value)}
                      >
                        <option value="OFF">Off</option>
                        <option value="EMPLOYER">Employer-Wide</option>
                        <option value="NAMED_EVENT">Matching / Similar Event Names</option>
                        <option value="BOTH">Both</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gRules.alert_6th_day !== false}
                        onChange={(e) => setGRule('alert_6th_day', e.target.checked)}
                      />
                      <span>6th Day Alert</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gRules.alert_7th_day !== false}
                        onChange={(e) => setGRule('alert_7th_day', e.target.checked)}
                      />
                      <span>7th Day Alert</span></label><label className="flex items-center gap-1.5 cursor-pointer text-emerald-300"><input type="checkbox" checked={gRules.consolidate_in_show_out_crew !== false} onChange={(e) => setGRule('consolidate_in_show_out_crew', e.target.checked)} /><span>Single Daily Row: In + Show + Out Crew</span>
                    </label>
                  </div>

                  {/* Shared AI Parser Hygiene (synced to admin_global_settings) */}
                  <div className="rounded border border-cyan-900/50 bg-slate-800/70 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-cyan-300">
                        AI Parser Prefix Cleanup (Global Settings)
                      </span>
                      <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                        <input
                          type="checkbox"
                          checked={globalSettings.strip_venue_prefixes !== false}
                          onChange={(e) =>
                            setGlobalSettings((prev) => ({
                              ...prev,
                              strip_venue_prefixes: e.target.checked,
                            }))
                          }
                        />
                        <span>Strictly strip venue &amp; employer prefixes from skill names</span>
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-400 block">
                        Extra Custom Prefixes to Strip (comma-separated — all Venues &amp; Employers are already stripped automatically)
                      </span>
                      <input
                        value={prefixInput}
                        onChange={(e) => setPrefixInput(e.target.value)}
                        placeholder="e.g. SJCC, Arena, Convention, Ballroom"
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-white"
                      />
                    </label>
                  </div>
                </div>
              )
            })()}

            <CustomBenefitsEditor
              title="Org Global Default Benefit Funds"
              subtitle="Optional extra funds available to import into any Rate Sheet (% Gross, % ST, Flat $/Hr, Flat $/Call)."
              benefits={
                Array.isArray(org.default_custom_benefits)
                  ? (org.default_custom_benefits as unknown as CustomBenefitDefinition[])
                  : []
              }
              onChange={(next) =>
                setOrg({ ...org, default_custom_benefits: next as unknown as NonNullable<Json> })
              }
            />
          </div>

          {/* Employer Cover Sheet Footer & Local Holidays (Organization Information) */}
          {(() => {
            const orgRulesObj = asRulesObject(org.default_rules_json)
            const certValue = String(
              org.cover_sheet_certification_text ??
                orgRulesObj.cover_sheet_certification_text ??
                ''
            )
            const payValue = String(
              org.cover_sheet_payment_instruction ??
                orgRulesObj.cover_sheet_payment_instruction ??
                ''
            )
            const holidaysValue =
              holidaysDraft !== null
                ? holidaysDraft
                : resolveLocalHolidays({
                    org: org as unknown as OrgReportTemplateSource,
                  }).join('\n')
            const resolvedPreview = resolveCoverSheetTexts({
              org: {
                ...(org as unknown as OrgReportTemplateSource),
                cover_sheet_certification_text: certValue.trim() || null,
                cover_sheet_payment_instruction: payValue.trim() || null,
              },
            })
            const previewParagraphs = resolvedPreview.certificationText
              .split(/\n\s*\n/)
              .map((p) => p.trim())
              .filter(Boolean)

            const updateCoverField = (
              field: 'cover_sheet_certification_text' | 'cover_sheet_payment_instruction',
              val: string
            ) => {
              const nextRules = {
                ...orgRulesObj,
                [field]: val.trim() ? val : null,
              }
              setOrg({
                ...org,
                [field]: val || null,
                default_rules_json: nextRules as unknown as NonNullable<Json>,
              })
            }

            const resetBothToStandardTemplate = () => {
              const nextRules = {
                ...orgRulesObj,
                cover_sheet_certification_text: STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE,
                cover_sheet_payment_instruction: STANDARD_COVER_SHEET_PAYMENT_TEMPLATE,
              }
              setOrg({
                ...org,
                cover_sheet_certification_text: STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE,
                cover_sheet_payment_instruction: STANDARD_COVER_SHEET_PAYMENT_TEMPLATE,
                default_rules_json: nextRules as unknown as NonNullable<Json>,
              })
            }

            return (
              <div className="rounded-lg border border-cyan-500/40 bg-slate-800/60 p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-amber-300">
                      Employer Cover Sheet Default Footer &amp; Local Holidays
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Printed on all Employer Cover Sheets unless overridden on an individual Rate Sheet. Supports dynamic organization tokens below so zero contact info is hardcoded.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={resetBothToStandardTemplate}
                      className="rounded border border-amber-400/60 bg-amber-950/60 px-2.5 py-1 font-bold text-amber-200 hover:bg-amber-900/70"
                    >
                      Reset to Standard Template
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCoverPreview((v) => !v)}
                      className="rounded border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1 font-bold text-cyan-200 hover:bg-cyan-900/70"
                    >
                      {showCoverPreview ? 'Hide Live Preview' : 'Preview Cover Sheet Footer'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
                  <span className="font-semibold text-slate-400">Dynamic Tokens:</span>
                  {COVER_SHEET_TOKENS.map((t) => (
                    <span
                      key={t.token}
                      title={`Auto-fills ${t.label} from Organization Information above`}
                      className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10.5px] text-cyan-200"
                    >
                      {t.token}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-200 block">
                      Certification, Trust Deadlines &amp; Payment Terms (Above Signature Lines)
                    </span>
                    <textarea
                      rows={5}
                      value={certValue}
                      onChange={(e) =>
                        updateCoverField('cover_sheet_certification_text', e.target.value)
                      }
                      placeholder={STANDARD_COVER_SHEET_CERTIFICATION_TEMPLATE}
                      className="w-full rounded border border-slate-700 bg-slate-800 p-2 text-xs text-slate-100 placeholder-slate-100 placeholder:opacity-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-200 block">
                      PAYMENT INSTRUCTION Box Text (Bordered Footer Box)
                    </span>
                    <textarea
                      rows={5}
                      value={payValue}
                      onChange={(e) =>
                        updateCoverField('cover_sheet_payment_instruction', e.target.value)
                      }
                      placeholder={STANDARD_COVER_SHEET_PAYMENT_TEMPLATE}
                      className="w-full rounded border border-slate-700 bg-slate-800 p-2 text-xs text-slate-100 placeholder-slate-100 placeholder:opacity-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-200 block">
                    Recognized Local Holidays (One per line — printed in 4-column grid on Printable Rate Sheets)
                  </span>
                  <textarea
                    rows={3}
                    value={holidaysValue}
                    onChange={(e) => setHolidaysDraft(e.target.value)}
                    placeholder="One holiday per line..."
                    className="w-full rounded border border-slate-700 bg-slate-800 p-2 text-xs text-slate-100 placeholder-slate-100 placeholder:opacity-100 focus:border-cyan-400 focus:outline-none"
                  />
                </label>

                {showCoverPreview && (
                  <div className="rounded-lg border-2 border-slate-600 bg-white p-4 font-serif text-[10.5px] leading-snug text-black">
                    <div className="space-y-1.5 text-justify">
                      {previewParagraphs.map((para, idx) => (
                        <p key={idx} className="whitespace-pre-line">
                          {para}
                        </p>
                      ))}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-6 font-bold text-[10.5px]">
                      <div>
                        X__________________________ Date________
                        <div className="pl-3 text-[10px] font-normal">
                          For {org.org_name || 'Organization'}
                        </div>
                      </div>
                      <div>
                        X__________________________ Date________
                        <div className="pl-3 text-[10px] font-normal">For Employer</div>
                      </div>
                    </div>
                    <div className="mt-3 border-4 border-double border-black p-2 text-[10px]">
                      <div className="mb-1 text-center font-bold underline">
                        PAYMENT INSTRUCTION
                      </div>
                      <div className="whitespace-pre-line">
                        {resolvedPreview.paymentInstruction}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          <button
            type="button"
            disabled={savingOrg}
            onClick={handleSaveOrg}
            className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded font-semibold disabled:opacity-50"
          >
            {savingOrg ? 'Saving...' : 'Save Org Rules'}
          </button>
        </div>
      )}

      {org && (
        <EmailServerSettingsCard
          org={org}
          onUpdateOrg={setOrg}
          supabaseClient={sb}
          flash={flash}
        />
      )}

      <div className="border border-slate-700 rounded p-4 bg-slate-800 text-slate-100 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-amber-300">2. Venues Directory ({venues.length})</h2>
          <span className="text-xs text-slate-400">
            Dispatchers pick any Employer &amp; Venue freely on New Job
          </span>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const nm = newVenueName.trim()
            if (!nm) return
            const { data, error } = await sb
              .from('venues')
              .insert({ venue_name: nm, address: newVenueCity.trim() || null })
              .select()
              .single()
            if (error) {
              setErrMsg(`Add venue failed: ${error.message}`)
              return
            }
            if (data) {
              setVenues(
                [...venues, data].sort((a, b) => a.venue_name.localeCompare(b.venue_name))
              )
              setNewVenueName('')
              setNewVenueCity('')
              flash('Added Venue: ' + nm)
            }
          }}
          className="flex flex-wrap gap-2 items-center bg-slate-800/60 p-2 rounded border border-slate-700"
        >
          <input
            required
            placeholder="New Venue Name..."
            className="border border-slate-700 bg-slate-800 text-slate-100 px-2.5 py-1 rounded flex-1 min-w-[160px]"
            value={newVenueName}
            onChange={(e) => setNewVenueName(e.target.value)}
          />
          <input
            placeholder="Address / City (optional)"
            className="border border-slate-700 bg-slate-800 text-slate-100 px-2.5 py-1 rounded w-48"
            value={newVenueCity}
            onChange={(e) => setNewVenueCity(e.target.value)}
          />
          <button
            type="submit"
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded font-semibold"
          >
            + Add Venue
          </button>
        </form>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-64 overflow-y-auto pr-1">
          {venues.map((v) => {
            const mapLink = buildGoogleMapsLinks({
              venueName: v.venue_name,
              address: v.address,
              latitude: v.latitude,
              longitude: v.longitude,
              mapUrl: v.map_url,
            })
            return (
              <div
                key={v.id}
                className="flex items-center justify-between gap-1.5 border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 rounded text-xs"
              >
                <span className="truncate">
                  {v.venue_name}
                  {v.address ? ` (${v.address})` : ''}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {mapLink.hasLocation && (
                    <a
                      href={mapLink.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in Google Maps"
                      className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-900 text-[10px] font-bold"
                    >
                      Map
                    </a>
                  )}
                  <button
                    type="button"
                    title="Delete Venue"
                    onClick={async () => {
                      if (!confirm('Delete venue "' + v.venue_name + '"?')) return
                      const { error } = await sb.from('venues').delete().eq('id', v.id)
                      if (error) {
                        setErrMsg(
                          'Cannot delete venue (linked to existing shows): ' + error.message
                        )
                        return
                      }
                      setVenues(venues.filter((x) => x.id !== v.id))
                      flash('Deleted Venue')
                    }}
                    className="px-1.5 py-0.5 rounded bg-red-950/70 hover:bg-red-700 text-red-200 text-[10px] font-bold"
                  >
                    &times;
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <SkillAliasesManager
        positions={positions}
        skills={skills}
        knownPrefixes={knownPrefixes}
        onFlash={flash}
        onError={setErrMsg}
      />
    </div>
  )
}
