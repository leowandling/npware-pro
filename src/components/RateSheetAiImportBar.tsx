'use client'
import { useRef, useState } from 'react'
import { FileUp, Loader2 } from 'lucide-react'
import { createClient } from '@supabase/supabase-js'
import { HelpBubble } from '@/components/HelpBubble'
import { matchEmployerByName, type EmployerCandidate } from '@/lib/employerMatch'
import {
  extractParentCbaDefaults,
  matchMasterContract,
  type AnnualWageIncrease,
  type BenefitRateFieldKey,
  type MasterContractSummaryRef,
} from '@/lib/masterContracts'
import type { CustomBenefitDefinition } from '@/lib/payrollMath'
import type { DraftOverrideItem, PositionRef } from '@/lib/rateSheetOverrides'
import { normalizeExtractedRules } from '@/lib/rateSheetRules'
import { buildFull30NormalizedLevels } from '@/lib/rateSheetParserNormalize'
import { normalizeRoleKey } from '@/lib/rateSheetOverrides'
import type { Json } from '@/lib/supabase'
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export interface LevelRateInput {
  id?: string | number | null
  contract_id?: string | number | null
  level_number: number | string
  label?: string | null
  level_name?: string | null
  base_pay_rate?: number | string | null
  ot_rate?: number | string | null
  dt_rate?: number | string | null
  show_call_rate?: number | string | null
}

export interface RateSheetDraft {
  id?: string | number | null
  contract_name?: string | null
  name?: string | null
  employer_id?: string | null
  parent_contract_id?: string | null
  is_active?: boolean | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  min_call_hours?: number | null
  meal_penalty_trigger_hours?: number | null
  turnaround_window_hours?: number | null
  default_billing_mode?: string | null
  allow_all_hands_toggle?: boolean | null
  all_hands_enabled?: boolean | null
  collapse_l2_to_all_hands?: boolean | null
  split_by_room_silo?: boolean | null
  all_hands_position_id?: number | string | null
  all_hands_level?: number | null
  vac_plan_rate?: number | string | null
  flex_plan_rate?: number | string | null
  ret_plan_rate?: number | string | null
  training_fund_rate?: number | string | null
  dues_rate?: number | string | null
  rules_json?: Record<string, unknown> | Json | null
  parsing_rules?: Record<string, unknown> | Json | null
  cba_rules?: Record<string, unknown> | Json | null
  custom_benefits?: CustomBenefitDefinition[] | Json | null
  import_rules?: string | null
  notes?: string | null
  print_template_style?: string | null
  cover_sheet_certification_text?: string | null
  cover_sheet_payment_instruction?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  last_cola_pct?: number | null
  _draftLevels?: LevelRateInput[]
  _draftMappings?: DraftOverrideItem[]
  _parsedLevelNumbers?: number[]
  _modifiedLevelNumbers?: number[]
  _parsedOverrideKeys?: string[]
  _detectedEmployerName?: string
  _employerMatchConfidence?: string
  _isMultiEmployer?: boolean
  _autoMatchedEmployer?: boolean
  _isDefaultDates?: boolean
  _seededFromParentCbaId?: string | null
  _seededFieldKeys?: string[]
  _seededRuleKeys?: string[]
  _explicitRuleKeys?: string[]
  _matchedParentCbaTitle?: string | null
  _autoMatchedParentCba?: boolean
  _preColaLevels?: LevelRateInput[] | null
  _appliedScheduledColaPct?: number | null
}

interface UnmatchedRole {
  raw_title?: string | null
  suggested_level?: number | string | null
  hourly_rate?: number | null
}

interface ParsedRateSheetData {
  contract_name?: string
  contract_start_date?: string
  contract_end_date?: string
  min_call_hours?: number
  meal_penalty_trigger_hours?: number
  turnaround_window_hours?: number
  vac_plan_rate?: number
  flex_plan_rate?: number
  ret_plan_rate?: number
  training_fund_rate?: number
  dues_rate?: number
  notes?: string
  levels?: LevelRateInput[]
  parsed_level_numbers?: number[]
  backfilled_from_roles?: boolean
  position_mappings?: DraftOverrideItem[]
  unmatched_roles?: UnmatchedRole[]
  multi_year_warning?: string | null
  rules_json?: Record<string, unknown> | null
  explicit_rules_json?: Record<string, unknown> | null
  explicit_benefit_keys?: BenefitRateFieldKey[]
  explicit_dates?: { start?: boolean; end?: boolean }
  detected_employer_name?: string
  employer_name?: string
  is_multi_employer?: boolean
  matched_employer_id?: string | number | null
  employer_match_confidence?: string
  matched_parent_contract_id?: string | null
  matched_parent_contract_title?: string | null
  parent_contract_match_confidence?: string
  parent_cba_seeded_fields?: string[]
  scheduled_cola?: AnnualWageIncrease | null
}

interface ParseRateSheetResponse {
  data?: ParsedRateSheetData
  error?: string
  model?: string
  excel_sheets?: string[]
  parsed_sheets?: string[]
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

export interface RateSheetAiImportBarProps {
  sheet?: RateSheetDraft | null
  createBaseDraft?: () => RateSheetDraft
  positions?: PositionRef[]
  employers?: EmployerCandidate[]
  masterContracts?: MasterContractSummaryRef[]
  onPdfPicked?: (file: File) => void
  onApply: (next: RateSheetDraft) => void
}

export function RateSheetAiImportBar({
  sheet = null,
  createBaseDraft,
  positions = [],
  employers = [],
  masterContracts = [],
  onPdfPicked,
  onApply,
}: RateSheetAiImportBarProps) {
  const [showPasteBox, setShowPasteBox] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [selectedFileName, setSelectedFileName] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [multiYearWarn, setMultiYearWarn] = useState<string | null>(null)
  const [unmatched, setUnmatched] = useState<UnmatchedRole[]>([])
  const [lastDraft, setLastDraft] = useState<RateSheetDraft | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [excelSheets, setExcelSheets] = useState<string[]>([])
  const [checkedSheets, setCheckedSheets] = useState<string[]>([])
  const [sheetFilter, setSheetFilter] = useState('')
  const [excelFile, setExcelFile] = useState<File | null>(null)

  const resolveBaseSheet = (preferFreshDraft: boolean): RateSheetDraft => {
    if (!preferFreshDraft && sheet) return sheet
    if (sheet && !sheet.id) return sheet
    if (typeof createBaseDraft === 'function') return createBaseDraft()
    const today = new Date().toISOString().slice(0, 10)
    const nextYr = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
    return {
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
    }
  }

  async function runImport(pickedFile?: File | null, pastedText?: string, selectedSheets?: string[]) {
    const f = pickedFile ?? null
    const t = (pastedText ?? text).trim()
    if (!f && !t) return
    // Auto-start a fresh draft when dropping/uploading a file (unless user is already editing an unsaved draft)
    const baseSheet = resolveBaseSheet(Boolean(f && sheet?.id))
    if (f) {
      setSelectedFileName(f.name)
      if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
        onPdfPicked?.(f)
      }
    }
    setBusy(true); setMsg('Parsing wage schedule into draft...')
    const fd = new FormData()
    if (f) fd.append('file', f)
    if (f && selectedSheets) fd.append('selected_sheets', JSON.stringify(selectedSheets))
    if (t) fd.append('text', t)
    if (baseSheet.parent_contract_id) fd.append('parent_contract_id', String(baseSheet.parent_contract_id))
    if (positions?.length) fd.append('positions', JSON.stringify(positions.map((p) => ({ title: p.position_title, level: p.level_number || 1 }))))
    const ctrl = new AbortController()
    const tmr = setTimeout(() => ctrl.abort(), 40000)
    let res: Response
    try {
      res = await fetch('/api/parse-ratesheet', { method: 'POST', body: fd, signal: ctrl.signal })
    } catch (e: unknown) {
      clearTimeout(tmr); setBusy(false)
      const errName = e && typeof e === 'object' && 'name' in e ? String((e as { name?: unknown }).name) : ''
      const errMsg = e instanceof Error ? e.message : (e && typeof e === 'object' && 'message' in e ? String((e as { message?: unknown }).message) : '')
      setMsg(errName === 'AbortError' ? 'Error: Timed out after 40s' : 'Error: ' + (errMsg || 'Network error'))
      return
    } finally { clearTimeout(tmr) }

    const json = (await res.json().catch(() => ({}))) as ParseRateSheetResponse
    if (!res.ok || !json.data) { setBusy(false); setMsg('Error: ' + (json.error || 'Parse failed')); return }
    const d = json.data
    if (f && /\.(xlsx|xls|xlsm|ods)$/i.test(f.name)) {
      const sheets = Array.isArray(json.excel_sheets) ? json.excel_sheets : []
      setExcelFile(f)
      setExcelSheets(sheets)
      if (!selectedSheets) setCheckedSheets(sheets)
    } else if (f) {
      setExcelFile(null)
      setExcelSheets([])
      setCheckedSheets([])
    }
    const otMult = Number(d.rules_json?.ot_multiplier || 1.5)
    const dtMult = Number(d.rules_json?.dt_multiplier || 2)
    const draftLevels: LevelRateInput[] = buildFull30NormalizedLevels(d.levels, {
      otMultiplier: otMult,
      dtMultiplier: dtMult,
    })
    const parsedLevelNumbers = Array.isArray(d.parsed_level_numbers) && d.parsed_level_numbers.length > 0
      ? d.parsed_level_numbers
      : draftLevels
          .filter((l) => Number(l.base_pay_rate || 0) > 0 || Number(l.show_call_rate || 0) > 0)
          .map((l) => Number(l.level_number))
    const draftMappings = Array.isArray(d.position_mappings) ? d.position_mappings : []
    const parsedOverrideKeys = draftMappings
      .map((pm) => normalizeRoleKey(String(pm.title || pm.position_title || '')))
      .filter(Boolean)
    const draftUnmatched = Array.isArray(d.unmatched_roles) ? d.unmatched_roles.filter((u) => String(u?.raw_title || '').trim()) : []
    setUnmatched(draftUnmatched)
    setMultiYearWarn(d.multi_year_warning || null)

    const detectedEmpName = String(d.detected_employer_name || d.employer_name || '').trim()
    const clientMatch = detectedEmpName ? matchEmployerByName(detectedEmpName, employers || []) : null
    const isMultiEmp = Boolean(d.is_multi_employer || clientMatch?.is_multi_employer)
    const pdfMatchedEmpId =
      !isMultiEmp && (d.matched_employer_id || clientMatch?.matched_employer_id)
        ? String(d.matched_employer_id || clientMatch?.matched_employer_id)
        : null
    const matchConfidence = d.employer_match_confidence || clientMatch?.confidence || 'none'

    // Match Parent Master CBA (preserving manual selection if already set, else server/client match)
    const clientCbaMatch = matchMasterContract({
      masterContracts: masterContracts || [],
      explicitParentContractId: baseSheet.parent_contract_id || d.matched_parent_contract_id || null,
      matchedEmployerId: pdfMatchedEmpId || baseSheet.employer_id || null,
      detectedEmployerName: detectedEmpName,
      contractName: d.contract_name || baseSheet.contract_name || null,
      effectiveStartDate: d.contract_start_date || baseSheet.contract_start_date || null,
    })
    const resolvedParentCba = clientCbaMatch.matched
    const resolvedParentId =
      baseSheet.parent_contract_id ||
      (d.matched_parent_contract_id ? String(d.matched_parent_contract_id) : null) ||
      (resolvedParentCba ? String(resolvedParentCba.id) : null)
    const autoMatchedParentCba = Boolean(!baseSheet.parent_contract_id && resolvedParentId)
    const parentDefaults = extractParentCbaDefaults(resolvedParentCba)

    const explicitRules = normalizeExtractedRules(d.explicit_rules_json ?? d.rules_json, d.notes)
    const serverMergedRules = normalizeExtractedRules(d.rules_json, d.notes)
    const baseRules = isPlainRecord(baseSheet.rules_json)
      ? baseSheet.rules_json
      : isPlainRecord(baseSheet.parsing_rules)
        ? baseSheet.parsing_rules
        : {}
    const mergedRules = {
      ...baseRules,
      ...parentDefaults.rules,
      ...serverMergedRules,
      ...explicitRules,
    }
    const explicitRuleKeys = Object.keys(explicitRules)
    const seededRuleKeys = Object.keys(parentDefaults.rules).filter(
      (k) => !Object.prototype.hasOwnProperty.call(explicitRules, k)
    )
    const extractedRuleCount = Object.keys(mergedRules).length

    const explicitBenefitSet = new Set<string>(Array.isArray(d.explicit_benefit_keys) ? d.explicit_benefit_keys : [])
    const seededFieldKeys: string[] = []
    const pickBenefit = (field: BenefitRateFieldKey): number => {
      const parsedVal = Number(d[field] ?? 0)
      if (parsedVal > 0 && (explicitBenefitSet.size === 0 || explicitBenefitSet.has(field))) {
        return parsedVal
      }
      if (parsedVal > 0) {
        seededFieldKeys.push(field)
        return parsedVal
      }
      const parentVal = parentDefaults.benefits[field]
      if (parentVal != null && parentVal > 0) {
        seededFieldKeys.push(field)
        return parentVal
      }
      return Number(baseSheet[field] ?? 0)
    }

    const hasManualEmployer = Boolean(baseSheet.employer_id)
    const effectiveMatchedEmpId = pdfMatchedEmpId || (!isMultiEmp ? parentDefaults.employer_id : null)
    const shouldAutoPrefillEmployer = Boolean(!hasManualEmployer && !isMultiEmp && effectiveMatchedEmpId)
    if (!hasManualEmployer && !pdfMatchedEmpId && parentDefaults.employer_id) {
      seededFieldKeys.push('employer_id')
    }

    const hasExplicitStart = Boolean(d.explicit_dates?.start && d.contract_start_date)
    const hasExplicitEnd = Boolean(d.explicit_dates?.end && d.contract_end_date)
    const nextStartDate =
      (hasExplicitStart ? d.contract_start_date : null) ||
      d.contract_start_date ||
      parentDefaults.contract_start_date ||
      baseSheet.contract_start_date ||
      null
    const nextEndDate =
      (hasExplicitEnd ? d.contract_end_date : null) ||
      d.contract_end_date ||
      parentDefaults.contract_end_date ||
      baseSheet.contract_end_date ||
      null
    if (!hasExplicitStart && parentDefaults.contract_start_date && nextStartDate === parentDefaults.contract_start_date) {
      seededFieldKeys.push('contract_start_date')
    }
    if (!hasExplicitEnd && parentDefaults.contract_end_date && nextEndDate === parentDefaults.contract_end_date) {
      seededFieldKeys.push('contract_end_date')
    }

    const summaryList = draftMappings.map((pm) => `${String(pm.title || pm.position_title || '').trim()} -> L${pm.level_number || 1}`)
    const nextPayload: RateSheetDraft = {
      ...baseSheet,
      contract_name: d.contract_name || baseSheet.contract_name,
      employer_id: shouldAutoPrefillEmployer ? effectiveMatchedEmpId : baseSheet.employer_id || null,
      parent_contract_id: resolvedParentId,
      contract_start_date: nextStartDate,
      contract_end_date: nextEndDate,
      min_call_hours: Number(
        d.min_call_hours ??
          explicitRules.min_call_hours ??
          parentDefaults.min_call_hours ??
          baseSheet.min_call_hours ??
          4
      ),
      meal_penalty_trigger_hours: Number(
        d.meal_penalty_trigger_hours ??
          explicitRules.meal_penalty_after_hours ??
          parentDefaults.meal_penalty_trigger_hours ??
          baseSheet.meal_penalty_trigger_hours ??
          5
      ),
      turnaround_window_hours: Number(
        d.turnaround_window_hours ??
          explicitRules.turnaround_hours ??
          parentDefaults.turnaround_window_hours ??
          baseSheet.turnaround_window_hours ??
          8
      ),
      vac_plan_rate: pickBenefit('vac_plan_rate'),
      flex_plan_rate: pickBenefit('flex_plan_rate'),
      ret_plan_rate: pickBenefit('ret_plan_rate'),
      training_fund_rate: pickBenefit('training_fund_rate'),
      dues_rate: pickBenefit('dues_rate'),
      rules_json: mergedRules,
      parsing_rules: mergedRules,
      notes: d.notes || baseSheet.notes,
      pdf_file_name:
        f && (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
          ? f.name
          : baseSheet.pdf_file_name || null,
      _draftLevels: draftLevels,
      _draftMappings: draftMappings,
      _parsedLevelNumbers: parsedLevelNumbers,
      _modifiedLevelNumbers: [],
      _parsedOverrideKeys: parsedOverrideKeys,
      _detectedEmployerName: detectedEmpName,
      _employerMatchConfidence: matchConfidence,
      _isMultiEmployer: isMultiEmp,
      _autoMatchedEmployer: shouldAutoPrefillEmployer,
      _isDefaultDates: false,
      _seededFromParentCbaId: resolvedParentId,
      _seededFieldKeys: seededFieldKeys,
      _seededRuleKeys: seededRuleKeys,
      _explicitRuleKeys: explicitRuleKeys,
      _matchedParentCbaTitle: d.matched_parent_contract_title || resolvedParentCba?.title || null,
      _autoMatchedParentCba: autoMatchedParentCba,
      _preColaLevels: null,
      _appliedScheduledColaPct: null,
    }
    onApply(nextPayload)
    setLastDraft(nextPayload)
    setBusy(false)
    const parentNote = resolvedParentId
      ? ` • Master CBA: ${d.matched_parent_contract_title || resolvedParentCba?.title || 'Linked'}${
          d.scheduled_cola?.percent != null ? ` (Matched CBA COLA +${d.scheduled_cola.percent}%)` : ''
        }`
      : ''
    setMsg(`CHECK BEFORE APPLYING: ${parsedLevelNumbers.length} priced pay level${parsedLevelNumbers.length === 1 ? '' : 's'}, ${extractedRuleCount} work rules & ${draftMappings.length} role exceptions (${summaryList.join(', ') || 'none'})${parentNote} — review the side-by-side check below, edit anything that looks off, then click Apply.`)

  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const f = e.dataTransfer?.files?.[0]
        if (f) void runImport(f)
      }}
      className={`rounded-xl border-2 border-dashed p-4 text-xs space-y-2.5 transition ${
        dragging
          ? 'border-cyan-300 bg-cyan-950/50 shadow-lg shadow-cyan-500/20'
          : 'border-cyan-500/50 bg-[#0F1A2E] hover:border-cyan-400'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.jpg,.jpeg,.png,.webp,.pdf,.csv,.txt,.xlsx,.xls,.xlsm,.ods"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void runImport(f)
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <FileUp className="h-4 w-4 shrink-0 text-cyan-400" />
          <span className="text-sm font-extrabold text-cyan-200">Upload &amp; Parse Rate Sheet</span>
          <HelpBubble
            title="Upload & Parse Rate Sheet"
            align="left"
            text="Drop a Rate Sheet PDF, photo, or CSV here to automatically start a new draft and read Pay Levels 1–30, fringe percentages, work rules, and role exceptions. Nothing is saved to the database until you review and click Save Rate Sheet."
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] ${
              busy
                ? 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-200 animate-pulse'
                : 'border border-cyan-500/40 bg-slate-900 font-bold text-cyan-200'
            }`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{busy ? 'Parsing...' : 'Draft-First (Saves on Click)'}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200"
          >
            {showPasteBox ? 'Hide Paste Text' : 'Paste Text Instead'}
          </button>
        </div>
      </div>

      {/* Inviting Drag & Drop Bar */}
      <div
        onClick={() => {
          if (!busy) fileInputRef.current?.click()
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !busy) {
            e.preventDefault()
            fileInputRef.current?.click()
          }
        }}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 cursor-pointer transition ${
          dragging
            ? 'border-cyan-300 bg-cyan-900/40'
            : 'border-slate-700 bg-slate-950/90 hover:border-cyan-400/70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-cyan-400/60 bg-cyan-950 px-3 py-1 text-xs font-bold text-cyan-200">
            Browse...
          </span>
          <span className="truncate text-xs font-semibold text-slate-200">
            {selectedFileName
              ? `Selected: ${selectedFileName} — drop another Rate Sheet PDF/image to start a new draft`
              : 'Drop Rate Sheet PDF, photo, CSV, or Excel here or click Browse...'}
          </span>
        </div>
        <span className="text-[11px] font-medium text-slate-400">
          Auto-starts a new draft &bull; Attaches PDF on Save
        </span>
      </div>

      {busy ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border-2 border-amber-400 bg-amber-950/90 px-3 py-2 font-semibold text-amber-100"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
          <span>{msg || 'Parsing wage schedule into draft...'}</span>
        </div>
      ) : msg ? (
        <div
          className={`rounded-lg px-3 py-2 font-semibold ${
            msg.startsWith('Error')
              ? 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
              : 'bg-amber-950/90 text-amber-100 border-2 border-amber-400'
          }`}
        >
          {msg}
        </div>
      ) : null}

      {excelSheets.length > 1 && excelFile && (
        <div className="rounded-lg border border-cyan-500/50 bg-slate-950/80 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-cyan-200">
              Pick the agreement tabs to import ({checkedSheets.length} of {excelSheets.length} selected)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCheckedSheets(excelSheets)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-400/60"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setCheckedSheets([])}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-400/60"
              >
                Clear
              </button>
            </div>
          </div>
          {excelSheets.length > 8 && (
            <input
              type="text"
              value={sheetFilter}
              onChange={(e) => setSheetFilter(e.target.value)}
              placeholder="Search here"
              aria-label="Search tabs"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
            />
          )}
          <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
            {excelSheets
              .filter((n) => n.toLowerCase().includes(sheetFilter.trim().toLowerCase()))
              .map((n) => (
                <label key={n} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-slate-200 hover:bg-slate-900">
                  <input
                    type="checkbox"
                    checked={checkedSheets.includes(n)}
                    onChange={(e) =>
                      setCheckedSheets((prev) => (e.target.checked ? [...prev, n] : prev.filter((x) => x !== n)))
                    }
                  />
                  <span className="truncate">{n}</span>
                </label>
              ))}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy || checkedSheets.length === 0}
              aria-busy={busy}
              onClick={() => void runImport(excelFile, '', checkedSheets)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs transition ${
                busy
                  ? 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-200 animate-pulse cursor-wait'
                  : 'bg-cyan-400 text-slate-950 font-extrabold shadow-md shadow-cyan-500/25 hover:bg-cyan-300 disabled:opacity-50'
              }`}
            >
              {busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Parsing...</span>
                </>
              ) : (
                <span>AI Parse Selected Tabs</span>
              )}
            </button>
          </div>
        </div>
      )}

      {multiYearWarn && (
        <div className="rounded-lg border border-cyan-500/60 bg-cyan-950/50 px-3 py-1.5 font-semibold text-cyan-200">
          {multiYearWarn}
        </div>
      )}

      {unmatched.length > 0 && (
        <div className="rounded-lg border border-amber-500/60 bg-amber-950/50 p-2.5 space-y-1.5">
          <div className="font-bold text-amber-200">Unmatched Roles on Rate Sheet ({unmatched.length}) — Not in Global Skills yet:</div>
          <div className="flex flex-wrap gap-2">
            {unmatched.map((u, idx) => {
              const title = String(u.raw_title || '').trim();
              const lvl = Math.min(30, Math.max(1, Number(u.suggested_level || 1)));
              const draftLevelsList = Array.isArray((lastDraft || sheet)?._draftLevels)
                ? (lastDraft || sheet)?._draftLevels || []
                : [];
              return (
                <div key={idx} className="inline-flex items-center gap-1.5 rounded border border-amber-400/60 bg-slate-900 px-2 py-1 text-[11px]">
                  <span className="font-semibold text-amber-100">{title}</span>
                  <select
                    aria-label={`Suggested level for ${title}`}
                    value={lvl}
                    onChange={(e) => {
                      const nextLvl = Math.min(30, Math.max(1, Number(e.target.value || 1)));
                      setUnmatched((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, suggested_level: nextLvl } : item))
                      );
                    }}
                    className="rounded border border-amber-500/50 bg-slate-950 px-1.5 py-0.5 text-[11px] font-bold text-cyan-200 [color-scheme:dark]"
                  >
                    {Array.from({ length: 30 }, (_, n) => n + 1).map((n) => {
                      const lr = draftLevelsList.find((x) => Number(x.level_number) === n);
                      const hr = Number(lr?.base_pay_rate || 0);
                      return (
                        <option key={n} value={n}>
                          Level {n}{hr > 0 ? ` — $${hr.toFixed(2)}/hr` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const code = title.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 32);
                      const { data: posRow } = await sb
                        .from('positions')
                        .upsert({ position_code: code, position_title: title, department: 'Stagehand', level_number: lvl }, { onConflict: 'position_code' })
                        .select('id')
                        .maybeSingle();
                      await sb.from('skills').upsert({ skill_code: code, skill_name: title, level_number: lvl }, { onConflict: 'skill_code' });
                      setUnmatched((prev) => prev.filter((_, i) => i !== idx));
                      const activeTarget = lastDraft || sheet;
                      if (activeTarget) {
                        const updated = {
                          ...activeTarget,
                          _draftMappings: [
                            ...(activeTarget._draftMappings || []),
                            { position_id: posRow?.id ?? null, title, level_number: lvl, hourly_rate: u.hourly_rate ?? null },
                          ],
                        };
                        setLastDraft(updated);
                        onApply(updated);
                      }
                      setMsg(`Added "${title}" (Level ${lvl}) to Global Skills & mapped into draft!`);
                    }}
                    className="rounded bg-amber-400 px-2 py-0.5 text-[11px] font-black text-slate-950 hover:bg-amber-300"
                  >
                    + Add
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showPasteBox && (
        <div className="space-y-2 pt-1">
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste rate table or wage addendum text here, then click Parse Rate Sheet..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy || !text.trim()}
              aria-busy={busy}
              onClick={() => void runImport(null, text)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs transition ${
                busy
                  ? 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-200 animate-pulse cursor-wait'
                  : 'bg-cyan-400 text-slate-950 font-extrabold shadow-md shadow-cyan-500/25 hover:bg-cyan-300 disabled:opacity-50'
              }`}
            >
              {busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Parsing...</span>
                </>
              ) : (
                <span>Parse Rate Sheet</span>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}