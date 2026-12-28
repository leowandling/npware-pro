'use client'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllCrew } from '@/lib/fetchCrew'
import type { TableRow } from '@/lib/supabase'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default function Availability911Page() {
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>([])
  const [blackouts, setBlackouts] = useState<TableRow<'employee_blackouts'>[]>([])
  const [unavail, setUnavail] = useState<TableRow<'employee_unavailability'>[]>([])

  const load = useCallback(async () => {
    const [cr, bl, un] = await Promise.all([
      fetchAllCrew<TableRow<'crew_members'>>(supabase),
      supabase.from('employee_blackouts').select('*').gte('end_at', new Date().toISOString()),
      supabase.from('employee_unavailability').select('*').gte('unavailable_date', new Date().toISOString().slice(0, 10)),
    ])
    setCrew(cr.filter((c) => c.active !== false)); setBlackouts((bl.data || []) as TableRow<'employee_blackouts'>[]); setUnavail((un.data || []) as TableRow<'employee_unavailability'>[])
  }, [])
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void load()
    })
    return () => {
      active = false
    }
  }, [load])

  const optIn911 = crew.filter((c) => c.available_911).sort((a, b) => (a.sen_number ?? 99999) - (b.sen_number ?? 99999))

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4">
        <h1 className="text-xl font-bold text-white">911 Emergency Callout List ({optIn911.length} Opted-In)</h1>
        <p className="text-xs text-slate-400">Sorted by Seniority # • Automatically flags active blackouts and booked dates</p>
      </div>
      <div className="space-y-1.5">
        {optIn911.map((c) => {
          const hasBlk = blackouts.some((b) => b.employee_id === c.id) || unavail.some((u) => u.employee_id === c.id)
          return (
            <div key={c.id} className="flex flex-wrap items-center justify-between rounded-lg border border-cyan-900/60 bg-[#0F293A] px-3 py-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="w-12 font-mono font-bold text-amber-300">#{c.sen_number ?? '—'}</span>
                {!c.is_overhire && <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">MEMBER</span>}
                <span className="font-bold text-white">{c.last_name}, {c.first_name}</span>
                {hasBlk && <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">BLACKOUT / UNAVAIL</span>}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-amber-300">{c.cs_notes || ''}</span>
                {c.phone && <a href={`tel:${c.phone}`} className="rounded bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950">{c.phone}</a>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}