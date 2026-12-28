'use client'
const safeTrim = (v: unknown): string => (Array.isArray(v) ? v.join(' ') : String(v ?? '')).trim();
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, Zap } from 'lucide-react'
import { HelpBubble } from '@/components/HelpBubble'
import { QuickAddEmployerModal, QuickAddVenueModal } from '@/components/QuickAddEntityModals'
import { QuickCallBuilder } from '@/components/QuickCallBuilder'
import { SkillGapForecastPanel } from '@/components/SkillGapForecastPanel'
import { TestJobsCleanupModal } from '@/components/TestJobsCleanupModal'
import { isPdfFile, uploadShowPdfViaApi } from '@/lib/contractPdfStorage'
import {
  buildEmployerFormatPromptHint,
  learnEmployerFormatMemory,
  matchEmployerRememberedPosition,
  type EmployerFormatMemory,
} from '@/lib/intakeIntelligence'
import {
  buildDynamicPrefixList,
  enforceDefaultEndTime,
  localParseCallSheetText,
  normalizeAliasKey,
  resolveCanonicalSkillName,
  stripVenueEmployerPrefixes,
  type AdminGlobalSettingsRecord,
  type SkillAliasRecord,
} from '@/lib/parserCore'
import { isRateSheetExpired } from '@/lib/rateSheetFilter'
import { consolidateInShowOutCalls, isConsolidateInShowOutCrew } from '@/lib/crewContinuity'
import {
  applyAllHandsModeToCalls,
  crossCheckCallRows,
  isAllHandsExceptionRole,
  isRateSheetAllHandsDefault,
  resolveAllHandsBasePosition,
  resolveCallLinePay,
} from '@/lib/rateSheetRules'
import { gridCellProps } from '@/lib/tableNav'
import {
  applyTestPrefix,
  buildFinalProjectName,
  escapeLikePattern,
  getCleanupMatchPrefix,
  normalizeTestPrefix,
  stripTestPrefix,
} from '@/lib/testModeJobs'
import { createClient } from '@supabase/supabase-js'
import { useCbaAccess } from '@/lib/useCbaAccess'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

interface NewJobOrgSettings {
  default_call_end_time?: string | null
  test_job_prefix?: string | null
  job_number_seed?: number | string | null
  job_number_format?: string | null
}

interface NewJobEmployer {
  id: string | number
  company_name?: string | null
  legal_name?: string | null
  name?: string | null
  format_memory_json?: EmployerFormatMemory | Record<string, unknown> | null
}

interface NewJobVenue {
  id: string | number
  venue_name?: string | null
  name?: string | null
  company?: string | null
}

interface NewJobSkill {
  id: string | number
  skill_name?: string | null
}

interface NewJobPosition {
  id: string | number
  position_title?: string
  level_number?: number | null
  skill_id?: string | number | null
}

interface NewJobParsingRules {
  same_crew_in_out?: boolean
  expand_shorthand?: boolean
  [key: string]: unknown
}

interface NewJobRateSheet {
  id: string | number
  name: string
  contract_name?: string | null
  title?: string | null
  is_active?: boolean | null
  contract_end_date?: string | null
  employer_id?: string | number | null
  parent_contract_id?: string | null
  split_by_room_silo?: boolean | null
  rules_json?: NewJobParsingRules | null
  parsing_rules?: NewJobParsingRules | null
  same_crew_in_out?: boolean | null
  expand_shorthand?: boolean | null
  import_rules?: string | null
  notes?: string | null
  all_hands_position_id?: string | number | null
  all_hands_level?: number | null
  collapse_l2_to_all_hands?: boolean | null
  allow_all_hands_toggle?: boolean | null
  all_hands_enabled?: boolean | null
}

interface NewJobMasterCba {
  id: string
  title: string
  employer_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  is_test?: boolean | null
}

interface NewJobShowSummary {
  id: string | number
  project_name?: string | null
  job_number?: string | null
  start_date?: string | null
}

interface NewJobPositionOverride {
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  position_id?: string | number | null
  override_level?: number | null
  override_hourly_rate?: number | null
}

interface NewJobLevelRate {
  contract_id?: string | number | null
  level_number?: number | null
  base_pay_rate?: number | null
  show_call_rate?: number | null
}

interface DraftCallRow {
  date: string
  start_time: string
  end_time: string
  phase: string
  role_name: string
  qty: number | string
  silo?: string
  notes: string
  position_id: string
  skill_id: string
  level_override?: number | null
  _preAllHandsPositionId?: string | null
  _preAllHandsLevelOverride?: number | null
}

interface ParsedApiCall {
  date?: string | null
  start_time?: string | null
  end_time?: string | null
  phase?: string | null
  role_name?: string | null
  raw_role_name?: string | null
  qty?: number | string | null
  silo?: string | null
  notes?: string | null
  alias_position_id?: string | number | null
  alias_skill_id?: string | number | null
}

interface ParseCallsheetApiResponse {
  error?: string
  calls?: ParsedApiCall[]
  project_name?: string
  job_number?: string
  start_date?: string
  end_date?: string
  notes?: string
  employer_name?: string
  payroll_company?: string
  venue_name?: string
  [key: string]: unknown
}

function getTodayLocalDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function NewJobCallSheetPage() {
  const router = useRouter()
  const cbaAccess = useCbaAccess(supabase)
  const canShowMasterCba = !cbaAccess.loaded || cbaAccess.canViewAnyCba
  const [org, setOrg] = useState<NewJobOrgSettings | null>(null)
  const [globalSettings, setGlobalSettings] = useState<AdminGlobalSettingsRecord | null>(null)
  const [skillAliases, setSkillAliases] = useState<SkillAliasRecord[]>([])
  const [employers, setEmployers] = useState<NewJobEmployer[]>([])
  const [venues, setVenues] = useState<NewJobVenue[]>([])
  const [skills, setSkills] = useState<NewJobSkill[]>([])
  const [positions, setPositions] = useState<NewJobPosition[]>([])
  const [masterContracts, setMasterContracts] = useState<NewJobMasterCba[]>([])
  const [masterContractId, setMasterContractId] = useState('')
  const [autoLinkedCbaNote, setAutoLinkedCbaNote] = useState('')
  const [rateSheets, setRateSheets] = useState<NewJobRateSheet[]>([])
  const [rateSheetId, setRateSheetId] = useState('')
  const employerRef = useRef<HTMLSelectElement>(null)
  const rateSheetRef = useRef<HTMLSelectElement>(null)
  const [rateSheetAlertOpen, setRateSheetAlertOpen] = useState(false)
  const [rawText, setRawText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parseMode, setParseMode] = useState<'cloud' | 'local'>('cloud')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [parsedMsg, setParsedMsg] = useState('')
  const [needsReview, setNeedsReview] = useState(false)

  const [projectName, setProjectName] = useState('')
  const [jobNumber, setJobNumber] = useState('')
  const [empJobNumber, setEmpJobNumber] = useState('')
  const [allShows, setAllShows] = useState<NewJobShowSummary[]>([])
  const [manualJobNum, setManualJobNum] = useState(false)
  const [employerId, setEmployerId] = useState('')
  const [payrollCompanyId, setPayrollCompanyId] = useState('')
  const [venueId, setVenueId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  useEffect(() => {
    const today = getTodayLocalDate()
    setStartDate((prev) => prev || today)
    setEndDate((prev) => prev || today)
  }, [])
  const [notes, setNotes] = useState('')
  const [calls, setCalls] = useState<DraftCallRow[]>([])
  const [activeSilo, setActiveSilo] = useState('ALL')
  const [excelSheets, setExcelSheets] = useState<string[]>([])
  const [acceptedSheets, setAcceptedSheets] = useState<string[]>([])
  const [allHandsMode, setAllHandsMode] = useState(false)
  const [sameCrewInShowOut, setSameCrewInShowOut] = useState(true)
  const [rawParsedCalls, setRawParsedCalls] = useState<DraftCallRow[]>([])
  const [allHandsNotice, setAllHandsNotice] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<NewJobPositionOverride[]>([])
  const [levelRates, setLevelRates] = useState<NewJobLevelRate[]>([])
  const [openNewEmp, setOpenNewEmp] = useState(false)
  const [openNewVen, setOpenNewVen] = useState(false)
  const [testMode, setTestMode] = useState(false)
  const [openTestCleanup, setOpenTestCleanup] = useState(false)
  const [existingTestShowCount, setExistingTestShowCount] = useState(0)
  const [quickPosModal, setQuickPosModal] = useState<{ idx: number; title: string; level: number; dept: string } | null>(null)
  const [savingPos, setSavingPos] = useState(false)
  const [showFastBuilder, setShowFastBuilder] = useState(true)
  const [savedShowId, setSavedShowId] = useState<string | null>(null)
  const [ackZeroRatesKey, setAckZeroRatesKey] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    if (!rateSheetId) {
      void Promise.resolve().then(() => {
        if (active) setLevelRates([])
      })
      return () => {
        active = false
      }
    }
    void Promise.all([
      supabase.from('contract_level_rates').select('*').eq('contract_id', rateSheetId).order('level_number'),
      supabase.from('rate_sheet_position_overrides').select('*').eq('rate_sheet_id', rateSheetId),
    ]).then(([lrRes, ovRes]) => {
      if (!active) return
      if (Array.isArray(lrRes.data)) setLevelRates(lrRes.data as NewJobLevelRate[])
      if (Array.isArray(ovRes.data)) setOverrides(ovRes.data as NewJobPositionOverride[])
    })
    return () => { active = false }
  }, [rateSheetId])
  const [useFormatMemory, setUseFormatMemory] = useState(true)
  const [splitBySilo, setSplitBySilo] = useState(false)

  const defaultEnd = globalSettings?.default_call_end_time || org?.default_call_end_time || '23:59'
  const testPrefix = normalizeTestPrefix(org?.test_job_prefix)
  const cleanupMatchPrefix = getCleanupMatchPrefix(testPrefix)
  const empName = (e: NewJobEmployer | null | undefined) => e?.company_name || e?.legal_name || e?.name || ''
  const venName = (v: NewJobVenue | null | undefined) => v?.venue_name || v?.name || v?.company || ''
  const knownPrefixes = useMemo(
    () =>
      buildDynamicPrefixList(
        venues.map((v) => venName(v)),
        employers.map((e) => empName(e)),
        globalSettings?.known_venue_employer_prefixes || []
      ),
    [venues, employers, globalSettings?.known_venue_employer_prefixes]
  )
  const selectedEmployer = employers.find((e) => String(e.id) === String(employerId))
  const employerMemory: EmployerFormatMemory | null =
    selectedEmployer?.format_memory_json && typeof selectedEmployer.format_memory_json === 'object'
      ? (selectedEmployer.format_memory_json as EmployerFormatMemory)
      : null
  const rememberedAliasCount = Object.keys(employerMemory?.roleAliases || {}).length
  const visibleMasterCbas = useMemo(() => {
    const nonTest = masterContracts.filter((mc) => !mc.is_test || mc.id === masterContractId)
    if (!employerId) return nonTest
    const empMatches = nonTest.filter(
      (mc) => !mc.employer_id || String(mc.employer_id) === String(employerId) || mc.id === masterContractId
    )
    return empMatches.length > 0 ? empMatches : nonTest
  }, [masterContracts, employerId, masterContractId])

  const activeSheets = employerId
    ? rateSheets.filter((s) => {
        if (s.is_active === false) return false
        if (isRateSheetExpired(s.contract_end_date) && String(s.id) !== String(rateSheetId)) return false
        if (s.employer_id && String(s.employer_id) !== String(employerId)) return false
        if (
          masterContractId &&
          s.parent_contract_id &&
          String(s.parent_contract_id) !== String(masterContractId)
        ) {
          return false
        }
        return true
      })
    : []
  const selectedSheet = rateSheets.find((s) => String(s.id) === String(rateSheetId))
  const distinctSilos = useMemo(
    () => Array.from(new Set(calls.map((c) => String(c.silo || 'Main Call').trim() || 'Main Call'))),
    [calls]
  )

  useEffect(() => {
    Promise.all([
      supabase.from('org_settings').select('*').limit(1).maybeSingle(),
      supabase.from('employers').select('*'),
      supabase.from('venues').select('*'),
      supabase.from('skills').select('id, skill_name').order('skill_name'),
      supabase.from('rate_sheet_position_overrides').select('*').limit(10000),
      supabase.from('positions').select('id, position_title, level_number, skill_id').order('position_title'),
      supabase.from('shows').select('id, project_name, job_number, start_date').order('start_date', { ascending: false }).limit(500),
      supabase.from('contracts').select('*').order('contract_name'),
      supabase.from('master_contracts').select('id, title, employer_id, contract_start_date, contract_end_date, is_test').order('title'),
      supabase.from('contract_level_rates').select('*').limit(10000),
      supabase.from('admin_global_settings').select('*').limit(1).maybeSingle(),
      supabase.from('skill_aliases').select('id, alias_text, alias_normalized, canonical_skill_name, position_id, skill_id'),
    ]).then(([o, e, v, s, ov, p, sh, rs, mc, lr, gs, sa]) => {
      if (o.error) setErr(`Org settings error: ${o.error.message}`)
      else if (v.error) setErr(`Venue load error: ${v.error.message}`)
      else if (sh.error) setErr(`Shows load error: ${sh.error.message}`)
      const cfg = (o.data as NewJobOrgSettings | null) || null; setOrg(cfg)
      setGlobalSettings((gs.data as AdminGlobalSettingsRecord) || null)
      setSkillAliases((sa.data as SkillAliasRecord[]) || [])
      const emps = ((e.data || []) as NewJobEmployer[]).sort((a, b) => empName(a).localeCompare(empName(b)))
      const vens = ((v.data || []) as NewJobVenue[]).sort((a, b) => venName(a).localeCompare(venName(b)))
      setEmployers(emps); setVenues(vens); setSkills((s.data || []) as NewJobSkill[]); setOverrides((ov.data || []) as NewJobPositionOverride[]); setPositions((p.data || []) as NewJobPosition[]); setRateSheets(((rs.data || []) as Array<Omit<NewJobRateSheet, 'name'> & { name?: string | null }>).map((c) => ({ ...c, name: c.contract_name || c.name || c.title || 'Unnamed Rate Sheet' }))); setMasterContracts(((mc.data || []) as NewJobMasterCba[]).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }))); setLevelRates((lr.data || []) as NewJobLevelRate[])
      setAllShows((sh.data || []) as NewJobShowSummary[])
    })
  }, [])

  useEffect(() => {
    let active = true
    const pattern = `${escapeLikePattern(cleanupMatchPrefix)}%`
    void supabase
      .from('shows')
      .select('id', { count: 'exact', head: true })
      .ilike('project_name', pattern)
      .then(({ count, error }) => {
        if (active && !error && typeof count === 'number') {
          setExistingTestShowCount(count)
        }
      })
    return () => {
      active = false
    }
  }, [cleanupMatchPrefix])
  const autoJobNumber = useMemo(() => {
    if (!startDate) return ''
    const fmt = org?.job_number_format || 'YYMM0001'
    if (fmt === 'SEQUENTIAL') {
      const seed = Number(org?.job_number_seed) || 100000
      const nums = allShows.map((s) => Number(String(s.job_number || '').replace(/\D/g, ''))).filter((n) => n >= seed && n < seed * 10)
      return String(nums.length ? Math.max(...nums) + 1 : seed)
    }
    const [yyyy, mm] = startDate.split('-')
    if (!yyyy || !mm) return ''
    const prefix = fmt === 'YYYYMM0001' ? `${yyyy}${mm}` : `${yyyy.slice(-2)}${mm}`
    const expectedLen = prefix.length + 4
    const seqs = allShows
      .map((s) => String(s.job_number || '').replace(/\D/g, ''))
      .filter((d) => d.startsWith(prefix) && d.length === expectedLen)
      .map((d) => Number(d.slice(-4)))
      .filter((n) => !Number.isNaN(n))
    const nextSeq = (seqs.length ? Math.max(...seqs) : 0) + 1
    return `${prefix}${String(nextSeq).padStart(4, '0')}`
  }, [startDate, allShows, org])
  const displayedJobNumber = manualJobNum ? jobNumber : autoJobNumber

  function fuzzyMatch<T extends { id: string | number }>(list: T[], getTxt: (x: T) => string, needle: string): string | number {
    if (!needle) return ''
    const isHead = /\b(head|lead)\b/i.test(needle)
    list = isHead ? list : list.filter((x) => !/\b(head|lead)\b/i.test(getTxt(x)))
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'and', 'inc', 'llc', 'center', 'theatre', 'theater'].includes(w))
    const n = safeTrim(needle.toLowerCase())
    const strict = list.find((x) => safeTrim(getTxt(x).toLowerCase()) === n)
    if (strict) return strict.id
    const exact = list.find((x) => getTxt(x).toLowerCase().includes(n) || n.includes(getTxt(x).toLowerCase()))
    if (exact) return exact.id
    const words = clean(needle)
    let bestId: string | number = '', bestScore = 0
    for (const item of list) {
      const target = getTxt(item).toLowerCase()
      const score = words.filter((w) => target.includes(w)).length
      if (score > bestScore) { bestScore = score; bestId = item.id }
    }
    return bestScore > 0 ? bestId : ''
  }

  function applyEmployerSelection(nextEmpId: string) {
    setEmployerId(nextEmpId)
    setPayrollCompanyId((prev) => prev || nextEmpId)

    // Auto-suggest/pre-fill a single matching active Master CBA for this Employer
    let nextMasterId = masterContractId
    let nextAutoNote = ''
    if (nextEmpId) {
      const todayIso = getTodayLocalDate()
      const empCbas = masterContracts.filter(
        (mc) => !mc.is_test && mc.employer_id && String(mc.employer_id) === String(nextEmpId)
      )
      const activeEmpCbas = empCbas.filter(
        (mc) => !mc.contract_end_date || mc.contract_end_date >= todayIso
      )
      const candidates = activeEmpCbas.length > 0 ? activeEmpCbas : empCbas
      const currentStillMatches = masterContracts.some(
        (mc) =>
          mc.id === masterContractId &&
          (!mc.employer_id || String(mc.employer_id) === String(nextEmpId))
      )
      if (candidates.length === 1) {
        nextMasterId = candidates[0].id
        nextAutoNote = 'Auto-matched to Employer'
      } else if (!currentStillMatches) {
        nextMasterId = ''
      }
    } else {
      nextMasterId = ''
    }

    const matching = nextEmpId
      ? rateSheets.filter((s) => {
          if (s.is_active === false) return false
          if (isRateSheetExpired(s.contract_end_date)) return false
          if (s.employer_id && String(s.employer_id) !== String(nextEmpId)) return false
          if (
            nextMasterId &&
            s.parent_contract_id &&
            String(s.parent_contract_id) !== String(nextMasterId)
          ) {
            return false
          }
          return true
        })
      : []
    const stillValid = matching.some((s) => String(s.id) === String(rateSheetId))
    let resolvedSheet: NewJobRateSheet | undefined
    if (!stillValid) {
      if (matching.length === 1) {
        resolvedSheet = matching[0]
        setRateSheetId(String(matching[0].id))
        setSplitBySilo(Boolean(matching[0].split_by_room_silo))
        setAllHandsMode(isRateSheetAllHandsDefault(matching[0]))
        setAllHandsNotice(null)
      } else {
        setRateSheetId('')
        setAllHandsMode(false)
        setAllHandsNotice(null)
      }
    } else if (!rateSheetId && matching.length === 1) {
      resolvedSheet = matching[0]
      setRateSheetId(String(matching[0].id))
      setSplitBySilo(Boolean(matching[0].split_by_room_silo))
      setAllHandsMode(isRateSheetAllHandsDefault(matching[0]))
      setAllHandsNotice(null)
    }

    if (!nextMasterId && resolvedSheet?.parent_contract_id) {
      nextMasterId = String(resolvedSheet.parent_contract_id)
      nextAutoNote = 'Auto-linked from Rate Sheet'
    }
    setMasterContractId(nextMasterId)
    setAutoLinkedCbaNote(nextAutoNote)
  }

  function applyMasterContractSelection(nextCbaId: string) {
    setMasterContractId(nextCbaId)
    setAutoLinkedCbaNote('')
    const matching = rateSheets.filter((s) => {
      if (s.is_active === false) return false
      if (employerId && s.employer_id && String(s.employer_id) !== String(employerId)) return false
      if (nextCbaId && s.parent_contract_id && String(s.parent_contract_id) !== String(nextCbaId)) {
        return false
      }
      return true
    })
    const linkedToCba = nextCbaId
      ? matching.filter((s) => String(s.parent_contract_id || '') === String(nextCbaId))
      : []
    const currentStillValid = matching.some((s) => String(s.id) === String(rateSheetId))
    if (!currentStillValid) {
      if (linkedToCba.length === 1) {
        setRateSheetId(String(linkedToCba[0].id))
        setAllHandsMode(isRateSheetAllHandsDefault(linkedToCba[0]))
        setAllHandsNotice(null)
        setSplitBySilo(Boolean(linkedToCba[0].split_by_room_silo))
      } else {
        setRateSheetId('')
        setAllHandsMode(false)
        setAllHandsNotice(null)
      }
    } else if (!rateSheetId && linkedToCba.length === 1) {
      setRateSheetId(String(linkedToCba[0].id))
      setAllHandsMode(isRateSheetAllHandsDefault(linkedToCba[0]))
      setAllHandsNotice(null)
      setSplitBySilo(Boolean(linkedToCba[0].split_by_room_silo))
    }
  }

  function handleToggleAllHandsMode(nextOn: boolean, sheetOverride?: NewJobRateSheet | null) {
    const activeSheet = sheetOverride !== undefined ? sheetOverride : selectedSheet
    setAllHandsMode(nextOn)
    if (!activeSheet) {
      setAllHandsNotice(null)
      return
    }
    const result = applyAllHandsModeToCalls({
      calls,
      enabled: nextOn,
      positions,
      overrides,
      levelRates,
      rateSheetId: activeSheet.id,
      allHandsPositionId: activeSheet.all_hands_position_id,
      rateSheetRules: (typeof activeSheet.rules_json === 'string' ? JSON.parse(activeSheet.rules_json) : (activeSheet.rules_json || activeSheet.parsing_rules || null)) as Record<string, unknown> | null,
      allHandsLevel: activeSheet.all_hands_level ?? 1,
    })
    setCalls(result.calls)
    if (nextOn) {
      const rateBit =
        result.unifiedHourlyRate > 0 ? `  -  $${result.unifiedHourlyRate.toFixed(2)}/hr` : ''
      const excBit =
        result.preservedExceptionCount > 0
          ? `  -  ${result.preservedExceptionCount} Steward/Head Rigger exception${result.preservedExceptionCount === 1 ? '' : 's'} preserved`
          : ''
      setAllHandsNotice(
        result.convertedCount > 0
          ? `All-Hands Active: ${result.convertedCount} standard call${result.convertedCount === 1 ? '' : 's'} mapped to ${result.basePositionTitle} (L${result.unifiedLevel}${rateBit})${excBit}.`
          : `All-Hands Active: new & standard calls map to ${result.basePositionTitle} (L${result.unifiedLevel}${rateBit})${excBit}.`
      )
    } else {
      setAllHandsNotice(
        result.convertedCount > 0
          ? `All-Hands OFF: restored ${result.convertedCount} call${result.convertedCount === 1 ? '' : 's'} to original positions.`
          : null
      )
    }
  }

  function applyRateSheetSelection(nextSheetId: string) {
    setRateSheetId(nextSheetId)
    const found = rateSheets.find((x) => String(x.id) === String(nextSheetId)) || null
    const defaultAllHands = isRateSheetAllHandsDefault(found)
    setSplitBySilo(Boolean(found?.split_by_room_silo))
    if (found?.parent_contract_id) {
      setMasterContractId(String(found.parent_contract_id))
      setAutoLinkedCbaNote('Auto-linked from Rate Sheet')
    }
    handleToggleAllHandsMode(defaultAllHands, found)
  }

  function applyVenueSelection(nextVenueId: string) { setVenueId(nextVenueId) }

  const to24h = (t: unknown, fb = '08:00') => {
    const raw = safeTrim(t ); const m = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*(a|p|am|pm)?$/i)
    if (!m) return fb
    let h = parseInt(m[1], 10); const min = m[2] ? m[2].padStart(2, '0') : '00'; const ap = (m[3] || '').toLowerCase()
    if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0
    if (h > 23 || parseInt(min, 10) > 59) return fb
    return String(h).padStart(2, '0') + ':' + min
  }

  function requireRateSheetMsgBox() {
    if (employerId && rateSheetId) return true;
    setRateSheetAlertOpen(true);
    return false;
  }

  async function handleParse(droppedFile?: File | null) {
    if (!requireRateSheetMsgBox()) return;
    const activeFile = droppedFile !== undefined ? droppedFile : file
    if (!String(rawText ?? '') && !activeFile) return
    setParsing(true); setErr(''); setParsedMsg(''); setNeedsReview(false)
    try {
      const fd = new FormData()
      if (String(rawText ?? '')) fd.append('text', rawText)
      fd.append('mode', parseMode)
      fd.append('employerId', employerId)
      fd.append('rateSheetId', rateSheetId)
      fd.append('requireEmployer', 'true')
      fd.append('defaultEndTime', defaultEnd); fd.append('anchorDate', startDate)
      fd.append('sameCrewInOut', String((selectedSheet?.rules_json?.same_crew_in_out ?? selectedSheet?.parsing_rules?.same_crew_in_out ?? selectedSheet?.same_crew_in_out) ?? true))
      fd.append('expandShorthand', String((selectedSheet?.rules_json?.expand_shorthand ?? selectedSheet?.parsing_rules?.expand_shorthand ?? selectedSheet?.expand_shorthand) ?? true))
      fd.append('splitByRoomSilo', String(Boolean(splitBySilo || selectedSheet?.split_by_room_silo)))
      const customRulesText = selectedSheet?.import_rules || selectedSheet?.notes || ''
      if (customRulesText) fd.append('customRules', customRulesText)
      const memHint = useFormatMemory ? buildEmployerFormatPromptHint(employerMemory) : ''
      if (memHint) fd.append('employerFormatHint', memHint)
      if (activeFile) fd.append('file', activeFile)
      setProjectName('')
      setNotes('')
      setCalls([])
      setExcelSheets([])
      setAcceptedSheets([])
      setRawParsedCalls([])
      setParsedMsg('')
      setErr('')
      const res = await fetch('/api/parse-callsheet', { method: 'POST', body: fd })
      const rawBody = await res.text(); setParsing(false); let data: ParseCallsheetApiResponse = {}; try { data = rawBody ? (JSON.parse(rawBody) as ParseCallsheetApiResponse) : {}; } catch { setErr('Parser returned an invalid response (' + res.status + '): ' + rawBody.slice(0, 140)); return; }
      if (!res.ok) { setErr(data.error || 'Parse failed'); return }
      const lineCount = (data.calls || []).length
      setNeedsReview(true); setParsedMsg(`STAGING ONLY (Not in DB yet): Extracted "${data.project_name || 'Show'}" with ${lineCount} call line${lineCount === 1 ? '' : 's'}  -  review below & click Create Show & Open Dispatch.`)
      if (data.project_name) setProjectName(buildFinalProjectName(data.project_name, testMode, testPrefix))
      if (data.job_number) setJobNumber(data.job_number)
      if (data.start_date) { setStartDate(data.start_date); setEndDate(data.end_date || data.start_date) }
      if (data.notes) setNotes(data.notes)
      const empMatch = fuzzyMatch(employers, empName, data.employer_name || '')
      const effectiveEmpId = employerId || (empMatch ? String(empMatch) : '')
      if (empMatch && !employerId) applyEmployerSelection(String(empMatch))
      const matchedEmpObj = employers.find((e) => String(e.id) === effectiveEmpId)
      const activeEmpMemory: EmployerFormatMemory | null =
        useFormatMemory && matchedEmpObj?.format_memory_json
          ? (matchedEmpObj.format_memory_json as EmployerFormatMemory)
          : employerMemory
      const payMatch = fuzzyMatch(employers, empName, data.payroll_company || data.employer_name || '')
      if (payMatch) setPayrollCompanyId(String(payMatch))
      const venMatch = fuzzyMatch(venues, venName, data.venue_name || '')
      if (venMatch) applyVenueSelection(String(venMatch))
      const handPos = resolveAllHandsBasePosition(positions, selectedSheet?.all_hands_position_id);
      const useAllHands = Boolean(allHandsMode);
      const sheetOvrList = overrides.filter((o) => String(o.rate_sheet_id || o.contract_id) === String(rateSheetId));
      const ovrPositions = sheetOvrList.map((o) => positions.find((p) => String(p.id) === String(o.position_id))).filter((p): p is NewJobPosition => Boolean(p));
      const rawMapped: DraftCallRow[] = ((data.calls || []) as ParsedApiCall[]).map((c) => {
        const canonicalRes = resolveCanonicalSkillName({
          rawRole: c.role_name || '',
          aliases: skillAliases,
          knownPrefixes,
          stripPrefixes: globalSettings?.strip_venue_prefixes !== false,
        })
        const cleanRoleName = canonicalRes.canonical || c.role_name || ''
        const rememberedPosId = useFormatMemory
          ? matchEmployerRememberedPosition(c.raw_role_name || c.role_name || '', activeEmpMemory, positions) ||
            matchEmployerRememberedPosition(cleanRoleName, activeEmpMemory, positions)
          : ''
        const aliasPosId =
          c.alias_position_id && positions.some((p) => String(p.id) === String(c.alias_position_id))
            ? String(c.alias_position_id)
            : canonicalRes.matchedAlias?.position_id && positions.some((p) => String(p.id) === String(canonicalRes.matchedAlias?.position_id))
              ? String(canonicalRes.matchedAlias.position_id)
              : ''
        const exactPosMatch = positions.find(
          (x) => safeTrim((x.position_title || '').toLowerCase()) === safeTrim(cleanRoleName.toLowerCase())
        )
        const ovrMatchId = exactPosMatch
          ? String(exactPosMatch.id)
          : String(fuzzyMatch(ovrPositions, (x) => x.position_title || '', cleanRoleName) || '')
        const matchedPosId =
          (exactPosMatch ? String(exactPosMatch.id) : '') ||
          rememberedPosId ||
          aliasPosId ||
          ovrMatchId ||
          String(fuzzyMatch(positions, (x) => x.position_title || '', cleanRoleName) || '')
        const matchedPos = positions.find((x) => String(x.id) === matchedPosId)
        const ovr = sheetOvrList.find((o) => String(o.position_id) === matchedPosId)
        const effectiveLvl = ovr ? Number(ovr.override_level) : Number(matchedPos?.level_number || 0)
        const rawRulesObj = typeof selectedSheet?.rules_json === 'string'
          ? (() => { try { return JSON.parse(selectedSheet.rules_json) } catch { return {} } })()
          : (selectedSheet?.rules_json || selectedSheet?.parsing_rules || {})
        const sheetExemptIds = Array.isArray(rawRulesObj?.all_hands_exempt_position_ids)
          ? (rawRulesObj.all_hands_exempt_position_ids as Array<string | number>).map(String)
          : []
        const isException = sheetExemptIds.length > 0
          ? (Boolean(matchedPosId) && sheetExemptIds.includes(String(matchedPosId)))
          : isAllHandsExceptionRole(matchedPos?.position_title, cleanRoleName)
        const shouldCollapse = Boolean(useAllHands && handPos && !isException && !(ovr && effectiveLvl > 2) && effectiveLvl <= 2)
        const finalPosId = shouldCollapse && handPos ? String(handPos.id) : matchedPosId
        const allHandsTargetLevel = Math.min(30, Math.max(1, Math.round(Number(selectedSheet?.all_hands_level || 1))))
        const baseNotes = [c.notes, cleanRoleName].filter((v, i, a) => v && a.indexOf(v) === i).join(' | ')
        const startHHMM = to24h(c.start_time, '08:00')
        const endHHMM = enforceDefaultEndTime(startHHMM, to24h(c.end_time, defaultEnd), defaultEnd)
        return {
          date: c.date || data.start_date || startDate,
          start_time: startHHMM,
          end_time: endHHMM,
          phase: String(c.phase || 'LOAD_IN').toUpperCase(),
          role_name: cleanRoleName,
          qty: Number(c.qty) || 1,
          silo: String(c.silo || 'Main Call').trim() || 'Main Call',
          notes: shouldCollapse && cleanRoleName ? `[${cleanRoleName}] ${baseNotes}`.trim() : baseNotes,
          position_id: finalPosId,
          level_override: shouldCollapse ? allHandsTargetLevel : null,
          _preAllHandsPositionId: shouldCollapse ? matchedPosId : undefined,
          _preAllHandsLevelOverride: shouldCollapse ? null : undefined,
          skill_id:
            String(c.alias_skill_id || canonicalRes.matchedAlias?.skill_id || '') ||
            String(fuzzyMatch(skills, (x) => x.skill_name || '', cleanRoleName) || ''),
        }
      })
      setActiveSilo('ALL')
      const sheetsList: string[] = []
      setExcelSheets(sheetsList)
      setAcceptedSheets(sheetsList)

      const ruleSameCrew = isConsolidateInShowOutCrew(selectedSheet?.rules_json, selectedSheet?.parsing_rules)
      setSameCrewInShowOut(ruleSameCrew)
      setRawParsedCalls(rawMapped)
      const consolidated = consolidateInShowOutCalls(rawMapped, { enabled: ruleSameCrew, splitBySilo })
      setCalls(consolidated.rows)
    } catch (ex: unknown) { setParsing(false); setErr(ex instanceof Error ? ex.message : 'Network error while parsing call sheet') }
  }
  const resolveCallRate = (
    posId: string | number | null | undefined,
    levelOverride?: number | null
  ) => {
    const pos = positions.find((x) => String(x.id) === String(posId))
    if (!pos) {
      return {
        level: 0,
        rate: 0,
        showCallRate: 0,
        isOverride: false,
        isManualLevelOverride: false,
      }
    }
    const ovr = overrides.find(
      (o) =>
        String(o.rate_sheet_id || o.contract_id) === String(rateSheetId) &&
        String(o.position_id) === String(pos.id)
    )
    const resolved = resolveCallLinePay({
      position: pos,
      override: ovr || null,
      levelRates,
      rateSheetId,
      manualLevelOverride: levelOverride ?? null,
    })
    return {
      level: resolved.levelNumber,
      rate: resolved.basePayRate,
      showCallRate: resolved.showCallRate,
      isOverride: resolved.isOverride,
      isManualLevelOverride: resolved.isManualLevelOverride,
    }
  }

  const crossCheck = useMemo(
    () =>
      crossCheckCallRows({
        calls,
        rateSheetId,
        positions,
        overrides,
        levelRates,
      }),
    [calls, rateSheetId, positions, overrides, levelRates]
  )

  const zeroRatesScopeKey = `${rateSheetId}|${crossCheck.zeroRateCount}`
  const ackZeroRates = ackZeroRatesKey === zeroRatesScopeKey

  async function handleQuickCreatePos(e: React.FormEvent) {
    e.preventDefault()
    if (!quickPosModal?.title.trim()) return
    setSavingPos(true)
    const cleanTitle = stripVenueEmployerPrefixes(quickPosModal.title.trim(), knownPrefixes)
    const code = 'POS_' + Date.now().toString().slice(-5)
    const { data: sk } = await supabase.from('skills').insert({ skill_name: cleanTitle, skill_code: code, level_number: quickPosModal.level }).select().single()
    const { data: pos, error: pErr } = await supabase.from('positions').insert({ position_title: cleanTitle, position_code: code, department: quickPosModal.dept || 'Stagehand', level_number: quickPosModal.level, skill_id: sk?.id || null }).select().single()
    setSavingPos(false)
    if (pErr || !pos) { setErr(pErr?.message || 'Failed to add position'); return }
    // Also record alias if original raw role differed from clean canonical skill name
    const rawAlias = String(calls[quickPosModal.idx]?.role_name || '').trim()
    const normAlias = normalizeAliasKey(rawAlias)
    if (rawAlias && normAlias && normAlias !== normalizeAliasKey(cleanTitle)) {
      await supabase.from('skill_aliases').upsert(
        {
          alias_text: rawAlias,
          alias_normalized: normAlias,
          canonical_skill_name: cleanTitle,
          position_id: pos.id,
          skill_id: sk?.id || null,
        },
        { onConflict: 'alias_normalized' }
      )
    }
    if (sk) setSkills((prev) => [...prev, sk].sort((a, b) => String(a.skill_name).localeCompare(String(b.skill_name))))
    setPositions((prev) => [...prev, pos].sort((a, b) => String(a.position_title).localeCompare(String(b.position_title))))
    const targetRole = calls[quickPosModal.idx]?.role_name?.toLowerCase()
    setCalls((prev) => prev.map((row, i) => (i === quickPosModal.idx || (!row.position_id && targetRole && String(row.role_name || '').toLowerCase() === targetRole)) ? { ...row, position_id: String(pos.id), skill_id: sk ? String(sk.id) : row.skill_id } : row))
    setQuickPosModal(null)
  }

  function jumpToFastCallBuilder() {
    setShowFastBuilder(true)
    setTimeout(() => {
      const el = document.getElementById('fast-call-builder')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      const input = (document.getElementById('quick-call-shorthand-input') ||
        document.querySelector('#fast-call-builder input[placeholder*="shorthand"]') ||
        document.querySelector('#fast-call-builder input[type="text"]')) as HTMLInputElement | null
      if (input) {
        input.focus()
      }
    }, 50)
  }

  async function handleSaveAndJumpFastBuilder() {
    if (!employerId) {
      setErr('Please select an Employer first.')
      employerRef.current?.focus()
      setRateSheetAlertOpen(true)
      return
    }
    if (!rateSheetId) {
      setErr('Please select an active Rate Sheet for this Employer.')
      rateSheetRef.current?.focus()
      setRateSheetAlertOpen(true)
      return
    }
    const finalProjectName = buildFinalProjectName(projectName, testMode, testPrefix)
    if (!finalProjectName || !projectName.trim()) {
      setErr('Please enter a Show / Event Name.')
      const input = document.querySelector<HTMLInputElement>('input[placeholder="Event / Show Name"]')
      input?.focus()
      return
    }
    if (!startDate || !startDate.trim()) {
      setErr('Job Start Date is required.')
      return
    }
    if (!endDate || !endDate.trim()) {
      setErr('Job End Date is required.')
      return
    }
    if (endDate < startDate) {
      setErr('Job End Date cannot be earlier than Job Start Date.')
      return
    }

    if (savedShowId) {
      jumpToFastCallBuilder()
      setParsedMsg('✓ Show is already saved! Use Fast Call Builder below to add calls or open in Dispatch.')
      return
    }

    setSaving(true)
    setErr('')
    try {
      const { data: sh, error: sErr } = await supabase
        .from('shows')
        .insert({
          project_name: finalProjectName,
          job_number: manualJobNum && String(jobNumber ?? '') ? String(jobNumber ?? '') : null,
          emp_job_number: String(empJobNumber ?? '') || null,
          employer_id: employerId || null,
          payroll_company_id: payrollCompanyId || employerId || null,
          venue_id: venueId || null,
          contract_id: rateSheetId || null,
          rate_sheet_id: rateSheetId || null,
          master_contract_id: masterContractId || selectedSheet?.parent_contract_id || null,
          start_date: startDate,
          end_date: endDate || startDate,
          status: 'OPEN',
          notes: notes || null,
        })
        .select()
        .single()

      if (sErr || !sh) {
        setErr(sErr?.message || 'Could not create show')
        setSaving(false)
        return
      }

      const activeCalls =
        excelSheets.length > 1
          ? calls.filter((c) => acceptedSheets.includes(String(c.silo || '').trim() || 'Main Call'))
          : calls
      const rowsToInsert = activeCalls
        .filter((c) => Number(c.qty) > 0)
        .map((c) => {
          const dStr = /^\d{4}-\d{2}-\d{2}$/.test(String(c.date || '')) ? c.date : startDate
          const stStr = /^\d{2}:\d{2}$/.test(String(c.start_time || '')) ? c.start_time : '08:00'
          const etStr = enforceDefaultEndTime(stStr, c.end_time, defaultEnd || '23:59')
          const endD =
            etStr <= stStr
              ? new Date(new Date(`${dStr}T00:00:00`).getTime() + 86400000).toISOString().slice(0, 10)
              : dStr
          const posObj = positions.find((p) => String(p.id) === String(c.position_id))
          const sk = posObj
            ? (posObj.skill_id ?? fuzzyMatch(skills, (x) => x.skill_name || '', posObj.position_title || ''))
            : c.skill_id
          const resolved = resolveCallRate(c.position_id, c.level_override ?? null)
          const siloLabel = String(c.silo || '').trim()
          const baseInstr = String(c.notes || c.role_name || '').trim()
          const callInstructions =
            siloLabel && siloLabel.toLowerCase() !== 'main call' && !baseInstr.includes(`[${siloLabel}]`)
              ? `[${siloLabel}] ${baseInstr}`.trim()
              : baseInstr || null
          return {
            show_id: sh.id,
            rate_sheet_id: null,
            required_skill_id: sk ? Number(sk) : null,
            position_id: c.position_id ? Number(c.position_id) : null,
            resolved_level: resolved.level > 0 ? resolved.level : null,
            base_pay_rate: resolved.rate > 0 ? resolved.rate : null,
            call_phase: c.phase || 'LOAD_IN',
            call_start: new Date(`${dStr}T${stStr}:00`).toISOString(),
            call_end: new Date(`${endD}T${etStr}:00`).toISOString(),
            headcount_needed: Number(c.qty),
            call_instructions: callInstructions,
            dispatch_status: 'published',
            current_wave_number: 1,
          }
        })

      if (rowsToInsert.length) {
        const { error: lErr } = await supabase.from('labor_calls').insert(rowsToInsert)
        if (lErr) {
          setErr('Show created, but labor_calls failed: ' + lErr.message)
        }
      }

      if (isPdfFile(file)) {
        await uploadShowPdfViaApi(supabase, sh.id, file!)
      }

      if (employerId && calls.length > 0) {
        const nextMem = learnEmployerFormatMemory({
          existing: employerMemory,
          calls,
          positions,
          rawHeaderSnippet: rawText,
        })
        await supabase.from('employers').update({ format_memory_json: nextMem }).eq('id', employerId)
      }

      setSavedShowId(String(sh.id))
      setParsedMsg(`✓ Show "${finalProjectName}" saved! Enter calls below in Fast Call Builder or open in Dispatch.`)
      setShowFastBuilder(true)
      jumpToFastCallBuilder()
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : 'Unexpected error saving show')
    } finally {
      setSaving(false)
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (savedShowId) {
      router.push(`/dispatch/${savedShowId}`);
      return;
    }
    if (!employerId) { setErr('Please select an Employer first.'); employerRef.current?.focus(); return; }
    if (!rateSheetId) { setErr('Please select an active Rate Sheet for this Employer.'); rateSheetRef.current?.focus(); return; }
    if (!startDate || !startDate.trim()) { setErr('Job Start Date is required.'); return; }
    if (!endDate || !endDate.trim()) { setErr('Job End Date is required.'); return; }
    if (endDate < startDate) { setErr('Job End Date cannot be earlier than Job Start Date.'); return; }
    const finalProjectName = buildFinalProjectName(projectName, testMode, testPrefix)
    if (!finalProjectName) { setErr('Please enter a Show / Event Name.'); return; }
    setSaving(true); setErr('');
    try {
      const { data: sh, error: sErr } = await supabase.from('shows').insert({
        project_name: finalProjectName, job_number: manualJobNum && String(jobNumber ?? '') ? String(jobNumber ?? '') : null, emp_job_number: String(empJobNumber ?? '') || null, employer_id: employerId || null,
        payroll_company_id: payrollCompanyId || employerId || null, venue_id: venueId || null, contract_id: rateSheetId || null, rate_sheet_id: rateSheetId || null,
        master_contract_id: masterContractId || selectedSheet?.parent_contract_id || null,
        start_date: startDate, end_date: endDate || startDate, status: 'OPEN', notes: notes || null,
      }).select().single();
      if (sErr || !sh) { setErr(sErr?.message || 'Could not create show'); return; }
      const activeCalls = excelSheets.length > 1 ? calls.filter((c) => acceptedSheets.includes(String(c.silo || '').trim() || 'Main Call')) : calls;
      const rows = activeCalls.filter((c) => Number(c.qty) > 0).map((c) => {
        const dStr = /^\d{4}-\d{2}-\d{2}$/.test(String(c.date || '')) ? c.date : startDate;
        const stStr = /^\d{2}:\d{2}$/.test(String(c.start_time || '')) ? c.start_time : '08:00';
        const etStr = enforceDefaultEndTime(stStr, c.end_time, defaultEnd || '23:59');
        const endD = etStr <= stStr ? new Date(new Date(`${dStr}T00:00:00`).getTime() + 86400000).toISOString().slice(0, 10) : dStr;
        const posObj = positions.find((p) => String(p.id) === String(c.position_id));
        const sk = posObj
          ? (posObj.skill_id ?? fuzzyMatch(skills, (x) => x.skill_name || '', posObj.position_title || ''))
          : c.skill_id;
        const resolved = resolveCallRate(c.position_id, c.level_override ?? null);
        const siloLabel = String(c.silo || '').trim();
        const baseInstr = String(c.notes || c.role_name || '').trim();
        const callInstructions =
          siloLabel && siloLabel.toLowerCase() !== 'main call' && !baseInstr.includes(`[${siloLabel}]`)
            ? `[${siloLabel}] ${baseInstr}`.trim()
            : baseInstr || null;
        return {
          show_id: sh.id,
          rate_sheet_id: null,
          required_skill_id: sk ? Number(sk) : null,
          position_id: c.position_id ? Number(c.position_id) : null,
          resolved_level: resolved.level > 0 ? resolved.level : null,
          base_pay_rate: resolved.rate > 0 ? resolved.rate : null,
          call_phase: c.phase || 'LOAD_IN',
          call_start: new Date(`${dStr}T${stStr}:00`).toISOString(),
          call_end: new Date(`${endD}T${etStr}:00`).toISOString(),
          headcount_needed: Number(c.qty),
          call_instructions: callInstructions,
          dispatch_status: 'published',
          current_wave_number: 1,
        };
      });
      if (rows.length) {
        const { error: lErr } = await supabase.from('labor_calls').insert(rows);
        if (lErr) { setErr('Show created, but labor_calls failed: ' + lErr.message); return; }
      }
      // Persist uploaded call-sheet PDF to dispatch-docs bucket if a PDF file was uploaded
      if (isPdfFile(file)) {
        await uploadShowPdfViaApi(supabase, sh.id, file!);
      }
      // Persist Employer Format Memory (#1) so recurring call sheets map roles & silos automatically
      if (employerId && calls.length > 0) {
        const nextMem = learnEmployerFormatMemory({
          existing: employerMemory,
          calls,
          positions,
          rawHeaderSnippet: rawText,
        });
        await supabase.from('employers').update({ format_memory_json: nextMem }).eq('id', employerId);
      }
      setProjectName('');
      setEmpJobNumber('');
      setNotes('');
      setRawText('');
      setParsedMsg('');
      setFile(null);
      setCalls([])
      setExcelSheets([])
      setAcceptedSheets([]);
      setRawParsedCalls([]);
      router.refresh();
      router.push(`/dispatch/${sh.id}`);
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : 'Unexpected error saving show');
    } finally {
      setSaving(false);
    }
  }

  async function parseOfflineText() {
    if (!String(rawText ?? '').trim() && file) {
      // Delegate uploaded PDF/MSG/CSV/TXT to server localParse fallback
      if (!requireRateSheetMsgBox()) return
      setParsing(true); setErr(''); setParsedMsg(''); setNeedsReview(false)
      try {
        const fd = new FormData()
        fd.append('mode', 'local')
        fd.append('employerId', employerId)
        fd.append('rateSheetId', rateSheetId)
        fd.append('requireEmployer', 'true')
        fd.append('defaultEndTime', defaultEnd); fd.append('anchorDate', startDate)
        fd.append('file', file)
        setProjectName('')
      setNotes('')
      setCalls([])
      setExcelSheets([])
      setAcceptedSheets([])
      setRawParsedCalls([])
      setParsedMsg('')
      setErr('')
      const res = await fetch('/api/parse-callsheet', { method: 'POST', body: fd })
        const data = await res.json().catch(() => ({}))
        setParsing(false)
        if (!res.ok) { setErr(data.error || 'Local PDF/file parse failed'); return }
        const mapped: DraftCallRow[] = ((data.calls || []) as ParsedApiCall[]).map((c) => ({
          date: c.date || data.start_date || startDate,
          start_time: c.start_time || '08:00',
          end_time: c.end_time || defaultEnd,
          phase: c.phase || 'LOAD_IN',
          role_name: c.role_name || '',
          qty: Number(c.qty) || 1,
          silo: c.silo || 'Main Call',
          notes: c.notes || '',
          position_id: String(c.alias_position_id || fuzzyMatch(positions, (x) => x.position_title || '', c.role_name || '') || ''),
          skill_id: String(c.alias_skill_id || fuzzyMatch(skills, (x) => x.skill_name || '', c.role_name || '') || ''),
        }))
        setCalls(mapped)
        if (data.project_name && !projectName) setProjectName(buildFinalProjectName(data.project_name, testMode, testPrefix))
        if (data.start_date) setStartDate(data.start_date)
        if (data.end_date) setEndDate(data.end_date)
        setNeedsReview(true)
        setParsedMsg(`STAGING ONLY (Local File Fallback): Found ${mapped.length} call line${mapped.length === 1 ? '' : 's'}  -  review below & click Confirm Data Looks Good.`)
      } catch (ex: unknown) {
        setParsing(false)
        setErr(ex instanceof Error ? ex.message : 'Offline file parse failed')
      }
      return
    }
    if (!String(rawText ?? '').trim()) { setErr('Paste call sheet text or drop a file first to parse offline.'); return }
    setErr(''); setNeedsReview(true)
    const parsedOut = localParseCallSheetText(rawText, {
      defaultEndTime: defaultEnd,
      fallbackDate: startDate,
      aliases: skillAliases,
      knownPrefixes,
      stripPrefixes: globalSettings?.strip_venue_prefixes !== false,
    })
    if (!projectName && parsedOut.project_name) setProjectName(buildFinalProjectName(parsedOut.project_name, testMode, testPrefix))
    const empMatch = fuzzyMatch(employers, empName, rawText)
    if (empMatch && !employerId) applyEmployerSelection(String(empMatch))
    const venMatch = fuzzyMatch(venues, venName, rawText)
    if (venMatch && !venueId) applyVenueSelection(String(venMatch))
    const mapped = parsedOut.calls.map((c) => {
      const remembered = useFormatMemory ? matchEmployerRememberedPosition(c.role_name, employerMemory, positions) : ''
      return {
        ...c,
        position_id: remembered || String(fuzzyMatch(positions, (x) => x.position_title || '', c.role_name) || ''),
        skill_id: String(fuzzyMatch(skills, (x) => x.skill_name || '', c.role_name) || ''),
      }
    })
    if (mapped.length) {
      setCalls(mapped)
      setStartDate(parsedOut.start_date)
      setEndDate(parsedOut.end_date)
      setActiveSilo('ALL')
      const sheetsList: string[] = []
      setExcelSheets(sheetsList)
      setAcceptedSheets(sheetsList)
    }
    setParsedMsg(`STAGING ONLY (Offline Parser): Found ${mapped.length} call line${mapped.length === 1 ? '' : 's'}  -  review below & click Confirm Data Looks Good.`)
  }
  const handleToggleTestMode = (nextEnabled: boolean) => {
    setTestMode(nextEnabled)
    setProjectName((prev) => {
      if (!prev.trim()) return prev
      return nextEnabled ? applyTestPrefix(prev, testPrefix) : stripTestPrefix(prev, testPrefix)
    })
  }
  const clearDraft = () => {
    const today = getTodayLocalDate()
    setProjectName('')
    setEmpJobNumber('')
    setManualJobNum(false)
    setVenueId('')
    setEmployerId('')
    setPayrollCompanyId('')
    setMasterContractId('')
    setAutoLinkedCbaNote('')
    setRateSheetId('')
    setStartDate(today)
    setEndDate(today)
    setNotes('')
    setCalls([])
    setExcelSheets([])
    setAcceptedSheets([])
    setFile(null)
    setRawText('')
    setParsedMsg('')
    setErr('')
    setNeedsReview(false)
    setSavedShowId(null)
    setShowFastBuilder(true)
  }
  const addLine = () => setCalls([...calls, { date: startDate || getTodayLocalDate(), start_time: '08:00', end_time: defaultEnd, phase: 'LOAD_IN', role_name: '', qty: 1, skill_id: '', position_id: '', notes: '' }])
  const upd = (i: number, k: keyof DraftCallRow, v: string | number | null) =>
    setCalls((prev) => prev.map((c, idx) => (idx === i ? { ...c, [k]: v } : c)))
  const openPicker = (e: React.MouseEvent<HTMLInputElement>) => { try { e.currentTarget.showPicker?.() } catch {} }
  return (
    <div className="w-full max-w-[1720px] mx-auto px-4 py-4 space-y-5 text-xs text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-lg font-bold text-white">New Job &amp; Call Sheet Intake</h1>
          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1 text-xs font-bold transition ${
              testMode
                ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-sm shadow-amber-500/20'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50 hover:text-amber-200'
            }`}
            title={`Automatically prefix show names with "${testPrefix}" (configured in Admin Rules) for safe testing & cleanup`}
          >
            <input
              type="checkbox"
              checked={testMode}
              onChange={(e) => handleToggleTestMode(e.target.checked)}
              className="accent-amber-400"
            />
            <span>Test Mode ({testPrefix})</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#fast-call-builder"
            onClick={(e) => {
              e.preventDefault()
              jumpToFastCallBuilder()
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900/60 hover:text-white transition"
            title="Expand Fast Call Builder and jump directly to shorthand entry"
          >
            <span>&darr; Jump to Fast Call Builder</span>
          </a>
          <button
            type="button"
            onClick={() => setOpenTestCleanup(true)}
            className="inline-flex items-center gap-1.5 rounded border border-amber-500/50 bg-amber-950/50 px-3 py-1.5 font-semibold text-amber-200 transition hover:bg-amber-900/70"
            title={`Inspect and safely delete shows prefixed with "${testPrefix}"`}
          >
            <span>Clean Up Test Jobs</span>
            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-100">
              {existingTestShowCount}
            </span>
          </button>
          <Link href="/dispatch" className="rounded bg-slate-800 px-3 py-1.5 text-slate-300 hover:bg-slate-700">Back to Dispatch</Link>
        </div>
      </div>
      {testMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/60 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-100">
          <div>
            <strong className="text-amber-300">TEST MODE ACTIVE:</strong> Saving will automatically
            prefix the show name with{' '}
            <code className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono font-bold text-amber-200">
              {testPrefix}
            </code>{' '}
            so you can remove it safely later via <strong>Clean Up Test Jobs</strong>.
          </div>
          {projectName.trim() && (
            <span className="font-mono text-[11px] text-amber-200">
              Will save as: <strong>{buildFinalProjectName(projectName, true, testPrefix)}</strong>
            </span>
          )}
        </div>
      )}
      <TestJobsCleanupModal
        open={openTestCleanup}
        testPrefix={testPrefix}
        onClose={() => setOpenTestCleanup(false)}
        onCleanedUp={(deletedIds) => {
          if (deletedIds.length === 0) return
          const delSet = new Set(deletedIds)
          setAllShows((prev) => prev.filter((s) => !delSet.has(String(s.id))))
          setExistingTestShowCount((prev) => Math.max(0, prev - deletedIds.length))
        }}
      />
      <QuickAddEmployerModal open={openNewEmp} onClose={() => setOpenNewEmp(false)} onCreated={(d) => { const emp = d as unknown as NewJobEmployer; setEmployers((p) => [...p, emp].sort((a, b) => empName(a).localeCompare(empName(b)))); applyEmployerSelection(String(emp.id)) }} />
            <QuickAddVenueModal open={openNewVen} employers={employers} defaultEmployerId={employerId} onClose={() => setOpenNewVen(false)} onCreated={(d) => { const ven = d as unknown as NewJobVenue; setVenues((p) => [...p, ven].sort((a, b) => venName(a).localeCompare(venName(b)))); applyVenueSelection(String(ven.id)) }} />
      {quickPosModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleQuickCreatePos} className="w-full max-w-sm rounded-xl border border-cyan-500/50 bg-slate-900 p-4 shadow-2xl space-y-3">
            <div className="text-sm font-bold text-cyan-300">Quick-Add Master Position</div>
            <label className="block space-y-1"><span className="text-slate-400">Position Title *</span><input required value={quickPosModal.title} onChange={(e) => setQuickPosModal({ ...quickPosModal, title: e.target.value })} className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1"><span className="text-slate-400">Default Level</span><select value={quickPosModal.level} onChange={(e) => setQuickPosModal({ ...quickPosModal, level: Number(e.target.value) })} className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 text-white">{Array.from({ length: 30 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Level {n}</option>)}</select></label>
              <label className="space-y-1"><span className="text-slate-400">Department</span><input value={quickPosModal.dept} onChange={(e) => setQuickPosModal({ ...quickPosModal, dept: e.target.value })} className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 text-white" /></label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setQuickPosModal(null)} className="rounded bg-slate-800 px-3 py-1.5 text-slate-300 hover:bg-slate-700">Cancel</button>
              <button type="submit" disabled={savingPos} className="rounded bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500">{savingPos ? 'Adding...' : 'Save & Assign'}</button>
            </div>
          </form>
        </div>
      )}
      {rateSheetAlertOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/50 bg-slate-900 p-5 shadow-2xl space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <span>NPware Pro &mdash; Employer &amp; Rate Sheet Required</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-200">
              {!employerId ? (
                <>
                  Please select an <strong>Employer</strong> first, then pick an active <strong>Rate Sheet</strong> before dropping or parsing a call sheet so contract exceptions, All-Hands rules, and Level 1&ndash;30 pay rates apply automatically.
                </>
              ) : (
                <>
                  Please select an active <strong>Rate Sheet</strong> for this Employer before dropping or parsing a call sheet so All-Hands rules, contract exceptions, and pay rates apply automatically.
                </>
              )}
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setRateSheetAlertOpen(false)
                  setTimeout(() => (!employerId ? employerRef.current?.focus() : rateSheetRef.current?.focus()), 50)
                }}
                className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
      {err && <div className="rounded border border-red-500/50 bg-red-950/50 p-2.5 text-red-200">{err}</div>}
      {parsedMsg && <div className="rounded border border-emerald-500/60 bg-emerald-950/60 p-2.5 font-semibold text-emerald-200">? {parsedMsg.includes('total headcount') ? parsedMsg : parsedMsg.replace(/(\d+\s+call\s+lines)/i, `$1 / ${calls.reduce((sum, c) => sum + (Number(c.qty) || 0), 0)} total headcount`)}</div>}
      <div className="grid grid-cols-1 gap-3 rounded border border-slate-800 bg-slate-900 p-4 md:grid-cols-2 lg:grid-cols-12">
        {/* Row 1: Employer, Rate Sheet, Venue, Master CBA */}
        <div className={`space-y-1 ${canShowMasterCba ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <div className="flex items-center justify-between text-slate-300 font-semibold">
            <span>1. Employer / Client ({employers.length})</span>
            <button type="button" onClick={() => setOpenNewEmp(true)} className="rounded bg-emerald-600/30 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-600/50">+ New</button>
          </div>
          <select
            ref={employerRef}
            required
            form="new-job-form"
            value={employerId}
            onChange={(e) => applyEmployerSelection(e.target.value)}
            className={`w-full rounded border bg-slate-800 px-2.5 py-1.5 text-white [color-scheme:dark] ${!employerId ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-700'}`}
          >
            <option value="">-- Required: Select Employer First --</option>
            {employers.map((emp) => <option key={emp.id} value={emp.id}>{empName(emp)}</option>)}
          </select>
        </div>
        <div className={`space-y-1 ${canShowMasterCba ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <span className="font-semibold text-amber-300 block">
            2. Active Rate Sheet * ({employerId ? activeSheets.length : 'Pick Employer first'})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              ref={rateSheetRef}
              required
              disabled={!employerId}
              form="new-job-form"
              value={rateSheetId}
              onChange={(e) => applyRateSheetSelection(e.target.value)}
              className={`min-w-0 flex-1 rounded border bg-slate-800 px-2.5 py-1.5 text-amber-200 [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-55 ${employerId && !rateSheetId ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-700'}`}
            >
              <option value="" className="bg-slate-900 text-amber-300">
                {!employerId
                  ? '-- Select an Employer first --'
                  : activeSheets.length === 0
                    ? '-- No active Rate Sheets for this Employer --'
                    : '-- Required: Select Active Rate Sheet --'}
              </option>
              {activeSheets.map((s) => (
                <option key={s.id} value={s.id} className="bg-slate-900 text-slate-100">
                  {s.name}
                  {isRateSheetAllHandsDefault(s) ? ' [All-Hands]' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className={`space-y-1 ${canShowMasterCba ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <div className="flex items-center justify-between text-slate-400">
            <span>3. Venue ({venues.length})</span>
            <button type="button" onClick={() => setOpenNewVen(true)} className="rounded bg-emerald-600/30 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-600/50">+ New</button>
          </div>
          <select form="new-job-form" value={venueId} onChange={(e) => applyVenueSelection(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white [color-scheme:dark]">
            <option value="">Select Venue...</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{venName(v)}</option>)}
          </select>
        </div>
        {canShowMasterCba && (
          <div className="space-y-1 lg:col-span-3">
            <div className="flex items-center justify-between gap-1 text-cyan-300 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <span>4. Master CBA ({visibleMasterCbas.length})</span>
                <HelpBubble
                  title="Governing Master CBA"
                  align="left"
                  text="Select the governing collective bargaining agreement for this show. Powers Ask Your CBA, overtime/turnaround rules, and benefits."
                />
              </span>
              {autoLinkedCbaNote && masterContractId && (
                <span className="rounded border border-emerald-500/40 bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {autoLinkedCbaNote}
                </span>
              )}
            </div>
            <select
              form="new-job-form"
              value={masterContractId}
              onChange={(e) => applyMasterContractSelection(e.target.value)}
              className="w-full rounded border border-cyan-500/50 bg-slate-800 px-2.5 py-1.5 text-cyan-100 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            >
              <option value="">-- Optional / One-Off CBA --</option>
              {visibleMasterCbas.map((mc) => (
                <option key={mc.id} value={mc.id}>
                  {mc.title}
                  {mc.contract_start_date || mc.contract_end_date
                    ? ` (${mc.contract_start_date || '?'}  -  ${mc.contract_end_date || '?'})`
                    : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Row 2: Show / Event Name *, Job #, Emp Job #, Start Date *, End Date * */}
        <label className="space-y-1 lg:col-span-4">
          <span className="flex items-center justify-between text-slate-300 font-semibold">
            <span>Show / Event Name *</span>
            {!projectName.trim() && <span className="text-[10px] font-bold text-amber-400">Required</span>}
          </span>
          <input
            required
            form="new-job-form"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="Event / Show Name"
            className={`w-full rounded border bg-slate-800 px-2.5 py-1.5 text-white ${
              !projectName.trim() ? 'border-amber-500/80 ring-1 ring-amber-500/30' : 'border-slate-700'
            }`}
          />
        </label>
        <label className="space-y-1 lg:col-span-2">
          <span className="text-slate-400 font-semibold">Job #</span>
          <input
            form="new-job-form"
            value={displayedJobNumber}
            onChange={(e) => {
              setManualJobNum(true)
              setJobNumber(e.target.value)
            }}
            className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-mono text-amber-300"
          />
        </label>
        <label className="space-y-1 lg:col-span-2">
          <span className="text-slate-400 font-semibold">Emp Job #</span>
          <input
            form="new-job-form"
            value={empJobNumber}
            onChange={(e) => setEmpJobNumber(e.target.value)}
            placeholder="Client / PO #"
            className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-mono text-cyan-300"
          />
        </label>
        <label className="space-y-1 lg:col-span-2">
          <span className="flex items-center justify-between text-slate-300 font-semibold">
            <span>Start Date *</span>
            {!startDate && <span className="text-[10px] font-bold text-amber-400">Required</span>}
          </span>
          <input
            required
            form="new-job-form"
            type="date"
            onClick={openPicker}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value)
              if (!endDate || endDate < e.target.value) setEndDate(e.target.value)
            }}
            className={`w-full rounded border bg-slate-800 px-2.5 py-1.5 text-white [color-scheme:dark] ${
              !startDate ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-700'
            }`}
          />
        </label>
        <label className="space-y-1 lg:col-span-2">
          <span className="flex items-center justify-between text-slate-300 font-semibold">
            <span>End Date *</span>
            {!endDate && <span className="text-[10px] font-bold text-amber-400">Required</span>}
          </span>
          <input
            required
            form="new-job-form"
            type="date"
            onClick={openPicker}
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={`w-full rounded border bg-slate-800 px-2.5 py-1.5 text-white [color-scheme:dark] ${
              !endDate ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-700'
            }`}
          />
        </label>

        {/* Row 3: Intake options, All-Hands toggle, and default locks */}
        <div className="md:col-span-2 lg:col-span-12 flex flex-wrap items-center gap-4 text-[11px] pt-1 border-t border-slate-800/80">
          <label className="flex items-center gap-1.5 text-emerald-200 font-semibold cursor-pointer" title="ON (Default): Crew on Load-In also cover Show Call and Load-Out. OFF: Keep Show Call & Load-Out as separate dispatchable rows.">
            <input type="checkbox" checked={sameCrewInShowOut} onChange={(e) => { const next = e.target.checked; setSameCrewInShowOut(next); if (rawParsedCalls.length > 0) setCalls(consolidateInShowOutCalls(rawParsedCalls, { enabled: next, splitBySilo }).rows) }} className="accent-emerald-400" />
            <span>Same Crew In / Show / Out</span>
          </label>
          <label className="flex items-center gap-1.5 text-cyan-200 font-semibold cursor-pointer">
            <input type="checkbox" checked={splitBySilo} onChange={(e) => setSplitBySilo(e.target.checked)} className="accent-cyan-400" />
            <span>Split Calls by Room / Silo</span>
          </label>
            <div
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-[11px] font-extrabold transition ${
                !rateSheetId
                  ? 'cursor-not-allowed border-slate-700 bg-slate-900/60 text-slate-500 opacity-60'
                  : allHandsMode
                    ? 'border-amber-400 bg-amber-400/20 text-amber-200 shadow-sm shadow-amber-500/20'
                    : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-amber-400/70 hover:text-amber-200'
              }`}
              title="Maps standard crew calls on this show to the Rate Sheet's unified All-Hands / Level 1 rate while preserving Steward and Head Rigger exceptions"
              onClick={() => {
                if (rateSheetId) handleToggleAllHandsMode(!allHandsMode)
              }}
            >
              <button
                type="button"
                role="switch"
                aria-checked={allHandsMode}
                aria-label="Convert to All-Hands"
                disabled={!rateSheetId}
                onClick={(e) => {
                  e.stopPropagation()
                  handleToggleAllHandsMode(!allHandsMode)
                }}
                className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:cursor-not-allowed ${
                  allHandsMode
                    ? 'border-amber-300 bg-amber-400'
                    : 'border-slate-600 bg-slate-800'
                }`}
              >
                <span
                  className={`inline-block h-2.5 w-2.5 transform rounded-full shadow transition-transform ${
                    allHandsMode ? 'translate-x-4 bg-slate-950' : 'translate-x-0.5 bg-slate-300'
                  }`}
                />
              </button>
              <span>Convert to All-Hands</span>
            </div>
          <span className="font-mono text-slate-400">Default End-Time Lock: <strong className="text-amber-300">{defaultEnd}</strong></span>
          {skillAliases.length > 0 && <span className="text-slate-400">Skill Aliases Loaded: <strong className="text-emerald-300">{skillAliases.length}</strong></span>}
        </div>
        {(allHandsMode || allHandsNotice) && (
          <div
            role="status"
            className={`md:col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
              allHandsMode
                ? 'border-amber-400/70 bg-amber-950/60 text-amber-100'
                : 'border-slate-700 bg-slate-900/80 text-slate-300'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {allHandsMode && (
                <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black uppercase text-slate-950">
                  All-Hands ON
                </span>
              )}
              <span>
                {allHandsNotice ||
                  'All-Hands Active: standard crew calls map to the unified All-Hands / Level 1 rate (Steward & Head Rigger exceptions preserved).'}
              </span>
            </div>
            {selectedSheet && isRateSheetAllHandsDefault(selectedSheet) && allHandsMode && (
              <span className="rounded border border-amber-500/40 bg-amber-900/40 px-2 py-0.5 text-[10px] text-amber-200">
                Default from Rate Sheet
              </span>
            )}
          </div>
        )}
        {selectedEmployer && (
          <div className="md:col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded border border-cyan-500/30 bg-cyan-950/20 px-3 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-cyan-300">Employer Format Memory ({empName(selectedEmployer)}):</span>
              {rememberedAliasCount > 0 ? (
                <span className="text-slate-200">
                  {rememberedAliasCount} learned role alias{rememberedAliasCount === 1 ? '' : 'es'}
                  {employerMemory?.defaultSilos?.length ? `  -  ${employerMemory.defaultSilos.length} silos` : ''}
                  {employerMemory?.sampleCount ? ` (${employerMemory.sampleCount} past intake${employerMemory.sampleCount === 1 ? '' : 's'})` : ''}
                </span>
              ) : (
                <span className="text-slate-400">Will auto-learn role mappings &amp; silos when this show is saved.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-cyan-200 cursor-pointer">
                <input type="checkbox" checked={useFormatMemory} onChange={(e) => setUseFormatMemory(e.target.checked)} className="accent-cyan-400" />
                <span>Auto-Apply Memory</span>
              </label>
              {rememberedAliasCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await supabase.from('employers').update({ format_memory_json: {} }).eq('id', selectedEmployer.id)
                    setEmployers((prev) => prev.map((e) => (String(e.id) === String(selectedEmployer.id) ? { ...e, format_memory_json: {} } : e)))
                  }}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
                >
                  Clear Memory
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <div onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); if (!requireRateSheetMsgBox()) return; const f = e.dataTransfer.files?.[0]; if (f) { setFile(f); handleParse(f) } }} className={`space-y-2 rounded border-2 border-dashed p-3 transition ${!employerId || !rateSheetId ? 'border-amber-500/40 bg-slate-900/60 opacity-85' : dragging ? 'border-cyan-400 bg-cyan-950/30' : 'border-cyan-500/30 bg-slate-900'}`}>
        <div className="flex items-center justify-between">
          <span className="font-semibold text-cyan-300">Drag &amp; Drop Call Sheet (PDF, CSV, TXT, EML, MSG, Image) or Paste Email Below {(!employerId || !rateSheetId) && <span className="ml-2 rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] text-amber-300">{!employerId ? 'Select Employer first' : 'Select Rate Sheet first'}</span>}</span>
          {file && <span className="rounded bg-cyan-950 px-2 py-0.5 text-cyan-200">{file.name} <button type="button" onClick={() => setFile(null)} className="ml-1 text-rose-300">x</button></span>}
        </div>
        <textarea rows={4} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder="Drop a call sheet file anywhere in this box, or paste employer call sheet email text here..." className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white" />
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" onChange={(e) => { if (!requireRateSheetMsgBox()) { e.target.value = ''; return; } const f = e.target.files?.[0] || null; setFile(f); if (f) handleParse(f) }} className="text-slate-300" />
          <button
            type="button"
            onClick={() => { setParseMode('cloud'); handleParse() }}
            disabled={parsing}
            aria-busy={parsing}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs transition ${
              parsing
                ? 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-200 animate-pulse cursor-wait'
                : 'bg-cyan-400 text-slate-950 font-extrabold shadow-md shadow-cyan-500/25 hover:bg-cyan-300'
            }`}
          >
            {parsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Parsing...</span>
              </>
            ) : (
              <span>Parse Call Sheet</span>
            )}
          </button>
          <button type="button" disabled={parsing} onClick={parseOfflineText} className="rounded-lg border border-amber-500/50 bg-amber-950/60 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50">Parse Offline (No AI)</button>
        </div>
        {parsing && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border-2 border-amber-400 bg-amber-950/90 px-3.5 py-2 text-xs font-semibold text-amber-100"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
            <span>
              Parsing{file ? ` "${file.name}"` : ' call sheet'}  -  extracting schedule lines, dates, and crew positions...
            </span>
          </div>
        )}
      </div>
      <form id="new-job-form" onSubmit={handleCreate} className="space-y-4 rounded border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-slate-800">
          {needsReview && <button type="button" onClick={() => setNeedsReview(false)} className="rounded bg-amber-600 px-3 py-2 font-bold text-white hover:bg-amber-500">Confirm Data Looks Good</button>}
          <button
            type="submit"
            disabled={
              saving ||
              needsReview ||
              (!savedShowId && (
                !employerId ||
                !rateSheetId ||
                !startDate ||
                !endDate ||
                !projectName.trim() ||
                crossCheck.unmappedCount > 0 ||
                (crossCheck.zeroRateCount > 0 && !ackZeroRates)
              ))
            }
            className={`rounded px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40 ${
              testMode ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {saving
              ? 'Saving...'
              : savedShowId
                ? 'Open in Dispatch \u2192'
                : !employerId
                  ? 'Select Employer Above'
                  : !rateSheetId
                    ? 'Select Rate Sheet Above'
                    : !startDate || !endDate
                      ? 'Enter Job Dates Above'
                      : !projectName.trim()
                        ? 'Enter Show Name Above'
                        : crossCheck.unmappedCount > 0
                          ? `Fix ${crossCheck.unmappedCount} Unmapped Role(s) First`
                          : crossCheck.zeroRateCount > 0 && !ackZeroRates
                            ? `Verify ${crossCheck.zeroRateCount} $0.00 Rate Row(s) Below`
                            : needsReview
                              ? 'Locked: Confirm Above First'
                              : testMode
                                ? `Create Test Show (${testPrefix}) & Open Dispatch`
                                : 'Create Show & Open Dispatch'}
          </button>

          <button
            type="button"
            onClick={handleSaveAndJumpFastBuilder}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50 transition"
            title="Validate mandatory job fields, save the show record to Supabase, and focus Fast Call Builder"
          >
            <Zap className="h-4 w-4 fill-slate-950 text-slate-950" />
            <span>⚡ Save &amp; Fast Call Builder</span>
          </button>

          <a
            href="#fast-call-builder"
            onClick={(e) => {
              e.preventDefault()
              jumpToFastCallBuilder()
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-900/60 hover:text-white transition"
            title="Expand Fast Call Builder and jump directly to shorthand entry"
          >
            <span>&darr; Jump to Fast Call Builder</span>
          </a>

          {savedShowId && (
            <Link
              href={`/dispatch/${savedShowId}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400 bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 shadow transition"
            >
              <span>Go to Dispatch &rarr;</span>
            </Link>
          )}

          <button type="button" onClick={clearDraft} className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 font-semibold text-rose-200 hover:bg-rose-900/70">Discard / Clear</button>
        </div>

        {/* Automatic Rate-Sheet Cross-Check Audit Banner (#2) */}
        {rateSheetId && calls.length > 0 && (
          <div className={`rounded-lg border p-3 space-y-2 ${crossCheck.isClean ? 'border-emerald-500/40 bg-emerald-950/25' : crossCheck.unmappedCount > 0 ? 'border-rose-500/60 bg-rose-950/30' : 'border-amber-500/60 bg-amber-950/30'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-bold">
                <span className={crossCheck.isClean ? 'text-emerald-300' : crossCheck.unmappedCount > 0 ? 'text-rose-300' : 'text-amber-300'}>
                  Rate-Sheet Cross-Check ({selectedSheet?.name || 'Active Sheet'}):
                </span>
                <span className="rounded bg-emerald-950/80 border border-emerald-500/40 px-2 py-0.5 text-[11px] text-emerald-200">
                  {crossCheck.verifiedCount} Verified
                </span>
                {crossCheck.unmappedCount > 0 && (
                  <span className="rounded bg-rose-950/80 border border-rose-500/50 px-2 py-0.5 text-[11px] text-rose-200">
                    {crossCheck.unmappedCount} Unmapped Skill{crossCheck.unmappedCount === 1 ? '' : 's'}
                  </span>
                )}
                {crossCheck.zeroRateCount > 0 && (
                  <span className="rounded bg-amber-950/80 border border-amber-500/50 px-2 py-0.5 text-[11px] text-amber-200">
                    {crossCheck.zeroRateCount} $0.00 Rate Row{crossCheck.zeroRateCount === 1 ? '' : 's'} (L{crossCheck.zeroRateLevels.join(', L')})
                  </span>
                )}
              </div>
              {crossCheck.zeroRateCount > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Link href="/admin/rate-sheets" target="_blank" className="rounded border border-cyan-500/50 bg-cyan-950/60 px-2 py-0.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900">
                    Set Level Rates &rarr;
                  </Link>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer">
                    <input type="checkbox" checked={ackZeroRates} onChange={(e) => setAckZeroRatesKey(e.target.checked ? zeroRatesScopeKey : null)} className="accent-amber-400" />
                    <span>Allow $0.00 Rates for Now</span>
                  </label>
                </div>
              )}
            </div>

            {crossCheck.unmappedUniqueRoles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-rose-200">Instant Canonical Creation:</span>
                {crossCheck.unmappedUniqueRoles.map((u) => (
                  <button
                    key={u.roleName}
                    type="button"
                    onClick={() =>
                      setQuickPosModal({
                        idx: u.sampleIndex,
                        title: u.roleName,
                        level: 2,
                        dept: 'Stagehand',
                      })
                    }
                    className="rounded border border-rose-400/60 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-rose-200 hover:bg-rose-900/70"
                  >
                    + Add &amp; Map &ldquo;{u.roleName}&rdquo; ({u.rowCount})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Crew Headcount & Skill Gap Prediction (#4) */}
        <SkillGapForecastPanel
          calls={calls}
          positions={positions}
          skills={skills}
          startDate={startDate}
          endDate={endDate}
          defaultEndTime={defaultEnd}
        />
        
        {excelSheets.length > 1 && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-300">
                Excel Workbook Tabs ({acceptedSheets.length} of {excelSheets.length} accepted)
              </span>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button type="button" onClick={() => setAcceptedSheets(excelSheets)} className="rounded bg-emerald-700/60 px-2 py-0.5 font-semibold text-white hover:bg-emerald-600">Accept All</button>
                <button type="button" onClick={() => setAcceptedSheets([])} className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-300 hover:bg-slate-700">Clear All</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {excelSheets.map((tab) => {
                const checked = acceptedSheets.includes(tab)
                const tabRows = calls.filter((r) => (String(r.silo || '').trim() || 'Main Call') === tab)
                const tabHead = tabRows.reduce((s, r) => s + (Number(r.qty) || 0), 0)
                return (
                  <label key={tab} className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${checked ? 'border-emerald-400/70 bg-emerald-900/50 text-emerald-100' : 'border-slate-700 bg-slate-900/70 text-slate-400'}`}>
                    <input type="checkbox" checked={checked} onChange={() => setAcceptedSheets((prev) => prev.includes(tab) ? prev.filter((x) => x !== tab) : [...prev, tab])} className="accent-emerald-400" />
                    <span>{tab}</span>
                    <span className="text-[10px] text-slate-300">({tabRows.length} rows / {tabHead} crew)</span>
                  </label>
                )
              })}
            </div>
          </div>
        )}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">Labor Calls ({(excelSheets.length > 1 ? calls.filter((c) => acceptedSheets.includes(String(c.silo || '').trim() || 'Main Call')) : calls).length} rows / {(excelSheets.length > 1 ? calls.filter((c) => acceptedSheets.includes(String(c.silo || '').trim() || 'Main Call')) : calls).reduce((s, c) => s + (Number(c.qty) || 0), 0)} total headcount)</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {distinctSilos.length > 1 && (
                <>
                  <button type="button" onClick={() => setActiveSilo('ALL')} className={`rounded px-2 py-0.5 text-[11px] font-bold ${activeSilo === 'ALL' ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>All Silos ({calls.length})</button>
                  {distinctSilos.map((silo) => (
                    <button key={silo} type="button" onClick={() => setActiveSilo(silo)} className={`rounded px-2 py-0.5 text-[11px] font-bold ${activeSilo === silo ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                      {silo} ({calls.filter((c) => (String(c.silo || 'Main Call').trim() || 'Main Call') === silo).length})
                    </button>
                  ))}
                </>
              )}
              <button
                type="button"
                onClick={() => setShowFastBuilder((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-bold transition ${
                  showFastBuilder
                    ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow'
                    : 'bg-slate-800 text-emerald-300 hover:bg-slate-700'
                }`}
              >
                <Zap className="h-3.5 w-3.5 text-emerald-400" />
                <span>Fast Call Builder</span>
              </button>
              <button type="button" onClick={addLine} className="rounded bg-slate-800 px-2.5 py-1 text-cyan-300 hover:bg-slate-700">+ Add Call Line</button>
            </div>
          </div>

          {showFastBuilder && (
            <div id="fast-call-builder">
              <QuickCallBuilder
                id="fast-call-builder"
                isInline
                showId={savedShowId || undefined}
                contractId={rateSheetId}
                defaultDate={startDate}
                defaultCallEndTime={defaultEnd}
                skills={skills}
                positions={positions}
                levelRates={levelRates}
                overrides={overrides}
                onAddCalls={
                  !savedShowId
                    ? (newCalls) => {
                        setCalls((prev) => [...prev, ...newCalls])
                      }
                    : undefined
                }
                onCreated={() => {
                  if (savedShowId) {
                    router.push(`/dispatch/${savedShowId}`)
                  }
                }}
                onClose={() => setShowFastBuilder(false)}
              />
            </div>
          )}
          {calls.map((c, idx) => {
            const rowSilo = String(c.silo || 'Main Call').trim() || 'Main Call'
            if (excelSheets.length > 1 && !acceptedSheets.includes(rowSilo)) return null
            if (activeSilo !== 'ALL' && rowSilo !== activeSilo) return null
            return (
            <div key={idx} className="grid grid-cols-2 gap-1.5 md:grid-cols-12 items-center">
              <input {...gridCellProps('newjob-call', idx, 0)} type="date" onClick={openPicker} value={c.date} onChange={(e) => upd(idx, 'date', e.target.value)} className="rounded bg-slate-800 px-1.5 py-1 [color-scheme:dark]" />
              <input {...gridCellProps('newjob-call', idx, 1)} type="text" placeholder="HH:MM" value={c.start_time} onChange={(e) => upd(idx, 'start_time', e.target.value)} onBlur={(e) => upd(idx, 'start_time', to24h(e.target.value, c.start_time))} className="rounded bg-slate-800 px-1.5 py-1" />
              <input {...gridCellProps('newjob-call', idx, 2)} type="text" placeholder={defaultEnd} value={c.end_time} onChange={(e) => upd(idx, 'end_time', e.target.value)} onBlur={(e) => upd(idx, 'end_time', enforceDefaultEndTime(c.start_time, to24h(e.target.value, defaultEnd), defaultEnd))} className="rounded bg-slate-800 px-1.5 py-1" />
              <input {...gridCellProps('newjob-call', idx, 3)} type="number" min={1} value={c.qty} onChange={(e) => upd(idx, 'qty', e.target.value)} className="rounded bg-slate-800 px-1.5 py-1" />
              {(() => {
                const info = resolveCallRate(c.position_id, c.level_override ?? null)
                return (<>
                  <select {...gridCellProps('newjob-call', idx, 4)} value={c.position_id} onChange={(e) => { upd(idx, 'position_id', e.target.value); upd(idx, 'level_override', null) }} className={`rounded bg-slate-800 px-1.5 py-1 md:col-span-2 ${!c.position_id ? 'border border-amber-500/70 text-amber-200' : ''}`}><option value="">Position...</option>{positions.map((p) => { const r = resolveCallRate(p.id); return <option key={p.id} value={p.id}>{p.position_title} (L{r.level}{r.rate > 0 ? `  -  $${r.rate.toFixed(2)}` : ''}{r.showCallRate > 0 ? ` / Sho $${r.showCallRate.toFixed(2)}` : ''})</option> })}</select>
                  {c.position_id ? (
                    <div
                      className={`md:col-span-2 inline-flex items-center justify-between gap-1.5 rounded px-2 py-1 font-mono text-[11px] font-bold whitespace-nowrap ${info.rate > 0 || info.showCallRate > 0 ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40' : 'bg-amber-950/80 text-amber-300 border border-amber-500/40'}`}
                      title={`Level ${info.level}${info.isManualLevelOverride ? ' (Dispatcher Override)' : info.isOverride ? ' (Rate Sheet Override)' : ''}  -  Hourly $${info.rate.toFixed(2)}/hr${info.showCallRate > 0 ? `  -  Show Call $${info.showCallRate.toFixed(2)}` : ''}`}
                    >
                      <select
                        aria-label={`Override pay level for row ${idx + 1}`}
                        value={info.level}
                        onChange={(e) => upd(idx, 'level_override', Number(e.target.value))}
                        className="rounded bg-slate-950/80 px-1 py-0.5 text-[10px] font-bold text-cyan-200 [color-scheme:dark] focus:outline-none"
                      >
                        {Array.from({ length: 30 }, (_, n) => n + 1).map((n) => (
                          <option key={n} value={n}>
                            L{n}
                          </option>
                        ))}
                      </select>
                      <span className="whitespace-nowrap">
                        {info.isOverride ? '*' : ''}${info.rate.toFixed(2)}
                        {info.showCallRate > 0 ? ` / $${info.showCallRate.toFixed(0)}` : ''}
                      </span>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setQuickPosModal({ idx, title: stripVenueEmployerPrefixes(String(c.role_name || c.notes || '').replace(/^\[|\]$/g, '').split('|').pop()?.trim() || '', knownPrefixes), level: 2, dept: 'Stagehand' })} className="inline-flex items-center justify-center gap-1 rounded bg-rose-950/90 px-1.5 py-1 font-mono text-[11px] font-bold text-rose-200 border border-rose-500/60 hover:bg-rose-900 animate-pulse" title="Click to quick-add this position">
                      NO POS! +Add
                    </button>
                  )}
                </>)
              })()}
              <input {...gridCellProps('newjob-call', idx, 5)} value={c.silo ?? 'Main Call'} onChange={(e) => upd(idx, 'silo', e.target.value)} placeholder="Silo / Room" className="rounded bg-slate-800 px-1.5 py-1 text-cyan-200" />
              <input {...gridCellProps('newjob-call', idx, 6)} value={c.notes ?? ''} onChange={(e) => upd(idx, 'notes', e.target.value)} placeholder="Notes / Gear..." className="rounded bg-slate-800 px-2 py-1 md:col-span-2" />
              <button type="button" onClick={() => setCalls(calls.filter((_, j) => j !== idx))} className="rounded bg-red-950/60 px-2 py-1 text-red-300">Remove</button>
            </div>
            )
          })}
        </div>
        </form>
    </div>
  )
}









