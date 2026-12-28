'use client';
import { CustomBenefitsEditor } from '@/components/CustomBenefitsEditor';
import { HelpBubble } from '@/components/HelpBubble';
import { appConfirm, appToast } from '@/components/AppDialogHost';
import {
  RateSheetAiImportBar,
  type LevelRateInput,
  type RateSheetDraft,
} from '@/components/RateSheetAiImportBar';
import { ChevronDown, ChevronUp, ExternalLink, FileText, Printer, SlidersHorizontal } from 'lucide-react';
import {
  PRINT_TEMPLATE_STYLE_OPTIONS,
  normalizePrintTemplateStyle,
} from '@/lib/reportTemplates';
import {
  RATESHEET_PDF_BUCKET,
  getContractPdfHref,
  getRateSheetPdfHref,
  isPdfFile,
  uploadRateSheetPdfViaApi,
} from '@/lib/contractPdfStorage';
import { matchEmployerByName, type EmployerCandidate } from '@/lib/employerMatch';
import {
  applyParentCbaSeedToDraft,
  extractParentCbaDefaults,
  type MasterContractSummaryRef,
} from '@/lib/masterContracts';
import { resolveContractRules, type CustomBenefitDefinition } from '@/lib/payrollMath';
import { normalizeRoleKey, type PositionRef } from '@/lib/rateSheetOverrides';
import { isConsolidateInShowOutCrew } from '@/lib/crewContinuity';
import { buildFull30NormalizedLevels } from '@/lib/rateSheetParserNormalize';
import {
  extractRulesFromText,
  formatConsecutiveDayScopeLabel,
  isRateSheetAllHandsDefault,
  normalizeConsecutiveDayScope,
} from '@/lib/rateSheetRules';
import type { Json } from '@/lib/supabase';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createClient, type PostgrestError } from '@supabase/supabase-js';

export type RateSheetSaveMode = 'save_close' | 'save_keep';

export interface RateSheetFormActionsHandle {
  save: (mode: RateSheetSaveMode) => Promise<void>;
  isSaving: () => boolean;
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

interface OrgDefaultsRef {
  default_rules_json?: Record<string, unknown> | Json | null;
  default_custom_benefits?: CustomBenefitDefinition[] | Json | null;
}

interface ResolvedContractRules {
  overnight_dt_start?: string;
  overnight_dt_end?: string;
  daily_ot_after_hours?: number;
  daily_dt_after_hours?: number;
  meal_penalty_after_hours?: number;
  turnaround_hours?: number;
  min_call_hours?: number;
  hour_increment?: number;
  same_crew_in_out?: boolean;
  consolidate_in_show_out_crew?: boolean;
  expand_shorthand?: boolean;
  all_hands_default?: boolean;
  alert_6th_day?: boolean;
  alert_7th_day?: boolean;
  consecutive_day_scope?: string;
  [key: string]: unknown;
}

export interface RateSheetBuilderFormProps {
  sheet: RateSheetDraft | null;
  employers?: EmployerCandidate[];
  masterContracts?: MasterContractSummaryRef[];
  positions?: PositionRef[];
  sheetLevels?: LevelRateInput[];
  orgDefaults?: OrgDefaultsRef | null;
  showImportBar?: boolean;
  pendingPdfFile?: File | null;
  onPendingPdfChange?: (file: File | null) => void;
  onOpenPrintPreview?: () => void;
  formActionsRef?: MutableRefObject<RateSheetFormActionsHandle | null>;
  onSavingChange?: (mode: RateSheetSaveMode | null) => void;
  onChange?: (next: RateSheetDraft) => void;
  onEmployerCreated?: (emp: EmployerCandidate) => void;
  onSaved?: (
    msg?: string,
    savedId?: string | number,
    options?: { closeAfterSave?: boolean; contractName?: string }
  ) => void;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function fmtPctSummary(raw: unknown): string | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  const pctVal = num <= 1 ? num * 100 : num;
  return `${Number(pctVal.toFixed(2))}%`;
}

export default function RateSheetBuilderForm({
  sheet,
  employers,
  masterContracts = [],
  positions,
  sheetLevels = [],
  orgDefaults,
  showImportBar = false,
  pendingPdfFile: externalPendingPdf = undefined,
  onPendingPdfChange,
  onOpenPrintPreview,
  formActionsRef,
  onSavingChange,
  onChange,
  onEmployerCreated,
  onSaved,
}: RateSheetBuilderFormProps) {
  const [savingMode, setSavingMode] = useState<RateSheetSaveMode | null>(null);
  const saving = savingMode !== null;
  const setSavingState = (mode: RateSheetSaveMode | null) => {
    setSavingMode(mode);
    onSavingChange?.(mode);
  };
  const [addingEmployer, setAddingEmployer] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [internalPendingPdf, setInternalPendingPdf] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showRulesDetails, setShowRulesDetails] = useState(false);
  const [newRuleKey, setNewRuleKey] = useState('');
  const [newRuleVal, setNewRuleVal] = useState('');
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const latestSaveFnRef = useRef<(mode: RateSheetSaveMode) => Promise<void>>(async () => {});
  const savingRef = useRef(false);

  useEffect(() => {
    latestSaveFnRef.current = handleSave;
    savingRef.current = saving;
  });

  useEffect(() => {
    if (!formActionsRef) return;
    formActionsRef.current = {
      save: (mode: RateSheetSaveMode) => latestSaveFnRef.current(mode),
      isSaving: () => savingRef.current,
    };
    return () => {
      formActionsRef.current = null;
    };
  }, [formActionsRef]);

  if (!sheet) return null;

  const pendingPdfFile =
    externalPendingPdf !== undefined ? externalPendingPdf : internalPendingPdf;
  const setPendingPdfFile = (file: File | null) => {
    if (typeof onPendingPdfChange === 'function') onPendingPdfChange(file);
    else setInternalPendingPdf(file);
  };

  const setField = (k: keyof RateSheetDraft, v: unknown) => {
    setStatusMsg(null);
    if (typeof onChange === 'function') {
      const nextSeededFields = Array.isArray(sheet._seededFieldKeys)
        ? sheet._seededFieldKeys.filter((fk) => fk !== String(k))
        : undefined;
      onChange({
        ...sheet,
        [k]: v,
        ...(k === 'contract_start_date' || k === 'contract_end_date' ? { _isDefaultDates: false } : {}),
        ...(nextSeededFields ? { _seededFieldKeys: nextSeededFields } : {}),
      });
    }
  };
  const linkedParentCba = (masterContracts || []).find(
    (mc) => String(mc.id) === String(sheet.parent_contract_id || '')
  );
  const linkedParentDefaults = extractParentCbaDefaults(linkedParentCba);
  const globalRules: Record<string, unknown> = {
    ...(isPlainRecord(orgDefaults?.default_rules_json)
      ? orgDefaults.default_rules_json
      : {}),
    ...linkedParentDefaults.rules,
  };
  const sheetRulesRecord = isPlainRecord(sheet.rules_json) ? sheet.rules_json : null;
  const legacyRulesRecord = isPlainRecord(sheet.parsing_rules)
    ? sheet.parsing_rules
    : isPlainRecord(sheet.cba_rules)
      ? sheet.cba_rules
      : {};
  const rawContractRules: Record<string, unknown> =
    sheetRulesRecord && Object.keys(sheetRulesRecord).length > 0
      ? sheetRulesRecord
      : legacyRulesRecord;
  const cba = resolveContractRules<ResolvedContractRules>(sheetRulesRecord, legacyRulesRecord, globalRules);

  // Pre-save inline rate verification across Levels 1-30
  const activeLevels = Array.isArray(sheet._draftLevels) && sheet._draftLevels.length > 0 ? sheet._draftLevels : sheetLevels;
  const pricedLevelsCount = (activeLevels || []).filter(
    (l) => Number(l.base_pay_rate || 0) > 0 || Number(l.show_call_rate || 0) > 0
  ).length;
  const zeroPricedActiveLevels = (activeLevels || [])
    .filter((l) => Number(l.base_pay_rate || 0) <= 0 && Number(l.show_call_rate || 0) <= 0)
    .map((l) => Number(l.level_number))
    .filter((lvl: number) => (positions || []).some((p) => Number(p.level_number || 1) === lvl));
  const hasContractRuleOverride = (k: string) =>
    Object.prototype.hasOwnProperty.call(rawContractRules, k);
  const setCba = (k: string, v: unknown) => {
    const nextRules = { ...rawContractRules, [k]: v };
    const nextExplicitRules = Array.from(new Set([...(sheet._explicitRuleKeys || []), k]));
    const nextSeededRules = (sheet._seededRuleKeys || []).filter((rk) => rk !== k);
    setStatusMsg(null);
    if (typeof onChange === 'function') {
      onChange({
        ...sheet,
        rules_json: nextRules,
        parsing_rules: nextRules,
        _explicitRuleKeys: nextExplicitRules,
        _seededRuleKeys: nextSeededRules,
      });
    }
  };
  const handleSelectParentCba = (rawParentId: string) => {
    setStatusMsg(null);
    if (typeof onChange !== 'function') return;
    const nextId = rawParentId.trim();
    if (!nextId) {
      const { nextSheet } = applyParentCbaSeedToDraft(sheet, null);
      onChange({
        ...nextSheet,
        _autoMatchedParentCba: false,
        _matchedParentCbaTitle: null,
      });
      return;
    }
    const chosen = (masterContracts || []).find((mc) => String(mc.id) === nextId) || null;
    if (!chosen) {
      onChange({ ...sheet, parent_contract_id: nextId, _autoMatchedParentCba: false });
      return;
    }
    const { nextSheet, seededLabels } = applyParentCbaSeedToDraft(sheet, chosen);
    onChange({
      ...nextSheet,
      _autoMatchedParentCba: false,
      _matchedParentCbaTitle: chosen.title || null,
    });
    if (seededLabels.length > 0) {
      setStatusMsg(
        `Linked "${chosen.title}" — pre-filled ${seededLabels.join(', ')} (all fields editable).`
      );
    } else {
      setStatusMsg(`Linked Parent CBA "${chosen.title}" (existing values preserved; all fields editable).`);
    }
  };
  const resetToGlobalRules = () => {
    setStatusMsg(null);
    if (typeof onChange === 'function') {
      onChange({
        ...sheet,
        rules_json: {},
        parsing_rules: {},
        _seededRuleKeys: [],
        _explicitRuleKeys: [],
      });
    }
  };

  async function handleAttachPdf(file: File) {
    if (!sheet) return;
    if (!isPdfFile(file)) {
      setStatusMsg('Error: Only PDF files (.pdf) can be attached to a Rate Sheet.');
      return;
    }
    setStatusMsg(null);
    if (!sheet.id) {
      setPendingPdfFile(file);
      if (typeof onChange === 'function') onChange({ ...sheet, pdf_file_name: file.name });
      setStatusMsg(`Staged "${file.name}" — click Save Rate Sheet to upload PDF.`);
      return;
    }
    setUploadingPdf(true);
    const up = await uploadRateSheetPdfViaApi(sb, sheet.id, file);
    setUploadingPdf(false);
    if (up.error || !up.path) {
      setStatusMsg(`Error: ${up.error || 'PDF upload failed.'}`);
      return;
    }
    if (typeof onChange === 'function') {
      onChange({ ...sheet, pdf_storage_path: up.path, pdf_file_name: up.fileName });
    }
    appToast(`Attached Rate Sheet PDF "${up.fileName}"`);
    setStatusMsg(`Attached PDF "${up.fileName}"!`);
  }

  async function handleDelete() {
    if (!sheet?.id) {
      if (!(await appConfirm('Discard this unsaved Rate Sheet draft?'))) return;
      setPendingPdfFile(null);
      if (onSaved) onSaved('Deleted rate sheet', undefined, { closeAfterSave: true });
      return;
    }
    if (!(await appConfirm('Are you sure you want to delete this Rate Sheet?'))) return;
    setSavingState('save_close');
    if (sheet.id) await sb.from('contract_level_rates').delete().eq('contract_id', sheet.id);
    await sb.from('rate_sheet_position_overrides').delete().eq('rate_sheet_id', sheet.id);
    const { error } = await sb.from('contracts').delete().eq('id', sheet.id);
    if (!error && sheet.pdf_storage_path) {
      await sb.storage.from(RATESHEET_PDF_BUCKET).remove([sheet.pdf_storage_path]).catch(() => undefined);
    }
    setSavingState(null);
    if (error) { setStatusMsg(`Delete failed: ${error.message}`); return; }
    setPendingPdfFile(null);
    appToast('Rate sheet deleted');
    
    if (onSaved) onSaved('Deleted rate sheet', undefined, { closeAfterSave: true });
  }

  async function handleSave(mode: RateSheetSaveMode = 'save_close') {
    if (!sheet) return;
    const title = String(sheet.contract_name ?? sheet.name ?? '').trim();
    if (!title) { setStatusMsg('Error: Rate Sheet Name is required.'); return; }
    if (zeroPricedActiveLevels.length > 0) {
      const proceed = await appConfirm(
        `Pre-save Rate Verification: Level(s) ${zeroPricedActiveLevels.join(', ')} have mapped roles but $0.00 hourly/show rates. Save anyway?`
      );
      if (!proceed) return;
    }
    setSavingState(mode);
    setStatusMsg(null);

    const effectiveAllHandsDefault = isRateSheetAllHandsDefault({
      rules_json: rawContractRules,
      collapse_l2_to_all_hands: sheet.collapse_l2_to_all_hands,
    });
    const effectivePrintTemplateStyle = normalizePrintTemplateStyle(
      sheet.print_template_style ?? rawContractRules.print_template_style
    );
    const cleanCoverCert =
      String(
        sheet.cover_sheet_certification_text ??
          rawContractRules.cover_sheet_certification_text ??
          ''
      ).trim() || null;
    const cleanCoverPay =
      String(
        sheet.cover_sheet_payment_instruction ??
          rawContractRules.cover_sheet_payment_instruction ??
          ''
      ).trim() || null;

    const rulesToPersist: Record<string, unknown> = {
      ...rawContractRules,
      consolidate_in_show_out_crew: isConsolidateInShowOutCrew(rawContractRules, globalRules),
      same_crew_in_out: isConsolidateInShowOutCrew(rawContractRules, globalRules),
      print_template_style: effectivePrintTemplateStyle,
      cover_sheet_certification_text: cleanCoverCert,
      cover_sheet_payment_instruction: cleanCoverPay,
      ...(Array.isArray(rawContractRules.all_hands_exempt_position_ids) ? { all_hands_exempt_position_ids: rawContractRules.all_hands_exempt_position_ids } : {}),
      ...(hasContractRuleOverride('all_hands_default') || effectiveAllHandsDefault
        ? { all_hands_default: effectiveAllHandsDefault }
        : {}),
    };

    const payload: Record<string, unknown> = {
      contract_name: title,
      employer_id: sheet.employer_id || null,
      parent_contract_id: sheet.parent_contract_id || null,
      is_active: sheet.is_active !== false,
      contract_start_date: sheet.contract_start_date || null,
      contract_end_date: sheet.contract_end_date || null,
      min_call_hours: Number(sheet.min_call_hours ?? 4),
      meal_penalty_trigger_hours: Number(cba.meal_penalty_after_hours ?? sheet.meal_penalty_trigger_hours ?? 5),
      turnaround_window_hours: Number(cba.turnaround_hours ?? sheet.turnaround_window_hours ?? 8),
      default_billing_mode: sheet.default_billing_mode || 'hourly',
      print_template_style: effectivePrintTemplateStyle,
      cover_sheet_certification_text: cleanCoverCert,
      cover_sheet_payment_instruction: cleanCoverPay,
      allow_all_hands_toggle: !!(sheet.allow_all_hands_toggle ?? sheet.all_hands_enabled ?? effectiveAllHandsDefault),
      collapse_l2_to_all_hands: effectiveAllHandsDefault,
      split_by_room_silo: !!sheet.split_by_room_silo,
      all_hands_position_id: sheet.all_hands_position_id ? Number(sheet.all_hands_position_id) : null,
      all_hands_level: Number(sheet.all_hands_level ?? 1),
      rules_json: rulesToPersist,
      parsing_rules: rulesToPersist,
      vac_plan_rate: Number(sheet.vac_plan_rate ?? 0),
      flex_plan_rate: Number(sheet.flex_plan_rate ?? 0),
      ret_plan_rate: Number(sheet.ret_plan_rate ?? 0),
      training_fund_rate: Number(sheet.training_fund_rate ?? 0),
      dues_rate: Number(sheet.dues_rate ?? 0),
      custom_benefits: Array.isArray(sheet.custom_benefits) ? sheet.custom_benefits : [],
      import_rules: sheet.import_rules ?? null,
      notes: sheet.notes ?? null,
      last_cola_pct:
        sheet.last_cola_pct != null && Number.isFinite(Number(sheet.last_cola_pct)) && Number(sheet.last_cola_pct) !== 0
          ? Number(sheet.last_cola_pct)
          : null,
    };

    const runContractWrite = async (writePayload: Record<string, unknown>) => {
      if (targetId) {
        const res = await sb.from('contracts').update(writePayload).eq('id', targetId);
        return { error: res.error, id: targetId };
      }
      const res = await sb.from('contracts').insert(writePayload).select().single();
      return { error: res.error, id: res.data?.id };
    };

    let targetId = sheet.id;
    let writeRes = await runContractWrite(payload);
    if (
      writeRes.error &&
      /(42703|PGRST204|column .* does not exist|schema cache)/i.test(writeRes.error.message)
    ) {
      const fallbackPayload = { ...payload };
      delete fallbackPayload.print_template_style;
      delete fallbackPayload.cover_sheet_certification_text;
      delete fallbackPayload.cover_sheet_payment_instruction;
      delete fallbackPayload.parsing_rules;
      writeRes = await runContractWrite(fallbackPayload);
    }
    const error: PostgrestError | null = writeRes.error;
    targetId = writeRes.id;
    if (error) { setSavingState(null); setStatusMsg('Save failed: ' + error.message); return; }
    const hasDraftLevelsToSave = Array.isArray(sheet._draftLevels) && sheet._draftLevels.length > 0;
    const shouldPersistAll30Levels = hasDraftLevelsToSave || !sheet.id || (Array.isArray(sheetLevels) && sheetLevels.length > 0);
    if (shouldPersistAll30Levels) {
      const mergedLevelsSource = hasDraftLevelsToSave ? sheet._draftLevels : sheetLevels;
      const full30 = buildFull30NormalizedLevels(mergedLevelsSource, {
        otMultiplier: Number(cba.ot_multiplier || 1.5),
        dtMultiplier: Number(cba.dt_multiplier || 2),
      });
      if (sheet.id) await sb.from('contract_level_rates').delete().eq('contract_id', targetId);
      const rows = full30.map((l) => ({
        contract_id: targetId,
        level_number: Number(l.level_number),
        level_name: String(l.level_name || l.label || '').trim() || ('Level ' + Number(l.level_number)),
        base_pay_rate: Number(l.base_pay_rate || 0),
        show_call_rate: Number(l.show_call_rate || 0),
      }));
      const { error: lrErr } = await sb.from('contract_level_rates').upsert(rows, { onConflict: 'contract_id,level_number' });
      if (lrErr) { setSavingState(null); setStatusMsg('Level rates save failed: ' + lrErr.message); return; }
    }
    if (Array.isArray(sheet._draftMappings)) {
      const { data: exPos } = await sb.from('positions').select('id, position_title, level_number');
      const exPosList = (exPos || []) as PositionRef[];
      const posMap = new Map(exPosList.map((p) => [normalizeRoleKey(String(p.position_title || '')), p]));
      if (sheet.id) {
        const { error: delOvErr } = await sb
          .from('rate_sheet_position_overrides')
          .delete()
          .eq('rate_sheet_id', targetId);
        if (delOvErr) {
          setSavingState(null);
          setStatusMsg('Clear old overrides failed: ' + delOvErr.message);
          return;
        }
      }
      const skipped: string[] = [];
      const toUpsertByPosId = new Map<number, { rate_sheet_id: string | number | null | undefined; position_id: number; override_level: number; override_hourly_rate: number | null }>();
      for (const pm of sheet._draftMappings) {
        const t = String(pm.title || pm.position_title || '').trim();
        const lvl = Math.min(30, Math.max(1, Number(pm.level_number || 1)));
        const matchedPos = pm.position_id
          ? exPosList.find((x) => Number(x.id) === Number(pm.position_id))
          : t
            ? posMap.get(normalizeRoleKey(t))
            : null;
        if (!matchedPos) {
          if (t) skipped.push(t);
          continue;
        }
        const globalLvl = Number(matchedPos.level_number || 1);
        const customHr =
          pm.hourly_rate != null && String(pm.hourly_rate) !== '' && Number(pm.hourly_rate) > 0
            ? Number(pm.hourly_rate)
            : null;
        if (lvl !== globalLvl || customHr !== null) {
          toUpsertByPosId.set(Number(matchedPos.id), {
            rate_sheet_id: targetId,
            position_id: Number(matchedPos.id),
            override_level: lvl,
            override_hourly_rate: customHr,
          });
        }
      }
      const ovRows = Array.from(toUpsertByPosId.values());
      if (ovRows.length > 0) {
        const { error: ovErr } = await sb
          .from('rate_sheet_position_overrides')
          .upsert(ovRows, { onConflict: 'rate_sheet_id,position_id' });
        if (ovErr) {
          setSavingState(null);
          setStatusMsg('Position overrides save failed: ' + ovErr.message);
          return;
        }
      }
      if (skipped.length) appToast('Skipped unknown roles (add on Skills tab first): ' + skipped.join(', '));
    }
    let pdfWarn: string | null = null;
    if (targetId && pendingPdfFile && isPdfFile(pendingPdfFile)) {
      const up = await uploadRateSheetPdfViaApi(sb, targetId, pendingPdfFile);
      if (up.error || !up.path) {
        pdfWarn = up.error || 'PDF upload failed.';
      } else {
        setPendingPdfFile(null);
      }
    }
    setSavingState(null);
    setStatusMsg(pdfWarn ? `Saved rate sheet, but ${pdfWarn}` : 'Rate sheet saved');
    if (onSaved) {
      onSaved(pdfWarn ? `Saved rate sheet, but ${pdfWarn}` : 'Rate sheet saved', targetId ?? undefined, {
        closeAfterSave: mode === 'save_close',
        contractName: title,
      });
    }
  }

  async function handleQuickAddDetectedEmployer() {
    const detectedName = String(sheet?._detectedEmployerName || '').trim();
    if (!detectedName) return;

    // Guard against duplicate employer records via normalized match
    const existing = matchEmployerByName(detectedName, employers || []);
    if (existing.matched_employer_id && existing.confidence === 'exact') {
      if (typeof onChange === 'function') {
        onChange({
          ...sheet,
          employer_id: existing.matched_employer_id,
          _autoMatchedEmployer: true,
        });
      }
      setStatusMsg(`Selected existing employer "${existing.matched_employer_name}".`);
      return;
    }

    setAddingEmployer(true);
    setStatusMsg(null);
    const { data, error } = await sb
      .from('employers')
      .insert({ legal_name: detectedName })
      .select()
      .single();
    setAddingEmployer(false);

    if (error || !data) {
      setStatusMsg(`Add Employer failed: ${error?.message || 'Unknown error'}`);
      return;
    }

    if (typeof onEmployerCreated === 'function') onEmployerCreated(data);
    if (typeof onChange === 'function') {
      onChange({
        ...sheet,
        employer_id: String(data.id),
        _autoMatchedEmployer: false,
        _detectedEmployerName: '',
      });
    }
    appToast(`Added employer "${data.legal_name}"`);
  }

  const benefitFields = [
    ['vac_plan_rate', 'Vacation / PTO %'],
    ['flex_plan_rate', 'Flex / H&W %'],
    ['ret_plan_rate', '401(k) / Ret %'],
    ['training_fund_rate', 'Training %'],
    ['dues_rate', 'Working Dues %'],
  ] as const;
  const missingBenefitLabels = benefitFields
    .filter(
      ([k]) =>
        !cba[`exempt_${k}`] &&
        (sheet[k] === null || sheet[k] === undefined || sheet[k] === '' || Number(sheet[k]) <= 0)
    )
    .map(([, lbl]) => lbl);

  const minCallHours = Number(sheet.min_call_hours ?? cba.min_call_hours ?? 4);
  const dailyOtHours = Number(cba.daily_ot_after_hours ?? 8);
  const mealHours = Number(cba.meal_penalty_after_hours ?? sheet.meal_penalty_trigger_hours ?? 5);
  const turnaroundHours = Number(cba.turnaround_hours ?? sheet.turnaround_window_hours ?? 8);
  const consecutiveScopeLabel = formatConsecutiveDayScopeLabel(
    cba.consecutive_day_scope,
    'BOTH',
    cba.alert_6th_day,
    cba.alert_7th_day
  );
  const isConsecutiveOff = consecutiveScopeLabel === 'Off';
  const isConsolidated = isConsolidateInShowOutCrew(sheetRulesRecord, legacyRulesRecord, globalRules);
  const setContinuity = (on: boolean) => {
    const nextRules = {
      ...rawContractRules,
      consolidate_in_show_out_crew: on,
      same_crew_in_out: on,
    };
    const nextExplicit = Array.from(
      new Set([...(sheet._explicitRuleKeys || []), 'consolidate_in_show_out_crew'])
    );
    setStatusMsg(null);
    if (typeof onChange === 'function') {
      onChange({
        ...sheet,
        rules_json: nextRules,
        parsing_rules: nextRules,
        _explicitRuleKeys: nextExplicit,
        _seededRuleKeys: (sheet._seededRuleKeys || []).filter((rk) => rk !== 'consolidate_in_show_out_crew'),
      });
    }
  };
  const isAllHandsDefault = isRateSheetAllHandsDefault({
    rules_json: cba,
    collapse_l2_to_all_hands: sheet.collapse_l2_to_all_hands,
  });
  const benefitSummaryBits: string[] = [];
  const vacPctLabel = fmtPctSummary(sheet.vac_plan_rate);
  const flexPctLabel = fmtPctSummary(sheet.flex_plan_rate);
  const duesPctLabel = fmtPctSummary(sheet.dues_rate);
  if (vacPctLabel) benefitSummaryBits.push(`Vac ${vacPctLabel}`);
  if (flexPctLabel) benefitSummaryBits.push(`Flex ${flexPctLabel}`);
  if (duesPctLabel) benefitSummaryBits.push(`Dues ${duesPctLabel}`);

  return (
    <div className="space-y-4 text-sm">
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          e.target.value = '';
          if (f) void handleAttachPdf(f);
        }}
      />
      {showImportBar && (
        <RateSheetAiImportBar
          sheet={sheet}
          positions={positions}
          employers={employers}
          masterContracts={masterContracts}
          onPdfPicked={(f) => setPendingPdfFile(f)}
          onApply={(next) => {
            if (typeof onChange === 'function') onChange(next);
            setStatusMsg('DRAFT LOADED - review & click Save Rate Sheet to commit!');
          }}
        />
      )}

      {/* Action & Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <span className="font-bold text-slate-100">Rate Sheet Basics</span>
          <HelpBubble
            title="Rate Sheet Editor Bar"
            align="left"
            text="Review the Rate Sheet name, linked Employer, Parent Master CBA, effective dates, and Level 1–30 dollar rates below, then click Save Rate Sheet to save all changes."
          />
          <span className={`rounded border px-2 py-0.5 text-[11px] font-bold ${pricedLevelsCount > 0 && zeroPricedActiveLevels.length === 0 ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300' : 'border-amber-500/50 bg-amber-950/60 text-amber-200'}`}>
            {pricedLevelsCount} Level{pricedLevelsCount === 1 ? '' : 's'} Priced{zeroPricedActiveLevels.length > 0 ? ` · $0 on L${zeroPricedActiveLevels.slice(0, 5).join(', L')}` : ''}
          </span>
          {sheet.id && sheet.pdf_storage_path ? (
            <a
              href={getRateSheetPdfHref(sheet.id)}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open stored Rate Sheet PDF (${sheet.pdf_file_name || 'rate-sheet.pdf'}) in new tab`}
              className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-950/60 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-900/70 hover:underline"
            >
              <FileText className="h-3 w-3" />
              <span>{sheet.pdf_file_name || 'Open Rate Sheet PDF'}</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          ) : pendingPdfFile ? (
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              <FileText className="h-3 w-3" />
              <span>PDF staged: {pendingPdfFile.name}</span>
            </span>
          ) : null}
          {linkedParentCba && (
            linkedParentCba.pdf_storage_path ? (
              <a
                href={getContractPdfHref(linkedParentCba.id)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open Parent CBA PDF (${linkedParentCba.pdf_file_name || linkedParentCba.title}) in new tab`}
                className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-950/70 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900 hover:underline"
              >
                <FileText className="h-3 w-3 text-amber-300" />
                <span>Inherits CBA: {linkedParentCba.title}</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            ) : (
              <span className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                Inherits CBA: {linkedParentCba.title}
              </span>
            )
          )}
          {statusMsg && (
            <span className={`font-bold ${statusMsg.startsWith('Error') || statusMsg.startsWith('Save failed') ? 'text-rose-400' : 'text-emerald-400'}`}>
              {statusMsg}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {typeof onOpenPrintPreview === 'function' && (
            <button
              type="button"
              onClick={onOpenPrintPreview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/70 bg-cyan-950/70 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 transition"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF Rate Sheet</span>
            </button>
          )}
          <button
            type="button"
            disabled={uploadingPdf || saving}
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-950/60 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>
              {uploadingPdf
                ? 'Uploading PDF...'
                : sheet.pdf_storage_path || pendingPdfFile
                  ? 'Replace PDF'
                  : 'Attach PDF'}
            </span>
          </button>
          <button type="button" disabled={saving} onClick={handleDelete} className="rounded-lg border border-rose-500/40 bg-rose-950/80 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-900 disabled:opacity-50">{sheet?.id ? 'Delete' : 'Discard Draft'}</button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('save_keep')}
            className="rounded-lg border border-emerald-400/70 bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/70 disabled:opacity-50"
          >
            {savingMode === 'save_keep' ? 'Saving...' : 'Save & Keep Editing'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('save_close')}
            className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {savingMode === 'save_close' ? 'Saving...' : 'Save & Close'}
          </button>
        </div>
      </div>

      {/* Front-and-Center Rate Sheet Basics: Name, Employer, Parent Master CBA, Term Dates */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-800/80 text-slate-100 p-3.5 rounded-lg border border-slate-700">
        <label className="md:col-span-2 font-medium text-xs space-y-1">
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
            <span>Rate Sheet Name *</span>
            <HelpBubble
              title="Rate Sheet Name"
              align="left"
              text="Clear display name shown in Dispatch and Steward dropdowns (for example: 'SAP Center 2026–2027' or 'Convention Center Trade Show 2026')."
            />
          </span>
          <input className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100 text-sm focus:border-cyan-400 focus:outline-none"
            value={sheet.contract_name ?? sheet.name ?? ''} onChange={e => setField('contract_name', e.target.value)} />
        </label>
        <div className="font-medium text-xs space-y-1">
          <label className="block space-y-1">
            <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
              <span>Employer</span>
              <HelpBubble
                title="Signatory Employer"
                align="left"
                text="Links this Rate Sheet to the employer or venue operator. Used to auto-filter Rate Sheets when creating new jobs."
              />
            </span>
            <select
              className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100 text-sm [color-scheme:dark]"
              value={sheet.employer_id || ''}
              onChange={(e) => {
                setStatusMsg(null);
                if (typeof onChange === 'function') {
                  onChange({
                    ...sheet,
                    employer_id: e.target.value || null,
                    _autoMatchedEmployer: false,
                    _seededFieldKeys: (sheet._seededFieldKeys || []).filter((k) => k !== 'employer_id'),
                  });
                }
              }}
            >
              <option value="">-- Select Employer --</option>
              {(employers || []).map((em) => (
                <option key={em.id} value={em.id}>
                  {em.legal_name || em.company_name || em.name || em.company || em.id}
                </option>
              ))}
            </select>
          </label>
          {sheet._detectedEmployerName && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              {sheet.employer_id && sheet._autoMatchedEmployer ? (
                <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-semibold text-emerald-300">
                  Auto-matched from PDF: {sheet._detectedEmployerName}
                </span>
              ) : !sheet.employer_id ? (
                <>
                  <span className="rounded border border-amber-500/50 bg-amber-950/60 px-1.5 py-0.5 font-semibold text-amber-200">
                    Detected: {sheet._detectedEmployerName}
                    {sheet._isMultiEmployer ? ' (Multi-Employer / Area)' : ''}
                  </span>
                  {!sheet._isMultiEmployer && (
                    <button
                      type="button"
                      disabled={addingEmployer}
                      onClick={() => void handleQuickAddDetectedEmployer()}
                      className="rounded border border-cyan-400/60 bg-cyan-950/80 px-2 py-0.5 font-bold text-cyan-200 hover:bg-cyan-900 disabled:opacity-50"
                    >
                      {addingEmployer ? 'Adding...' : '+ Add Employer'}
                    </button>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>
        <label className="flex items-center gap-2 pt-5 font-semibold text-xs text-slate-200 cursor-pointer">
          <input type="checkbox" checked={sheet.is_active !== false} onChange={e => setField('is_active', e.target.checked)} className="accent-emerald-400" />
          <span>Active in Dispatch</span>
          <HelpBubble
            title="Active in Dispatch Dropdown"
            align="right"
            text="Keep checked so dispatchers see this Rate Sheet when creating or editing shows. Uncheck to archive older contract years without deleting historical payroll records."
          />
        </label>

        {/* Parent Master CBA Selector */}
        <div className="md:col-span-4 flex flex-wrap items-end gap-2.5 rounded-lg border border-cyan-500/40 bg-slate-900/75 p-2.5">
          <div className="flex-1 min-w-[240px] space-y-1">
            <label className="block font-semibold text-xs text-cyan-200 space-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span>Parent Master Contract (CBA)</span>
                <HelpBubble
                  title="Parent Master CBA"
                  align="left"
                  text="Links this Rate Sheet to its governing Master CBA. Automatically inherits baseline work rules, fringe percentages, and matching annual COLA raises—while keeping every Rate Sheet field editable."
                />
              </span>
              <select
                className="border border-cyan-500/50 p-1.5 w-full rounded bg-slate-950 text-slate-100 text-sm [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                value={sheet.parent_contract_id || ''}
                onChange={(e) => handleSelectParentCba(e.target.value)}
              >
                <option value="">None / One-Off Non-Contract</option>
                {(masterContracts || []).map((mc) => (
                  <option key={mc.id} value={mc.id}>
                    {mc.title}
                    {mc.contract_start_date || mc.contract_end_date
                      ? ` (${mc.contract_start_date || '?'} → ${mc.contract_end_date || '?'})`
                      : ''}
                    {mc.is_test ? ' [TEST]' : ''}
                  </option>
                ))}
              </select>
            </label>
            {sheet._autoMatchedParentCba && sheet.parent_contract_id && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-semibold text-emerald-300">
                  Auto-matched Parent CBA: {linkedParentCba?.title || sheet._matchedParentCbaTitle}
                </span>
              </div>
            )}
          </div>
          {(() => {
            const linkedParent = linkedParentCba;
            if (!linkedParent) return null;
            const parentDefaults = linkedParentDefaults;
            const ruleCount = Object.keys(parentDefaults.rules).length;
            const benefitCount = Object.keys(parentDefaults.benefits).length;
            const totalSeedableCount = ruleCount + benefitCount;
            return (
              <div className="flex flex-wrap items-center gap-2 pb-0.5 text-xs">
                {(linkedParent.contract_start_date || linkedParent.contract_end_date) && (
                  <span className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2 py-1 font-mono text-[11px] text-cyan-200">
                    CBA Term: {linkedParent.contract_start_date || '?'} &rarr; {linkedParent.contract_end_date || '?'}
                  </span>
                )}
                {totalSeedableCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const { nextSheet, seededLabels } = applyParentCbaSeedToDraft(
                        {
                          ...sheet,
                          _seededRuleKeys: Object.keys(parentDefaults.rules),
                          _seededFieldKeys: [
                            'min_call_hours',
                            'meal_penalty_trigger_hours',
                            'turnaround_window_hours',
                            'vac_plan_rate',
                            'flex_plan_rate',
                            'ret_plan_rate',
                            'training_fund_rate',
                            'dues_rate',
                            'employer_id',
                            'contract_start_date',
                            'contract_end_date',
                          ],
                          _explicitRuleKeys: [],
                        },
                        linkedParent
                      );
                      if (typeof onChange === 'function') onChange(nextSheet);
                      setStatusMsg(
                        `Re-imported ${seededLabels.join(', ') || 'baseline defaults'} from "${linkedParent.title}" (all fields editable).`
                      );
                    }}
                    className="rounded border border-amber-400/60 bg-amber-950/60 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-900"
                  >
                    Re-Seed CBA Defaults ({ruleCount} rule{ruleCount === 1 ? '' : 's'}
                    {benefitCount > 0 ? ` · ${benefitCount} benefit${benefitCount === 1 ? '' : 's'}` : ''})
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        <label className="md:col-span-1 font-semibold text-xs text-slate-200 space-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span>Effective Start Date</span>
            <HelpBubble
              title="Effective Start Date"
              align="left"
              text="First date these wage rates take effect. Used to automatically match the right annual COLA raise from the linked Master CBA."
            />
          </span>
          <input type="date" className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100 text-sm [color-scheme:dark]"
            value={sheet.contract_start_date || ''} onChange={e => setField('contract_start_date', e.target.value || null)} />
        </label>
        <label className="md:col-span-1 font-semibold text-xs text-slate-200 space-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span>Effective End Date</span>
            <HelpBubble
              title="Effective End Date"
              align="left"
              text="Expiration date for this annual wage schedule. Powers the Renewal Radar countdown and Expired filter."
            />
          </span>
          <input type="date" className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100 text-sm [color-scheme:dark]"
            value={sheet.contract_end_date || ''} onChange={e => setField('contract_end_date', e.target.value || null)} />
        </label>
        <label className="md:col-span-2 font-semibold text-xs text-slate-200 space-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span>Printable Rate Sheet Layout</span>
            <HelpBubble
              title="Printable Rate Sheet Layout"
              align="right"
              text="Choose the single-page print layout used when you click Print / PDF Rate Sheet: Level-Based Schedule (Levels 1–3 + ETCP Head Rigger + Job Titles) or Department & Performance Call Schedule."
            />
          </span>
          <select
            aria-label="Printable Rate Sheet Layout"
            className="border border-cyan-500/50 p-1.5 w-full rounded bg-slate-900 text-cyan-200 text-sm [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            value={normalizePrintTemplateStyle(sheet.print_template_style ?? rawContractRules.print_template_style)}
            onChange={(e) => {
              const nextStyle = normalizePrintTemplateStyle(e.target.value);
              const nextRules = { ...rawContractRules, print_template_style: nextStyle };
              setStatusMsg(null);
              if (typeof onChange === 'function') {
                onChange({
                  ...sheet,
                  print_template_style: nextStyle,
                  rules_json: nextRules,
                  parsing_rules: nextRules,
                });
              }
            }}
          >
            {PRINT_TEMPLATE_STYLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Collapsible Advanced Overtime / Meal / Fringe Rules & Import Behavior */}
      <div className="rounded-xl border-2 border-cyan-500/60 bg-slate-900/90 shadow-md shadow-cyan-950/30 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRulesDetails((v) => !v)}
              aria-expanded={showRulesDetails}
              className={`inline-flex items-center gap-2 rounded-lg border-2 px-3.5 py-1.5 text-xs font-extrabold transition shadow-sm ${
                showRulesDetails
                  ? 'border-cyan-400 bg-slate-950 text-cyan-200 hover:bg-cyan-950/70 hover:text-white'
                  : 'border-cyan-300 bg-cyan-400 text-slate-950 shadow-cyan-500/25 hover:bg-cyan-300'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span>{showRulesDetails ? 'Hide Rules Details' : 'Show Rules Details'}</span>
              {showRulesDetails ? (
                <ChevronUp className="h-4 w-4 shrink-0 stroke-[2.5]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 stroke-[2.5]" />
              )}
            </button>
            <HelpBubble
              title="Overtime, Meal, Fringe & Import Rules"
              align="left"
              text="Collapsed by default so your Master CBA link, scheduled wage raises, and Level 1–30 wages stay front and center. Click Show Rules Details to edit 6th/7th-day tracking, Minimum Call, Overtime/Double-Time windows, Meal Penalty, Turnaround, Benefit Fringes, or Call-Sheet Import behavior."
            />
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                isConsecutiveOff
                  ? 'border-slate-600 bg-slate-900 text-slate-400'
                  : 'border-amber-400/70 bg-amber-950/70 text-amber-200'
              }`}
            >
              6th/7th Day: {consecutiveScopeLabel}
            </span>
            {isAllHandsDefault && (
              <span className="rounded-full border border-amber-400 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200">
                All-Hands
              </span>
            )}
            {isConsolidated && (
              <span className="rounded-full border border-emerald-400/70 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                Single Daily Row: In + Show + Out
              </span>
            )}
            <span className="rounded-full border border-cyan-500/40 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
              Min Call: {minCallHours}h
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
              OT After {dailyOtHours}h &bull; Meal {mealHours}h &bull; Turnaround {turnaroundHours}h
            </span>
            {benefitSummaryBits.length > 0 && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                {benefitSummaryBits.join(' • ')}
              </span>
            )}
            {missingBenefitLabels.length > 0 && (
              <span className="rounded-full border border-rose-500/70 bg-rose-950 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                Missing / 0% Benefit: {missingBenefitLabels.join(', ')}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            {Object.keys(rawContractRules).length > 0
              ? `${Object.keys(rawContractRules).length} custom rule override${Object.keys(rawContractRules).length === 1 ? '' : 's'}`
              : 'Using Master CBA / Local defaults'}
          </span>
        </div>

        {showRulesDetails && (
          <div className="space-y-4 border-t border-slate-800 p-3.5">
            {/* Core Pay & Overtime Windows */}
            <details open className="group border border-slate-700 rounded-lg p-3 space-y-3 bg-slate-950/60">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                <h4 className="font-semibold text-amber-300 flex items-center gap-1.5 text-xs">
                  <span>Overtime, Meal Penalty, Turnaround &amp; Work Rules</span>
                  <HelpBubble
                    title="Overtime, Meal & Turnaround Rules"
                    align="left"
                    text="Controls Steward Grid warnings and payroll multipliers for this Rate Sheet. Values not customized here automatically inherit from the linked Parent Master CBA or your local's default settings."
                  />
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                    {Object.keys(rawContractRules).length > 0
                      ? `${Object.keys(rawContractRules).length} Rate Sheet Override(s)`
                      : 'Inheriting Defaults'}
                  </span>
                </h4>
                {Object.keys(rawContractRules).length > 0 && (
                  <button
                    type="button"
                    onClick={resetToGlobalRules}
                    className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Reset Work Rules to Defaults
                  </button>
                )}
              </summary>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="font-medium space-y-1">
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <span>Min Call Hours</span>
                    <HelpBubble
                      title="Minimum Call Hours"
                      align="left"
                      text="Guaranteed minimum hours paid per work call (typically 4 hours)."
                    />
                  </span>
                  <input type="number" step="0.5" className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100"
                    value={sheet.min_call_hours ?? 4} onChange={e => setField('min_call_hours', Number(e.target.value))} />
                </label>
                <label className="font-medium space-y-1">
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <span>Default Billing Mode</span>
                    <HelpBubble
                      title="Default Billing Mode"
                      align="left"
                      text="Choose whether calls under this Rate Sheet default to Hourly (ST/OT/DT) or flat Performance / Show Call pay."
                    />
                  </span>
                  <select className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-slate-100 [color-scheme:dark]"
                    value={sheet.default_billing_mode || 'hourly'} onChange={e => setField('default_billing_mode', e.target.value)}>
                    <option value="hourly">Hourly (ST / OT / DT)</option>
                    <option value="show_call">Performance / Show Call</option>
                  </select>
                </label>
                <label className="font-medium space-y-1">
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <span>Hour Increment</span>
                    <HelpBubble
                      title="Steward Grid Hour Increment"
                      align="right"
                      text="Controls rounding steps for timesheet hour entry (whole 1.0 hr vs. half-hour 0.5 hr increments)."
                    />
                  </span>
                  <select className="border border-slate-700 p-1.5 w-full rounded bg-slate-900 text-cyan-200 [color-scheme:dark]" value={Number(cba.hour_increment || 1)} onChange={e => setCba('hour_increment', Number(e.target.value))}>
                    <option value={1}>1.0 hr (Full Hours)</option>
                    <option value={0.5}>0.5 hr (Half Hours)</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-3 items-center text-xs">
                <label className="flex items-center gap-1">Overnight DT Start <input className={`border p-1 rounded w-20 bg-slate-900 text-slate-100 ${hasContractRuleOverride('overnight_dt_start') ? 'border-amber-400' : 'border-slate-700'}`} value={cba.overnight_dt_start || '00:00'} onChange={e => setCba('overnight_dt_start', e.target.value)} /></label>
                <label className="flex items-center gap-1">End <input className={`border p-1 rounded w-20 bg-slate-900 text-slate-100 ${hasContractRuleOverride('overnight_dt_end') ? 'border-amber-400' : 'border-slate-700'}`} value={cba.overnight_dt_end || '07:00'} onChange={e => setCba('overnight_dt_end', e.target.value)} /></label>
                <label className="flex items-center gap-1">OT After (hr) <input type="number" step="0.5" className="border border-slate-700 p-1 rounded w-16 bg-slate-900 text-slate-100" value={cba.daily_ot_after_hours ?? 8} onChange={e => setCba('daily_ot_after_hours', Number(e.target.value || 8))} /></label>
                <label className="flex items-center gap-1">DT After (hr) <input type="number" step="0.5" className="border border-slate-700 p-1 rounded w-16 bg-slate-900 text-slate-100" value={cba.daily_dt_after_hours ?? 12} onChange={e => setCba('daily_dt_after_hours', Number(e.target.value || 12))} /></label>
                <label className="flex items-center gap-1">Meal After (hr) <input type="number" step="0.5" className="border border-slate-700 p-1 rounded w-16 bg-slate-900 text-slate-100" value={cba.meal_penalty_after_hours ?? sheet.meal_penalty_trigger_hours ?? 5} onChange={e => setCba('meal_penalty_after_hours', Number(e.target.value || 5))} /></label>
                <label className="flex items-center gap-1">Turnaround (hr) <input type="number" step="0.5" className="border border-slate-700 p-1 rounded w-16 bg-slate-900 text-slate-100" value={cba.turnaround_hours ?? sheet.turnaround_window_hours ?? 8} onChange={e => setCba('turnaround_hours', Number(e.target.value || 8))} /></label>
                <button
                  type="button"
                  onClick={() => {
                    const extracted = extractRulesFromText(sheet.notes);
                    const count = Object.keys(extracted).length;
                    if (!count) { setStatusMsg('No structured rules detected in Contract Notes.'); return; }
                    const nextRules = { ...rawContractRules, ...extracted };
                    if (typeof onChange === 'function') {
                      onChange({
                        ...sheet,
                        min_call_hours: extracted.min_call_hours ?? sheet.min_call_hours,
                        rules_json: nextRules,
                        parsing_rules: nextRules,
                      });
                    }
                    setStatusMsg(`Auto-extracted ${count} work rule(s) from Notes!`);
                  }}
                  className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900"
                >
                  Extract Rules from Notes
                </button>
                <label className="flex items-center gap-1"><input type="checkbox" checked={cba.alert_6th_day !== false} onChange={e => setCba('alert_6th_day', e.target.checked)} />6th Day Alert</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={cba.alert_7th_day !== false} onChange={e => setCba('alert_7th_day', e.target.checked)} />7th Day Alert</label>
                <label className="flex items-center gap-1.5 font-semibold text-cyan-300">
                  <span>6th/7th Tracking:</span>
                  <select
                    className={`border p-1 rounded bg-slate-900 text-cyan-200 [color-scheme:dark] ${hasContractRuleOverride('consecutive_day_scope') ? 'border-amber-400' : 'border-slate-700'}`}
                    value={normalizeConsecutiveDayScope(cba.consecutive_day_scope, 'BOTH')}
                    onChange={e => setCba('consecutive_day_scope', e.target.value)}
                  >
                    <option value="OFF">Off</option>
                    <option value="EMPLOYER">Employer-Wide</option>
                    <option value="NAMED_EVENT">Matching / Similar Event Names</option>
                    <option value="BOTH">Both</option>
                  </select>
                  {!hasContractRuleOverride('consecutive_day_scope') &&
                    Boolean(linkedParentDefaults.rules.consecutive_day_scope) && (
                      <span className="rounded bg-cyan-950/70 border border-cyan-500/40 px-1.5 py-0.5 text-[10px] font-normal text-cyan-200">
                        Inherited from CBA
                      </span>
                    )}
                  <HelpBubble
                    title="6th & 7th Consecutive-Day Scope"
                    align="right"
                    text="Controls Steward 6th/7th-day warning badges: Off disables alerts; Employer-Wide counts consecutive days across all shows under this Employer (muted badge); Matching / Similar Event Names counts multi-venue consecutive days across shows with matching or similar event names or a shared Event Series tag (flashy badge); Both tracks both scopes. Inherits from the linked Master CBA unless overridden."
                  />
                </label>
                <input placeholder="Custom Rule Key" className="border border-slate-700 p-1 rounded bg-slate-900 text-slate-100" value={newRuleKey} onChange={e => setNewRuleKey(e.target.value)} />
                <input placeholder="Value" className="border border-slate-700 p-1 rounded w-24 bg-slate-900 text-slate-100" value={newRuleVal} onChange={e => setNewRuleVal(e.target.value)} />
                <button type="button" onClick={() => { if (newRuleKey.trim()) { setCba(newRuleKey.trim(), newRuleVal); setNewRuleKey(''); setNewRuleVal(''); } }} className="bg-slate-700 text-white px-2.5 py-1 rounded hover:bg-slate-600">+ Add Custom Rule</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                    <span>Call-Sheet Import Instructions</span>
                    <HelpBubble
                      title="Call-Sheet Import Instructions"
                      align="left"
                      text="Optional plain-English notes guiding how call sheets for this employer should be interpreted during intake (for example: 'Treat A2 as Level 2' or 'Split Riggers into separate call')."
                    />
                  </span>
                  <textarea rows={2} placeholder="Call-sheet import instructions for this Rate Sheet..." className="border border-slate-700 p-2 w-full rounded bg-slate-900 text-slate-100" value={sheet.import_rules || ''} onChange={e => setField('import_rules', e.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                    <span>Contract Notes &amp; Work Rule Clauses</span>
                    <HelpBubble
                      title="Contract Notes"
                      align="right"
                      text="Special turnaround, meal, holiday, or parking clauses for Stewards and Payroll admins."
                    />
                  </span>
                  <textarea rows={2} placeholder="Contract notes, turnaround clauses, holiday rules..." className="border border-slate-700 p-2 w-full rounded bg-slate-900 text-slate-100" value={sheet.notes || ''} onChange={e => setField('notes', e.target.value)} />
                </label>
              </div>
            </details>

            {/* Benefits & Fringe Percentages */}
            <details className="group border border-slate-700 rounded-lg p-3 space-y-2.5 bg-slate-950/60">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                <h4 className="font-semibold text-amber-300 inline-flex items-center gap-1.5 text-xs">
                  <span>Benefits &amp; Fringe Percentages</span>
                  <HelpBubble
                    title="Benefits & Fringe Percentages"
                    align="left"
                    text="Enter benefit contribution rates as decimals (e.g., 0.06 for 6%, 0.14 for 14%). Check '0% Exempt' if a specific fund does not apply to this Rate Sheet."
                  />
                </h4>
                {missingBenefitLabels.length > 0 && (
                  <span className="rounded bg-rose-600/90 px-2.5 py-0.5 text-xs font-extrabold text-white">
                    MISSING / 0 RATE: {missingBenefitLabels.join(', ')}
                  </span>
                )}
              </summary>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {benefitFields.map(([k, lbl]) => {
                  const isMissing = !cba[`exempt_${k}`] && (sheet[k] === null || sheet[k] === undefined || sheet[k] === '' || Number(sheet[k]) <= 0);
                  return (
                    <div key={k} className={`rounded p-1.5 border ${isMissing ? 'border-2 border-rose-500 bg-rose-950/50' : 'border-slate-800 bg-slate-900/40'}`}>
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className={isMissing ? 'font-bold text-rose-300' : 'text-slate-200'}>{lbl}</span>
                        {isMissing && <span className="text-[10px] font-black text-rose-400">0%!</span>}
                      </div>
                      <input type="number" step="0.0001" placeholder="0.00"
                        className={`border p-1.5 w-full rounded mt-1 text-slate-100 text-xs ${isMissing ? 'border-rose-400 bg-rose-950/80 font-bold text-rose-100' : 'border-slate-700 bg-slate-900'}`}
                        value={sheet[k] ?? ''} onChange={e => setField(k, e.target.value === '' ? null : Number(e.target.value))} />
                      <label className="mt-1 flex items-center gap-1 text-[10px] text-slate-400 cursor-pointer">
                        <input type="checkbox" checked={!!cba[`exempt_${k}`]} onChange={e => setCba(`exempt_${k}`, e.target.checked)} />
                        0% Exempt
                      </label>
                    </div>
                  );
                })}
              </div>
              <CustomBenefitsEditor
                title="Additional Configurable Benefit Funds (Custom / Multi-Local)"
                subtitle="Supports % Gross, % Straight-Time, Flat $/Hr, and Flat $/Call with taxable flags."
                benefits={Array.isArray(sheet.custom_benefits) ? (sheet.custom_benefits as CustomBenefitDefinition[]) : []}
                globalDefaults={
                  Array.isArray(orgDefaults?.default_custom_benefits)
                    ? (orgDefaults.default_custom_benefits as CustomBenefitDefinition[])
                    : []
                }
                onChange={(next) => setField('custom_benefits', next)}
              />
            </details>

            {/* Call & Crew Continuity */}
            <details className="group border border-emerald-500/40 rounded-lg p-3 space-y-2 bg-slate-950/60">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden font-semibold text-emerald-300 inline-flex items-center gap-1.5 text-xs">
                <span>Call &amp; Crew Continuity</span>
                <HelpBubble
                  title="Call & Crew Continuity"
                  align="left"
                  text="When ON, the same technician is entered ONCE per day: Load-In start time is the primary dispatchable call (covering In and Out), Show Calls are recorded as assignable Sho# counts, and separate dispatch rows are created only for show-only roles, extra headcount, or lines flagged Separate Out / Replacement Crew. Inherits from the linked Master CBA / Local defaults unless changed here."
                />
              </summary>
              <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-cyan-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConsolidated}
                  onChange={(e) => setContinuity(e.target.checked)}
                  className="accent-emerald-400"
                />
                <span>Consolidate In / Show / Out Crew into One Daily Row</span>
                {!hasContractRuleOverride('consolidate_in_show_out_crew') && (
                  <span className="rounded border border-cyan-500/40 bg-cyan-950/60 px-1.5 py-0.5 text-[10px] font-normal text-cyan-200">
                    Inherited default
                  </span>
                )}
              </label>
            </details>

            {/* Dispatch & Call-Sheet Import Behavior Toggles */}
            <details className="group border border-slate-700 rounded-lg p-3 space-y-2 bg-slate-950/60">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden font-semibold text-amber-300 inline-flex items-center gap-1.5 text-xs">
                <span>Dispatch &amp; Call-Sheet Import Behavior Toggles</span>
                <HelpBubble
                  title="Dispatch & Import Behavior"
                  align="left"
                  text="Controls how call sheets uploaded for shows using this Rate Sheet are split into labor call lines during job intake."
                />
              </summary>
              <div className="flex flex-wrap gap-6 rounded border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs">
                <label className="flex items-center gap-2 font-semibold text-cyan-300 cursor-pointer">
                  <input type="checkbox" checked={cba.expand_shorthand !== false} onChange={e => setCba('expand_shorthand', e.target.checked)} />
                  <span>Expand Stagehand Abbreviations</span>
                  <HelpBubble
                    title="Expand Stagehand Abbreviations"
                    align="left"
                    text="Automatically translates common call-sheet shorthand (Carp, Elec, Aud, Vid, Rig, Fork) into your local's full position titles during intake. Uncheck to keep role names verbatim."
                  />
                </label>
                <label className="flex items-center gap-2 font-semibold text-cyan-300 cursor-pointer">
                  <input type="checkbox" checked={!!sheet.split_by_room_silo} onChange={e => setField('split_by_room_silo', e.target.checked)} />
                  <span>Split Calls by Room / Silo</span>
                  <HelpBubble
                    title="Split Calls by Room / Silo"
                    align="right"
                    text="Keeps separate call lines per ballroom, hall, or stage area when a call sheet groups labor by room instead of combining identical call times."
                  />
                </label>
              </div>
              <div className="rounded border border-amber-500/40 bg-slate-900/90 p-2.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 font-semibold text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAllHandsDefault}
                      onChange={(e) => {
                        const on = e.target.checked;
                        const nextRules = { ...rawContractRules, all_hands_default: on };
                        const nextExplicitRules = Array.from(
                          new Set([...(sheet._explicitRuleKeys || []), 'all_hands_default'])
                        );
                        const nextSeededRules = (sheet._seededRuleKeys || []).filter(
                          (rk) => rk !== 'all_hands_default'
                        );
                        setStatusMsg(null);
                        if (typeof onChange === 'function') {
                          onChange({
                            ...sheet,
                            collapse_l2_to_all_hands: on,
                            allow_all_hands_toggle: on,
                            rules_json: nextRules,
                            parsing_rules: nextRules,
                            _explicitRuleKeys: nextExplicitRules,
                            _seededRuleKeys: nextSeededRules,
                          });
                        }
                      }}
                      className="accent-amber-400"
                    />
                    <span>All-Hands Contract by Default</span>
                    <HelpBubble
                      title="All-Hands Contract by Default"
                      align="left"
                      text="Automatically enables Convert to All-Hands whenever this Rate Sheet is selected on New Job Intake or Job Details. Maps standard crew calls to the unified All-Hands / Level 1 rate while preserving Steward and Head Rigger exceptions."
                    />
                  </label>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                      isAllHandsDefault
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {isAllHandsDefault ? 'All-Hands Default ON' : 'Standard Roles Default'}
                  </span>
                </div>
                {isAllHandsDefault && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <span>All-Hands Base Position:</span>
                      <HelpBubble
                        title="Unified All-Hands Position"
                        align="left"
                        text="Choose which position receives converted standard crew calls (defaults to Hand — Level 1)."
                      />
                    </span>
                    <select className="border border-slate-700 px-2.5 py-1 rounded bg-slate-800 text-slate-100 [color-scheme:dark]"
                      value={sheet.all_hands_position_id || ''}
                      onChange={e => setField('all_hands_position_id', e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Default: Hand (Level 1)</option>
                      {(positions || []).map((p) => <option key={p.id} value={p.id}>{p.position_title} (L{p.level_number || 1})</option>)}
                    </select>
                  </div>
                )}
                {(() => {
                  const exemptIds: string[] = Array.isArray(rawContractRules.all_hands_exempt_position_ids)
                    ? (rawContractRules.all_hands_exempt_position_ids as Array<string | number>).map(String)
                    : [];
                  const updateExempt = (nextIds: string[]) => {
                    const nextRules = { ...rawContractRules, all_hands_exempt_position_ids: nextIds };
                    if (typeof onChange === 'function') {
                      onChange({ ...sheet, rules_json: nextRules, parsing_rules: nextRules });
                    }
                  };
                  return (
                    <div className="space-y-2 rounded-lg border border-amber-500/30 bg-slate-950/60 p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-amber-200">
                          All-Hands Exempt Positions (Keep Separate Rate &amp; Title):
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const defaults = (positions || [])
                                .filter((p) => /\b(stewards?|crew\s+chiefs?|head\s+riggers?|riggers?|up\s+riggers?|down\s+riggers?|loaders?|fork\s*ops?|forklifts?)\b/i.test(String(p.position_title || '')))
                                .map((p) => String(p.id));
                              updateExempt(Array.from(new Set([...exemptIds, ...defaults])));
                            }}
                            className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
                          >
                            + Seed Standard Exceptions
                          </button>
                          <select
                            aria-label="Add All-Hands Exempt Position"
                            value=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              updateExempt(Array.from(new Set([...exemptIds, String(e.target.value)])));
                            }}
                            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 [color-scheme:dark]"
                          >
                            <option value="">+ Add Exempt Skill / Position...</option>
                            {(positions || [])
                              .filter((p) => !exemptIds.includes(String(p.id)))
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.position_title} (L{p.level_number || 1})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {exemptIds.length === 0 ? (
                          <span className="text-[11px] text-slate-400">
                            No custom bubbles set (using built-in Steward, Crew Chief, Rigger, Loader &amp; Fork Op exceptions). Click + Seed Standard Exceptions or pick any skill above.
                          </span>
                        ) : (
                          exemptIds.map((pid) => {
                            const pos = (positions || []).find((p) => String(p.id) === pid);
                            return (
                              <span
                                key={pid}
                                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-100"
                              >
                                <span>{pos ? `${pos.position_title} (L${pos.level_number || 1})` : `Position #${pid}`}</span>
                                <button
                                  type="button"
                                  aria-label={`Remove ${pos?.position_title || pid}`}
                                  onClick={() => updateExempt(exemptIds.filter((x) => x !== pid))}
                                  className="rounded-full px-1 text-amber-300 hover:bg-amber-400/30 hover:text-white"
                                >
                                  &times;
                                </button>
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </details>

            {/* Optional Per-Rate-Sheet Employer Cover Sheet Footer Overrides */}
            <div className="border border-slate-700 rounded-lg p-3 space-y-2.5 bg-slate-950/60 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-cyan-300 inline-flex items-center gap-1.5">
                  <span>Employer Cover Sheet Footer Overrides (Optional)</span>
                  <HelpBubble
                    title="Per-Rate-Sheet Cover Sheet Overrides"
                    align="left"
                    text="Leave blank to inherit your Local's default text from Report & Cover Sheet Defaults above. Enter custom language here only when this specific Rate Sheet requires different certification or payment instructions."
                  />
                </h4>
                {Boolean(
                  sheet.cover_sheet_certification_text ||
                    sheet.cover_sheet_payment_instruction ||
                    rawContractRules.cover_sheet_certification_text ||
                    rawContractRules.cover_sheet_payment_instruction
                ) && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextRules = { ...rawContractRules };
                      delete nextRules.cover_sheet_certification_text;
                      delete nextRules.cover_sheet_payment_instruction;
                      if (typeof onChange === 'function') {
                        onChange({
                          ...sheet,
                          cover_sheet_certification_text: null,
                          cover_sheet_payment_instruction: null,
                          rules_json: nextRules,
                          parsing_rules: nextRules,
                        });
                      }
                    }}
                    className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Clear Overrides (Use Local Default)
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">
                    Certification &amp; 15-Day Payment Paragraphs Override
                  </span>
                  <textarea
                    rows={3}
                    placeholder="Leave blank to inherit Local default certification & trust remittance paragraphs..."
                    className="border border-slate-700 p-2 w-full rounded bg-slate-900 text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    value={String(
                      sheet.cover_sheet_certification_text ??
                        rawContractRules.cover_sheet_certification_text ??
                        ''
                    )}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nextRules = {
                        ...rawContractRules,
                        cover_sheet_certification_text: val.trim() ? val : null,
                      };
                      setStatusMsg(null);
                      if (typeof onChange === 'function') {
                        onChange({
                          ...sheet,
                          cover_sheet_certification_text: val || null,
                          rules_json: nextRules,
                          parsing_rules: nextRules,
                        });
                      }
                    }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">
                    PAYMENT INSTRUCTION Box Override
                  </span>
                  <textarea
                    rows={3}
                    placeholder="Leave blank to inherit Local default PAYMENT INSTRUCTION box text..."
                    className="border border-slate-700 p-2 w-full rounded bg-slate-900 text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    value={String(
                      sheet.cover_sheet_payment_instruction ??
                        rawContractRules.cover_sheet_payment_instruction ??
                        ''
                    )}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nextRules = {
                        ...rawContractRules,
                        cover_sheet_payment_instruction: val.trim() ? val : null,
                      };
                      setStatusMsg(null);
                      if (typeof onChange === 'function') {
                        onChange({
                          ...sheet,
                          cover_sheet_payment_instruction: val || null,
                          rules_json: nextRules,
                          parsing_rules: nextRules,
                        });
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="sticky bottom-2 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-950/95 px-4 py-2.5 shadow-xl backdrop-blur">
        <span className="text-xs font-semibold text-slate-300">
          {statusMsg ? statusMsg : 'Editing Rate Sheet — save changes when ready'}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleDelete}
            className="rounded-lg border border-rose-500/40 bg-rose-950/80 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-900 disabled:opacity-50"
          >
            {sheet?.id ? 'Delete' : 'Discard Draft'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('save_keep')}
            className="rounded-lg border border-emerald-400/70 bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/70 disabled:opacity-50"
          >
            {savingMode === 'save_keep' ? 'Saving...' : 'Save & Keep Editing'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('save_close')}
            className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {savingMode === 'save_close' ? 'Saving...' : 'Save & Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
