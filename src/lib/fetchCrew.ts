import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export type CrewMemberRow = Database['public']['Tables']['crew_members']['Row']

const DEFAULT_CREW_COLS =
  'id, first_name, last_name, full_name, sen_number, is_overhire, is_committee_member, home_local_code, roster_classification, phone, email, last4_ssn, doh, cs_notes, address, city, state, postal_code, emergency_contact_name, emergency_contact_phone, osha_expiry, forklift_expiry, cdl_class, certifications, notify_enabled, active, available_911, role, can_view_full_ssn, auth_user_id'

const PAGE_SIZE = 1000
const ID_CHUNK_SIZE = 200

export async function fetchCrewByIds<T = CrewMemberRow>(
  sb: SupabaseClient,
  employeeIds: Array<string | number>,
  columns = DEFAULT_CREW_COLS
): Promise<T[]> {
  const uniqueIds = Array.from(new Set(employeeIds.map((id) => String(id)).filter(Boolean)))
  if (uniqueIds.length === 0) return []

  const chunks: string[][] = []
  for (let i = 0; i < uniqueIds.length; i += ID_CHUNK_SIZE) {
    chunks.push(uniqueIds.slice(i, i + ID_CHUNK_SIZE))
  }

  const results = await Promise.all(
    chunks.map((chunk) => sb.from('crew_members').select(columns).in('id', chunk))
  )

  const byId = new Map<string, T>()
  for (const r of results) {
    if (!r.error && r.data) {
      for (const row of r.data as unknown as Array<T & { id: string | number }>) {
        byId.set(String(row.id), row)
      }
    }
  }
  return Array.from(byId.values())
}

export async function fetchAllCrew<T = CrewMemberRow>(
  sb: SupabaseClient,
  columns = DEFAULT_CREW_COLS
): Promise<T[]> {
  const first = await sb
    .from('crew_members')
    .select(columns, { count: 'exact' })
    .order('last_name')
    .order('id')
    .range(0, PAGE_SIZE - 1)

  if (first.error || !first.data) return []
  const all: Array<T & { id: string | number }> = [
    ...(first.data as unknown as Array<T & { id: string | number }>),
  ]
  const total = typeof first.count === 'number' ? first.count : all.length

  if (total > PAGE_SIZE) {
    const offsets: number[] = []
    for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) offsets.push(from)
    const rest = await Promise.all(
      offsets.map((from) =>
        sb
          .from('crew_members')
          .select(columns)
          .order('last_name')
          .order('id')
          .range(from, from + PAGE_SIZE - 1)
      )
    )
    for (const r of rest) {
      if (!r.error && r.data) {
        all.push(...(r.data as unknown as Array<T & { id: string | number }>))
      }
    }
  }

  return Array.from(new Map(all.map((x) => [String(x.id), x])).values())
}
