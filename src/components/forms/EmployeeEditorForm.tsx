'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Lock } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { EmployeeJobHistory } from '@/components/EmployeeJobHistory'
import { SKILL_EDIT_RESTRICTED_TOOLTIP } from '@/lib/skillPermissions'
import { useSkillEditPermission } from '@/lib/useSkillEditPermission'
import { useUserPermissions } from '@/lib/useUserRole'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface EmployeeEditorRecord {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  phone?: string | null
  email?: string | null
  sen_number?: number | null
  doh?: string | null
  cs_notes?: string | null
  is_overhire?: boolean | null
  is_committee_member?: boolean | null
  roster_classification?: string | null
  notify_enabled?: boolean | null
  available_911?: boolean | null
  active?: boolean | null
  address?: string | null
  city?: string | null
  state?: string | null
  postal_code?: string | null
  emergency_contact_name?: string | null
  emergency_contact_phone?: string | null
  osha_expiry?: string | null
  forklift_expiry?: string | null
  cdl_class?: string | null
  certifications?: string | null
}

export interface EmployeeSkillOption {
  id: string | number
  skill_name: string
  skill_code?: string | null
}

export interface RosterClassificationOption {
  code: string
  label: string
}

const FALLBACK_ROSTER_CLASSIFICATIONS: RosterClassificationOption[] = [
  { code: 'member', label: 'Member' },
  { code: 'apprentice', label: 'Apprentice' },
  { code: 'sister_local', label: 'Sister Local' },
  { code: 'overhire', label: 'Overhire' },
  { code: 'probationary', label: 'Probationary' },
  { code: 'do_not_dispatch', label: 'Do Not Dispatch' },
]

function normalizeRosterClassification(val: string | null | undefined): string | null {
  if (!val) return null
  const cleaned = String(val).trim().toLowerCase()
  if (!cleaned) return null
  const mapping: Record<string, string> = {
    member: 'member',
    apprentice: 'apprentice',
    sister_local: 'sister_local',
    'sister local': 'sister_local',
    overhire: 'overhire',
    probationary: 'probationary',
    do_not_dispatch: 'do_not_dispatch',
    'do not dispatch': 'do_not_dispatch',
    dnd: 'do_not_dispatch',
    m: 'member',
    o: 'overhire',
  }
  if (mapping[cleaned]) return mapping[cleaned]
  const validCodes = ['member', 'apprentice', 'sister_local', 'overhire', 'probationary', 'do_not_dispatch']
  if (validCodes.includes(cleaned)) return cleaned
  return 'member'
}

export interface EmployeeEditorFormProps {
  emp: EmployeeEditorRecord
  allSkills: EmployeeSkillOption[]
  assignedSkillIds: Array<string | number>
  /** Explicit override for edit permissions; defaults to active user's role permission. */
  canEdit?: boolean
  /** Explicit override for rate visibility in the Job History tab; defaults to Admin/Payroll. */
  canViewRates?: boolean
  /** Set false when rendered inside a SlideOverDrawer that already renders the title header. */
  showHeader?: boolean
  onSave?: () => void
  onCancel?: () => void
}

/**
 * Standalone Employee Profile, Skills & Job History form (zero fixed overlay/backdrop markup).
 * Usable inline in EmployeeCard or inside `SlideOverDrawer`.
 */
export function EmployeeEditorForm({
  emp,
  allSkills,
  assignedSkillIds,
  canEdit,
  canViewRates,
  showHeader = true,
  onSave,
  onCancel,
}: EmployeeEditorFormProps) {
  const [first, setFirst] = useState(emp.first_name || '')
  const [last, setLast] = useState(emp.last_name || '')
  const [phone, setPhone] = useState(emp.phone || '')
  const [email, setEmail] = useState(emp.email || '')
  const [sen, setSen] = useState(emp.sen_number ?? '')
  const [doh, setDoh] = useState(emp.doh || '')
  const { role: appUserRole } = useUserPermissions(supabase)
  const normUserRole = String(appUserRole || '').toUpperCase()
  const canEditCsNotes = normUserRole === 'ADMIN' || normUserRole === 'DISPATCHER'
  const canViewCsNotes = canEditCsNotes || normUserRole === 'STEWARD'
  const [csNotes, setCsNotes] = useState(emp.cs_notes || '')
  const initialRoster = emp.roster_classification
    ? String(emp.roster_classification).trim().toLowerCase()
    : (emp.is_overhire ? 'overhire' : 'member')
  const [rosterClass, setRosterClass] = useState<string>(initialRoster)
  const [rosterOptions, setRosterOptions] = useState<RosterClassificationOption[]>(FALLBACK_ROSTER_CLASSIFICATIONS)
  const [isMember, setIsMember] = useState(!emp.is_overhire)
  const [isCommitteeMember, setIsCommitteeMember] = useState(Boolean(emp.is_committee_member))
  const [notify, setNotify] = useState(emp.notify_enabled !== false)
  const [avail911, setAvail911] = useState(Boolean(emp.available_911))
  const [active, setActive] = useState(emp.active !== false)
  const [address, setAddress] = useState(emp.address || '')
  const [city, setCity] = useState(emp.city || '')
  const [stateCode, setStateCode] = useState(emp.state || '')
  const [postalCode, setPostalCode] = useState(emp.postal_code || '')
  const [emgName, setEmgName] = useState(emp.emergency_contact_name || '')
  const [emgPhone, setEmgPhone] = useState(emp.emergency_contact_phone || '')
  const [oshaExp, setOshaExp] = useState(emp.osha_expiry || '')
  const [forkExp, setForkExp] = useState(emp.forklift_expiry || '')
  const [cdlClass, setCdlClass] = useState(emp.cdl_class || '')
  const [certs, setCerts] = useState(emp.certifications || '')
  const [skillSet, setSkillSet] = useState<Set<string | number>>(new Set(assignedSkillIds))
  const [skSearch, setSkSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'PROFILE' | 'HISTORY'>('PROFILE')

  const userPerms = useUserPermissions(supabase)
  const skillPerm = useSkillEditPermission(supabase)
  const effectiveCanEdit = canEdit ?? userPerms.canManageSkills
  const canEditSkills = skillPerm.canEditSkillsFor(emp.id)
  const canSaveAnything = effectiveCanEdit || canEditSkills
  const effectiveCanViewRates = canViewRates ?? (userPerms.isAdmin || userPerms.canViewFullSsn)
  const effectiveHistoryCanEdit =
    canEdit !== undefined ? canEdit && effectiveCanViewRates : effectiveCanViewRates

  useEffect(() => {
    let mounted = true
    supabase
      .from('lookup_roster_classifications')
      .select('code, label, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        if (mounted && data && data.length > 0) {
          setRosterOptions(data.map((d) => ({ code: d.code, label: d.label })))
        }
      })

    supabase
      .from('employee_skills')
      .select('skill_id')
      .eq('employee_id', emp.id)
      .then(({ data }) => {
        if (mounted && data) setSkillSet(new Set(data.map((r) => r.skill_id)))
      })
    return () => {
      mounted = false
    }
  }, [emp.id])

  function toggleSkill(id: string | number) {
    if (!canEditSkills) return
    const next = new Set(skillSet)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSkillSet(next)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!canSaveAnything) return
    setSaveError(null)
    setSaving(true)

    if (effectiveCanEdit) {
      const normalizedRoster = normalizeRosterClassification(rosterClass)
      const isUnion = normalizedRoster === 'member' || normalizedRoster === 'apprentice' || normalizedRoster === 'sister_local' || normalizedRoster === 'probationary'

      const { error: empErr } = await supabase
        .from('crew_members')
        .update({
          first_name: first.trim(),
          last_name: last.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          sen_number: sen === '' ? null : Number(sen),
          doh: doh || null,
          ...(canEditCsNotes ? { cs_notes: csNotes.trim() || null } : {}),
          is_overhire: !isUnion,
          is_committee_member: isCommitteeMember,
          roster_classification: normalizedRoster,
          home_local_code: isUnion ? '134' : null,
          notify_enabled: notify,
          available_911: avail911,
          active,
          address: address.trim() || null,
          city: city.trim() || null,
          state: stateCode.trim() || null,
          postal_code: postalCode.trim() || null,
          emergency_contact_name: emgName.trim() || null,
          emergency_contact_phone: emgPhone.trim() || null,
          osha_expiry: oshaExp || null,
          forklift_expiry: forkExp || null,
          cdl_class: cdlClass.trim() || null,
          certifications: certs.trim() || null,
        })
        .eq('id', emp.id)
      if (empErr) {
        setSaving(false)
        setSaveError(`Could not save employee profile: ${empErr.message}`)
        return
      }
    }

    if (canEditSkills) {
      const { error: delErr } = await supabase
        .from('employee_skills')
        .delete()
        .eq('employee_id', emp.id)
      if (delErr) {
        setSaving(false)
        setSaveError(`Could not update skills: ${delErr.message}`)
        return
      }
      if (skillSet.size > 0) {
        const { error: insErr } = await supabase.from('employee_skills').insert(
          [...skillSet].map((sid) => ({
            employee_id: emp.id,
            skill_id: sid,
            priority_tier: 1,
          }))
        )
        if (insErr) {
          setSaving(false)
          setSaveError(`Could not save skills: ${insErr.message}`)
          return
        }
      }
    }
    setSaving(false)
    onSave?.()
  }

  const assignedList = allSkills.filter((s) => skillSet.has(s.id))
  const availableList = allSkills.filter(
    (s) =>
      !skillSet.has(s.id) &&
      (!skSearch.trim() || s.skill_name.toLowerCase().includes(skSearch.toLowerCase()))
  )

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex flex-wrap items-center gap-3">
          {showHeader && (
            <h3 className="text-sm font-bold text-cyan-300">
              Edit Employee: {emp.last_name}, {emp.first_name}
            </h3>
          )}
          <div className="inline-flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab('PROFILE')}
              className={`rounded px-2.5 py-1 font-bold transition ${
                activeTab === 'PROFILE'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Profile &amp; Skills
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HISTORY')}
              className={`rounded px-2.5 py-1 font-bold transition ${
                activeTab === 'HISTORY'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Job History
            </button>
          </div>
        </div>
        {showHeader && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-white"
          >
            Close
          </button>
        )}
      </div>

      {activeTab === 'HISTORY' ? (
        <EmployeeJobHistory
          employeeId={String(emp.id)}
          defaultDaysFilter={90}
          canViewRates={effectiveCanViewRates}
          canEdit={effectiveHistoryCanEdit}
        />
      ) : (
        <form onSubmit={handleSave} className="space-y-3">
          {saveError && (
            <div className="rounded border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {saveError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-6">
            <input
              disabled={!effectiveCanEdit}
              value={first}
              onChange={(e) => setFirst(e.target.value)}
              placeholder="First Name"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={last}
              onChange={(e) => setLast(e.target.value)}
              placeholder="Last Name"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Cell / Phone"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email ID"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              type="number"
              step="0.1"
              value={sen}
              onChange={(e) => setSen(e.target.value)}
              placeholder="Sen #"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              type="date"
              value={doh}
              onChange={(e) => setDoh(e.target.value)}
              title="Date of Hire (DOH)"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {canViewCsNotes && (
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-amber-300">
                  CS / Dispatch Notes {canEditCsNotes ? '(Admin & Dispatch Editable)' : '(Read-only)'}
                </label>
                <textarea
                  rows={4}
                  disabled={!canEditCsNotes}
                  value={csNotes}
                  onChange={(e) => setCsNotes(e.target.value)}
                  placeholder="Internal Call Steward / Dispatch Notes (e.g., DND, Venue Badge ID, call preferences...)"
                  className="min-h-[96px] w-full rounded border border-amber-500/50 bg-slate-900 px-3 py-2 text-xs leading-relaxed text-amber-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <select
                disabled={!effectiveCanEdit}
                value={rosterClass}
                onChange={(e) => {
                  const val = e.target.value
                  setRosterClass(val)
                  const isUnion = val === 'member' || val === 'apprentice' || val === 'sister_local' || val === 'probationary'
                  setIsMember(isUnion)
                }}
                aria-label="Roster Classification"
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60 [color-scheme:dark]"
              >
                {rosterOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 px-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-amber-200">
                <input
                  disabled={!effectiveCanEdit}
                  type="checkbox"
                  checked={isCommitteeMember}
                  onChange={(e) => setIsCommitteeMember(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Committee Member (CBA Access)</span>
                <HelpBubble
                  title="Committee Member (CBA Access)"
                  align="left"
                  text="Allows named Bargaining/Executive Committee members on the roster to view all Master CBA PDFs and use Ask Your CBA."
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-200">
                <input
                  disabled={!effectiveCanEdit}
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                />{' '}
                Notify SMS/Email
              </label>
              <label className="flex items-center gap-1.5 text-amber-300">
                <input
                  disabled={!effectiveCanEdit}
                  type="checkbox"
                  checked={avail911}
                  onChange={(e) => setAvail911(e.target.checked)}
                />{' '}
                911 Opt-In
              </label>
              <label className="flex items-center gap-1.5 text-emerald-300">
                <input
                  disabled={!effectiveCanEdit}
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />{' '}
                Active
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-6">
            <input
              disabled={!effectiveCanEdit}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street Address"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60 md:col-span-2"
            />
            <input
              disabled={!effectiveCanEdit}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
              placeholder="State (CA)"
              maxLength={2}
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 uppercase text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="Zip / Postal"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <input
              disabled={!effectiveCanEdit}
              value={cdlClass}
              onChange={(e) => setCdlClass(e.target.value)}
              placeholder="CDL Class (A/B/C)"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-6">
            <input
              disabled={!effectiveCanEdit}
              value={emgName}
              onChange={(e) => setEmgName(e.target.value)}
              placeholder="Emergency Contact Name"
              className="rounded border border-rose-500/30 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60 md:col-span-2"
            />
            <input
              disabled={!effectiveCanEdit}
              value={emgPhone}
              onChange={(e) => setEmgPhone(e.target.value)}
              placeholder="Emergency Contact Phone"
              className="rounded border border-rose-500/30 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
            <label className="flex flex-col rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
              <span>OSHA Expiry</span>
              <input
                disabled={!effectiveCanEdit}
                type="date"
                value={oshaExp}
                onChange={(e) => setOshaExp(e.target.value)}
                className="bg-transparent text-xs text-white [color-scheme:dark]"
              />
            </label>
            <label className="flex flex-col rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
              <span>Forklift Expiry</span>
              <input
                disabled={!effectiveCanEdit}
                type="date"
                value={forkExp}
                onChange={(e) => setForkExp(e.target.value)}
                className="bg-transparent text-xs text-white [color-scheme:dark]"
              />
            </label>
            <input
              disabled={!effectiveCanEdit}
              value={certs}
              onChange={(e) => setCerts(e.target.value)}
              placeholder="Other Certs (ETCP, Rigging...)"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white disabled:opacity-60"
            />
          </div>

          <div className="space-y-2 rounded border border-slate-800 bg-slate-900/70 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase text-cyan-300">
                Active Assigned Skills ({assignedList.length}){' '}
                {canEditSkills ? '— Click to remove' : ''}
              </div>
              {!canEditSkills && (
                <span
                  title={SKILL_EDIT_RESTRICTED_TOOLTIP}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-400"
                >
                  <Lock className="h-3 w-3 text-amber-400" />
                  <span>{SKILL_EDIT_RESTRICTED_TOOLTIP}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {assignedList.length === 0 ? (
                <span className="text-[11px] italic text-slate-500">No skills assigned.</span>
              ) : canEditSkills ? (
                assignedList.map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => toggleSkill(sk.id)}
                    className="rounded bg-cyan-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-cyan-400"
                  >
                    {sk.skill_name} ✕
                  </button>
                ))
              ) : (
                assignedList.map((sk) => (
                  <span
                    key={sk.id}
                    title={SKILL_EDIT_RESTRICTED_TOOLTIP}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200"
                  >
                    <Lock className="h-2.5 w-2.5 text-slate-500" />
                    <span>{sk.skill_name}</span>
                  </span>
                ))
              )}
            </div>
            {canEditSkills && (
              <input
                value={skSearch}
                onChange={(e) => setSkSearch(e.target.value)}
                placeholder="Type to search & add skills..."
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-white"
              />
            )}
            {canEditSkills && (
              <div className="flex max-h-56 flex-wrap gap-1 overflow-y-auto pr-1">
                {availableList.map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => toggleSkill(sk.id)}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
                  >
                    + {sk.skill_name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {canSaveAnything && (
            <div className="flex justify-end gap-2">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-emerald-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? 'Saving...' : effectiveCanEdit ? 'Save Employee' : 'Save Skills'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  )
}

export default EmployeeEditorForm
