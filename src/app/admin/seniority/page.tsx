'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import AdminSubNav from '@/components/AdminSubNav'
import { fetchAllCrew } from '@/lib/fetchCrew'
import { gridCellProps } from '@/lib/tableNav'
import type { TableRow, TableUpdate } from '@/lib/supabase'

interface StagedSeniorityRow {
  newSen: number
  rawName: string
  tier: string
  matchedCrewId: string
  oldSen: number | null
  status: 'MATCHED' | 'UNCHANGED' | 'UNMATCHED'
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

const Tip = ({ text }: { text: string }) => (
  <span className="group relative ml-1.5 inline-flex align-middle">
    <span tabIndex={0} className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-950 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500 hover:text-slate-950">?</span>
    <span className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-1.5 w-64 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-[11px] font-normal leading-snug text-slate-200 shadow-xl group-hover:visible group-focus-within:visible">{text}</span>
  </span>
)

export default function AdminSeniorityPage() {
  const [crew, setCrew] = useState<TableRow<'crew_members'>[]>([])
  const [loading, setLoading] = useState(true)
  const [rawText, setRawText] = useState('')
  const [staged, setStaged] = useState<StagedSeniorityRow[]>([])
  const [publishing, setPublishing] = useState(false)
  const [readingFile, setReadingFile] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [search, setSearch] = useState('')
  const [onlyMembers, setOnlyMembers] = useState(true)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [editingMatchIdx, setEditingMatchIdx] = useState<number | null>(null)

  async function loadCrew() {
    setLoading(true); const all = await fetchAllCrew<TableRow<'crew_members'>>(supabase); setCrew(all || []); setLoading(false)
  }
  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadCrew()
    })
    return () => {
      active = false
    }
  }, [])

  const norm = (s: string) => String(s || '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/[^a-z]/g, '')

  function parseList(text: string) {
    setErr(""); setMsg("")
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (!lines.length) { setErr("Paste or upload a seniority list first."); return }
    const rows: StagedSeniorityRow[] = []
    const badWords = /\b(list|seniority|page|effective|updated|revised|local|iatse|notice|note|message|overhire|referral|member|total|date|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i
    for (const ln of lines) {
      if (/^```/.test(ln) || badWords.test(ln)) continue
      const cols = ln.includes("\t") ? ln.split("\t") : ln.includes(",") ? ln.split(",") : null
      let senNum: number | null = null, last = "", first = ""
      if (cols && cols.length >= 3 && /^\d{1,4}(\.\d+)?$/.test(cols[0].trim())) {
        senNum = Number(cols[0].trim()); last = cols[1].trim(); first = cols[2].trim()
      } else {
        const m = ln.match(/^#?\s*(\d{1,4}(?:\.\d+)?)\s*[\t|,:\-.)\s]+([A-Za-z][A-Za-z'\-\s,.]+)$/)
        if (!m) continue
        senNum = Number(m[1])
        const rest = m[2].trim()
        if (rest.includes(",")) { const [l, f] = rest.split(",").map((x) => x.trim()); last = l; first = (f || "").split(/\s+/)[0] || "" }
        else { const p = rest.split(/\s+/).filter(Boolean); if (p.length >= 2 && p.length <= 4) { first = p[0]; last = p.slice(1).join(" ") } }
      }
      if (!senNum || !last || !first || last.length < 2 || first.length < 2) continue
      const nl = norm(last), nf = norm(first)
      const match = crew.find((c) => norm(c.last_name) === nl && norm(c.first_name) === nf)
        || crew.find((c) => norm(c.last_name) === nl && nf && norm(c.first_name).startsWith(nf.slice(0, 3)))
      const oldSen = match?.sen_number != null ? Number(match.sen_number) : null
      const status = !match ? "UNMATCHED" : oldSen === senNum ? "UNCHANGED" : "MATCHED"
      rows.push({ newSen: senNum, rawName: last + ", " + first, tier: "", matchedCrewId: match ? String(match.id) : "", oldSen, status })
    }
    rows.sort((a, b) => a.newSen - b.newSen)
    setStaged(rows)
    setMsg("Parsed " + rows.length + " people (" + rows.filter((r) => r.status === "MATCHED").length + " updates, " + rows.filter((r) => r.status === "UNCHANGED").length + " unchanged, " + rows.filter((r) => r.status === "UNMATCHED").length + " unmatched).")
  }

  async function handleFileUpload(f?: File | null) {
    if (!f) return
    setErr(''); setMsg(''); setReadingFile(true)
    try {
      if (/\.pdf$/i.test(f.name)) {
        const fd = new FormData(); fd.append('file', f)
        const res = await fetch('/api/parse-seniority', { method: 'POST', body: fd })
        const data = await res.json()
        if (!res.ok) { setErr(data.error || 'PDF parse failed'); setReadingFile(false); return }
        setRawText(data.text || ''); parseList(data.text || '')
      } else {
        const t = await f.text(); setRawText(t); parseList(t)
      }
    } catch (ex: unknown) { setErr(ex instanceof Error ? ex.message : 'File read error') }
    setReadingFile(false)
  }

  async function publishStaged() {
    const valid = staged.filter((r) => r.matchedCrewId && Number.isFinite(r.newSen))
    if (!valid.length) { setErr('No matched rows to publish.'); return }
    setPublishing(true); setErr(''); setMsg('')
    let ok = 0
    for (const r of valid) {
      const patch: TableUpdate<'crew_members'> = { sen_number: r.newSen }
      if (/member/i.test(r.tier)) { patch.is_overhire = false; patch.roster_classification = 'MEMBER' }
      const { error } = await supabase.from('crew_members').update(patch).eq('id', r.matchedCrewId)
      if (!error) ok++
    }
    setPublishing(false); setStaged([]); setMsg(`Published annual seniority update for ${ok} crew members.`); await loadCrew()
  }

  async function saveSingle(id: string) {
    if (edits[id] === undefined) return
    const val = edits[id].trim() === '' ? null : Number(edits[id])
    const { error } = await supabase.from('crew_members').update({ sen_number: val }).eq('id', id)
    if (error) { setErr(error.message); return }
    setEdits((p) => { const n = { ...p }; delete n[id]; return n }); setMsg('Updated Sen #.'); await loadCrew()
  }

  async function deleteRow(c: TableRow<'crew_members'>) {
    if (!confirm(`Delete ${c.last_name}, ${c.first_name} from the roster?`)) return
    setErr(''); setMsg('')
    const { error } = await supabase.from('crew_members').delete().eq('id', c.id)
    if (error) {
      await supabase.from('crew_members').update({ active: false, sen_number: null }).eq('id', c.id)
      setMsg(`Archived ${c.last_name}, ${c.first_name} (linked to past records).`)
    } else {
      setMsg(`Deleted ${c.last_name}, ${c.first_name}.`)
    }
    await loadCrew()
  }

  const sortedList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return crew
      .filter((c) => (!onlyMembers || !c.is_overhire) && (!q || `${c.last_name} ${c.first_name} ${c.sen_number ?? ''}`.toLowerCase().includes(q)))
      .sort((a, b) => (Number(a.sen_number ?? 999999) - Number(b.sen_number ?? 999999)) || String(a.last_name || '').localeCompare(String(b.last_name || '')))
  }, [crew, search, onlyMembers])
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-xs text-slate-100">
      <AdminSubNav />
      <details open className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-4 py-2.5 text-slate-200">
        <summary className="cursor-pointer font-bold text-cyan-300">How to Update the Annual Seniority List (Quick Guide — hover any <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-950 text-[10px]">?</span> for tips)</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[11px] text-slate-300">
          <li><b>Upload or Paste:</b> Drag &amp; drop the union seniority <b>PDF / CSV / TXT</b> into the box below (or paste lines as <code>Rank, LastName, FirstName</code>).</li>
          <li><b>Review Staged Matches:</b> Click <b>Parse &amp; Preview Diff</b>. Amber <b>MATCHED</b> rows show rank changes (<code>Old # -&gt; New Sen #</code>). Red <b>UNMATCHED</b> rows can be linked via the dropdown or removed with <b>Drop</b>.</li>
          <li><b>Publish to Roster:</b> Click <b>Accept &amp; Publish</b> to save all matched seniority numbers to <code>crew_members</code> in one batch.</li>
        </ol>
      </details>
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) handleFileUpload(f) }} className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h1 className="text-lg font-bold text-white">Annual Seniority List &amp; Parser<Tip text="Upload your yearly union seniority PDF or CSV here. Nothing changes in the live database until you review the preview and click Accept & Publish." /></h1><p className="text-slate-400">Drag &amp; drop or upload a PDF / CSV / TXT seniority list, or paste rows below.</p></div>
          <label className="cursor-pointer rounded-lg bg-cyan-600 px-3 py-1.5 font-bold text-white hover:bg-cyan-500">{readingFile ? <span className="animate-pulse text-amber-200">READING PDF...</span> : 'Upload PDF / CSV / TXT'}<input type="file" accept=".pdf,.csv,.txt,.tsv,application/pdf" onChange={(e) => { handleFileUpload(e.target.files?.[0]); e.target.value = '' }} className="hidden" /></label>
        </div>
        {err && <div className="rounded border border-rose-500/50 bg-rose-950/60 p-2 text-rose-200">{err}</div>}
        {msg && <div className="rounded border border-emerald-500/50 bg-emerald-950/60 p-2 font-semibold text-emerald-200">{msg}</div>}
        <textarea rows={4} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder="Drop a PDF/CSV anywhere in this box, or paste annual seniority rows (e.g. '1, Smith, John' or '39  Wandling, Leonard')..." className="w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-slate-100" />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => parseList(rawText)} className="rounded bg-amber-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-amber-400">Parse &amp; Preview Diff<Tip text="Reads the text box above, matches each name to crew_members, and builds a safe preview table without saving yet." /></button>
          {staged.length > 0 && <>
            <button type="button" onClick={publishStaged} disabled={publishing} className="rounded bg-emerald-600 px-4 py-1.5 font-bold text-white hover:bg-emerald-500">{publishing ? 'Publishing...' : `Accept & Publish (${staged.filter((r) => r.matchedCrewId).length} Matched)`}</button>
            <button type="button" onClick={() => setStaged((p) => p.filter((x) => x.matchedCrewId))} className="rounded border border-rose-500/40 bg-rose-950/70 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-900">Drop Unmatched ({staged.filter((r) => !r.matchedCrewId).length})</button><button type="button" onClick={() => setStaged([])} className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-300">Clear Preview</button>
          </>}
        </div>
        {staged.length > 0 && (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-800">
            <table className="w-full text-left"><thead className="sticky top-0 bg-slate-950 text-slate-400"><tr><th className="p-2">New Sen #</th><th className="p-2">Parsed Name</th><th className="p-2">Matched Crew</th><th className="p-2">Old #</th><th className="p-2">Status<Tip text="MATCHED (amber) = rank will update. UNCHANGED (green) = already matches. UNMATCHED (red) = select a crew member or click Drop." /></th><th className="p-2">Drop</th></tr></thead>
              <tbody className="divide-y divide-slate-800">{staged.map((r, i) => (
                <tr key={i} className={r.status === 'UNMATCHED' ? 'bg-rose-950/30' : r.status === 'MATCHED' ? 'bg-amber-950/20' : ''}>
                  <td className="p-2"><input {...gridCellProps('sen-staged', i, 0)} type="number" step="0.1" value={r.newSen} onChange={(e) => setStaged((p) => p.map((x, idx) => idx === i ? { ...x, newSen: Number(e.target.value) } : x))} className="w-20 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-cyan-300" /></td>
                  <td className="p-2 font-semibold">{r.rawName}</td>
                  <td className="p-2">{(r.status === 'UNMATCHED' || editingMatchIdx === i) ? (<select autoFocus={editingMatchIdx === i} onBlur={() => setEditingMatchIdx(null)} value={r.matchedCrewId} onChange={(e) => { const cid = e.target.value; const cObj = crew.find((x) => String(x.id) === cid); setStaged((p) => p.map((x, idx) => idx === i ? { ...x, matchedCrewId: cid, oldSen: cObj?.sen_number ?? null, status: !cid ? 'UNMATCHED' : Number(cObj?.sen_number) === x.newSen ? 'UNCHANGED' : 'MATCHED' } : x)); setEditingMatchIdx(null) }} className="w-full max-w-xs rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"><option value="">-- Unmatched --</option>{crew.map((c) => <option key={c.id} value={c.id}>{c.last_name}, {c.first_name} (#{c.sen_number ?? '-'})</option>)}</select>) : (<div className="flex items-center justify-between gap-2"><span>{(() => { const m = crew.find((x) => String(x.id) === r.matchedCrewId); return m ? `${m.last_name}, ${m.first_name}` : r.matchedCrewId })()}</span><button type="button" onClick={() => setEditingMatchIdx(i)} className="text-[10px] text-cyan-400 hover:underline">Change</button></div>)}</td>
                  <td className="p-2 font-mono text-slate-400">{r.oldSen ?? '-'}</td>
                  <td className="p-2"><span className={`rounded px-2 py-0.5 text-[10px] font-bold ${r.status === 'MATCHED' ? 'bg-amber-500 text-slate-950' : r.status === 'UNCHANGED' ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-600 text-white'}`}>{r.status}</span></td><td className="p-2"><button type="button" onClick={() => setStaged((p) => p.filter((_, idx) => idx !== i))} className="rounded bg-rose-950/80 border border-rose-500/40 px-2 py-0.5 font-bold text-rose-200 hover:bg-rose-800">Drop</button></td>
                </tr>
              ))}</tbody></table>
          </div>
        )}
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Current Seniority Roster ({sortedList.length})<Tip text="Live seniority ranks saved in crew_members. Edit any number inline and click Save, or use Clear Sen # < 1 to blank out invalid 0 ranks." /></h2>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={onlyMembers} onChange={(e) => setOnlyMembers(e.target.checked)} /> Members Only<Tip text="Checked = shows card-holding Members only. Uncheck to include Overhires." /></label>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or Sen #..." className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-white" />
          </div>
        </div>
        {loading ? <div className="text-slate-400">Loading roster...</div> : (
          <div className="max-h-[480px] overflow-y-auto rounded-lg border border-slate-800">
            <table className="w-full text-left"><thead className="sticky top-0 bg-slate-950 text-slate-400"><tr><th className="p-2">Sen #</th><th className="p-2">Last Name</th><th className="p-2">First Name</th><th className="p-2">List</th><th className="p-2">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-800">{sortedList.map((c, rowIdx) => {
                const val = edits[c.id] !== undefined ? edits[c.id] : (c.sen_number ?? '')
                return (<tr key={c.id} className="hover:bg-slate-800/40"><td className="p-2"><input {...gridCellProps('sen-roster', rowIdx, 0)} type="number" step="0.1" value={val} onChange={(e) => setEdits((p) => ({ ...p, [c.id]: e.target.value }))} className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-amber-300" /></td><td className="p-2 font-bold">{c.last_name}</td><td className="p-2">{c.first_name}</td><td className="p-2">{c.is_overhire ? 'OVERHIRE' : 'MEMBER'}</td><td className="p-2 flex items-center gap-1.5">{edits[c.id] !== undefined && <button type="button" onClick={() => saveSingle(c.id)} className="rounded bg-emerald-600 px-2.5 py-0.5 font-bold text-white">Save</button>}<button type="button" onClick={() => deleteRow(c)} className="rounded bg-rose-950/80 border border-rose-500/40 px-2 py-0.5 text-rose-200 hover:bg-rose-800">Del</button></td></tr>)
              })}</tbody></table>
          </div>
        )}
      </div>
    </div>
  )
}