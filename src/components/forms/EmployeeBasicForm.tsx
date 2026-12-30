'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Lock, Search, ShieldCheck, X } from 'lucide-react'
import { EmployeeJobHistory } from '@/components/EmployeeJobHistory'
import { HelpBubble } from '@/components/HelpBubble'
import { buildDynamicPrefixList, stripVenueEmployerPrefixes } from '@/lib/parserCore'
import { SKILL_EDIT_RESTRICTED_TOOLTIP } from '@/lib/skillPermissions'
import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'
import { useSkillEditPermission } from '@/lib/useSkillEditPermission'
import { useUserPermissions } from '@/lib/useUserRole'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export type PreferredContactMethod = 'sms' | 'web_push' | 'call' | 'email'

export interface EmployeeBasicRecord {
  id: string
  first_name: string
  last_name: string
  full_name?: string | null
  sen_number: number | null
  roster_classification: string
  is_overhire: boolean
  phone: string | null
  email: string | null
  notify_enabled: boolean
  preferred_contact_method?: PreferredContactMethod | null
  cs_notes: string | null
  last4_ssn?: string | null
  skill_ids?: number[]
}

export interface EmployeeBasicFormProps {
  employeeId: string
  canEdit?: boolean
  onSaved?: (updated: EmployeeBasicRecord) => void
  onCancel?: () => void
}

interface RawCrewRow {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: number | null
  roster_classification?: string | null
  is_overhire?: boolean | null
  phone?: string | null
  email?: string | null
  notify_enabled?: boolean | null
  auth_user_id?: string | null
  preferred_contact_method?: string | null
  contact_preference?: string | null
  cs_notes?: string | null
  last4_ssn?: string | null
  ssn_last4?: string | null
  ssn?: string | null
  full_ssn?: string | null
  local_id?: string | null
  [key: string]: unknown
}

interface SkillOption {
  id: number
  skill_name: string
  canonical_name: string
  skill_code?: string | null
}

const STANDARD_REFERRAL_TIERS = [
  { value: 'MEMBER', label: 'Member' },
  { value: 'OVERHIRE', label: 'Overhire / WR' },
  { value: 'A-LIST', label: 'A-List' },
  { value: 'B-LIST', label: 'B-List' },
  { value: 'C-LIST', label: 'C-List' },
  { value: 'PERMIT', label: 'Permit / Extra' },
] as const

const OVERHIRE_TIER_SET = new Set(['OVERHIRE', 'WR', 'WORK_REFERRAL', 'PERMIT', 'EXTRA'])

const CONTACT_METHOD_OPTIONS: ReadonlyArray<{
  value: PreferredContactMethod
  label: string
}> = [
  { value: 'sms', label: 'SMS / Text' },
  { value: 'web_push', label: 'App Push (Instant Work Call)' },
  { value: 'call', label: 'Phone Call' },
  { value: 'email', label: 'Email' },
]

function inferPreferredContactMethod(row: RawCrewRow): PreferredContactMethod {
  const raw = String(row.preferred_contact_method ?? row.contact_preference ?? '')
    .trim()
    .toLowerCase()
  if (raw) {
    if (/(push|web|instant|app|pwa)/.test(raw)) return 'web_push'
    if (/mail/.test(raw)) return 'email'
    if (/(call|voice|telephone)/.test(raw) && !/(sms|text)/.test(raw)) return 'call'
    if (/(sms|text|phone|cell)/.test(raw)) return 'sms'
  }
  if (row.auth_user_id && row.notify_enabled !== false) return 'web_push'
  if (row.notify_enabled === false) return 'call'
  if (row.phone) return 'sms'
  if (row.email) return 'email'
  return 'sms'
}

function cleanCanonicalSkillLabel(rawName: string, knownPrefixes: string[]): string {
  const trimmed = String(rawName || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!trimmed) return ''
  if (knownPrefixes.length === 0) return trimmed
  const stripped = stripVenueEmployerPrefixes(trimmed, knownPrefixes)
  if (!stripped || stripped.length < 2) return trimmed
  return stripped.charAt(0).toUpperCase() + stripped.slice(1)
}

/**
 * Standalone Basic Dispatch Employee Profile & Skills form (zero fixed overlay/backdrop markup).
 * Strictly masks SSN to last 4 digits (L4) and omits sensitive medical/HR fields.
 */
export function EmployeeBasicForm({
  employeeId,
  canEdit = false,
  onSaved,
  onCancel,
}: EmployeeBasicFormProps) {
  const [activeTab, setActiveTab] = useState<'BASIC' | 'HISTORY'>('BASIC')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [senNumber, setSenNumber] = useState('')
  const [referralTier, setReferralTier] = useState('MEMBER')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [preferredContact, setPreferredContact] = useState<PreferredContactMethod>('sms')
  const [dispatchNotes, setDispatchNotes] = useState('')
  const [maskedSsn, setMaskedSsn] = useState('—')
  const [rawLast4Ssn, setRawLast4Ssn] = useState<string | null>(null)

  const [hasPreferredContactColumn, setHasPreferredContactColumn] = useState(false)
  const [scopedLocalId, setScopedLocalId] = useState<string | null>(null)
  const [hasLocalIdColumn, setHasLocalIdColumn] = useState(false)

  const [skills, setSkills] = useState<SkillOption[]>([])
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<number>>(new Set())
  const [existingSkillTiers, setExistingSkillTiers] = useState<Map<number, number>>(new Map())
  const [skillSearch, setSkillSearch] = useState('')

  const { role: appUserRole } = useUserPermissions(supabase)
  const normUserRole = String(appUserRole || '').toUpperCase()
  const canEditCsNotes = normUserRole === 'ADMIN' || normUserRole === 'DISPATCHER'
  const canViewCsNotes = canEditCsNotes || normUserRole === 'STEWARD'
  const skillPerm = useSkillEditPermission(supabase)
  const canEditSkills = skillPerm.canEditSkillsFor(employeeId)
  const canSaveAnything = canEdit || canEditSkills

  useEffect(() => {
    if (!employeeId) return
    let active = true

    ;(async () => {
      setLoading(true)
      setLoadError(null)
      setFormError(null)

      const [
        authRes,
        orgRes,
        empRes,
        skillsRes,
        empSkillsRes,
        venuesRes,
        employersRes,
        globalSettingsRes,
      ] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('org_settings').select('org_id').limit(1).maybeSingle(),
        supabase.from('crew_members').select('*').eq('id', employeeId).maybeSingle(),
        supabase.from('skills').select('id, skill_name, skill_code').order('skill_name'),
        supabase
          .from('employee_skills')
          .select('skill_id, priority_tier')
          .eq('employee_id', employeeId),
        supabase.from('venues').select('venue_name').limit(300),
        supabase.from('employers').select('legal_name').limit(300),
        supabase
          .from('admin_global_settings')
          .select('known_venue_employer_prefixes')
          .limit(1)
          .maybeSingle(),
      ])

      if (!active) return

      if (empRes.error) {
        setLoadError(`Could not load technician profile: ${empRes.error.message}`)
        setLoading(false)
        return
      }
      if (!empRes.data) {
        setLoadError('Technician profile was not found.')
        setLoading(false)
        return
      }

      const row = empRes.data as RawCrewRow

      // Resolve active user's local_id (signed-in crew_members.local_id if present, else org_settings.org_id)
      let activeUserLocalId: string | null = orgRes.data?.org_id
        ? String(orgRes.data.org_id)
        : null
      if (authRes.data?.user?.id) {
        const { data: meRow } = await supabase
          .from('crew_members')
          .select('*')
          .eq('auth_user_id', authRes.data.user.id)
          .maybeSingle()
        if (!active) return
        const meLocal = (meRow as RawCrewRow | null)?.local_id
        if (meLocal) activeUserLocalId = String(meLocal)
      }

      const rowHasLocalId = Object.prototype.hasOwnProperty.call(row, 'local_id')
      const rowLocalId = row.local_id ? String(row.local_id) : null
      if (activeUserLocalId && rowLocalId && rowLocalId !== activeUserLocalId) {
        setLoadError('Access restricted: this technician belongs to a different local.')
        setLoading(false)
        return
      }

      setHasLocalIdColumn(rowHasLocalId)
      setScopedLocalId(rowLocalId || activeUserLocalId)
      setHasPreferredContactColumn(
        Object.prototype.hasOwnProperty.call(row, 'preferred_contact_method')
      )

      setFirstName(String(row.first_name || ''))
      setLastName(String(row.last_name || ''))
      setSenNumber(row.sen_number != null ? String(row.sen_number) : '')
      const resolvedTier = String(
        row.roster_classification || (row.is_overhire ? 'OVERHIRE' : 'MEMBER')
      )
        .trim()
        .toUpperCase()
      setReferralTier(resolvedTier || 'MEMBER')
      setPhone(String(row.phone || ''))
      setEmail(String(row.email || ''))
      setPreferredContact(inferPreferredContactMethod(row))
      setDispatchNotes(String(row.cs_notes || ''))

      const rawSsn = extractRawSsn(row)
      setMaskedSsn(
        formatMaskedSsn(rawSsn, {
          canViewFullSsn: false,
          maskDefault: true,
        })
      )
      setRawLast4Ssn(row.last4_ssn ? String(row.last4_ssn) : null)

      const configuredPrefixes = Array.isArray(
        globalSettingsRes.data?.known_venue_employer_prefixes
      )
        ? (globalSettingsRes.data.known_venue_employer_prefixes as string[])
        : []
      const knownPrefixes = buildDynamicPrefixList(
        (venuesRes.data || []).map((v) => String(v.venue_name || '')),
        (employersRes.data || []).map((e) => String(e.legal_name || '')),
        configuredPrefixes
      )

      const normalizedSkills: SkillOption[] = ((skillsRes.data || []) as Array<{
        id: number
        skill_name: string
        skill_code?: string | null
      }>)
        .map((sk) => ({
          id: Number(sk.id),
          skill_name: String(sk.skill_name || ''),
          canonical_name: cleanCanonicalSkillLabel(String(sk.skill_name || ''), knownPrefixes),
          skill_code: sk.skill_code ?? null,
        }))
        .sort((a, b) =>
          a.canonical_name.localeCompare(b.canonical_name, undefined, { sensitivity: 'base' })
        )

      const tierMap = new Map<number, number>()
      const assignedSet = new Set<number>()
      for (const es of empSkillsRes.data || []) {
        const sid = Number(es.skill_id)
        if (!Number.isFinite(sid)) continue
        assignedSet.add(sid)
        tierMap.set(sid, Number(es.priority_tier || 1))
      }

      setSkills(normalizedSkills)
      setSelectedSkillIds(assignedSet)
      setExistingSkillTiers(tierMap)
      setLoading(false)
    })()

    return () => {
      active = false
    }
  }, [employeeId])

  const referralTierOptions = useMemo(() => {
    const exists = STANDARD_REFERRAL_TIERS.some((t) => t.value === referralTier)
    if (exists || !referralTier) return [...STANDARD_REFERRAL_TIERS]
    return [...STANDARD_REFERRAL_TIERS, { value: referralTier, label: referralTier }]
  }, [referralTier])

  const assignedSkills = useMemo(
    () => skills.filter((s) => selectedSkillIds.has(s.id)),
    [skills, selectedSkillIds]
  )

  const availableSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase()
    return skills.filter((s) => {
      if (selectedSkillIds.has(s.id)) return false
      if (!q) return true
      return (
        s.canonical_name.toLowerCase().includes(q) ||
        s.skill_name.toLowerCase().includes(q) ||
        String(s.skill_code || '')
          .toLowerCase()
          .includes(q)
      )
    })
  }, [skills, selectedSkillIds, skillSearch])

  function toggleSkill(skillId: number) {
    if (!canEditSkills) return
    setSelectedSkillIds((prev) => {
      const next = new Set(prev)
      if (next.has(skillId)) next.delete(skillId)
      else next.add(skillId)
      return next
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSaveAnything || saving) return
    setFormError(null)

    const cleanFirst = firstName.trim()
    const cleanLast = lastName.trim()
    if (canEdit && (!cleanFirst || !cleanLast)) {
      setFormError('First Name and Last Name are required.')
      return
    }

    const cleanEmail = email.trim()
    if (canEdit && cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.')
      return
    }

    let parsedSen: number | null = null
    if (senNumber.trim() !== '') {
      const n = Number(senNumber.trim())
      if (canEdit && (!Number.isFinite(n) || n < 0)) {
        setFormError('Seniority # must be a valid non-negative number.')
        return
      }
      parsedSen = Number.isFinite(n) ? n : null
    }

    const cleanTier = referralTier.trim().toUpperCase() || 'MEMBER'
    const nextIsOverhire = OVERHIRE_TIER_SET.has(cleanTier)
    const nextNotifyEnabled = preferredContact !== 'call'
    const cleanPhone = phone.trim() || null
    const cleanNotes = dispatchNotes.trim() || null

    setSaving(true)

    if (canEdit) {
      const baseUpdate: Record<string, unknown> = {
        first_name: cleanFirst,
        last_name: cleanLast,
        sen_number: parsedSen,
        roster_classification: cleanTier,
        is_overhire: nextIsOverhire,
        phone: cleanPhone,
        email: cleanEmail || null,
        notify_enabled: nextNotifyEnabled,
        cs_notes: cleanNotes,
      }

      if (hasPreferredContactColumn) {
        baseUpdate.preferred_contact_method = preferredContact
      }

      let updateQuery = supabase.from('crew_members').update(baseUpdate).eq('id', employeeId)
      if (hasLocalIdColumn && scopedLocalId) {
        updateQuery = updateQuery.eq('local_id', scopedLocalId)
      }
      const { error: updateErr } = await updateQuery

      if (updateErr) {
        setSaving(false)
        setFormError(`Could not save profile: ${updateErr.message}`)
        return
      }
    }

    // Sync assigned skills only when current user has skill-editing permission
    const nextSkillList = Array.from(selectedSkillIds)
    if (canEditSkills) {
      const { error: delErr } = await supabase
        .from('employee_skills')
        .delete()
        .eq('employee_id', employeeId)

      if (delErr) {
        setSaving(false)
        setFormError(`Skills update failed: ${delErr.message}`)
        return
      }

      if (nextSkillList.length > 0) {
        const { error: insErr } = await supabase.from('employee_skills').insert(
          nextSkillList.map((sid) => ({
            employee_id: employeeId,
            skill_id: sid,
            priority_tier: existingSkillTiers.get(sid) ?? 1,
          }))
        )
        if (insErr) {
          setSaving(false)
          setFormError(`Skills save failed: ${insErr.message}`)
          return
        }
      }
    }

    setSaving(false)
    onSaved?.({
      id: employeeId,
      first_name: cleanFirst,
      last_name: cleanLast,
      full_name: `${cleanFirst} ${cleanLast}`.trim(),
      sen_number: parsedSen,
      roster_classification: cleanTier,
      is_overhire: nextIsOverhire,
      phone: cleanPhone,
      email: cleanEmail || null,
      notify_enabled: nextNotifyEnabled,
      preferred_contact_method: preferredContact,
      cs_notes: cleanNotes,
      last4_ssn: rawLast4Ssn,
      ...(canEditSkills ? { skill_ids: nextSkillList } : {}),
    })
  }

  if (loading) {
    return (
      <div className="space-y-3 p-1 text-xs">
        <div className="h-8 w-56 animate-pulse rounded bg-slate-800" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-10 animate-pulse rounded bg-slate-800/80" />
          ))}
        </div>
        <div className="h-24 animate-pulse rounded bg-slate-800/70" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-3 text-xs">
        <div className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-3.5 py-3 text-rose-200">
          {loadError}
        </div>
        {onCancel && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4 text-xs text-slate-100">
      {/* Top Tab Toggle + Masked SSN (L4 Only) Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveTab('BASIC')}
            className={`rounded-md px-3 py-1.5 font-bold transition ${
              activeTab === 'BASIC'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Basic Info &amp; Skills
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`rounded-md px-3 py-1.5 font-bold transition ${
              activeTab === 'HISTORY'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Recent Job History
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            title="SSN is strictly masked to the last 4 digits on dispatch views"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>SSN (L4):</span>
            <strong className="text-white">{maskedSsn}</strong>
          </span>
        </div>
      </div>

      {activeTab === 'HISTORY' ? (
        <EmployeeJobHistory
          employeeId={employeeId}
          defaultDaysFilter={30}
          canViewRates={false}
          canEdit={false}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-200">
              {formError}
            </div>
          )}

          {/* Core Dispatch Identity & Contact Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">First Name *</span>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First Name"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">Last Name *</span>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last Name"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">Seniority #</span>
              <input
                type="number"
                step="0.1"
                min={0}
                disabled={!canEdit}
                value={senNumber}
                onChange={(e) => setSenNumber(e.target.value)}
                placeholder="e.g. 142"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-amber-300 placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">Referral List Tier</span>
              <select
                disabled={!canEdit}
                value={referralTier}
                onChange={(e) => setReferralTier(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              >
                {referralTierOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">Mobile Phone</span>
              <input
                type="tel"
                disabled={!canEdit}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(555) 555-0100"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="space-y-1">
              <span className="block font-semibold text-slate-300">Email</span>
              <input
                type="email"
                disabled={!canEdit}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                <span>Preferred Contact Method</span>
                <HelpBubble
                  title="Preferred Dispatch Contact Method"
                  align="left"
                  text="Controls the contact badge shown on Dispatch candidate rows and the default channel used for work call offers and reconfirmation notices."
                />
              </span>
              <select
                disabled={!canEdit}
                value={preferredContact}
                onChange={(e) => setPreferredContact(e.target.value as PreferredContactMethod)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              >
                {CONTACT_METHOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {canViewCsNotes && (
              <label className="space-y-1 sm:col-span-2">
                <span className="block font-semibold text-amber-200">
                  CS / Dispatch Notes {canEditCsNotes ? '' : '(Read-only)'}
                </span>
                <textarea
                  rows={4}
                  disabled={!canEditCsNotes}
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  placeholder="Internal Call Steward / Dispatch notes (e.g., DND preferences, parking/dock notes, call availability)..."
                  className="min-h-[96px] w-full rounded-lg border border-amber-500/50 bg-slate-900 px-3 py-2 text-xs leading-relaxed text-amber-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                />
              </label>
            )}
          </div>

          {/* Skills Toggles (Canonical Skill Names) */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/75 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold uppercase tracking-wide text-[11px] text-cyan-300">
                Assigned Skills ({assignedSkills.length})
              </span>
              {canEditSkills ? (
                <span className="text-[11px] text-slate-400">
                  Click a skill pill to add or remove
                </span>
              ) : (
                <span
                  title={SKILL_EDIT_RESTRICTED_TOOLTIP}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-400"
                >
                  <Lock className="h-3 w-3 text-amber-400" />
                  <span>{SKILL_EDIT_RESTRICTED_TOOLTIP}</span>
                </span>
              )}
            </div>

            {assignedSkills.length === 0 ? (
              <p className="text-[11px] italic text-slate-500">No skills assigned yet.</p>
            ) : canEditSkills ? (
              <div className="flex flex-wrap gap-1.5">
                {assignedSkills.map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => toggleSkill(sk.id)}
                    title={`Remove ${sk.canonical_name}`}
                    className="inline-flex items-center gap-1 rounded-full bg-cyan-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 transition hover:bg-cyan-300"
                  >
                    <span>{sk.canonical_name}</span>
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {assignedSkills.map((sk) => (
                  <span
                    key={sk.id}
                    title={SKILL_EDIT_RESTRICTED_TOOLTIP}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200"
                  >
                    <Lock className="h-2.5 w-2.5 text-slate-500" />
                    <span>{sk.canonical_name}</span>
                  </span>
                ))}
              </div>
            )}

            {canEditSkills && (
              <>
                <div className="relative mt-1 flex items-center">
                  <input
                    type="text"
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="Search skills to add..."
                    aria-label="Search skills to add"
                    className={`w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-3.5 ${skillSearch ? 'pr-14' : 'pr-9'} text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
                  />
                  <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                    {skillSearch && (
                      <button
                        type="button"
                        onClick={() => setSkillSearch('')}
                        aria-label="Clear skill search"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
                  </div>
                </div>

                <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {availableSkills.length === 0 ? (
                    <span className="text-[11px] text-slate-500">
                      No additional skills match &ldquo;{skillSearch.trim()}&rdquo;.
                    </span>
                  ) : (
                    availableSkills.map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => toggleSkill(sk.id)}
                        className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-400 hover:bg-slate-700 hover:text-white"
                      >
                        + {sk.canonical_name}
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
              >
                {canSaveAnything ? 'Cancel' : 'Close'}
              </button>
            )}
            {canSaveAnything && (
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 font-extrabold text-slate-950 shadow-sm hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? 'Saving...' : canEdit ? 'Save Employee' : 'Save Skills'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}

export default EmployeeBasicForm
