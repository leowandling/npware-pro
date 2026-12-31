'use client'
import { fetchStewardSkillCrew } from '@/lib/stewardCrew'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { ArrowLeft, Save } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { appToast } from '@/components/AppDialogHost'
import { useCbaAccess } from '@/lib/useCbaAccess'
import { ShowNotesAndDocuments } from '@/components/ShowNotesAndDocuments'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface EditJobEmployer {
  id: string
  company_name?: string | null
  legal_name?: string | null
  name?: string | null
}

interface EditJobVenue {
  id: string
  venue_name?: string | null
  name?: string | null
  company?: string | null
}

interface EditJobMasterCba {
  id: string
  title: string
  employer_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_test?: boolean | null
}

interface EditJobRateSheet {
  id: string
  name: string
  contract_name?: string | null
  title?: string | null
  is_active?: boolean | null
  employer_id?: string | null
  parent_contract_id?: string | null
}

interface EditJobShowRow {
  id: string
  project_name: string | null
  job_number: string | null
  emp_job_number: string | null
  employer_id: string | null
  payroll_company_id: string | null
  venue_id: string | null
  master_contract_id: string | null
  rate_sheet_id: string | null
  contract_id: string | null
  start_date: string | null
  end_date: string | null
  status: string | null
  notes: string | null
}

function getEmployerName(e: EditJobEmployer | null | undefined): string {
  return e?.company_name || e?.legal_name || e?.name || ''
}

function getVenueName(v: EditJobVenue | null | undefined): string {
  return v?.venue_name || v?.name || v?.company || ''
}

export default function EditJobPage() {
  const { id: showId } = useParams() as { id: string }
  const router = useRouter()
  const cbaAccess = useCbaAccess(supabase)
  const canShowMasterCba = !cbaAccess.loaded || cbaAccess.canViewAnyCba

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [autoLinkedCbaNote, setAutoLinkedCbaNote] = useState('')

  const [employers, setEmployers] = useState<EditJobEmployer[]>([])
  const [venues, setVenues] = useState<EditJobVenue[]>([])
  const [masterContracts, setMasterContracts] = useState<EditJobMasterCba[]>([])
  const [rateSheets, setRateSheets] = useState<EditJobRateSheet[]>([])

  const [projectName, setProjectName] = useState('')
  const [jobNumber, setJobNumber] = useState('')
  const [empJobNumber, setEmpJobNumber] = useState('')
  const [employerId, setEmployerId] = useState('')
  const [payrollCompanyId, setPayrollCompanyId] = useState('')
  const [masterContractId, setMasterContractId] = useState('')
  const [rateSheetId, setRateSheetId] = useState('')
  const [venueId, setVenueId] = useState('')
  const [ownerStewardId, setOwnerStewardId] = useState('')
  const [crewOptions, setCrewOptions] = useState<Array<{ id: string; label: string }>>([])
  useEffect(() => {
    void fetchStewardSkillCrew(supabase).then((rows) => setCrewOptions(rows))
  }, [])
  const [jobCreatorLabel, setJobCreatorLabel] = useState<string | null>(null)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [status, setStatus] = useState('OPEN')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setErr('')
      const [showRes, empRes, venRes, mcRes, rsRes] = await Promise.all([
        supabase
          .from('shows')
          .select(
            'id, project_name, job_number, emp_job_number, employer_id, payroll_company_id, venue_id, master_contract_id, rate_sheet_id, contract_id, start_date, end_date, status, notes, owner_steward_id'
          )
          .eq('id', showId)
          .single(),
        supabase.from('employers').select('id, legal_name'),
        supabase.from('venues').select('id, venue_name'),
        supabase
          .from('master_contracts')
          .select('id, title, employer_id, contract_start_date, contract_end_date, is_test')
          .order('title'),
        supabase
          .from('contracts')
          .select('id, contract_name, is_active, employer_id, parent_contract_id')
          .order('contract_name'),
      ])
      if (!active) return

      if (showRes.error || !showRes.data) {
        setErr(showRes.error?.message || 'Could not load show details.')
        setLoading(false)
        return
      }

      const sh = showRes.data as EditJobShowRow
      const emps = ((empRes.data || []) as EditJobEmployer[]).sort((a, b) =>
        getEmployerName(a).localeCompare(getEmployerName(b))
      )
      const vens = ((venRes.data || []) as EditJobVenue[]).sort((a, b) =>
        getVenueName(a).localeCompare(getVenueName(b))
      )
      const mcs = ((mcRes.data || []) as EditJobMasterCba[]).sort((a, b) =>
        String(a.title || '').localeCompare(String(b.title || ''), undefined, {
          sensitivity: 'base',
        })
      )
      const sheets = ((rsRes.data || []) as Array<Omit<EditJobRateSheet, 'name'> & { name?: string | null }>).map(
        (c) => ({
          ...c,
          id: String(c.id),
          name: c.contract_name || c.name || c.title || 'Unnamed Rate Sheet',
        })
      )

      const initialSheetId = String(sh.rate_sheet_id || sh.contract_id || '')
      const initialSheet = sheets.find((s) => String(s.id) === initialSheetId)
      const initialCbaId = String(sh.master_contract_id || initialSheet?.parent_contract_id || '')

      setEmployers(emps)
      setVenues(vens)
      setMasterContracts(mcs)
      setRateSheets(sheets)

      const rawCreatorId = (sh as unknown as Record<string, unknown>).created_by as string | null | undefined
      const rawCreatedAt = (sh as unknown as Record<string, unknown>).created_at as string | null | undefined
      if (rawCreatorId) {
        void Promise.all([
          supabase.from('user_profiles').select('*').eq('user_id', rawCreatorId).maybeSingle(),
          supabase.from('user_profiles').select('*').eq('id', rawCreatorId).maybeSingle(),
          supabase.from('crew_members').select('first_name, last_name, full_name').eq('auth_user_id', rawCreatorId).maybeSingle(),
        ]).then(([p1, p2Res, cRes]) => {
          const pr = (p1.data || p2Res.data || {}) as Record<string, unknown>
          const cr = (cRes.data || {}) as Record<string, unknown>
          const nm = String(pr.full_name || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || cr.full_name || [cr.first_name, cr.last_name].filter(Boolean).join(' ') || '').trim()
          const dt = rawCreatedAt ? ` (${new Date(rawCreatedAt).toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })})` : ''
          if (nm) setJobCreatorLabel(`Created by: ${nm}${dt}`)
        })
      }
      setProjectName(sh.project_name || '')
      setOwnerStewardId(String((sh as unknown as Record<string, unknown>).owner_steward_id || ''))
      setJobNumber(sh.job_number || '')
      setEmpJobNumber(sh.emp_job_number || '')
      setEmployerId(sh.employer_id ? String(sh.employer_id) : '')
      setPayrollCompanyId(sh.payroll_company_id ? String(sh.payroll_company_id) : '')
      setMasterContractId(initialCbaId)
      setRateSheetId(initialSheetId)
      setVenueId(sh.venue_id ? String(sh.venue_id) : '')
      setStartDate(sh.start_date || '')
      setEndDate(sh.end_date || sh.start_date || '')
      setStatus(sh.status || 'OPEN')
      setNotes(sh.notes || '')
      if (!sh.master_contract_id && initialSheet?.parent_contract_id) {
        setAutoLinkedCbaNote('Linked via Rate Sheet')
      }
      setLoading(false)
    }

    void load()
    return () => {
      active = false
    }
  }, [showId])

  const visibleMasterCbas = useMemo(() => {
    const nonTest = masterContracts.filter((mc) => !mc.is_test || mc.id === masterContractId)
    if (!employerId) return nonTest
    const empMatches = nonTest.filter(
      (mc) => !mc.employer_id || String(mc.employer_id) === String(employerId) || mc.id === masterContractId
    )
    return empMatches.length > 0 ? empMatches : nonTest
  }, [masterContracts, employerId, masterContractId])

  const activeSheets = useMemo(
    () =>
      rateSheets.filter((s) => {
        if (String(s.id) === String(rateSheetId)) return true
        if (s.is_active === false) return false
        if (employerId && s.employer_id && String(s.employer_id) !== String(employerId)) return false
        if (
          masterContractId &&
          s.parent_contract_id &&
          String(s.parent_contract_id) !== String(masterContractId)
        ) {
          return false
        }
        return true
      }),
    [rateSheets, rateSheetId, employerId, masterContractId]
  )

  const selectedSheet = rateSheets.find((s) => String(s.id) === String(rateSheetId))

  function applyEmployerSelection(nextEmpId: string) {
    setEmployerId(nextEmpId)
    setPayrollCompanyId((prev) => prev || nextEmpId)

    let nextMasterId = masterContractId
    let nextAutoNote = ''
    if (nextEmpId) {
      const todayIso = new Date().toISOString().slice(0, 10)
      const empCbas = masterContracts.filter(
        (mc) => !mc.is_test && mc.employer_id && String(mc.employer_id) === String(nextEmpId)
      )
      const activeEmpCbas = empCbas.filter(
        (mc) => !mc.contract_end_date || mc.contract_end_date >= todayIso
      )
      const candidates = activeEmpCbas.length > 0 ? activeEmpCbas : empCbas
      const currentStillMatches = masterContracts.some(
        (mc) =>
          mc.id === masterContractId &&
          (!mc.employer_id || String(mc.employer_id) === String(nextEmpId))
      )
      if (candidates.length === 1) {
        nextMasterId = candidates[0].id
        nextAutoNote = 'Auto-matched to Employer'
      } else if (!currentStillMatches) {
        nextMasterId = ''
      }
    } else {
      nextMasterId = ''
    }

    const matching = rateSheets.filter((s) => {
      if (s.is_active === false) return false
      if (nextEmpId && s.employer_id && String(s.employer_id) !== String(nextEmpId)) return false
      if (nextMasterId && s.parent_contract_id && String(s.parent_contract_id) !== String(nextMasterId)) {
        return false
      }
      return true
    })
    const stillValid = matching.some((s) => String(s.id) === String(rateSheetId))
    let resolvedSheet: EditJobRateSheet | undefined
    if (!stillValid) {
      if (matching.length === 1) {
        resolvedSheet = matching[0]
        setRateSheetId(String(matching[0].id))
      } else {
        setRateSheetId('')
      }
    }

    if (!nextMasterId && resolvedSheet?.parent_contract_id) {
      nextMasterId = String(resolvedSheet.parent_contract_id)
      nextAutoNote = 'Auto-linked from Rate Sheet'
    }
    setMasterContractId(nextMasterId)
    setAutoLinkedCbaNote(nextAutoNote)
  }

  function applyMasterContractSelection(nextCbaId: string) {
    setMasterContractId(nextCbaId)
    setAutoLinkedCbaNote('')
    const matching = rateSheets.filter((s) => {
      if (s.is_active === false) return false
      if (employerId && s.employer_id && String(s.employer_id) !== String(employerId)) return false
      if (nextCbaId && s.parent_contract_id && String(s.parent_contract_id) !== String(nextCbaId)) {
        return false
      }
      return true
    })
    const linkedToCba = nextCbaId
      ? matching.filter((s) => String(s.parent_contract_id || '') === String(nextCbaId))
      : []
    const currentStillValid = matching.some((s) => String(s.id) === String(rateSheetId))
    if (!currentStillValid) {
      if (linkedToCba.length === 1) {
        setRateSheetId(String(linkedToCba[0].id))
      } else {
        setRateSheetId('')
      }
    } else if (!rateSheetId && linkedToCba.length === 1) {
      setRateSheetId(String(linkedToCba[0].id))
    }
  }

  function applyRateSheetSelection(nextSheetId: string) {
    setRateSheetId(nextSheetId)
    const found = rateSheets.find((s) => String(s.id) === String(nextSheetId))
    if (found?.parent_contract_id) {
      setMasterContractId(String(found.parent_contract_id))
      setAutoLinkedCbaNote('Auto-linked from Rate Sheet')
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!projectName.trim()) {
      setErr('Show / Event Name is required.')
      return
    }
    setSaving(true)
    setErr('')
    const { error } = await supabase
      .from('shows')
      .update({
        project_name: projectName.trim(),
        job_number: jobNumber.trim() || null,
        emp_job_number: empJobNumber.trim() || null,
        employer_id: employerId || null,
        payroll_company_id: payrollCompanyId || employerId || null,
        venue_id: venueId || null,
        owner_steward_id: ownerStewardId || null,
        master_contract_id: masterContractId || selectedSheet?.parent_contract_id || null,
        rate_sheet_id: rateSheetId || null,
        contract_id: rateSheetId || null,
        start_date: startDate || undefined,
        end_date: endDate || startDate || undefined,
        status: status || 'OPEN',
        notes: notes.trim() || null,
      })
      .eq('id', showId)
    setSaving(false)
    if (error) {
      setErr(`Save failed: ${error.message}`)
      return
    }
    appToast('Saved show settings!')
    router.push(`/dispatch/${showId}`)
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-6 text-xs text-slate-400">
        Loading job details...
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 text-xs text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link
            href={`/dispatch/${showId}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dispatch</span>
          </Link>
          <h1 className="mt-1 text-lg font-bold text-white">
            Edit Job / Show Settings
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/steward/${showId}`}
            className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
          >
            Steward Grid
          </Link>
          <Link
            href="/jobs"
            className="rounded bg-slate-800 px-3 py-1.5 font-semibold text-slate-300 hover:bg-slate-700"
          >
            All Jobs
          </Link>
        </div>
      </div>

      {err && (
        <div className="rounded-lg border border-rose-500/60 bg-rose-950/70 p-3 font-semibold text-rose-100">
          {err}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-800 bg-[#1E293B] p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">1. Employer / Client ({employers.length})</span>
            <select
              value={employerId}
              onChange={(e) => applyEmployerSelection(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white [color-scheme:dark]"
            >
              <option value="">-- Select Employer --</option>
              {employers.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {getEmployerName(emp)}
                </option>
              ))}
            </select>
          </label>

          {canShowMasterCba && (
            <label className="space-y-1">
              <span className="flex items-center justify-between gap-1 font-semibold text-cyan-300">
                <span className="inline-flex items-center gap-1.5">
                  <span>2. Master CBA ({visibleMasterCbas.length})</span>
                  <HelpBubble
                    title="Governing Master CBA"
                    align="left"
                    text="Select the governing collective bargaining agreement for this show. Powers Ask Your CBA, overtime/turnaround rules, and benefits."
                  />
                </span>
                {autoLinkedCbaNote && masterContractId && (
                  <span className="rounded border border-emerald-500/40 bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    {autoLinkedCbaNote}
                  </span>
                )}
              </span>
              <select
                value={masterContractId}
                onChange={(e) => applyMasterContractSelection(e.target.value)}
                className="w-full rounded border border-cyan-500/60 bg-slate-900 px-2.5 py-1.5 text-cyan-100 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
              >
                <option value="">-- Optional / One-Off CBA --</option>
                {visibleMasterCbas.map((mc) => (
                  <option key={mc.id} value={mc.id}>
                    {mc.title}
                    {mc.contract_start_date || mc.contract_end_date
                      ? ` (${mc.contract_start_date || '?'} → ${mc.contract_end_date || '?'})`
                      : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-1">
            <span className="font-semibold text-amber-300">
              3. Active Rate Sheet ({activeSheets.length})
            </span>
            <select
              value={rateSheetId}
              onChange={(e) => applyRateSheetSelection(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-amber-200 [color-scheme:dark]"
            >
              <option value="">-- Select Rate Sheet --</option>
              {activeSheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-300">4. Venue ({venues.length})</span>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white [color-scheme:dark]"
            >
              <option value="">-- Select Venue --</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {getVenueName(v)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 md:col-span-2">
            <span className="font-semibold text-amber-300">5. Job Steward (Show Steward)</span>
            <select
              value={ownerStewardId}
              onChange={(e) => setOwnerStewardId(e.target.value)}
              className="w-full rounded border border-amber-500/50 bg-slate-900 px-2.5 py-1.5 text-amber-100 [color-scheme:dark]"
            >
              <option value="">-- Auto-detect from Steward Call / Unassigned --</option>
              {crewOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 md:grid-cols-6">
          <label className="space-y-1 md:col-span-2">
            <span className="font-semibold text-slate-300">Show / Event Name *</span>
            <input
              required
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">Job #</span>
            <input
              value={jobNumber}
              onChange={(e) => setJobNumber(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-amber-300"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">Emp Job #</span>
            <input
              value={empJobNumber}
              onChange={(e) => setEmpJobNumber(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-cyan-300"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">Start Date *</span>
            <input
              required
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value)
                if (!endDate || endDate < e.target.value) setEndDate(e.target.value)
              }}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white [color-scheme:dark]"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">End Date *</span>
            <input
              required
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white [color-scheme:dark]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <label className="space-y-1">
            <span className="font-semibold text-slate-300">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white [color-scheme:dark]"
            >
              <option value="OPEN">OPEN</option>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          <label className="space-y-1 md:col-span-3">
            <span className="font-semibold text-slate-300">Show Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract notes, parking/dock notes, or special instructions..."
              className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-3">
          <Link
            href={`/dispatch/${showId}`}
            className="rounded border border-slate-700 bg-slate-900 px-3.5 py-1.5 font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded bg-emerald-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Job Settings'}</span>
          </button>
        </div>
      </form>

      {showId && <ShowNotesAndDocuments showId={String(showId)} />}
    </div>
  )
}
