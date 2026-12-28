'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

type ShowRow = {
  id: string
  project_name: string
  job_number: string | null
  status: string | null
  start_date: string | null
  end_date: string | null
}

export default function HomePage() {
  const [shows, setShows] = useState<ShowRow[]>([])
  const [statusMsg, setStatusMsg] = useState('Connecting to Supabase...')

  useEffect(() => {
    async function loadDashboard() {
      const { data, error } = await supabase
        .from('shows')
        .select('id, project_name, job_number, status, start_date, end_date')
        .order('start_date', { ascending: false })
        .limit(10)

      if (error) {
        setStatusMsg(`Supabase response: ${error.message}`)
        return
      }

      setShows(data || [])
      setStatusMsg(
        data && data.length > 0
          ? `Connected — loaded ${data.length} recent shows`
          : 'Connected to Supabase (0 shows visible — sign in if RLS requires authentication)'
      )
    }

    loadDashboard()
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#1E293B] p-5">
        <div>
          <h1 className="text-xl font-semibold text-white">NPware Pro Command Center</h1>
          <p className="mt-1 text-sm text-slate-400">{statusMsg}</p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/dispatch"
            className="rounded-md bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Open Dispatch Board
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#1E293B]">
        <div className="border-b border-slate-800 px-4 py-3 text-sm font-semibold text-slate-200">
          Recent & Active Shows
        </div>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800 bg-slate-900/50 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Job #</th>
              <th className="px-4 py-3">Show / Project Name</th>
              <th className="px-4 py-3">Start</th>
              <th className="px-4 py-3">End</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {shows.map((show) => (
              <tr key={show.id} className="hover:bg-slate-800/60">
                <td className="px-4 py-3 font-mono text-xs text-cyan-400">
                  {show.job_number || '—'}
                </td>
                <td className="px-4 py-3 font-medium text-white">{show.project_name}</td>
                <td className="px-4 py-3 text-slate-300">{show.start_date || '—'}</td>
                <td className="px-4 py-3 text-slate-300">{show.end_date || '—'}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    {show.status || 'Active'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
