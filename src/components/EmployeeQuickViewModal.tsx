'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Flame, Phone } from 'lucide-react'
import {
  EmployeeJobHistory,
  type EmployeeJobHistoryStreakBanner,
} from '@/components/EmployeeJobHistory'
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import type { JobHistoryDaysFilter } from '@/lib/employeeJobHistory'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface EmployeeQuickViewRecord {
  id: string | number
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
  sen_number?: string | number | null
  is_overhire?: boolean | null
  list_tier?: string | null
  phone?: string | null
  mobile_phone?: string | null
  home_phone?: string | null
  email?: string | null
}

export interface EmployeeQuickViewModalProps {
  employee: EmployeeQuickViewRecord | null
  onClose: () => void
  defaultDaysFilter?: JobHistoryDaysFilter
  canViewRates?: boolean
  canEdit?: boolean
  /** Optional preloaded skill names; when omitted, fetched automatically for the employee header. */
  skills?: string[]
  /** Optional ISO YYYY-MM-DD date (e.g., flagged 6th/7th-day date clicked from Steward Grid). */
  anchorDate?: string | null
  /** Optional 6th/7th-day badge banner context. */
  streakBanner?: EmployeeJobHistoryStreakBanner | null
}

interface RawSkillJoinRow {
  skills?: { skill_name?: string | null } | Array<{ skill_name?: string | null }> | null
}

/**
 * Thin SlideOverDrawer wrapper displaying an employee summary header (Name, Sen#, Phone, Skills)
 * around the standalone `EmployeeJobHistory` component.
 */
export function EmployeeQuickViewModal({
  employee,
  onClose,
  defaultDaysFilter = 10,
  canViewRates = false,
  canEdit = false,
  skills,
  anchorDate = null,
  streakBanner = null,
}: EmployeeQuickViewModalProps) {
  const [loadedSkills, setLoadedSkills] = useState<string[]>([])

  useEffect(() => {
    if (!employee?.id || Array.isArray(skills)) return
    let active = true
    ;(async () => {
      const { data } = await supabase
        .from('employee_skills')
        .select('skills(skill_name)')
        .eq('employee_id', employee.id)
      if (!active) return
      const names = ((data || []) as RawSkillJoinRow[])
        .map((r) => {
          const rel = Array.isArray(r.skills) ? r.skills[0] : r.skills
          return String(rel?.skill_name || '').trim()
        })
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      setLoadedSkills(Array.from(new Set(names)))
    })()
    return () => {
      active = false
    }
  }, [employee?.id, skills])

  const displayName = employee
    ? employee.last_name || employee.first_name
      ? `${employee.last_name || ''}, ${employee.first_name || ''}`.replace(/^,\s*|,\s*$/g, '')
      : employee.full_name || 'Employee'
    : ''

  const phone = employee ? employee.phone || employee.mobile_phone || employee.home_phone || '' : ''
  const skillList = Array.isArray(skills) ? skills : loadedSkills

  return (
    <SlideOverDrawer
      open={Boolean(employee)}
      onClose={onClose}
      title={displayName}
      ariaLabel={`Employee Quick View: ${displayName}`}
      size="4xl"
      headerBadges={
        employee ? (
          <>
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
              Sen #{employee.sen_number ?? '—'}
            </span>
            {employee.is_overhire === false && (
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                MEMBER
              </span>
            )}
            {employee.list_tier && (
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                {employee.list_tier}
              </span>
            )}
            {streakBanner && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
                <Flame className="h-3 w-3" />
                {streakBanner.kind === 'EVENT' ? 'EVT' : 'EMP'} DAY {streakBanner.streak}
              </span>
            )}
          </>
        ) : null
      }
      subtitle={
        employee ? (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3 w-3 text-emerald-400" />
                {phone ? (
                  <a
                    href={`tel:${phone}`}
                    className="font-mono font-semibold text-emerald-300 underline hover:text-emerald-200"
                  >
                    {phone}
                  </a>
                ) : (
                  <span className="text-slate-500">No phone on file</span>
                )}
              </span>
              {employee.email && (
                <span className="text-slate-400">
                  &bull; <span className="text-slate-200">{employee.email}</span>
                </span>
              )}
            </div>
            {skillList.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Skills ({skillList.length}):
                </span>
                {skillList.slice(0, 14).map((name) => (
                  <span
                    key={name}
                    className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200"
                  >
                    {name}
                  </span>
                ))}
                {skillList.length > 14 && (
                  <span className="text-[10px] text-slate-400">
                    +{skillList.length - 14} more
                  </span>
                )}
              </div>
            )}
          </div>
        ) : null
      }
    >
      {employee && (
        <EmployeeJobHistory
          employeeId={String(employee.id)}
          defaultDaysFilter={defaultDaysFilter}
          canViewRates={canViewRates}
          canEdit={canEdit}
          anchorDate={anchorDate}
          streakBanner={streakBanner}
        />
      )}
    </SlideOverDrawer>
  )
}

export default EmployeeQuickViewModal
