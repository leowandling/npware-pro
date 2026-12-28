'use client'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Lock, Search, X } from 'lucide-react'
import { SKILL_EDIT_RESTRICTED_TOOLTIP } from '@/lib/skillPermissions'
import { useSkillEditPermission } from '@/lib/useSkillEditPermission'
import type { TableRow } from '@/lib/supabase'

type InfractionWithShow = TableRow<'crew_infractions'> & {
  shows?: Pick<TableRow<'shows'>, 'project_name' | 'job_number'> | null
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default function MyProfilePage() {
  const [members, setMembers] = useState<TableRow<'crew_members'>[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [isTechOnly, setIsTechOnly] = useState(false)
  const [infractions, setInfractions] = useState<InfractionWithShow[]>([])
  const [allSkills, setAllSkills] = useState<Array<{ id: number; skill_name: string }>>([])
  const [assignedSkillIds, setAssignedSkillIds] = useState<Set<number>>(new Set())
  const [skillSearch, setSkillSearch] = useState('')
  const [savingSkills, setSavingSkills] = useState(false)
  const [skillError, setSkillError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState('')
  const skillPerm = useSkillEditPermission(supabase)

  useEffect(() => {
    Promise.all([fetchAllCrew<TableRow<'crew_members'>>(supabase), supabase.auth.getUser()]).then(async ([data, authRes]) => {
      const list = data || []
      setMembers(list)
      const uid = authRes?.data?.user?.id
      const self = uid ? list.find((m) => m.auth_user_id === uid) : null
      const localRole = typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null
      if (self) {
        setSelectedId(self.id)
        if (localRole === 'TECH' || (self.role || '').toUpperCase() === 'TECH') setIsTechOnly(true)
      } else if (list.length > 0) {
        setSelectedId(list[0].id)
      }
    })
  }, [])

  useEffect(() => {
    let active = true
    if (!selectedId) {
      void Promise.resolve().then(() => {
        if (active) {
          setInfractions([])
          setAssignedSkillIds(new Set())
        }
      })
      return () => {
        active = false
      }
    }
    void Promise.all([
      supabase
        .from('crew_infractions')
        .select('*, shows(project_name, job_number)')
        .eq('employee_id', selectedId)
        .order('infraction_date', { ascending: false }),
      supabase.from('skills').select('id, skill_name').neq('active', false).order('skill_name'),
      supabase.from('employee_skills').select('skill_id').eq('employee_id', selectedId),
    ]).then(([infRes, skRes, empSkRes]) => {
      if (!active) return
      setInfractions(infRes.data || [])
      setAllSkills((skRes.data || []) as Array<{ id: number; skill_name: string }>)
      setAssignedSkillIds(
        new Set((empSkRes.data || []).map((r) => Number(r.skill_id)).filter(Number.isFinite))
      )
      setSkillError(null)
    })
    return () => {
      active = false
    }
  }, [selectedId])

  const me = members.find((m) => m.id === selectedId)
  const canEditOwnSkills = Boolean(me && skillPerm.canEditSkillsFor(me.id))

  async function toggleProfileSkill(skillId: number) {
    if (!me || !canEditOwnSkills || savingSkills) return
    setSavingSkills(true)
    setSkillError(null)
    const alreadyHas = assignedSkillIds.has(skillId)
    if (alreadyHas) {
      const { error } = await supabase
        .from('employee_skills')
        .delete()
        .eq('employee_id', me.id)
        .eq('skill_id', skillId)
      setSavingSkills(false)
      if (error) {
        setSkillError(`Could not remove skill: ${error.message}`)
        return
      }
      setAssignedSkillIds((prev) => {
        const next = new Set(prev)
        next.delete(skillId)
        return next
      })
    } else {
      const { error } = await supabase
        .from('employee_skills')
        .insert({ employee_id: me.id, skill_id: skillId, priority_tier: 1 })
      setSavingSkills(false)
      if (error) {
        setSkillError(`Could not add skill: ${error.message}`)
        return
      }
      setAssignedSkillIds((prev) => new Set(prev).add(skillId))
    }
  }

  async function toggle911() {
    if (!me) return
    const next = !me.available_911
    const now = new Date().toISOString()
    await supabase.from('crew_members').update({ available_911: next, available_911_updated_at: now }).eq('id', me.id)
    setMembers((prev) => prev.map((m) => (m.id === me.id ? { ...m, available_911: next, available_911_updated_at: now } : m)))
    setSavedMsg(next ? 'You are now ON the 911 Emergency Callout list!' : '911 Emergency Callout turned OFF.')
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-white">My Profile &amp; 911 Availability</h1>
            <p className="text-xs text-slate-400">Manage your emergency last-minute dispatch status and view your record</p>
          </div>
          {!isTechOnly && (
            <select value={selectedId} onChange={(e) => { setSelectedId(e.target.value); setSavedMsg('') }} className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white">
              {members.map((m) => <option key={m.id} value={m.id}>{m.last_name || ''}, {m.first_name || m.full_name} (#{m.sen_number || '?'})</option>)}
            </select>
          )}
        </div>

        {me && (
          <div className="mt-5 space-y-4 border-t border-slate-800 pt-4">
            <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-slate-900 p-4">
              <div>
                <div className="text-sm font-bold text-white">Available for 911 Emergency Calls</div>
                <div className="mt-0.5 text-xs text-slate-400">Places you at the top of the dispatcher 911 board for last-minute fills.</div>
              </div>
              <button type="button" onClick={toggle911} className={`rounded-full px-4 py-2 text-xs font-black transition ${me.available_911 ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'}`}>
                {me.available_911 ? '911 ON ?' : '911 OFF'}
              </button>
            </div>
            {savedMsg && <div className="rounded bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-300">{savedMsg}</div>}
            <div className="grid grid-cols-2 gap-3 text-xs text-slate-300">
              <div className="rounded bg-slate-900 p-3"><span className="text-slate-400">Seniority #:</span> <strong className="text-amber-400">#{me.sen_number || '?'}</strong></div>
              <div className="rounded bg-slate-900 p-3"><span className="text-slate-400">Phone:</span> <strong className="text-white">{me.phone || 'Not set'}</strong></div>
              <div className="rounded bg-slate-900 p-3"><span className="text-slate-400">Email:</span> <strong className="text-white">{me.email || 'Not set'}</strong></div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">
                  Assigned Skills ({assignedSkillIds.size})
                </h2>
                {!canEditOwnSkills && (
                  <span
                    title={SKILL_EDIT_RESTRICTED_TOOLTIP}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[10px] font-semibold text-slate-400"
                  >
                    <Lock className="h-3 w-3 text-amber-400" />
                    <span>{SKILL_EDIT_RESTRICTED_TOOLTIP}</span>
                  </span>
                )}
              </div>

              {skillError && (
                <div className="rounded border border-rose-500/60 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200">
                  {skillError}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {allSkills.filter((s) => assignedSkillIds.has(s.id)).length === 0 ? (
                  <span className="text-xs italic text-slate-500">No skills assigned yet.</span>
                ) : canEditOwnSkills ? (
                  allSkills
                    .filter((s) => assignedSkillIds.has(s.id))
                    .map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        disabled={savingSkills}
                        onClick={() => void toggleProfileSkill(sk.id)}
                        title={`Remove ${sk.skill_name}`}
                        className="inline-flex items-center gap-1 rounded-full bg-cyan-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                      >
                        <span>{sk.skill_name}</span>
                        <X className="h-3 w-3" />
                      </button>
                    ))
                ) : (
                  allSkills
                    .filter((s) => assignedSkillIds.has(s.id))
                    .map((sk) => (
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

              {canEditOwnSkills && (
                <>
                  <div className="relative flex items-center">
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
                  <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1">
                    {allSkills
                      .filter(
                        (s) =>
                          !assignedSkillIds.has(s.id) &&
                          (!skillSearch.trim() ||
                            s.skill_name.toLowerCase().includes(skillSearch.toLowerCase()))
                      )
                      .map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          disabled={savingSkills}
                          onClick={() => void toggleProfileSkill(sk.id)}
                          className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400 hover:text-white disabled:opacity-50"
                        >
                          + {sk.skill_name}
                        </button>
                      ))}
                  </div>
                </>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">My Infractions <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-normal text-slate-400">Read-Only</span></h2>
                  <p className="text-[11px] text-slate-400">Official steward &amp; dispatch attendance/conduct log on file. Contact a Steward or Business Rep for disputes.</p>
                </div>
                <span className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${infractions.filter((r) => !r.resolved).length ? 'bg-rose-950 text-rose-300 border border-rose-500/40' : 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'}`}>
                  {infractions.filter((r) => !r.resolved).length} Active / {infractions.length} Total
                </span>
              </div>

              {infractions.length === 0 ? (
                <div className="rounded border border-slate-800 bg-slate-950/60 px-3 py-3 text-xs text-slate-400">No infractions on file.</div>
              ) : (
                <div className="divide-y divide-slate-800 rounded border border-slate-800 bg-slate-950/60">
                  {infractions.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-200">{r.infraction_date}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-bold text-amber-300">{r.category}</span>
                          {r.severity && <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{r.severity}</span>}
                          {r.shows?.project_name && <span className="text-cyan-300">&bull; {r.shows.project_name} {r.shows.job_number ? `(#${r.shows.job_number})` : ''}</span>}
                        </div>
                        {r.notes && <p className="text-slate-300">{r.notes}</p>}
                      </div>
                      <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${r.resolved ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}`}>
                        {r.resolved ? 'Resolved' : 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
