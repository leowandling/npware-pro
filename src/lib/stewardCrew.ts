import { fetchAllCrew, fetchAllEmployeeSkills } from '@/lib/fetchAll'

export async function fetchStewardSkillCrew(sb: any): Promise<Array<{ id: string; first_name: string; last_name: string; label: string }>> {
  const [crewRows, skRes, empSkRows] = await Promise.all([
    fetchAllCrew<Record<string, unknown>>(sb),
    sb.from('skills').select('id, skill_name, skill_code'),
    fetchAllEmployeeSkills<Record<string, unknown>>(sb),
  ])
  const stewardSkillIds = new Set(
    ((skRes?.data || []) as Array<Record<string, unknown>>)
      .filter((s) => /steward/i.test(String(s.skill_name || '')) || /\bstw\b/i.test(String(s.skill_code || '')))
      .map((s) => String(s.id ?? ''))
      .filter(Boolean)
  )
  if (!stewardSkillIds.size) return []
  const stewardEmpIds = new Set(
    (empSkRows || [])
      .filter((r) => stewardSkillIds.has(String(r.skill_id ?? '')))
      .map((r) => String(r.employee_id ?? ''))
      .filter(Boolean)
  )
  if (!stewardEmpIds.size) return []
  return (crewRows || [])
    .filter((w) => stewardEmpIds.has(String(w.id ?? '')) && w.is_active !== false)
    .sort((a, b) => String(a.last_name || '').localeCompare(String(b.last_name || '')))
    .map((w) => ({
      id: String(w.id),
      first_name: String(w.first_name || ''),
      last_name: String(w.last_name || ''),
      label: `${w.last_name || ''}, ${w.first_name || ''}${w.sen_number ? ` (#${w.sen_number})` : ''}`,
    }))
}