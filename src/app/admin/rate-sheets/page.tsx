'use client';

import AdminSubNav from '@/components/AdminSubNav';
import { appConfirm, appToast } from '@/components/AppDialogHost';
import { CloneAnnualColaModal, type CloneAnnualOptions } from '@/components/CloneAnnualColaModal';
import { CoverSheetDefaultsPanel } from '@/components/CoverSheetDefaultsPanel';
import { HelpBubble } from '@/components/HelpBubble';
import { CbaExpiryBadge, resolveCbaAlertDays } from '@/components/CbaExpiryBadge';
import { BaExpirationAlertBanner } from '@/components/BaExpirationAlertBanner';
import { PrintableRateSheet } from '@/components/print/PrintableRateSheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import RateSheetBuilderForm, {
  type RateSheetFormActionsHandle,
  type RateSheetSaveMode,
} from '@/components/RateSheetBuilderForm';
import {
  RateSheetAiImportBar,
  type LevelRateInput,
  type RateSheetDraft,
} from '@/components/RateSheetAiImportBar';
import RateSheetLevelBoard from '@/components/RateSheetLevelBoard';
import { RateSheetScheduledColaBar } from '@/components/RateSheetScheduledColaBar';
import { AlertTriangle, CalendarClock, CheckCircle2, ExternalLink, FileSpreadsheet, FileText, Printer, Search, X } from 'lucide-react';
import {
  buildDraftFromCbaGeneration,
  consumePendingCbaRateSheetDraft,
  type GeneratedRateSheetFromCbaData,
} from '@/lib/cbaRateSheetDraft';
import { getContractPdfHref, getRateSheetPdfHref } from '@/lib/contractPdfStorage';
import {
  PRINT_TEMPLATE_STYLE_OPTIONS,
  normalizePrintTemplateStyle,
  type OrgReportTemplateSource,
  type PrintTemplateStyle,
} from '@/lib/reportTemplates';
import type { EmployerCandidate } from '@/lib/employerMatch';
import { applyColaBump } from '@/lib/payrollMath';
import {
  countHiddenRateSheetMatches,
  filterAndSortRateSheets,
  isRateSheetExpired,
} from '@/lib/rateSheetFilter';
import type { DraftOverrideItem } from '@/lib/rateSheetOverrides';
import type { TableRow } from '@/lib/supabase';
import { findScheduledColaForRateSheet, type AnnualWageIncrease } from '@/lib/masterContracts';

type EmployerRow = TableRow<'employers'> & {
  name?: string | null;
  company?: string | null;
  company_name?: string | null;
};

type RateSheetRow = TableRow<'contracts'> & {
  _draftLevels?: LevelRateInput[];
  _draftMappings?: DraftOverrideItem[];
  _isDefaultDates?: boolean;
  _seededFromParentCbaId?: string | null;
  _seededFieldKeys?: string[];
  _seededRuleKeys?: string[];
  _explicitRuleKeys?: string[];
  _matchedParentCbaTitle?: string | null;
  _autoMatchedParentCba?: boolean;
  _preColaLevels?: LevelRateInput[] | null;
  _appliedScheduledColaPct?: number | null;
};

type DraftRateSheet = RateSheetDraft & {
  id: string | null;
  contract_name: string;
  last_cola_pct?: number | null;
  _draftLevels?: LevelRateInput[];
  _draftMappings?: DraftOverrideItem[];
};

interface MasterContractSummary {
  id: string;
  title: string;
  employer_id: string | null;
  contract_start_date: string | null;
  contract_end_date: string | null;
  default_rules_json: Record<string, unknown> | null;
  annual_increases_json: AnnualWageIncrease[] | null;
  pdf_storage_path: string | null;
  pdf_file_name: string | null;
  is_test: boolean;
}

type LevelRateRow = TableRow<'contract_level_rates'> & {
  id?: string | null;
  created_at?: string | null;
};

type PositionOverrideRow = TableRow<'rate_sheet_position_overrides'> & {
  created_at?: string | null;
  contract_id?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

function daysLeft(d?: string | null) {
  if (!d) return null;
  const t = new Date(d + 'T00:00:00');
  if (isNaN(t.getTime())) return null;
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  return Math.round((t.getTime() - n.getTime()) / 86400000);
}

export default function AdminRateSheetsPage() {
  const [contracts, setContracts] = useState<RateSheetRow[]>([]);
  const [masterContracts, setMasterContracts] = useState<MasterContractSummary[]>([]);
  const [employers, setEmployers] = useState<EmployerRow[]>([]);
  const [positions, setPositions] = useState<TableRow<'positions'>[]>([]);
  const [levels, setLevels] = useState<LevelRateRow[]>([]);
  const [overrides, setOverrides] = useState<PositionOverrideRow[]>([]);
  const [orgSettings, setOrgSettings] = useState<TableRow<'org_settings'> | null>(null);
  const [globalSettings, setGlobalSettings] = useState<TableRow<'admin_global_settings'> | null>(null);
  const [editingId, setEditingId] = useState<string>('');
  const [draftSheet, setDraftSheet] = useState<DraftRateSheet | null>(null);
  const [generatedCbaMeta, setGeneratedCbaMeta] = useState<GeneratedRateSheetFromCbaData | null>(null);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [formSavingMode, setFormSavingMode] = useState<RateSheetSaveMode | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const formActionsRef = useRef<RateSheetFormActionsHandle | null>(null);
  const savedBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cloneTarget, setCloneTarget] = useState<RateSheetRow | null>(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printPreviewStyle, setPrintPreviewStyle] = useState<PrintTemplateStyle>('level_schedule');
  const [showExpiredSheets, setShowExpiredSheets] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [showRenewalRadar, setShowRenewalRadar] = useState(false);
  const [showExpiredRadar, setShowExpiredRadar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadData = async () => {
    setErrMsg(null);
    const [empRes, ctrRes, mcRes, posRes, lvlRes, ovrRes, orgRes, gsRes] = await Promise.all([
      supabase.from('employers').select('*'),
      supabase.from('contracts').select('*').order('contract_name'),
      supabase.from('master_contracts').select('id, title, employer_id, contract_start_date, contract_end_date, default_rules_json, annual_increases_json, pdf_storage_path, pdf_file_name, is_test').order('title'),
      supabase.from('positions').select('*').order('position_title'),
      supabase.from('contract_level_rates').select('*').order('level_number'),
      supabase.from('rate_sheet_position_overrides').select('*'),
      supabase.from('org_settings').select('*').limit(1).maybeSingle(),
      supabase.from('admin_global_settings').select('*').limit(1).maybeSingle(),
    ]);
    if (empRes.error) setErrMsg(empRes.error.message);
    if (ctrRes.error) setErrMsg(ctrRes.error.message);
    if (ovrRes.error) setErrMsg('Overrides error: ' + ovrRes.error.message);
    const sortedEmp = (empRes.data || []).sort((a, b) =>
      String(a.legal_name || a.name || a.company || '').localeCompare(
        String(b.legal_name || b.name || b.company || '')
      )
    );
    setEmployers(sortedEmp);
    setContracts(ctrRes.data || []);
    setMasterContracts(mcRes.data || []);
    setPositions(posRes.data || []);
    setLevels(lvlRes.data || []);
    setOverrides(ovrRes.data || []);
    setOrgSettings(orgRes.data || null);
    setGlobalSettings(gsRes.data || null);
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void loadData();
      const pendingCbaDraft = consumePendingCbaRateSheetDraft();
      if (pendingCbaDraft) {
        const today = new Date().toISOString().slice(0, 10);
        const nextYr = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
        const baseDraft: DraftRateSheet = {
          id: null,
          contract_name: '',
          employer_id: '',
          is_active: true,
          contract_start_date: today,
          contract_end_date: nextYr,
          rules_json: {},
          parsing_rules: {},
          custom_benefits: [],
          _draftLevels: [],
          _draftMappings: [],
          _isDefaultDates: true,
          _preColaLevels: null,
          _appliedScheduledColaPct: null,
        };
        const built = buildDraftFromCbaGeneration(pendingCbaDraft, baseDraft);
        setErrMsg(null);
        setPendingPdfFile(null);
        setEditingId('');
        setDraftSheet(built);
        setGeneratedCbaMeta(pendingCbaDraft);
        setHasUnsavedChanges(true);
        if (typeof window !== 'undefined' && window.location.search.includes('fromCba=')) {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('fromCba');
          window.history.replaceState({}, '', nextUrl.pathname + nextUrl.search + nextUrl.hash);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || contracts.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const cloneId = params.get('clone');
    if (cloneId) {
      const target = contracts.find((c) => String(c.id) === String(cloneId));
      if (target) {
        setCloneTarget(target);
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('clone');
        window.history.replaceState({}, '', nextUrl.pathname + nextUrl.search + nextUrl.hash);
      }
    }
  }, [contracts]);

  const alertDays = Math.max(1, Number(orgSettings?.rate_sheet_expiry_alert_days ?? 90));

  const buildEmptyDraft = (): DraftRateSheet => {
    const today = new Date().toISOString().slice(0, 10);
    const nextYr = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    return {
      id: null,
      contract_name: '',
      employer_id: '',
      is_active: true,
      contract_start_date: today,
      contract_end_date: nextYr,
      rules_json: {},
      parsing_rules: {},
      custom_benefits: Array.isArray(orgSettings?.default_custom_benefits)
        ? orgSettings.default_custom_benefits
        : [],
      _draftLevels: [],
      _draftMappings: [],
      _isDefaultDates: true,
      _preColaLevels: null,
      _appliedScheduledColaPct: null,
    };
  };

  const flashSavedBanner = (text: string) => {
    setSavedBanner(text);
    if (savedBannerTimerRef.current) clearTimeout(savedBannerTimerRef.current);
    savedBannerTimerRef.current = setTimeout(() => {
      setSavedBanner(null);
      savedBannerTimerRef.current = null;
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (savedBannerTimerRef.current) clearTimeout(savedBannerTimerRef.current);
    };
  }, []);

  const resetEditorState = () => {
    setDraftSheet(null);
    setGeneratedCbaMeta(null);
    setPendingPdfFile(null);
    setEditingId('');
    setHasUnsavedChanges(false);
    setPrintPreviewOpen(false);
  };

  const handleRequestCloseEditor = async (options?: { skipConfirm?: boolean }): Promise<boolean> => {
    if (!options?.skipConfirm && (hasUnsavedChanges || Boolean(pendingPdfFile))) {
      const discard = await appConfirm(
        'You have unsaved edits on this Rate Sheet. Close and discard unsaved changes?'
      );
      if (!discard) return false;
    }
    const hadDirtyExisting = Boolean(editingId && hasUnsavedChanges);
    resetEditorState();
    if (hadDirtyExisting) {
      void loadData();
    }
    return true;
  };

  const handleSelectExistingSheet = async (nextId: string) => {
    if (String(nextId) === String(editingId) && !draftSheet) return;
    if (hasUnsavedChanges || Boolean(pendingPdfFile)) {
      const discard = await appConfirm(
        'You have unsaved edits on this Rate Sheet. Switch and discard unsaved changes?'
      );
      if (!discard) return;
    }
    const hadDirtyExisting = Boolean(editingId && hasUnsavedChanges);
    setDraftSheet(null);
    setGeneratedCbaMeta(null);
    setPendingPdfFile(null);
    setHasUnsavedChanges(false);
    setEditingId(nextId);
    if (hadDirtyExisting) {
      void loadData();
    }
  };

  const createRateSheet = async () => {
    if (hasUnsavedChanges || Boolean(pendingPdfFile)) {
      const discard = await appConfirm(
        'You have unsaved edits on this Rate Sheet. Start a new Rate Sheet and discard unsaved changes?'
      );
      if (!discard) return;
    }
    setErrMsg(null);
    setSavedBanner(null);
    setPendingPdfFile(null);
    setGeneratedCbaMeta(null);
    setEditingId('');
    setDraftSheet(buildEmptyDraft());
    setHasUnsavedChanges(false);
  };

  const executeCloneAnnual = async (src: RateSheetRow, opts: CloneAnnualOptions) => {
    setBusyId(String(src.id));
    setErrMsg(null);
    const base: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src)) {
      if (k === 'id' || k === 'created_at' || k === 'pdf_storage_path' || k === 'pdf_file_name' || k.startsWith('_')) continue;
      base[k] = v;
    }
    const { data: nextCtr, error } = await supabase
      .from('contracts')
      .insert({
        ...base,
        contract_name: opts.contractName,
        contract_start_date: opts.startDate || src.contract_start_date,
        contract_end_date: opts.endDate || src.contract_end_date,
        last_cola_pct: opts.colaPct || null,
        is_active: true,
      })
      .select()
      .single();

    if (error) {
      setErrMsg(error.message);
      setBusyId(null);
      return;
    }

    if (nextCtr) {
      if (Array.isArray(opts.levelRates) && opts.levelRates.length > 0) {
        await supabase.from('contract_level_rates').insert(
          opts.levelRates.map((r) => ({
            contract_id: nextCtr.id,
            level_number: Number(r.level_number),
            level_name: String(r.level_name || `Level ${r.level_number}`),
            base_pay_rate: Number(r.base_pay_rate || 0),
            show_call_rate: Number(r.show_call_rate || 0),
          }))
        );
      } else {
        const srcRates = levels.filter((r) => String(r.contract_id) === String(src.id));
        if (srcRates.length) {
          await supabase.from('contract_level_rates').insert(
            srcRates.map((row: LevelRateRow) => {
              const r: Record<string, unknown> = { ...row };
              delete r.id;
              delete r.created_at;
              return {
                ...r,
                contract_id: nextCtr.id,
                base_pay_rate: applyColaBump(Number(row.base_pay_rate || 0), opts.colaPct),
                show_call_rate: opts.applyToShowCalls
                  ? applyColaBump(Number(row.show_call_rate || 0), opts.colaPct)
                  : Number(row.show_call_rate || 0),
              };
            })
          );
        }
      }

      const srcOvr = overrides.filter(
        (o) => String(o.rate_sheet_id || o.contract_id) === String(src.id)
      );
      if (srcOvr.length) {
        await supabase.from('rate_sheet_position_overrides').insert(
          srcOvr.map((row: PositionOverrideRow) => {
            const o: Record<string, unknown> = { ...row };
            delete o.id;
            delete o.created_at;
            delete o.contract_id;
            return {
              ...o,
              rate_sheet_id: nextCtr.id,
              override_hourly_rate:
                row.override_hourly_rate != null && opts.applyToPositionOverrides
                  ? applyColaBump(Number(row.override_hourly_rate), opts.colaPct)
                  : row.override_hourly_rate,
            };
          })
        );
      }

      if (opts.deactivateSource) {
        await supabase.from('contracts').update({ is_active: false }).eq('id', src.id);
      }
      setEditingId(String(nextCtr.id));
    }

    setCloneTarget(null);
    await loadData();
    setBusyId(null);
  };

  const empMap = useMemo(
    () =>
      new Map(
        employers.map((e) => [
          String(e.id),
          String(e.legal_name || e.company_name || e.name || e.company || ''),
        ])
      ),
    [employers]
  );

  const empSearchMap = useMemo(
    () =>
      new Map(
        employers.map((e) => [
          String(e.id),
          Array.from(
            new Set(
              [e.legal_name, e.company_name, e.name, e.company]
                .map((v) => String(v || '').trim())
                .filter(Boolean)
            )
          ).join(' '),
        ])
      ),
    [employers]
  );

  const cbaTitleMap = useMemo(
    () => new Map(masterContracts.map((mc) => [String(mc.id), String(mc.title || '')])),
    [masterContracts]
  );

  const cbaEmployerNameMap = useMemo(
    () =>
      new Map(
        masterContracts.map((mc) => [
          String(mc.id),
          mc.employer_id ? empSearchMap.get(String(mc.employer_id)) || '' : '',
        ])
      ),
    [masterContracts, empSearchMap]
  );

  const rateStringsBySheetId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of levels) {
      const key = String(r.contract_id || '');
      if (!key) continue;
      const arr = map.get(key) || [];
      if (r.base_pay_rate != null && Number(r.base_pay_rate) > 0) {
        arr.push(String(r.base_pay_rate));
      }
      if (r.show_call_rate != null && Number(r.show_call_rate) > 0) {
        arr.push(String(r.show_call_rate));
      }
      map.set(key, arr);
    }
    return map;
  }, [levels]);

  const { upcomingExpiringSheets, expiredActiveSheets } = useMemo(() => {
    const activeNonTest = contracts
      .filter(
        (c) =>
          c.is_active !== false &&
          c.contract_end_date &&
          !/^zz/i.test(String(c.contract_name || '').trim())
      )
      .map((c) => ({ sheet: c, days: daysLeft(c.contract_end_date) }))
      .filter((x): x is { sheet: RateSheetRow; days: number } => x.days !== null);

    const upcoming = activeNonTest
      .filter((x) => x.days >= 0 && x.days <= alertDays)
      .sort((a, b) => a.days - b.days);

    const expired = activeNonTest
      .filter((x) => x.days < 0)
      .sort((a, b) => b.days - a.days);

    return { upcomingExpiringSheets: upcoming, expiredActiveSheets: expired };
  }, [contracts, alertDays]);

  const radarSheets = showExpiredRadar
    ? [...upcomingExpiringSheets, ...expiredActiveSheets]
    : upcomingExpiringSheets;

  const expiredCount = useMemo(
    () => contracts.filter((c) => isRateSheetExpired(c.contract_end_date)).length,
    [contracts]
  );

  const inactiveCount = useMemo(
    () => contracts.filter((c) => c.is_active === false).length,
    [contracts]
  );

  const inactiveOrExpiredCount = useMemo(
    () =>
      contracts.filter(
        (c) => c.is_active === false || isRateSheetExpired(c.contract_end_date)
      ).length,
    [contracts]
  );

  const includeInactiveAndExpired = showInactive && showExpiredSheets;

  const filtered = useMemo(
    () =>
      filterAndSortRateSheets(contracts, {
        query: searchQuery,
        showExpired: showExpiredSheets,
        showInactive,
        selectedId: editingId || null,
        employerNames: empSearchMap,
        parentCbaTitles: cbaTitleMap,
        parentCbaEmployerNames: cbaEmployerNameMap,
        rateStringsBySheetId,
      }),
    [
      contracts,
      searchQuery,
      showExpiredSheets,
      showInactive,
      editingId,
      empSearchMap,
      cbaTitleMap,
      cbaEmployerNameMap,
      rateStringsBySheetId,
    ]
  );

  const hiddenMatches = useMemo(
    () =>
      countHiddenRateSheetMatches(contracts, {
        query: searchQuery,
        showExpired: showExpiredSheets,
        showInactive,
        selectedId: editingId || null,
        employerNames: empSearchMap,
        parentCbaTitles: cbaTitleMap,
        parentCbaEmployerNames: cbaEmployerNameMap,
        rateStringsBySheetId,
      }),
    [
      contracts,
      searchQuery,
      showExpiredSheets,
      showInactive,
      editingId,
      empSearchMap,
      cbaTitleMap,
      cbaEmployerNameMap,
      rateStringsBySheetId,
    ]
  );

  const editingSheet = draftSheet || contracts.find((c) => String(c.id) === String(editingId));

  const editingParentCba = editingSheet?.parent_contract_id
    ? masterContracts.find((mc) => String(mc.id) === String(editingSheet.parent_contract_id)) || null
    : null;

  const editingScheduledCola = editingSheet
    ? findScheduledColaForRateSheet(editingParentCba, {
        contract_start_date: editingSheet.contract_start_date,
        contract_end_date: editingSheet.contract_end_date,
        contract_name: editingSheet.contract_name,
      })
    : null;

  const editingActiveLevels: LevelRateInput[] = editingSheet
    ? Array.isArray(editingSheet._draftLevels) && editingSheet._draftLevels.length > 0
      ? editingSheet._draftLevels
      : editingSheet.id
        ? levels.filter((l) => String(l.contract_id) === String(editingSheet.id))
        : []
    : [];

  const editingHasPricedLevels = editingActiveLevels.some(
    (l) => Number(l.base_pay_rate || 0) > 0 || Number(l.show_call_rate || 0) > 0
  );

  const updateEditingSheet = (next: RateSheetDraft) => {
    if (!next) return;
    setHasUnsavedChanges(true);
    if (!next.id) {
      setDraftSheet({ ...next, id: null, contract_name: String(next.contract_name || '') });
    } else {
      setContracts((prev) =>
        prev.map((c) => (String(c.id) === String(next.id) ? ({ ...c, ...next } as RateSheetRow) : c))
      );
    }
  };

  const buildFull30LevelSnapshot = (source: LevelRateInput[], contractId: string | null): LevelRateInput[] => {
    const byLvl = new Map<number, LevelRateInput>();
    for (const row of source) {
      const n = Number(row.level_number);
      if (Number.isFinite(n) && n >= 1 && n <= 30) byLvl.set(n, row);
    }
    return Array.from({ length: 30 }, (_, idx) => {
      const n = idx + 1;
      const found = byLvl.get(n);
      return {
        id: found?.id ?? null,
        contract_id: contractId,
        level_number: n,
        label: found?.label || found?.level_name || `Level ${n}`,
        level_name: found?.level_name || found?.label || `Level ${n}`,
        base_pay_rate: Number(found?.base_pay_rate ?? 0),
        show_call_rate: Number(found?.show_call_rate ?? 0),
      };
    });
  };

  const applyScheduledColaToEditingSheet = (colaPct: number, applyToShowCalls: boolean) => {
    if (!editingSheet) return;
    const sheetIdStr = editingSheet.id ? String(editingSheet.id) : null;
    const baselineLevels =
      Array.isArray(editingSheet._preColaLevels) && editingSheet._preColaLevels.length > 0
        ? editingSheet._preColaLevels
        : buildFull30LevelSnapshot(editingActiveLevels, sheetIdStr);

    const bumpedLevels: LevelRateInput[] = baselineLevels.map((row) => ({
      ...row,
      base_pay_rate: applyColaBump(Number(row.base_pay_rate || 0), colaPct),
      show_call_rate: applyToShowCalls
        ? applyColaBump(Number(row.show_call_rate || 0), colaPct)
        : Number(row.show_call_rate || 0),
    }));

    updateEditingSheet({
      ...(editingSheet as RateSheetDraft),
      last_cola_pct: colaPct,
      _preColaLevels: baselineLevels,
      _draftLevels: bumpedLevels,
      _appliedScheduledColaPct: colaPct,
    });
  };

  const undoScheduledColaOnEditingSheet = () => {
    if (!editingSheet || !Array.isArray(editingSheet._preColaLevels)) return;
    updateEditingSheet({
      ...(editingSheet as RateSheetDraft),
      last_cola_pct: null,
      _draftLevels: editingSheet._preColaLevels,
      _preColaLevels: null,
      _appliedScheduledColaPct: null,
    });
  };

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-4 text-slate-100">
      <AdminSubNav />

      {/* Business Agent Expiration Alert Banner */}
      <BaExpirationAlertBanner
        masterContracts={masterContracts}
        rateSheets={contracts}
        employers={employers}
        onCloneRateSheet={(sheet) => setCloneTarget(sheet as RateSheetRow)}
      />

      {/* Main Header + Compact Renewal Radar Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-white">Rate Sheets &amp; Wage Schedules</h1>
            <HelpBubble
              title="Rate Sheets (Layer 2)"
              align="left"
              text="Annual employer wage schedules linked to your Master CBAs. Upload a PDF/photo to parse Pay Levels 1–30 automatically, preview matched Master CBA COLA raises, and manage overtime/fringe rules."
            />
            {(upcomingExpiringSheets.length > 0 || expiredActiveSheets.length > 0) && (
              <button
                type="button"
                onClick={() => setShowRenewalRadar((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-rose-400 transition hover:border-pink-400 hover:text-pink-300"
              >
                <CalendarClock className="h-3.5 w-3.5 text-pink-400" />
                <span>
                  {showRenewalRadar ? 'Hide' : 'Show'} Expiring Rate Sheets (
                  <span className="text-pink-300">{upcomingExpiringSheets.length}</span>)
                </span>
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Drop a new Rate Sheet PDF below or search and pick any existing Rate Sheet to edit Levels 1&ndash;30 wages, CBA COLA raises, and work rules.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void createRateSheet()}
          disabled={busyId === 'new'}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-extrabold text-xs hover:bg-emerald-400 shadow-md shadow-emerald-500/20"
        >
          + New Rate Sheet
        </button>
      </div>

      {/* Collapsible Renewal Radar Panel */}
      {showRenewalRadar && (upcomingExpiringSheets.length > 0 || expiredActiveSheets.length > 0) && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-extrabold text-rose-400">
              <CalendarClock className="h-4 w-4 text-pink-400" />
              <span>
                Rate Sheet Renewal Radar &mdash;{' '}
                <span className="text-pink-300">{upcomingExpiringSheets.length}</span> expiring within {alertDays} days
              </span>
              <HelpBubble
                title="Rate Sheet Renewal Radar"
                align="left"
                text="Lists active Rate Sheets approaching expiration, sorted soonest-first. Click any Rate Sheet to open it or click Clone + COLA to roll rates forward for the new contract year."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {expiredActiveSheets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowExpiredRadar((v) => !v)}
                  className="text-[11px] font-bold text-pink-300 hover:text-pink-200 underline underline-offset-2"
                >
                  {showExpiredRadar
                    ? `Hide Expired (${expiredActiveSheets.length})`
                    : `Show Expired (${expiredActiveSheets.length})`}
                </button>
              )}
              <span className="text-[11px] text-slate-400">
                Alert window: {alertDays}d (Admin Rules)
              </span>
            </div>
          </div>
          {radarSheets.length > 0 ? (
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
              {radarSheets.map(({ sheet, days }) => (
                <div
                  key={sheet.id}
                  className="flex items-center gap-2 rounded-lg border border-rose-500/50 bg-slate-950 px-2.5 py-1.5 hover:border-pink-400"
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectExistingSheet(String(sheet.id))}
                    className="font-bold text-pink-300 hover:text-pink-200 hover:underline"
                  >
                    {sheet.contract_name}
                  </button>
                  <span className="font-mono text-[11px] font-extrabold text-rose-400">
                    {days < 0
                      ? `Expired ${Math.abs(days)}d ago`
                      : days === 0
                        ? 'Expires today'
                        : `in ${days}d`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCloneTarget(sheet)}
                    className="rounded bg-cyan-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-cyan-300"
                  >
                    Clone + COLA
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              No active Rate Sheets expire within the next {alertDays} days.
            </p>
          )}
        </div>
      )}

      {/* Report & Cover Sheet Defaults Panel */}
      <CoverSheetDefaultsPanel orgSettings={orgSettings} onSaved={() => void loadData()} />

      {/* 1. Top Upload & Parse Rate Sheet Card (Auto-starts a new draft on file drop) */}
      <RateSheetAiImportBar
        sheet={draftSheet || null}
        createBaseDraft={buildEmptyDraft}
        positions={positions}
        employers={employers}
        masterContracts={masterContracts}
        onPdfPicked={(f) => {
          setPendingPdfFile(f);
          setHasUnsavedChanges(true);
        }}
        onApply={(next) => {
          setErrMsg(null);
          setSavedBanner(null);
          setGeneratedCbaMeta(null);
          setHasUnsavedChanges(true);
          if (!next.id) {
            setEditingId('');
            setDraftSheet({
              ...next,
              id: null,
              contract_name: String(next.contract_name || ''),
            });
          } else {
            updateEditingSheet(next);
          }
        }}
      />

      {/* 2. Find & Select Rate Sheet (Fuzzy Search + Full-Width Pull-Down + Show Expired) */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-200">
            <span>Find &amp; Open Rate Sheet ({filtered.length} of {contracts.length})</span>
            <HelpBubble
              title="Search & Select Rate Sheet"
              align="left"
              text="Type any venue, employer, Master CBA name, year, PDF filename, or hourly dollar rate (e.g., '46.50') to filter immediately, or pick directly from the A–Z pull-down."
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showExpiredSheets}
                onChange={(e) => setShowExpiredSheets(e.target.checked)}
                className="accent-rose-400"
              />
              <span>Show Expired ({expiredCount})</span>
              <HelpBubble
                title="Show Expired Rate Sheets"
                align="right"
                text="Expired Rate Sheets are hidden by default to keep the selector clean. Check this box to view or clone prior-year expired sheets."
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Show Inactive ({inactiveCount})</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="md:col-span-5 relative flex items-center">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by rate sheet, employer, or year..."
              aria-label="Search rate sheets"
              className={`w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-3.5 ${searchQuery ? 'pr-14' : 'pr-9'} text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear rate sheet search"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
            </div>
          </div>

          <div className="md:col-span-2 flex items-center">
            <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-500/60 hover:text-white">
              <input
                type="checkbox"
                checked={includeInactiveAndExpired}
                onChange={(e) => {
                  const next = e.target.checked;
                  setShowInactive(next);
                  setShowExpiredSheets(next);
                }}
                className="accent-cyan-400"
              />
              <span className="truncate">
                Include Inactive / Expired
                {inactiveOrExpiredCount > 0 ? ` (${inactiveOrExpiredCount})` : ''}
              </span>
            </label>
          </div>

          <div className={editingSheet && editingSheet.id ? 'md:col-span-3' : 'md:col-span-5'}>
            <select
              aria-label="Select Rate Sheet"
              value={editingId}
              onChange={(e) => void handleSelectExistingSheet(e.target.value)}
              className="w-full rounded-lg border border-cyan-500/60 bg-slate-900 px-3 py-2 text-xs font-semibold text-cyan-200 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            >
              <option value="">-- Select Rate Sheet ({filtered.length} matching) --</option>
              {filtered.map((c) => {
                const emp = empMap.get(String(c.employer_id || '')) || 'Unassigned';
                const dl = daysLeft(c.contract_end_date);
                const termLabel =
                  c.contract_start_date || c.contract_end_date
                    ? ` (${c.contract_start_date || '?'} → ${c.contract_end_date || '?'})`
                    : '';
                return (
                  <option key={c.id} value={String(c.id)}>
                    {c.contract_name} — {emp}
                    {termLabel}
                    {c.is_active === false
                      ? ' (Inactive)'
                      : dl !== null && dl <= alertDays
                        ? dl < 0
                          ? ' [EXPIRED]'
                          : ` [Exp in ${dl}d]`
                        : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {editingSheet && editingSheet.id && (
            <div className="md:col-span-2 flex items-center gap-1 justify-end">
              <button
                type="button"
                onClick={() => setCloneTarget(editingSheet as RateSheetRow)}
                disabled={busyId === String(editingSheet.id)}
                className="w-full px-3 py-2 rounded-lg bg-cyan-400 text-slate-950 font-extrabold text-xs hover:bg-cyan-300 shadow-md shadow-cyan-500/20"
              >
                Clone + COLA
              </button>
              <HelpBubble
                title="Clone Annual (+ COLA)"
                align="right"
                text="Duplicates this Rate Sheet onto next year's dates and automatically pulls the matching COLA % raise from its linked Master CBA so you can preview and adjust Level 1–30 wages before saving."
              />
            </div>
          )}
        </div>

        {/* Search-Driven Compact Matching List */}
        {searchQuery.trim() && (
          <div className="rounded-lg border border-slate-700/80 bg-slate-950/90 divide-y divide-slate-800 max-h-64 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs text-amber-300">
                <span>
                  {hiddenMatches.totalHiddenCount > 0 ? (
                    <>
                      {hiddenMatches.totalHiddenCount}{' '}
                      {hiddenMatches.hiddenInactiveCount > 0 && hiddenMatches.hiddenExpiredCount > 0
                        ? 'inactive / expired'
                        : hiddenMatches.hiddenInactiveCount > 0
                          ? 'inactive'
                          : 'expired'}{' '}
                      rate sheet{hiddenMatches.totalHiddenCount === 1 ? ' matches' : 's match'}{' '}
                      &ldquo;{searchQuery.trim()}&rdquo;.
                    </>
                  ) : (
                    <>No Rate Sheets matched &ldquo;{searchQuery.trim()}&rdquo;.</>
                  )}
                </span>
                {hiddenMatches.totalHiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (hiddenMatches.hiddenInactiveCount > 0) setShowInactive(true);
                      if (hiddenMatches.hiddenExpiredCount > 0) setShowExpiredSheets(true);
                    }}
                    className="rounded border border-cyan-400/70 bg-cyan-950/80 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950"
                  >
                    {hiddenMatches.hiddenInactiveCount > 0 && hiddenMatches.hiddenExpiredCount > 0
                      ? 'Show Inactive & Expired'
                      : hiddenMatches.hiddenInactiveCount > 0
                        ? 'Show Inactive'
                        : 'Show Expired'}
                  </button>
                )}
              </div>
            ) : (
              <>
                {filtered.slice(0, 25).map((rs) => {
                  const emp = empMap.get(String(rs.employer_id || '')) || 'Unassigned';
                  const expired = isRateSheetExpired(rs.contract_end_date);
                  const inactive = rs.is_active === false;
                  return (
                    <div
                      key={rs.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void handleSelectExistingSheet(String(rs.id));
                          setSearchQuery('');
                        }}
                        className="min-w-0 flex-1 text-left flex flex-wrap items-center gap-2"
                      >
                        <span className="font-bold text-cyan-200 hover:underline">
                          {rs.contract_name}
                        </span>
                        <span className="text-slate-400">&mdash; {emp}</span>
                        {(rs.contract_start_date || rs.contract_end_date) && (
                          <span className="font-mono text-[10px] text-slate-400">
                            {rs.contract_start_date || '?'} &rarr; {rs.contract_end_date || '?'}
                          </span>
                        )}
                        {inactive && (
                          <span className="rounded bg-slate-800 border border-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                            INACTIVE
                          </span>
                        )}
                        {expired && (
                          <span className="rounded bg-rose-950 border border-rose-500/60 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                            EXPIRED
                          </span>
                        )}
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        {rs.pdf_storage_path && (
                          <a
                            href={getRateSheetPdfHref(rs.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open stored Rate Sheet PDF (${rs.pdf_file_name || rs.contract_name})`}
                            className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
                          >
                            <FileText className="h-3 w-3" />
                            <span>PDF</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setCloneTarget(rs)}
                          className="rounded border border-cyan-500/50 bg-cyan-950/60 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900"
                        >
                          Clone + COLA
                        </button>
                      </div>
                    </div>
                  );
                })}
                {hiddenMatches.totalHiddenCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
                    <span>
                      {hiddenMatches.totalHiddenCount} additional{' '}
                      {hiddenMatches.hiddenInactiveCount > 0 && hiddenMatches.hiddenExpiredCount > 0
                        ? 'inactive / expired'
                        : hiddenMatches.hiddenInactiveCount > 0
                          ? 'inactive'
                          : 'expired'}{' '}
                      rate sheet{hiddenMatches.totalHiddenCount === 1 ? ' matches' : 's match'}{' '}
                      &ldquo;{searchQuery.trim()}&rdquo;.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (hiddenMatches.hiddenInactiveCount > 0) setShowInactive(true);
                        if (hiddenMatches.hiddenExpiredCount > 0) setShowExpiredSheets(true);
                      }}
                      className="rounded border border-cyan-400/70 bg-cyan-950/80 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950"
                    >
                      {hiddenMatches.hiddenInactiveCount > 0 && hiddenMatches.hiddenExpiredCount > 0
                        ? 'Show Inactive & Expired'
                        : hiddenMatches.hiddenInactiveCount > 0
                          ? 'Show Inactive'
                          : 'Show Expired'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {savedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/60 bg-emerald-950/70 px-4 py-2.5 text-xs font-semibold text-emerald-200"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{savedBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setSavedBanner(null)}
            aria-label="Dismiss saved notice"
            className="rounded p-0.5 text-emerald-300 hover:bg-emerald-900/70 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {errMsg && (
        <div className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-4 py-2 text-xs text-rose-200">
          {errMsg}
        </div>
      )}

      {editingSheet ? (
        <div className="rounded-xl border-2 border-cyan-500/70 bg-[#1E293B] p-4 space-y-4 shadow-xl">
          <div className="border-b border-slate-700 pb-3 space-y-2.5">
            <div className="flex justify-between items-center gap-2">
              <h2 className="text-base font-bold text-cyan-300 flex flex-wrap items-center gap-2">
                {editingSheet.id && editingSheet.pdf_storage_path ? (
                  <a
                    href={getRateSheetPdfHref(editingSheet.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open stored Rate Sheet PDF (${editingSheet.pdf_file_name || editingSheet.contract_name}) in new tab`}
                    className="inline-flex items-center gap-1.5 hover:text-cyan-100 hover:underline"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-amber-300" />
                    <span>Editing: {editingSheet.contract_name || 'New Draft Rate Sheet'}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  </a>
                ) : (
                  <span>Editing: {editingSheet.contract_name || 'New Draft Rate Sheet'}</span>
                )}
                {editingParentCba?.pdf_storage_path && (
                  <a
                    href={getContractPdfHref(editingParentCba.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open Parent CBA PDF: ${editingParentCba.pdf_file_name || editingParentCba.title}`}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-900/70 hover:underline"
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span>{editingParentCba.title}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                )}
                {editingParentCba?.contract_end_date && (
                  <CbaExpiryBadge
                    endDate={editingParentCba.contract_end_date}
                    alertDays={resolveCbaAlertDays(orgSettings)}
                    label="Parent CBA: "
                  />
                )}
                {editingSheet.last_cola_pct != null && Number(editingSheet.last_cola_pct) !== 0 && (
                  <span className="rounded-full border border-cyan-500/50 bg-cyan-950/70 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                    {editingSheet._appliedScheduledColaPct != null
                      ? `COLA +${Number(editingSheet.last_cola_pct)}% Applied`
                      : `Cloned +${Number(editingSheet.last_cola_pct)}% COLA`}
                  </span>
                )}
                {daysLeft(editingSheet.contract_end_date) !== null && (
                  <span
                    className={
                      'px-2 py-0.5 rounded-full text-[11px] font-bold border ' +
                      (daysLeft(editingSheet.contract_end_date)! < 0
                        ? 'bg-rose-950 border-rose-500 text-rose-300'
                        : daysLeft(editingSheet.contract_end_date)! <= alertDays
                          ? 'bg-amber-950 border-amber-500 text-amber-300'
                          : 'bg-emerald-950 border-emerald-500/50 text-emerald-300')
                    }
                  >
                    {daysLeft(editingSheet.contract_end_date)! < 0
                      ? 'Expired ' + Math.abs(daysLeft(editingSheet.contract_end_date)!) + 'd ago'
                      : 'Expires in ' + daysLeft(editingSheet.contract_end_date) + 'd'}
                  </span>
                )}
              </h2>
              <button
                type="button"
                onClick={() => void handleRequestCloseEditor()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400/60 hover:bg-slate-700 hover:text-white transition"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close / Clear</span>
              </button>
            </div>
            {generatedCbaMeta && !editingSheet.id && (
              <div
                role="status"
                className="rounded-lg border-2 border-emerald-400/70 bg-emerald-950/50 p-3 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-bold text-emerald-200">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-300" />
                    <span>
                      Draft Generated from Master CBA: {generatedCbaMeta.source_contract_title}
                    </span>
                    <span className="rounded-full border border-emerald-400/60 bg-slate-950 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                      {generatedCbaMeta.levels.length} Pay Level{generatedCbaMeta.levels.length === 1 ? '' : 's'}
                    </span>
                    <span className="rounded-full border border-cyan-400/50 bg-slate-950 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                      {Object.keys(generatedCbaMeta.rules_json || {}).length} Rules
                    </span>
                    {generatedCbaMeta.position_mappings.length > 0 && (
                      <span className="rounded-full border border-cyan-400/50 bg-slate-950 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                        {generatedCbaMeta.position_mappings.length} Role Override{generatedCbaMeta.position_mappings.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-300">
                    Not saved yet &mdash; verify &amp; click Save Rate Sheet
                  </span>
                </div>

                {generatedCbaMeta.missing_fringe_fields.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded border border-amber-400/60 bg-amber-950/60 px-2.5 py-1.5 text-[11px] text-amber-100">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="font-bold text-amber-200">Missing / Not Found in CBA:</span>
                    <span>{generatedCbaMeta.missing_fringe_fields.join(', ')}</span>
                    <span className="text-amber-300/90">&mdash; review or mark Exempt before saving.</span>
                  </div>
                )}

                {generatedCbaMeta.multi_year_warning && (
                  <div className="rounded border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200">
                    {generatedCbaMeta.multi_year_warning}
                  </div>
                )}

                {generatedCbaMeta.warnings.length > 0 && (
                  <div className="space-y-1">
                    {generatedCbaMeta.warnings.map((w, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-amber-500/40 bg-slate-950/70 px-2.5 py-1 text-[11px] text-amber-200"
                      >
                        {w}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {editingParentCba && editingScheduledCola && (
              <RateSheetScheduledColaBar
                sheetKey={`${editingSheet.id ?? 'draft'}|${editingParentCba.id}`}
                parentTitle={editingParentCba.title}
                scheduledIncrease={editingScheduledCola}
                appliedColaPct={editingSheet._appliedScheduledColaPct ?? null}
                hasPricedLevels={editingHasPricedLevels}
                canUndo={Boolean(
                  Array.isArray(editingSheet._preColaLevels) && editingSheet._preColaLevels.length > 0
                )}
                onApplyCola={applyScheduledColaToEditingSheet}
                onUndoCola={undoScheduledColaOnEditingSheet}
              />
            )}
          </div>
          <RateSheetBuilderForm
            sheet={editingSheet as RateSheetDraft}
            employers={employers}
            masterContracts={masterContracts}
            positions={positions}
            sheetLevels={editingActiveLevels}
            pendingPdfFile={pendingPdfFile}
            onPendingPdfChange={(file) => {
              setPendingPdfFile(file);
              if (file) setHasUnsavedChanges(true);
            }}
            formActionsRef={formActionsRef}
            onSavingChange={setFormSavingMode}
            onOpenPrintPreview={() => {
              const sheetRules = asRecord(editingSheet.rules_json);
              setPrintPreviewStyle(
                normalizePrintTemplateStyle(
                  (editingSheet as RateSheetDraft).print_template_style ??
                    sheetRules.print_template_style
                )
              );
              setPrintPreviewOpen(true);
            }}
            orgDefaults={{
              ...(orgSettings || {}),
              default_rules_json: {
                ...asRecord(globalSettings?.default_rules_json),
                ...asRecord(orgSettings?.default_rules_json),
              },
            }}
            onChange={updateEditingSheet}
            onEmployerCreated={(newEmp: EmployerCandidate) => {
              if (!newEmp?.id) return;
              const row = newEmp as unknown as EmployerRow;
              setEmployers((prev) =>
                [...prev.filter((e) => String(e.id) !== String(row.id)), row].sort((a, b) =>
                  String(a.legal_name || a.name || a.company || '').localeCompare(
                    String(b.legal_name || b.name || b.company || '')
                  )
                )
              );
            }}
            onSaved={(m?: string, savedId?: string | number | null, options?: { closeAfterSave?: boolean; contractName?: string }) => {
              setHasUnsavedChanges(false);
              setGeneratedCbaMeta(null);
              setPendingPdfFile(null);
              if (m === 'Deleted rate sheet') {
                resetEditorState();
                void loadData();
                return;
              }
              if (options?.closeAfterSave) {
                resetEditorState();
                flashSavedBanner(
                  options.contractName
                    ? `Rate sheet saved (${options.contractName})`
                    : 'Rate sheet saved'
                );
                appToast('Rate sheet saved');
                void loadData();
                return;
              }
              setDraftSheet(null);
              if (savedId) setEditingId(String(savedId));
              appToast('Rate sheet saved');
              void loadData();
            }}
          />
          <RateSheetLevelBoard
            sheetId={editingSheet.id}
            activeSheet={editingSheet as RateSheetDraft}
            draftSheet={!editingSheet.id ? (editingSheet as RateSheetDraft) : null}
            onSheetChange={updateEditingSheet}
            onDraftChange={(next: RateSheetDraft) => {
              setHasUnsavedChanges(true);
              setDraftSheet({ ...next, id: null, contract_name: String(next.contract_name || '') });
            }}
            levels={levels}
            positions={positions}
            overrides={overrides}
            onSaved={() => void loadData()}
          />

          {/* Bottom Editor Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 pt-3">
            <div className="flex items-center gap-2 text-xs">
              {hasUnsavedChanges || Boolean(pendingPdfFile) ? (
                <span className="rounded-full border border-amber-400/70 bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  Unsaved changes
                </span>
              ) : (
                <span className="text-slate-400">
                  All changes up to date
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={formSavingMode !== null}
                onClick={() => void handleRequestCloseEditor()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-400/60 hover:bg-slate-700 hover:text-white disabled:opacity-50 transition"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </button>
              <button
                type="button"
                disabled={formSavingMode !== null}
                onClick={() => void formActionsRef.current?.save('save_keep')}
                className="rounded-lg border border-emerald-400/70 bg-emerald-950/60 px-3.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/70 disabled:opacity-50"
              >
                {formSavingMode === 'save_keep' ? 'Saving...' : 'Save & Keep Editing'}
              </button>
              <button
                type="button"
                disabled={formSavingMode !== null}
                onClick={() => void formActionsRef.current?.save('save_close')}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 shadow-md shadow-emerald-500/20"
              >
                {formSavingMode === 'save_close' ? 'Saving...' : 'Save & Close'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-700 bg-[#0F172A] p-8 text-center text-xs text-slate-400">
          Pick any rate sheet from the pull-down at the top (or type in the filter box next to it) to edit its contract rules and Levels 1&ndash;30 rates.
        </div>
      )}

      <CloneAnnualColaModal
        open={Boolean(cloneTarget)}
        sourceSheet={cloneTarget}
        sourceLevels={
          cloneTarget
            ? levels.filter((r) => String(r.contract_id) === String(cloneTarget.id))
            : []
        }
        sourceOverridesCount={
          cloneTarget
            ? overrides.filter(
                (o) => String(o.rate_sheet_id || o.contract_id) === String(cloneTarget.id)
              ).length
            : 0
        }
        parentMasterContract={
          cloneTarget?.parent_contract_id
            ? masterContracts.find(
                (mc) => String(mc.id) === String(cloneTarget.parent_contract_id)
              ) || null
            : null
        }
        busy={Boolean(cloneTarget && busyId === String(cloneTarget.id))}
        onClose={() => setCloneTarget(null)}
        onConfirm={(opts) => {
          if (cloneTarget) void executeCloneAnnual(cloneTarget, opts);
        }}
      />

      {/* Single-Page Printable Rate Sheet Modal */}
      {printPreviewOpen && editingSheet && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto print:static print:bg-white print:p-0">
          <style>{`@media print { @page { size: letter portrait; margin: 0.4in; } body * { visibility: hidden; } #np-printable-ratesheet, #np-printable-ratesheet * { visibility: visible; } #np-printable-ratesheet { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
          <div className="mx-auto w-full max-w-[8.8in] space-y-3 print:max-w-none print:space-y-0">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <Printer className="h-4 w-4 text-cyan-300" />
                <span className="font-extrabold text-white">Printable Rate Sheet Preview</span>
                <select
                  aria-label="Preview Rate Sheet Template Style"
                  value={printPreviewStyle}
                  onChange={(e) => {
                    const nextStyle = normalizePrintTemplateStyle(e.target.value);
                    setPrintPreviewStyle(nextStyle);
                    const nextRules = {
                      ...asRecord(editingSheet.rules_json),
                      print_template_style: nextStyle,
                    };
                    updateEditingSheet({
                      ...(editingSheet as RateSheetDraft),
                      print_template_style: nextStyle,
                      rules_json: nextRules,
                      parsing_rules: nextRules,
                    });
                  }}
                  className="rounded-lg border border-cyan-500/60 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-cyan-200 [color-scheme:dark]"
                >
                  {PRINT_TEMPLATE_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300 shadow"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Close &times;
                </button>
              </div>
            </div>

            <div
              id="np-printable-ratesheet"
              className="rounded-xl border-2 border-slate-700 bg-white shadow-2xl overflow-hidden print:rounded-none print:border-0 print:shadow-none"
            >
              <PrintableRateSheet
                org={orgSettings as unknown as OrgReportTemplateSource | null}
                sheet={editingSheet as RateSheetDraft}
                employerName={
                  editingSheet.employer_id
                    ? empMap.get(String(editingSheet.employer_id)) || null
                    : null
                }
                parentCbaTitle={editingParentCba?.title || null}
                levels={editingActiveLevels}
                positions={positions}
                overrides={
                  Array.isArray(editingSheet._draftMappings) && editingSheet._draftMappings.length > 0
                    ? editingSheet._draftMappings
                    : editingSheet.id
                      ? overrides.filter(
                          (o) =>
                            String(o.rate_sheet_id || o.contract_id) === String(editingSheet.id)
                        )
                      : []
                }
                templateStyleOverride={printPreviewStyle}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
