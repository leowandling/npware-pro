'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  BookOpenCheck,
  ExternalLink,
  FileText,
  Lock,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { filterAllowedMasterContracts } from '@/lib/cbaAccess'
import { useCbaAccess } from '@/lib/useCbaAccess'
import {
  formatClauseCitation,
  normalizeClauses,
  type ContractCitation,
  type ContractClause,
  type MasterContractRecord,
} from '@/lib/masterContracts'
import type { ExtractedContractRules } from '@/lib/rateSheetRules'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface QAMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  citations?: ContractCitation[]
  manualOverrideNote?: string
  viaVoice?: boolean
}

interface EmployerLookupRow {
  id: string
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

interface ShowCbaLookup {
  id: string
  master_contract_id?: string | null
  owner_steward_id?: string | null
  rate_sheet_id?: string | null
  contract_id?: string | null
}

export interface AskYourCbaPanelProps {
  initialContractId?: string | null
  showId?: string | null
  compact?: boolean
  masterContractId?: string | null
  employerId?: string | null
  rateSheetName?: string | null
  rateSheetRules?: Record<string, unknown> | null
  rateSheetNotes?: string | null
  masterContractTitle?: string | null
  masterContractStartDate?: string | null
  masterContractEndDate?: string | null
  rawText?: string | null
  pdfStoragePath?: string | null
  pdfFileName?: string | null
  clauses?: ContractClause[]
}

const QUICK_PROMPT_CHIPS: ReadonlyArray<{ label: string; question: string }> = [
  {
    label: '6th & 7th Day',
    question: 'What are the 6th and 7th consecutive day rules?',
  },
  {
    label: 'Meal Penalty',
    question: 'When does meal penalty trigger?',
  },
  {
    label: 'Turnaround',
    question: 'What are the turnaround rules?',
  },
  {
    label: 'Minimum Call',
    question: 'What is the minimum call and cancellation policy?',
  },
  {
    label: 'Holiday / Overnight',
    question: 'What are the holiday and overnight double-time rules?',
  },
]

interface SpeechRecognitionAlternativeLike {
  transcript?: string
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean
  [index: number]: SpeechRecognitionAlternativeLike | undefined
}

interface SpeechRecognitionResultEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error?: string
}

type SpeechRecognitionCtor = new () => {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((ev: SpeechRecognitionResultEventLike) => void) | null
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as SpeechRecognitionCtor | null
}

function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  )
}

function formatMessageForSpeech(message: QAMessage): string {
  const cleanedText = message.text
    .replace(/[*_`#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const parts = [cleanedText]
  if (message.manualOverrideNote) {
    parts.push(`Manual steward entry note: ${message.manualOverrideNote}`)
  }
  if (message.citations && message.citations.length > 0) {
    const citedLabels = message.citations.map((c) => formatClauseCitation(c)).join('; ')
    parts.push(`Citations: ${citedLabels}`)
  }
  return parts.filter(Boolean).join('. ')
}

/**
 * Standalone Ask CBA Q&A panel (zero fixed overlays or modal backdrops).
 * Enforces four-tier CBA access (Admin, Committee Member, Dispatcher via show_cbas_to_dispatch,
 * Assigned Steward via showId, or Crew when ask_cba_access === 'all').
 */
export function AskYourCbaPanel(props: AskYourCbaPanelProps) {
  const panelKey = [
    props.initialContractId ?? props.masterContractId ?? '',
    props.showId ?? '',
    props.employerId ?? '',
    props.rateSheetName ?? '',
  ].join('|')
  return <AskYourCbaPanelInner key={panelKey} {...props} />
}

function AskYourCbaPanelInner({
  initialContractId,
  showId,
  compact = false,
  masterContractId,
  employerId,
  rateSheetName,
  rateSheetRules,
  rateSheetNotes,
  masterContractTitle,
  masterContractStartDate,
  masterContractEndDate,
  rawText,
  pdfStoragePath,
  pdfFileName,
  clauses = [],
}: AskYourCbaPanelProps) {
  const explicitInitialId = initialContractId || masterContractId || null
  const cbaAccess = useCbaAccess(sb)

  const [showDerivedCbaId, setShowDerivedCbaId] = useState<string | null>(null)
  const [isAssignedStewardForShow, setIsAssignedStewardForShow] = useState(false)
  const [dbContracts, setDbContracts] = useState<MasterContractRecord[]>([])
  const [employerNames, setEmployerNames] = useState<Record<string, string>>({})
  const [loadingContracts, setLoadingContracts] = useState(false)
  const [manualSelectedId, setManualSelectedId] = useState<string | null>(null)

  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<QAMessage[]>([])
  const [asking, setAsking] = useState(false)
  const [listening, setListening] = useState(false)
  const [interimVoice, setInterimVoice] = useState('')
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null)
  const [speechUnavailable, setSpeechUnavailable] = useState(false)
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)
  const [autoReadAloud, setAutoReadAloud] = useState(false)

  const browserSpeechSupported = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionCtor()),
    () => true
  )
  const ttsSupported = useSyncExternalStore(
    () => () => {},
    () => isSpeechSynthesisSupported(),
    () => false
  )
  const speechSupported = browserSpeechSupported && !speechUnavailable
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null)
  const scrollEndRef = useRef<HTMLDivElement>(null)
  const msgSeqRef = useRef(0)
  const requestSeqRef = useRef(0)
  const speechSeqRef = useRef(0)

  // If showId is supplied, resolve governing Master CBA and direct Steward ownership on that show
  useEffect(() => {
    if (!showId) return
    let active = true
    ;(async () => {
      const { data: sh } = await sb
        .from('shows')
        .select('id, master_contract_id, owner_steward_id, rate_sheet_id, contract_id')
        .eq('id', showId)
        .maybeSingle()
      if (!active || !sh) return
      const showRow = sh as ShowCbaLookup

      if (cbaAccess.crewId && showRow.owner_steward_id && String(showRow.owner_steward_id) === cbaAccess.crewId) {
        setIsAssignedStewardForShow(true)
      }

      if (showRow.master_contract_id) {
        setShowDerivedCbaId(String(showRow.master_contract_id))
        return
      }
      const rsId = showRow.rate_sheet_id || showRow.contract_id
      if (rsId) {
        const { data: rs } = await sb
          .from('contracts')
          .select('parent_contract_id')
          .eq('id', rsId)
          .maybeSingle()
        if (!active) return
        if (rs?.parent_contract_id) {
          setShowDerivedCbaId(String(rs.parent_contract_id))
        }
      }
    })()
    return () => {
      active = false
    }
  }, [showId, cbaAccess.crewId])

  const passedContractId = explicitInitialId || showDerivedCbaId || null

  const effectiveAllowedIds = useMemo(() => {
    const set = new Set<string>(cbaAccess.allowedContractIds)
    if (isAssignedStewardForShow && passedContractId) {
      set.add(passedContractId)
    }
    return Array.from(set)
  }, [cbaAccess.allowedContractIds, isAssignedStewardForShow, passedContractId])

  const canViewPanel =
    cbaAccess.canViewAnyCba || (isAssignedStewardForShow && Boolean(passedContractId))

  const canAccessTargetContract = useCallback(
    (contractId?: string | null) => {
      if (!canViewPanel) return false
      if (cbaAccess.scope === 'ALL') return true
      const cleanId = String(contractId || '').trim()
      if (!cleanId) return false
      return effectiveAllowedIds.includes(cleanId)
    },
    [canViewPanel, cbaAccess.scope, effectiveAllowedIds]
  )

  // Load Master CBA catalog and Employer names
  useEffect(() => {
    if (!cbaAccess.loaded || !canViewPanel) return
    let active = true

    const loadCatalog = async () => {
      setLoadingContracts(true)
      try {
        const mcQuery = sb
          .from('master_contracts')
          .select(
            'id, local_id, employer_id, title, contract_start_date, contract_end_date, clauses_json, default_rules_json, raw_text, pdf_storage_path, pdf_file_name, notes, is_test'
          )
          .order('title', { ascending: true })

        const scopedMcQuery =
          cbaAccess.scope !== 'ALL' && effectiveAllowedIds.length > 0
            ? mcQuery.in('id', effectiveAllowedIds)
            : mcQuery

        const [mcRes, empRes] = await Promise.all([
          scopedMcQuery,
          sb.from('employers').select('id, legal_name'),
        ])
        if (!active) return

        const empMap: Record<string, string> = {}
        for (const emp of (empRes.data || []) as EmployerLookupRow[]) {
          const name = emp.legal_name || emp.company_name || emp.name || ''
          if (name) empMap[String(emp.id)] = name
        }
        setEmployerNames(empMap)

        const normalized = ((mcRes.data || []) as Array<Record<string, unknown>>)
          .map((row) => ({
            id: String(row.id || ''),
            local_id: row.local_id ? String(row.local_id) : null,
            employer_id: row.employer_id ? String(row.employer_id) : null,
            title: String(row.title || 'Untitled Master CBA'),
            contract_start_date: row.contract_start_date ? String(row.contract_start_date) : null,
            contract_end_date: row.contract_end_date ? String(row.contract_end_date) : null,
            clauses_json: normalizeClauses(row.clauses_json),
            default_rules_json:
              row.default_rules_json &&
              typeof row.default_rules_json === 'object' &&
              !Array.isArray(row.default_rules_json)
                ? (row.default_rules_json as ExtractedContractRules)
                : {},
            notes: row.notes ? String(row.notes) : null,
            raw_text: row.raw_text ? String(row.raw_text) : null,
            pdf_storage_path: row.pdf_storage_path ? String(row.pdf_storage_path) : null,
            pdf_file_name: row.pdf_file_name ? String(row.pdf_file_name) : null,
            is_test: Boolean(row.is_test),
          }))
          .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
        setDbContracts(normalized)
      } finally {
        if (active) setLoadingContracts(false)
      }
    }
    void loadCatalog()
    return () => {
      active = false
    }
  }, [cbaAccess.loaded, canViewPanel, cbaAccess.scope, effectiveAllowedIds])

  const visibleContracts = useMemo(() => {
    if (cbaAccess.scope === 'ALL') {
      return filterAllowedMasterContracts(dbContracts, cbaAccess.decision)
    }
    const allowed = new Set(effectiveAllowedIds)
    return dbContracts.filter((c) => allowed.has(String(c.id)))
  }, [dbContracts, cbaAccess.scope, cbaAccess.decision, effectiveAllowedIds])

  // Auto-lock selector when initialContractId is explicitly provided OR Steward only has 1 assigned CBA
  const isLockedToInitial = Boolean(
    explicitInitialId && canAccessTargetContract(explicitInitialId)
  )
  const isStewardLocked =
    cbaAccess.scope !== 'ALL' && effectiveAllowedIds.length === 1
  const isSelectorLocked = isLockedToInitial || isStewardLocked

  const hasUnsavedDraft = Boolean(
    cbaAccess.canBrowseAllCbas &&
      !passedContractId &&
      (masterContractTitle || clauses.length > 0 || (rawText && rawText.trim()))
  )

  const selectedContractId = useMemo(() => {
    if (!canViewPanel) return ''
    if (isLockedToInitial && explicitInitialId) return explicitInitialId
    if (isStewardLocked) {
      return visibleContracts[0]?.id || effectiveAllowedIds[0] || ''
    }
    if (manualSelectedId !== null) {
      if (manualSelectedId === '__draft__' && hasUnsavedDraft) return '__draft__'
      if (canAccessTargetContract(manualSelectedId)) return manualSelectedId
    }
    if (passedContractId && canAccessTargetContract(passedContractId)) return passedContractId
    if (hasUnsavedDraft) return '__draft__'
    if (employerId) {
      const empMatches = visibleContracts.filter(
        (c) => !c.is_test && c.employer_id && String(c.employer_id) === String(employerId)
      )
      if (empMatches.length > 0) {
        const sortedByEnd = [...empMatches].sort((a, b) =>
          String(b.contract_end_date || '').localeCompare(String(a.contract_end_date || ''))
        )
        return sortedByEnd[0].id
      }
    }
    const firstNonTest = visibleContracts.find((c) => !c.is_test)
    return firstNonTest?.id || visibleContracts[0]?.id || ''
  }, [
    canViewPanel,
    isLockedToInitial,
    explicitInitialId,
    isStewardLocked,
    visibleContracts,
    effectiveAllowedIds,
    manualSelectedId,
    hasUnsavedDraft,
    canAccessTargetContract,
    passedContractId,
    employerId,
  ])

  const activeDbContract = useMemo(
    () =>
      selectedContractId && selectedContractId !== '__draft__'
        ? visibleContracts.find((c) => c.id === selectedContractId) || null
        : null,
    [visibleContracts, selectedContractId]
  )

  const isUsingPassedContract =
    canViewPanel &&
    (selectedContractId === '__draft__' ||
      (Boolean(passedContractId) &&
        selectedContractId === passedContractId &&
        canAccessTargetContract(passedContractId)))

  const activeContractId = activeDbContract?.id || (isUsingPassedContract ? passedContractId : null)
  const activeTitle =
    (isUsingPassedContract ? masterContractTitle : null) ||
    activeDbContract?.title ||
    masterContractTitle ||
    null
  const activeStartDate =
    (isUsingPassedContract ? masterContractStartDate : null) ||
    activeDbContract?.contract_start_date ||
    null
  const activeEndDate =
    (isUsingPassedContract ? masterContractEndDate : null) ||
    activeDbContract?.contract_end_date ||
    null
  const activePdfStoragePath =
    (isUsingPassedContract ? pdfStoragePath : null) || activeDbContract?.pdf_storage_path || null
  const activePdfFileName =
    (isUsingPassedContract ? pdfFileName : null) || activeDbContract?.pdf_file_name || null
  const activeClauses = useMemo(() => {
    if (isUsingPassedContract && clauses.length > 0) return clauses
    if (activeDbContract) return activeDbContract.clauses_json
    return clauses
  }, [isUsingPassedContract, clauses, activeDbContract])

  const activeRawText =
    (isUsingPassedContract && rawText && rawText.trim() ? rawText : null) ||
    activeDbContract?.raw_text ||
    null

  const activeRules = useMemo(() => {
    const dbRules =
      activeDbContract?.default_rules_json && typeof activeDbContract.default_rules_json === 'object'
        ? (activeDbContract.default_rules_json as Record<string, unknown>)
        : {}
    if (isUsingPassedContract && rateSheetRules && typeof rateSheetRules === 'object') {
      return { ...dbRules, ...rateSheetRules }
    }
    return dbRules
  }, [activeDbContract, isUsingPassedContract, rateSheetRules])

  const activeNotes =
    (isUsingPassedContract ? rateSheetNotes : null) || activeDbContract?.notes || null
  const activeRateSheetLabel = isUsingPassedContract ? rateSheetName || null : null

  const stopSpeechPlayback = useCallback(() => {
    speechSeqRef.current += 1
    if (typeof window !== 'undefined') {
      try {
        window.speechSynthesis?.cancel()
      } catch {}
    }
    setSpeakingMessageId(null)
  }, [])

  const speakMessage = useCallback((message: QAMessage) => {
    if (!isSpeechSynthesisSupported()) {
      setVoiceNotice('Read Aloud (Speech Synthesis) is not supported in this browser.')
      return
    }
    const seq = ++speechSeqRef.current
    try {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(formatMessageForSpeech(message))
      utterance.lang = 'en-US'
      utterance.rate = 1
      utterance.onend = () => {
        if (speechSeqRef.current === seq) setSpeakingMessageId(null)
      }
      utterance.onerror = () => {
        if (speechSeqRef.current === seq) setSpeakingMessageId(null)
      }
      setSpeakingMessageId(message.id)
      window.speechSynthesis.speak(utterance)
    } catch {
      if (speechSeqRef.current === seq) setSpeakingMessageId(null)
      setVoiceNotice('Could not start Read Aloud playback in this browser.')
    }
  }, [])

  const handleClearChat = useCallback(() => {
    requestSeqRef.current += 1
    try {
      recognitionRef.current?.stop()
    } catch {}
    setListening(false)
    setInterimVoice('')
    setVoiceNotice(null)
    setAsking(false)
    setMessages([])
    setQuestion('')
    stopSpeechPlayback()
  }, [stopSpeechPlayback])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop()
      } catch {}
      if (typeof window !== 'undefined') {
        try {
          window.speechSynthesis?.cancel()
        } catch {}
      }
    }
  }, [])

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, asking])

  async function submitQuestion(rawQ: string, viaVoice = false) {
    const clean = rawQ.trim()
    if (!clean || asking || !canViewPanel) return
    if (cbaAccess.scope !== 'ALL' && !canAccessTargetContract(activeContractId)) return

    const requestId = ++requestSeqRef.current
    const userMsg: QAMessage = {
      id: `u-${++msgSeqRef.current}`,
      role: 'user',
      text: clean,
      viaVoice,
    }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setQuestion('')
    setInterimVoice('')
    setAsking(true)

    try {
      const { data: sessionData } = await sb.auth.getSession()
      const accessToken = sessionData?.session?.access_token
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`
      }

      const res = await fetch('/api/ask-contract', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question: clean,
          masterContractId: activeContractId || null,
          showId: showId || null,
          rateSheetName: activeRateSheetLabel,
          rateSheetRules: activeRules,
          rateSheetNotes: activeNotes,
          masterContractTitle: activeTitle,
          masterContractDates: {
            start: activeStartDate || null,
            end: activeEndDate || null,
          },
          rawText: cbaAccess.canBrowseAllCbas ? activeRawText || null : null,
          clauses: cbaAccess.canBrowseAllCbas ? activeClauses : [],
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (requestSeqRef.current !== requestId) return
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${++msgSeqRef.current}`,
            role: 'assistant',
            text: `Error: ${json.error || 'Could not answer contract question.'}`,
          },
        ])
        return
      }
      const replyMsg: QAMessage = {
        id: `a-${++msgSeqRef.current}`,
        role: 'assistant',
        text: String(json.answer || 'No response.'),
        citations: Array.isArray(json.citations) ? json.citations : [],
        manualOverrideNote: json.manual_override_note,
      }
      setMessages((prev) => [...prev, replyMsg])
      if (autoReadAloud && isSpeechSynthesisSupported()) {
        speakMessage(replyMsg)
      }
    } catch (err: unknown) {
      if (requestSeqRef.current !== requestId) return
      const errMessage = err instanceof Error ? err.message : ''
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${++msgSeqRef.current}`,
          role: 'assistant',
          text: `Network error: ${errMessage || 'Could not reach contract Q&A service.'}`,
        },
      ])
    } finally {
      if (requestSeqRef.current === requestId) setAsking(false)
    }
  }

  function toggleReadAloud(message: QAMessage) {
    if (speakingMessageId === message.id) {
      stopSpeechPlayback()
      return
    }
    speakMessage(message)
  }

  function toggleVoiceCapture() {
    setVoiceNotice(null)
    if (listening) {
      try {
        recognitionRef.current?.stop()
      } catch {}
      setListening(false)
      return
    }

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setSpeechUnavailable(true)
      setVoiceNotice(
        'Voice input (Web Speech API) is not supported in this browser. Use Chrome/Edge over HTTPS or localhost, or type your question below.'
      )
      return
    }

    stopSpeechPlayback()

    try {
      const rec = new Ctor()
      rec.continuous = false
      rec.interimResults = true
      rec.lang = 'en-US'

      let finalTranscript = ''
      rec.onresult = (event: SpeechRecognitionResultEventLike) => {
        let interim = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i]
          const transcript = String(result?.[0]?.transcript || '')
          if (result?.isFinal) {
            finalTranscript += transcript + ' '
          } else {
            interim += transcript
          }
        }
        setInterimVoice(interim)
        if (finalTranscript.trim()) {
          setQuestion(finalTranscript.trim())
        }
      }
      rec.onerror = (ev: SpeechRecognitionErrorEventLike) => {
        const errCode = String(ev?.error || 'unknown')
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setVoiceNotice(
            'Microphone permission was denied. Allow mic access or type your question below.'
          )
        } else if (errCode !== 'no-speech') {
          setVoiceNotice(
            `Voice capture stopped (${errCode}). You can edit or type your question below.`
          )
        }
        setListening(false)
      }
      rec.onend = () => {
        setListening(false)
        setInterimVoice('')
        const spoken = finalTranscript.trim()
        if (spoken) {
          void submitQuestion(spoken, true)
        }
      }

      recognitionRef.current = rec
      setListening(true)
      rec.start()
    } catch (e: unknown) {
      const errMessage = e instanceof Error ? e.message : ''
      setListening(false)
      setVoiceNotice(`Could not start microphone: ${errMessage || 'Unsupported environment.'}`)
    }
  }

  const ruleBadges: string[] = []
  if (activeRules && typeof activeRules === 'object') {
    if (activeRules.min_call_hours) ruleBadges.push(`Min ${String(activeRules.min_call_hours)}h`)
    if (activeRules.daily_ot_after_hours)
      ruleBadges.push(`OT >${String(activeRules.daily_ot_after_hours)}h`)
    if (activeRules.daily_dt_after_hours)
      ruleBadges.push(`DT >${String(activeRules.daily_dt_after_hours)}h`)
    if (activeRules.meal_penalty_after_hours)
      ruleBadges.push(`Meal >${String(activeRules.meal_penalty_after_hours)}h`)
    if (activeRules.turnaround_hours) ruleBadges.push(`TA ${String(activeRules.turnaround_hours)}h`)
    if (activeRules.overnight_dt_start && activeRules.overnight_dt_end) {
      ruleBadges.push(
        `Night DT ${String(activeRules.overnight_dt_start)}–${String(activeRules.overnight_dt_end)}`
      )
    }
  }

  const isDenied =
    cbaAccess.loaded &&
    (!canViewPanel || (Boolean(explicitInitialId) && !canAccessTargetContract(explicitInitialId)))

  const pad = compact ? 'p-3' : 'p-4'

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B1220] text-xs text-slate-100">
      {/* Top Action & Contract Selector Bar */}
      <div className={`shrink-0 space-y-2.5 border-b border-slate-800 bg-slate-900/80 ${pad}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-cyan-300">
            <BookOpenCheck className="h-4 w-4 shrink-0 text-cyan-400" />
            <span>Ask CBA</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={autoReadAloud}
              onClick={() => {
                const next = !autoReadAloud
                setAutoReadAloud(next)
                if (!next) stopSpeechPlayback()
              }}
              title={
                ttsSupported
                  ? autoReadAloud
                    ? 'Auto Read Aloud is ON — click to turn off'
                    : 'Turn on Auto Read Aloud for spoken answers'
                  : 'Read Aloud is not supported in this browser'
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                autoReadAloud
                  ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                  : 'border-slate-700 bg-slate-950 text-cyan-200 hover:border-cyan-400/70 hover:text-white'
              }`}
            >
              {autoReadAloud ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span>Read Aloud</span>
            </button>

            <button
              type="button"
              disabled={messages.length === 0 && !asking}
              onClick={handleClearChat}
              title="Clear conversation and start fresh"
              aria-label="Clear Chat"
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/60 px-2 py-1 text-[11px] font-bold text-rose-200 transition hover:border-rose-400 hover:bg-rose-900/80 hover:text-white disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Chat</span>
            </button>
          </div>
        </div>

        {/* Four-Tier Access Gate OR Contract Selector */}
        {isDenied ? (
          <div
            role="alert"
            className="space-y-1 rounded-lg border border-amber-500/60 bg-amber-950/50 p-3"
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
              <span>Unauthorized — Master CBA Access Restricted</span>
            </div>
            <p className="text-[11px] leading-relaxed text-amber-100/90">
              {cbaAccess.reason ||
                'Master CBA access is restricted to Admins, Committee Members, authorized Dispatchers, assigned Show Stewards, or crew when open CBA access is enabled.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 rounded-lg border border-cyan-500/50 bg-slate-950 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  htmlFor="ask-cba-contract-select"
                  className="text-[11px] font-extrabold uppercase tracking-wide text-cyan-300"
                >
                  {isSelectorLocked ? 'Governing Master CBA' : 'Choose Master CBA'}
                </label>
                {isSelectorLocked && (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    <Lock className="h-2.5 w-2.5" />
                    <span>{isLockedToInitial ? 'Locked to Show CBA' : 'Assigned Show'}</span>
                  </span>
                )}
              </div>

              {activeContractId &&
                activePdfStoragePath &&
                canAccessTargetContract(activeContractId) && (
                  <a
                    href={`/api/contracts/${activeContractId}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open stored CBA PDF (${activePdfFileName || activeTitle || 'contract.pdf'}) in new tab`}
                    className="inline-flex items-center gap-1 rounded-md border border-cyan-400/70 bg-cyan-950 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-900 hover:text-white"
                  >
                    <FileText className="h-3 w-3 text-amber-300" />
                    <span>View PDF</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
            </div>

            <select
              id="ask-cba-contract-select"
              aria-label="Master CBA Selector"
              disabled={isSelectorLocked || !cbaAccess.loaded}
              value={selectedContractId}
              onChange={(e) => {
                setManualSelectedId(e.target.value)
                handleClearChat()
              }}
              className="block w-full rounded-lg border-2 border-cyan-500/60 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white focus:border-cyan-300 focus:outline-none disabled:cursor-not-allowed disabled:opacity-90 [color-scheme:dark]"
            >
              {(!cbaAccess.loaded || (loadingContracts && visibleContracts.length === 0)) && (
                <option value={selectedContractId}>Loading Master CBAs...</option>
              )}
              {cbaAccess.loaded &&
                !loadingContracts &&
                visibleContracts.length === 0 &&
                !hasUnsavedDraft && <option value="">-- No Master CBAs available --</option>}
              {hasUnsavedDraft && (
                <option value="__draft__">
                  [Current Unsaved Draft] {masterContractTitle || 'New Master CBA'}
                </option>
              )}
              {visibleContracts.map((mc) => {
                const empLabel =
                  (mc.employer_id ? employerNames[String(mc.employer_id)] : '') ||
                  'Multi-Employer / General'
                const startLabel = mc.contract_start_date || '?'
                const endLabel = mc.contract_end_date || '?'
                return (
                  <option key={mc.id} value={mc.id}>
                    {mc.title} &mdash; {empLabel} ({startLabel} &rarr; {endLabel})
                    {mc.is_test ? ' [TEST]' : ''}
                  </option>
                )
              })}
            </select>

            {!compact && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                {activeRateSheetLabel && (
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-semibold text-slate-200">
                    Rate Sheet: {activeRateSheetLabel}
                  </span>
                )}
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-amber-300">
                  {activeClauses.length} Article{activeClauses.length === 1 ? '' : 's'}
                </span>
                {activeRawText && activeRawText.trim().length > 0 && (
                  <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-mono font-semibold text-emerald-300">
                    Full Text Indexed
                  </span>
                )}
                {ruleBadges.map((b) => (
                  <span
                    key={b}
                    className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-slate-300"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 1-Click Quick-Prompt Chips */}
        {!isDenied && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPT_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={asking || !cbaAccess.loaded}
                onClick={() => void submitQuestion(chip.question)}
                className="rounded-full border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1 text-[11px] font-bold text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-400 hover:text-slate-950 disabled:opacity-40"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Q&A Thread */}
      <div className={`min-h-0 flex-1 space-y-3 overflow-y-auto ${pad}`}>
        {messages.length === 0 && !isDenied && (
          <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask any question about {activeTitle || 'this union contract'}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Tap a quick-topic chip above, type a question below, or use the{' '}
              <strong className="text-cyan-200">Voice</strong> microphone. Answers cite exact
              Article, Section, and page references from the governing contract.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`space-y-2 rounded-lg border p-3 ${
              m.role === 'user'
                ? 'ml-8 border-cyan-500/40 bg-cyan-950/40 text-white'
                : 'mr-4 border-slate-700 bg-slate-900/90 text-slate-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide">
              <span className={m.role === 'user' ? 'text-cyan-300' : 'text-amber-300'}>
                {m.role === 'user' ? (m.viaVoice ? 'You (Voice)' : 'You') : 'Contract Answer'}
              </span>
              {m.role === 'assistant' && (
                <button
                  type="button"
                  onClick={() => toggleReadAloud(m)}
                  aria-pressed={speakingMessageId === m.id}
                  aria-label={
                    speakingMessageId === m.id ? 'Stop reading aloud' : 'Read answer aloud'
                  }
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal transition ${
                    speakingMessageId === m.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : ttsSupported
                        ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:border-cyan-400/60 hover:bg-slate-700 hover:text-cyan-200'
                        : 'border-slate-800 bg-slate-900 text-slate-500'
                  }`}
                >
                  {speakingMessageId === m.id ? (
                    <>
                      <VolumeX className="h-3 w-3 text-amber-300" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3 text-cyan-300" />
                      <span>Read Aloud</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="whitespace-pre-wrap text-xs leading-relaxed">{m.text}</div>

            {m.manualOverrideNote && (
              <div className="rounded border border-amber-500/50 bg-amber-950/50 px-2.5 py-1.5 text-[11px] text-amber-200">
                <strong>Manual Steward Entry Note:</strong> {m.manualOverrideNote}
              </div>
            )}

            {m.citations && m.citations.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                  Article &amp; Section Citations ({m.citations.length})
                </div>
                {m.citations.map((cit, idx) => (
                  <div
                    key={`${m.id}-cit-${idx}`}
                    className="space-y-0.5 rounded border border-amber-400/40 bg-amber-950/20 px-2.5 py-1.5"
                  >
                    <div className="font-bold text-amber-200">{formatClauseCitation(cit)}</div>
                    {cit.excerpt && (
                      <div className="text-[11px] italic text-slate-300">
                        &ldquo;{cit.excerpt}&rdquo;
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {asking && (
          <div className="mr-4 animate-pulse rounded-lg border border-cyan-500/40 bg-slate-900/90 p-3 font-semibold text-cyan-300">
            Searching Contract...
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Voice Status / Fallback Notice */}
      {(listening || voiceNotice || !speechSupported) && !isDenied && (
        <div
          className={`shrink-0 border-t px-4 py-2 text-[11px] ${
            listening
              ? 'border-rose-500/50 bg-rose-950/60 text-rose-200'
              : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
          }`}
        >
          {listening ? (
            <span className="animate-pulse font-bold">
              Listening via microphone...{' '}
              {interimVoice ? `"${interimVoice}"` : 'Speak your contract question now.'}
            </span>
          ) : (
            <span>
              {voiceNotice ||
                'Voice input (Web Speech API) is unavailable in this browser. Type your question below.'}
            </span>
          )}
        </div>
      )}

      {/* Composer Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitQuestion(question, false)
        }}
        className="flex shrink-0 items-center gap-2 border-t border-slate-700 bg-slate-900 px-3.5 pt-3 pb-7"
      >
        <button
          type="button"
          onClick={toggleVoiceCapture}
          disabled={asking || isDenied || !cbaAccess.loaded}
          aria-label={listening ? 'Stop voice input' : 'Speak Question'}
          aria-pressed={listening}
          title={
            speechSupported
              ? listening
                ? 'Listening... Click to stop voice capture'
                : 'Speak Question (Voice Input)'
              : 'Voice input is not supported in this browser.'
          }
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-2 px-3 text-xs font-extrabold transition ${
            listening
              ? 'border-rose-300 bg-rose-600 text-white shadow-md shadow-rose-500/40'
              : speechSupported
                ? 'border-cyan-400 bg-cyan-950 text-cyan-200 hover:bg-cyan-400 hover:text-slate-950'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600'
          } disabled:opacity-40`}
        >
          {listening ? (
            <>
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
              </span>
              <MicOff className="h-4 w-4" />
              <span>Listening...</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Voice</span>
            </>
          )}
        </button>

        <input
          type="text"
          value={question}
          disabled={isDenied || !cbaAccess.loaded}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            isDenied
              ? 'Master CBA access is restricted for your role.'
              : 'Ask a contract question or tap Voice...'
          }
          className="h-10 min-w-0 flex-1 rounded-lg border-2 border-slate-600 bg-slate-950 px-3 text-sm text-white placeholder-slate-300 focus:border-cyan-400 focus:outline-none disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={asking || !question.trim() || isDenied || !cbaAccess.loaded}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 font-extrabold text-slate-950 shadow-md shadow-cyan-500/20 hover:bg-cyan-300 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{asking ? 'Searching Contract...' : 'Ask CBA'}</span>
        </button>
      </form>
    </div>
  )
}

export default AskYourCbaPanel
