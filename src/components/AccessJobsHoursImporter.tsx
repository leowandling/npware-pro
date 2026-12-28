'use client'
import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { fetchAllCrew } from '@/lib/fetchCrew'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface ShowLookupRow {
  id: string
  job_number?: string | null
  project_name?: string | null
}

interface NewShowInsert {
  project_name: string
  job_number: string | null
  emp_job_number: string | null
  start_date: string
  end_date: string
  status: string
}

interface CrewLookupRow {
  id: string
  first_name?: string | null
  last_name?: string | null
  last4_ssn?: string | null
  ssn?: string | null
}

interface NewCrewInsert {
  first_name: string
  last_name: string
  last4_ssn: string | null
  sen_number: number | null
  email: string | null
  phone: string | null
  active: boolean
}

interface ExistingShiftKeyRow {
  show_id: string | null
  employee_id: string | null
  date_worked: string | null
  st_hours: number | null
  ot_hours: number | null
  dt_hours: number | null
}

interface StewardTimeEntryInsert {
  show_id: string
  employee_id: string
  date_worked: string
  base_rate: number
  show_call_rate: number
  st_hours: number
  ot_hours: number
  dt_hours: number
  hdr_hours: number
  mp_hours: number
  num_show_calls: number
  num_ext_shows: number
  special_rate: number
  special_rate_hours: number
  ta_rate1: number
  ta_rate1_hours: number
  ta_rate_spec: number
}

interface ExistingLaborCallRow {
  show_id: string | null
  call_start: string | null
}

interface InsertedLaborCallRow {
  id: string
  show_id: string | null
  call_start: string | null
  position_id?: number | null
}

interface CallGroup {
  show_id: string
  call_start: string
  emps: Set<string>
  position_id?: number | null
}

interface SyncShiftRow {
  show_id: string | null
  employee_id: string | null
  date_worked: string | null
  position_id: number | string | null
}

interface PositionLookupRow {
  id: number
  position_title: string
  level_number?: number | null
}

interface IdRow {
  id: string
}

function parseCsvRows(text: string) {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') { if (q && text[i + 1] === '"') { cur += '"'; i++ } else q = !q }
    else if (ch === ',' && !q) { row.push(cur.trim()); cur = '' }
    else if ((ch === '\n' || ch === '\r') && !q) {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cur.trim()); if (row.some(Boolean)) rows.push(row); row = []; cur = ''
    } else cur += ch
  }
  if (cur || row.length) { row.push(cur.trim()); if (row.some(Boolean)) rows.push(row) }
  if (rows.length < 2) return []
  const hdrs = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
  return rows.slice(1).map((vals) => { const o: Record<string, string> = {}; hdrs.forEach((h, i) => { o[h] = vals[i] || '' }); return o })
}

const normDate = (v: string) => {
  const m = String(v || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '')
}
const num = (v: string) => Number(String(v || '').replace(/[$,]/g, '')) || 0

export default function AccessJobsHoursImporter() {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [lookupFile, setLookupFile] = useState<File | null>(null)
  const [hoursFile, setHoursFile] = useState<File | null>(null)

  async function importMasterCsv(file: File) {
    setBusy(true); setStatus('Reading CSV file...')
    const rows = parseCsvRows(await file.text())
    setStatus(`Loaded ${rows.length.toLocaleString()} rows. Syncing Shows & Crew...`)
    const allShows: ShowLookupRow[] = []; let sFrom = 0
    while (true) {
      const { data } = await supabase.from('shows').select('id, job_number, project_name').range(sFrom, sFrom + 999)
      if (!data?.length) break; allShows.push(...(data as ShowLookupRow[])); if (data.length < 1000) break; sFrom += 1000
    }
    const crew = await fetchAllCrew<CrewLookupRow>(supabase)
    const showMap = new Map<string, string>()
    allShows.forEach((s) => {
      if (s.job_number) showMap.set(`J:${s.job_number.trim()}`, s.id)
      if (s.project_name) showMap.set(`N:${s.project_name.trim().toLowerCase()}`, s.id)
    })
    const newShows: NewShowInsert[] = []; const seenKeys = new Set<string>()
    for (const r of rows) {
      const jn = (r.jobnumber || '').trim(); const pn = (r.projectname || '').trim()
      const key = jn ? `J:${jn}` : `N:${pn.toLowerCase()}`
      if (!pn || showMap.has(key) || seenKeys.has(key)) continue
      seenKeys.add(key)
      const sd = normDate(r.begin) || normDate(r.dateworked) || '2020-01-01'
      newShows.push({ project_name: pn, job_number: jn || null, emp_job_number: r.vendorjobnumber || null, start_date: sd, end_date: normDate(r.end) || sd, status: 'COMPLETED' })
    }
    for (let i = 0; i < newShows.length; i += 75) {
      const { data, error } = await supabase.from('shows').insert(newShows.slice(i, i + 75)).select('id, job_number, project_name')
      if (error) { setStatus(`Show import batch error: ${error.message}`); break }
      ;((data || []) as ShowLookupRow[]).forEach((s) => {
        if (s.job_number) showMap.set(`J:${s.job_number.trim()}`, s.id)
        if (s.project_name) showMap.set(`N:${s.project_name.trim().toLowerCase()}`, s.id)
      })
    }
    const bySsn = new Map<string, string>(); const byName = new Map<string, string>()
    crew.forEach((c) => {
      const d = String(c.last4_ssn || c.ssn || '').replace(/\D/g, ''); if (d.length >= 4) bySsn.set(d.slice(-4), c.id)
      byName.set(`${String(c.last_name || '').toLowerCase().trim()}|${String(c.first_name || '').toLowerCase().trim().slice(0, 3)}`, c.id)
    })
    const missingCrew = new Map<string, NewCrewInsert>()
    for (const r of rows) {
      const s4 = String(r.ssnum || '').replace(/\D/g, '').slice(-4)
      const nk = `${(r.lastname || '').toLowerCase().trim()}|${(r.firstname || '').toLowerCase().trim().slice(0, 3)}`
      if ((s4 && bySsn.has(s4)) || byName.has(nk) || !r.lastname) continue
      const mk = s4 || nk
      if (!missingCrew.has(mk)) missingCrew.set(mk, { first_name: (r.firstname || '').trim(), last_name: (r.lastname || '').trim(), last4_ssn: s4 || null, sen_number: Number(r.sennumber) || null, email: r.emailaddress || null, phone: r.mobilephone || null, active: true })
    }
    if (missingCrew.size) {
      const { data: insCrew, error: crewErr } = await supabase.from('crew_members').insert(Array.from(missingCrew.values())).select('id, first_name, last_name, last4_ssn')
      if (crewErr) setStatus(`Crew import error: ${crewErr.message}`)
      ;((insCrew || []) as CrewLookupRow[]).forEach((c) => {
        const d = String(c.last4_ssn || '').replace(/\D/g, ''); if (d.length >= 4) bySsn.set(d.slice(-4), c.id)
        byName.set(`${String(c.last_name || '').toLowerCase().trim()}|${String(c.first_name || '').toLowerCase().trim().slice(0, 3)}`, c.id)
      })
    }
    setStatus('Checking existing shift entries to prevent duplicates...')
    const exKeys = new Set<string>(); let eFrom = 0
    while (true) {
      const { data } = await supabase.from('steward_time_entries').select('show_id, employee_id, date_worked, st_hours, ot_hours, dt_hours').range(eFrom, eFrom + 999)
      if (!data?.length) break
      ;(data as ExistingShiftKeyRow[]).forEach((x) => exKeys.add(`${x.show_id}|${x.employee_id}|${x.date_worked}|${x.st_hours}|${x.ot_hours}|${x.dt_hours}`))
      if (data.length < 1000) break; eFrom += 1000
    }
    const entries: StewardTimeEntryInsert[] = []
    for (const r of rows) {
      const jn = (r.jobnumber || '').trim(); const pn = (r.projectname || '').trim()
      const showId = (jn && showMap.get(`J:${jn}`)) || showMap.get(`N:${pn.toLowerCase()}`)
      const s4 = String(r.ssnum || '').replace(/\D/g, '').slice(-4)
      const nk = `${(r.lastname || '').toLowerCase().trim()}|${(r.firstname || '').toLowerCase().trim().slice(0, 3)}`
      const empId = (s4 && bySsn.get(s4)) || byName.get(nk)
      const dw = normDate(r.dateworked) || normDate(r.begin)
      if (!showId || !empId || !dw) continue
      const dk = `${showId}|${empId}|${dw}|${num(r.st)}|${num(r.ot)}|${num(r.dt)}`
      if (exKeys.has(dk)) continue; exKeys.add(dk)
      entries.push({
        show_id: showId, employee_id: empId, date_worked: dw, base_rate: num(r.rates), show_call_rate: num(r.showcallspecrate),
        st_hours: num(r.st), ot_hours: num(r.ot), dt_hours: num(r.dt), hdr_hours: num(r.hdt), mp_hours: num(r.mphrs),
        num_show_calls: num(r.numshowcalls), num_ext_shows: num(r.numextshows), special_rate: num(r.specialrate),
        special_rate_hours: num(r.specialratehrs), ta_rate1: num(r.tarate1), ta_rate1_hours: num(r.tarate1hrs), ta_rate_spec: num(r.taratespec),
      })
    }
    let inserted = 0; let lastErr = ''
    for (let i = 0; i < entries.length; i += 500) {
      setStatus(`Inserting shifts ${i + 1}–${Math.min(i + 500, entries.length)} of ${entries.length.toLocaleString()}...`)
      const { error } = await supabase.from('steward_time_entries').insert(entries.slice(i, i + 500))
      if (error) lastErr = error.message; else inserted += Math.min(500, entries.length - i)
    }
    setStatus('Mapping techs onto Job Rosters (labor_calls & call_assignments)...')
    const exCalls: ExistingLaborCallRow[] = []; let cFrom = 0
    while (true) {
      const { data } = await supabase.from('labor_calls').select('show_id, call_start').range(cFrom, cFrom + 999)
      if (!data?.length) break; exCalls.push(...(data as ExistingLaborCallRow[])); if (data.length < 1000) break; cFrom += 1000
    }
    const hasCall = new Set((exCalls || []).map((x) => `${x.show_id}|${String(x.call_start || '').slice(0, 10)}`))
    const callGroups = new Map<string, CallGroup>()
    for (const e of entries) {
      const ck = `${e.show_id}|${e.date_worked}`
      if (hasCall.has(ck)) continue
      const g = callGroups.get(ck) || { show_id: e.show_id, call_start: `${e.date_worked}T08:00:00-08:00`, emps: new Set<string>() }
      g.emps.add(e.employee_id); callGroups.set(ck, g)
    }
    let assigned = 0; const groups = Array.from(callGroups.values())
    for (let i = 0; i < groups.length; i += 200) {
      const chunk = groups.slice(i, i + 200)
      const { data: lcs } = await supabase.from('labor_calls').insert(chunk.map((g) => ({ show_id: g.show_id, call_start: g.call_start, headcount_needed: g.emps.size, status: 'FILLED' }))).select('id, show_id, call_start')
      const lcMap = new Map(((lcs || []) as InsertedLaborCallRow[]).map((x) => [`${x.show_id}|${String(x.call_start).slice(0, 10)}`, x.id]))
      const asgBatch = chunk.flatMap((g) => {
        const cid = lcMap.get(`${g.show_id}|${g.call_start.slice(0, 10)}`)
        return cid ? Array.from(g.emps).map((eid) => ({ call_id: cid, employee_id: eid, status: 'CONFIRMED' })) : []
      })
      for (let j = 0; j < asgBatch.length; j += 500) {
        const { error: aErr } = await supabase.from('call_assignments').insert(asgBatch.slice(j, j + 500))
        if (!aErr) assigned += Math.min(500, asgBatch.length - j)
      }
    }
    setBusy(false); setStatus(lastErr ? `Error: ${lastErr}` : `Done! Created ${newShows.length} Jobs, ${inserted.toLocaleString()} shift entries & ${assigned.toLocaleString()} roster assignments.`)
  }

  async function syncRostersFromDb() {
    setBusy(true); setStatus('Reading imported shifts & mapped positions...')
    const all: SyncShiftRow[] = []; let from = 0
    while (true) {
      const { data } = await supabase.from('steward_time_entries').select('show_id, employee_id, date_worked, position_id').range(from, from + 999)
      if (!data?.length) break; all.push(...(data as SyncShiftRow[])); if (data.length < 1000) break; from += 1000
    }
    const showIds = Array.from(new Set(all.map((e) => e.show_id).filter((id): id is string => Boolean(id))))
    setStatus(`Refreshing Dispatch calls for ${showIds.length.toLocaleString()} imported jobs...`)
    for (let i = 0; i < showIds.length; i += 50) {
      const ch = showIds.slice(i, i + 50)
      const { data: oldLc } = await supabase.from('labor_calls').select('id').in('show_id', ch)
      const cids = ((oldLc || []) as IdRow[]).map((x) => x.id)
      for (let j = 0; j < cids.length; j += 75) await supabase.from('call_assignments').delete().in('call_id', cids.slice(j, j + 75))
      await supabase.from('labor_calls').delete().in('show_id', ch)
    }
    const groups = new Map<string, CallGroup>()
    for (const e of all) {
      if (!e.show_id || !e.employee_id || !e.date_worked) continue
      const pid = e.position_id ? Number(e.position_id) : null
      const ck = `${e.show_id}|${e.date_worked}|${pid ?? 'none'}`
      const g = groups.get(ck) || { show_id: e.show_id, position_id: pid, call_start: `${e.date_worked}T08:00:00-08:00`, emps: new Set<string>() }
      g.emps.add(e.employee_id); groups.set(ck, g)
    }
    let assigned = 0; const list = Array.from(groups.values())
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100)
      const { data: lcs } = await supabase.from('labor_calls').insert(chunk.map((g) => ({ show_id: g.show_id, position_id: g.position_id, call_start: g.call_start, headcount_needed: g.emps.size, dispatch_status: 'published', call_phase: 'Show' }))).select('id, show_id, position_id, call_start')
      const lcMap = new Map(((lcs || []) as InsertedLaborCallRow[]).map((x) => [`${x.show_id}|${String(x.call_start).slice(0, 10)}|${x.position_id ?? 'none'}`, x.id]))
      const asgBatch = chunk.flatMap((g) => {
        const cid = lcMap.get(`${g.show_id}|${g.call_start.slice(0, 10)}|${g.position_id ?? 'none'}`)
        return cid ? Array.from(g.emps).map((eid) => ({ call_id: cid, employee_id: eid, status: 'confirmed' })) : []
      })
      for (let j = 0; j < asgBatch.length; j += 250) {
        const { error } = await supabase.from('call_assignments').insert(asgBatch.slice(j, j + 250))
        if (!error) assigned += Math.min(250, asgBatch.length - j)
      }
      setStatus(`Rebuilding Dispatch rosters... ${assigned.toLocaleString()} crew assigned`)
    }
    setBusy(false); setStatus(`Dispatch Sync Complete! Mapped ${assigned.toLocaleString()} crew across ${list.length.toLocaleString()} position calls.`)
  }
  async function mapPositionsFromCsvs(lookupFile: File, hoursFile: File) {
    setBusy(true); setStatus('Matching Access Tech_Jobs IDs to Supabase Positions...')
    const [lkRows, hrRows, posRes] = await Promise.all([
      lookupFile.text().then(parseCsvRows), hoursFile.text().then(parseCsvRows),
      supabase.from('positions').select('id, position_title, level_number'),
    ])
    const dbPos = (posRes.data || []) as PositionLookupRow[]
    const normTitle = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
    const byNorm = new Map(dbPos.map((p) => [normTitle(p.position_title), p]))
    const accessIdToDb = new Map<string, { id: number; lvl: number }>()
    for (const r of lkRows) {
      const aid = (r.id || '').trim(); const title = (r.techjobs || r.positiontitle || '').trim()
      if (!aid || !title) continue
      const hit = byNorm.get(normTitle(title)) || dbPos.find((p) => normTitle(p.position_title).includes(normTitle(title)) || normTitle(title).includes(normTitle(p.position_title)))
      if (hit) accessIdToDb.set(aid, { id: hit.id, lvl: Number(r.level) || hit.level_number || 1 })
    }
    const allShows: ShowLookupRow[] = []; let sFrom = 0
    while (true) {
      const { data } = await supabase.from('shows').select('id, job_number, project_name').range(sFrom, sFrom + 999)
      if (!data?.length) break; allShows.push(...(data as ShowLookupRow[])); if (data.length < 1000) break; sFrom += 1000
    }
    const showMap = new Map<string, string>()
    allShows.forEach((s) => {
      if (s.job_number) showMap.set(`J:${s.job_number.trim()}`, s.id)
      if (s.project_name) showMap.set(`N:${s.project_name.trim().toLowerCase()}`, s.id)
    })
    const bySsn = new Map<string, string>(); const byName = new Map<string, string>()
    ;(await fetchAllCrew<CrewLookupRow>(supabase)).forEach((m) => {
      const d = String(m.last4_ssn || m.ssn || '').replace(/\D/g, ''); if (d.length >= 4) bySsn.set(d.slice(-4), m.id)
      byName.set(`${String(m.last_name || '').toLowerCase().trim()}|${String(m.first_name || '').toLowerCase().trim().slice(0, 3)}`, m.id)
    })
    const keyToPos = new Map<string, { id: number; lvl: number }>(); const showDatePos = new Map<string, number>()
    for (const r of hrRows) {
      const mapped = accessIdToDb.get((r.assignment || '').trim()); if (!mapped) continue
      const jn = (r.jobnumber || '').trim(); const pn = (r.projectname || '').trim()
      const showId = (jn && showMap.get(`J:${jn}`)) || showMap.get(`N:${pn.toLowerCase()}`)
      const s4 = String(r.ssnum || '').replace(/\D/g, '').slice(-4)
      const nk = `${(r.lastname || '').toLowerCase().trim()}|${(r.firstname || '').toLowerCase().trim().slice(0, 3)}`
      const empId = (s4 && bySsn.get(s4)) || byName.get(nk); const dw = normDate(r.dateworked) || normDate(r.begin)
      if (!showId || !empId || !dw) continue
      keyToPos.set(`${showId}|${empId}|${dw}`, mapped); showDatePos.set(`${showId}|${dw}`, mapped.id)
    }
    const groups = new Map<string, { pid: number; lvl: number; ids: string[] }>(); let from = 0
    while (true) {
      const { data } = await supabase.from('steward_time_entries').select('id, show_id, employee_id, date_worked').range(from, from + 999)
      if (!data?.length) break
      for (const e of data) {
        const hit = keyToPos.get(`${e.show_id}|${e.employee_id}|${e.date_worked}`); if (!hit) continue
        const gk = `${hit.id}|${hit.lvl}`; const g = groups.get(gk) || { pid: hit.id, lvl: hit.lvl, ids: [] }
        g.ids.push(e.id); groups.set(gk, g)
      }
      if (data.length < 1000) break; from += 1000
    }
    let updated = 0
    for (const g of Array.from(groups.values())) {
      const chunks: string[][] = []
      for (let i = 0; i < g.ids.length; i += 75) chunks.push(g.ids.slice(i, i + 75))
      for (let i = 0; i < chunks.length; i += 5) {
        const slice = chunks.slice(i, i + 5)
        await Promise.all(slice.map(async (ch) => {
          const { error } = await supabase.from('steward_time_entries').update({ position_id: g.pid, level_number: g.lvl }).in('id', ch)
          if (!error) updated += ch.length
        }))
        setStatus(`Updating positions... ${updated.toLocaleString()} shifts mapped so far`)
      }
    }
    const callByPos = new Map<number, string[]>(); let cFrom = 0
    while (true) {
      const { data } = await supabase.from('labor_calls').select('id, show_id, call_start').range(cFrom, cFrom + 999)
      if (!data?.length) break
      for (const lc of data) { const pid = showDatePos.get(`${lc.show_id}|${String(lc.call_start || '').slice(0, 10)}`); if (pid) callByPos.set(pid, [...(callByPos.get(pid) || []), lc.id]) }
      if (data.length < 1000) break; cFrom += 1000
    }
    for (const [pid, cids] of Array.from(callByPos.entries())) {
      for (let i = 0; i < cids.length; i += 75) await supabase.from('labor_calls').update({ position_id: pid }).in('id', cids.slice(i, i + 75))
    }
    setBusy(false); setStatus(`Positions Mapped! Updated ${updated.toLocaleString()} shift entries & ${callByPos.size} position groups out of Archived.`)
  }
  function downloadSampleCsv() {
    const sample = 'Project Name,Job_Number,Vendor_Job_Number,Begin,End,DateWorked,Assignment,Rates,ST,OT,DT,HDT,M_P_Hrs,NumShowCalls,Job_Notes,LastName,FirstName,SS_NUM,Sen_Number,E-mail Address,MobilePhone\n"Annual Tech Summit 2026","2605010","V-9012","2026-05-10","2026-05-12","2026-05-10","69","$58.03","8.00","2.00","0.00","0.00","1","0","Main Ballroom","Giles","Patrick","565-90-3373","20","pgiles@example.com","4085550199"'
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([sample], { type: 'text/csv' })); a.download = 'npware_jobs_hours_template.csv'; a.click()
  }

  return (
    <div className="rounded border border-slate-700 bg-slate-950/60 p-4 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-amber-300">CSV Importer: Jobs &amp; Hours</div>
          <div className="text-[11px] text-slate-400">Import historical or external payroll CSVs into Shows, Crew Profiles, Steward Time Entries, and Dispatch Rosters.</div>
        </div>
        <button type="button" onClick={downloadSampleCsv} className="rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700">Download Sample CSV Template</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded border border-slate-800 bg-slate-900/80 p-3 text-[11px] text-slate-300">
        <div className="space-y-1.5">
          <div className="font-bold text-amber-300">Part A: Import Jobs, Crew &amp; Shift Hours</div>
          <ul className="list-disc pl-4 space-y-1 text-slate-400">
            <li><strong>Required Headers (Row 1):</strong> Include <code>Project Name</code>, <code>DateWorked</code>, <code>LastName</code>, and <code>FirstName</code>.</li>
            <li><strong>Optional Job &amp; Pay Headers:</strong> <code>Job_Number</code>, <code>Vendor_Job_Number</code>, <code>Begin</code>, <code>End</code>, <code>Rates</code>, <code>ST</code>, <code>OT</code>, <code>DT</code>, <code>HDT</code>, <code>M_P_Hrs</code>, <code>NumShowCalls</code>, <code>NumExtShows</code>, <code>SpecialRate</code>, <code>SpecialRateHrs</code>, <code>TARate1</code>, <code>TA_Rate1Hrs</code>, <code>TARateSpec</code>.</li>
            <li><strong>Duplicate Protection:</strong> Existing shows (matched by <code>Job_Number</code> or <code>Project Name</code>), crew (matched by <code>SS_NUM</code> last 4 or name), and identical shift rows are automatically skipped so re-uploading never creates duplicates.</li>
            <li><strong>Formatting:</strong> Currency symbols (<code>$58.03</code>) and date/time exports are cleaned automatically. Keep this tab open until the green status banner completes.</li>
          </ul>
        </div>
        <div className="space-y-1.5">
          <div className="font-bold text-cyan-300">Part B: Map Positions &amp; Sync Dispatch Rosters</div>
          <ul className="list-disc pl-4 space-y-1 text-slate-400">
            <li><strong>Position Lookup CSV:</strong> If your Jobs &amp; Hours CSV uses numeric role codes in an <code>Assignment</code> column, select your 2-column Position Lookup CSV (<code>ID</code>, <code>Tech_Jobs</code>, optional <code>Level</code>) alongside your Jobs &amp; Hours CSV and click <strong>Map Positions to Imported Shifts</strong>.</li>
            <li><strong>Canonical Matching:</strong> Role labels are normalized to your existing NPware positions (e.g., <em>Steward</em>, <em>Head Rigger</em>, <em>Carpenter</em>) without creating duplicate skill rows.</li>
            <li><strong>Sync Dispatch Rosters:</strong> Click <strong>Sync Job Rosters from Imported Hours</strong> to generate confirmed Dispatch call sheets and copy mapped positions onto Dispatch labor calls.</li>
          </ul>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".csv" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) importMasterCsv(f) }} className="block text-slate-200 file:mr-3 file:rounded file:border-0 file:bg-cyan-600 file:px-3 file:py-1.5 file:font-bold file:text-white hover:file:bg-cyan-500" />
        <button type="button" disabled={busy} onClick={syncRostersFromDb} className="rounded bg-amber-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">Sync Job Rosters from Imported Hours</button>
      </div>
      <div className="rounded border border-cyan-800/60 bg-slate-900/80 p-3 space-y-2 text-[11px]">
        <div className="font-bold text-cyan-300">Position Mapper (Replace &ldquo;Archived&rdquo; Labels with Real Positions)</div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200">
            <span className="font-bold text-amber-300">1. Position Lookup CSV:</span> {lookupFile ? <span className="text-emerald-400 font-bold">&#10003; {lookupFile.name}</span> : <span className="text-slate-400">Select file...</span>}
            <input type="file" accept=".csv" onChange={(e) => setLookupFile(e.target.files?.[0] || null)} className="mt-1 block text-slate-300" />
          </label>
          <label className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200">
            <span className="font-bold text-amber-300">2. Jobs &amp; Hours CSV:</span> {hoursFile ? <span className="text-emerald-400 font-bold">&#10003; {hoursFile.name}</span> : <span className="text-slate-400">Select file...</span>}
            <input type="file" accept=".csv" onChange={(e) => setHoursFile(e.target.files?.[0] || null)} className="mt-1 block text-slate-300" />
          </label>
          <button type="button" disabled={busy || !lookupFile || !hoursFile} onClick={() => lookupFile && hoursFile && mapPositionsFromCsvs(lookupFile, hoursFile)} className="rounded bg-emerald-600 px-3.5 py-2 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40">
            {!lookupFile && !hoursFile ? 'Select Both CSVs First' : !lookupFile ? 'Select Position Lookup CSV (1)' : !hoursFile ? 'Select Jobs & Hours CSV (2)' : 'Map Positions to Imported Shifts'}
          </button>
        </div>
      </div>
      {status && <div className="rounded bg-emerald-950/70 border border-emerald-500/40 px-3 py-2 font-bold text-emerald-200">{status}</div>}
    </div>
  )
}