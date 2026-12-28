'use client';

import AdminSubNav from '@/components/AdminSubNav';
import { appConfirm, appToast } from '@/components/AppDialogHost';
import { HelpBubble } from '@/components/HelpBubble';
import { normalizeAliasKey } from '@/lib/parserCore';
import { gridCellProps } from '@/lib/tableNav';
import type { TableRow } from '@/lib/supabase';
import { createClient } from '@supabase/supabase-js';
import {
  Download,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

type AliasRow = TableRow<'skill_aliases'>;
type PositionRow = TableRow<'positions'>;

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function AdminSkillAliasesPage() {
  const [aliases, setAliases] = useState<AliasRow[]>([]);
  const [positions, setPositions] = useState<PositionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const [newAliasText, setNewAliasText] = useState('');
  const [newCanonical, setNewCanonical] = useState('');
  const [msg, setMsg] = useState('');
  const [msgTone, setMsgTone] = useState<'ok' | 'warn' | 'err'>('ok');

  const showNotice = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setMsg(text);
    setMsgTone(tone);
  };

  const load = async () => {
    setLoading(true);
    const [aliasRes, posRes] = await Promise.all([
      sb.from('skill_aliases').select('*').order('alias_text'),
      sb.from('positions').select('*').order('position_title'),
    ]);
    setAliases((aliasRes.data || []) as AliasRow[]);
    setPositions((posRes.data || []) as PositionRow[]);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredAliases = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return aliases;
    return aliases.filter(
      (a) =>
        a.alias_text.toLowerCase().includes(query) ||
        a.canonical_skill_name.toLowerCase().includes(query)
    );
  }, [aliases, q]);

  const handleAddAlias = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanText = newAliasText.trim().replace(/\s+/g, ' ');
    const canonical = newCanonical.trim();
    const norm = normalizeAliasKey(cleanText);

    if (!cleanText || !norm) {
      showNotice('Please enter a valid alias text.', 'warn');
      return;
    }
    if (!canonical) {
      showNotice('Please select or specify a target canonical skill.', 'warn');
      return;
    }

    const existing = aliases.find((a) => a.alias_normalized === norm);
    if (existing) {
      showNotice(
        `Alias "${cleanText}" is already mapped to "${existing.canonical_skill_name}".`,
        'warn'
      );
      return;
    }

    const matchedPos = positions.find((p) => p.position_title === canonical);

    const { data, error } = await sb
      .from('skill_aliases')
      .insert({
        alias_text: cleanText,
        alias_normalized: norm,
        canonical_skill_name: canonical,
        position_id: matchedPos?.id ?? null,
        skill_id: matchedPos?.skill_id ?? null,
      })
      .select()
      .single();

    if (error || !data) {
      showNotice('Could not add alias: ' + (error?.message || 'Unknown error'), 'err');
      return;
    }

    setAliases((prev) => [...prev, data as AliasRow]);
    setNewAliasText('');
    setNewCanonical('');
    showNotice(`Successfully mapped alias "${cleanText}" → "${canonical}".`, 'ok');
    appToast(`Mapped alias "${cleanText}" → "${canonical}"`);
  };

  const handleUpdateAliasCanonical = async (alias: AliasRow, nextCanonical: string) => {
    const cleaned = nextCanonical.trim();
    if (!cleaned || cleaned === alias.canonical_skill_name) return;

    const matchedPos = positions.find((p) => p.position_title === cleaned);

    const { error } = await sb
      .from('skill_aliases')
      .update({
        canonical_skill_name: cleaned,
        position_id: matchedPos?.id ?? null,
        skill_id: matchedPos?.skill_id ?? null,
      })
      .eq('id', alias.id);

    if (error) {
      showNotice('Could not update alias: ' + error.message, 'err');
      return;
    }

    setAliases((prev) =>
      prev.map((a) =>
        a.id === alias.id
          ? {
              ...a,
              canonical_skill_name: cleaned,
              position_id: matchedPos?.id ?? null,
              skill_id: matchedPos?.skill_id ?? null,
            }
          : a
      )
    );
    showNotice(`Updated alias "${alias.alias_text}" → "${cleaned}".`, 'ok');
  };

  const handleRemoveAlias = async (alias: AliasRow) => {
    if (
      !(await appConfirm(
        `Delete skill alias "${alias.alias_text}" (mapping to ${alias.canonical_skill_name})?`
      ))
    ) {
      return;
    }

    const { error } = await sb.from('skill_aliases').delete().eq('id', alias.id);
    if (error) {
      showNotice('Could not remove alias: ' + error.message, 'err');
      return;
    }
    setAliases((prev) => prev.filter((a) => a.id !== alias.id));
    showNotice(`Removed alias "${alias.alias_text}".`, 'ok');
    appToast(`Removed alias "${alias.alias_text}"`);
  };

  const exportCsv = () => {
    const hdr = ['ID', 'Alias Text', 'Normalized Alias', 'Canonical Skill', 'Position ID'];
    const lines = filteredAliases.map((a) => [
      a.id,
      `"${String(a.alias_text || '').replace(/"/g, '""')}"`,
      `"${String(a.alias_normalized || '').replace(/"/g, '""')}"`,
      `"${String(a.canonical_skill_name || '').replace(/"/g, '""')}"`,
      a.position_id ?? '',
    ].join(','));
    const blob = new Blob([[hdr.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Skill_Aliases_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-4 text-slate-100">
      <AdminSubNav />

      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3.5 shadow-xl">
        {/* Header Row */}
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-white">Canonical Skill Alias Dictionary</h1>
              <HelpBubble
                title="Skill Alias Dictionary"
                align="left"
                text="Shared by both Rate Sheet AI and Call Sheet AI parse. Maps promoter shorthand and alternate titles (e.g. 'A1', 'FOH', 'Sound Op') automatically to clean canonical skills without venue prefixes."
              />
              <span className="rounded-full border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
                {aliases.length} Mapped Alias{aliases.length === 1 ? '' : 'es'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Shared by both Rate Sheet AI and Call Sheet AI parse. Incoming call sheets and rate sheets automatically map promoter shorthand to canonical skills.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 font-bold text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {msg && (
          <div
            role="status"
            className={`rounded-lg border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
              msgTone === 'err'
                ? 'border-rose-500/60 bg-rose-950/60 text-rose-200'
                : msgTone === 'warn'
                  ? 'border-amber-500/60 bg-amber-950/60 text-amber-200'
                  : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
            }`}
          >
            <span>{msg}</span>
            <button
              type="button"
              onClick={() => setMsg('')}
              aria-label="Dismiss notice"
              className="rounded p-0.5 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Add New Alias Bar */}
        <form onSubmit={handleAddAlias} className="rounded-lg border border-slate-700 bg-slate-900/85 p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Skill Alias Mapping</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
            <input
              type="text"
              value={newAliasText}
              onChange={(e) => setNewAliasText(e.target.value)}
              placeholder="Alias Text (e.g., FOH Sound, A-1)..."
              aria-label="Alias Text"
              className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
            <div className="sm:col-span-5 relative">
              <select
                value={newCanonical}
                onChange={(e) => setNewCanonical(e.target.value)}
                aria-label="Target Canonical Skill"
                className="w-full rounded-lg border border-cyan-500/50 bg-slate-950 px-2.5 py-1.5 font-bold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
              >
                <option value="">-- Select Canonical Skill --</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.position_title}>
                    {p.position_title} {p.department ? `(${p.department})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="sm:col-span-2 rounded-lg bg-emerald-500 px-3 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 shadow-md shadow-emerald-500/20"
            >
              + Map Alias
            </button>
          </div>
        </form>

        {/* Search Filter Bar */}
        <div className="relative flex items-center">
          <input
            type="text"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search aliases or canonical skills..."
            aria-label="Search aliases or canonical skills"
            className={`w-full rounded-lg border border-cyan-500/60 bg-slate-950 py-1.5 pl-3.5 ${q ? 'pr-24' : 'pr-16'} text-white placeholder-slate-400 focus:border-cyan-300 focus:outline-none text-xs`}
          />
          <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-xs">
            <span className="pointer-events-none font-mono text-[10px] font-semibold text-slate-400">
              {filteredAliases.length}/{aliases.length}
            </span>
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear alias search"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <Search className="pointer-events-none h-3.5 w-3.5 text-cyan-400" />
          </div>
        </div>

        {/* Alias Dictionary Table */}
        <div className="max-h-[65vh] overflow-y-auto rounded-lg border border-slate-700">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-300 sticky top-0 z-10 border-b border-slate-700">
              <tr>
                <th className="p-2.5 w-12 text-center font-mono">#</th>
                <th className="p-2.5">Call-Sheet / Rate Sheet Alias Text</th>
                <th className="p-2.5 w-36 font-mono text-slate-400">Normalized Key</th>
                <th className="p-2.5">Mapped Canonical Skill</th>
                <th className="p-2.5 w-24 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900/40">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    Loading skill alias dictionary...
                  </td>
                </tr>
              ) : filteredAliases.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    No skill aliases found matching your search.
                  </td>
                </tr>
              ) : (
                filteredAliases.map((a, idx) => (
                  <tr key={a.id} className="hover:bg-slate-800/50">
                    <td className="p-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="p-2.5 font-semibold text-white">
                      <div className="inline-flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span>{a.alias_text}</span>
                      </div>
                    </td>
                    <td className="p-2.5 font-mono text-slate-400 text-[11px]">{a.alias_normalized}</td>
                    <td className="p-2.5">
                      <select
                        {...gridCellProps('adm-alias', idx, 0)}
                        value={a.canonical_skill_name}
                        onChange={(e) => void handleUpdateAliasCanonical(a, e.target.value)}
                        aria-label={`Canonical skill for alias ${a.alias_text}`}
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-bold text-cyan-300 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                      >
                        {positions.map((p) => (
                          <option key={p.id} value={p.position_title}>
                            {p.position_title}
                          </option>
                        ))}
                        {!positions.some((p) => p.position_title === a.canonical_skill_name) && (
                          <option value={a.canonical_skill_name}>{a.canonical_skill_name}</option>
                        )}
                      </select>
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRemoveAlias(a)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-rose-400 hover:bg-rose-950/60 hover:text-rose-200 font-semibold"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
