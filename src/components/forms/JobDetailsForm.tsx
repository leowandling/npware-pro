'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import {
  BookOpenCheck,
  Calendar,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  HardHat,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  Save,
  Search,
  ShieldCheck,
  StickyNote,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { ContractAssistantDrawer } from '@/components/ContractAssistantDrawer'
import { HelpBubble } from '@/components/HelpBubble'
import { VenueMapCard, type VenueMapRecord } from '@/components/VenueMapField'
import { VenueEditModal } from '@/components/VenueEditModal'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { fetchStewardSkillCrew } from '@/lib/stewardCrew'
import {
  getContractPdfHref,
  getRateSheetPdfHref,
  getShowPdfHref,
  isPdfFile,
  uploadShowPdfViaApi,
} from '@/lib/contractPdfStorage'
import { formatTimeDisplay, toLocalDateKey } from '@/lib/dispatchCandidates'
import { fetchAllCrew, fetchCrewByIds } from '@/lib/fetchCrew'
import { fetchSkillsForSkillIds } from '@/lib/fetchSkills'
import {
  filterAndSortStewards,
  formatStewardDisplayName,
  formatStewardLabel,
  isStewardQualified,
  type StewardCandidate,
} from '@/lib/stewardFilter'
import {
  applyAllHandsModeToCalls,
  isRateSheetAllHandsDefault,
  type RateEngineLevelRateRef,
  type RateEngineOverrideRef,
  type RateEnginePositionRef,
} from '@/lib/rateSheetRules'
import { useCbaAccess } from '@/lib/useCbaAccess'
import {
  filterAndSortVenues,
  formatVenueOptionLabel,
  sortVenuesAlpha,
  type VenueOption,
} from '@/lib/venueFilter'

const STEWARD_CREW_COLS = 'id, first_name, last_name, full_name, phone, sen_number, role, active'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface QuickPreviewShow {
  id: string
  project_name: string
  job_number?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  venue_id?: string | number | null
  employer_id?: string | number | null
  payroll_company_id?: string | number | null
  owner_steward_id?: string | number | null
  master_contract_id?: string | null
  rate_sheet_id?: string | number | null
  contract_id?: string | number | null
  notes?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  onsite_contact_name?: string | null
  onsite_contact_phone?: string | null
  site_logistics_notes?: string | null
  ppe_gear_notes?: string | null
  dispatch_notes?: string | null
  created_at?: string | null
}

export interface QuickPreviewCallLine {
  id: string | number
  call_start: string
  call_end?: string | null
  call_phase?: string | null
  headcount_needed?: number | null
  position_title?: string | null
  call_instructions?: string | null
}

export interface JobDetailsFormProps {
  show: QuickPreviewShow
  venue?: VenueMapRecord | null
  venueNameFallback?: string | null
  employerName?: string | null
  stewardName?: string | null
  headcount?: { conf: number; off: number; need: number } | null
  highlightCall?: QuickPreviewCallLine | null
  canEdit?: boolean
  canViewRates?: boolean
  initialEditing?: boolean
  onVenueUpdated?: (updatedVenue: VenueMapRecord) => void
  onSave?: (
    updatedShow: Partial<QuickPreviewShow> & { id: string },
    meta?: { venue?: VenueMapRecord | null }
  ) => void
  onCancel?: () => void
}

export interface ShelfShowDocument {
  id: string
  show_id: string
  file_name: string
  storage_path: string
  display_in_calendar: boolean
  display_in_dispatch?: boolean
  created_by_name: string | null
  created_at: string
  is_legacy?: boolean
}

interface BinderMasterCba {
  id: string
  title: string
  employer_id?: string | null
  contract_start_date?: string | null
  contract_end_date?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  is_test?: boolean | null
}

interface BinderRateSheet {
  id: string
  contract_name: string
  is_active?: boolean | null
  employer_id?: string | null
  parent_contract_id?: string | null
  pdf_storage_path?: string | null
  pdf_file_name?: string | null
  rules_json?: Record<string, unknown> | null
  collapse_l2_to_all_hands?: boolean | null
  all_hands_position_id?: number | null
  all_hands_level?: number | null
  notes?: string | null
}

interface PreAllHandsLaborCallSnapshot {
  id: string
  position_id: number | null
  resolved_level: number | null
  base_pay_rate: number | null
  call_instructions: string | null
}

interface BinderEmployer {
  id: string
  legal_name?: string | null
}

interface BinderDraft {
  project_name: string
  status: string
  start_date: string
  end_date: string
  venue_id: string
  employer_id: string
  owner_steward_id: string
  master_contract_id: string
  rate_sheet_id: string
  onsite_contact_name: string
  onsite_contact_phone: string
  site_logistics_notes: string
  ppe_gear_notes: string
  dispatch_notes: string
  notes: string
}

function fmtDisplayDate(d?: string | null): string {
  if (!d) return 'TBD'
  const parsed = new Date(`${String(d).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return String(d)
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function buildDraftFromShow(sh: QuickPreviewShow): BinderDraft {
  return {
    project_name: sh.project_name || '',
    status: sh.status || 'OPEN',
    start_date: sh.start_date ? String(sh.start_date).slice(0, 10) : '',
    end_date: sh.end_date ? String(sh.end_date).slice(0, 10) : '',
    venue_id: sh.venue_id ? String(sh.venue_id) : '',
    employer_id: sh.employer_id ? String(sh.employer_id) : '',
    owner_steward_id: sh.owner_steward_id ? String(sh.owner_steward_id) : '',
    master_contract_id: sh.master_contract_id ? String(sh.master_contract_id) : '',
    rate_sheet_id: sh.rate_sheet_id
      ? String(sh.rate_sheet_id)
      : sh.contract_id
        ? String(sh.contract_id)
        : '',
    onsite_contact_name: sh.onsite_contact_name || '',
    onsite_contact_phone: sh.onsite_contact_phone || '',
    site_logistics_notes: sh.site_logistics_notes || '',
    ppe_gear_notes: sh.ppe_gear_notes || '',
    dispatch_notes: sh.dispatch_notes || '',
    notes: sh.notes || '',
  }
}

function formatStewardName(st: StewardCandidate | null | undefined): string {
  return formatStewardDisplayName(st)
}

/**
 * Standalone Job Details / Show Binder form & viewer (zero fixed overlay/backdrop markup).
 * Usable inline or wrapped inside `SlideOverDrawer` (`JobQuickPreviewModal`).
 */
export function JobDetailsForm({
  show,
  venue: initialVenue,
  venueNameFallback,
  employerName: initialEmployerName,
  stewardName: initialStewardName,
  headcount,
  highlightCall,
  canEdit = true,
  canViewRates = true,
  initialEditing = false,
  onVenueUpdated,
  onSave,
  onCancel,
}: JobDetailsFormProps) {
  const cbaAccess = useCbaAccess(sb)
  const [activeTab, setActiveTab] = useState<'overview' | 'logistics' | 'documents'>('overview')
  const [isEditing, setIsEditing] = useState(initialEditing)
  const [saving, setSaving] = useState(false)
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [autoSyncBadge, setAutoSyncBadge] = useState('')
  const [venueEditOpen, setVenueEditOpen] = useState(false)
  const [venuePickerOpen, setVenuePickerOpen] = useState(false)
  const [venueSearch, setVenueSearch] = useState('')
  const [savingVenue, setSavingVenue] = useState(false)
  const [cbaDrawerOpen, setCbaDrawerOpen] = useState(false)
  const [showAllRateSheets, setShowAllRateSheets] = useState(false)

  // Document upload state (reusing /jobs/new setup inside shelf)
  const [documents, setDocuments] = useState<ShelfShowDocument[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [uploadingDocs, setUploadingDocs] = useState(false)
  const [uploadErr, setUploadErr] = useState<string | null>(null)
  const [stagedUploadFiles, setStagedUploadFiles] = useState<File[]>([])
  const [isDraggingDocs, setIsDraggingDocs] = useState(false)
  const [dispCalCheckbox, setDispCalCheckbox] = useState(false)
  const [dispDispatchCheckbox, setDispDispatchCheckbox] = useState(false)
  const docFileInputRef = useRef<HTMLInputElement | null>(null)

  const [liveShow, setLiveShow] = useState<QuickPreviewShow>(show)
  const [draft, setDraft] = useState<BinderDraft>(() => buildDraftFromShow(show))

  const [allVenues, setAllVenues] = useState<VenueOption[]>([])
  const [masterContracts, setMasterContracts] = useState<BinderMasterCba[]>([])
  const [rateSheets, setRateSheets] = useState<BinderRateSheet[]>([])
  const [allHandsMode, setAllHandsMode] = useState(false)
  const [allHandsBusy, setAllHandsBusy] = useState(false)
  const [allHandsNotice, setAllHandsNotice] = useState<string | null>(null)
  const preAllHandsSnapshotsRef = useRef<Map<string, PreAllHandsLaborCallSnapshot>>(new Map())
  const [employers, setEmployers] = useState<BinderEmployer[]>([])
  const [stewards, setStewards] = useState<StewardCandidate[]>([])
  const [stewardSkillIds, setStewardSkillIds] = useState<Set<string>>(() => new Set())
  const [showAllCrew, setShowAllCrew] = useState(false)
  const [allCrewLoaded, setAllCrewLoaded] = useState(false)
  const [loadingAllCrew, setLoadingAllCrew] = useState(false)
  const [stewardSearch, setStewardSearch] = useState('')
  const [fetchedVenue, setFetchedVenue] = useState<{
    venueId: string
    data: VenueMapRecord | null
    error: string | null
  } | null>(null)
  const [fetchedCalls, setFetchedCalls] = useState<{
    showId: string
    lines: QuickPreviewCallLine[]
    error: string | null
  } | null>(null)

  const pdfInputRef = useRef<HTMLInputElement | null>(null)
  const stewardSearchInputRef = useRef<HTMLInputElement | null>(null)
  const venueSearchInputRef = useRef<HTMLInputElement | null>(null)
  const targetShowId = String(show.id)
  const targetVenueId = liveShow.venue_id ? String(liveShow.venue_id) : ''

  const needsVenueFetch = Boolean(
    targetVenueId &&
      (!initialVenue ||
        (initialVenue.address === undefined &&
          initialVenue.dock_instructions === undefined &&
          initialVenue.parking_instructions === undefined))
  )

  useEffect(() => {
    let active = true
    ;(async () => {
      const [
        showRes,
        venRes,
        allVenuesRes,
        callRes,
        mcRes,
        rsRes,
        empRes,
        stewardSkillsRes,
        roleStewardsRes,
      ] = await Promise.all([
        sb
          .from('shows')
          .select(
            'id, project_name, job_number, status, start_date, end_date, venue_id, employer_id, payroll_company_id, owner_steward_id, master_contract_id, rate_sheet_id, contract_id, notes, pdf_storage_path, pdf_file_name, onsite_contact_name, onsite_contact_phone, site_logistics_notes, ppe_gear_notes, dispatch_notes'
          )
          .eq('id', targetShowId)
          .maybeSingle(),
        needsVenueFetch && targetVenueId
          ? sb
              .from('venues')
              .select('id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url')
              .eq('id', targetVenueId)
              .maybeSingle()
          : Promise.resolve(null),
        sb
          .from('venues')
          .select('id, venue_name, address, phone, dock_instructions, parking_instructions, calendar_color, latitude, longitude, map_url')
          .order('venue_name', { ascending: true }),
        sb
          .from('labor_calls')
          .select('id, call_start, call_end, call_phase, headcount_needed, call_instructions, archived_position_title, positions(position_title), skills(skill_name)')
          .eq('show_id', targetShowId)
          .is('cancelled_at', null)
          .order('call_start', { ascending: true })
          .limit(12),
        sb
          .from('master_contracts')
          .select('id, title, employer_id, contract_start_date, contract_end_date, pdf_storage_path, pdf_file_name, is_test')
          .order('title', { ascending: true }),
        sb
          .from('contracts')
          .select(
            'id, contract_name, is_active, employer_id, parent_contract_id, pdf_storage_path, pdf_file_name, rules_json, collapse_l2_to_all_hands, all_hands_position_id, all_hands_level, notes'
          )
          .order('contract_name', { ascending: true }),
        sb.from('employers').select('id, legal_name').order('legal_name', { ascending: true }),
        sb.from('skills').select('id, skill_name').ilike('skill_name', '%steward%'),
        sb
          .from('crew_members')
          .select(STEWARD_CREW_COLS)
          .ilike('role', '%steward%')
          .eq('active', true),
      ])
      if (!active) return

      const sortedVenueList = sortVenuesAlpha(
        ((allVenuesRes.data || []) as Array<Record<string, unknown>>)
          .filter((v) => v.id != null)
          .map((v) => ({
            id: String(v.id),
            venue_name: String(v.venue_name || 'Unnamed Venue'),
            address: v.address ? String(v.address) : null,
            phone: v.phone ? String(v.phone) : null,
            dock_instructions: v.dock_instructions ? String(v.dock_instructions) : null,
            parking_instructions: v.parking_instructions ? String(v.parking_instructions) : null,
            calendar_color: v.calendar_color ? String(v.calendar_color) : null,
            latitude: (v.latitude as number | string | null | undefined) ?? null,
            longitude: (v.longitude as number | string | null | undefined) ?? null,
            map_url: v.map_url ? String(v.map_url) : null,
          }))
      )
      setAllVenues(sortedVenueList)

      const mcList = ((mcRes.data || []) as BinderMasterCba[]).sort((a, b) =>
        String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' })
      )
      const rsList = ((rsRes.data || []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id || ''),
        contract_name: String(r.contract_name || 'Unnamed Rate Sheet'),
        is_active: r.is_active as boolean | null | undefined,
        employer_id: r.employer_id ? String(r.employer_id) : null,
        parent_contract_id: r.parent_contract_id ? String(r.parent_contract_id) : null,
        pdf_storage_path: r.pdf_storage_path ? String(r.pdf_storage_path) : null,
        pdf_file_name: r.pdf_file_name ? String(r.pdf_file_name) : null,
        rules_json:
          r.rules_json && typeof r.rules_json === 'object' && !Array.isArray(r.rules_json)
            ? (r.rules_json as Record<string, unknown>)
            : null,
        collapse_l2_to_all_hands: Boolean(r.collapse_l2_to_all_hands),
        all_hands_position_id:
          r.all_hands_position_id != null ? Number(r.all_hands_position_id) : null,
        all_hands_level: r.all_hands_level != null ? Number(r.all_hands_level) : 1,
        notes: r.notes ? String(r.notes) : null,
      }))

      setMasterContracts(mcList)
      setRateSheets(rsList)
      setEmployers((empRes.data || []) as BinderEmployer[])

      const mergedShow: QuickPreviewShow = showRes.data
        ? { ...show, ...(showRes.data as QuickPreviewShow) }
        : show

      if (showRes.data) {
        setLiveShow(mergedShow)
        const nextDraft = buildDraftFromShow(mergedShow)
        const initialSheet = nextDraft.rate_sheet_id
          ? rsList.find((r) => r.id === nextDraft.rate_sheet_id) || null
          : null
        if (!nextDraft.master_contract_id && initialSheet?.parent_contract_id) {
          nextDraft.master_contract_id = initialSheet.parent_contract_id
        }
        setDraft(nextDraft)
        setAllHandsMode(isRateSheetAllHandsDefault(initialSheet))
      }

      // Load Steward-qualified crew members via Steward skills + steward role + currently assigned steward
      const skillIds = ((stewardSkillsRes.data || []) as Array<{ id: number | string }>).map(
        (s) => s.id
      )
      const empSkillRows =
        skillIds.length > 0 ? await fetchSkillsForSkillIds(sb, skillIds) : []
      if (!active) return

      const qualifiedIds = new Set<string>(empSkillRows.map((row) => String(row.employee_id)))
      setStewardSkillIds(qualifiedIds)

      const fetchIds = new Set<string>(qualifiedIds)
      if (mergedShow.owner_steward_id) {
        fetchIds.add(String(mergedShow.owner_steward_id))
      }

      const fetchedStewardCrew =
        fetchIds.size > 0
          ? await fetchCrewByIds<StewardCandidate>(sb, Array.from(fetchIds), STEWARD_CREW_COLS)
          : []
      if (!active) return

      const byId = new Map<string, StewardCandidate>()
      for (const cm of (roleStewardsRes.data || []) as StewardCandidate[]) {
        byId.set(String(cm.id), cm)
      }
      for (const cm of fetchedStewardCrew) {
        byId.set(String(cm.id), cm)
      }
      try {
        const scOptions = await fetchStewardSkillCrew(sb)
        for (const sc of scOptions) {
          if (!byId.has(String(sc.id))) {
            byId.set(String(sc.id), {
              id: String(sc.id),
              first_name: sc.first_name,
              last_name: sc.last_name,
              full_name: `${sc.first_name} ${sc.last_name}`.trim(),
              sen_number: null,
              phone: null,
              role: 'steward',
              active: true,
            } as StewardCandidate)
            qualifiedIds.add(String(sc.id))
          }
        }
      } catch {}
      setStewards(Array.from(byId.values()))

      if (venRes && targetVenueId) {
        setFetchedVenue({
          venueId: targetVenueId,
          data: (venRes.data as VenueMapRecord | null) || null,
          error: venRes.error ? venRes.error.message : null,
        })
      }

      const rows = (callRes.data || []) as Array<{
        id: string | number
        call_start: string
        call_end?: string | null
        call_phase?: string | null
        headcount_needed?: number | null
        call_instructions?: string | null
        archived_position_title?: string | null
        positions?: { position_title?: string | null } | Array<{ position_title?: string | null }> | null
        skills?: { skill_name?: string | null } | Array<{ skill_name?: string | null }> | null
      }>
      const mapped: QuickPreviewCallLine[] = rows.map((r) => {
        const pos = Array.isArray(r.positions) ? r.positions[0] : r.positions
        const sk = Array.isArray(r.skills) ? r.skills[0] : r.skills
        return {
          id: r.id,
          call_start: r.call_start,
          call_end: r.call_end,
          call_phase: r.call_phase,
          headcount_needed: r.headcount_needed,
          call_instructions: r.call_instructions,
          position_title: pos?.position_title || r.archived_position_title || sk?.skill_name || 'Stagehand',
        }
      })
      setFetchedCalls({
        showId: targetShowId,
        lines: mapped,
        error: callRes.error ? callRes.error.message : null,
      })
    })()
    return () => {
      active = false
    }
  }, [needsVenueFetch, show, targetShowId, targetVenueId])

  const handleClose = useCallback(() => {
    setVenueEditOpen(false)
    setCbaDrawerOpen(false)
    onCancel?.()
  }, [onCancel])

  const fetchDocuments = useCallback(async () => {
    if (!targetShowId) return
    setLoadingDocs(true)
    try {
      const { data: sess } = await sb.auth.getSession()
      const token = sess?.session?.access_token
      const res = await fetch(`/api/shows/${encodeURIComponent(targetShowId)}/documents`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      const json = await res.json().catch(() => ({}))
      if (json.ok && Array.isArray(json.documents)) {
        setDocuments(json.documents as ShelfShowDocument[])
      }
    } catch {}
    setLoadingDocs(false)
  }, [targetShowId])

  useEffect(() => {
    void fetchDocuments()
  }, [fetchDocuments])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onDocsUpdated = () => {
      void fetchDocuments()
    }
    window.addEventListener('npware:show-docs-updated', onDocsUpdated)
    return () => window.removeEventListener('npware:show-docs-updated', onDocsUpdated)
  }, [fetchDocuments])

  async function handleUploadDocuments(filesToUpload?: File[]) {
    const targetFiles = filesToUpload || stagedUploadFiles
    if (targetFiles.length === 0 || !targetShowId) return
    setUploadingDocs(true)
    setUploadErr(null)
    try {
      const { data: sess } = await sb.auth.getSession()
      const token = sess?.session?.access_token
      const fd = new FormData()
      targetFiles.forEach((f) => fd.append('files', f))
      fd.append('display_in_calendar', String(dispCalCheckbox))
      fd.append('display_in_dispatch', String(dispDispatchCheckbox))

      const res = await fetch(`/api/shows/${encodeURIComponent(targetShowId)}/documents`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setUploadErr(json.error || 'Failed to upload document(s).')
      } else {
        setStagedUploadFiles([])
        if (Array.isArray(json.documents) && json.documents.length > 0) {
          const docIds = json.documents.map((d: { id: string }) => d.id).filter(Boolean)
          if (docIds.length > 0 && (dispCalCheckbox || dispDispatchCheckbox)) {
            await sb
              .from('show_documents')
              .update({
                display_in_calendar: dispCalCheckbox,
                display_in_dispatch: dispDispatchCheckbox,
              })
              .in('id', docIds)
          }
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('npware:show-docs-updated'))
        }
        appToast(`${targetFiles.length} document(s) uploaded successfully.`)
        await fetchDocuments()
      }
    } catch (e: unknown) {
      setUploadErr(e instanceof Error ? e.message : 'Upload failed.')
    } finally {
      setUploadingDocs(false)
    }
  }

  async function handleToggleDocCalendar(doc: ShelfShowDocument, nextVal: boolean) {
    try {
      const { data: sess } = await sb.auth.getSession()
      const token = sess?.session?.access_token
      const res = await fetch(`/api/shows/${encodeURIComponent(targetShowId)}/documents`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ docId: doc.id, display_in_calendar: nextVal }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.ok) {
        setDocuments((prev) =>
          prev.map((d) => (d.id === doc.id ? { ...d, display_in_calendar: nextVal } : d))
        )
        appToast(`Calendar display set to ${nextVal ? 'Yes' : 'No'}.`)
      }
    } catch {
      appToast('Failed to update calendar display.')
    }
  }

  async function handleToggleDocDispatch(doc: ShelfShowDocument, nextVal: boolean) {
    try {
      const { data: sess } = await sb.auth.getSession()
      const token = sess?.session?.access_token
      const res = await fetch(`/api/shows/${encodeURIComponent(targetShowId)}/documents`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ docId: doc.id, display_in_dispatch: nextVal }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.ok) {
        setDocuments((prev) =>
          prev.map((d) => (d.id === doc.id ? { ...d, display_in_dispatch: nextVal } : d))
        )
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('npware:show-docs-updated'))
        }
        appToast(`Show in Dispatch set to ${nextVal ? 'Yes' : 'No'}.`)
      }
    } catch {
      appToast('Failed to update dispatch display.')
    }
  }

  async function handleDeleteDoc(doc: ShelfShowDocument) {
    const ok = await appConfirm(
      `Delete "${doc.file_name}" from this show?`,
      'Delete Document',
      'Delete'
    )
    if (!ok) return
    try {
      const { data: sess } = await sb.auth.getSession()
      const token = sess?.session?.access_token
      const res = await fetch(
        `/api/shows/${encodeURIComponent(targetShowId)}/documents?docId=${encodeURIComponent(doc.id)}`,
        {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      )
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('npware:show-docs-updated'))
        }
        appToast('Document removed.')
      }
    } catch {
      appToast('Failed to delete document.')
    }
  }

  const activeVenueId = isEditing || venuePickerOpen ? draft.venue_id : targetVenueId

  const filteredVenues = useMemo(
    () => filterAndSortVenues(allVenues, venueSearch),
    [allVenues, venueSearch]
  )

  const selectedVenueOption = useMemo(
    () => (activeVenueId ? allVenues.find((v) => v.id === activeVenueId) || null : null),
    [allVenues, activeVenueId]
  )

  const resolvedVenue: VenueMapRecord | null = useMemo(() => {
    if (!activeVenueId) return null
    if (selectedVenueOption) return selectedVenueOption
    if (fetchedVenue && fetchedVenue.venueId === activeVenueId && fetchedVenue.data) {
      return fetchedVenue.data
    }
    if (initialVenue && (!initialVenue.id || String(initialVenue.id) === activeVenueId)) {
      return initialVenue
    }
    return null
  }, [activeVenueId, selectedVenueOption, fetchedVenue, initialVenue])

  const venueError =
    fetchedVenue && fetchedVenue.venueId === targetVenueId ? fetchedVenue.error : null
  const callLines =
    fetchedCalls && fetchedCalls.showId === targetShowId ? fetchedCalls.lines : []
  const callsError =
    fetchedCalls && fetchedCalls.showId === targetShowId ? fetchedCalls.error : null

  const activeRateSheetId = isEditing
    ? draft.rate_sheet_id
    : String(liveShow.rate_sheet_id || liveShow.contract_id || '')
  const activeRateSheet = useMemo(
    () => rateSheets.find((r) => r.id === activeRateSheetId) || null,
    [rateSheets, activeRateSheetId]
  )

  const activeMasterCbaId = isEditing
    ? draft.master_contract_id || activeRateSheet?.parent_contract_id || ''
    : String(liveShow.master_contract_id || activeRateSheet?.parent_contract_id || '')
  const activeMasterCba = useMemo(
    () => masterContracts.find((mc) => mc.id === activeMasterCbaId) || null,
    [masterContracts, activeMasterCbaId]
  )
  const canShowMasterCbaSection = !cbaAccess.loaded || cbaAccess.canViewAnyCba
  const canAskShowCba =
    cbaAccess.loaded &&
    cbaAccess.canViewAnyCba &&
    (cbaAccess.canBrowseAllCbas ||
      (Boolean(activeMasterCbaId) && cbaAccess.canAccessContract(activeMasterCbaId)))

  const activeEmployerId = isEditing
    ? draft.employer_id
    : liveShow.employer_id
      ? String(liveShow.employer_id)
      : ''
  const resolvedEmployerName =
    employers.find((e) => String(e.id) === activeEmployerId)?.legal_name ||
    initialEmployerName ||
    'Employer TBD'

  const activeStewardId = isEditing
    ? draft.owner_steward_id
    : liveShow.owner_steward_id
      ? String(liveShow.owner_steward_id)
      : ''
  const resolvedStewardName =
    formatStewardName(stewards.find((s) => String(s.id) === activeStewardId)) ||
    initialStewardName ||
    'Unassigned'

  const filteredStewards = useMemo(
    () =>
      filterAndSortStewards({
        crew: stewards,
        stewardSkillEmployeeIds: stewardSkillIds,
        showAllCrew,
        searchQuery: stewardSearch,
        currentStewardId: draft.owner_steward_id,
      }),
    [stewards, stewardSkillIds, showAllCrew, stewardSearch, draft.owner_steward_id]
  )

  async function handleToggleShowAllCrew(nextChecked: boolean) {
    setShowAllCrew(nextChecked)
    if (nextChecked && !allCrewLoaded && !loadingAllCrew) {
      setLoadingAllCrew(true)
      try {
        const fullRoster = await fetchAllCrew<StewardCandidate>(sb, STEWARD_CREW_COLS)
        setStewards((prev) => {
          const byId = new Map(prev.map((c) => [String(c.id), c]))
          for (const cm of fullRoster) {
            byId.set(String(cm.id), cm)
          }
          return Array.from(byId.values())
        })
        setAllCrewLoaded(true)
      } finally {
        setLoadingAllCrew(false)
      }
    }
  }

  const visibleMasterCbas = useMemo(() => {
    const nonTest = masterContracts.filter((mc) => !mc.is_test || mc.id === draft.master_contract_id)
    if (!draft.employer_id) return nonTest
    const empMatches = nonTest.filter(
      (mc) =>
        !mc.employer_id ||
        String(mc.employer_id) === String(draft.employer_id) ||
        mc.id === draft.master_contract_id
    )
    return empMatches.length > 0 ? empMatches : nonTest
  }, [masterContracts, draft.employer_id, draft.master_contract_id])

  const filteredRateSheets = useMemo(() => {
    if (showAllRateSheets) return rateSheets
    const filtered = rateSheets.filter((rs) => {
      if (rs.id === draft.rate_sheet_id) return true
      if (rs.is_active === false) return false
      if (draft.employer_id && rs.employer_id && String(rs.employer_id) !== String(draft.employer_id)) {
        return false
      }
      if (
        draft.master_contract_id &&
        rs.parent_contract_id &&
        String(rs.parent_contract_id) !== String(draft.master_contract_id)
      ) {
        return false
      }
      return true
    })
    if (filtered.length === 0 && rateSheets.length > 0) {
      return rateSheets.filter((rs) => rs.is_active !== false || rs.id === draft.rate_sheet_id)
    }
    return filtered
  }, [rateSheets, draft.rate_sheet_id, draft.employer_id, draft.master_contract_id, showAllRateSheets])

  function handleEmployerChange(nextEmpId: string) {
    const todayIso = new Date().toISOString().slice(0, 10)
    let nextCbaId = draft.master_contract_id
    let nextNote = ''
    if (nextEmpId) {
      const empCbas = masterContracts.filter(
        (mc) => !mc.is_test && mc.employer_id && String(mc.employer_id) === String(nextEmpId)
      )
      const activeEmpCbas = empCbas.filter(
        (mc) => !mc.contract_end_date || mc.contract_end_date >= todayIso
      )
      const candidates = activeEmpCbas.length > 0 ? activeEmpCbas : empCbas
      const stillValidCba = masterContracts.some(
        (mc) =>
          mc.id === draft.master_contract_id &&
          (!mc.employer_id || String(mc.employer_id) === String(nextEmpId))
      )
      if (candidates.length === 1) {
        nextCbaId = candidates[0].id
        nextNote = 'Auto-matched to Employer'
      } else if (!stillValidCba) {
        nextCbaId = ''
      }
    }

    const matchingSheets = rateSheets.filter((rs) => {
      if (rs.is_active === false) return false
      if (nextEmpId && rs.employer_id && String(rs.employer_id) !== String(nextEmpId)) return false
      if (nextCbaId && rs.parent_contract_id && String(rs.parent_contract_id) !== String(nextCbaId)) {
        return false
      }
      return true
    })
    let nextSheetId = draft.rate_sheet_id
    if (!matchingSheets.some((rs) => rs.id === nextSheetId)) {
      nextSheetId = matchingSheets.length === 1 ? matchingSheets[0].id : ''
    }
    if (!nextCbaId && nextSheetId) {
      const matchedSheet = rateSheets.find((rs) => rs.id === nextSheetId)
      if (matchedSheet?.parent_contract_id) {
        nextCbaId = matchedSheet.parent_contract_id
        nextNote = 'Auto-linked from Rate Sheet'
      }
    }

    setAutoSyncBadge(nextNote)
    setDraft((prev) => ({
      ...prev,
      employer_id: nextEmpId,
      master_contract_id: nextCbaId,
      rate_sheet_id: nextSheetId,
    }))
  }

  function handleMasterCbaChange(nextCbaId: string) {
    setAutoSyncBadge('')
    const matchingSheets = rateSheets.filter((rs) => {
      if (rs.is_active === false) return false
      if (draft.employer_id && rs.employer_id && String(rs.employer_id) !== String(draft.employer_id)) {
        return false
      }
      if (nextCbaId && rs.parent_contract_id && String(rs.parent_contract_id) !== String(nextCbaId)) {
        return false
      }
      return true
    })
    const linkedOnly = nextCbaId
      ? matchingSheets.filter((rs) => rs.parent_contract_id === nextCbaId)
      : []
    let nextSheetId = draft.rate_sheet_id
    if (!matchingSheets.some((rs) => rs.id === nextSheetId)) {
      nextSheetId = linkedOnly.length === 1 ? linkedOnly[0].id : ''
    } else if (!nextSheetId && linkedOnly.length === 1) {
      nextSheetId = linkedOnly[0].id
    }
    setDraft((prev) => ({
      ...prev,
      master_contract_id: nextCbaId,
      rate_sheet_id: nextSheetId,
    }))
  }

  function handleRateSheetChange(nextSheetId: string) {
    const found = rateSheets.find((rs) => rs.id === nextSheetId) || null
    let nextCbaId = draft.master_contract_id
    if (found?.parent_contract_id) {
      nextCbaId = found.parent_contract_id
      setAutoSyncBadge('Auto-linked from Rate Sheet')
    }
    const defaultAllHands = isRateSheetAllHandsDefault(found)
    setAllHandsMode(defaultAllHands)
    setAllHandsNotice(
      defaultAllHands
        ? 'Rate Sheet defaults to All-Hands — toggle to convert standard calls to the unified Level 1 rate.'
        : null
    )
    setDraft((prev) => ({
      ...prev,
      rate_sheet_id: nextSheetId,
      master_contract_id: nextCbaId,
    }))
  }

  async function refreshPreviewCalls() {
    const { data: refreshedCalls, error: refreshErr } = await sb
      .from('labor_calls')
      .select(
        'id, call_start, call_end, call_phase, headcount_needed, call_instructions, archived_position_title, positions(position_title), skills(skill_name)'
      )
      .eq('show_id', liveShow.id)
      .is('cancelled_at', null)
      .order('call_start', { ascending: true })
      .limit(12)
    if (refreshErr || !refreshedCalls) return
    const rows = refreshedCalls as Array<{
      id: string | number
      call_start: string
      call_end?: string | null
      call_phase?: string | null
      headcount_needed?: number | null
      call_instructions?: string | null
      archived_position_title?: string | null
      positions?: { position_title?: string | null } | Array<{ position_title?: string | null }> | null
      skills?: { skill_name?: string | null } | Array<{ skill_name?: string | null }> | null
    }>
    setFetchedCalls({
      showId: targetShowId,
      lines: rows.map((r) => {
        const pos = Array.isArray(r.positions) ? r.positions[0] : r.positions
        const sk = Array.isArray(r.skills) ? r.skills[0] : r.skills
        return {
          id: r.id,
          call_start: r.call_start,
          call_end: r.call_end,
          call_phase: r.call_phase,
          headcount_needed: r.headcount_needed,
          call_instructions: r.call_instructions,
          position_title:
            pos?.position_title || r.archived_position_title || sk?.skill_name || 'Stagehand',
        }
      }),
      error: null,
    })
  }

  async function handleToggleAllHandsForShow(nextOn: boolean) {
    const targetSheetId = isEditing
      ? draft.rate_sheet_id
      : String(liveShow.rate_sheet_id || liveShow.contract_id || '')
    const targetSheet = rateSheets.find((rs) => rs.id === targetSheetId) || null
    if (!targetSheet) {
      setSaveErr('Select a Rate Sheet first before converting calls to All-Hands.')
      return
    }

    setSaveErr(null)
    setAllHandsMode(nextOn)
    setAllHandsBusy(true)

    try {
      const [callsRes, posRes, lrRes, ovrRes] = await Promise.all([
        sb
          .from('labor_calls')
          .select('id, position_id, resolved_level, base_pay_rate, call_instructions, archived_position_title')
          .eq('show_id', liveShow.id)
          .is('cancelled_at', null),
        sb.from('positions').select('id, position_title, level_number'),
        sb
          .from('contract_level_rates')
          .select('contract_id, level_number, base_pay_rate, show_call_rate')
          .eq('contract_id', targetSheet.id),
        sb
          .from('rate_sheet_position_overrides')
          .select('rate_sheet_id, position_id, override_level, override_hourly_rate')
          .eq('rate_sheet_id', targetSheet.id),
      ])

      if (callsRes.error) {
        setSaveErr(`Could not load job calls: ${callsRes.error.message}`)
        setAllHandsBusy(false)
        return
      }

      const rawCalls = (callsRes.data || []) as Array<{
        id: string
        position_id: number | null
        resolved_level: number | null
        base_pay_rate: number | null
        call_instructions: string | null
        archived_position_title: string | null
      }>

      if (!nextOn) {
        const snapshots = preAllHandsSnapshotsRef.current
        if (snapshots.size > 0) {
          let restoredCount = 0
          for (const snap of snapshots.values()) {
            const { error: restErr } = await sb
              .from('labor_calls')
              .update({
                position_id: snap.position_id,
                resolved_level: snap.resolved_level,
                base_pay_rate: snap.base_pay_rate,
                call_instructions: snap.call_instructions,
              })
              .eq('id', snap.id)
            if (!restErr) restoredCount += 1
          }
          preAllHandsSnapshotsRef.current = new Map()
          await refreshPreviewCalls()
          setAllHandsNotice(
            restoredCount > 0
              ? `All-Hands OFF: restored ${restoredCount} call${restoredCount === 1 ? '' : 's'} to original positions.`
              : 'All-Hands OFF.'
          )
          appToast(`Restored ${restoredCount} call${restoredCount === 1 ? '' : 's'} from All-Hands`)
        } else {
          setAllHandsNotice('All-Hands OFF.')
        }
        setAllHandsBusy(false)
        return
      }

      const posList = (posRes.data || []) as RateEnginePositionRef[]
      const lrList = (lrRes.data || []) as RateEngineLevelRateRef[]
      const ovrList = (ovrRes.data || []) as RateEngineOverrideRef[]

      const convertible = rawCalls.map((lc) => ({
        id: lc.id,
        position_id: lc.position_id != null ? String(lc.position_id) : '',
        role_name: lc.archived_position_title || undefined,
        level_override: lc.resolved_level ?? null,
        notes: lc.call_instructions || '',
      }))

      const result = applyAllHandsModeToCalls({
        calls: convertible,
        enabled: true,
        positions: posList,
        overrides: ovrList,
        levelRates: lrList,
        rateSheetId: targetSheet.id,
        allHandsPositionId: targetSheet.all_hands_position_id,
        allHandsLevel: targetSheet.all_hands_level ?? 1,
      })

      let updatedDbCount = 0
      for (let i = 0; i < rawCalls.length; i += 1) {
        const orig = rawCalls[i]
        const nextRow = result.calls[i]
        if (nextRow._preAllHandsPositionId === undefined) continue

        if (!preAllHandsSnapshotsRef.current.has(orig.id)) {
          preAllHandsSnapshotsRef.current.set(orig.id, {
            id: orig.id,
            position_id: orig.position_id,
            resolved_level: orig.resolved_level,
            base_pay_rate: orig.base_pay_rate,
            call_instructions: orig.call_instructions,
          })
        }

        const nextPosNum = nextRow.position_id ? Number(nextRow.position_id) : orig.position_id
        const { error: updErr } = await sb
          .from('labor_calls')
          .update({
            position_id: nextPosNum,
            resolved_level: result.unifiedLevel,
            base_pay_rate: result.unifiedHourlyRate > 0 ? result.unifiedHourlyRate : orig.base_pay_rate,
            call_instructions: nextRow.notes || orig.call_instructions,
          })
          .eq('id', orig.id)
        if (!updErr) updatedDbCount += 1
      }

      await refreshPreviewCalls()

      const rateBit =
        result.unifiedHourlyRate > 0 ? ` · $${result.unifiedHourlyRate.toFixed(2)}/hr` : ''
      const excBit =
        result.preservedExceptionCount > 0
          ? ` · ${result.preservedExceptionCount} Steward/Head Rigger exception${result.preservedExceptionCount === 1 ? '' : 's'} preserved`
          : ''
      const summaryMsg =
        updatedDbCount > 0
          ? `All-Hands Active: converted ${updatedDbCount} standard call${updatedDbCount === 1 ? '' : 's'} to ${result.basePositionTitle} (L${result.unifiedLevel}${rateBit})${excBit}.`
          : `All-Hands Active (${result.basePositionTitle} · L${result.unifiedLevel}${rateBit})${excBit}.`
      setAllHandsNotice(summaryMsg)
      appToast(summaryMsg)
    } finally {
      setAllHandsBusy(false)
    }
  }

  async function handleUploadCallSheetPdf(file: File) {
    if (!isPdfFile(file)) {
      setSaveErr('Only PDF files (.pdf) can be uploaded as a Call Sheet PDF.')
      return
    }
    setSaveErr(null)
    setUploadingPdf(true)
    const up = await uploadShowPdfViaApi(sb, liveShow.id, file)
    setUploadingPdf(false)
    if (up.error || !up.path) {
      setSaveErr(up.error || 'Call Sheet PDF upload failed.')
      return
    }
    const patch = {
      id: liveShow.id,
      pdf_storage_path: up.path,
      pdf_file_name: up.fileName,
    }
    setLiveShow((prev) => ({ ...prev, ...patch }))
    onSave?.(patch)
    appToast(`Attached Call Sheet PDF "${up.fileName}"`)
  }

  async function handleSaveInlineVenue() {
    setSaveErr(null)
    setSavingVenue(true)
    const nextVenueId = draft.venue_id || null
    const { error } = await sb
      .from('shows')
      .update({ venue_id: nextVenueId })
      .eq('id', liveShow.id)
    setSavingVenue(false)
    if (error) {
      setSaveErr(`Venue update failed: ${error.message}`)
      return
    }
    const chosenVenue = nextVenueId
      ? allVenues.find((v) => v.id === nextVenueId) || null
      : null
    const patch: Partial<QuickPreviewShow> & { id: string } = {
      id: liveShow.id,
      venue_id: nextVenueId,
    }
    setLiveShow((prev) => ({ ...prev, venue_id: nextVenueId }))
    setFetchedVenue(
      nextVenueId && chosenVenue
        ? { venueId: nextVenueId, data: chosenVenue, error: null }
        : null
    )
    setVenuePickerOpen(false)
    setVenueSearch('')
    onSave?.(patch, { venue: chosenVenue })
    if (chosenVenue) onVenueUpdated?.(chosenVenue)
    appToast(chosenVenue ? `Updated venue to "${chosenVenue.venue_name}"` : 'Cleared show venue')
  }

  async function handleSaveChanges() {
    if (!draft.project_name.trim()) {
      setSaveErr('Show / Event Name is required.')
      return
    }
    setSaveErr(null)
    setSaving(true)
    const resolvedSheet = rateSheets.find((rs) => rs.id === draft.rate_sheet_id)
    const finalMasterCbaId = draft.master_contract_id || resolvedSheet?.parent_contract_id || null
    const nextVenueId = draft.venue_id || null
    const payload = {
      project_name: draft.project_name.trim(),
      status: draft.status || 'OPEN',
      start_date: draft.start_date || undefined,
      end_date: draft.end_date || draft.start_date || undefined,
      venue_id: nextVenueId,
      employer_id: draft.employer_id || null,
      owner_steward_id: draft.owner_steward_id || null,
      master_contract_id: finalMasterCbaId,
      rate_sheet_id: draft.rate_sheet_id || null,
      contract_id: draft.rate_sheet_id || null,
      onsite_contact_name: draft.onsite_contact_name.trim() || null,
      onsite_contact_phone: draft.onsite_contact_phone.trim() || null,
      site_logistics_notes: draft.site_logistics_notes.trim() || null,
      ppe_gear_notes: draft.ppe_gear_notes.trim() || null,
      dispatch_notes: draft.dispatch_notes.trim() || null,
      notes: draft.notes.trim() || null,
    }

    const { error } = await sb.from('shows').update(payload).eq('id', liveShow.id)
    setSaving(false)
    if (error) {
      setSaveErr(`Save failed: ${error.message}`)
      return
    }

    const chosenVenue = nextVenueId
      ? allVenues.find((v) => v.id === nextVenueId) || null
      : null
    const updatedPatch: Partial<QuickPreviewShow> & { id: string } = {
      id: liveShow.id,
      ...payload,
    }
    setLiveShow((prev) => ({ ...prev, ...updatedPatch }))
    if (nextVenueId && chosenVenue) {
      setFetchedVenue({ venueId: nextVenueId, data: chosenVenue, error: null })
    } else if (!nextVenueId) {
      setFetchedVenue(null)
    }
    setDraft((prev) => ({
      ...prev,
      master_contract_id: finalMasterCbaId || '',
    }))
    setIsEditing(false)
    setVenuePickerOpen(false)
    setVenueSearch('')
    setAutoSyncBadge('')
    onSave?.(updatedPatch, { venue: chosenVenue })
    if (chosenVenue) onVenueUpdated?.(chosenVenue)
    appToast('Saved show binder details!')
  }

  function renderDocumentsSection() {
    return (
      <div className="space-y-3">
        {/* Drag & Drop Upload Zone (Reusing /jobs/new design) */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDraggingDocs(true)
          }}
          onDragLeave={() => setIsDraggingDocs(false)}
          onDrop={(e) => {
            e.preventDefault()
            setIsDraggingDocs(false)
            const files = Array.from(e.dataTransfer.files || [])
            if (files.length > 0) {
              setStagedUploadFiles((prev) => [...prev, ...files])
            }
          }}
          className={`space-y-2 rounded-lg border-2 border-dashed p-3 transition ${
            isDraggingDocs
              ? 'border-cyan-400 bg-cyan-950/40'
              : 'border-slate-700 bg-slate-900/80 hover:border-slate-600'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-cyan-300 text-xs">
              Drag &amp; Drop Documents (PDF, CSV, TXT, DOCX, Images) or Browse
            </span>
            {stagedUploadFiles.length > 0 && (
              <span className="rounded bg-cyan-950 border border-cyan-500/40 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                {stagedUploadFiles.length} file{stagedUploadFiles.length === 1 ? '' : 's'} ready
              </span>
            )}
          </div>

          {/* Staged files chips */}
          {stagedUploadFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {stagedUploadFiles.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-xs text-white"
                >
                  <FileText className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate max-w-[200px]">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setStagedUploadFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-400 hover:text-rose-300 text-[11px] font-bold ml-1"
                    title="Remove staged file"
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Upload Controls & Visibility Checkboxes */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={docFileInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files || [])
                  e.target.value = ''
                  if (files.length > 0) {
                    setStagedUploadFiles((prev) => [...prev, ...files])
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => docFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                <span>Browse Files...</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-300">
                <input
                  type="checkbox"
                  checked={dispCalCheckbox}
                  onChange={(e) => setDispCalCheckbox(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Show in Calendar</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-300">
                <input
                  type="checkbox"
                  checked={dispDispatchCheckbox}
                  onChange={(e) => setDispDispatchCheckbox(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Show in Dispatch</span>
              </label>
            </div>

            {stagedUploadFiles.length > 0 && (
              <button
                type="button"
                disabled={uploadingDocs}
                onClick={() => void handleUploadDocuments()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-cyan-300 shadow disabled:opacity-50"
              >
                {uploadingDocs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{uploadingDocs ? 'Uploading...' : `Upload (${stagedUploadFiles.length})`}</span>
              </button>
            )}
          </div>
        </div>

        {uploadErr && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-2 text-xs text-rose-300">
            {uploadErr}
          </div>
        )}

        {/* Attached Documents List */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-bold text-white text-xs flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-cyan-400" />
              <span>Attached Show Documents ({documents.length})</span>
            </span>
            {loadingDocs && <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />}
          </div>

          {documents.length === 0 ? (
            <div className="py-4 text-center text-slate-500 text-xs italic">
              No documents attached yet. Drop files above or click Browse to upload call sheets, maps, or rider documents.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-2 hover:border-slate-700 transition"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
                    <div className="flex items-center gap-2 min-w-0 max-w-full">
                      <FileText className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      <span className="font-bold text-cyan-200 text-xs truncate max-w-[240px]" title={doc.file_name}>
                        {doc.file_name}
                      </span>
                      {doc.is_legacy && (
                        <span className="rounded bg-cyan-950 border border-cyan-500/40 px-1 py-0.2 font-mono text-[9px] font-bold text-cyan-300">
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {doc.created_at ? new Date(doc.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : ''}
                      {doc.created_by_name ? ` • ${doc.created_by_name}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={doc.display_in_calendar === true}
                          onChange={(e) => void handleToggleDocCalendar(doc, e.target.checked)}
                          className="accent-cyan-400"
                        />
                        <span>Show in Calendar</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={doc.display_in_dispatch === true}
                          onChange={(e) => void handleToggleDocDispatch(doc, e.target.checked)}
                          className="accent-cyan-400"
                        />
                        <span>Show in Dispatch</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <a
                        href={`/api/shows/${encodeURIComponent(targetShowId)}/documents/${encodeURIComponent(doc.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>View</span>
                      </a>
                      <a
                        href={`/api/shows/${encodeURIComponent(targetShowId)}/documents/${encodeURIComponent(doc.id)}?download=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={doc.file_name}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-700"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(doc)}
                        className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-950/40 px-2 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-900/60"
                        title="Delete document"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  const hasLogisticsData = Boolean(
    liveShow.pdf_storage_path ||
      liveShow.onsite_contact_name ||
      liveShow.onsite_contact_phone ||
      liveShow.site_logistics_notes ||
      liveShow.ppe_gear_notes ||
      liveShow.dispatch_notes
  )

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#0B1220] text-xs text-white">
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null
          e.target.value = ''
          if (f) void handleUploadCallSheetPdf(f)
        }}
      />

      {/* Pinned Header */}
      <div
        style={{ flexShrink: 0, position: 'relative', zIndex: 20 }}
        className="flex items-start justify-between gap-2.5 border-b border-slate-800 bg-[#0B1220] px-4 py-3"
      >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 font-sans text-[10px] font-extrabold uppercase tracking-wide text-cyan-200">
                  Job Details
                </span>
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-300">
                  Job #{liveShow.job_number || 'TBD'}
                </span>
                {isEditing ? (
                  <select
                    aria-label="Show status"
                    value={draft.status}
                    onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                    className="rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-200 [color-scheme:dark]"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="active">ACTIVE</option>
                    <option value="draft">DRAFT</option>
                    <option value="closed">CLOSED</option>
                  </select>
                ) : (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 uppercase text-slate-300">
                    {liveShow.status || 'OPEN'}
                  </span>
                )}
                {headcount && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-bold ${
                      headcount.need > 0 && headcount.conf >= headcount.need
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-cyan-500/20 text-cyan-200'
                    }`}
                  >
                    {headcount.conf} Conf / {headcount.off} Off / {headcount.need} Need
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {isEditing ? (
                  <input
                    aria-label="Show Name"
                    value={draft.project_name}
                    onChange={(e) => setDraft((p) => ({ ...p, project_name: e.target.value }))}
                    className="w-full max-w-sm rounded border border-cyan-500/70 bg-slate-900 px-2.5 py-1 text-sm font-bold text-white focus:border-cyan-300 focus:outline-none"
                  />
                ) : (
                  <h2 className="truncate text-base font-bold text-white">{liveShow.project_name}</h2>
                )}
                {!isEditing && liveShow.pdf_storage_path && (
                  <a
                    href={getShowPdfHref(liveShow.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open stored Call Sheet PDF (${liveShow.pdf_file_name || 'call-sheet.pdf'}) in new tab`}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-950/70 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900/70 hover:underline"
                  >
                    <FileText className="h-3 w-3" />
                    <span>{liveShow.pdf_file_name || 'Call Sheet PDF'}</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isEditing ? (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setDraft(buildDraftFromShow(liveShow))
                      setSaveErr(null)
                      setAutoSyncBadge('')
                      setVenuePickerOpen(false)
                      setVenueSearch('')
                      setIsEditing(false)
                    }}
                    className="rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveChanges()}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 shadow hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </>
              ) : canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    setSaveErr(null)
                    setIsEditing(true)
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-cyan-400/70 bg-cyan-950 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-400 hover:text-slate-950"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Details</span>
                </button>
              ) : null}
              {onCancel && (
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close panel"
                  className="shrink-0 rounded-md border border-slate-600 bg-slate-800 p-1.5 text-white transition hover:border-rose-400 hover:bg-rose-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Slim Tab Bar */}
          <div
            style={{ flexShrink: 0 }}
            role="tablist"
            aria-label="Show Binder Sections"
            className="flex items-center gap-1 border-b border-slate-800 bg-slate-950/80 px-4 pt-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              onClick={() => setActiveTab('overview')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition ${
                activeTab === 'overview'
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Overview &amp; Agreements</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'logistics'}
              onClick={() => setActiveTab('logistics')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition ${
                activeTab === 'logistics'
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <HardHat className="h-3.5 w-3.5" />
              <span>Site Logistics &amp; Notes</span>
              {hasLogisticsData && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'documents'}
              onClick={() => setActiveTab('documents')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition ${
                activeTab === 'documents'
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Files &amp; Documents</span>
              {documents.length > 0 && (
                <span className="rounded-full bg-cyan-950 border border-cyan-500/40 px-1.5 py-0.2 font-mono text-[10px] font-bold text-cyan-200">
                  {documents.length}
                </span>
              )}
            </button>
          </div>

          {/* Scrollable Body */}
          <div
            style={{ flex: 1, overflowY: 'auto', minHeight: 0, position: 'relative', zIndex: 0 }}
            className="space-y-3 p-4"
          >
            {saveErr && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/60 bg-rose-950/75 px-3 py-2 text-[11px] font-semibold text-rose-100"
              >
                {saveErr}
              </div>
            )}

            {activeTab === 'overview' ? (
              <>
                {/* Key Metadata Grid: Dates, Employer, Job Steward */}
                <div className={`grid grid-cols-1 gap-2 ${isEditing ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                      <Calendar className="h-3 w-3 text-cyan-400" />
                      Dates
                    </div>
                    {isEditing ? (
                      <div className="mt-1.5 space-y-1">
                        <input
                          type="date"
                          aria-label="Start Date"
                          value={draft.start_date}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              start_date: e.target.value,
                              end_date: !p.end_date || p.end_date < e.target.value ? e.target.value : p.end_date,
                            }))
                          }
                          className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-white [color-scheme:dark]"
                        />
                        <input
                          type="date"
                          aria-label="End Date"
                          min={draft.start_date}
                          value={draft.end_date}
                          onChange={(e) => setDraft((p) => ({ ...p, end_date: e.target.value }))}
                          className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-white [color-scheme:dark]"
                        />
                      </div>
                    ) : (
                      <div className="mt-1 font-semibold text-white">
                        {fmtDisplayDate(liveShow.start_date)}
                        {liveShow.end_date && liveShow.end_date !== liveShow.start_date
                          ? ` – ${fmtDisplayDate(liveShow.end_date)}`
                          : ''}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                      <Users className="h-3 w-3 text-amber-400" />
                      Employer
                    </div>
                    {isEditing ? (
                      <select
                        aria-label="Employer"
                        value={draft.employer_id}
                        onChange={(e) => handleEmployerChange(e.target.value)}
                        className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-cyan-100 [color-scheme:dark]"
                      >
                        <option value="">-- Select Employer --</option>
                        {employers.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.legal_name || 'Unnamed Employer'}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="mt-1 truncate font-semibold text-cyan-200">
                        {resolvedEmployerName}
                      </div>
                    )}
                  </div>

                  <div
                    className={`rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 ${
                      isEditing ? 'sm:col-span-2 space-y-2 border-emerald-500/40' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Job Steward</span>
                        {isEditing && (
                          <span className="rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-bold normal-case text-emerald-300">
                            {showAllCrew ? 'All Crew' : 'Stewards'} ({filteredStewards.length})
                          </span>
                        )}
                        <HelpBubble
                          title="Job Steward Assignment"
                          align="left"
                          text="Filtered to Steward-qualified members sorted A–Z. Type above to search by name or phone."
                        />
                      </div>
                      {isEditing ? (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <input
                            type="checkbox"
                            checked={showAllCrew}
                            onChange={(e) => void handleToggleShowAllCrew(e.target.checked)}
                            className="accent-cyan-400"
                          />
                          <span>Show all crew</span>
                          {loadingAllCrew && (
                            <Loader2 className="h-3 w-3 animate-spin text-cyan-300" />
                          )}
                        </label>
                      ) : canEdit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSaveErr(null)
                            setIsEditing(true)
                            setTimeout(() => stewardSearchInputRef.current?.focus(), 40)
                          }}
                          className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 hover:underline"
                        >
                          Change
                        </button>
                      ) : null}
                    </div>
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <div className="relative">
                          <input
                            ref={stewardSearchInputRef}
                            type="text"
                            value={stewardSearch}
                            onChange={(e) => setStewardSearch(e.target.value)}
                            placeholder="Search stewards by name, phone, or member #..."
                            aria-label="Search stewards by name, phone, or member number"
                            className={`w-full rounded border border-slate-700 bg-slate-950 py-1.5 pl-3.5 ${stewardSearch.trim().length > 0 ? 'pr-14' : 'pr-10'} text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
                          />
                          <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                            {stewardSearch.trim().length > 0 && (
                              <button
                                type="button"
                                onClick={() => setStewardSearch('')}
                                aria-label="Clear steward search"
                                title="Clear search"
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
                          </div>
                        </div>
                        <select
                          aria-label="Job Steward"
                          value={draft.owner_steward_id}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, owner_steward_id: e.target.value }))
                          }
                          className="w-full rounded border border-emerald-500/50 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                        >
                          <option value="">-- Unassigned --</option>
                          {draft.owner_steward_id &&
                            !filteredStewards.some((st) => String(st.id) === String(draft.owner_steward_id)) && (
                              <option value={draft.owner_steward_id}>
                                {resolvedStewardName || `Current Steward (${draft.owner_steward_id})`}
                              </option>
                            )}
                          {filteredStewards.length === 0 ? (
                            <option value="__no_match__" disabled>
                              No matching {showAllCrew ? 'crew members' : 'stewards'} for &ldquo;
                              {stewardSearch.trim()}&rdquo;
                            </option>
                          ) : (
                            filteredStewards.map((st) => {
                              const label = formatStewardLabel(st) || st.id
                              const metaParts = [
                                st.sen_number != null ? `#${st.sen_number}` : '',
                                st.phone || '',
                                !showAllCrew && !isStewardQualified(st, stewardSkillIds)
                                  ? '(Current Acting Steward)'
                                  : '',
                              ].filter(Boolean)
                              return (
                                <option key={st.id} value={st.id}>
                                  {label}
                                  {metaParts.length > 0 ? ` — ${metaParts.join(' • ')}` : ''}
                                </option>
                              )
                            })
                          )}
                        </select>
                      </div>
                    ) : (
                      <div className="mt-1 truncate font-semibold text-white">
                        {resolvedStewardName}
                      </div>
                    )}
                  </div>
                </div>

                {/* Governing Agreements Card */}
                {canViewRates && (
                <div className="rounded-lg border border-cyan-500/40 bg-slate-900/90 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-bold text-cyan-300">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400" />
                      <span>Governing Agreements</span>
                      <HelpBubble
                        title="Governing Agreements"
                        align="left"
                        text="Links this show to its governing Master CBA and active Rate Sheet. Powers Ask Your CBA, overtime/turnaround work rules, benefit percentages, and one-click PDF viewing."
                      />
                    </div>
                    {canAskShowCba && (
                      <button
                        type="button"
                        onClick={() => setCbaDrawerOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:bg-cyan-300"
                      >
                        <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Ask Your CBA</span>
                      </button>
                    )}
                  </div>

                  <div
                    className={`grid grid-cols-1 gap-2.5 ${canShowMasterCbaSection ? 'sm:grid-cols-2' : ''}`}
                  >
                    {/* Master CBA */}
                    {canShowMasterCbaSection && (
                      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                            <span>Master CBA</span>
                            <HelpBubble
                              title="Master CBA"
                              align="left"
                              text="Select the governing collective bargaining agreement for this show. Powers Ask Your CBA, overtime/turnaround rules, and benefits."
                            />
                          </span>
                          {autoSyncBadge && draft.master_contract_id && isEditing && (
                            <span className="rounded bg-emerald-950 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                              {autoSyncBadge}
                            </span>
                          )}
                        </div>

                        {isEditing ? (
                          <select
                            aria-label="Master CBA"
                            value={draft.master_contract_id}
                            onChange={(e) => handleMasterCbaChange(e.target.value)}
                            className="w-full rounded border border-cyan-500/60 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-cyan-100 [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                          >
                            <option value="">-- Optional / One-Off CBA --</option>
                            {visibleMasterCbas.map((mc) => (
                              <option key={mc.id} value={mc.id}>
                                {mc.title}
                                {mc.contract_start_date || mc.contract_end_date
                                  ? ` (${mc.contract_start_date || '?'} → ${mc.contract_end_date || '?'})`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="font-semibold text-white">
                              {activeMasterCba?.title || (
                                <span className="text-slate-400">Not linked (click Edit Details)</span>
                              )}
                            </div>
                            {activeMasterCba && (
                              <div className="flex flex-wrap items-center gap-2">
                                {(activeMasterCba.contract_start_date || activeMasterCba.contract_end_date) && (
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {activeMasterCba.contract_start_date || '?'} &rarr;{' '}
                                    {activeMasterCba.contract_end_date || '?'}
                                  </span>
                                )}
                                {activeMasterCba.pdf_storage_path &&
                                  cbaAccess.canAccessContract(activeMasterCba.id) && (
                                    <a
                                      href={getContractPdfHref(activeMasterCba.id)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={`Open CBA PDF (${activeMasterCba.pdf_file_name || activeMasterCba.title})`}
                                      className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-950 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900 hover:underline"
                                    >
                                      <FileText className="h-3 w-3 text-amber-300" />
                                      <span>Open CBA PDF</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Rate Sheet + Convert to All-Hands Toggle */}
                    <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                          <span>Rate Sheet</span>
                          <HelpBubble
                            title="Active Rate Sheet"
                            align="right"
                            text="Supplies hourly pay levels, show call rates, and fringe benefit percentages. Picking a Rate Sheet linked to a Parent CBA automatically pre-selects that Master CBA."
                          />
                        </span>
                        {isEditing ? (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                            <input
                              type="checkbox"
                              checked={showAllRateSheets}
                              onChange={(e) => setShowAllRateSheets(e.target.checked)}
                              className="accent-amber-400"
                            />
                            <span>Show all</span>
                          </label>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSaveErr(null)
                              setIsEditing(true)
                            }}
                            className="text-[10px] font-bold text-amber-300 hover:text-amber-200 hover:underline"
                          >
                            Change
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-[170px] flex-1">
                          {isEditing ? (
                            <select
                              aria-label="Rate Sheet"
                              value={draft.rate_sheet_id}
                              onChange={(e) => handleRateSheetChange(e.target.value)}
                              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-amber-200 [color-scheme:dark] focus:border-amber-400 focus:outline-none"
                            >
                              <option value="">-- Select Rate Sheet --</option>
                              {draft.rate_sheet_id &&
                                !filteredRateSheets.some((rs) => String(rs.id) === String(draft.rate_sheet_id)) && (
                                  <option value={draft.rate_sheet_id}>
                                    {activeRateSheet?.contract_name || `Current Rate Sheet (${draft.rate_sheet_id})`}
                                  </option>
                                )}
                              {filteredRateSheets.map((rs) => (
                                <option key={rs.id} value={rs.id}>
                                  {rs.contract_name}
                                  {isRateSheetAllHandsDefault(rs) ? ' [All-Hands]' : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="font-semibold text-amber-200">
                                {activeRateSheet?.contract_name || (
                                  <span className="text-slate-400">No Rate Sheet selected</span>
                                )}
                              </div>
                              {activeRateSheet?.pdf_storage_path && (
                                <a
                                  href={getRateSheetPdfHref(activeRateSheet.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Open Rate Sheet PDF (${activeRateSheet.pdf_file_name || activeRateSheet.contract_name})`}
                                  className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-950/70 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900 hover:underline"
                                >
                                  <FileText className="h-3 w-3" />
                                  <span>Open Rate Sheet PDF</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        {canEdit && (
                          <label
                            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-[11px] font-extrabold transition ${
                              !(isEditing ? draft.rate_sheet_id : activeRateSheet?.id) || allHandsBusy
                                ? 'cursor-not-allowed border-slate-700 bg-slate-900/60 text-slate-500 opacity-60'
                                : allHandsMode
                                  ? 'border-amber-400 bg-amber-400/20 text-amber-200 shadow-sm shadow-amber-500/20'
                                  : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-amber-400/70 hover:text-amber-200'
                            }`}
                            title="Convert standard crew calls on this job to the Rate Sheet's unified All-Hands / Level 1 rate while preserving Steward and Head Rigger exceptions"
                          >
                            <button
                              type="button"
                              role="switch"
                              aria-checked={allHandsMode}
                              aria-label="Convert to All-Hands"
                              disabled={!(isEditing ? draft.rate_sheet_id : activeRateSheet?.id) || allHandsBusy}
                              onClick={() => void handleToggleAllHandsForShow(!allHandsMode)}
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
                            <span>{allHandsBusy ? 'Converting...' : 'Convert to All-Hands'}</span>
                          </label>
                        )}
                      </div>

                      {(allHandsMode || allHandsNotice) && (
                        <div
                          role="status"
                          className={`flex flex-wrap items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-semibold ${
                            allHandsMode
                              ? 'border-amber-400/60 bg-amber-950/60 text-amber-100'
                              : 'border-slate-700 bg-slate-900/80 text-slate-300'
                          }`}
                        >
                          {allHandsMode && (
                            <span className="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black uppercase text-slate-950">
                              All-Hands
                            </span>
                          )}
                          <span>
                            {allHandsNotice ||
                              'All-Hands Active (Steward & Head Rigger exceptions preserved).'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                )}

                {venueError && (
                  <div className="rounded border border-rose-500/50 bg-rose-950/50 px-3 py-1.5 text-[11px] text-rose-200">
                    Venue load error: {venueError}
                  </div>
                )}

                {/* Selected Shift / Scheduled Call Times & Positions */}
                {highlightCall && (
                  <div className="space-y-1 rounded-lg border border-amber-500/50 bg-amber-950/30 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                        <Clock className="h-3 w-3" />
                        Selected Shift Call
                      </span>
                      <span className="font-mono text-[11px] font-bold text-white">
                        {toLocalDateKey(highlightCall.call_start)} &bull;{' '}
                        {formatTimeDisplay(highlightCall.call_start, '08:00')}–
                        {formatTimeDisplay(highlightCall.call_end, '23:59')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-cyan-200">
                        {highlightCall.position_title || 'Stagehand'}
                      </span>
                      {highlightCall.call_phase && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          {highlightCall.call_phase}
                        </span>
                      )}
                      {highlightCall.headcount_needed != null && (
                        <span className="font-mono text-[11px] text-amber-300">
                          Qty {highlightCall.headcount_needed}
                        </span>
                      )}
                    </div>
                    {highlightCall.call_instructions && (
                      <div className="text-[11px] text-slate-300">{highlightCall.call_instructions}</div>
                    )}
                  </div>
                )}

                {callsError && (
                  <div className="rounded border border-rose-500/50 bg-rose-950/50 px-3 py-1.5 text-[11px] text-rose-200">
                    Call schedule load error: {callsError}
                  </div>
                )}

                {!highlightCall && callLines.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-amber-400" />
                        Scheduled Call Times &amp; Positions ({callLines.length})
                      </span>
                    </div>
                    <div className="max-h-28 space-y-1 overflow-y-auto pr-1">
                      {callLines.map((cl) => (
                        <div
                          key={String(cl.id)}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950/70 px-2 py-1 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-amber-300">
                              {toLocalDateKey(cl.call_start)}{' '}
                              {formatTimeDisplay(cl.call_start, '08:00')}–
                              {formatTimeDisplay(cl.call_end, '23:59')}
                            </span>
                            <span className="font-semibold text-white">{cl.position_title}</span>
                            {cl.call_phase && (
                              <span className="rounded bg-slate-800 px-1 py-0.2 text-[9px] text-slate-300">
                                {cl.call_phase}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-cyan-300">
                            Qty {cl.headcount_needed || 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Editable Venue Selector & Live Google Maps Preview Card */}
                <div className="space-y-2 rounded-lg border border-slate-700/90 bg-slate-900/90 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>Venue</span>
                      <HelpBubble
                        title="Show Venue"
                        align="left"
                        text="Pick or search a venue from your local's venue directory to update the address and map preview."
                      />
                    </div>
                    {!isEditing && (
                      <div className="flex items-center gap-1.5">
                        {venuePickerOpen ? (
                          <>
                            <button
                              type="button"
                              disabled={savingVenue}
                              onClick={() => {
                                setDraft((p) => ({
                                  ...p,
                                  venue_id: liveShow.venue_id ? String(liveShow.venue_id) : '',
                                }))
                                setVenueSearch('')
                                setVenuePickerOpen(false)
                              }}
                              className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingVenue}
                              onClick={() => void handleSaveInlineVenue()}
                              className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                            >
                              {savingVenue ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Save className="h-3 w-3" />
                              )}
                              <span>{savingVenue ? 'Saving...' : 'Save Venue'}</span>
                            </button>
                          </>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSaveErr(null)
                              setDraft((p) => ({
                                ...p,
                                venue_id: liveShow.venue_id ? String(liveShow.venue_id) : '',
                              }))
                              setVenuePickerOpen(true)
                              setTimeout(() => venueSearchInputRef.current?.focus(), 0)
                            }}
                            className="inline-flex items-center gap-1 rounded border border-cyan-400/70 bg-cyan-950 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 transition hover:bg-cyan-400 hover:text-slate-950"
                          >
                            <MapPin className="h-3 w-3" />
                            <span>Change Venue</span>
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {(isEditing || venuePickerOpen) && (
                    <div className="space-y-1.5 rounded-lg border border-cyan-500/40 bg-slate-950/90 p-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <input
                            ref={venueSearchInputRef}
                            type="text"
                            value={venueSearch}
                            onChange={(e) => setVenueSearch(e.target.value)}
                            placeholder="Search venues by name or city..."
                            aria-label="Search venues by name or city"
                            className={`w-full rounded border border-slate-700 bg-slate-900 py-1 pl-3.5 ${venueSearch ? 'pr-14' : 'pr-10'} text-[11px] text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none`}
                          />
                          <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                            {venueSearch && (
                              <button
                                type="button"
                                onClick={() => setVenueSearch('')}
                                aria-label="Clear venue search"
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                            <Search className="pointer-events-none h-3.5 w-3.5 text-slate-400" />
                          </div>
                        </div>
                        <span className="font-mono text-[10px] font-semibold text-cyan-300">
                          Venues ({filteredVenues.length})
                        </span>
                      </div>

                      <select
                        aria-label="Select Venue"
                        value={draft.venue_id}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, venue_id: e.target.value }))
                        }
                        className="w-full rounded border border-cyan-500/60 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
                      >
                        <option value="">-- Select Venue --</option>
                        {draft.venue_id &&
                          !filteredVenues.some((v) => v.id === draft.venue_id) &&
                          selectedVenueOption && (
                            <option value={selectedVenueOption.id}>
                              {formatVenueOptionLabel(selectedVenueOption)} (Current)
                            </option>
                          )}
                        {filteredVenues.map((v) => (
                          <option key={v.id} value={v.id}>
                            {formatVenueOptionLabel(v)}
                          </option>
                        ))}
                      </select>
                      {venueSearch.trim() && filteredVenues.length === 0 && (
                        <div className="text-[10px] text-amber-300">
                          No venues matched &ldquo;{venueSearch.trim()}&rdquo;. Clear the search to see all {allVenues.length} venues.
                        </div>
                      )}
                    </div>
                  )}

                  <VenueMapCard
                    compact
                    venue={resolvedVenue}
                    fallbackName={activeVenueId === targetVenueId ? venueNameFallback : null}
                    onEditVenue={canEdit && activeVenueId ? () => setVenueEditOpen(true) : undefined}
                  />
                </div>
              </>
            ) : activeTab === 'documents' ? (
              renderDocumentsSection()
            ) : (
              /* Tab 2: Site Logistics & Notes */
              <div className="space-y-3">
                {/* Documents & File Attachment Section */}
                {renderDocumentsSection()}
                <div className="rounded-lg border border-amber-500/40 bg-slate-900/90 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                      <FileText className="h-4 w-4 shrink-0" />
                      <span>Call Sheet PDF</span>
                      <HelpBubble
                        title="Call Sheet PDF"
                        align="left"
                        text="Upload or replace the original employer Call Sheet PDF for this show. Stored securely in dispatch-docs and opens in a new browser tab for dispatchers and stewards."
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {liveShow.pdf_storage_path && (
                        <a
                          href={getShowPdfHref(liveShow.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-950 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900 hover:underline"
                        >
                          <FileText className="h-3.5 w-3.5 text-amber-300" />
                          <span>Open Call Sheet PDF</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {canEdit && (
                      <button
                        type="button"
                        disabled={uploadingPdf}
                        onClick={() => pdfInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-950/70 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-900/80 disabled:opacity-50"
                      >
                        {uploadingPdf ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {uploadingPdf
                            ? 'Uploading...'
                            : liveShow.pdf_storage_path
                              ? 'Replace PDF'
                              : 'Upload Call Sheet PDF'}
                        </span>
                      </button>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {liveShow.pdf_storage_path ? (
                      <span className="font-mono text-cyan-200">
                        Attached: {liveShow.pdf_file_name || 'call-sheet.pdf'}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        No Call Sheet PDF uploaded yet. Click Upload Call Sheet PDF to attach one now.
                      </span>
                    )}
                  </div>
                </div>

                {/* Site Logistics & Notes Form/View */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300">
                      <MapPin className="h-4 w-4 text-amber-300" />
                      <span>On-Site Contact, Logistics &amp; Dispatch Notes</span>
                      <HelpBubble
                        title="Show Site Logistics"
                        align="left"
                        text="Show-specific field instructions: on-site client/production contact, loading dock or check-in gate details, required PPE/gear, and internal dispatch notes."
                      />
                    </span>
                    {canEdit && !isEditing && (
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-200 hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit Logistics</span>
                      </button>
                    )}
                  </div>

                  {/* On-Site Contact Name & Phone */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                        <span>On-Site Contact Name</span>
                        <HelpBubble
                          title="On-Site Contact Name"
                          align="left"
                          text="Production manager, stage manager, or client lead waiting for the crew on site."
                        />
                      </span>
                      {isEditing ? (
                        <input
                          value={draft.onsite_contact_name}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, onsite_contact_name: e.target.value }))
                          }
                          placeholder="e.g. Jordan Rivera (Production Manager)"
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                        />
                      ) : (
                        <div className="rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-slate-200">
                          {liveShow.onsite_contact_name || (
                            <span className="text-slate-500">Not listed</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                        <span>On-Site Contact Phone</span>
                        <HelpBubble
                          title="On-Site Contact Phone"
                          align="right"
                          text="Direct mobile or production office phone number for check-in or late arrival coordination."
                        />
                      </span>
                      {isEditing ? (
                        <input
                          type="tel"
                          value={draft.onsite_contact_phone}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, onsite_contact_phone: e.target.value }))
                          }
                          placeholder="e.g. (408) 555-0192"
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                        />
                      ) : (
                        <div className="rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 font-mono text-slate-200">
                          {liveShow.onsite_contact_phone ? (
                            <a
                              href={`tel:${liveShow.onsite_contact_phone}`}
                              className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                            >
                              <Phone className="h-3 w-3" />
                              <span>{liveShow.onsite_contact_phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-500">Not listed</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dock / Parking / Check-In Instructions */}
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                      <span>Dock / Parking / Check-In Instructions</span>
                      <HelpBubble
                        title="Dock, Parking & Check-In"
                        align="left"
                        text="Show-specific loading dock gate, badge/security check-in, or crew parking instructions (supplements the default Venue notes)."
                      />
                    </span>
                    {isEditing ? (
                      <textarea
                        rows={2}
                        value={draft.site_logistics_notes}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, site_logistics_notes: e.target.value }))
                        }
                        placeholder="e.g. Enter South Loading Dock Gate B, check in with security for wristbands, crew parking in Lot C..."
                        className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    ) : (
                      <div className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-slate-200">
                        {liveShow.site_logistics_notes ||
                          [resolvedVenue?.dock_instructions, resolvedVenue?.parking_instructions]
                            .filter(Boolean)
                            .join(' • ') || (
                            <span className="text-slate-500">
                              No dock, parking, or check-in instructions added yet.
                            </span>
                          )}
                      </div>
                    )}
                  </div>

                  {/* PPE / Gear Notes */}
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                      <span>PPE / Gear Notes</span>
                      <HelpBubble
                        title="PPE & Required Gear"
                        align="left"
                        text="Required personal protective equipment, dress code, or hand tools (for example: hard hat, steel-toe boots, hi-vis vest, show blacks, C-wrench)."
                      />
                    </span>
                    {isEditing ? (
                      <textarea
                        rows={2}
                        value={draft.ppe_gear_notes}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, ppe_gear_notes: e.target.value }))
                        }
                        placeholder="e.g. Hard hat, hi-vis vest, steel-toe boots for load-in; show blacks for show call..."
                        className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    ) : (
                      <div className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-slate-200">
                        {liveShow.ppe_gear_notes || (
                          <span className="text-slate-500">No PPE or gear notes listed.</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Internal Dispatch Notes */}
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                      <StickyNote className="h-3 w-3 text-amber-300" />
                      <span>Internal Dispatch Notes</span>
                      <HelpBubble
                        title="Internal Dispatch Notes"
                        align="left"
                        text="Private office notes for dispatchers and Business Agents (such as crew preferences, client quirks, or special billing reminders)."
                      />
                    </span>
                    {isEditing ? (
                      <textarea
                        rows={2}
                        value={draft.dispatch_notes}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, dispatch_notes: e.target.value }))
                        }
                        placeholder="Internal notes for the dispatch office..."
                        className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    ) : (
                      <div className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-slate-200">
                        {liveShow.dispatch_notes || (
                          <span className="text-slate-500">No internal dispatch notes yet.</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* General Show Notes (preserved if present or editing) */}
                  {(isEditing || liveShow.notes) && (
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                        <span>General Show Notes</span>
                        <HelpBubble
                          title="General Show Notes"
                          align="left"
                          text="General call-sheet notes imported or saved with this show."
                        />
                      </span>
                      {isEditing ? (
                        <textarea
                          rows={2}
                          value={draft.notes}
                          onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                          placeholder="General show notes..."
                          className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                        />
                      ) : (
                        <div className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-slate-300">
                          {liveShow.notes}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pinned Action Footer */}
          <div
            style={{ flexShrink: 0, position: 'relative', zIndex: 20 }}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0B1220] px-4 py-3"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/dispatch/${liveShow.id}`}
                prefetch={true}
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 font-bold text-white hover:bg-emerald-500"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                View Calls
              </Link>
              <Link
                href={`/reports?show=${liveShow.id}&report=signin_name`}
                prefetch={true}
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1.5 font-bold text-cyan-200 hover:bg-cyan-900"
              >
                <PhoneCall className="h-3.5 w-3.5" />
                Phone Sheet
              </Link>
              <Link
                href={`/steward/${liveShow.id}`}
                prefetch={true}
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 font-bold text-slate-200 hover:bg-slate-700"
              >
                Steward &rarr;
              </Link>
            </div>
            {onCancel && (
            <button
              type="button"
              onClick={handleClose}
              className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700"
            >
              Close
            </button>
            )}
          </div>

      <VenueEditModal
        isOpen={Boolean(venueEditOpen)}
        venueId={activeVenueId}
        venue={resolvedVenue}
        canEdit={canEdit}
        onClose={() => setVenueEditOpen(false)}
        onSaved={(updated) => {
          if (activeVenueId) {
            setFetchedVenue({ venueId: activeVenueId, data: updated, error: null })
            setAllVenues((prev) =>
              sortVenuesAlpha(
                prev.map((v) =>
                  v.id === activeVenueId
                    ? {
                        ...v,
                        ...updated,
                        id: v.id,
                        venue_name: String(updated.venue_name || v.venue_name),
                      }
                    : v
                )
              )
            )
          }
          onVenueUpdated?.(updated)
        }}
      />

      {canViewRates && canAskShowCba && (
        <ContractAssistantDrawer
          open={cbaDrawerOpen}
          onClose={() => setCbaDrawerOpen(false)}
          initialContractId={activeMasterCbaId || null}
          masterContractId={activeMasterCbaId || null}
          employerId={activeEmployerId || null}
          rateSheetName={activeRateSheet?.contract_name || null}
          rateSheetRules={activeRateSheet?.rules_json || null}
          rateSheetNotes={activeRateSheet?.notes || null}
        />
      )}
    </div>
  )
}

export default JobDetailsForm
