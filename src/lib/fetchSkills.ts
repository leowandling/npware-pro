import { SupabaseClient } from '@supabase/supabase-js'

export interface NormalizedEmployeeSkill {
  employee_id: string
  skill_id: number
  priority_tier: number
}

const EMPLOYEE_SKILL_COLS = 'employee_id, skill_id, priority_tier'
const PAGE_SIZE = 1000

function normalizeRows(rows: Array<Record<string, unknown>> | null | undefined): NormalizedEmployeeSkill[] {
  return (rows || []).map((r) => ({
    employee_id: String(r.employee_id ?? ''),
    skill_id: Number(r.skill_id),
    priority_tier: Number(r.priority_tier ?? 1),
  }))
}

/**
 * Fetch employee_skills rows strictly for the requested skill_id(s),
 * using parallel range pagination when a skill has > 1,000 qualified crew.
 */
export async function fetchSkillsForSkillIds(
  sb: SupabaseClient,
  skillIds: Array<string | number>
): Promise<NormalizedEmployeeSkill[]> {
  const baseIds = skillIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
  const hasLoaders = baseIds.includes(257)
  const loaderPool = new Array<number>(152, 223, 224)
  const uniqueIds = Array.from(new Set(hasLoaders ? [...baseIds, ...loaderPool] : baseIds))
  if (uniqueIds.length === 0) return []

  const first = await sb
    .from('employee_skills')
    .select(EMPLOYEE_SKILL_COLS, { count: 'exact' })
    .in('skill_id', uniqueIds)
    .range(0, PAGE_SIZE - 1)

  if (first.error || !first.data) return []
  const out = normalizeRows(first.data as Array<Record<string, unknown>>)
  const total = typeof first.count === 'number' ? first.count : out.length

  if (total > PAGE_SIZE) {
    const offsets: number[] = []
    for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) offsets.push(from)
    const rest = await Promise.all(
      offsets.map((from) =>
        sb
          .from('employee_skills')
          .select(EMPLOYEE_SKILL_COLS)
          .in('skill_id', uniqueIds)
          .range(from, from + PAGE_SIZE - 1)
      )
    )
    for (const r of rest) {
      if (!r.error && r.data) {
        out.push(...normalizeRows(r.data as Array<Record<string, unknown>>))
      }
    }
  }

  if (hasLoaders) {
    const seen = new Set(out.filter((r) => r.skill_id === 257).map((r) => r.employee_id))
    for (const r of [...out]) {
      if (loaderPool.includes(r.skill_id) && !seen.has(r.employee_id)) {
        seen.add(r.employee_id)
        out.push({ employee_id: r.employee_id, skill_id: 257, priority_tier: r.priority_tier })
      }
    }
  }
  return out
}

/**
 * Fetch all employee_skills rows with minimal explicit columns in parallel
 * (1 count+first-page query + 1 parallel Promise.all batch for remaining pages).
 */
export async function fetchAllEmployeeSkills(
  sb: SupabaseClient
): Promise<NormalizedEmployeeSkill[]> {
  const first = await sb
    .from('employee_skills')
    .select(EMPLOYEE_SKILL_COLS, { count: 'exact' })
    .range(0, PAGE_SIZE - 1)

  if (first.error || !first.data) return []
  const out = normalizeRows(first.data as Array<Record<string, unknown>>)
  const total = typeof first.count === 'number' ? first.count : out.length

  if (total > PAGE_SIZE) {
    const offsets: number[] = []
    for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) offsets.push(from)
    const rest = await Promise.all(
      offsets.map((from) =>
        sb
          .from('employee_skills')
          .select(EMPLOYEE_SKILL_COLS)
          .range(from, from + PAGE_SIZE - 1)
      )
    )
    for (const r of rest) {
      if (!r.error && r.data) {
        out.push(...normalizeRows(r.data as Array<Record<string, unknown>>))
      }
    }
  }

  return out
}
