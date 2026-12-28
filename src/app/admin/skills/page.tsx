'use client';

import AdminSubNav from '@/components/AdminSubNav';
import { appConfirm, appToast } from '@/components/AppDialogHost';
import { HelpBubble } from '@/components/HelpBubble';
import { normalizeAliasKey } from '@/lib/parserCore';
import {
  buildCanonicalSkillCode,
  buildVenueEmployerPrefixList,
  detectSkillPrefixWarning,
  filterAndSortSkills,
  isUnassignedSkillLevel,
  resolveEffectiveSkillLevel,
  type SkillLevelFilter,
  type SkillPrefixWarning,
  type SkillSortMode,
} from '@/lib/skillGovernance';
import {
  applySelfEditToggle,
  applySkillEditLevelSelection,
  DEFAULT_SKILL_EDIT_SETTINGS,
  normalizeSkillEditSettings,
  SKILL_EDIT_LEVEL_OPTIONS,
  type SkillEditLevel,
  type SkillEditPermissionSettings,
  type StaffSkillEditLevel,
} from '@/lib/skillPermissions';
import { gridCellProps } from '@/lib/tableNav';
import type { Json, TableRow, TableUpdate } from '@/lib/supabase';
import { createClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Download,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

type PositionRow = TableRow<'positions'>;
type SkillSyncRow = Pick<TableRow<'skills'>, 'id' | 'skill_name' | 'skill_code' | 'level_number' | 'active'>;
type AliasRow = TableRow<'skill_aliases'>;

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const LEVEL_NUMBERS = Array.from({ length: 30 }, (_, i) => i + 1);

export default function AdminSkillsPage() {
  const [rows, setRows] = useState<PositionRow[]>([]);
  const [skillsList, setSkillsList] = useState<SkillSyncRow[]>([]);
  const [aliases, setAliases] = useState<AliasRow[]>([]);
  const [knownPrefixes, setKnownPrefixes] = useState<string[]>([]);
  const [orgRow, setOrgRow] = useState<TableRow<'org_settings'> | null>(null);
  const [skillPerm, setSkillPerm] = useState<SkillEditPermissionSettings>(
    DEFAULT_SKILL_EDIT_SETTINGS
  );
  const [lastStaffSkillLevel, setLastStaffSkillLevel] =
    useState<StaffSkillEditLevel>('admin_only');
  const [savingSkillPerm, setSavingSkillPerm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkLvl, setBulkLvl] = useState<number>(1);
  const [q, setQ] = useState('');
  const [sortBy, setSortBy] = useState<SkillSortMode>('title');
  const [levelFilter, setLevelFilter] = useState<SkillLevelFilter>('all');

  const [newTitle, setNewTitle] = useState('');
  const [newDept, setNewDept] = useState('Stagehand');
  const [newLvl, setNewLvl] = useState<number>(1);
  const [editPrefixNotice, setEditPrefixNotice] = useState<{
    id: number;
    title: string;
    warning: SkillPrefixWarning;
  } | null>(null);
  const [addingAliasForId, setAddingAliasForId] = useState<number | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');
  const [msg, setMsg] = useState('');
  const [msgTone, setMsgTone] = useState<'ok' | 'warn' | 'err'>('ok');

  const showNotice = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setMsg(text);
    setMsgTone(tone);
  };

  const load = async () => {
    const [posRes, skRes, aliasRes, venRes, empRes, gsRes, orgRes] = await Promise.all([
      sb.from('positions').select('*').order('position_title'),
      sb
        .from('skills')
        .select('id, skill_name, skill_code, level_number, active')
        .neq('active', false)
        .order('skill_name'),
      sb.from('skill_aliases').select('*').order('alias_text'),
      sb.from('venues').select('venue_name'),
      sb.from('employers').select('legal_name'),
      sb.from('admin_global_settings').select('known_venue_employer_prefixes').limit(1).maybeSingle(),
      sb.from('org_settings').select('*').limit(1).maybeSingle(),
    ]);

    setRows((posRes.data || []) as PositionRow[]);
    setSkillsList((skRes.data || []) as SkillSyncRow[]);
    setAliases((aliasRes.data || []) as AliasRow[]);

    const loadedOrg = (orgRes.data || null) as TableRow<'org_settings'> | null;
    setOrgRow(loadedOrg);
    const normalizedPerm = normalizeSkillEditSettings(loadedOrg);
    setSkillPerm(normalizedPerm);
    if (normalizedPerm.skill_edit_level !== 'all_users') {
      setLastStaffSkillLevel(normalizedPerm.skill_edit_level);
    }

    const venueNames = ((venRes.data || []) as Array<{ venue_name?: string | null }>)
      .map((v) => String(v.venue_name || '').trim())
      .filter(Boolean);
    const employerNames = ((empRes.data || []) as Array<{ legal_name?: string | null }>)
      .map((e) => String(e.legal_name || '').trim())
      .filter(Boolean);
    const configuredPrefixes = Array.isArray(gsRes.data?.known_venue_employer_prefixes)
      ? (gsRes.data.known_venue_employer_prefixes as unknown[]).map((p) => String(p || '').trim()).filter(Boolean)
      : [];

    setKnownPrefixes(buildVenueEmployerPrefixList(venueNames, employerNames, configuredPrefixes));
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleSelect = (id: number) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const levelCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    let unassigned = 0;
    for (const r of rows) {
      const lvl = resolveEffectiveSkillLevel(r);
      if (lvl === null) unassigned += 1;
      else counts[lvl] = (counts[lvl] || 0) + 1;
    }
    return { byLevel: counts, unassigned };
  }, [rows]);

  const { aliasesByPositionId, aliasesByNormTitle, aliasRowsByPositionId, aliasRowsByNormTitle } =
    useMemo(() => {
      const textByPos = new Map<number, string[]>();
      const textByTitle = new Map<string, string[]>();
      const rowsByPos = new Map<number, AliasRow[]>();
      const rowsByTitle = new Map<string, AliasRow[]>();

      for (const a of aliases) {
        if (a.position_id != null) {
          const pid = Number(a.position_id);
          textByPos.set(pid, [...(textByPos.get(pid) || []), a.alias_text]);
          rowsByPos.set(pid, [...(rowsByPos.get(pid) || []), a]);
        }
        const normCanonical = normalizeAliasKey(a.canonical_skill_name);
        if (normCanonical) {
          textByTitle.set(normCanonical, [...(textByTitle.get(normCanonical) || []), a.alias_text]);
          rowsByTitle.set(normCanonical, [...(rowsByTitle.get(normCanonical) || []), a]);
        }
      }
      return {
        aliasesByPositionId: textByPos,
        aliasesByNormTitle: textByTitle,
        aliasRowsByPositionId: rowsByPos,
        aliasRowsByNormTitle: rowsByTitle,
      };
    }, [aliases]);

  const getRowAliases = (row: PositionRow): AliasRow[] => {
    const byPos = aliasRowsByPositionId.get(row.id) || [];
    const byTitle = aliasRowsByNormTitle.get(normalizeAliasKey(row.position_title)) || [];
    const seen = new Set<string>();
    const combined: AliasRow[] = [];
    for (const item of [...byPos, ...byTitle]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  };

  const newTitlePrefixWarning = useMemo(
    () => detectSkillPrefixWarning(newTitle, knownPrefixes),
    [newTitle, knownPrefixes]
  );

  const shown = useMemo(
    () =>
      filterAndSortSkills(rows, {
        query: q,
        levelFilter,
        sortBy,
        aliasesByPositionId,
        aliasesByNormTitle,
      }),
    [rows, q, levelFilter, sortBy, aliasesByPositionId, aliasesByNormTitle]
  );

  const allShownSelected =
    shown.length > 0 && shown.every((r) => selectedIds.includes(r.id));

  const findLinkedSkill = (pos: PositionRow): SkillSyncRow | undefined => {
    if (pos.skill_id != null) {
      const byId = skillsList.find((s) => s.id === pos.skill_id);
      if (byId) return byId;
    }
    const normTitle = normalizeAliasKey(pos.position_title);
    return skillsList.find((s) => normalizeAliasKey(s.skill_name) === normTitle);
  };

  const syncSinglePositionToSkills = async (
    prevRow: PositionRow,
    nextTitle: string,
    nextLevel: number
  ) => {
    const code = buildCanonicalSkillCode(nextTitle) || prevRow.position_code;
    const linked = findLinkedSkill(prevRow);
    let resolvedSkillId = linked?.id ?? prevRow.skill_id ?? null;

    if (linked) {
      await sb
        .from('skills')
        .update({ skill_name: nextTitle, skill_code: code, level_number: nextLevel, active: true })
        .eq('id', linked.id);
    } else {
      const { data: upserted } = await sb
        .from('skills')
        .upsert(
          { skill_code: code, skill_name: nextTitle, level_number: nextLevel, active: true },
          { onConflict: 'skill_code' }
        )
        .select('id, skill_name, skill_code, level_number, active')
        .maybeSingle();
      if (upserted?.id) {
        resolvedSkillId = upserted.id;
        setSkillsList((prev) => [
          ...prev.filter((s) => s.id !== upserted.id),
          upserted as SkillSyncRow,
        ]);
      }
    }

    if (resolvedSkillId && resolvedSkillId !== prevRow.skill_id) {
      await sb.from('positions').update({ skill_id: resolvedSkillId }).eq('id', prevRow.id);
      setRows((prev) =>
        prev.map((r) => (r.id === prevRow.id ? { ...r, skill_id: resolvedSkillId } : r))
      );
    }

    if (linked) {
      setSkillsList((prev) =>
        prev.map((s) =>
          s.id === linked.id
            ? { ...s, skill_name: nextTitle, skill_code: code, level_number: nextLevel }
            : s
        )
      );
    }

    // Keep skill_aliases pointing at the updated canonical name if renamed
    if (normalizeAliasKey(prevRow.position_title) !== normalizeAliasKey(nextTitle)) {
      await sb
        .from('skill_aliases')
        .update({ canonical_skill_name: nextTitle, skill_id: resolvedSkillId })
        .eq('position_id', prevRow.id);
      await sb
        .from('skill_aliases')
        .update({ canonical_skill_name: nextTitle, position_id: prevRow.id, skill_id: resolvedSkillId })
        .ilike('canonical_skill_name', prevRow.position_title);
      setAliases((prev) =>
        prev.map((a) =>
          a.position_id === prevRow.id ||
          normalizeAliasKey(a.canonical_skill_name) === normalizeAliasKey(prevRow.position_title)
            ? {
                ...a,
                canonical_skill_name: nextTitle,
                position_id: prevRow.id,
                skill_id: resolvedSkillId,
              }
            : a
        )
      );
    }
  };

  const updateRow = async (id: number, rawPatch: TableUpdate<'positions'>) => {
    const cur = rows.find((r) => r.id === id);
    if (!cur) return;

    const patch: TableUpdate<'positions'> = { ...rawPatch };
    if (patch.level_number !== undefined) {
      const clamped = Math.min(30, Math.max(1, Number(patch.level_number || 1)));
      patch.level_number = clamped;
      patch.default_level = clamped;
    }
    if (patch.position_title !== undefined) {
      const cleanedTitle = String(patch.position_title || '').replace(/\s+/g, ' ').trim();
      if (!cleanedTitle) return;
      const duplicate = rows.find(
        (r) => r.id !== id && normalizeAliasKey(r.position_title) === normalizeAliasKey(cleanedTitle)
      );
      if (duplicate) {
        showNotice(
          `A skill named "${duplicate.position_title}" already exists. Keep canonical skill names unique.`,
          'warn'
        );
        return;
      }
      patch.position_title = cleanedTitle;
      const nextCode = buildCanonicalSkillCode(cleanedTitle);
      if (nextCode) patch.position_code = nextCode;

      const prefixWarn = detectSkillPrefixWarning(cleanedTitle, knownPrefixes);
      if (prefixWarn) {
        setEditPrefixNotice({ id, title: cleanedTitle, warning: prefixWarn });
      } else if (editPrefixNotice?.id === id) {
        setEditPrefixNotice(null);
      }
    }

    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const { error } = await sb.from('positions').update(patch).eq('id', id);
    if (error) {
      showNotice('Save error: ' + error.message, 'err');
      void load();
      return;
    }

    const nextTitle = String(patch.position_title ?? cur.position_title).trim();
    const nextLevel = Number(patch.level_number ?? cur.level_number ?? cur.default_level ?? 1);
    if (patch.position_title !== undefined || patch.level_number !== undefined) {
      await syncSinglePositionToSkills(cur, nextTitle, nextLevel);
    }
    showNotice(`Saved "${nextTitle}" (synced to Skills & Positions).`, 'ok');
  };

  const applyBulkLevel = async () => {
    if (!selectedIds.length) return;
    if (
      !(await appConfirm(
        `Set ${selectedIds.length} selected skill${selectedIds.length === 1 ? '' : 's'} to Global Default Level ${bulkLvl} across all Rate Sheets?`
      ))
    ) {
      return;
    }
    const targets = rows.filter((r) => selectedIds.includes(r.id));
    setRows((prev) =>
      prev.map((r) =>
        selectedIds.includes(r.id) ? { ...r, level_number: bulkLvl, default_level: bulkLvl } : r
      )
    );
    const { error } = await sb
      .from('positions')
      .update({ level_number: bulkLvl, default_level: bulkLvl })
      .in('id', selectedIds);
    if (error) {
      showNotice('Bulk update failed: ' + error.message, 'err');
      void load();
      return;
    }
    await Promise.all(
      targets.map((t) => syncSinglePositionToSkills(t, t.position_title, bulkLvl))
    );
    showNotice(
      `Updated ${selectedIds.length} skill${selectedIds.length === 1 ? '' : 's'} to Default Level ${bulkLvl}!`,
      'ok'
    );
    appToast(`Updated ${selectedIds.length} skill(s) to Level ${bulkLvl}`);
    setSelectedIds([]);
  };

  const syncAllTwoWay = async () => {
    setSyncing(true);
    try {
      const [posRes, skRes] = await Promise.all([
        sb.from('positions').select('*'),
        sb.from('skills').select('id, skill_name, skill_code, level_number, active').neq('active', false),
      ]);
      const allPos = (posRes.data || []) as PositionRow[];
      const allSkills = (skRes.data || []) as SkillSyncRow[];

      const skillByNorm = new Map<string, SkillSyncRow>();
      for (const sk of allSkills) {
        const k = normalizeAliasKey(sk.skill_name);
        if (k) skillByNorm.set(k, sk);
      }
      const posByNorm = new Map<string, PositionRow>();
      for (const p of allPos) {
        const k = normalizeAliasKey(p.position_title);
        if (k) posByNorm.set(k, p);
      }

      let synced = 0;

      // Direction 1: positions -> skills (and ensure default_level & skill_id match)
      for (const r of allPos) {
        const title = String(r.position_title || '').trim();
        if (!title) continue;
        const code = String(r.position_code || buildCanonicalSkillCode(title)).slice(0, 32);
        const lvl = resolveEffectiveSkillLevel(r) ?? 1;
        const ex =
          (r.skill_id != null ? allSkills.find((s) => s.id === r.skill_id) : undefined) ||
          skillByNorm.get(normalizeAliasKey(title));

        if (ex) {
          if (Number(ex.level_number || 1) !== lvl || ex.skill_name !== title) {
            await sb.from('skills').update({ skill_name: title, level_number: lvl }).eq('id', ex.id);
            synced += 1;
          }
          if (r.skill_id !== ex.id || r.default_level !== lvl || r.level_number !== lvl) {
            await sb
              .from('positions')
              .update({ skill_id: ex.id, level_number: lvl, default_level: lvl })
              .eq('id', r.id);
            synced += 1;
          }
        } else {
          const { data: insertedSk } = await sb
            .from('skills')
            .upsert({ skill_code: code, skill_name: title, level_number: lvl, active: true }, { onConflict: 'skill_code' })
            .select('id')
            .maybeSingle();
          if (insertedSk?.id) {
            await sb
              .from('positions')
              .update({ skill_id: insertedSk.id, level_number: lvl, default_level: lvl })
              .eq('id', r.id);
          }
          synced += 1;
        }
      }

      // Direction 2: active skills missing from positions -> positions
      for (const sk of allSkills) {
        const title = String(sk.skill_name || '').trim();
        if (!title) continue;
        if (posByNorm.has(normalizeAliasKey(title))) continue;
        const code = String(sk.skill_code || buildCanonicalSkillCode(title)).slice(0, 32);
        const lvl = Number(sk.level_number || 1);
        await sb.from('positions').insert({
          position_code: code,
          position_title: title,
          department: 'Stagehand',
          level_number: lvl,
          default_level: lvl,
          skill_id: sk.id,
        });
        synced += 1;
      }

      await load();
      showNotice(
        synced
          ? `Two-way sync updated ${synced} record${synced === 1 ? '' : 's'} across Skills & Positions!`
          : 'Skills and Positions are 100% in sync!',
        'ok'
      );
    } finally {
      setSyncing(false);
    }
  };

  const addRow = async () => {
    const rawT = newTitle.trim().replace(/\s+/g, ' ');
    const title = rawT ? rawT.charAt(0).toUpperCase() + rawT.slice(1) : '';
    if (!title) return;
    if (
      title.length < 2 ||
      /^\d+$/.test(title) ||
      /^(test|asdf|qwerty|none|na|n\/a|misc|other|temp|xxx)$/i.test(title)
    ) {
      showNotice(`Blocked: "${title}" looks like a test or placeholder name.`, 'warn');
      return;
    }

    const exact = rows.find((r) => normalizeAliasKey(r.position_title) === normalizeAliasKey(title));
    if (exact) {
      setQ(exact.position_title);
      showNotice(
        `Already exists as "${exact.position_title}" — filtered the list for you instead of creating a duplicate.`,
        'warn'
      );
      return;
    }

    const near = rows
      .filter(
        (r) =>
          normalizeAliasKey(r.position_title).includes(normalizeAliasKey(title)) ||
          normalizeAliasKey(title).includes(normalizeAliasKey(r.position_title))
      )
      .slice(0, 3);
    if (
      near.length &&
      !(await appConfirm(
        `Similar skill(s) already exist: ${near.map((n) => n.position_title).join(', ')}. Are you sure "${title}" is a genuinely different canonical skill?`
      ))
    ) {
      return;
    }

    const code = buildCanonicalSkillCode(title);
    const { data: upsertedSkill, error: skErr } = await sb
      .from('skills')
      .upsert(
        { skill_code: code, skill_name: title, level_number: newLvl, active: true },
        { onConflict: 'skill_code' }
      )
      .select('id')
      .maybeSingle();

    if (skErr) {
      showNotice('Skills sync error: ' + skErr.message, 'err');
      return;
    }

    const { error } = await sb.from('positions').insert({
      position_code: code,
      position_title: title,
      department: newDept.trim() || 'Stagehand',
      level_number: newLvl,
      default_level: newLvl,
      skill_id: upsertedSkill?.id ?? null,
    });
    if (error) {
      showNotice('Error adding skill: ' + error.message, 'err');
      return;
    }

    setNewTitle('');
    showNotice(`Added canonical skill "${title}" at Level ${newLvl} (synced to Skills & Positions)!`, 'ok');
    appToast(`Added "${title}" (Level ${newLvl})`);
    await load();
  };

  const delRow = async (row: PositionRow) => {
    const title = row.position_title;
    const { count: ovCount } = await sb
      .from('rate_sheet_position_overrides')
      .select('*', { count: 'exact', head: true })
      .eq('position_id', row.id);
    const ovWarn = ovCount
      ? `\n\nWARNING: ${ovCount} Rate Sheet override(s) reference this skill and will also be removed.`
      : '';
    if (
      !(await appConfirm(
        `Are you sure you want to delete "${title}"? Any linked historical timecards will be marked "Archived: ${title}".${ovWarn}`
      ))
    ) {
      return;
    }

    await sb.from('rate_sheet_position_overrides').delete().eq('position_id', row.id);
    await sb.from('skill_aliases').delete().eq('position_id', row.id);
    const { error } = await sb.from('positions').delete().eq('id', row.id);
    if (error) {
      showNotice('Delete error: ' + error.message, 'err');
      appToast('Error: ' + error.message);
      return;
    }

    if (row.skill_id != null) {
      await sb.from('skills').delete().eq('id', row.skill_id);
    } else {
      await sb.from('skills').delete().ilike('skill_name', title.trim());
    }

    setRows((prev) => prev.filter((r) => r.id !== row.id));
    setSelectedIds((prev) => prev.filter((id) => id !== row.id));
    setAliases((prev) =>
      prev.filter(
        (a) =>
          a.position_id !== row.id &&
          normalizeAliasKey(a.canonical_skill_name) !== normalizeAliasKey(title)
      )
    );
    if (editPrefixNotice?.id === row.id) setEditPrefixNotice(null);
    showNotice(`Deleted "${title}" from Skills & Positions.`, 'ok');
  };

  const handleAddAlias = async (row: PositionRow) => {
    const cleanText = aliasDraft.trim().replace(/\s+/g, ' ');
    const norm = normalizeAliasKey(cleanText);
    if (!cleanText || !norm) return;

    const existing = aliases.find((a) => a.alias_normalized === norm);
    if (existing) {
      showNotice(
        `Alias "${cleanText}" is already mapped to "${existing.canonical_skill_name}".`,
        'warn'
      );
      return;
    }

    const linked = findLinkedSkill(row);
    const { data, error } = await sb
      .from('skill_aliases')
      .insert({
        alias_text: cleanText,
        alias_normalized: norm,
        canonical_skill_name: row.position_title,
        position_id: row.id,
        skill_id: linked?.id ?? row.skill_id ?? null,
      })
      .select()
      .single();

    if (error || !data) {
      showNotice('Could not add alias: ' + (error?.message || 'Unknown error'), 'err');
      return;
    }
    setAliases((prev) => [...prev, data as AliasRow]);
    setAliasDraft('');
    setAddingAliasForId(null);
    showNotice(`Mapped call-sheet alias "${cleanText}" → "${row.position_title}".`, 'ok');
  };

  const handleRemoveAlias = async (alias: AliasRow) => {
    const { error } = await sb.from('skill_aliases').delete().eq('id', alias.id);
    if (error) {
      showNotice('Could not remove alias: ' + error.message, 'err');
      return;
    }
    setAliases((prev) => prev.filter((a) => a.id !== alias.id));
  };

  const exportCsv = () => {
    const hdr = ['ID', 'Code', 'Canonical Skill', 'Department', 'Default Level', 'Call-Sheet Aliases'];
    const lines = shown.map((r) => {
      const lvl = resolveEffectiveSkillLevel(r);
      const rowAliases = getRowAliases(r)
        .map((a) => a.alias_text)
        .join('; ');
      return [
        r.id,
        `"${String(r.position_code || '').replace(/"/g, '""')}"`,
        `"${String(r.position_title || '').replace(/"/g, '""')}"`,
        `"${String(r.department || '').replace(/"/g, '""')}"`,
        lvl ?? '',
        `"${rowAliases.replace(/"/g, '""')}"`,
      ].join(',');
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[hdr.join(','), ...lines].join('\n')], { type: 'text/csv' }));
    a.download = `Skills_Levels_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const outOfSyncCount = useMemo(() => {
    const posSet = new Set(rows.map((r) => normalizeAliasKey(r.position_title)));
    const skSet = new Set(skillsList.map((s) => normalizeAliasKey(s.skill_name)));
    let diffs = 0;
    for (const k of posSet) if (!skSet.has(k)) diffs += 1;
    for (const k of skSet) if (!posSet.has(k)) diffs += 1;
    return diffs;
  }, [rows, skillsList]);

  const persistSkillPerm = async (next: SkillEditPermissionSettings) => {
    const prev = skillPerm;
    setSkillPerm(next);
    if (next.skill_edit_level !== 'all_users') {
      setLastStaffSkillLevel(next.skill_edit_level);
    }
    if (!orgRow?.id) {
      showNotice('Organization settings row not found — could not save skill permissions.', 'err');
      return;
    }

    setSavingSkillPerm(true);
    const existingRules =
      orgRow.default_rules_json &&
      typeof orgRow.default_rules_json === 'object' &&
      !Array.isArray(orgRow.default_rules_json)
        ? (orgRow.default_rules_json as Record<string, unknown>)
        : {};
    const nextRules = {
      ...existingRules,
      allow_employee_skill_self_edit: next.allow_employee_skill_self_edit,
      skill_edit_level: next.skill_edit_level,
    };

    const fullRes = await sb
      .from('org_settings')
      .update({
        allow_employee_skill_self_edit: next.allow_employee_skill_self_edit,
        skill_edit_level: next.skill_edit_level,
        default_rules_json: nextRules as unknown as NonNullable<Json>,
      })
      .eq('id', orgRow.id);

    if (fullRes.error) {
      // Fallback if dedicated columns have not yet been migrated on the connected DB
      const fallbackRes = await sb
        .from('org_settings')
        .update({
          default_rules_json: nextRules as unknown as NonNullable<Json>,
        })
        .eq('id', orgRow.id);

      setSavingSkillPerm(false);
      if (fallbackRes.error) {
        setSkillPerm(prev);
        showNotice(`Could not save skill editing permissions: ${fallbackRes.error.message}`, 'err');
        return;
      }
    } else {
      setSavingSkillPerm(false);
    }

    setOrgRow((cur) =>
      cur
        ? {
            ...cur,
            allow_employee_skill_self_edit: next.allow_employee_skill_self_edit,
            skill_edit_level: next.skill_edit_level,
            default_rules_json: nextRules as unknown as NonNullable<Json>,
          }
        : cur
    );
    const activeLabel =
      SKILL_EDIT_LEVEL_OPTIONS.find((o) => o.value === next.skill_edit_level)?.label ||
      next.skill_edit_level;
    appToast(`Skill editing permission set to ${activeLabel}`);
  };

  const handleToggleSelfEdit = () => {
    const next = applySelfEditToggle(
      !skillPerm.allow_employee_skill_self_edit,
      lastStaffSkillLevel
    );
    void persistSkillPerm(next);
  };

  const handleSelectSkillEditLevel = (level: SkillEditLevel) => {
    const next = applySkillEditLevelSelection(level);
    void persistSkillPerm(next);
  };

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-4 text-slate-100">
      <AdminSubNav />

      {/* Employee Skill Editing Permissions Card */}
      <div className="rounded-xl border-2 border-cyan-500/50 bg-slate-900/95 p-3.5 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400" />
            <h2 className="text-sm font-extrabold text-white">
              Employee Skill Editing Permissions
            </h2>
            <HelpBubble
              title="Employee Skill Editing Permissions"
              align="left"
              text="Controls who can add or remove skills on Employee profiles and Dispatch popups. Defaults to Admin Only. When All Users (Crew Self-Service) is enabled, regular employees can only edit their own skills."
            />
            {savingSkillPerm && (
              <span className="rounded-full border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                Saving...
              </span>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-xs font-bold text-slate-100">
            <span>Allow Employees to Add/Remove Own Skills</span>
            <button
              type="button"
              role="switch"
              aria-checked={skillPerm.allow_employee_skill_self_edit}
              aria-label="Allow Employees to Add/Remove Own Skills"
              disabled={savingSkillPerm}
              onClick={handleToggleSelfEdit}
              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:opacity-50 ${
                skillPerm.allow_employee_skill_self_edit
                  ? 'border-emerald-400 bg-emerald-500'
                  : 'border-slate-600 bg-slate-800'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  skillPerm.allow_employee_skill_self_edit ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span
              className={`font-mono text-[10px] font-black uppercase ${
                skillPerm.allow_employee_skill_self_edit ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {skillPerm.allow_employee_skill_self_edit ? 'ON' : 'OFF'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {SKILL_EDIT_LEVEL_OPTIONS.map((opt) => {
            const active = skillPerm.skill_edit_level === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={savingSkillPerm}
                aria-pressed={active}
                onClick={() => handleSelectSkillEditLevel(opt.value)}
                className={`flex flex-col items-start gap-0.5 rounded-lg border-2 px-3 py-2 text-left transition disabled:opacity-50 ${
                  active
                    ? 'border-cyan-400 bg-cyan-400/15 text-white shadow-sm shadow-cyan-500/20'
                    : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold">{opt.label}</span>
                  {active ? (
                    <span className="rounded bg-cyan-400 px-1.5 py-0.2 text-[9px] font-black uppercase text-slate-950">
                      Active
                    </span>
                  ) : opt.value === 'admin_only' ? (
                    <Lock className="h-3 w-3 text-slate-500" />
                  ) : null}
                </div>
                <span className="text-[11px] font-normal text-slate-400">{opt.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3.5 shadow-xl">
        {/* Header Row */}
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-white">Skills &amp; Global Default Pay Levels</h1>
              <HelpBubble
                title="Skills & Levels Overview"
                align="left"
                text="Your local's master list of canonical job classifications. Each skill's Global Default Level sets its starting hourly rate on every Rate Sheet unless overridden."
              />
              <span className="rounded-full border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
                {rows.length} Canonical Skill{rows.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Keep job classifications clean without venue or employer prefixes (e.g., <strong className="text-white">Steward</strong>, <strong className="text-white">Audio A1</strong>, <strong className="text-white">Rigger - Up</strong>). Contract-specific pay exceptions belong in <strong className="text-cyan-300">Rate Sheets &rarr; Position Overrides</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={syncing}
                onClick={() => void syncAllTwoWay()}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-bold transition disabled:opacity-50 ${
                  outOfSyncCount > 0
                    ? 'border-amber-400 bg-amber-950/70 text-amber-200 hover:bg-amber-900'
                    : 'border-cyan-500/50 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900'
                }`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>
                  {syncing
                    ? 'Syncing...'
                    : outOfSyncCount > 0
                      ? `Sync Skills & Positions (${outOfSyncCount} diff)`
                      : `In Sync (${rows.length}/${skillsList.length})`}
                </span>
              </button>
              <HelpBubble
                title="Two-Way Skills & Positions Sync"
                align="right"
                text="Verifies that every skill, default pay level (1–30), and position record matches across Rate Sheets, Call-Sheet AI Intake, and Dispatch."
              />
            </div>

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

        {/* Add New Canonical Skill Card */}
        <div className="rounded-lg border border-slate-700 bg-slate-900/85 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
              <Plus className="h-3.5 w-3.5" />
              <span>Add Canonical Skill</span>
              <HelpBubble
                title="Add Canonical Skill"
                align="left"
                text="Creates a new global job classification and syncs it to both Skills and Positions. Always search below first to avoid duplicates."
              />
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void addRow()
                }
              }}
              placeholder="Canonical Skill Name (e.g., Audio A1, Steward, Rigger - Up)..."
              aria-label="New Canonical Skill Name"
              className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
            <input
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              placeholder="Department (e.g., Audio, Rigging)"
              aria-label="Department"
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
            <div className="sm:col-span-3 flex items-center gap-1.5">
              <select
                value={newLvl}
                onChange={(e) => setNewLvl(Number(e.target.value))}
                aria-label="Global Default Pay Level"
                className="w-full rounded-lg border border-cyan-500/50 bg-slate-950 px-2.5 py-1.5 font-bold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
              >
                {LEVEL_NUMBERS.map((n) => (
                  <option key={n} value={n}>
                    Default Level {n}
                  </option>
                ))}
              </select>
              <HelpBubble
                title="Global Default Pay Level (1–30)"
                align="right"
                text="Maps this position to a standard pay tier (Level 1–30). When a show uses a Rate Sheet, NPware automatically looks up this level's dollar rate."
              />
            </div>
            <button
              type="button"
              onClick={() => void addRow()}
              className="sm:col-span-2 rounded-lg bg-emerald-500 px-3 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 shadow-md shadow-emerald-500/20"
            >
              + Add Skill
            </button>
          </div>

          {/* Gentle Non-Blocking Warning Banner for Venue/Employer Prefix on New Skill */}
          {newTitlePrefixWarning && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/70 bg-amber-950/60 px-3 py-2 text-xs text-amber-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  <strong className="text-amber-200">&ldquo;{newTitle.trim()}&rdquo;</strong> starts with{' '}
                  <strong className="text-white">&ldquo;{newTitlePrefixWarning.matchedPrefix}&rdquo;</strong>{' '}
                  (a venue or employer name). Keep global skill names clean (e.g.,{' '}
                  <strong className="text-cyan-200">&ldquo;{newTitlePrefixWarning.suggestedCleanName}&rdquo;</strong>
                  ) &mdash; contract-specific pay differences belong in{' '}
                  <strong>Rate Sheets &rarr; Position Overrides</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setNewTitle(newTitlePrefixWarning.suggestedCleanName)}
                className="shrink-0 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
              >
                Use &ldquo;{newTitlePrefixWarning.suggestedCleanName}&rdquo;
              </button>
            </div>
          )}

          {/* Gentle Non-Blocking Warning Banner for Venue/Employer Prefix on Inline Rename */}
          {editPrefixNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/70 bg-amber-950/60 px-3 py-2 text-xs text-amber-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  <strong className="text-amber-200">&ldquo;{editPrefixNotice.title}&rdquo;</strong> starts with{' '}
                  <strong className="text-white">&ldquo;{editPrefixNotice.warning.matchedPrefix}&rdquo;</strong>{' '}
                  (a venue or employer name). Consider using{' '}
                  <strong className="text-cyan-200">&ldquo;{editPrefixNotice.warning.suggestedCleanName}&rdquo;</strong>{' '}
                  and setting contract-specific rates in <strong>Rate Sheets &rarr; Position Overrides</strong>.
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = editPrefixNotice.id;
                    const cleanName = editPrefixNotice.warning.suggestedCleanName;
                    setEditPrefixNotice(null);
                    void updateRow(targetId, { position_title: cleanName });
                  }}
                  className="rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
                >
                  Rename to &ldquo;{editPrefixNotice.warning.suggestedCleanName}&rdquo;
                </button>
                <button
                  type="button"
                  onClick={() => setEditPrefixNotice(null)}
                  className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Keep As-Is
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Fuzzy Search + Level Filter Dropdown + Bulk Default Level Assign Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 rounded-lg border border-slate-700 bg-slate-900/75 p-3 text-xs">
          {/* Prominent Fuzzy Search */}
          <div className="lg:col-span-5 relative flex items-center">
            <input
              type="text"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search skills by name or alias..."
              aria-label="Search skills by name or alias"
              className={`w-full rounded-lg border border-cyan-500/60 bg-slate-950 py-1.5 pl-3.5 ${q ? 'pr-28' : 'pr-20'} text-white placeholder-slate-400 focus:border-cyan-300 focus:outline-none`}
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              <span className="pointer-events-none font-mono text-[10px] font-semibold text-slate-400">
                {shown.length}/{rows.length}
              </span>
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear skill search"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <Search className="pointer-events-none h-3.5 w-3.5 text-cyan-400" />
            </div>
          </div>

          {/* Level Filter Dropdown */}
          <div className="lg:col-span-3 flex items-center gap-1.5">
            <select
              aria-label="Filter by Pay Level"
              value={String(levelFilter)}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'all' || v === 'unassigned') setLevelFilter(v);
                else setLevelFilter(Number(v));
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-semibold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            >
              <option value="all">All Skills ({rows.length})</option>
              <option value="unassigned">Unassigned Level ({levelCounts.unassigned})</option>
              {LEVEL_NUMBERS.map((n) => (
                <option key={n} value={String(n)}>
                  Level {n} ({levelCounts.byLevel[n] || 0})
                </option>
              ))}
            </select>
            <HelpBubble
              title="Filter by Pay Level"
              align="left"
              text="Narrow the table to all skills, skills with an unassigned level, or a specific Global Default Pay Level (Level 1–30)."
            />
          </div>

          {/* Bulk Set Default Level Bar */}
          <div
            className={`lg:col-span-4 flex flex-wrap items-center justify-end gap-1.5 rounded-lg border px-2.5 py-1 ${
              selectedIds.length > 0
                ? 'border-amber-400/70 bg-amber-950/50'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <span className="inline-flex items-center gap-1 font-bold text-amber-200">
              <Layers className="h-3.5 w-3.5 text-amber-300" />
              <span>{selectedIds.length > 0 ? `${selectedIds.length} Selected` : 'Bulk Level'}</span>
              <HelpBubble
                title="Bulk Level Assign"
                align="right"
                text="Check multiple skills below and assign them all to the same default pay level in one click."
              />
            </span>
            <select
              aria-label="Bulk Default Pay Level"
              value={bulkLvl}
              onChange={(e) => setBulkLvl(Number(e.target.value))}
              className="rounded border border-amber-500/50 bg-slate-950 px-2 py-1 font-bold text-amber-200 [color-scheme:dark]"
            >
              {LEVEL_NUMBERS.map((n) => (
                <option key={n} value={n}>
                  Level {n}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => void applyBulkLevel()}
              className="rounded-md bg-amber-400 px-2.5 py-1 font-extrabold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Set Level
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Canonical Skills & Levels Table */}
        <div className="max-h-[65vh] overflow-y-auto rounded-lg border border-slate-700">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-300 sticky top-0 z-10 border-b border-slate-700">
              <tr>
                <th className="p-2.5 w-9">
                  <input
                    type="checkbox"
                    aria-label="Select all visible skills"
                    checked={allShownSelected}
                    onChange={() => {
                      const visibleSet = new Set(shown.map((r) => r.id));
                      setSelectedIds((prev) =>
                        allShownSelected
                          ? prev.filter((id) => !visibleSet.has(id))
                          : Array.from(new Set([...prev, ...shown.map((r) => r.id)]))
                      );
                    }}
                    className="accent-cyan-400"
                  />
                </th>
                <th
                  onClick={() => setSortBy('title')}
                  className="p-2.5 cursor-pointer select-none hover:text-cyan-300"
                >
                  Canonical Skill / Position {sortBy === 'title' ? '▲' : ''}
                </th>
                <th
                  onClick={() => setSortBy('dept')}
                  className="p-2.5 w-36 cursor-pointer select-none hover:text-cyan-300"
                >
                  Department {sortBy === 'dept' ? '▲' : ''}
                </th>
                <th className="p-2.5 w-44">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSortBy(sortBy === 'level_asc' ? 'level_desc' : 'level_asc')}
                      className="font-bold hover:text-cyan-300"
                    >
                      Global Default Level{' '}
                      {sortBy === 'level_asc' ? '▲' : sortBy === 'level_desc' ? '▼' : ''}
                    </button>
                    <HelpBubble
                      title="Global Default Pay Level (1–30)"
                      align="left"
                      text="Maps this position to a standard pay tier (Level 1–30). When a show uses a Rate Sheet, NPware automatically looks up this level's dollar rate."
                    />
                  </div>
                </th>
                <th className="p-2.5 w-64">
                  <div className="inline-flex items-center gap-1.5">
                    <span>Aliases / Call-Sheet Matching</span>
                    <HelpBubble
                      title="Aliases / Call-Sheet Matching"
                      align="right"
                      text="Alternate terms found on promoter call sheets (e.g., 'A1' or 'FOH Sound') that automatically map to this canonical skill during AI intake."
                    />
                  </div>
                </th>
                <th className="p-2.5 w-20 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900/40">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">
                    Loading canonical skills...
                  </td>
                </tr>
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">
                    No skills match your search or level filter.
                  </td>
                </tr>
              ) : (
                shown.map((r, rIdx) => {
                  const rowLevel = resolveEffectiveSkillLevel(r);
                  const unassigned = isUnassignedSkillLevel(r);
                  const rowAliases = getRowAliases(r);
                  const rowPrefixWarn = detectSkillPrefixWarning(r.position_title, knownPrefixes);
                  return (
                    <tr
                      key={r.id}
                      className={`hover:bg-slate-800/50 ${
                        selectedIds.includes(r.id) ? 'bg-amber-950/20' : ''
                      }`}
                    >
                      <td className="p-2 align-top pt-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.position_title}`}
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleSelect(r.id)}
                          className="accent-cyan-400"
                        />
                      </td>
                      <td className="p-2 align-top">
                        <input
                          key={`${r.id}-${r.position_title}`}
                          {...gridCellProps('adm-skill', rIdx, 0)}
                          defaultValue={r.position_title}
                          onBlur={(e) => {
                            const nextVal = e.target.value.trim();
                            if (nextVal && nextVal !== r.position_title) {
                              void updateRow(r.id, { position_title: nextVal });
                            }
                          }}
                          className="w-full rounded border border-transparent hover:border-slate-700 focus:border-cyan-400 bg-transparent px-2 py-1 text-white font-semibold focus:bg-slate-950 focus:outline-none"
                        />
                        {rowPrefixWarn && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 px-2 text-[10px] text-amber-300">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>
                              Starts with &ldquo;{rowPrefixWarn.matchedPrefix}&rdquo;
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateRow(r.id, {
                                  position_title: rowPrefixWarn.suggestedCleanName,
                                })
                              }
                              className="rounded border border-amber-400/50 bg-amber-950/70 px-1.5 py-0.2 font-bold text-amber-200 hover:bg-amber-900"
                            >
                              Clean to &ldquo;{rowPrefixWarn.suggestedCleanName}&rdquo;
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-2 align-top">
                        <input
                          key={`${r.id}-${r.department || ''}`}
                          {...gridCellProps('adm-skill', rIdx, 1)}
                          defaultValue={r.department || ''}
                          onBlur={(e) => {
                            if (e.target.value.trim() !== (r.department || '')) {
                              void updateRow(r.id, { department: e.target.value.trim() });
                            }
                          }}
                          className="w-full rounded border border-transparent hover:border-slate-700 focus:border-cyan-400 bg-transparent px-2 py-1 text-slate-300 focus:bg-slate-950 focus:outline-none"
                        />
                      </td>
                      <td className="p-2 align-top">
                        <select
                          {...gridCellProps('adm-skill', rIdx, 2)}
                          aria-label={`Global Default Level for ${r.position_title}`}
                          value={rowLevel ?? ''}
                          onChange={(e) => {
                            if (!e.target.value) return;
                            void updateRow(r.id, { level_number: Number(e.target.value) });
                          }}
                          className={`rounded border px-2.5 py-1 font-bold [color-scheme:dark] focus:border-cyan-400 focus:outline-none ${
                            unassigned
                              ? 'border-amber-500 bg-amber-950/60 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-cyan-300'
                          }`}
                        >
                          {unassigned && <option value="">Unassigned</option>}
                          {LEVEL_NUMBERS.map((n) => (
                            <option key={n} value={n}>
                              Level {n}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2 align-top">
                        <div className="flex flex-wrap items-center gap-1">
                          {rowAliases.map((al) => (
                            <span
                              key={al.id}
                              className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-semibold text-cyan-200"
                            >
                              <Tag className="h-2.5 w-2.5 opacity-70" />
                              <span>{al.alias_text}</span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveAlias(al)}
                                aria-label={`Remove alias ${al.alias_text}`}
                                className="rounded-full hover:text-rose-300"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}

                          {addingAliasForId === r.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleAddAlias(r);
                              }}
                              className="inline-flex items-center gap-1"
                            >
                              <input
                                autoFocus
                                value={aliasDraft}
                                onChange={(e) => setAliasDraft(e.target.value)}
                                placeholder="e.g., FOH Sound"
                                className="w-28 rounded border border-cyan-400 bg-slate-950 px-1.5 py-0.5 text-[11px] text-white focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="rounded bg-cyan-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-cyan-300"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingAliasForId(null);
                                  setAliasDraft('');
                                }}
                                className="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-slate-300"
                              >
                                &times;
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAddingAliasForId(r.id);
                                setAliasDraft('');
                              }}
                              className="inline-flex items-center gap-0.5 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              <span>Alias</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-2 align-top pt-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void delRow(r)}
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-rose-400 hover:bg-rose-950/60 hover:text-rose-200"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
