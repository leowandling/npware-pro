export type StewardCrewOption = { id: string; first_name: string; last_name: string; label: string }

let cachedOptions: StewardCrewOption[] | null = null
let cachedAt = 0
let inflight: Promise<StewardCrewOption[]> | null = null

export async function fetchStewardSkillCrew(sb: any): Promise<StewardCrewOption[]> {
  if (cachedOptions && Date.now() - cachedAt < 60_000) return cachedOptions
  if (inflight) return inflight

  inflight = (async () => {
    try {
      const { data: skRows } = await sb.from('skills').select('id').ilike('skill_name', '%steward%')
      const skillIds = (skRows || []).map((s: any) => s.id).filter(Boolean)

      let empIds: string[] = []
      if (skillIds.length > 0) {
        const { data: esRows } = await sb.from('employee_skills').select('employee_id').in('skill_id', skillIds)
        empIds = Array.from(new Set((esRows || []).map((r: any) => String(r.employee_id || '')).filter(Boolean)))
      }

      const crewQuery = empIds.length > 0
        ? sb.from('crew_members').select('id, first_name, last_name, sen_number').in('id', empIds).neq('active', false)
        : sb.from('crew_members').select('id, first_name, last_name, sen_number').neq('active', false).limit(500)

      const { data: crew } = await crewQuery.order('last_name', { ascending: true })
      const opts: StewardCrewOption[] = (crew || []).map((w: any) => ({
        id: String(w.id),
        first_name: String(w.first_name || ''),
        last_name: String(w.last_name || ''),
        label: `${w.last_name || ''}, ${w.first_name || ''}${w.sen_number ? ` (#${w.sen_number})` : ''}`,
      }))
      cachedOptions = opts
      cachedAt = Date.now()
      return opts
    } finally {
      inflight = null
    }
  })()

  return inflight
}