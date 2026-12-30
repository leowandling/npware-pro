import { fetchAllCrew } from '@/lib/fetchCrew'

async function fetchAllEmpSkills(sb: any): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('employee_skills').select('employee_id, skill_id').range(from, from + 999)
    if (error || !data || data.length === 0) break
    out.push(...(data as Array<Record<string, unknown>>))
    if (data.length < 1000) break
  }
  return out
}

export async function fetchStewardSkillCrew(sb: any): Promise<Array<{ id: string; first_name: string; last_name: string; label: string }>> {
  const [crewRows, skRes, empSkRows, profRes] = await Promise.all([
    fetchAllCrew<Record<string, unknown>>(sb, 'id, first_name, last_name, sen_number, active, auth_user_id'),
    sb.from('skills').select('id, skill_name, skill_code'),
    fetchAllEmpSkills(sb),
    sb.from('user_profiles').select('id, user_id, role'),
  ])
  const stewardSkillIds = new Set(
    ((skRes?.data || []) as Array<Record<string, unknown>>)
      .filter((s) => /steward/i.test(String(s.skill_name || '')) || /\bstw\b/i.test(String(s.skill_code || '')))
      .map((s) => String(s.id ?? ''))
      .filter(Boolean)
  )
  const stewardEmpIds = new Set(
    (empSkRows || [])
      .filter((r) => stewardSkillIds.has(String(r.skill_id ?? '')))
      .map((r) => String(r.employee_id ?? ''))
      .filter(Boolean)
  )
  const stewardAuthIds = new Set(
    ((profRes?.data || []) as Array<Record<string, unknown>>)
      .filter((p) => String(p.role || '').toUpperCase() === 'STEWARD')
      .flatMap((p) => [String(p.user_id ?? ''), String(p.id ?? '')])
      .filter(Boolean)
  )
  const activeCrew = (crewRows || []).filter((w) => w.active !== false)
  const matched = activeCrew.filter(
    (w) => stewardEmpIds.has(String(w.id ?? '')) || (w.auth_user_id && stewardAuthIds.has(String(w.auth_user_id)))
  )
  const source = matched.length > 0 ? matched : activeCrew
  return source
    .sort((a, b) => String(a.last_name || '').localeCompare(String(b.last_name || '')))
    .map((w) => ({
      id: String(w.id),
      first_name: String(w.first_name || ''),
      last_name: String(w.last_name || ''),
      label: `${w.last_name || ''}, ${w.first_name || ''}${w.sen_number ? ` (#${w.sen_number})` : ''}`,
    }))
}