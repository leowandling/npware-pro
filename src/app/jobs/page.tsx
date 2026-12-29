export const dynamic = 'force-dynamic'
import { createClient } from '@supabase/supabase-js'
import { JobsClient, type JobDirectoryRow } from './JobsClient'

interface RawShowQueryRow {
  id: string
  job_number: string | null
  project_name: string
  start_date: string | null
  end_date: string | null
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
        'id, job_number, project_name, start_date, end_date, venues(venue_name), employers!shows_employer_id_fkey(legal_name), labor_calls(headcount_needed, cancelled_at)',
        { count: 'estimated' }
      )
      .order('start_date', { ascending: false })
      .range(0, 19),
    supabase
      .from('shows')
      .select('id', { count: 'estimated', head: true })
      .ilike('project_name', 'zzzzz%'),
  ])

  const initialShows: JobDirectoryRow[] = ((data || []) as RawShowQueryRow[]).map((s) => {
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
