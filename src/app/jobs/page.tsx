export const dynamic = 'force-dynamic'
import { createClient } from '@supabase/supabase-js'
import { JobsClient, type JobDirectoryRow } from './JobsClient'

interface RawShowQueryRow {
  id: string
  job_number: string | null
  project_name: string
  start_date: string | null
  end_date: string | null
  created_by?: string | null
  venues?: { venue_name: string | null } | Array<{ venue_name: string | null }> | null
  employers?: { legal_name: string | null } | Array<{ legal_name: string | null }> | null
  labor_calls?: Array<{ headcount_needed: number | null; cancelled_at: string | null }> | null
}

export default async function JobsDirectoryPage() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
  const [{ data, count, error }, { count: testCount }] = await Promise.all([
    supabase
      .from('shows')
      .select(
        'id, job_number, project_name, start_date, end_date, created_by, venues(venue_name), employers!shows_employer_id_fkey(legal_name), labor_calls(headcount_needed, cancelled_at)',
        { count: 'estimated' }
      )
      .order('start_date', { ascending: false })
      .range(0, 19),
    supabase
      .from('shows')
      .select('id', { count: 'estimated', head: true })
      .ilike('project_name', 'zzzzz%'),
  ])

  const creatorIds = Array.from(new Set(((data || []) as RawShowQueryRow[]).map((s) => s.created_by).filter((x): x is string => Boolean(x))))
  const creatorMap = new Map<string, { name: string; initials: string }>()
  if (creatorIds.length > 0) {
    const [{ data: profs }, { data: crews }] = await Promise.all([
      supabase.from('user_profiles').select('*').in('user_id', creatorIds),
      supabase.from('crew_members').select('auth_user_id, first_name, last_name, full_name').in('auth_user_id', creatorIds),
    ])
    for (const cr of (crews || []) as Array<Record<string, unknown>>) {
      const uid = String(cr.auth_user_id || '')
      const nm = String(cr.full_name || [cr.first_name, cr.last_name].filter(Boolean).join(' ') || '').trim()
      if (uid && nm) {
        const pts = nm.split(/[\s._-]+/).filter(Boolean)
        const ini = (pts.length >= 2 ? `${pts[0][0]}${pts[pts.length - 1][0]}` : nm.slice(0, 2)).toUpperCase()
        creatorMap.set(uid, { name: nm, initials: ini })
      }
    }
    for (const pr of (profs || []) as Array<Record<string, unknown>>) {
      const uid = String(pr.user_id || pr.id || '')
      const nm = String(pr.full_name || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || '').trim()
      if (uid && nm) {
        const pts = nm.split(/[\s._-]+/).filter(Boolean)
        const ini = (pts.length >= 2 ? `${pts[0][0]}${pts[pts.length - 1][0]}` : nm.slice(0, 2)).toUpperCase()
        creatorMap.set(uid, { name: nm, initials: ini })
      }
    }
  }
  const initialShows: JobDirectoryRow[] = ((data || []) as RawShowQueryRow[]).map((s) => {
    const creator = s.created_by ? creatorMap.get(String(s.created_by)) : undefined
    const calls = (Array.isArray(s.labor_calls) ? s.labor_calls : []).filter(
      (c) => !c.cancelled_at
    )
    return {
      id: s.id,
      job_number: s.job_number,
      project_name: s.project_name,
      start_date: s.start_date,
      end_date: s.end_date,
      venue_name: Array.isArray(s.venues) ? s.venues[0]?.venue_name : s.venues?.venue_name,
      employer_name: Array.isArray(s.employers)
        ? s.employers[0]?.legal_name
        : s.employers?.legal_name,
      call_rows: calls.length,
      crew_total: calls.reduce((acc: number, c) => acc + (Number(c.headcount_needed) || 0), 0),
    }
  })

  return (
    <JobsClient
      initialShows={initialShows}
      initialTotal={count || initialShows.length}
      initialTestCount={testCount || 0}
      initialError={error?.message || ''}
    />
  )
}
