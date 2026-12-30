export async function fetchStewardSkillCrew(sb: { from: (t: string) => any }): Promise<Array<{ id: string; first_name: string; last_name: string; label: string }>> {
  const { data: skRows } = await sb.from('skills').select('id, skill_name, skill_code')
  const stewardSkillIds = ((skRows || []) as Array<Record<string, unknown>>)
    .filter((s) => /steward/i.test(String(s.skill_name || '')) || /\bstw\b/i.test(String(s.skill_code || '')))
    .map((s) => s.id)
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
  if (!stewardSkillIds.length) return []
  const { data: empSk } = await sb.from('employee_skills').select('employee_id, skill_id').in('skill_id', stewardSkillIds)
  const empIds = Array.from(new Set(((empSk || []) as Array<Record<string, unknown>>).map((r) => String(r.employee_id || '')).filter(Boolean)))
  if (!empIds.length) return []
  const { data: crew } = await sb.from('crew_members').select('id, first_name, last_name, sen_number').in('id', empIds).neq('is_active', false).order('last_name')
  return ((crew || []) as Array<Record<string, unknown>>).map((w) => ({
    id: String(w.id),
    first_name: String(w.first_name || ''),
    last_name: String(w.last_name || ''),
    label: `${w.last_name || ''}, ${w.first_name || ''}${w.sen_number ? ` (#${w.sen_number})` : ''}`,
  }))
}