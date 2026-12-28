'use client';
import * as XLSX from 'xlsx';
import { useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { fetchAllCrew } from '@/lib/fetchCrew';
import { appToast } from '@/components/AppDialogHost';
import { parseCsvRows, classifyEmployees, classifySkills, classifyEmployers } from '@/lib/importDedupe';

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

interface ClassifiedImportItem {
  idx: number;
  status: string;
  reason: string;
  matchId?: unknown;
  data: Record<string, unknown>;
  include: boolean;
}

export default function ImportExportWizard({ kind }: { kind: 'employees' | 'skills' | 'employers' }) {
  const [raw, setRaw] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [items, setItems] = useState<ClassifiedImportItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState('');
  const [msg, setMsg] = useState('');

  const handleRows = async (rows: Record<string, unknown>[]) => {
    if (kind === 'employees') {
      const data = await fetchAllCrew(sb);
      setItems(classifyEmployees(rows, data || []));
    } else if (kind === 'skills') {
      const [{ data: pos }, crew] = await Promise.all([sb.from('positions').select('id,position_title'), fetchAllCrew(sb)]);
      const out = classifySkills(rows, pos || [], crew || []);
      setItems(out);
      if (!out.length) setMsg('Parsed ' + rows.length + ' raw rows, 0 skill rows matched. Headers: ' + Object.keys(rows[0] || {}).join(', '));
    } else {
      const { data } = await sb.from('employers').select('*');
      setItems(classifyEmployers(rows, data || []));
    }
  };

  const runParse = async (droppedFile?: File) => {
    const activeFile = droppedFile || file;
    setBusy(true); setProg('Reading...'); setMsg('');
    try {
      if (activeFile && /\.(xlsx|xls)$/i.test(activeFile.name)) {
        const wb = XLSX.read(await activeFile.arrayBuffer(), { type: 'array' });
        await handleRows(parseCsvRows(XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]])));
      } else {
        const fd = new FormData();
        fd.append('kind', kind);
        if (activeFile) fd.append('file', activeFile);
        if (raw.trim()) fd.append('text', raw);
        const res = await fetch('/api/parse-import', { method: 'POST', body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Parse failed');
        await handleRows(json.rows || parseCsvRows(json.rawCsv || ''));
      }
    } catch (e: unknown) { setMsg('Error: ' + (e instanceof Error ? e.message : String(e))); }
    setProg(''); setBusy(false);
  };

  const publish = async () => {
    const picked = items.filter(i => i.include);
    if (!picked.length) return;
    setBusy(true); setMsg('');
    let ok = 0, lastErr = '';
    try {
      if (kind === 'employees') {
        const rows = picked.map(({ data: d }) => {
          const dohStr = typeof d.doh === 'string' ? d.doh : '';
          return {
            first_name: d.first_name, last_name: d.last_name, email: d.email || null,
            phone: d.phone || null, sen_number: d.sen_number || null,
            address: d.address || null, city: d.city || null, state: d.state || null, postal_code: d.postal_code || null,
            certifications: d.certifications || null, cs_notes: d.cs_notes || d.notes || null,
            is_overhire: d.is_overhire ?? true, active: d.active ?? true,
            doh: dohStr && !isNaN(Date.parse(dohStr)) ? new Date(dohStr).toISOString().slice(0, 10) : null,
          };
        });
        for (let i = 0; i < rows.length; i += 50) {
          setProg('Importing ' + Math.min(i + 50, rows.length) + ' / ' + rows.length + '...');
          const chunk = rows.slice(i, i + 50);
          const { error } = await sb.from('crew_members').insert(chunk);
          if (!error) { ok += chunk.length; continue; }
          lastErr = error.message;
          for (const r of chunk) {
            let { error: e2 } = await sb.from('crew_members').insert(r);
            if (e2 && e2.message.includes('crew_members_phone_key')) {
              const retry = await sb.from('crew_members').insert({ ...r, phone: null, cs_notes: [r.cs_notes, 'Shared Phone: ' + r.phone].filter(Boolean).join(' | ') });
              e2 = retry.error;
            }
            if (!e2) ok++; else lastErr = e2.message;
          }
        }
      } else if (kind === 'skills') {
        setProg('Syncing skills catalog...');
        const uniqTitles = Array.from(new Set(picked.map(x => String(x.data.title || ''))));
        const posRows = uniqTitles.map(t => ({ position_code: t.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32), position_title: t, department: 'Stagehand', level_number: 1 }));
        const skRows = uniqTitles.map(t => ({ skill_code: t.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32), skill_name: t }));
        await Promise.all([
          sb.from('positions').upsert(posRows, { onConflict: 'position_code' }),
          sb.from('skills').upsert(skRows, { onConflict: 'skill_code' }),
        ]);
        const { data: allSk } = await sb.from('skills').select('id,skill_name');
        const normSk = (s: string) => String(s || '').toLowerCase().trim();
        const skMap = new Map((allSk || []).map((s: { id: number | string; skill_name: string }) => [normSk(s.skill_name), s.id]));
        const links = picked.filter(x => x.data.crew_id && skMap.has(normSk(String(x.data.title || '')))).map(x => ({ employee_id: x.data.crew_id, skill_id: skMap.get(normSk(String(x.data.title || ''))) }));
        const chunks = Array.from({ length: Math.ceil(links.length / 500) }, (_, idx) => links.slice(idx * 500, idx * 500 + 500));
        for (let i = 0; i < chunks.length; i += 4) {
          setProg('Linking ' + Math.min((i + 4) * 500, links.length) + ' / ' + links.length + '...');
          const res = await Promise.all(chunks.slice(i, i + 4).map(ch => sb.from('employee_skills').upsert(ch, { onConflict: 'employee_id,skill_id' })));
          res.forEach((r, j) => { if (r.error) lastErr = r.error.message; else ok += chunks[i + j].length; });
        }
        if (!links.length) ok = uniqTitles.length;
      } else {
        const empRows = picked.map(({ data: d }) => {
          const [contactFirst, ...restContact] = String(d.contact_name || '').trim().split(/\s+/).filter(Boolean);
          return { legal_name: d.name, contact_first_name: contactFirst || null, contact_last_name: restContact.join(' ') || null, email: d.email || null, business_phone: d.phone || null, address: d.address || null, city: d.city || null, state: d.state || null, postal_code: d.postal_code || null, notes: d.notes || null };
        });
        const { error } = await sb.from('employers').insert(empRows);
        if (error) lastErr = error.message; else ok = empRows.length;
      }
      const doneMsg = 'Imported ' + ok + ' of ' + picked.length + ' rows!' + (lastErr ? ' Error: ' + lastErr : '');
      setMsg(doneMsg); appToast(doneMsg);
    } catch (e: unknown) {
      const errMsg = 'Import failed: ' + (e instanceof Error ? e.message : String(e));
      setMsg(errMsg); appToast(errMsg);
    }
    setProg(''); setBusy(false);
  };
  const exportCsv = async () => {
    const tbl = kind === 'employees' ? 'crew_members' : kind === 'skills' ? 'positions' : 'employers';
    const { data } = await sb.from(tbl).select('*').limit(5000);
    if (!data?.length) return;
    const cols = Object.keys(data[0]);
    const csv = [cols.join(','), ...data.map(r => cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `npware_${tbl}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const toggle = (idx: number) => setItems(prev => prev.map(it => it.idx === idx ? { ...it, include: !it.include } : it));
  const counts = { new: items.filter(i => i.status === 'new').length, col: items.filter(i => i.status === 'collision').length, dup: items.filter(i => i.status === 'duplicate').length };
  const anyCol = items.some(i => i.status === 'collision' && i.include);

  return (
    <div className="space-y-3 text-xs">
      <div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) { setFile(f); runParse(f); } }} className={`rounded-xl border-2 border-dashed p-4 transition flex flex-wrap items-center justify-between gap-3 ${drag ? 'border-cyan-400 bg-cyan-950/30' : 'border-slate-700 bg-slate-900/80 hover:border-cyan-500/60'}`}>
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg bg-cyan-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-cyan-400">
            {busy && prog === 'Reading...' ? 'Reading...' : 'Choose or Drop File'}
            <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.pdf,image/*" onChange={e => { const f = e.target.files?.[0] || null; setFile(f); if (f) runParse(f); }} className="hidden" />
          </label>
          <span className="text-slate-300">{file ? 'Selected: ' + file.name : 'Drag & drop a CSV, Excel, TSV, PDF, or screenshot here to auto-parse'}</span>
          {busy && <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-3 py-1 font-bold text-amber-300 animate-pulse">{prog || 'Reading...'}</span>}
          {raw.trim() && !file && <button type="button" onClick={() => runParse()} disabled={busy} className="rounded-lg bg-cyan-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50">{busy ? (prog || 'Working...') : 'Parse Pasted Text'}</button>}
          {items.some(i => i.include) && <button type="button" onClick={publish} disabled={busy} className="rounded-lg bg-emerald-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-emerald-400">{busy ? (prog || 'Importing...') : 'Import Selected (' + items.filter(i => i.include).length + ')'}</button>}
        </div>
        <button type="button" onClick={exportCsv} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700">Export Current CSV</button>
      </div>
      <textarea rows={3} value={raw} onChange={e => setRaw(e.target.value)} placeholder="Or paste CSV / tab-separated rows here (with header row)..." className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-slate-200 focus:border-cyan-400 focus:outline-none" />
      {msg && <div className={`rounded-lg border px-3 py-2 font-bold ${msg.includes('Error') || msg.includes('failed') ? 'border-rose-500/50 bg-rose-950/50 text-rose-300' : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'}`}>{msg}</div>}
      {items.length > 0 && (
        <div className="space-y-2">
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3 text-slate-300 space-y-1">
            <div className="font-bold text-cyan-300">How Deduplication &amp; Collisions Work</div>
            <div>â€¢ <strong className="text-emerald-400">New (Checked):</strong> Not in the database yet â€” will be imported automatically.</div>
            <div>â€¢ <strong className="text-slate-400">Duplicates Ignored (Unchecked):</strong> Exact match already in the database â€” automatically skipped so nothing is overwritten.</div>
            <div>â€¢ <strong className="text-amber-400">Collision / Same-Name Review (Unchecked by default):</strong> {kind === 'employees' ? 'Same first & last name as an existing technician, but different/missing contact info. Leave unchecked if it is the same person; check only if it is a different person with the same name.' : kind === 'skills' ? 'Technician name in this skill row was not found in Crew Roster yet. Import the crew member first or verify spelling before checking.' : 'Company name partially matches an existing employer. Check only if it is a separate company.'}</div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            <span className="text-emerald-400 font-bold">New: {counts.new}</span>
            <span className="text-amber-400 font-bold">Same-Name Review: {counts.col}</span>
            <span className="text-slate-400">Duplicates Ignored: {counts.dup}</span>
            {counts.col > 0 && <button type="button" onClick={() => setItems(prev => prev.map(it => it.status === 'collision' ? { ...it, include: !anyCol } : it))} className="rounded bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 font-bold text-amber-300 hover:bg-amber-500/30">{anyCol ? 'Uncheck Collisions (' + counts.col + ')' : 'Check All Collisions (' + counts.col + ')'}</button>}
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-700">
            <table className="w-full text-left">
              <thead className="bg-slate-900 text-slate-400 sticky top-0">
                <tr><th className="p-2 w-10">Import</th><th className="p-2 w-28">Status</th><th className="p-2">Record</th><th className="p-2">Mapped Status</th><th className="p-2">Dedupe Check</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/40">
                {items.map(it => (
                  <tr key={it.idx} className="hover:bg-slate-800/40">
                    <td className="p-2"><input type="checkbox" checked={it.include} onChange={() => toggle(it.idx)} /></td>
                    <td className="p-2 font-bold uppercase">{it.status === 'new' ? <span className="text-emerald-400">New</span> : it.status === 'collision' ? <span className="text-amber-400">Collision</span> : <span className="text-slate-500">{it.status}</span>}</td>
                    <td className="p-2 text-white">{String(it.data.name || it.data.title || `${String(it.data.first_name || '')} ${String(it.data.last_name || '')}`)}</td>
                    <td className="p-2 text-cyan-300 font-medium">{kind === 'employees' ? (it.data.active === false ? 'Inactive' : it.data.is_overhire ? 'Overhire' : 'Member') + (it.data.status ? ' (' + String(it.data.status) + ')' : '') : String(it.data.department || 'â€”')}</td>
                    <td className="p-2 text-slate-400">{it.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
