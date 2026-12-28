'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import AdminSubNav from '@/components/AdminSubNav'
import { HelpBubble } from '@/components/HelpBubble'
import HelpTip from '@/components/HelpTip'
import {
  ELEVATED_ROLES,
  ROLE_OPTIONS,
  formatMaskedSsn,
  isElevatedRole,
  normalizeRole,
  type AppRole,
} from '@/lib/ssnGovernance'
import { useUserPermissions } from '@/lib/useUserRole'
import type { TableRow } from '@/lib/supabase'

type SecurityCrewRow = Pick<
  TableRow<'crew_members'>,
  | 'id'
  | 'first_name'
  | 'last_name'
  | 'full_name'
  | 'email'
  | 'phone'
  | 'sen_number'
  | 'role'
  | 'can_view_full_ssn'
  | 'is_committee_member'
  | 'last4_ssn'
  | 'active'
> & {
  auth_user_id?: string | null
}

interface SecurityAuditDetails {
  user_name?: string
  previous_role?: string
  new_role?: string
  previous_can_view_full_ssn?: boolean
  new_can_view_full_ssn?: boolean
  ssn_mask_default?: boolean
  [key: string]: unknown
}

interface SecurityAuditLogRow {
  id: string
  action: string
  details: SecurityAuditDetails | null
  created_at: string
  actor_crew_id: string | null
  target_crew_id: string | null
}

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const ROLE_BADGE_STYLES: Record<AppRole, string> = {
  ADMIN: 'border-rose-500/50 bg-rose-950/70 text-rose-200',
  DISPATCHER: 'border-cyan-500/50 bg-cyan-950/70 text-cyan-200',
  STEWARD: 'border-amber-500/50 bg-amber-950/70 text-amber-200',
  CREW: 'border-slate-700 bg-slate-900 text-slate-300',
}

export default function AdminUsersSecurityPage() {
  const perms = useUserPermissions(sb)
  const [org, setOrg] = useState<TableRow<'org_settings'> | null>(null)
  const [elevatedUsers, setElevatedUsers] = useState<SecurityCrewRow[]>([])
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogRow[]>([])
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'DISPATCHER' | 'STEWARD'>('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState<SecurityCrewRow[]>([])
  const [searching, setSearching] = useState(false)
  const [promoteRole, setPromoteRole] = useState<AppRole>('DISPATCHER')
  const [promoteSsn, setPromoteSsn] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 3500)
  }

  const loadData = async () => {
    setErrMsg(null)
    const [orgRes, crewRes, logRes] = await Promise.all([
      sb.from('org_settings').select('*').limit(1).maybeSingle(),
      sb
        .from('crew_members')
        .select('id, first_name, last_name, full_name, email, phone, sen_number, role, can_view_full_ssn, is_committee_member, auth_user_id, last4_ssn, active')
        .or('role.ilike.admin,role.ilike.dispatcher,role.ilike.steward,can_view_full_ssn.eq.true,is_committee_member.eq.true')
        .order('last_name'),
      sb
        .from('security_audit_logs')
        .select('id, action, details, created_at, actor_crew_id, target_crew_id')
        .order('created_at', { ascending: false })
        .limit(25),
    ])

    if (orgRes.error) setErrMsg(`Org settings load failed: ${orgRes.error.message}`)
    if (crewRes.error) setErrMsg(`Users load failed: ${crewRes.error.message}`)

    setOrg(orgRes.data || null)
    setElevatedUsers(crewRes.data || [])
    setAuditLogs(logRes.data || [])
  }

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadData()
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const q = searchTerm.trim()
    if (q.length < 2) return
    let cancelled = false
    const timer = setTimeout(async () => {
      if (cancelled) return
      setSearching(true)
      const safe = q.replace(/[%_,]/g, '')
      const { data } = await sb
        .from('crew_members')
        .select('id, first_name, last_name, full_name, email, phone, sen_number, role, can_view_full_ssn, is_committee_member, last4_ssn, active')
        .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,email.ilike.%${safe}%`)
        .order('last_name')
        .limit(15)
      if (!cancelled) {
        setSearchResults(data || [])
        setSearching(false)
      }
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [searchTerm])

  const visibleSearchResults = searchTerm.trim().length >= 2 ? searchResults : []
  const isSearching = searchTerm.trim().length >= 2 && searching

  async function logSecurityAction(
    action: string,
    targetCrewId: string | null,
    details: Record<string, unknown>
  ) {
    await sb.from('security_audit_logs').insert({
      actor_crew_id: perms.crewId || null,
      target_crew_id: targetCrewId,
      action,
      details,
    })
  }

  async function toggleSsnMaskDefault(nextVal: boolean) {
    if (!org?.id) return
    setBusyId('ssn-mask-default')
    setErrMsg(null)
    const { error } = await sb
      .from('org_settings')
      .update({ ssn_mask_default: nextVal })
      .eq('id', org.id)
    setBusyId(null)
    if (error) {
      setErrMsg(`Update failed: ${error.message}`)
      return
    }
    setOrg({ ...org, ssn_mask_default: nextVal })
    await logSecurityAction('ORG_SSN_MASK_DEFAULT_CHANGED', null, { ssn_mask_default: nextVal })
    flash(nextVal ? 'L4 SSN masking enforced by default across standard UI views' : 'Updated default SSN masking policy')
    void loadData()
  }

  async function updateUserSecurity(
    user: SecurityCrewRow,
    nextRole: AppRole,
    nextCanViewFullSsn: boolean,
    nextIsCommitteeMember?: boolean
  ) {
    const effectiveFullSsn = nextRole === 'CREW' ? false : nextCanViewFullSsn
    const effectiveCommittee =
      nextIsCommitteeMember !== undefined
        ? nextIsCommitteeMember
        : Boolean(user.is_committee_member)
    setBusyId(String(user.id))
    setErrMsg(null)
    const { error } = await sb
      .from('crew_members')
      .update({
        role: nextRole,
        can_view_full_ssn: effectiveFullSsn,
        is_committee_member: effectiveCommittee,
      })
      .eq('id', user.id)
    setBusyId(null)
    if (error) {
      setErrMsg(`Could not update ${user.last_name}: ${error.message}`)
      return
    }
    await logSecurityAction('USER_SECURITY_UPDATED', String(user.id), {
      user_name: `${user.last_name || ''}, ${user.first_name || ''}`.trim(),
      previous_role: normalizeRole(user.role),
      new_role: nextRole,
      previous_can_view_full_ssn: Boolean(user.can_view_full_ssn),
      new_can_view_full_ssn: effectiveFullSsn,
      previous_is_committee_member: Boolean(user.is_committee_member),
      new_is_committee_member: effectiveCommittee,
    })
    flash(
      `Updated ${user.last_name}, ${user.first_name} -> ${nextRole}${effectiveCommittee ? ' + Committee CBA Access' : ''}${effectiveFullSsn ? ' (Full SSN Report Access)' : ''}`
    )
    setSearchTerm('')
    setSearchResults([])
    await loadData()
  }

  const filteredElevated = useMemo(() => {
    return elevatedUsers.filter((u) => {
      const r = normalizeRole(u.role)
      if (roleFilter !== 'ALL' && r !== roleFilter) return false
      return isElevatedRole(r) || Boolean(u.can_view_full_ssn) || Boolean(u.is_committee_member)
    })
  }, [elevatedUsers, roleFilter])

  const counts = useMemo(() => {
    const out = { ADMIN: 0, DISPATCHER: 0, STEWARD: 0, FULL_SSN: 0 }
    for (const u of elevatedUsers) {
      const r = normalizeRole(u.role)
      if (r === 'ADMIN') out.ADMIN++
      else if (r === 'DISPATCHER') out.DISPATCHER++
      else if (r === 'STEWARD') out.STEWARD++
      if (u.can_view_full_ssn) out.FULL_SSN++
    }
    return out
  }, [elevatedUsers])

  const userNameMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const u of elevatedUsers) {
      m.set(String(u.id), `${u.last_name || ''}, ${u.first_name || ''}`.trim())
    }
    return m
  }, [elevatedUsers])

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4 text-xs text-slate-100">
      <AdminSubNav />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-white">Users, Elevated Roles &amp; SSN Governance</h1>
          <p className="text-xs text-slate-400">
            Audit Admin, Dispatcher, and Steward permissions and strictly control full-SSN report access.
          </p>
        </div>
        {msg && (
          <span className="rounded border border-emerald-500/40 bg-emerald-950/80 px-3 py-1 font-semibold text-emerald-300">
            {msg}
          </span>
        )}
      </div>

      {errMsg && (
        <div className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-rose-200">
          {errMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-rose-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-rose-300">Admins</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.ADMIN}</div>
        </div>
        <div className="rounded-lg border border-cyan-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-cyan-300">Dispatchers</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.DISPATCHER}</div>
        </div>
        <div className="rounded-lg border border-amber-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-amber-300">Stewards</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.STEWARD}</div>
        </div>
        <div className="rounded-lg border border-emerald-500/30 bg-[#1E293B] p-3">
          <div className="text-[10px] font-bold uppercase text-emerald-300">Full SSN Authorized</div>
          <div className="mt-1 text-2xl font-black text-white">{counts.FULL_SSN}</div>
        </div>
      </div>

      {/* SSN Privacy & Masking Policy */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
              SSN Masking &amp; Privacy Governance
              <HelpTip title="SSN Masking Policy">
                All standard UI views (Crew Directory, Dispatch, Steward Grid, and Printable Sign-In Sheets) mask SSNs to L4 (<code>***-**-1234</code>). Only users explicitly granted <code>can_view_full_ssn</code> below see the Full SSN reveal toggle on authorized Admin Payroll Reports.
              </HelpTip>
            </h2>
            <p className="text-[11px] text-slate-400">
              Preview with current policy:{' '}
              <span className="font-mono font-bold text-cyan-300">
                {formatMaskedSsn('123456789', { canViewFullSsn: false, maskDefault: org?.ssn_mask_default !== false })}
              </span>
            </p>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-semibold text-slate-100 cursor-pointer">
            <input
              type="checkbox"
              disabled={!org || busyId === 'ssn-mask-default'}
              checked={org?.ssn_mask_default !== false}
              onChange={(e) => void toggleSsnMaskDefault(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
            <span>Enforce L4-Masked SSN Default (***-**-1234) in Standard UI &amp; Reports</span>
          </label>
        </div>
      </div>

      {/* Grant Elevated Access */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-cyan-300">Grant Elevated Role or Full-SSN Report Access</h2>
          <span className="text-[11px] text-slate-400">Search crew by name or email to promote</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Type at least 2 letters (last name, first name, or email)..."
            className="md:col-span-6 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
          />
          <select
            value={promoteRole}
            onChange={(e) => setPromoteRole(e.target.value as AppRole)}
            className="md:col-span-3 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-semibold text-cyan-200"
          >
            {ELEVATED_ROLES.map((r) => (
              <option key={r} value={r}>
                Assign Role: {r}
              </option>
            ))}
          </select>
          <label className="md:col-span-3 flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={promoteSsn}
              onChange={(e) => setPromoteSsn(e.target.checked)}
              className="accent-rose-400"
            />
            <span>Full SSN Flag</span>
          </label>
        </div>

        {isSearching && <div className="text-[11px] text-slate-400">Searching roster...</div>}

        {visibleSearchResults.length > 0 && (
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 divide-y divide-slate-800">
            {visibleSearchResults.map((u) => {
              const curRole = normalizeRole(u.role)
              return (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <div className="font-bold text-white">
                      {u.last_name}, {u.first_name}{' '}
                      {u.sen_number != null && <span className="font-mono text-[10px] text-amber-300">#{u.sen_number}</span>}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {u.email || 'No email'} &bull; Current:{' '}
                      <span className="font-semibold text-slate-200">{curRole}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === String(u.id)}
                    onClick={() => void updateUserSecurity(u, promoteRole, promoteSsn)}
                    className="rounded bg-cyan-500 px-3 py-1 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    Grant {promoteRole}
                    {promoteSsn ? ' + Full SSN' : ''}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Elevated-Roles Audit List */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-amber-300">
            Elevated-Roles Audit List ({filteredElevated.length})
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'ADMIN', 'DISPATCHER', 'STEWARD'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRoleFilter(tab)}
                className={`rounded-md px-2.5 py-1 font-bold transition ${
                  roleFilter === tab
                    ? 'bg-cyan-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {tab === 'ALL' ? 'All Elevated' : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-700">
          <table className="w-full text-left">
            <thead className="bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="p-2.5">User</th>
                <th className="p-2.5">Contact &amp; Auth</th>
                <th className="p-2.5">Role</th>
                <th className="p-2.5">
                  <span className="inline-flex items-center gap-1">
                    <span>Committee (CBA)</span>
                    <HelpBubble
                      title="Committee Member (CBA Access)"
                      text="Allows named Bargaining/Executive Committee members on the roster to view all Master CBA PDFs and use Ask Your CBA."
                    />
                  </span>
                </th>
                <th className="p-2.5">Full SSN Report Access</th>
                <th className="p-2.5">Masked SSN</th>
                <th className="p-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/60">
              {filteredElevated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    No users match this elevated-role filter yet.
                  </td>
                </tr>
              ) : (
                filteredElevated.map((u) => {
                  const role = normalizeRole(u.role)
                  const isBusy = busyId === String(u.id)
                  return (
                    <tr key={u.id} className="hover:bg-slate-900/70">
                      <td className="p-2.5">
                        <div className="font-bold text-white">
                          {u.last_name}, {u.first_name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {u.sen_number != null ? `Sen #${u.sen_number}` : 'No Sen #'} &bull;{' '}
                          {u.active === false ? 'Archived' : 'Active'}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <div className="text-slate-200">{u.email || '—'}</div>
                        <div className="text-[10px] text-slate-400">
                          {u.auth_user_id ? 'Auth Linked' : 'No Login Linked Yet'}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <select
                          disabled={isBusy}
                          value={role}
                          onChange={(e) =>
                            void updateUserSecurity(u, e.target.value as AppRole, Boolean(u.can_view_full_ssn))
                          }
                          className={`rounded border px-2 py-1 font-bold ${ROLE_BADGE_STYLES[role]}`}
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt} className="bg-slate-900 text-white">
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isBusy}
                            checked={Boolean(u.is_committee_member)}
                            onChange={(e) =>
                              void updateUserSecurity(
                                u,
                                role,
                                Boolean(u.can_view_full_ssn),
                                e.target.checked
                              )
                            }
                            className="h-4 w-4 accent-cyan-400"
                          />
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              u.is_committee_member
                                ? 'bg-cyan-950/90 border border-cyan-500/50 text-cyan-200'
                                : 'bg-slate-900 border border-slate-700 text-slate-400'
                            }`}
                          >
                            {u.is_committee_member ? 'All CBAs' : 'Role Default'}
                          </span>
                        </label>
                      </td>
                      <td className="p-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isBusy || role === 'CREW'}
                            checked={Boolean(u.can_view_full_ssn)}
                            onChange={(e) => void updateUserSecurity(u, role, e.target.checked)}
                            className="h-4 w-4 accent-rose-400"
                          />
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              u.can_view_full_ssn
                                ? 'bg-rose-950/90 border border-rose-500/50 text-rose-200'
                                : 'bg-slate-900 border border-slate-700 text-slate-400'
                            }`}
                          >
                            {u.can_view_full_ssn ? 'can_view_full_ssn: ON' : 'L4 Masked Only'}
                          </span>
                        </label>
                      </td>
                      <td className="p-2.5 font-mono text-slate-300">
                        {formatMaskedSsn(u.last4_ssn, { canViewFullSsn: false, maskDefault: true })}
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateUserSecurity(u, 'CREW', false, false)}
                          className="rounded border border-rose-500/40 bg-rose-950/50 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-900 disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Security Audit Log */}
      <div className="rounded-xl border border-slate-700 bg-[#1E293B] p-4 space-y-2.5">
        <h2 className="text-sm font-bold text-slate-200">Recent Security &amp; SSN Permission Audit Log</h2>
        {auditLogs.length === 0 ? (
          <div className="rounded border border-dashed border-slate-700 bg-slate-950/50 p-4 text-center text-slate-400">
            No security or permission changes logged yet.
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950/60">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div className="space-y-0.5">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono font-bold text-cyan-300">
                    {log.action}
                  </span>{' '}
                  <span className="text-slate-200">
                    {log.details?.user_name || (log.target_crew_id ? userNameMap.get(String(log.target_crew_id)) : 'Organization Policy')}
                  </span>
                  {log.details?.new_role && (
                    <span className="ml-2 text-slate-400">
                      Role: {log.details.previous_role} &rarr; <strong className="text-white">{log.details.new_role}</strong>
                      {' | '}Full SSN: {log.details.new_can_view_full_ssn ? 'ON' : 'OFF'}
                    </span>
                  )}
                  {typeof log.details?.ssn_mask_default === 'boolean' && (
                    <span className="ml-2 text-slate-400">
                      ssn_mask_default = <strong className="text-white">{String(log.details.ssn_mask_default)}</strong>
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-500">
                  {log.created_at ? new Date(log.created_at).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
