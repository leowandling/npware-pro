'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import {
  AlertTriangle,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CopyPlus,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import AdminSubNav from '@/components/AdminSubNav'
import { ContractAssistantDrawer } from '@/components/ContractAssistantDrawer'
import { HelpBubble } from '@/components/HelpBubble'
import { CbaExpiryBadge, cbaCountdownText, resolveCbaAlertDays } from '@/components/CbaExpiryBadge'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import {
  savePendingCbaRateSheetDraft,
  type GenerateRateSheetFromCbaResponse,
} from '@/lib/cbaRateSheetDraft'
import {
  CONTRACT_PDF_BUCKET,
  getContractPdfHref,
  isPdfFile,
  uploadMasterContractPdfViaApi,
} from '@/lib/contractPdfStorage'
import { matchEmployerByName } from '@/lib/employerMatch'
import {
  daysUntilContractExpiry,
  findDuplicateMasterContract,
  isNonColaBenefitNote,
  mergeParsedDraftIntoExistingContract,
  normalizeAnnualIncreases,
  normalizeClauses,
  type AnnualWageIncrease,
  type ColaCpiMode,
  type ContractClause,
  type MasterContractRecord,
} from '@/lib/masterContracts'
import {
  formatConsecutiveDayScopeLabel,
  type ExtractedContractRules,
} from '@/lib/rateSheetRules'
import type { TableRow } from '@/lib/supabase'

type EmployerOption = TableRow<'employers'> & {
  company_name?: string | null
  name?: string | null
}

interface ChildRateSheetSummary {
  id: string
  contract_name: string
  parent_contract_id: string | null
  employer_id: string | null
  is_active: boolean | null
  contract_end_date: string | null
}

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

function getEmployerDisplayName(e: EmployerOption | null | undefined): string {
  return e?.legal_name || e?.company_name || e?.name || ''
}
const empName = getEmployerDisplayName

function sanitizeIsoDate(raw: string | null | undefined): {
  value: string | null
  dropped: string | null
} {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { value: null, dropped: null }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d))
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      return { value: trimmed, dropped: null }
    }
  }
  return { value: null, dropped: trimmed }
}

function withinEditDistance(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr.push(val)
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return false
    prev = curr
  }
  return prev[b.length] <= maxDist
}

function matchesContractFuzzy(haystack: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  const tokens = q.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true

  const normalized = haystack.toLowerCase()
  const compact = normalized.replace(/[^a-z0-9]/g, '')
  const words = normalized.split(/[^a-z0-9]+/).filter(Boolean)
  const initials = words.map((w) => w[0]).join('')

  return tokens.every((rawToken) => {
    if (normalized.includes(rawToken)) return true
    const cleanToken = rawToken.replace(/[^a-z0-9]/g, '')
    if (!cleanToken) return true
    if (compact.includes(cleanToken)) return true
    if (cleanToken.length >= 2 && initials.includes(cleanToken)) return true
    if (cleanToken.length >= 4) {
      const maxDist = cleanToken.length >= 7 ? 2 : 1
      if (
        words.some(
          (w) =>
            withinEditDistance(cleanToken, w, maxDist) ||
            (w.length > cleanToken.length &&
              withinEditDistance(cleanToken, w.slice(0, cleanToken.length), 1))
        )
      ) {
        return true
      }
    }
    return false
  })
}

export default function AdminMasterContractsPage() {
  const router = useRouter()
  const [org, setOrg] = useState<TableRow<'org_settings'> | null>(null)
  const [employers, setEmployers] = useState<EmployerOption[]>([])
  const [masterContracts, setMasterContracts] = useState<MasterContractRecord[]>([])
  const [childSheets, setChildSheets] = useState<ChildRateSheetSummary[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [draft, setDraft] = useState<MasterContractRecord | null>(null)

  const [rawText, setRawText] = useState('')
  const [pickedFile, setPickedFile] = useState<File | null>(null)
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null)
  const [uploadingPdfId, setUploadingPdfId] = useState<string | null>(null)
  const [generatingContractId, setGeneratingContractId] = useState<string | null>(null)
  const [generatingContractTitle, setGeneratingContractTitle] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)
  const [savingMode, setSavingMode] = useState<'save' | 'copy' | null>(null)
  const saving = savingMode !== null
  const [addingEmployer, setAddingEmployer] = useState(false)
  const [detectedEmployerMeta, setDetectedEmployerMeta] = useState<{
    name: string
    isMulti: boolean
    autoMatched: boolean
  } | null>(null)
  const [clauseSearch, setClauseSearch] = useState('')
  const [contractSearch, setContractSearch] = useState('')
  const [showExpiringPanel, setShowExpiringPanel] = useState(false)
  const [showExpiredCountdown, setShowExpiredCountdown] = useState(false)
  const [showOfflineParse, setShowOfflineParse] = useState(false)
  const [rulesDetailsExpanded, setRulesDetailsExpanded] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [duplicateMatch, setDuplicateMatch] = useState<MasterContractRecord | null>(null)
  const [duplicateMatchReason, setDuplicateMatchReason] = useState<string>('')
  const [isDragOverUpload, setIsDragOverUpload] = useState(false)
  const [moreActionsOpen, setMoreActionsOpen] = useState(false)
  const uploadFileInputRef = useRef<HTMLInputElement | null>(null)
  const rowPdfInputRef = useRef<HTMLInputElement | null>(null)
  const reparseInputRef = useRef<HTMLInputElement | null>(null)
  const duplicateBannerRef = useRef<HTMLDivElement | null>(null)
  const moreActionsRef = useRef<HTMLDivElement | null>(null)
  const [rowPdfTarget, setRowPdfTarget] = useState<MasterContractRecord | null>(null)

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 4000)
  }

  const loadAll = useCallback(async () => {
    setErrMsg(null)
    const [orgRes, empRes, mcRes, csRes] = await Promise.all([
      sb.from('org_settings').select('*').limit(1).maybeSingle(),
      sb.from('employers').select('*'),
      sb.from('master_contracts').select('*').order('created_at', { ascending: false }),
      sb.from('contracts').select('id, contract_name, parent_contract_id, employer_id, is_active, contract_end_date').order('contract_name'),
    ])
    if (mcRes.error) setErrMsg(`Master contracts load error: ${mcRes.error.message}`)
    setOrg(orgRes.data || null)
    setEmployers(
      ((empRes.data || []) as EmployerOption[]).sort((a, b) =>
        empName(a).localeCompare(empName(b))
      )
    )
    setMasterContracts(
      ((mcRes.data || []) as Array<TableRow<'master_contracts'>>).map((r) => ({
        ...r,
        clauses_json: normalizeClauses(r.clauses_json),
        annual_increases_json: normalizeAnnualIncreases(r.annual_increases_json),
        default_rules_json:
          r.default_rules_json && typeof r.default_rules_json === 'object' && !Array.isArray(r.default_rules_json)
            ? (r.default_rules_json as ExtractedContractRules)
            : {},
      }))
    )
    setChildSheets(csRes.data || [])
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadAll()
    })
    return () => {
      active = false
    }
  }, [loadAll])

  const activeContract: MasterContractRecord | null = useMemo(() => {
    if (draft) return draft
    return masterContracts.find((c) => c.id === selectedId) || null
  }, [draft, masterContracts, selectedId])

  const cbaAlertDays = resolveCbaAlertDays(org)

  const upcomingExpiringContracts = useMemo(
    () =>
      masterContracts
        .filter((c) => !c.is_test && c.contract_end_date)
        .map((c) => ({ contract: c, days: daysUntilContractExpiry(c.contract_end_date) }))
        .filter(
          (x): x is { contract: MasterContractRecord; days: number } =>
            x.days !== null && x.days >= 0 && x.days <= cbaAlertDays
        )
        .sort((a, b) => a.days - b.days),
    [masterContracts, cbaAlertDays]
  )

  const expiredContracts = useMemo(
    () =>
      masterContracts
        .filter((c) => !c.is_test && c.contract_end_date)
        .map((c) => ({ contract: c, days: daysUntilContractExpiry(c.contract_end_date) }))
        .filter(
          (x): x is { contract: MasterContractRecord; days: number } =>
            x.days !== null && x.days < 0
        )
        .sort((a, b) => b.days - a.days),
    [masterContracts]
  )

  const employerNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of employers) {
      map.set(String(e.id), getEmployerDisplayName(e))
    }
    return map
  }, [employers])

  const sortedMasterContracts = useMemo(
    () =>
      [...masterContracts].sort((a, b) =>
        String(a.title || '').localeCompare(String(b.title || ''), undefined, {
          sensitivity: 'base',
        })
      ),
    [masterContracts]
  )

  const filteredMasterContracts = useMemo(() => {
    if (!contractSearch.trim()) return sortedMasterContracts
    return sortedMasterContracts.filter((mc) => {
      const employerLabel = mc.employer_id ? employerNameById.get(String(mc.employer_id)) || '' : ''
      const haystack = [
        mc.title,
        employerLabel,
        mc.pdf_file_name,
        mc.contract_start_date,
        mc.contract_end_date,
        mc.notes,
      ]
        .filter(Boolean)
        .join(' ')
      return matchesContractFuzzy(haystack, contractSearch)
    })
  }, [sortedMasterContracts, employerNameById, contractSearch])

  useEffect(() => {
    if (!moreActionsOpen) return
    const onDocMouseDown = (e: MouseEvent) => {
      if (moreActionsRef.current && !moreActionsRef.current.contains(e.target as Node)) {
        setMoreActionsOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreActionsOpen(false)
    }
    document.addEventListener('mousedown', onDocMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [moreActionsOpen])

  function selectExistingContract(contractId: string) {
    setDraft(null)
    setPendingPdfFile(null)
    setDuplicateMatch(null)
    setDuplicateMatchReason('')
    setClauseSearch('')
    setRulesDetailsExpanded(false)
    setMoreActionsOpen(false)
    setSelectedId(contractId)
  }

  function startNewDraft(stagedFile?: File | null) {
    const today = new Date().toISOString().slice(0, 10)
    const plus3Yr = new Date(Date.now() + 365 * 3 * 86400000).toISOString().slice(0, 10)
    const stagedPdf = stagedFile && isPdfFile(stagedFile) ? stagedFile : null
    setSelectedId('')
    setDetectedEmployerMeta(null)
    setPendingPdfFile(stagedPdf)
    setDuplicateMatch(null)
    setDuplicateMatchReason('')
    setClauseSearch('')
    setRulesDetailsExpanded(false)
    setMoreActionsOpen(false)
    setErrMsg(null)
    setDraft({
      id: '',
      local_id: org?.org_id || null,
      employer_id: null,
      title: '',
      contract_start_date: today,
      contract_end_date: plus3Yr,
      clauses_json: [],
      default_rules_json: {},
      annual_increases_json: [],
      notes: '',
      raw_text: null,
      pdf_storage_path: null,
      pdf_file_name: stagedPdf ? stagedPdf.name : null,
      is_test: false,
    })
  }

  async function handleGenerateRateSheetFromCba(contract: MasterContractRecord) {
    if (!contract?.id || generatingContractId) return
    setErrMsg(null)
    setGeneratingContractId(contract.id)
    setGeneratingContractTitle(contract.title || 'Master CBA')

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      try {
        const { data: sessionData } = await sb.auth.getSession()
        const token = sessionData?.session?.access_token
        if (token) headers.Authorization = `Bearer ${token}`
      } catch {
        // Proceed with session cookie fallback
      }

      const res = await fetch('/api/generate-ratesheet-from-cba', {
        method: 'POST',
        headers,
        body: JSON.stringify({ contractId: contract.id }),
      })
      const json = (await res.json().catch(() => ({}))) as GenerateRateSheetFromCbaResponse

      if (!res.ok || !json.ok || !json.data) {
        setErrMsg(json.error || 'Could not generate a Rate Sheet draft from this Master CBA.')
        setGeneratingContractId(null)
        setGeneratingContractTitle(null)
        return
      }

      savePendingCbaRateSheetDraft(json.data)
      appToast(`Draft ready from "${contract.title}" — opening Rate Sheet Builder...`)
      router.push(`/admin/rate-sheets?fromCba=${encodeURIComponent(contract.id)}`)
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Network error generating Rate Sheet draft.'
      setErrMsg(message)
      setGeneratingContractId(null)
      setGeneratingContractTitle(null)
    }
  }

  async function handleAttachPdfToContract(contract: MasterContractRecord, file: File) {
    if (!isPdfFile(file)) {
      setErrMsg('Only PDF files (.pdf) can be attached to a Master CBA.')
      return
    }
    setErrMsg(null)
    if (!contract.id) {
      setPendingPdfFile(file)
      updateActive({ pdf_file_name: file.name })
      flash(`Staged "${file.name}" — click Save Master CBA to upload to storage.`)
      return
    }

    setUploadingPdfId(contract.id)
    const up = await uploadMasterContractPdfViaApi(sb, contract.id, file)
    setUploadingPdfId(null)

    if (up.error || !up.path) {
      setErrMsg(up.error || 'PDF upload failed.')
      return
    }

    setMasterContracts((prev) =>
      prev.map((c) =>
        c.id === contract.id
          ? { ...c, pdf_storage_path: up.path, pdf_file_name: up.fileName }
          : c
      )
    )
    flash(`Attached CBA PDF "${up.fileName}" to "${contract.title}"!`)
  }

  function updateActive(patch: Partial<MasterContractRecord>) {
    if (!activeContract) return
    const next = { ...activeContract, ...patch }
    if (draft || !activeContract.id) setDraft(next)
    else setMasterContracts((prev) => prev.map((c) => (c.id === activeContract.id ? next : c)))
  }

  function updateRule(key: string, value: unknown) {
    if (!activeContract) return
    updateActive({
      default_rules_json: {
        ...(activeContract.default_rules_json || {}),
        [key]: value,
      },
    })
  }

  async function runParse(
    mode: 'cloud' | 'offline',
    options?: {
      fileOverride?: File | null
      targetExisting?: MasterContractRecord | null
    }
  ) {
    const f = options?.fileOverride !== undefined ? options.fileOverride : pickedFile
    const targetExisting = options?.targetExisting || null
    const textToParse = targetExisting ? '' : rawText.trim()
    if (!f && !textToParse) {
      setErrMsg('Upload a CBA PDF/TXT file or paste contract text first.')
      return
    }

    // Top parser always starts a fresh Master CBA draft (clears selectedId) unless explicitly re-parsing an existing CBA
    if (!targetExisting) {
      setSelectedId('')
    }
    if (isPdfFile(f)) {
      setPendingPdfFile(f)
    } else if (!targetExisting) {
      setPendingPdfFile(null)
    }

    setParsing(true)
    setErrMsg(null)
    setDuplicateMatch(null)
    setDuplicateMatchReason('')
    try {
      const fd = new FormData()
      fd.append('mode', mode)
      if (f) fd.append('file', f)
      if (textToParse) fd.append('text', textToParse)

      const res = await fetch('/api/parse-contract', { method: 'POST', body: fd })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.data) {
        setErrMsg(json.error || 'Contract parse failed.')
        return
      }
      const d = json.data
      const detectedEmpName = String(d.detected_employer_name || d.employer_name || '').trim()
      const clientMatch = detectedEmpName ? matchEmployerByName(detectedEmpName, employers) : null
      const isMulti = Boolean(d.is_multi_employer && !d.matched_employer_id && !clientMatch?.matched_employer_id)
      const matchedEmpId =
        !isMulti && (d.matched_employer_id || clientMatch?.matched_employer_id)
          ? String(d.matched_employer_id || clientMatch?.matched_employer_id)
          : null

      const base: MasterContractRecord = targetExisting || {
        id: '',
        local_id: org?.org_id || null,
        employer_id: null,
        title: '',
        contract_start_date: '',
        contract_end_date: '',
        clauses_json: [],
        default_rules_json: {},
        annual_increases_json: [],
        notes: '',
        raw_text: null,
        pdf_storage_path: null,
        pdf_file_name: null,
        is_test: false,
      }

      const shouldAutoPrefill = Boolean(!base.employer_id && !isMulti && matchedEmpId)
      setDetectedEmployerMeta(
        detectedEmpName
          ? { name: detectedEmpName, isMulti, autoMatched: shouldAutoPrefill }
          : null
      )

      const rawTitle = String(
        targetExisting
          ? base.title || d.title || f?.name.replace(/\.[^.]+$/, '') || 'Parsed Master CBA'
          : d.title || f?.name.replace(/\.[^.]+$/, '') || 'Parsed Master CBA'
      ).trim()
      const parsedBenefits =
        d.benefits && typeof d.benefits === 'object' && !Array.isArray(d.benefits)
          ? (d.benefits as Record<string, unknown>)
          : {}
      const nextDraft: MasterContractRecord = {
        ...base,
        title: rawTitle,
        employer_id: shouldAutoPrefill ? matchedEmpId : base.employer_id || null,
        contract_start_date: d.contract_start_date || base.contract_start_date || null,
        contract_end_date: d.contract_end_date || base.contract_end_date || null,
        clauses_json: normalizeClauses(d.clauses_json),
        annual_increases_json: normalizeAnnualIncreases(
          d.annual_increases_json ?? base.annual_increases_json
        ),
        default_rules_json: {
          ...(base.default_rules_json || {}),
          ...(d.default_rules_json || {}),
          ...Object.fromEntries(
            Object.entries(parsedBenefits).filter(([, v]) => v !== null && v !== undefined && v !== '')
          ),
        },
        notes: d.notes || base.notes || '',
        raw_text: typeof d.raw_text === 'string' && d.raw_text.trim() ? d.raw_text : base.raw_text || null,
        pdf_file_name: isPdfFile(f) ? f!.name : base.pdf_file_name || null,
        is_test: Boolean(base.is_test),
      }

      let detectedDuplicate: MasterContractRecord | null = null
      if (!base.id) {
        setSelectedId('')
        setDraft(nextDraft)
        const dup = findDuplicateMasterContract(masterContracts, {
          titles: [rawTitle, nextDraft.title],
          employerId: matchedEmpId || nextDraft.employer_id,
          startDate: d.contract_start_date ?? null,
          endDate: d.contract_end_date ?? null,
          pdfFileName: f?.name || nextDraft.pdf_file_name,
        })
        if (dup) {
          detectedDuplicate = dup.contract
          setDuplicateMatch(dup.contract)
          setDuplicateMatchReason(dup.reason)
        } else {
          setDuplicateMatch(null)
          setDuplicateMatchReason('')
        }
      } else {
        setDraft(null)
        setSelectedId(base.id)
        setMasterContracts((prev) => prev.map((c) => (c.id === base.id ? nextDraft : c)))
        setDuplicateMatch(null)
        setDuplicateMatchReason('')
      }
      const pageSummary = d.page_count ? ` across ${d.page_count} page(s)` : ''
      const pdfNotice = isPdfFile(f) ? ' (PDF staged for upload on Save)' : ''
      flash(
        base.id
          ? `Re-parsed ${nextDraft.clauses_json.length} article(s)${pageSummary}${pdfNotice} into "${nextDraft.title}" — review & click Save Changes.`
          : detectedDuplicate
            ? `Parsed ${nextDraft.clauses_json.length} article(s)${pageSummary}${pdfNotice} — duplicate Master CBA detected; see warning banner.`
            : `Parsed ${nextDraft.clauses_json.length} article(s)${pageSummary}${pdfNotice} — review & click Save Master CBA.`
      )
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : 'Network error while parsing CBA.')
    } finally {
      setParsing(false)
    }
  }

  function switchAndUpdateExistingContract(existing: MasterContractRecord) {
    const source = draft || (activeContract && !activeContract.id ? activeContract : null)
    if (source) {
      const merged = mergeParsedDraftIntoExistingContract(
        existing,
        source,
        pendingPdfFile?.name || null
      )
      setMasterContracts((prev) => prev.map((c) => (c.id === existing.id ? merged : c)))
    }
    setSelectedId(existing.id)
    setDraft(null)
    setDuplicateMatch(null)
    setDuplicateMatchReason('')
    setRulesDetailsExpanded(false)
    setErrMsg(null)
    flash(
      `Attached parsed contract details${pendingPdfFile ? ` & staged PDF "${pendingPdfFile.name}"` : ''} to existing Master CBA "${existing.title}" — click Save Changes to update.`
    )
  }

  function dismissDuplicateMatch() {
    setDuplicateMatch(null)
    setDuplicateMatchReason('')
    setErrMsg(null)
  }

  async function saveMasterContract(options?: { saveAsNew?: boolean }) {
    if (!activeContract) return
    const saveAsNew = Boolean(options?.saveAsNew)
    const isInsert = !activeContract.id || saveAsNew
    const finalTitle = String(activeContract.title || '').trim()
    if (!finalTitle) {
      setDuplicateMatch(null)
      setDuplicateMatchReason('')
      setErrMsg('Master Contract Title is required.')
      return
    }
    setErrMsg(null)
    setDuplicateMatch(null)
    setDuplicateMatchReason('')

    const startCheck = sanitizeIsoDate(activeContract.contract_start_date)
    const endCheck = sanitizeIsoDate(activeContract.contract_end_date)
    const dateWarnings: string[] = []
    if (startCheck.dropped) {
      dateWarnings.push(`Start Date "${startCheck.dropped}" was not a valid calendar date and was cleared`)
    }
    if (endCheck.dropped) {
      dateWarnings.push(`End Date "${endCheck.dropped}" was not a valid calendar date and was cleared`)
    }

    const normalizedEmployerId = String(activeContract.employer_id || '').trim() || null
    const normalizedLocalId = String(activeContract.local_id || org?.org_id || '').trim() || null

    if (isInsert) {
      const dup = findDuplicateMasterContract(masterContracts, {
        titles: [finalTitle],
        employerId: normalizedEmployerId,
        startDate: startCheck.value,
        endDate: endCheck.value,
        pdfFileName: saveAsNew
          ? pendingPdfFile?.name || null
          : activeContract.pdf_file_name || pendingPdfFile?.name || null,
      })

      if (dup) {
        setDuplicateMatch(dup.contract)
        setDuplicateMatchReason(dup.reason)
        setErrMsg(
          saveAsNew
            ? `Cannot save as new copy: "${dup.contract.title}" already exists (${dup.reason}). Rename the Master CBA Title or update the term dates to save a new copy, or click "Save Changes" to update the existing CBA.`
            : `Duplicate Master CBA prevented: "${dup.contract.title}" already exists (${dup.reason}). Click "Switch & Update Existing CBA" in the warning banner above to update it instead of creating a duplicate, or dismiss and rename the title/term.`
        )
        setTimeout(() => {
          duplicateBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 50)
        return
      }
    }

    setSavingMode(saveAsNew ? 'copy' : 'save')

    const payload = {
      local_id: normalizedLocalId,
      employer_id: normalizedEmployerId,
      title: finalTitle,
      contract_start_date: startCheck.value,
      contract_end_date: endCheck.value,
      clauses_json: normalizeClauses(activeContract.clauses_json),
      default_rules_json: activeContract.default_rules_json || {},
      annual_increases_json: normalizeAnnualIncreases(activeContract.annual_increases_json),
      notes: activeContract.notes || null,
      raw_text: activeContract.raw_text || null,
      pdf_storage_path: saveAsNew ? null : activeContract.pdf_storage_path || null,
      pdf_file_name: saveAsNew
        ? pendingPdfFile?.name || null
        : activeContract.pdf_file_name || null,
      is_test: Boolean(activeContract.is_test),
      updated_at: new Date().toISOString(),
    }

    try {
      let savedId = isInsert ? '' : activeContract.id
      let error: { message: string; code?: string | null; details?: string | null } | null = null
      if (!isInsert && savedId) {
        const res = await sb.from('master_contracts').update(payload).eq('id', savedId)
        error = res.error
      } else {
        const res = await sb.from('master_contracts').insert(payload).select().single()
        error = res.error
        savedId = res.data?.id || ''
      }

      if (error) {
        if (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message)) {
          const sameTitleRow = masterContracts.find(
            (c) =>
              (isInsert || c.id !== activeContract.id) &&
              String(c.title || '').trim().toLowerCase() === finalTitle.trim().toLowerCase()
          )
          if (sameTitleRow) {
            setDuplicateMatch(sameTitleRow)
            setDuplicateMatchReason('identical title')
          }
          setErrMsg(
            `Save failed: A Master CBA with the exact title "${finalTitle}" already exists. Switch to the existing CBA to update it, or append the contract term years (e.g. "2026-2029") / employer name to make the title unique.`
          )
        } else if (error.code === '22007') {
          setErrMsg(
            `Save failed: Invalid date format (${error.message}). Please pick valid calendar dates for CBA Start Date and CBA End Date.`
          )
        } else {
          setErrMsg(`Save failed: ${error.message}`)
        }
        return
      }

      let pdfUploadWarning: string | null = null
      let uploadedPendingPdf = false
      if (savedId && pendingPdfFile && isPdfFile(pendingPdfFile)) {
        const up = await uploadMasterContractPdfViaApi(sb, savedId, pendingPdfFile)
        if (up.error || !up.path) {
          pdfUploadWarning = up.error || 'PDF upload failed.'
        } else {
          uploadedPendingPdf = true
          setPendingPdfFile(null)
        }
      }

      setDraft(null)
      setPickedFile(null)
      setRawText('')
      setDetectedEmployerMeta(null)
      setDuplicateMatch(null)
      setDuplicateMatchReason('')
      if (savedId) setSelectedId(savedId)

      const warnings: string[] = []
      if (dateWarnings.length > 0) warnings.push(dateWarnings.join('; '))
      if (pdfUploadWarning) warnings.push(pdfUploadWarning)

      if (warnings.length > 0) {
        setErrMsg(`Saved Master CBA, with warning: ${warnings.join(' | ')}`)
      } else if (saveAsNew) {
        flash(
          uploadedPendingPdf
            ? 'Saved as new Master CBA & stored PDF!'
            : 'Saved as new Master CBA copy!'
        )
      } else {
        flash(uploadedPendingPdf ? 'Saved Master CBA & stored PDF!' : 'Saved Master CBA!')
      }
      await loadAll()
    } catch (e: unknown) {
      setErrMsg(`Save failed: ${e instanceof Error ? e.message : 'Unexpected network or client error.'}`)
    } finally {
      setSavingMode(null)
    }
  }

  async function handleQuickAddDetectedEmployer() {
    const detectedName = String(detectedEmployerMeta?.name || '').trim()
    if (!detectedName || !activeContract) return

    const existing = matchEmployerByName(detectedName, employers)
    if (existing.matched_employer_id && existing.confidence === 'exact') {
      updateActive({ employer_id: existing.matched_employer_id })
      setDetectedEmployerMeta({ name: detectedName, isMulti: false, autoMatched: true })
      flash(`Selected existing employer "${existing.matched_employer_name}".`)
      return
    }

    setAddingEmployer(true)
    setErrMsg(null)
    const { data, error } = await sb
      .from('employers')
      .insert({ legal_name: detectedName })
      .select()
      .single()
    setAddingEmployer(false)

    if (error || !data) {
      setErrMsg(`Add Employer failed: ${error?.message || 'Unknown error'}`)
      return
    }

    setEmployers((prev) =>
      [...prev, data as EmployerOption].sort((a, b) => empName(a).localeCompare(empName(b)))
    )
    updateActive({ employer_id: String(data.id) })
    setDetectedEmployerMeta(null)
    flash(`Added employer "${data.legal_name}"`)
  }

  async function deleteMasterContract(c: MasterContractRecord) {
    if (!c.id) {
      setDraft(null)
      setPendingPdfFile(null)
      setDuplicateMatch(null)
      setDuplicateMatchReason('')
      return
    }
    if (!(await appConfirm(`Delete Master CBA "${c.title}"? Linked Rate Sheets will be unlinked (set to None / One-Off).`))) {
      return
    }
    const { error } = await sb.from('master_contracts').delete().eq('id', c.id)
    if (error) {
      setErrMsg(`Delete failed: ${error.message}`)
      return
    }
    if (c.pdf_storage_path) {
      await sb.storage.from(CONTRACT_PDF_BUCKET).remove([c.pdf_storage_path]).catch(() => undefined)
    }
    if (selectedId === c.id) setSelectedId('')
    appToast('Master CBA deleted')
    await loadAll()
  }

  const linkedRateSheets = useMemo(() => {
    if (!activeContract?.id) return []
    return childSheets.filter((s) => String(s.parent_contract_id || '') === String(activeContract.id))
  }, [activeContract, childSheets])

  const filteredClauses = useMemo(() => {
    const list = activeContract?.clauses_json || []
    const q = clauseSearch.trim().toLowerCase()
    if (!q) return list.map((c, idx) => ({ c, idx }))
    return list
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) =>
        `${c.article} ${c.section || ''} ${c.heading} ${c.category || ''} ${c.text}`
          .toLowerCase()
          .includes(q)
      )
  }, [activeContract, clauseSearch])

  const rulesDetailsPills = useMemo(() => {
    if (!activeContract) return null
    const r = activeContract.default_rules_json || {}
    const consecutiveScopeLabel = formatConsecutiveDayScopeLabel(
      r.consecutive_day_scope,
      'BOTH',
      r.alert_6th_day,
      r.alert_7th_day
    )
    const minCallLabel =
      r.min_call_hours != null && String(r.min_call_hours) !== ''
        ? `Min Call: ${r.min_call_hours}h`
        : null

    const otMealParts: string[] = []
    if (r.daily_ot_after_hours != null && String(r.daily_ot_after_hours) !== '') {
      otMealParts.push(`OT After ${r.daily_ot_after_hours}h`)
    }
    if (r.meal_penalty_after_hours != null && String(r.meal_penalty_after_hours) !== '') {
      otMealParts.push(`Meal ${r.meal_penalty_after_hours}h`)
    }
    if (r.turnaround_hours != null && String(r.turnaround_hours) !== '') {
      otMealParts.push(`Turnaround ${r.turnaround_hours}h`)
    }

    const benefitParts: string[] = []
    if (r.flex_pct != null && String(r.flex_pct) !== '') {
      benefitParts.push(`${r.flex_pct}% Flex`)
    } else if (r.vacation_pct != null && String(r.vacation_pct) !== '') {
      benefitParts.push(`${r.vacation_pct}% Vac`)
    } else if (r.ret_401k_pct != null && String(r.ret_401k_pct) !== '') {
      benefitParts.push(`${r.ret_401k_pct}% 401(k)`)
    } else if (r.dues_pct != null && String(r.dues_pct) !== '') {
      benefitParts.push(`${r.dues_pct}% Dues`)
    }
    const articleCount = activeContract.clauses_json.length
    benefitParts.push(`${articleCount} ${articleCount === 1 ? 'Article' : 'Articles'}`)

    return {
      consecutiveScopeLabel,
      isConsecutiveOff: consecutiveScopeLabel === 'Off',
      minCallLabel,
      otMealSummary: otMealParts.join(' • '),
      benefitAndArticlesSummary: benefitParts.join(' • '),
    }
  }, [activeContract])

  const duplicateWarningBanner = duplicateMatch ? (
    <div
      ref={duplicateBannerRef}
      role="alert"
      className="rounded-xl border-2 border-amber-400/90 bg-gradient-to-r from-amber-950/90 via-rose-950/90 to-rose-950/90 p-3.5 shadow-lg shadow-rose-950/50 space-y-2.5"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
        <div className="space-y-1 text-xs">
          <div className="font-extrabold text-amber-100">
            Duplicate CBA Detected: &ldquo;{duplicateMatch.title}&rdquo; (
            {duplicateMatch.contract_start_date || '?'} &rarr;{' '}
            {duplicateMatch.contract_end_date || '?'}) already exists in Master Contracts.
          </div>
          <div className="text-[11px] text-rose-100/90">
            {duplicateMatchReason ? `Matched on ${duplicateMatchReason}. ` : ''}
            Switch to update the existing Master CBA with the newly read articles, work rules,
            annual wage schedule{pendingPdfFile ? `, and staged PDF ("${pendingPdfFile.name}")` : ''}{' '}
            — or dismiss to rename the contract title or dates and save as a new renewal.
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <button
          type="button"
          onClick={() => switchAndUpdateExistingContract(duplicateMatch)}
          className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300"
        >
          Switch &amp; Update Existing CBA
        </button>
        <button
          type="button"
          onClick={dismissDuplicateMatch}
          className="rounded-lg border border-rose-400/70 bg-rose-950/80 px-3.5 py-1.5 text-xs font-bold text-rose-100 transition hover:bg-rose-900/90"
        >
          Dismiss (Save as New Term)
        </button>
      </div>
    </div>
  ) : null

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-3.5 text-xs text-slate-100">
      <AdminSubNav />

      {/* Top Header + Compact Collapsible Bargaining Countdown + Upload & Parse Master CBA Panel */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-white flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-cyan-400" />
                <span>Master Contracts (Parent CBAs)</span>
              </h1>
              {(upcomingExpiringContracts.length > 0 || expiredContracts.length > 0) && (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-expanded={showExpiringPanel}
                    onClick={() => setShowExpiringPanel((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                      showExpiringPanel
                        ? 'border-pink-400 bg-slate-950 text-pink-300'
                        : 'border-rose-500/60 bg-slate-900 text-rose-400 hover:border-pink-400 hover:text-pink-300'
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 text-pink-400" />
                    <span>
                      {showExpiringPanel ? 'Hide Expiring CBAs' : 'Show Expiring CBAs'}{' '}
                      <span className="text-pink-300">({upcomingExpiringContracts.length})</span>
                    </span>
                    {showExpiringPanel ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    )}
                  </button>
                  <HelpBubble
                    title="Bargaining Countdown"
                    align="left"
                    text="Shows active Master CBAs expiring within 365 days (soonest first) so Business Agents can plan negotiations early. Click to expand or hide the countdown list."
                  />
                </div>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Upload a signed CBA PDF to automatically extract rules, benefits, annual wage increases, and searchable articles for Ask Your CBA.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-1.5 font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:bg-cyan-300"
              >
                <BookOpenCheck className="h-4 w-4 shrink-0" />
                <span>Ask Your CBA</span>
              </button>
              <HelpBubble
                title="Ask Your CBA"
                align="right"
                text="Open the Ask Your CBA assistant to pick any Master CBA and ask contract questions by text or voice with exact article and page citations."
              />
            </div>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => startNewDraft()}
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
              >
                + New Master CBA
              </button>
              <HelpBubble
                title="Create New Master CBA"
                align="right"
                text="Opens a blank Master CBA form so you can enter a union contract manually without uploading a PDF."
              />
            </div>
          </div>
        </div>

        {/* Collapsible Compact Bargaining Countdown Panel (Collapsed by Default) */}
        {showExpiringPanel &&
          (upcomingExpiringContracts.length > 0 || expiredContracts.length > 0) && (
            <div
              role="region"
              aria-label="Master CBA Bargaining Countdown"
              className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold text-rose-400">
                  <CalendarClock className="h-4 w-4 shrink-0 text-pink-400" />
                  <span>
                    Bargaining Countdown{' '}
                    <span className="text-pink-300">
                      ({upcomingExpiringContracts.length} within 365 days)
                    </span>
                  </span>
                </div>
                {expiredContracts.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={showExpiredCountdown}
                    onClick={() => setShowExpiredCountdown((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-pink-300 hover:text-pink-200 hover:underline transition"
                  >
                    <span>
                      {showExpiredCountdown ? 'Hide Expired' : 'Show Expired'} ({expiredContracts.length})
                    </span>
                  </button>
                )}
              </div>

              {upcomingExpiringContracts.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {upcomingExpiringContracts.map(({ contract, days }) => {
                    const isSelected = !draft && selectedId === contract.id
                    return (
                      <button
                        key={contract.id}
                        type="button"
                        onClick={() => selectExistingContract(contract.id)}
                        title={`Select "${contract.title}" (Expires ${contract.contract_end_date})`}
                        className={`group inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-rose-500/45 bg-slate-950 px-2.5 py-1.5 text-left text-xs transition hover:border-pink-400 ${
                          isSelected ? 'ring-2 ring-cyan-400/80 ring-offset-1 ring-offset-slate-900' : ''
                        }`}
                      >
                        <span className="font-bold text-pink-300 group-hover:text-pink-200">
                          {contract.title}
                        </span>
                        <span className="text-slate-500">&mdash;</span>
                        <span className="font-mono text-[11px] font-bold text-rose-400">
                          Exp {contract.contract_end_date}
                        </span>
                        <span className="text-slate-500">&bull;</span>
                        <span className="font-mono text-[11px] font-extrabold text-rose-400">
                          {days === 0 ? 'Expires today' : `in ${days}d`}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="text-xs text-slate-300">
                  No active Master CBAs expiring in the next 365 days.
                  {expiredContracts.length > 0 && !showExpiredCountdown && (
                    <span className="ml-1 text-slate-400">
                      Click &ldquo;Show Expired&rdquo; above to review already-expired contracts.
                    </span>
                  )}
                </div>
              )}

              {showExpiredCountdown && expiredContracts.length > 0 && (
                <div className="border-t border-slate-800 pt-2 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                    Already Expired ({expiredContracts.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {expiredContracts.map(({ contract, days }) => {
                      const isSelected = !draft && selectedId === contract.id
                      return (
                        <button
                          key={contract.id}
                          type="button"
                          onClick={() => selectExistingContract(contract.id)}
                          title={`Select expired CBA "${contract.title}" (Expired ${contract.contract_end_date})`}
                          className={`group inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-1.5 text-left text-xs transition hover:border-pink-400 ${
                            isSelected ? 'ring-2 ring-cyan-400/80 ring-offset-1 ring-offset-slate-900' : ''
                          }`}
                        >
                          <span className="font-bold text-pink-300 group-hover:text-pink-200">
                            {contract.title}
                          </span>
                          <span className="text-slate-500">&mdash;</span>
                          <span className="font-mono text-[11px] font-bold text-rose-400">
                            Exp {contract.contract_end_date}
                          </span>
                          <span className="text-slate-500">&bull;</span>
                          <span className="font-mono text-[11px] font-extrabold text-rose-400">
                            EXPIRED {Math.abs(days)}d ago
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Upload & Parse Master CBA Card */}
        <div
          onDragEnter={(e) => {
            e.preventDefault()
            setIsDragOverUpload(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (!isDragOverUpload) setIsDragOverUpload(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOverUpload(false)
            }
          }}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragOverUpload(false)
            const f = e.dataTransfer?.files?.[0]
            if (f) {
              setPickedFile(f)
              startNewDraft(f)
              void runParse('cloud', { fileOverride: f })
            }
          }}
          className={`rounded-xl border-2 border-dashed p-3.5 space-y-2.5 transition ${
            isDragOverUpload
              ? 'border-cyan-300 bg-cyan-900/40 ring-2 ring-cyan-300/60 shadow-lg shadow-cyan-950/50'
              : 'border-cyan-500/45 bg-cyan-950/20 hover:border-cyan-400/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 font-bold text-cyan-300">
                <Upload className="h-4 w-4" />
                <span>Upload &amp; Parse Master CBA (PDF, TXT, MD, Image)</span>
              </span>
              <HelpBubble
                title="Upload & Parse Master CBA"
                align="left"
                text="Drag and drop a signed CBA PDF here or click Browse to choose a file, then click Parse Contract. Every upload starts a fresh Master CBA draft automatically so it never overwrites a previously selected agreement, and immediately warns if a duplicate already exists."
              />
              {!selectedId && (draft || pickedFile || rawText.trim()) ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/70 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-200">
                  Creating New Master CBA Draft
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                  Always starts a new Master CBA draft
                </span>
              )}
            </div>
            {pickedFile && (
              <span className="inline-flex items-center gap-1.5 rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-cyan-200">
                <span>{pickedFile.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPickedFile(null)
                    setPendingPdfFile(null)
                  }}
                  aria-label="Clear selected file"
                  className="text-slate-400 hover:text-rose-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>

          <input
            ref={uploadFileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null
              e.target.value = ''
              setPickedFile(f)
              if (f) {
                startNewDraft(f)
              } else {
                setPendingPdfFile(null)
              }
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <button
                type="button"
                onClick={() => uploadFileInputRef.current?.click()}
                className={`group flex flex-1 min-w-[230px] max-w-lg items-center justify-between gap-3 rounded-lg border-2 border-dashed px-3.5 py-2 text-left transition ${
                  isDragOverUpload
                    ? 'border-cyan-300 bg-cyan-950/90 text-cyan-100'
                    : pickedFile
                      ? 'border-emerald-400/70 bg-slate-950/90 text-emerald-100 hover:border-emerald-300'
                      : 'border-cyan-500/50 bg-slate-950/80 text-slate-200 hover:border-cyan-300 hover:bg-slate-900'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Upload
                    className={`h-4 w-4 shrink-0 ${
                      isDragOverUpload
                        ? 'text-cyan-200 animate-bounce'
                        : pickedFile
                          ? 'text-emerald-300'
                          : 'text-cyan-300 group-hover:text-cyan-200'
                    }`}
                  />
                  <span className="truncate font-semibold">
                    {isDragOverUpload
                      ? 'Drop CBA PDF here to parse...'
                      : pickedFile
                        ? pickedFile.name
                        : 'Drop CBA PDF here or click Browse...'}
                  </span>
                </span>
                <span className="shrink-0 rounded-md border border-cyan-400/60 bg-cyan-950 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 group-hover:bg-cyan-400 group-hover:text-slate-950 transition">
                  {pickedFile ? 'Change File' : 'Browse...'}
                </span>
              </button>
              <button
                type="button"
                disabled={parsing}
                aria-busy={parsing}
                onClick={() => void runParse('cloud')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs transition ${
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
                  <span>Parse Contract</span>
                )}
              </button>
            </div>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowOfflineParse((v) => !v)}
                aria-expanded={showOfflineParse}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 transition hover:text-amber-200"
              >
                {showOfflineParse ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Paste Contract Text Manually (Offline)</span>
              </button>
              <HelpBubble
                title="Manual Offline Text Reader"
                align="right"
                text="Optional fallback when you want to copy and paste plain contract text directly instead of uploading a PDF file."
              />
            </div>
          </div>

          {showOfflineParse && (
            <div className="space-y-2 rounded-lg border border-amber-500/35 bg-slate-950/75 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                  <span>Paste plain contract text below to read articles and work rules offline.</span>
                  <HelpBubble
                    title="Pasted Contract Text"
                    align="left"
                    text="Paste the text of a Collective Bargaining Agreement here, then click Parse Offline (Text) to scan for articles, work rules, and annual wage raises."
                  />
                </span>
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => void runParse('offline')}
                  className="rounded-lg border border-amber-500/50 bg-amber-950/70 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50"
                >
                  Parse Offline (Text)
                </button>
              </div>
              <textarea
                rows={3}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste Collective Bargaining Agreement articles and sections here..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          )}

          {parsing && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-lg border-2 border-amber-400 bg-amber-950/90 px-3.5 py-2 text-xs font-semibold text-amber-100"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
              <span>
                Parsing{pickedFile ? ` "${pickedFile.name}"` : ' contract text'} — reading articles, work rules, benefits, and annual wage raises...
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Prominent Top Duplicate CBA Warning Banner (immediately visible above Master Contracts list) */}
      {duplicateWarningBanner}

      {msg && (
        <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/70 px-3.5 py-2 font-semibold text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && (
        <div
          role="alert"
          className="rounded-lg border-2 border-rose-500/70 bg-rose-950/75 px-3.5 py-2 font-semibold text-rose-100"
        >
          {errMsg}
        </div>
      )}

      {/* Master Contracts Selector: Fuzzy Search + Pull-Down + Search-Driven Results */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-100">
              Master Contracts ({masterContracts.length})
            </h2>
            <HelpBubble
              title="Search & Select Master Contract"
              align="left"
              text="Type a venue, employer, year, or PDF filename to show matching Master CBAs right below (handles minor typos too), or pick any contract directly from the dropdown to review and edit it."
            />
          </div>
        </div>

        {/* Contract Selector Bar: Fuzzy Search + Full-Width Pull-Down */}
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-700/80 bg-slate-900/75 p-2.5 md:grid-cols-12">
          <div className="relative min-w-0 md:col-span-5">
            <input
              type="text"
              value={contractSearch}
              onChange={(e) => setContractSearch(e.target.value)}
              placeholder="Search CBAs by venue, employer, year, or PDF filename..."
              aria-label="Search Master CBAs"
              className={`w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-3.5 ${contractSearch.trim().length > 0 ? 'pr-28' : 'pr-10'} text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {contractSearch.trim().length > 0 && (
                <>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                    {filteredMasterContracts.length}/{masterContracts.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setContractSearch('')}
                    aria-label="Clear CBA search filter"
                    title="Clear search"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
            </div>
          </div>

          <div className="min-w-0 md:col-span-7">
            <select
              aria-label="Select Master CBA"
              value={
                draft
                  ? '__draft__'
                  : sortedMasterContracts.some((mc) => mc.id === selectedId)
                    ? selectedId
                    : ''
              }
              onChange={(e) => {
                if (e.target.value === '__draft__') return
                selectExistingContract(e.target.value)
                setContractSearch('')
              }}
              className="block w-full min-w-0 rounded-lg border border-cyan-500/60 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-cyan-100 focus:border-cyan-400 focus:outline-none [color-scheme:dark]"
            >
              <option value="">
                -- Select Master CBA ({masterContracts.length}) --
              </option>
              {draft && (
                <option value="__draft__">
                  [Unsaved Draft] {draft.title || 'New Master CBA'}
                </option>
              )}
              {sortedMasterContracts.map((mc) => {
                const employerLabel =
                  (mc.employer_id ? employerNameById.get(String(mc.employer_id)) : '') ||
                  'Multi-Employer / General'
                const startLabel = mc.contract_start_date || '?'
                const endLabel = mc.contract_end_date || '?'
                return (
                  <option key={mc.id} value={mc.id}>
                    {mc.title} &mdash; {employerLabel} ({startLabel} &rarr; {endLabel})
                    {mc.contract_end_date ? ` [${cbaCountdownText(mc.contract_end_date, cbaAlertDays)}]` : ''}
                    {mc.is_test ? ' [TEST]' : ''}
                  </option>
                )
              })}
            </select>
          </div>
        </div>

        {/* Hidden input for attaching/replacing a PDF directly on any existing Master CBA */}
        <input
          ref={rowPdfInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] || null
            e.target.value = ''
            if (f && rowPdfTarget) {
              void handleAttachPdfToContract(rowPdfTarget, f)
            }
            setRowPdfTarget(null)
          }}
        />

        {/* Generating Rate Sheet Draft Status Banner */}
        {generatingContractId && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-lg border-2 border-amber-400 bg-amber-950/90 px-3.5 py-2.5 text-xs font-semibold text-amber-100"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
            <span>
              Generating Rate Sheet Draft{generatingContractTitle ? ` from "${generatingContractTitle}"` : ''}...
            </span>
          </div>
        )}

        {/* Master CBA Rows List */}
        {masterContracts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/60 px-3.5 py-3 text-xs text-slate-400">
            No Master CBAs saved yet. Upload a signed CBA PDF above or click <strong>+ New Master CBA</strong>.
          </div>
        ) : filteredMasterContracts.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 px-3.5 py-3">
            <div className="text-xs text-slate-300">
              <span className="font-bold text-slate-100">No matching CBAs</span> for &ldquo;{contractSearch.trim()}&rdquo;.
            </div>
            <button
              type="button"
              onClick={() => setContractSearch('')}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1 text-xs font-bold text-cyan-200 hover:bg-cyan-900"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear Search</span>
            </button>
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/80 rounded-lg border border-cyan-500/40 bg-slate-950/90">
            {filteredMasterContracts.map((mc) => {
              const employerLabel =
                (mc.employer_id ? employerNameById.get(String(mc.employer_id)) : '') ||
                'Multi-Employer / General'
              const isSelected = !draft && selectedId === mc.id
              const isGeneratingThis = generatingContractId === mc.id
              const hasSourceDoc = Boolean(
                mc.pdf_storage_path ||
                  (mc.raw_text && mc.raw_text.trim()) ||
                  (Array.isArray(mc.clauses_json) && mc.clauses_json.length > 0)
              )
              return (
                <div
                  key={mc.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    selectExistingContract(mc.id)
                    if (contractSearch.trim()) setContractSearch('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      selectExistingContract(mc.id)
                      if (contractSearch.trim()) setContractSearch('')
                    }
                  }}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition ${
                    isSelected
                      ? 'bg-cyan-950/50 text-cyan-100'
                      : 'hover:bg-slate-900 text-slate-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-100 truncate">{mc.title}</span>
                    {mc.is_test && (
                      <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                        TEST
                      </span>
                    )}
                    <span className="text-slate-400">&bull;</span>
                    <span className="text-slate-300 truncate">{employerLabel}</span>
                    <span className="text-slate-500">&bull;</span>
                    <span className="font-mono text-[11px] text-slate-300 whitespace-nowrap">
                      {mc.contract_start_date || '?'} &rarr; {mc.contract_end_date || '?'}
                    </span>
                    <CbaExpiryBadge endDate={mc.contract_end_date} alertDays={cbaAlertDays} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {mc.pdf_storage_path ? (
                      <a
                        href={`/api/contracts/${mc.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title={`Open stored CBA PDF (${mc.pdf_file_name || 'contract.pdf'}) in new tab`}
                        className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/70 px-2 py-0.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900 hover:underline"
                      >
                        <FileText className="h-3 w-3 text-amber-300" />
                        <span>Open PDF</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ) : (
                      <span className="text-[10px] text-slate-500">No PDF</span>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(generatingContractId) || !hasSourceDoc}
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleGenerateRateSheetFromCba(mc)
                      }}
                      title={
                        hasSourceDoc
                          ? `Draft a Rate Sheet directly from "${mc.title}"`
                          : 'Attach a CBA PDF or contract text first to generate a Rate Sheet'
                      }
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-bold transition ${
                        isGeneratingThis
                          ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200 cursor-wait'
                          : 'border border-emerald-400/70 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-400 hover:text-slate-950 disabled:opacity-45 disabled:cursor-not-allowed'
                      }`}
                    >
                      {isGeneratingThis ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>Generating Rate Sheet Draft...</span>
                        </>
                      ) : (
                        <>
                          <FileSpreadsheet className="h-3 w-3" />
                          <span>Generate Rate Sheet</span>
                        </>
                      )}
                    </button>
                    <span className="rounded bg-cyan-500/20 border border-cyan-500/40 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      {isSelected ? 'Editing' : 'Select'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Active Master Contract Review & Editor */}
      {activeContract ? (
        <div className="rounded-xl border-2 border-cyan-500/60 bg-[#1E293B] p-4 space-y-3.5 shadow-xl">
          {/* Hidden input for explicitly re-parsing an existing selected Master CBA */}
          <input
            ref={reparseInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null
              e.target.value = ''
              if (f && activeContract.id) {
                void runParse('cloud', { fileOverride: f, targetExisting: activeContract })
              }
            }}
          />

          {/* Single Clean Sticky Editor Action Bar */}
          <div className="sticky top-0 z-20 -mx-4 -mt-4 rounded-t-[10px] border-b border-slate-700 bg-[#1E293B]/95 px-4 py-3 backdrop-blur space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {activeContract.id ? (
                  <h2 className="text-sm font-bold text-cyan-300">
                    Editing: {activeContract.title || 'Master CBA'}
                  </h2>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-emerald-400/70 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-extrabold text-emerald-200">
                    Creating New Master CBA Draft
                  </span>
                )}
                {pendingPdfFile && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-950/70 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                    <FileText className="h-3 w-3" />
                    <span>PDF staged: {pendingPdfFile.name}</span>
                  </span>
                )}
                {activeContract.is_test && (
                  <span className="rounded bg-amber-500/20 border border-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    TEST CBA
                  </span>
                )}
                {daysUntilContractExpiry(activeContract.contract_end_date) !== null && (
                  <span className="rounded bg-slate-900 border border-slate-700 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                    {daysUntilContractExpiry(activeContract.contract_end_date)! < 0
                      ? `Expired ${Math.abs(daysUntilContractExpiry(activeContract.contract_end_date)!)}d ago`
                      : `${daysUntilContractExpiry(activeContract.contract_end_date)}d remaining`}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeContract.id && (
                  <button
                    type="button"
                    disabled={
                      Boolean(generatingContractId) ||
                      (!activeContract.pdf_storage_path &&
                        !activeContract.raw_text?.trim() &&
                        activeContract.clauses_json.length === 0)
                    }
                    onClick={() => void handleGenerateRateSheetFromCba(activeContract)}
                    className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-bold transition ${
                      generatingContractId === activeContract.id
                        ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200 cursor-wait'
                        : 'border border-emerald-400/70 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-400 hover:text-slate-950 disabled:opacity-45 disabled:cursor-not-allowed'
                    }`}
                  >
                    {generatingContractId === activeContract.id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Generating Rate Sheet Draft...</span>
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>Generate Rate Sheet</span>
                      </>
                    )}
                  </button>
                )}
                {activeContract.id && activeContract.pdf_storage_path && (
                  <a
                    href={getContractPdfHref(activeContract.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open stored CBA PDF (${activeContract.pdf_file_name || 'contract.pdf'}) in new tab`}
                    className="inline-flex items-center gap-1.5 rounded border border-cyan-400/70 bg-cyan-950 px-3 py-1.5 font-bold text-cyan-200 hover:bg-cyan-900 hover:text-white transition"
                  >
                    <FileText className="h-3.5 w-3.5 text-amber-300" />
                    <span>Open PDF</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={Boolean(activeContract.id && uploadingPdfId === activeContract.id)}
                  onClick={() => {
                    setRowPdfTarget(activeContract)
                    rowPdfInputRef.current?.click()
                  }}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/60 px-2.5 py-1.5 font-bold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    {activeContract.id && uploadingPdfId === activeContract.id
                      ? 'Uploading PDF...'
                      : activeContract.pdf_storage_path || pendingPdfFile
                        ? 'Replace PDF'
                        : 'Attach PDF'}
                  </span>
                </button>
                {!activeContract.id && (
                  <button
                    type="button"
                    onClick={() => void deleteMasterContract(activeContract)}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/70 px-2.5 py-1.5 font-bold text-rose-200 hover:bg-rose-900"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Discard Draft</span>
                  </button>
                )}
                {activeContract.id && (
                  <div ref={moreActionsRef} className="relative">
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={moreActionsOpen}
                      onClick={() => setMoreActionsOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-900 px-2.5 py-1.5 font-bold text-slate-200 hover:border-cyan-400/60 hover:text-white transition"
                    >
                      <span>More Actions</span>
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    {moreActionsOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-lg border border-slate-700 bg-slate-950 py-1 shadow-2xl shadow-black"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          disabled={parsing || saving}
                          onClick={() => {
                            setMoreActionsOpen(false)
                            reparseInputRef.current?.click()
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-cyan-200 hover:bg-slate-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${parsing ? 'animate-spin' : ''}`} />
                          <span>{parsing ? 'Re-parsing...' : 'Re-parse Selected CBA'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={saving}
                          onClick={() => {
                            setMoreActionsOpen(false)
                            void saveMasterContract({ saveAsNew: true })
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50"
                        >
                          <CopyPlus className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                          <span>{savingMode === 'copy' ? 'Saving Copy...' : 'Save as New Copy'}</span>
                        </button>
                        <div className="my-1 border-t border-slate-800" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreActionsOpen(false)
                            void deleteMasterContract(activeContract)
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-950/80 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Delete Master CBA</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveMasterContract()}
                  className="rounded bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {savingMode === 'save'
                    ? 'Saving...'
                    : activeContract.id
                      ? 'Save Changes'
                      : 'Save Master CBA'}
                </button>
                <HelpBubble
                  title="Editor Actions"
                  align="right"
                  text="Open PDF opens the stored contract file in a new tab. Replace PDF swaps the signed file on record. Save Changes saves your edits. Use More Actions to re-parse the PDF, save a separate copy, or delete this CBA."
                />
              </div>
            </div>
            {errMsg && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/80 bg-rose-950/85 px-3 py-1.5 text-[11px] font-semibold text-rose-100"
              >
                {errMsg}
              </div>
            )}
          </div>

          {/* 1a. Contract Basics (Always Visible) */}
          <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 font-bold text-cyan-300">
              <span>Contract Basics</span>
              <HelpBubble
                title="Contract Basics"
                align="left"
                text="Core details identifying this union agreement: contract name, signatory employer, effective dates for Bargaining Countdown alerts, and a plain-English summary for Business Agents and stewards."
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <label className="md:col-span-5 space-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <span>Master CBA Title *</span>
                  <HelpBubble
                    title="Master CBA Title"
                    align="left"
                    text="Clear name for this union contract — usually the employer or venue plus the contract term years (for example, Convention Center Master CBA 2026–2029)."
                  />
                </span>
                <input
                  value={activeContract.title}
                  onChange={(e) => updateActive({ title: e.target.value })}
                  placeholder="e.g. Convention Center Master CBA 2026-2029"
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <div className="md:col-span-3 space-y-1">
                <label className="block space-y-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                    <span>Employer</span>
                    <HelpBubble
                      title="Signatory Employer"
                      text="Links this Master CBA to a specific signatory employer so their Rate Sheets automatically inherit these rules and raises. Leave as Multi-Employer / General for area-wide agreements."
                    />
                  </span>
                  <select
                    value={activeContract.employer_id || ''}
                    onChange={(e) => {
                      updateActive({ employer_id: e.target.value || null })
                      setDetectedEmployerMeta((prev) => (prev ? { ...prev, autoMatched: false } : null))
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="">-- Multi-Employer / General --</option>
                    {employers.map((e) => (
                      <option key={e.id} value={e.id}>
                        {empName(e)}
                      </option>
                    ))}
                  </select>
                </label>
                {detectedEmployerMeta?.name && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {activeContract.employer_id && detectedEmployerMeta.autoMatched ? (
                      <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-semibold text-emerald-300">
                        Auto-Matched: {detectedEmployerMeta.name}
                      </span>
                    ) : !activeContract.employer_id ? (
                      <>
                        <span className="rounded border border-amber-500/50 bg-amber-950/60 px-1.5 py-0.5 font-semibold text-amber-200">
                          Detected: {detectedEmployerMeta.name}
                          {detectedEmployerMeta.isMulti ? ' (Multi-Employer / Area)' : ''}
                        </span>
                        {!detectedEmployerMeta.isMulti && (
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

              <label className="md:col-span-2 space-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <span>CBA Start Date</span>
                  <HelpBubble
                    title="CBA Start Date"
                    text="First effective date of this Collective Bargaining Agreement."
                  />
                </span>
                <input
                  type="date"
                  value={activeContract.contract_start_date || ''}
                  onChange={(e) => updateActive({ contract_start_date: e.target.value || null })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="md:col-span-2 space-y-1">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <span>CBA End Date</span>
                  <HelpBubble
                    title="CBA End Date"
                    align="right"
                    text="Expiration date of this contract. Drives the 365-day Bargaining Countdown banner so Business Agents get early notice before negotiations."
                  />
                </span>
                <input
                  type="date"
                  value={activeContract.contract_end_date || ''}
                  onChange={(e) => updateActive({ contract_end_date: e.target.value || null })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                <span>Contract Summary</span>
                <HelpBubble
                  title="Contract Summary"
                  align="left"
                  text="Plain-English highlights for Business Agents and stewards — such as renewal notice deadlines, recognized holidays, special premiums, or side letters."
                />
              </span>
              <textarea
                rows={2}
                value={activeContract.notes || ''}
                onChange={(e) => updateActive({ notes: e.target.value })}
                placeholder="Key highlights: renewal notice window, named holidays, side letters, or special pay notes..."
                className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>
          </div>

          {/* 1b. Annual Wage / COLA Schedule (Always Expanded / Visible by Default) */}
          <div className="rounded-lg border border-amber-500/45 bg-amber-950/15 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-amber-300">
                  Annual Wage / COLA Schedule ({(activeContract.annual_increases_json || []).length})
                </span>
                <HelpBubble
                  title="Annual Wage / COLA Schedule"
                  align="left"
                  text="Year-by-year wage raises negotiated in this contract (fixed % or CPI-indexed). Automatically prefills Clone + COLA when rolling Rate Sheets forward to the next contract year. Benefit rates (Flex Plan, Health & Welfare, 401k, Dues) belong under Show Rules Details instead."
                />
              </div>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const list = activeContract.annual_increases_json || []
                    const nextYr = String(new Date().getFullYear() + 1 + list.length)
                    const nextRow: AnnualWageIncrease = {
                      effective_date: `${nextYr}-01-01`,
                      year_label: nextYr,
                      percent: 3,
                      cpi_mode: 'FIXED',
                      notes: '',
                    }
                    updateActive({ annual_increases_json: [...list, nextRow] })
                  }}
                  className="inline-flex items-center gap-1 rounded bg-amber-400 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Increase Year</span>
                </button>
                <HelpBubble
                  title="Add Increase Year"
                  align="right"
                  text="Adds a new annual wage raise row to this contract schedule. Only add hourly wage / COLA raises here — not benefit or fringe contribution rates."
                />
              </div>
            </div>

            {(activeContract.annual_increases_json || []).length === 0 ? (
              <div className="rounded border border-dashed border-amber-500/35 bg-slate-950/50 p-3 text-center text-[11px] text-slate-300">
                No annual wage raises entered yet. Upload a multi-year CBA PDF above or click{' '}
                <strong className="text-amber-200">+ Add Increase Year</strong> to record yearly wage increases.
              </div>
            ) : (
              <div className="space-y-1.5">
                {/* Compact Horizontal Grid Column Headers */}
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <div className="sm:col-span-2 inline-flex items-center gap-1">
                    <span>Effective Date</span>
                    <HelpBubble
                      title="Raise Effective Date"
                      align="left"
                      text="Calendar date when this annual wage raise takes effect (for example, January 1 or July 1 of the contract year)."
                    />
                  </div>
                  <div className="sm:col-span-2 inline-flex items-center gap-1">
                    <span>Year</span>
                    <HelpBubble
                      title="Contract Year Label"
                      text="Short year label (such as 2027 or Year 2) used to match this raise when creating next year's Rate Sheet."
                    />
                  </div>
                  <div className="sm:col-span-2 inline-flex items-center gap-1">
                    <span>%</span>
                    <HelpBubble
                      title="Annual Wage Increase %"
                      text="Negotiated hourly wage increase percentage (for example, 3.5 for a 3.5% wage raise). Leave blank if determined solely by a future CPI index."
                    />
                  </div>
                  <div className="sm:col-span-2 inline-flex items-center gap-1">
                    <span>Fixed / CPI</span>
                    <HelpBubble
                      title="Fixed % vs CPI Formula"
                      text="Choose Fixed % for a guaranteed raise, or CPI (Previous / Latest) if the raise follows the Consumer Price Index."
                    />
                  </div>
                  <div className="sm:col-span-3 inline-flex items-center gap-1">
                    <span>Notes</span>
                    <HelpBubble
                      title="Raise Notes"
                      align="right"
                      text="Short union note for this raise (for example, 3.5% general wage increase or CPI-U with 3% floor / 5% cap)."
                    />
                  </div>
                  <div className="sm:col-span-1 text-right">Remove</div>
                </div>

                {(activeContract.annual_increases_json || []).map((inc, idx) => {
                  const looksLikeBenefit = isNonColaBenefitNote(`${inc.notes || ''} ${inc.year_label || ''}`)
                  return (
                    <div key={idx} className="space-y-1">
                      <div className="grid grid-cols-1 gap-2 rounded border border-slate-700/80 bg-slate-950/80 p-2 sm:grid-cols-12 items-center">
                        <input
                          type="date"
                          aria-label={`Effective Date row ${idx + 1}`}
                          value={inc.effective_date || ''}
                          title="Effective Date"
                          onChange={(e) => {
                            const next = [...(activeContract.annual_increases_json || [])]
                            const dt = e.target.value
                            next[idx] = {
                              ...inc,
                              effective_date: dt,
                              year_label: inc.year_label || (dt ? dt.slice(0, 4) : ''),
                            }
                            updateActive({ annual_increases_json: next })
                          }}
                          className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white [color-scheme:dark]"
                        />
                        <input
                          aria-label={`Year row ${idx + 1}`}
                          value={inc.year_label || ''}
                          placeholder="Year (e.g. 2027)"
                          onChange={(e) => {
                            const next = [...(activeContract.annual_increases_json || [])]
                            next[idx] = { ...inc, year_label: e.target.value }
                            updateActive({ annual_increases_json: next })
                          }}
                          className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-cyan-200"
                        />
                        <input
                          type="number"
                          step="0.1"
                          aria-label={`Wage Increase Percent row ${idx + 1}`}
                          value={inc.percent ?? ''}
                          placeholder="Raise %"
                          title="Annual Wage Increase / COLA %"
                          onChange={(e) => {
                            const next = [...(activeContract.annual_increases_json || [])]
                            next[idx] = {
                              ...inc,
                              percent: e.target.value === '' ? null : Number(e.target.value),
                            }
                            updateActive({ annual_increases_json: next })
                          }}
                          className="sm:col-span-2 rounded border border-amber-500/50 bg-slate-900 px-2 py-1 font-mono font-bold text-amber-200"
                        />
                        <select
                          aria-label={`Fixed or CPI mode row ${idx + 1}`}
                          value={inc.cpi_mode || 'FIXED'}
                          title="Fixed % vs CPI Index Mode"
                          onChange={(e) => {
                            const next = [...(activeContract.annual_increases_json || [])]
                            next[idx] = { ...inc, cpi_mode: e.target.value as ColaCpiMode }
                            updateActive({ annual_increases_json: next })
                          }}
                          className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-cyan-200 [color-scheme:dark]"
                        >
                          <option value="FIXED">Fixed %</option>
                          <option value="CPI_PREVIOUS">CPI (Previous)</option>
                          <option value="CPI_LATEST">CPI (Latest)</option>
                        </select>
                        <input
                          aria-label={`Notes row ${idx + 1}`}
                          value={inc.notes || ''}
                          placeholder="Notes (e.g. 3.5% wage raise or CPI cap 4%)"
                          onChange={(e) => {
                            const next = [...(activeContract.annual_increases_json || [])]
                            next[idx] = { ...inc, notes: e.target.value }
                            updateActive({ annual_increases_json: next })
                          }}
                          className="sm:col-span-3 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200"
                        />
                        <div className="sm:col-span-1 text-right">
                          <button
                            type="button"
                            title="Remove wage increase row"
                            aria-label={`Remove wage increase row ${idx + 1}`}
                            onClick={() => {
                              const next = (activeContract.annual_increases_json || []).filter(
                                (_, i) => i !== idx
                              )
                              updateActive({ annual_increases_json: next })
                            }}
                            className="rounded bg-rose-950/70 px-2 py-1 font-bold text-rose-200 hover:bg-rose-800"
                          >
                            &times;
                          </button>
                        </div>
                      </div>
                      {looksLikeBenefit && (
                        <div className="rounded border border-amber-500/50 bg-amber-950/60 px-2.5 py-1 text-[11px] text-amber-200">
                          This looks like a benefit percentage (such as Flex Plan, Health &amp; Welfare, 401k, or Dues) rather than an annual wage raise. Enter benefit rates under <strong>Show Rules Details &rarr; Benefit &amp; Fringe Percentages</strong>; non-wage benefit rows are excluded when saving.
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* 2. Single Collapsible Section: Work Rules, Benefits & Extracted Articles (Collapsed by Default) */}
          <div className="rounded-xl border-2 border-cyan-500/60 bg-slate-900/90 shadow-md shadow-cyan-950/30 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <button
                  type="button"
                  aria-expanded={rulesDetailsExpanded}
                  onClick={() => setRulesDetailsExpanded((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-lg border-2 px-3.5 py-1.5 text-xs font-extrabold transition shadow-sm ${
                    rulesDetailsExpanded
                      ? 'border-cyan-400 bg-slate-950 text-cyan-200 hover:bg-cyan-950/70 hover:text-white'
                      : 'border-cyan-300 bg-cyan-400 text-slate-950 shadow-cyan-500/25 hover:bg-cyan-300'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                  <span>{rulesDetailsExpanded ? 'Hide Rules Details' : 'Show Rules Details'}</span>
                  {rulesDetailsExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 stroke-[2.5]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 stroke-[2.5]" />
                  )}
                </button>
                <HelpBubble
                  title="Work Rules, Benefits & Contract Articles"
                  align="left"
                  text="Opens the detailed work rules (6th/7th-day tracking, minimum calls, overtime, meal breaks, turnaround), benefit percentages (Vacation, Flex/H&W, 401k, Dues), and searchable contract articles read from the CBA."
                />
                {rulesDetailsPills && (
                  <>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        rulesDetailsPills.isConsecutiveOff
                          ? 'border-slate-600 bg-slate-900 text-slate-400'
                          : 'border-amber-400/70 bg-amber-950/70 text-amber-200'
                      }`}
                    >
                      6th/7th Day: {rulesDetailsPills.consecutiveScopeLabel}
                    </span>
                    {rulesDetailsPills.minCallLabel && (
                      <span className="inline-flex items-center rounded-full border border-cyan-500/40 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                        {rulesDetailsPills.minCallLabel}
                      </span>
                    )}
                    {rulesDetailsPills.otMealSummary && (
                      <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
                        {rulesDetailsPills.otMealSummary}
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                      {rulesDetailsPills.benefitAndArticlesSummary}
                    </span>
                  </>
                )}
              </div>
              {!rulesDetailsExpanded && (
                <span className="text-[11px] font-semibold text-slate-400">
                  Work rules, benefit percentages &amp; searchable articles
                </span>
              )}
            </div>

            {rulesDetailsExpanded && (
              <div className="border-t border-slate-800 p-3.5 space-y-4">
                {/* 2a. Extracted Baseline Rules (Work Rules) */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300">
                    <span>Extracted Baseline Rules (Work Rules)</span>
                    <HelpBubble
                      title="Extracted Baseline Work Rules"
                      align="left"
                      text="Default minimum calls, overtime thresholds, meal windows, turnaround rest, and consecutive-day alerts inherited by every Rate Sheet linked to this Master CBA. Individual Rate Sheets can still adjust any rule."
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1">
                      <span>Overnight Double-Time</span>
                      <HelpBubble
                        title="Overnight Double-Time Window"
                        align="left"
                        text="24-hour clock window (for example, 00:00 to 07:00 or 08:00) where overnight work qualifies for Double Time. Stewards still verify and enter overnight double-time manually on the Steward Grid."
                      />
                      <input
                        aria-label="Overnight Double-Time Start"
                        value={activeContract.default_rules_json?.overnight_dt_start || ''}
                        onChange={(e) => updateRule('overnight_dt_start', e.target.value)}
                        placeholder="00:00"
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                      <span>–</span>
                      <input
                        aria-label="Overnight Double-Time End"
                        value={activeContract.default_rules_json?.overnight_dt_end || ''}
                        onChange={(e) => updateRule('overnight_dt_end', e.target.value)}
                        placeholder="07:00"
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Min Call (hrs)</span>
                      <HelpBubble
                        title="Minimum Call (Hours)"
                        text="Minimum guaranteed hours paid whenever a technician is called to work a standard load-in, setup, or strike call (commonly 4 hours)."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.min_call_hours ?? ''}
                        onChange={(e) =>
                          updateRule('min_call_hours', e.target.value ? Number(e.target.value) : undefined)
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Show Call (hrs)</span>
                      <HelpBubble
                        title="Show Call (Hours)"
                        text="Standard paid duration or minimum block for a performance / show call (for example, 3.5 or 4 hours) when billed at a flat show rate."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.show_call_hours ?? ''}
                        onChange={(e) =>
                          updateRule('show_call_hours', e.target.value ? Number(e.target.value) : undefined)
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Daily OT After (hrs)</span>
                      <HelpBubble
                        title="Daily Overtime Threshold"
                        text="Number of straight-time hours in a single workday after which Overtime begins (typically 8 hours)."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.daily_ot_after_hours ?? ''}
                        onChange={(e) =>
                          updateRule(
                            'daily_ot_after_hours',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Weekly OT After (hrs)</span>
                      <HelpBubble
                        title="Weekly Overtime Threshold"
                        text="Total straight-time hours in a payroll week after which Weekly Overtime begins (typically 40 hours)."
                      />
                      <input
                        type="number"
                        step="1"
                        value={activeContract.default_rules_json?.weekly_ot_after_hours ?? ''}
                        onChange={(e) =>
                          updateRule(
                            'weekly_ot_after_hours',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Daily DT After (hrs)</span>
                      <HelpBubble
                        title="Daily Double-Time Threshold"
                        text="Total hours worked in a single day after which Double Time applies (commonly after 12 hours)."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.daily_dt_after_hours ?? ''}
                        onChange={(e) =>
                          updateRule(
                            'daily_dt_after_hours',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>OT Multiplier</span>
                      <HelpBubble
                        title="Overtime Rate Multiplier"
                        text="Pay multiplier for Overtime hours compared to the straight-time rate (usually 1.5 for time-and-a-half)."
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={activeContract.default_rules_json?.ot_multiplier ?? ''}
                        onChange={(e) =>
                          updateRule('ot_multiplier', e.target.value ? Number(e.target.value) : undefined)
                        }
                        placeholder="1.5"
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>DT Multiplier</span>
                      <HelpBubble
                        title="Double-Time Rate Multiplier"
                        text="Pay multiplier for Double-Time hours compared to the straight-time rate (usually 2 for double time)."
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={activeContract.default_rules_json?.dt_multiplier ?? ''}
                        onChange={(e) =>
                          updateRule('dt_multiplier', e.target.value ? Number(e.target.value) : undefined)
                        }
                        placeholder="2"
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Meal Window (hrs)</span>
                      <HelpBubble
                        title="Meal Break Window"
                        text="Maximum consecutive hours worked before a meal break must be provided (usually 5 hours). Shown as a reminder on the Steward Grid; stewards always enter meal penalties manually."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.meal_penalty_after_hours ?? ''}
                        onChange={(e) =>
                          updateRule(
                            'meal_penalty_after_hours',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Turnaround (hrs)</span>
                      <HelpBubble
                        title="Turnaround Rest Period"
                        text="Minimum rest hours required between the end of one shift and the start of the next (typically 8–10 hours) before turnaround penalties apply."
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={activeContract.default_rules_json?.turnaround_hours ?? ''}
                        onChange={(e) =>
                          updateRule(
                            'turnaround_hours',
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                        className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Time Rounding</span>
                      <HelpBubble
                        title="Time Rounding Increment"
                        text="Controls whether payroll time entries round in full 1.0-hour blocks or 0.5-hour (half-hour) increments on steward payroll sheets."
                      />
                      <select
                        value={activeContract.default_rules_json?.hour_increment ?? ''}
                        onChange={(e) =>
                          updateRule('hour_increment', e.target.value ? Number(e.target.value) : undefined)
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-cyan-200 [color-scheme:dark]"
                      >
                        <option value="">Auto</option>
                        <option value="1">1.0 hr</option>
                        <option value="0.5">0.5 hr</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeContract.default_rules_json?.alert_6th_day !== false}
                        onChange={(e) => updateRule('alert_6th_day', e.target.checked)}
                      />
                      <span>6th Consecutive Day Alert</span>
                      <HelpBubble
                        title="6th Consecutive Day Alert"
                        align="right"
                        text="Shows a visual alert badge on the Steward Reconciliation Grid when a crew member reaches their 6th consecutive workday so the steward can verify and apply premium pay."
                      />
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeContract.default_rules_json?.alert_7th_day !== false}
                        onChange={(e) => updateRule('alert_7th_day', e.target.checked)}
                      />
                      <span>7th Consecutive Day Alert</span>
                      <HelpBubble
                        title="7th Consecutive Day Alert"
                        align="right"
                        text="Shows a high-visibility alert badge on the Steward Reconciliation Grid when a crew member reaches their 7th consecutive workday so the steward can verify and apply double-time rules."
                      />
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-emerald-300 font-semibold">
                      <input
                        type="checkbox"
                        checked={activeContract.default_rules_json?.consolidate_in_show_out_crew !== false}
                        onChange={(e) => updateRule('consolidate_in_show_out_crew', e.target.checked)}
                      />
                      <span>Single Daily Row: In + Show + Out Crew</span>
                      <HelpBubble
                        title="Call & Crew Continuity"
                        align="right"
                        text="Default for linked Rate Sheets: the same technician is entered once per day (Load-In start covers In + Out) and Show Calls are tracked as Sho# counts instead of duplicate rows."
                      />
                    </label>
                    <label className="flex items-center gap-1.5 font-semibold text-cyan-300">
                      <span>6th/7th Scope</span>
                      <select
                        value={activeContract.default_rules_json?.consecutive_day_scope || 'BOTH'}
                        onChange={(e) =>
                          updateRule(
                            'consecutive_day_scope',
                            e.target.value as 'OFF' | 'EMPLOYER' | 'NAMED_EVENT' | 'BOTH'
                          )
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-cyan-200 [color-scheme:dark]"
                      >
                        <option value="OFF">Off</option>
                        <option value="EMPLOYER">Employer-Wide</option>
                        <option value="NAMED_EVENT">Matching / Similar Event Names</option>
                        <option value="BOTH">Both</option>
                      </select>
                      <HelpBubble
                        title="Default 6th & 7th Day Tracking Scope"
                        align="right"
                        text="Sets the default consecutive-day tracking scope inherited by all linked Rate Sheets: Off, Employer-Wide, Matching / Similar Event Names, or Both."
                      />
                    </label>
                  </div>
                </div>

                {/* 2b. Benefit & Fringe Percentages */}
                <div className="border-t border-slate-800 pt-3 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-cyan-300">
                    <span>Benefit &amp; Fringe Percentages</span>
                    <HelpBubble
                      title="Benefit & Fringe Percentages"
                      align="left"
                      text="Enter whole percentages (for example, 14 for 14%). These defaults automatically prefill Vacation, Flex / Health & Welfare, 401(k), Working Dues, and Training Fund rates on linked Rate Sheets."
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {(
                      [
                        [
                          'vacation_pct',
                          'Vacation %',
                          'Vacation & Holiday pay percentage applied to labor subtotal; included in Gross wages for fringe contributions.',
                        ],
                        [
                          'flex_pct',
                          'Flex / H&W %',
                          'Employer Health & Welfare / Flex Plan contribution percentage calculated on Gross wages.',
                        ],
                        [
                          'ret_401k_pct',
                          '401(k) / Retirement %',
                          'Employer Retirement / 401(k) / Annuity contribution percentage calculated on Gross wages.',
                        ],
                        [
                          'dues_pct',
                          'Working Dues %',
                          'Union working dues assessment percentage deducted from Gross wages per the Local bylaws and CBA.',
                        ],
                        [
                          'training_fund',
                          'Training Fund %',
                          'Employer Training & Education Fund contribution percentage when negotiated in this CBA.',
                        ],
                      ] as const
                    ).map(([key, label, helpText], idx) => (
                      <label key={key} className="space-y-1">
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                          <span>{label}</span>
                          <HelpBubble
                            title={label}
                            align={idx >= 3 ? 'right' : 'center'}
                            text={helpText}
                          />
                        </span>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="e.g. 10"
                          value={activeContract.default_rules_json?.[key] ?? ''}
                          onChange={(e) =>
                            updateRule(key, e.target.value === '' ? undefined : Number(e.target.value))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* 2c. Extracted Articles & Clauses */}
                <div className="border-t border-slate-800 pt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <span>Extracted Articles &amp; Clauses ({activeContract.clauses_json.length})</span>
                      <HelpBubble
                        title="Extracted Articles & Clauses"
                        align="left"
                        text="Contract articles, section numbers, and PDF page references read from the signed CBA. Powers exact page citations whenever Business Agents or stewards use Ask Your CBA."
                      />
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextClause: ContractClause = {
                            article: `Article ${activeContract.clauses_json.length + 1}`,
                            section: '',
                            heading: 'New Article / Clause',
                            text: '',
                          }
                          updateActive({ clauses_json: [...activeContract.clauses_json, nextClause] })
                        }}
                        className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 font-bold text-white hover:bg-cyan-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Article / Clause</span>
                      </button>
                      <HelpBubble
                        title="Add Article / Clause"
                        align="right"
                        text="Manually add an extra contract article, appendix, or side letter so it is searchable inside Ask Your CBA."
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-1 min-w-[220px] max-w-md">
                      <div className="relative flex-1">
                        <input
                          aria-label="Search extracted articles and clauses"
                          value={clauseSearch}
                          onChange={(e) => setClauseSearch(e.target.value)}
                          placeholder="Search articles by number, heading, or keyword..."
                          className={`w-full rounded border border-slate-700 bg-slate-950 py-1 pl-3.5 ${clauseSearch.trim().length > 0 ? 'pr-14' : 'pr-10'} text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
                        />
                        <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                          {clauseSearch.trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => setClauseSearch('')}
                              aria-label="Clear article filter"
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
                        </div>
                      </div>
                      <HelpBubble
                        title="Search Contract Articles"
                        text="Type any union term (like meal, turnaround, holiday, or 6th day) to jump right to the matching contract articles."
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      Showing {filteredClauses.length} of {activeContract.clauses_json.length}
                    </span>
                  </div>

                  {filteredClauses.length === 0 ? (
                    <div className="rounded border border-dashed border-slate-700 p-5 text-center text-slate-400">
                      {activeContract.clauses_json.length === 0
                        ? 'No articles read yet. Upload a CBA PDF above or click + Add Article / Clause.'
                        : `No articles matched "${clauseSearch.trim()}".`}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <div className="sm:col-span-2 inline-flex items-center gap-1">
                          <span>Article #</span>
                          <HelpBubble
                            title="Article Number"
                            align="left"
                            text="Article, Appendix, or Side Letter label from the signed CBA (for example, Article 8)."
                          />
                        </div>
                        <div className="sm:col-span-2 inline-flex items-center gap-1">
                          <span>Section #</span>
                          <HelpBubble
                            title="Section Number"
                            text="Optional subsection reference (for example, Section 8.3)."
                          />
                        </div>
                        <div className="sm:col-span-1 inline-flex items-center gap-1">
                          <span>Page #</span>
                          <HelpBubble
                            title="PDF Page Number"
                            text="Page number in the signed PDF so Ask Your CBA can cite the exact page."
                          />
                        </div>
                        <div className="sm:col-span-5 inline-flex items-center gap-1">
                          <span>Heading</span>
                          <HelpBubble
                            title="Article Heading"
                            text="Short plain-English topic title for this article or clause."
                          />
                        </div>
                        <div className="sm:col-span-2 text-right">Action</div>
                      </div>

                      <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                        {filteredClauses.map(({ c, idx }) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-2.5 space-y-1.5"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                              <input
                                aria-label={`Article number ${idx + 1}`}
                                value={c.article}
                                onChange={(e) => {
                                  const next = [...activeContract.clauses_json]
                                  next[idx] = { ...c, article: e.target.value }
                                  updateActive({ clauses_json: next })
                                }}
                                placeholder="Article #"
                                className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-bold text-amber-300"
                              />
                              <input
                                aria-label={`Section number ${idx + 1}`}
                                value={c.section || ''}
                                onChange={(e) => {
                                  const next = [...activeContract.clauses_json]
                                  next[idx] = { ...c, section: e.target.value }
                                  updateActive({ clauses_json: next })
                                }}
                                placeholder="Section #"
                                className="sm:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-cyan-300"
                              />
                              <input
                                type="number"
                                min={1}
                                aria-label={`PDF Page number ${idx + 1}`}
                                value={c.page ?? ''}
                                onChange={(e) => {
                                  const next = [...activeContract.clauses_json]
                                  const p = e.target.value ? Number(e.target.value) : undefined
                                  next[idx] = { ...c, page: p && p >= 1 ? Math.round(p) : undefined }
                                  updateActive({ clauses_json: next })
                                }}
                                placeholder="Pg #"
                                title="PDF Page Number"
                                className="sm:col-span-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-amber-200"
                              />
                              <input
                                aria-label={`Article heading ${idx + 1}`}
                                value={c.heading}
                                onChange={(e) => {
                                  const next = [...activeContract.clauses_json]
                                  next[idx] = { ...c, heading: e.target.value }
                                  updateActive({ clauses_json: next })
                                }}
                                placeholder="Article / Clause Heading"
                                className="sm:col-span-5 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-semibold text-white"
                              />
                              <div className="sm:col-span-2 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = activeContract.clauses_json.filter((_, i) => i !== idx)
                                    updateActive({ clauses_json: next })
                                  }}
                                  className="rounded px-2 py-1 text-rose-400 hover:bg-rose-950/60 font-semibold"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              aria-label={`Contract text for ${c.article || `article ${idx + 1}`}`}
                              value={c.text}
                              onChange={(e) => {
                                const next = [...activeContract.clauses_json]
                                next[idx] = { ...c, text: e.target.value }
                                updateActive({ clauses_json: next })
                              }}
                              placeholder="Contract language for this article or clause..."
                              className="w-full rounded border border-slate-800 bg-slate-900/80 p-2 text-slate-200"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Linked Rate Sheets (when editing a saved Master CBA) */}
          {activeContract.id && (
            <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300">
                  <span>Linked Rate Sheets ({linkedRateSheets.length})</span>
                  <HelpBubble
                    title="Linked Rate Sheets"
                    align="left"
                    text="Rate Sheets tied to this Master CBA automatically inherit its baseline work rules, benefit percentages, and scheduled annual wage raises."
                  />
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      Boolean(generatingContractId) ||
                      (!activeContract.pdf_storage_path &&
                        !activeContract.raw_text?.trim() &&
                        activeContract.clauses_json.length === 0)
                    }
                    onClick={() => void handleGenerateRateSheetFromCba(activeContract)}
                    className="inline-flex items-center gap-1.5 rounded border border-emerald-400/70 bg-emerald-500/15 px-2.5 py-1 font-bold text-emerald-200 hover:bg-emerald-400 hover:text-slate-950 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {generatingContractId === activeContract.id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Generating Rate Sheet Draft...</span>
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>Generate Rate Sheet</span>
                      </>
                    )}
                  </button>
                  <Link
                    href="/admin/rate-sheets"
                    className="rounded border border-cyan-500/40 bg-cyan-950/60 px-2.5 py-1 font-bold text-cyan-200 hover:bg-cyan-900"
                  >
                    Manage Rate Sheets &rarr;
                  </Link>
                </div>
              </div>
              {linkedRateSheets.length === 0 ? (
                <div className="text-[11px] text-slate-400">
                  No Rate Sheets linked yet. Open Admin &rarr; Rate Sheets and choose this Master CBA under Parent Master CBA.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {linkedRateSheets.map((rs) => (
                    <span
                      key={rs.id}
                      className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-semibold text-slate-200"
                    >
                      {rs.contract_name} {rs.is_active === false ? '(Inactive)' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-700 bg-[#0F172A] p-8 text-center text-slate-400">
          Select an existing Master CBA above, click <strong>+ New Master CBA</strong>, or drag &amp; drop a CBA PDF into the <strong>Upload &amp; Parse Master CBA</strong> box at the top to begin.
        </div>
      )}

      <ContractAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        initialContractId={activeContract?.id || null}
        masterContractId={activeContract?.id || null}
        employerId={activeContract?.employer_id || null}
        masterContractTitle={activeContract?.title || null}
        masterContractStartDate={activeContract?.contract_start_date || null}
        masterContractEndDate={activeContract?.contract_end_date || null}
        rateSheetRules={activeContract?.default_rules_json || null}
        rateSheetNotes={activeContract?.notes || null}
        rawText={activeContract?.raw_text || null}
        pdfStoragePath={activeContract?.pdf_storage_path || null}
        pdfFileName={activeContract?.pdf_file_name || null}
        clauses={activeContract?.clauses_json || []}
      />
    </div>
  )
}
