'use client';
import HelpTip from '@/components/HelpTip';
import type { LevelRateInput, RateSheetDraft } from '@/components/RateSheetAiImportBar';
import { Search, X } from 'lucide-react';
import {
  clampPayLevel,
  computeEffectivePositionPay,
  formatLevelOptionLabel,
  normalizeRoleKey,
  resolveActiveOverrides,
  seedDraftMappingsFromOverrides,
  upsertDraftMappingLevel,
  type DraftLevelRate,
  type DraftOverrideItem,
  type PositionRef,
} from '@/lib/rateSheetOverrides';
import { gridCellProps } from '@/lib/tableNav';
import { useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface SavedOverrideRow {
  id?: string | number;
  rate_sheet_id?: string | number | null;
  contract_id?: string | number | null;
  position_id?: number | string | null;
  title?: string | null;
  override_level?: number | string | null;
  override_hourly_rate?: number | string | null;
}

export interface RateSheetLevelBoardProps {
  sheetId?: string | number | null;
  activeSheet?: RateSheetDraft | null;
  draftSheet?: RateSheetDraft | null;
  onSheetChange?: (next: RateSheetDraft) => void;
  onDraftChange?: (next: RateSheetDraft) => void;
  levels?: LevelRateInput[];
  positions?: PositionRef[];
  overrides?: SavedOverrideRow[];
  onSaved?: () => void;
  onRefresh?: () => void;
}

export default function RateSheetLevelBoard({
  sheetId,
  activeSheet,
  draftSheet,
  onSheetChange,
  onDraftChange,
  levels,
  positions,
  overrides,
  onSaved,
  onRefresh,
}: RateSheetLevelBoardProps) {
  const sheetIdStr = sheetId != null && sheetId !== '' ? String(sheetId) : null;
  const currentSheet = activeSheet || draftSheet || null;
  const emitSheetChange = (next: RateSheetDraft) => {
    if (typeof onSheetChange === 'function') onSheetChange(next);
    else if (typeof onDraftChange === 'function') onDraftChange(next);
  };

  const scopeKey = `${sheetIdStr ?? 'draft'}|${(overrides || []).length}`;
  const [editedRowsState, setEditedRowsState] = useState<{ scope: string; rows: DraftLevelRate[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [ovErrState, setOvErrState] = useState<{ scope: string; msg: string } | null>(null);
  const [saveNoticeState, setSaveNoticeState] = useState<{ scope: string; msg: string } | null>(null);
  const [posSearch, setPosSearch] = useState('');
  const [newPosTitle, setNewPosTitle] = useState('');
  const [newPosLvl, setNewPosLvl] = useState<number>(2);
  const [ackOvScope, setAckOvScope] = useState<string | null>(null);
  const [unlockGlobal, setUnlockGlobal] = useState(false);
  const [showExtendedOverride, setShowExtendedOverride] = useState<boolean | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | 'exceptions' | 'zero'>('all');

  const ovErr = ovErrState?.scope === scopeKey ? ovErrState.msg : null;
  const saveNotice = saveNoticeState?.scope === scopeKey ? saveNoticeState.msg : null;
  const ackOv = ackOvScope === scopeKey;
  const setOvErr = (msg: string | null) => setOvErrState(msg ? { scope: scopeKey, msg } : null);
  const setSaveNotice = (msg: string | null) => setSaveNoticeState(msg ? { scope: scopeKey, msg } : null);
  const setAckOv = (val: boolean) => setAckOvScope(val ? scopeKey : null);

  const sheetRulesObj =
    currentSheet?.rules_json && typeof currentSheet.rules_json === 'object' && !Array.isArray(currentSheet.rules_json)
      ? (currentSheet.rules_json as Record<string, unknown>)
      : {};
  const otMultiplier = Number(sheetRulesObj.ot_multiplier || 1.5);
  const dtMultiplier = Number(sheetRulesObj.dt_multiplier || 2);

  const parsedLevelSet = useMemo(
    () => new Set((currentSheet?._parsedLevelNumbers || []).map((n) => Number(n))),
    [currentSheet?._parsedLevelNumbers]
  );
  const modifiedLevelSet = useMemo(
    () => new Set((currentSheet?._modifiedLevelNumbers || []).map((n) => Number(n))),
    [currentSheet?._modifiedLevelNumbers]
  );
  const parsedOverrideKeySet = useMemo(
    () => new Set((currentSheet?._parsedOverrideKeys || []).map((k) => normalizeRoleKey(k))),
    [currentSheet?._parsedOverrideKeys]
  );

  const hasDraftLevels =
    Array.isArray(currentSheet?._draftLevels) && currentSheet._draftLevels.length > 0;

  // Build Levels 1-30 draft rows from _draftLevels (unsaved or post-parse) or saved levels
  const baseRows = useMemo<DraftLevelRate[]>(() => {
    const sheetLevels: LevelRateInput[] = hasDraftLevels
      ? currentSheet?._draftLevels || []
      : sheetIdStr
        ? (levels || []).filter((l) => String(l.contract_id) === sheetIdStr)
        : [];

    return Array.from({ length: 30 }, (_, i) => i + 1).map((n) => {
      const found = sheetLevels.find((l) => Number(l.level_number) === n);
      const base = Number(found?.base_pay_rate ?? 0);
      const ot =
        found?.ot_rate != null && Number(found.ot_rate) > 0
          ? Number(found.ot_rate)
          : Number((base * otMultiplier).toFixed(2));
      const dt =
        found?.dt_rate != null && Number(found.dt_rate) > 0
          ? Number(found.dt_rate)
          : Number((base * dtMultiplier).toFixed(2));
      return {
        id: found?.id ? String(found.id) : null,
        contract_id: sheetIdStr,
        level_number: n,
        label: found?.label || found?.level_name || `Level ${n}`,
        level_name: found?.level_name || found?.label || `Level ${n}`,
        base_pay_rate: base,
        ot_rate: ot,
        dt_rate: dt,
        show_call_rate: Number(found?.show_call_rate ?? 0),
      };
    });
  }, [sheetIdStr, levels, currentSheet, hasDraftLevels, otMultiplier, dtMultiplier]);

  const rows = editedRowsState?.scope === scopeKey && !hasDraftLevels
    ? editedRowsState.rows
    : baseRows;
  const setRows = (nextRows: DraftLevelRate[]) =>
    setEditedRowsState({ scope: scopeKey, rows: nextRows });

  const hasExtended = useMemo(
    () =>
      rows.some((r) => r.level_number > 12 && (r.base_pay_rate > 0 || r.show_call_rate > 0)) ||
      (positions || []).some((p) => Number(p.level_number || 1) > 12),
    [rows, positions]
  );
  const showExtendedLevels = showExtendedOverride ?? hasExtended;

  const refresh = () => {
    if (onSaved) onSaved();
    if (onRefresh) onRefresh();
  };

  // Unified draft overrides (works identically in unsaved parser review mode & saved rate sheet edit mode)
  const hasDraftOverrides = Array.isArray(currentSheet?._draftMappings);

  const activeOverrides = useMemo(
    () =>
      resolveActiveOverrides({
        sheetId: sheetIdStr,
        draftMappings: hasDraftOverrides ? (currentSheet._draftMappings as DraftOverrideItem[]) : null,
        savedOverrides: overrides || [],
        positions: positions || [],
      }),
    [sheetIdStr, hasDraftOverrides, currentSheet?._draftMappings, overrides, positions]
  );

  const manualExceptions = useMemo(
    () => activeOverrides.filter((o) => o.is_manual_override),
    [activeOverrides]
  );

  const getMutableDraftMappings = (): DraftOverrideItem[] => {
    if (Array.isArray(currentSheet?._draftMappings)) {
      return [...currentSheet._draftMappings];
    }
    return seedDraftMappingsFromOverrides(sheetIdStr, overrides || [], positions || []);
  };

  const handleRowLevelChange = (position: PositionRef, rawValue: string) => {
    setOvErr(null);
    setSaveNotice(null);
    const nextLevel = rawValue === '' || rawValue === 'default' ? null : clampPayLevel(rawValue);
    const baseMappings = getMutableDraftMappings();
    const updatedMappings = upsertDraftMappingLevel({
      currentMappings: baseMappings,
      position,
      nextLevel,
    });
    if (currentSheet) {
      emitSheetChange({
        ...currentSheet,
        _draftMappings: updatedMappings,
      });
    }
  };

  const handleClearException = (position: PositionRef) => {
    handleRowLevelChange(position, 'default');
  };

  async function saveLevelsAndOverrides() {
    setOvErr(null);
    setSaveNotice(null);
    if (!sheetId) {
      if (currentSheet) {
        emitSheetChange({
          ...currentSheet,
          _draftLevels: rows,
          _draftMappings: getMutableDraftMappings(),
        });
      }
      setSaveNotice('Draft levels & exceptions updated — click "Save Rate Sheet" above to commit.');
      return;
    }

    setSaving(true);
    const payload = rows.map((r) => ({
      contract_id: sheetId,
      level_number: Number(r.level_number),
      level_name: String(r.level_name || r.label || `Level ${r.level_number}`),
      base_pay_rate: Number(r.base_pay_rate || 0),
      show_call_rate: Number(r.show_call_rate || 0),
    }));
    const { error: lvlErr } = await sb
      .from('contract_level_rates')
      .upsert(payload, { onConflict: 'contract_id,level_number' });
    if (lvlErr) {
      setSaving(false);
      setOvErr('Save levels error: ' + lvlErr.message);
      return;
    }

    // Persist draft position overrides cleanly to rate_sheet_position_overrides if modified
    if (Array.isArray(currentSheet?._draftMappings)) {
      const { error: delErr } = await sb
        .from('rate_sheet_position_overrides')
        .delete()
        .eq('rate_sheet_id', sheetId);
      if (delErr) {
        setSaving(false);
        setOvErr('Clear old overrides error: ' + delErr.message);
        return;
      }

      const ovRows = manualExceptions
        .filter((o) => o.position_id != null)
        .map((o) => ({
          rate_sheet_id: sheetId,
          position_id: Number(o.position_id),
          override_level: clampPayLevel(o.override_level),
          override_hourly_rate: o.override_hourly_rate,
        }));

      if (ovRows.length > 0) {
        const { error: insErr } = await sb
          .from('rate_sheet_position_overrides')
          .upsert(ovRows, { onConflict: 'rate_sheet_id,position_id' });
        if (insErr) {
          setSaving(false);
          setOvErr('Save overrides error: ' + insErr.message);
          return;
        }
      }

      if (currentSheet) {
        const cleaned = { ...currentSheet };
        delete cleaned._draftLevels;
        delete cleaned._draftMappings;
        emitSheetChange(cleaned);
      }
    }

    setSaving(false);
    setSaveNotice('Saved Levels & Contract Exceptions!');
    refresh();
  }

  async function updateGlobalPositionLevel(id: number, nextLvl: number) {
    setSaving(true);
    const clamped = clampPayLevel(nextLvl);
    const cur = (positions || []).find((x) => Number(x.id) === Number(id));
    await sb
      .from('positions')
      .update({ level_number: clamped, default_level: clamped })
      .eq('id', id);
    if (cur?.position_title) {
      await sb.from('skills').update({ level_number: clamped }).ilike('skill_name', cur.position_title);
    }
    setSaving(false);
    refresh();
  }

  async function createPosition() {
    if (!newPosTitle.trim()) return;
    setSaving(true);
    const rawTitle = newPosTitle.trim().replace(/\s+/g, ' ');
    const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
    const code =
      title
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'POS_' + Date.now().toString().slice(-5);
    const lvlNum = clampPayLevel(newPosLvl, 2);
    const { data: sk } = await sb
      .from('skills')
      .upsert(
        { skill_code: code, skill_name: title, level_number: lvlNum, active: true },
        { onConflict: 'skill_code' }
      )
      .select('id')
      .maybeSingle();
    await sb.from('positions').insert({
      position_code: code,
      position_title: title,
      department: 'Stagehand',
      level_number: lvlNum,
      default_level: lvlNum,
      skill_id: sk?.id ?? null,
    });
    setNewPosTitle('');
    setSaving(false);
    refresh();
  }

  const levelOptionLabels = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => i + 1).map((n) => ({
        level: n,
        label: formatLevelOptionLabel(n, rows),
      })),
    [rows]
  );

  // Merge global positions + any draft-only parsed roles not yet in global positions
  const mergedPositionRows = useMemo(() => {
    const baseList: PositionRef[] = [...(positions || [])];
    for (const o of activeOverrides) {
      const exists = baseList.some(
        (p) =>
          (o.position_id != null && Number(p.id) === Number(o.position_id)) ||
          normalizeRoleKey(p.position_title) === normalizeRoleKey(o.title)
      );
      if (!exists && o.title) {
        baseList.push({
          id: o.id,
          position_title: o.title,
          level_number: o.override_level,
          _isDraftOnly: true,
        });
      }
    }
    return baseList;
  }, [positions, activeOverrides]);

  const effectivePayByRowId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeEffectivePositionPay>>();
    for (const p of mergedPositionRows) {
      map.set(
        String(p.id),
        computeEffectivePositionPay({
          position: p,
          activeOverrides,
          levelRates: rows,
        })
      );
    }
    return map;
  }, [mergedPositionRows, activeOverrides, rows]);

  const zeroRoles = useMemo(
    () =>
      mergedPositionRows.filter((p) => {
        const pay = effectivePayByRowId.get(String(p.id));
        return pay && pay.hourlyRate === 0 && pay.showCallRate === 0;
      }),
    [mergedPositionRows, effectivePayByRowId]
  );

  const visiblePositions = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return mergedPositionRows
      .filter((p) => {
        if (q && !String(p.position_title || '').toLowerCase().includes(q)) return false;
        const pay = effectivePayByRowId.get(String(p.id));
        if (roleFilter === 'exceptions') return Boolean(pay?.isManualOverride);
        if (roleFilter === 'zero') return Boolean(pay && pay.hourlyRate === 0 && pay.showCallRate === 0);
        return true;
      })
      .sort((a, b) => {
        const aOv = effectivePayByRowId.get(String(a.id))?.isManualOverride ? 0 : 1;
        const bOv = effectivePayByRowId.get(String(b.id))?.isManualOverride ? 0 : 1;
        return aOv - bOv || String(a.position_title || '').localeCompare(String(b.position_title || ''));
      });
  }, [mergedPositionRows, posSearch, roleFilter, effectivePayByRowId]);

  return (
    <div className="space-y-4 text-slate-100">
      <div className="border border-slate-700 rounded p-3 space-y-3 bg-slate-800/80">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-semibold text-amber-300">
              Pay Levels 1&ndash;{showExtendedLevels ? '30' : '12'} (Hourly &amp; Show Call Rates)
            </h4>
            <button
              type="button"
              onClick={() => setShowExtendedOverride(!showExtendedLevels)}
              className={`rounded border px-2 py-0.5 text-[11px] font-bold transition ${
                showExtendedLevels
                  ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                  : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-cyan-400/60'
              }`}
            >
              {showExtendedLevels ? 'Hide Levels 13-30' : '+ Show Extended Levels 13-30'}
            </button>
            {saveNotice && (
              <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                {saveNotice}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={saveLevelsAndOverrides}
            className="bg-cyan-500 text-slate-950 px-3 py-1 rounded font-bold text-xs hover:bg-cyan-400 disabled:opacity-50"
          >
            {saving
              ? 'Saving...'
              : sheetId
                ? `Save Levels 1-${showExtendedLevels ? '30' : '12'} & Exceptions`
                : 'Apply Draft Levels'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {rows.slice(0, showExtendedLevels ? 30 : 12).map((r, idx) => {
            const roleCount = mergedPositionRows.filter(
              (x) => (effectivePayByRowId.get(String(x.id))?.effectiveLevel ?? 1) === r.level_number
            ).length;
            const missingRate =
              roleCount > 0 && Number(r.base_pay_rate || 0) === 0 && Number(r.show_call_rate || 0) === 0;
            const isModified = modifiedLevelSet.has(r.level_number);
            const isParsed =
              parsedLevelSet.has(r.level_number) &&
              (Number(r.base_pay_rate || 0) > 0 || Number(r.show_call_rate || 0) > 0);
            const otDisplay =
              r.ot_rate != null && Number(r.ot_rate) > 0
                ? Number(r.ot_rate)
                : Number((r.base_pay_rate * otMultiplier).toFixed(2));
            const dtDisplay =
              r.dt_rate != null && Number(r.dt_rate) > 0
                ? Number(r.dt_rate)
                : Number((r.base_pay_rate * dtMultiplier).toFixed(2));

            return (
              <div
                key={r.level_number}
                className={`border p-2.5 rounded space-y-1.5 transition ${
                  missingRate
                    ? 'border-rose-500/80 bg-rose-950/30'
                    : isModified
                      ? 'border-amber-400 bg-amber-950/25 ring-1 ring-amber-400/40'
                      : isParsed
                        ? 'border-emerald-400/75 bg-emerald-950/25 ring-1 ring-emerald-400/30'
                        : 'border-slate-700 bg-slate-900'
                }`}
              >
                <div className="flex justify-between items-center gap-1 font-bold text-cyan-300">
                  <span className="flex flex-wrap items-center gap-1">
                    <span>Level {r.level_number}</span>
                    {isModified ? (
                      <span className="rounded bg-amber-400 px-1 py-0.2 text-[9px] font-black uppercase text-slate-950">
                        Modified
                      </span>
                    ) : isParsed ? (
                      <span className="rounded bg-emerald-400 px-1 py-0.2 text-[9px] font-black uppercase text-slate-950">
                        Parsed
                      </span>
                    ) : null}
                    <span className={`text-[10px] font-semibold ${missingRate ? 'text-rose-300' : 'text-slate-400'}`}>
                      ({roleCount} roles{missingRate ? ' · $0!' : ''})
                    </span>
                  </span>
                  <span className="text-[11px] font-normal text-slate-400 whitespace-nowrap">
                    OT ${otDisplay.toFixed(2)} &bull; DT ${dtDisplay.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label>
                    Base $/hr
                    <input
                      {...gridCellProps('rs-lvl', idx, 0)}
                      type="number"
                      step="0.01"
                      className="border border-slate-700 bg-slate-800 p-1 w-full rounded mt-0.5 text-white"
                      placeholder="0.00" value={r.base_pay_rate === 0 ? '' : r.base_pay_rate} onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        const nextBase = Number(e.target.value);
                        const cp = [...rows];
                        cp[idx] = {
                          ...r,
                          base_pay_rate: nextBase,
                          ot_rate: Number((nextBase * otMultiplier).toFixed(2)),
                          dt_rate: Number((nextBase * dtMultiplier).toFixed(2)),
                        };
                        setRows(cp);
                        if (currentSheet) {
                          const nextModified = Array.from(
                            new Set([...(currentSheet._modifiedLevelNumbers || []), r.level_number])
                          );
                          emitSheetChange({
                            ...currentSheet,
                            _draftLevels: cp,
                            _modifiedLevelNumbers: nextModified,
                          });
                        }
                      }}
                    />
                  </label>
                  <label>
                    Show Call $
                    <input
                      {...gridCellProps('rs-lvl', idx, 1)}
                      type="number"
                      step="0.01"
                      className="border border-slate-700 bg-slate-800 p-1 w-full rounded mt-0.5 text-white"
                      placeholder="0.00" value={r.show_call_rate === 0 ? '' : r.show_call_rate} onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        const cp = [...rows];
                        cp[idx] = { ...r, show_call_rate: Number(e.target.value) };
                        setRows(cp);
                        if (currentSheet) {
                          const nextModified = Array.from(
                            new Set([...(currentSheet._modifiedLevelNumbers || []), r.level_number])
                          );
                          emitSheetChange({
                            ...currentSheet,
                            _draftLevels: cp,
                            _modifiedLevelNumbers: nextModified,
                          });
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border border-slate-700 rounded p-3 space-y-3 bg-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-amber-300 flex flex-wrap items-center gap-2">
              Positions &amp; Contract Exceptions
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  manualExceptions.length > 0 ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                {manualExceptions.length} Exceptions Active
              </span>
              {hasDraftOverrides && (
                <span className="rounded-full border border-cyan-400/60 bg-cyan-950/70 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                  Draft Changes — Click Save Rate Sheet to Persist
                </span>
              )}
              <HelpTip title="Contract Level Exceptions (1–30)">
                Pick any Level <strong>1–30</strong> in the <strong>Contract Level / Exception</strong> dropdown to override a role&apos;s pay tier for <em>this rate sheet only</em> without mutating global skills/positions. Works live in both unsaved parser review mode and saved rate sheet edit mode.
              </HelpTip>
            </h4>
            <p className="text-[11px] text-slate-400">
              Change any role&apos;s Level (1&ndash;30) directly below to recalculate Effective Pay immediately. Global skills/positions are never mutated unless you unlock Edit Inline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRoleFilter(roleFilter === 'exceptions' ? 'all' : 'exceptions')}
              className={`rounded border px-2.5 py-1.5 text-xs font-bold ${
                roleFilter === 'exceptions'
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-700 bg-slate-900 text-amber-300 hover:border-amber-400/50'
              }`}
            >
              Exceptions Only ({manualExceptions.length})
            </button>
            <button
              type="button"
              onClick={() => setRoleFilter(roleFilter === 'zero' ? 'all' : 'zero')}
              className={`rounded border px-2.5 py-1.5 text-xs font-bold ${
                roleFilter === 'zero'
                  ? 'border-rose-400 bg-rose-500 text-slate-950'
                  : 'border-slate-700 bg-slate-900 text-rose-300 hover:border-rose-400/50'
              }`}
            >
              $0.00 Only ({zeroRoles.length})
            </button>
            <a
              href="/admin/skills"
              className="rounded border border-cyan-500/60 bg-cyan-950/70 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900"
            >
              Edit Global Levels (/admin/skills) &rarr;
            </a>
            <div className="relative min-w-[220px]">
              <input
                value={posSearch}
                onChange={(e) => setPosSearch(e.target.value)}
                placeholder="Search role (e.g. Rigger, Steward, Loader)..."
                aria-label="Search roles and overrides"
                className={`w-full border border-slate-700 bg-slate-900 py-1.5 pl-3.5 ${posSearch ? 'pr-14' : 'pr-9'} rounded text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
              />
              <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                {posSearch && (
                  <button
                    type="button"
                    onClick={() => setPosSearch('')}
                    aria-label="Clear role search"
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
              </div>
            </div>
          </div>
        </div>

        {manualExceptions.length > 0 && (
          <div
            className={`rounded-lg border-2 p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
              ackOv
                ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
                : 'border-amber-400 bg-amber-950/80 text-amber-100'
            }`}
          >
            <div className="space-y-1">
              <div className="font-black uppercase tracking-wide text-amber-300">
                {ackOv
                  ? `Verified ${manualExceptions.length} Contract Exception${manualExceptions.length === 1 ? '' : 's'}`
                  : `Review ${manualExceptions.length} Contract Exception Level${manualExceptions.length === 1 ? '' : 's'} (Editable Below)`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {manualExceptions.map((o) => {
                  const lvlRow = rows.find((r) => Number(r.level_number) === Number(o.override_level));
                  const rateVal =
                    o.override_hourly_rate != null
                      ? Number(o.override_hourly_rate)
                      : Number(lvlRow?.base_pay_rate || 0);
                  const rateTxt = rateVal > 0 ? `$${rateVal.toFixed(2)}/hr` : '$0.00/hr';
                  return (
                    <span
                      key={o.id}
                      className="rounded bg-amber-400 px-2 py-0.5 font-bold text-slate-950"
                    >
                      {o.title}: {o.global_level != null ? `Global L${o.global_level} → ` : 'Parsed '}
                      L{o.override_level} ({rateTxt})
                    </span>
                  );
                })}
              </div>
            </div>
            {!ackOv && (
              <button
                type="button"
                onClick={() => setAckOv(true)}
                className="rounded bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300 shadow"
              >
                Confirm Exceptions
              </button>
            )}
          </div>
        )}

        {ovErr && (
          <div className="rounded border border-rose-500/50 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-200">
            {ovErr}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs bg-slate-900/70 p-2 rounded border border-slate-700/70">
          <span className="text-slate-300 font-bold">Quick Add Global Skill:</span>
          <input
            value={newPosTitle}
            onChange={(e) => setNewPosTitle(e.target.value)}
            placeholder="Role name (e.g. SFX)..."
            className="border border-slate-700 bg-slate-800 px-2 py-1 rounded text-white flex-1 min-w-[160px]"
          />
          <select
            value={newPosLvl}
            onChange={(e) => setNewPosLvl(Number(e.target.value))}
            className="border border-slate-700 bg-slate-800 px-2 py-1 rounded text-white [color-scheme:dark]"
          >
            {levelOptionLabels.map((opt) => (
              <option key={opt.level} value={opt.level}>
                Default {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={saving || !newPosTitle.trim()}
            onClick={createPosition}
            className="bg-cyan-600 text-white px-3 py-1 rounded font-bold hover:bg-cyan-500 disabled:opacity-50"
          >
            + Add Role
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto border border-slate-700 rounded">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 sticky top-0 z-10">
              <tr>
                <th className="p-2">Position / Role</th>
                <th className="p-2 w-40">
                  Global Default{' '}
                  <button
                    type="button"
                    onClick={() => setUnlockGlobal((v) => !v)}
                    className="ml-1 rounded bg-cyan-500/20 border border-cyan-400/50 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/30"
                  >
                    {unlockGlobal ? 'Lock' : 'Edit Inline'}
                  </button>
                </th>
                <th className="p-2 w-72">This Contract Level / Exception (1&ndash;30)</th>
                <th className="p-2 w-40">Effective Pay</th>
                <th className="p-2 w-24 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900/40">
              {visiblePositions.map((p, pIdx) => {
                const pay = effectivePayByRowId.get(String(p.id)) || {
                  override: null,
                  effectiveLevel: clampPayLevel(p.level_number ?? 1),
                  hourlyRate: 0,
                  showCallRate: 0,
                  isManualOverride: false,
                };
                const isOv = pay.isManualOverride;
                const globalLvl = clampPayLevel(p.level_number ?? 1);
                const selectVal = p._isDraftOnly
                  ? String(pay.effectiveLevel)
                  : isOv
                    ? String(pay.effectiveLevel)
                    : 'default';

                return (
                  <tr
                    key={p.id}
                    style={
                      isOv
                        ? { backgroundColor: 'rgba(249, 115, 22, 0.22)', borderLeft: '4px solid #fb923c' }
                        : undefined
                    }
                    className={isOv ? 'font-bold text-orange-100' : ''}
                  >
                    <td className={isOv ? 'p-2 font-black tracking-wide text-orange-200' : 'p-2 font-medium text-slate-100'}>
                      <span>{p.position_title}</span>
                      {p._isDraftOnly && (
                        <span className="ml-1.5 rounded border border-cyan-400/50 bg-cyan-950/70 px-1.5 py-0.5 text-[9px] font-bold uppercase text-cyan-200">
                          Parsed Draft
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      {p._isDraftOnly ? (
                        <span className="text-[11px] italic text-slate-400">New / Draft Role</span>
                      ) : (
                        <select
                          {...gridCellProps('rs-pos', pIdx, 0)}
                          disabled={!unlockGlobal}
                          value={globalLvl}
                          onChange={(e) => updateGlobalPositionLevel(Number(p.id), Number(e.target.value))}
                          className="border border-slate-700 bg-slate-800 px-2 py-0.5 rounded text-cyan-300 font-semibold disabled:opacity-60 [color-scheme:dark]"
                        >
                          {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              Level {n}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="p-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isOv && (
                          <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950 shadow">
                            {parsedOverrideKeySet.has(normalizeRoleKey(p.position_title))
                              ? 'PARSED OVERRIDE'
                              : 'OVERRIDE'}
                          </span>
                        )}
                        {pay.override?.override_hourly_rate != null && (
                          <span className="rounded border border-emerald-400/70 bg-emerald-950/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                            Custom ${Number(pay.override.override_hourly_rate).toFixed(2)}/hr
                          </span>
                        )}
                        <select
                          {...gridCellProps('rs-pos', pIdx, 1)}
                          aria-label={`Contract level for ${p.position_title}`}
                          value={selectVal}
                          onChange={(e) => handleRowLevelChange(p, e.target.value)}
                          className={`rounded border px-2 py-1 text-xs font-semibold [color-scheme:dark] focus:border-cyan-400 focus:outline-none ${
                            isOv
                              ? 'border-amber-400 bg-amber-950/90 text-amber-100'
                              : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/60'
                          }`}
                        >
                          {!p._isDraftOnly && (
                            <option value="default">
                              Default ({formatLevelOptionLabel(globalLvl, rows)})
                            </option>
                          )}
                          {levelOptionLabels.map((opt) => (
                            <option key={opt.level} value={String(opt.level)}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="p-2 font-mono text-[11px]">
                      {pay.hourlyRate === 0 && pay.showCallRate === 0 ? (
                        <span className="rounded bg-rose-950 border border-rose-500/60 px-1.5 py-0.5 font-bold text-rose-300">
                          $0.00 (Set L{pay.effectiveLevel})
                        </span>
                      ) : (
                        <span className="text-emerald-300 font-bold">
                          ${pay.hourlyRate.toFixed(2)}/hr
                          {pay.showCallRate > 0 ? ` · Show $${pay.showCallRate.toFixed(2)}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-right">
                      {isOv ? (
                        <button
                          type="button"
                          onClick={() => handleClearException(p)}
                          {...gridCellProps('rs-pos', pIdx, 2)}
                          className="text-rose-400 hover:underline font-semibold"
                        >
                          Reset
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">Default</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
