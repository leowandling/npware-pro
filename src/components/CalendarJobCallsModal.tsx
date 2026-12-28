'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import {
  Check,
  ExternalLink,
  FileText,
  MapPin,
  Pencil,
  X,
} from 'lucide-react'
import type { QuickPreviewShow } from '@/components/JobQuickPreviewModal'
import { buildGoogleMapsLinks, type VenueMapRecord } from '@/components/VenueMapField'
import { VenueEditModal } from '@/components/VenueEditModal'
import { DEFAULT_VENUE_COLOR, normalizeHexColor } from '@/components/VenueColorPicker'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export type CalendarUserRole = 'admin' | 'dispatcher' | 'steward' | 'tech'
export type WishlistStatus = 'wished' | 'ignored' | null

const WISHLIST_STORAGE_KEY = 'np_show_wishlist_v1'

interface ShowDocumentRow {
  id: string
  filename: string
  url: string
  createdAt: string | null
  dispatchedBy: string | null
}

interface ShowModalDetails {
  showId: string
  stewardName: string | null
  dispatchedBy: string | null
  employerName: string | null
  employerContact: string | null
  payrollName: string | null
  employerRequest: string | null
  commentText: string | null
  documents: ShowDocumentRow[]
  error: string | null
}

interface EmployerRow {
  id: string
  legal_name?: string | null
  contact_first_name?: string | null
  contact_last_name?: string | null
  business_phone?: string | null
  mobile_phone?: string | null
  email?: string | null
  payroll_portal_name?: string | null
}

interface ContactJoinRow {
  role_label?: string | null
  contacts?:
    | {
        first_name?: string | null
        last_name?: string | null
        phone?: string | null
        mobile_phone?: string | null
        email?: string | null
      }
    | Array<{
        first_name?: string | null
        last_name?: string | null
        phone?: string | null
        mobile_phone?: string | null
        email?: string | null
      }>
    | null
}

interface CrewNameRow {
  id: string
  first_name?: string | null
  last_name?: string | null
  full_name?: string | null
}

interface ShowMessageRow {
  id: string
  body?: string | null
  attachment_url?: string | null
  is_pinned_announcement?: boolean | null
  sender_crew_id?: string | null
  created_at?: string | null
  crew_members?: CrewNameRow | CrewNameRow[] | null
}

export interface CalendarJobCallsModalProps {
  show: QuickPreviewShow | null
  venue?: VenueMapRecord | null
  venueColor?: string | null
  employerName?: string | null
  showCalendarCalls: boolean
  userRole: CalendarUserRole
  onVenueUpdated?: (updatedVenue: VenueMapRecord) => void
  onClose: () => void
}

function formatDateDisplay(iso?: string | null): string {
  if (!iso) return 'TBD'
  const parsed = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return String(iso)
  const day = String(parsed.getDate()).padStart(2, '0')
  const month = parsed.toLocaleDateString('en-US', { month: 'long' })
  const year = parsed.getFullYear()
  return `${day} ${month} ${year}`
}

function buildVenueTintSurface(hex: string): { bg: string; border: string } {
  const clean = normalizeHexColor(hex, DEFAULT_VENUE_COLOR).slice(1)
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  // Blend venue color into dark charcoal so white text always remains high-contrast
  const baseR = 16
  const baseG = 22
  const baseB = 31
  const weight = 0.28
  const mr = Math.min(92, Math.round(r * weight + baseR * (1 - weight)))
  const mg = Math.min(92, Math.round(g * weight + baseG * (1 - weight)))
  const mb = Math.min(92, Math.round(b * weight + baseB * (1 - weight)))
  const br = Math.min(130, mr + 28)
  const bgC = Math.min(130, mg + 28)
  const bb = Math.min(130, mb + 28)
  return {
    bg: `rgb(${mr}, ${mg}, ${mb})`,
    border: `rgba(${br}, ${bgC}, ${bb}, 0.55)`,
  }
}

function readLocalWishlist(showId: string): WishlistStatus {
  if (typeof window === 'undefined' || !showId) return null
  try {
    const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, string>
    const val = map[showId]
    return val === 'wished' || val === 'ignored' ? val : null
  } catch {
    return null
  }
}

function writeLocalWishlist(showId: string, status: WishlistStatus): void {
  if (typeof window === 'undefined' || !showId) return
  try {
    const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY)
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, string>
    if (status) {
      map[showId] = status
    } else {
      delete map[showId]
    }
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimestampDisplay(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatCrewFullName(c?: CrewNameRow): string | null {
  if (!c) return null
  const first = String(c.first_name || '').trim()
  const last = String(c.last_name || '').trim()
  if (first && last) return `${first} ${last}`
  if (last || first) return last || first
  const full = String(c.full_name || '').trim()
  return full || null
}

function extractFilenameFromUrl(url: string, fallbackBody?: string | null): string {
  const cleanBody = String(fallbackBody || '').trim()
  try {
    const u = new URL(url)
    const seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '')
    if (seg) return seg
  } catch {
    const seg = url.split('?')[0].split('/').filter(Boolean).pop()
    if (seg) return seg
  }
  return cleanBody || 'Show Document.pdf'
}

function formatShowHeaderTitle(show: QuickPreviewShow): string {
  const name = String(show.project_name || 'Untitled Show').trim()
  const jobNum = String(show.job_number || '').trim()
  if (!jobNum) return name
  if (name.toLowerCase().includes(jobNum.toLowerCase())) return name
  return `${name} ${jobNum}`
}

function isFutureEvent(startDate?: string | null, endDate?: string | null): boolean {
  const effectiveEnd = String(endDate || startDate || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveEnd)) return false
  const now = new Date()
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`
  return effectiveEnd > todayIso
}

export function CalendarJobCallsModal({
  show,
  venue: initialVenue,
  venueColor,
  employerName: initialEmployerName,
  showCalendarCalls,
  userRole,
  onVenueUpdated,
  onClose,
}: CalendarJobCallsModalProps) {
  const router = useRouter()
  const [venueEditOpen, setVenueEditOpen] = useState(false)
  const [venueOverride, setVenueOverride] = useState<{
    venueId: string
    data: VenueMapRecord
  } | null>(null)
  const [details, setDetails] = useState<ShowModalDetails | null>(null)
  const [wishlistState, setWishlistState] = useState<{
    showId: string
    status: WishlistStatus
    authUserId: string | null
    crewId: string | null
    saving: boolean
  }>({
    showId: '',
    status: null,
    authUserId: null,
    crewId: null,
    saving: false,
  })

  const targetShowId = show?.id ? String(show.id) : ''
  const targetVenueId = show?.venue_id ? String(show.venue_id) : ''
  const isStaff = userRole === 'admin' || userRole === 'dispatcher' || userRole === 'steward'
  const isAdmin = userRole === 'admin'
  const canOpenViewCalls = isStaff || showCalendarCalls
  const isFutureShow = isFutureEvent(show?.start_date, show?.end_date)

  const handleClose = useCallback(() => {
    setVenueEditOpen(false)
    onClose()
  }, [onClose])

  useEffect(() => {
    if (!show || venueEditOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        handleClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [show, venueEditOpen, handleClose])

  // Prefetch action routes immediately when modal opens
  useEffect(() => {
    if (!targetShowId) return
    if (canOpenViewCalls) router.prefetch(`/calendar/${targetShowId}/calls`)
    if (isStaff) router.prefetch(`/dispatch/${targetShowId}`)
  }, [targetShowId, canOpenViewCalls, isStaff, router])

  // Load & sync Wishlist status (only for future events/jobs)
  useEffect(() => {
    if (!targetShowId || !isFutureShow) return
    let active = true

    ;(async () => {
      await Promise.resolve()
      if (!active) return
      const cachedStatus = readLocalWishlist(targetShowId)
      setWishlistState({
        showId: targetShowId,
        status: cachedStatus,
        authUserId: null,
        crewId: null,
        saving: false,
      })

      const {
        data: { user },
      } = await sb.auth.getUser()
      if (!active) return

      let crewId: string | null = null
      const authUserId: string | null = user?.id || null

      if (user) {
        const { data: cm } = await sb
          .from('crew_members')
          .select('id')
          .or(
            user.email
              ? `auth_user_id.eq.${user.id},email.ilike.${user.email}`
              : `auth_user_id.eq.${user.id}`
          )
          .limit(1)
          .maybeSingle()
        if (!active) return
        crewId = cm?.id ? String(cm.id) : null
      }

      if (authUserId || crewId) {
        let query = sb
          .from('show_wishlists')
          .select('status')
          .eq('show_id', targetShowId)
        query = crewId ? query.eq('crew_id', crewId) : query.eq('auth_user_id', authUserId!)
        const { data: wlRow, error: wlErr } = await query.limit(1).maybeSingle()
        if (!active) return
        if (!wlErr && wlRow) {
          const remoteStatus: WishlistStatus =
            wlRow.status === 'wished' || wlRow.status === 'ignored' ? wlRow.status : null
          writeLocalWishlist(targetShowId, remoteStatus)
          setWishlistState({
            showId: targetShowId,
            status: remoteStatus,
            authUserId,
            crewId,
            saving: false,
          })
          return
        }
      }

      setWishlistState((prev) =>
        prev.showId === targetShowId ? { ...prev, authUserId, crewId } : prev
      )
    })()

    return () => {
      active = false
    }
  }, [targetShowId, isFutureShow])

  const handleToggleWishlist = async (target: 'wished' | 'ignored') => {
    if (!targetShowId || !isFutureShow || wishlistState.saving) return
    const current = wishlistState.showId === targetShowId ? wishlistState.status : null
    const nextStatus: WishlistStatus = current === target ? null : target
    const { authUserId, crewId } = wishlistState

    writeLocalWishlist(targetShowId, nextStatus)
    setWishlistState((prev) => ({
      ...prev,
      showId: targetShowId,
      status: nextStatus,
      saving: Boolean(authUserId || crewId),
    }))

    if (!authUserId && !crewId) return

    try {
      let existingQuery = sb
        .from('show_wishlists')
        .select('id')
        .eq('show_id', targetShowId)
      existingQuery = crewId
        ? existingQuery.eq('crew_id', crewId)
        : existingQuery.eq('auth_user_id', authUserId!)
      const { data: existing } = await existingQuery.limit(1).maybeSingle()

      if (nextStatus === null) {
        if (existing?.id) {
          await sb.from('show_wishlists').delete().eq('id', existing.id)
        }
      } else if (existing?.id) {
        await sb
          .from('show_wishlists')
          .update({ status: nextStatus, updated_at: new Date().toISOString() })
          .eq('id', existing.id)
      } else {
        await sb.from('show_wishlists').insert({
          show_id: targetShowId,
          crew_id: crewId,
          auth_user_id: authUserId,
          status: nextStatus,
        })
      }
    } finally {
      setWishlistState((prev) =>
        prev.showId === targetShowId ? { ...prev, saving: false } : prev
      )
    }
  }

  // Load rich show metadata in 1 parallel Promise.all round-trip
  useEffect(() => {
    if (!targetShowId || !show) return
    let active = true

    ;(async () => {
      const errs: string[] = []
      const empId = show.employer_id ? String(show.employer_id) : ''
      const payrollId = show.payroll_company_id ? String(show.payroll_company_id) : ''
      const stewardId = show.owner_steward_id ? String(show.owner_steward_id) : ''
      const empIdsToFetch = Array.from(new Set([empId, payrollId].filter(Boolean)))

      const [empRes, showContactsRes, empContactsRes, callsPubRes, msgRes, stewardRes] =
        await Promise.all([
          empIdsToFetch.length > 0
            ? sb
                .from('employers')
                .select(
                  'id, legal_name, contact_first_name, contact_last_name, business_phone, mobile_phone, email, payroll_portal_name'
                )
                .in('id', empIdsToFetch)
            : Promise.resolve({ data: [], error: null }),
          sb
            .from('show_contacts')
            .select('role_label, contacts(first_name, last_name, phone, mobile_phone, email)')
            .eq('show_id', targetShowId)
            .limit(5),
          empId
            ? sb
                .from('employer_contacts')
                .select('role_label, contacts(first_name, last_name, phone, mobile_phone, email)')
                .eq('employer_id', empId)
                .order('is_primary', { ascending: false })
                .limit(5)
            : Promise.resolve({ data: [], error: null }),
          sb
            .from('labor_calls')
            .select('published_by')
            .eq('show_id', targetShowId)
            .not('published_by', 'is', null)
            .limit(1),
          sb
            .from('show_messages')
            .select(
              'id, body, attachment_url, is_pinned_announcement, sender_crew_id, created_at, crew_members!show_messages_sender_crew_id_fkey(id, first_name, last_name, full_name)'
            )
            .eq('show_id', targetShowId)
            .order('created_at', { ascending: false })
            .limit(20),
          stewardId
            ? sb
                .from('crew_members')
                .select('id, first_name, last_name, full_name')
                .eq('id', stewardId)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ])

      if (!active) return

      if (empRes.error) errs.push(`Employer load error: ${empRes.error.message}`)
      if (showContactsRes.error) errs.push(`Show contacts error: ${showContactsRes.error.message}`)
      if (empContactsRes.error) errs.push(`Employer contacts error: ${empContactsRes.error.message}`)
      if (callsPubRes.error) errs.push(`Dispatcher lookup error: ${callsPubRes.error.message}`)
      if (msgRes.error) errs.push(`Documents load error: ${msgRes.error.message}`)
      if (stewardRes.error) errs.push(`Steward lookup error: ${stewardRes.error.message}`)

      const empRows = (empRes.data || []) as EmployerRow[]
      const empById = new Map(empRows.map((e) => [String(e.id), e]))
      const empObj = empId ? empById.get(empId) : undefined
      const payrollObj = (payrollId ? empById.get(payrollId) : undefined) || empObj

      const messages = (msgRes.data || []) as ShowMessageRow[]
      const pubById =
        ((callsPubRes.data || []) as Array<{ published_by?: string | null }>)[0]?.published_by ||
        null

      const stewardRow = (stewardRes.data || null) as CrewNameRow | null
      const stewardName = formatCrewFullName(stewardRow || undefined)

      let dispatchedBy: string | null = null
      if (pubById) {
        if (stewardRow && String(pubById) === String(stewardRow.id)) {
          dispatchedBy = stewardName
        } else {
          const { data: pubCrew } = await sb
            .from('crew_members')
            .select('id, first_name, last_name, full_name')
            .eq('id', pubById)
            .maybeSingle()
          if (!active) return
          dispatchedBy = formatCrewFullName((pubCrew as CrewNameRow | null) || undefined)
        }
      }

      // Resolve employer contact from show_contacts -> employer_contacts -> employer direct fields
      const pickContactLabel = (rows: ContactJoinRow[]): string | null => {
        for (const r of rows) {
          const c = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts
          if (!c) continue
          const nm = [c.first_name, c.last_name].filter(Boolean).join(' ').trim()
          const ph = c.mobile_phone || c.phone || c.email || ''
          if (nm && ph) return `${nm} (${ph})`
          if (nm || ph) return nm || ph
        }
        return null
      }

      const directEmpContact = (() => {
        if (!empObj) return null
        const nm = [empObj.contact_first_name, empObj.contact_last_name]
          .filter(Boolean)
          .join(' ')
          .trim()
        const ph = empObj.mobile_phone || empObj.business_phone || empObj.email || ''
        if (nm && ph) return `${nm} (${ph})`
        return nm || ph || null
      })()

      const employerContact =
        pickContactLabel((showContactsRes.data || []) as ContactJoinRow[]) ||
        pickContactLabel((empContactsRes.data || []) as ContactJoinRow[]) ||
        directEmpContact

      const payrollName = payrollObj
        ? payrollObj.payroll_portal_name
          ? `${payrollObj.legal_name} (${payrollObj.payroll_portal_name})`
          : payrollObj.legal_name || null
        : null

      const pinnedNote = messages.find((m) => m.is_pinned_announcement && m.body?.trim())?.body?.trim()
      const showNotesText = String(show.notes || '').trim()
      const employerRequest = showNotesText || pinnedNote || null
      const commentText =
        showNotesText && pinnedNote && pinnedNote !== showNotesText ? pinnedNote : null

      const documents: ShowDocumentRow[] = messages
        .filter((m) => Boolean(m.attachment_url && String(m.attachment_url).trim()))
        .map((m) => {
          const url = String(m.attachment_url).trim()
          const senderObj = Array.isArray(m.crew_members) ? m.crew_members[0] : m.crew_members
          const sender = formatCrewFullName(senderObj || undefined)
          return {
            id: String(m.id),
            filename: extractFilenameFromUrl(url, m.body),
            url,
            createdAt: m.created_at || null,
            dispatchedBy: sender || dispatchedBy,
          }
        })

      setDetails({
        showId: targetShowId,
        stewardName,
        dispatchedBy,
        employerName: empObj?.legal_name || initialEmployerName || null,
        employerContact,
        payrollName,
        employerRequest,
        commentText,
        documents,
        error: errs.length > 0 ? errs.join(' | ') : null,
      })
    })()

    return () => {
      active = false
    }
  }, [targetShowId, show, initialEmployerName])

  const resolvedVenue = useMemo(() => {
    if (venueOverride && venueOverride.venueId === targetVenueId) {
      return venueOverride.data
    }
    return initialVenue || null
  }, [venueOverride, targetVenueId, initialVenue])

  const mapLinks = useMemo(
    () =>
      buildGoogleMapsLinks({
        venueName: resolvedVenue?.venue_name,
        address: resolvedVenue?.address,
        latitude: resolvedVenue?.latitude,
        longitude: resolvedVenue?.longitude,
        mapUrl: resolvedVenue?.map_url,
      }),
    [
      resolvedVenue?.venue_name,
      resolvedVenue?.address,
      resolvedVenue?.latitude,
      resolvedVenue?.longitude,
      resolvedVenue?.map_url,
    ]
  )

  if (!show || typeof document === 'undefined') return null

  const activeDetails = details && details.showId === targetShowId ? details : null
  const loadingDetails = !activeDetails
  const activeWishlist: WishlistStatus =
    wishlistState.showId === targetShowId ? wishlistState.status : null
  const accentColor = normalizeHexColor(
    resolvedVenue?.calendar_color || venueColor,
    DEFAULT_VENUE_COLOR
  )
  const venueTint = buildVenueTintSurface(accentColor)
  const venueDisplay = [resolvedVenue?.venue_name, resolvedVenue?.address]
    .filter((x) => Boolean(x && String(x).trim()))
    .join(', ')
  const formattedJobNo = show.job_number
    ? String(show.job_number).startsWith('#')
      ? String(show.job_number)
      : `#${show.job_number}`
    : '—'

  const metaRows: Array<{ label: string; value: string }> = [
    { label: 'Job No.', value: formattedJobNo },
    { label: 'Steward:', value: activeDetails?.stewardName || (loadingDetails ? 'Loading...' : 'Unassigned') },
    { label: 'Dispatched by:', value: activeDetails?.dispatchedBy || (loadingDetails ? 'Loading...' : '—') },
    { label: 'Start Date:', value: formatDateDisplay(show.start_date) },
    { label: 'End Date:', value: formatDateDisplay(show.end_date || show.start_date) },
    {
      label: 'Employer:',
      value: activeDetails?.employerName || initialEmployerName || (loadingDetails ? 'Loading...' : 'TBD'),
    },
    {
      label: 'Employer Contact:',
      value: activeDetails?.employerContact || (loadingDetails ? 'Loading...' : '—'),
    },
    { label: 'Payroll:', value: activeDetails?.payrollName || (loadingDetails ? 'Loading...' : 'NA') },
  ]

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={formatShowHeaderTitle(show)}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0,0,0,0.75)',
          padding: '16px',
          boxSizing: 'border-box',
        }}
        onClick={handleClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '640px',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: '12px',
            border: '1px solid #2b3545',
            borderTop: `3px solid ${accentColor}`,
            backgroundColor: '#141B26',
            color: '#f1f5f9',
            fontSize: '12px',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.75)',
            boxSizing: 'border-box',
          }}
        >
          {/* Sticky Header: Centered Show Title + Job # & Red Square X Close Button */}
          <div
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '10px 16px',
              borderBottom: '1px solid #243042',
              backgroundColor: '#141B26',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ width: '28px', flexShrink: 0 }} aria-hidden="true" />
            <h2
              title={formatShowHeaderTitle(show)}
              style={{
                margin: 0,
                minWidth: 0,
                flex: 1,
                textAlign: 'center',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontSize: '16px',
                fontWeight: 700,
                lineHeight: 1.3,
                color: '#ffffff',
              }}
            >
              {formatShowHeaderTitle(show)}
            </h2>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close modal"
              style={{
                flexShrink: 0,
                width: '28px',
                height: '28px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '5px',
                backgroundColor: '#b91c1c',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
              }}
              className="shadow transition hover:bg-red-600"
            >
              <X style={{ width: '15px', height: '15px', strokeWidth: 2.5 }} />
            </button>
          </div>

          {/* Scrollable Body with Venue-Tinted Inner Panel */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '12px 16px',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: '100%',
                borderRadius: '8px',
                backgroundColor: venueTint.bg,
                border: `1px solid ${venueTint.border}`,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                boxSizing: 'border-box',
              }}
            >
              {activeDetails?.error && (
                <div
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    borderRadius: '6px',
                    border: '1px solid rgba(244, 63, 94, 0.55)',
                    backgroundColor: 'rgba(76, 5, 25, 0.75)',
                    padding: '6px 10px',
                    fontSize: '11px',
                    color: '#fecdd3',
                  }}
                >
                  {activeDetails.error}
                </div>
              )}

              {/* Two-Column Top Section (50% / 50% CSS Grid) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                  gap: '16px',
                  alignItems: 'start',
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              >
                {/* Left Column: Clean Metadata List + Wishlist Checkboxes + View calls */}
                <div
                  style={{
                    minWidth: 0,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxSizing: 'border-box',
                  }}
                >
                  <dl
                    style={{
                      margin: 0,
                      width: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      boxSizing: 'border-box',
                    }}
                  >
                    {metaRows.map((row) => (
                      <div
                        key={row.label}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '116px minmax(0, 1fr)',
                          gap: '6px',
                          fontSize: '12px',
                          lineHeight: 1.35,
                          alignItems: 'baseline',
                          boxSizing: 'border-box',
                        }}
                      >
                        <dt
                          style={{
                            margin: 0,
                            fontWeight: 700,
                            color: 'rgba(241, 245, 249, 0.92)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {row.label}
                        </dt>
                        <dd
                          title={row.value}
                          style={{
                            margin: 0,
                            minWidth: 0,
                            fontWeight: 400,
                            color: '#ffffff',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {/* Wishlist Checkboxes: Wished / Ignored (Future events/jobs only) */}
                  {isFutureShow && (
                    <div
                      role="group"
                      aria-label="Job Wishlist Preference"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '18px',
                        paddingTop: '4px',
                        paddingBottom: '2px',
                      }}
                    >
                      {(
                        [
                          { value: 'wished', label: 'Wished', activeColor: '#3b82f6' },
                          { value: 'ignored', label: 'Ignored', activeColor: '#ef4444' },
                        ] as const
                      ).map((opt) => {
                        const checked = activeWishlist === opt.value
                        return (
                          <label
                            key={opt.value}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '8px',
                              cursor: wishlistState.saving ? 'wait' : 'pointer',
                              userSelect: 'none',
                              fontSize: '13px',
                              fontWeight: checked ? 700 : 500,
                              color: '#ffffff',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={wishlistState.saving}
                              onChange={() => void handleToggleWishlist(opt.value)}
                              style={{
                                position: 'absolute',
                                opacity: 0,
                                width: '1px',
                                height: '1px',
                                pointerEvents: 'none',
                              }}
                            />
                            <span
                              aria-hidden="true"
                              style={{
                                width: '18px',
                                height: '18px',
                                borderRadius: '9999px',
                                border: `2px solid ${checked ? opt.activeColor : '#38bdf8'}`,
                                backgroundColor: checked ? opt.activeColor : 'transparent',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                transition: 'all 120ms ease',
                              }}
                            >
                              {checked && (
                                <Check
                                  style={{
                                    width: '11px',
                                    height: '11px',
                                    color: '#ffffff',
                                    strokeWidth: 3,
                                  }}
                                />
                              )}
                            </span>
                            <span>{opt.label}</span>
                          </label>
                        )
                      })}
                    </div>
                  )}

                  {canOpenViewCalls && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        width: '100%',
                      }}
                    >
                      <Link
                        href={`/calendar/${show.id}/calls`}
                        prefetch={true}
                        onClick={handleClose}
                        style={{
                          display: 'block',
                          width: '100%',
                          boxSizing: 'border-box',
                          borderRadius: '6px',
                          backgroundColor: '#1c2431',
                          color: '#ffffff',
                          border: '1px solid rgba(255, 255, 255, 0.14)',
                          padding: '8px 12px',
                          textAlign: 'center',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          textDecoration: 'none',
                        }}
                        className="shadow transition hover:bg-slate-700"
                      >
                        View calls
                      </Link>
                      {isAdmin && !showCalendarCalls && (
                        <div
                          style={{
                            textAlign: 'center',
                            fontSize: '10px',
                            color: 'rgba(252, 211, 77, 0.95)',
                          }}
                        >
                          Admin preview — hidden from non-admin crew
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Column: Elevated Dark Venue + Compact Thumbnail Map Card with Floating Maps Pill */}
                <div
                  style={{
                    minWidth: 0,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    backgroundColor: '#161b22',
                    overflow: 'hidden',
                    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.45)',
                    boxSizing: 'border-box',
                  }}
                >
                  {/* Dark Venue Header Strip */}
                  <div
                    style={{
                      padding: '10px 12px',
                      backgroundColor: '#181e27',
                      borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '6px',
                      fontSize: '12px',
                      lineHeight: 1.35,
                      boxSizing: 'border-box',
                    }}
                  >
                    <MapPin
                      style={{
                        width: '14px',
                        height: '14px',
                        flexShrink: 0,
                        marginTop: '2px',
                        color: '#ffffff',
                      }}
                    />
                    {isStaff && targetVenueId ? (
                      <button
                        type="button"
                        onClick={() => setVenueEditOpen(true)}
                        title="Click to edit venue details"
                        style={{
                          minWidth: 0,
                          flex: 1,
                          textAlign: 'left',
                          color: '#ffffff',
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: 700,
                          lineHeight: 1.35,
                        }}
                        className="group hover:text-amber-300"
                      >
                        <span>Venue: {venueDisplay || 'Venue TBD'}</span>
                        <Pencil
                          style={{
                            marginLeft: '5px',
                            display: 'inline',
                            width: '11px',
                            height: '11px',
                            color: '#fcd34d',
                            verticalAlign: 'middle',
                          }}
                        />
                      </button>
                    ) : (
                      <div
                        style={{
                          minWidth: 0,
                          flex: 1,
                          fontWeight: 700,
                          color: '#ffffff',
                        }}
                      >
                        Venue: {venueDisplay || 'Venue TBD'}
                      </div>
                    )}
                  </div>

                  {/* Compact Google Map Thumbnail with Floating Maps ↗ Overlay */}
                  <div
                    style={{
                      position: 'relative',
                      width: '100%',
                      height: '145px',
                      overflow: 'hidden',
                      backgroundColor: '#0f172a',
                      boxSizing: 'border-box',
                    }}
                  >
                    {mapLinks.hasLocation && (
                      <a
                        href={mapLinks.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          position: 'absolute',
                          top: '8px',
                          left: '8px',
                          zIndex: 10,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          borderRadius: '5px',
                          border: '1px solid rgba(96, 165, 250, 0.35)',
                          backgroundColor: 'rgba(20, 27, 38, 0.92)',
                          color: '#60a5fa',
                          padding: '4px 9px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          textDecoration: 'none',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
                        }}
                        className="transition hover:bg-slate-800"
                      >
                        <span>Maps</span>
                        <ExternalLink style={{ width: '12px', height: '12px' }} />
                      </a>
                    )}

                    {mapLinks.embedUrl ? (
                      <iframe
                        title={`Google Map for ${resolvedVenue?.venue_name || 'Venue'}`}
                        src={mapLinks.embedUrl}
                        loading="lazy"
                        tabIndex={-1}
                        referrerPolicy="no-referrer-when-downgrade"
                        style={{ width: '100%', height: '145px', border: 0, display: 'block' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '145px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '0 12px',
                          textAlign: 'center',
                          fontSize: '11px',
                          color: '#94a3b8',
                          boxSizing: 'border-box',
                        }}
                      >
                        No venue address set for map preview.
                      </div>
                    )}
                  </div>

                  {(resolvedVenue?.dock_instructions || resolvedVenue?.parking_instructions) && (
                    <div
                      style={{
                        padding: '6px 10px',
                        backgroundColor: '#141922',
                        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '3px',
                        fontSize: '10.5px',
                        lineHeight: 1.35,
                        color: '#cbd5e1',
                      }}
                    >
                      {resolvedVenue?.dock_instructions && (
                        <div
                          title={resolvedVenue.dock_instructions}
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span style={{ fontWeight: 700, color: '#fcd34d' }}>Dock: </span>
                          {resolvedVenue.dock_instructions}
                        </div>
                      )}
                      {resolvedVenue?.parking_instructions && (
                        <div
                          title={resolvedVenue.parking_instructions}
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span style={{ fontWeight: 700, color: '#67e8f9' }}>Parking: </span>
                          {resolvedVenue.parking_instructions}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Full-Width Employer Request / Comment / Documents Below Grid */}
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ width: '100%' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#ffffff' }}>
                    Employer Request:
                  </div>
                  <div
                    style={{
                      marginTop: '3px',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontSize: '12.5px',
                      lineHeight: 1.45,
                      color: 'rgba(248, 250, 252, 0.94)',
                    }}
                  >
                    {activeDetails?.employerRequest || (
                      <span style={{ fontStyle: 'italic', color: 'rgba(226, 232, 240, 0.65)' }}>
                        None
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ width: '100%' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#ffffff' }}>
                    Comment:
                  </div>
                  {activeDetails?.commentText && (
                    <div
                      style={{
                        marginTop: '3px',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: '12px',
                        lineHeight: 1.45,
                        color: 'rgba(248, 250, 252, 0.92)',
                      }}
                    >
                      {activeDetails.commentText}
                    </div>
                  )}
                </div>

                <div style={{ width: '100%' }}>
                  <div
                    style={{
                      marginBottom: '6px',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: 'rgba(248, 250, 252, 0.95)',
                    }}
                  >
                    Documents:
                  </div>
                  <div
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      borderRadius: '6px',
                      backgroundColor: '#1b2029',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      padding: '8px 12px',
                      minHeight: '34px',
                    }}
                  >
                    {loadingDetails ? (
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>Loading documents...</div>
                    ) : activeDetails && activeDetails.documents.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {activeDetails.documents.map((doc, idx) => (
                          <div
                            key={doc.id}
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              paddingTop: idx === 0 ? 0 : '6px',
                              paddingBottom:
                                idx === activeDetails.documents.length - 1 ? 0 : '6px',
                              borderBottom:
                                idx < activeDetails.documents.length - 1
                                  ? '1px solid rgba(51, 65, 85, 0.65)'
                                  : 'none',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  color: '#ffffff',
                                }}
                              >
                                <FileText
                                  style={{
                                    width: '14px',
                                    height: '14px',
                                    flexShrink: 0,
                                    color: '#f87171',
                                  }}
                                />
                                <span
                                  style={{
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {doc.filename}
                                </span>
                              </div>
                              <div
                                style={{
                                  marginTop: '2px',
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  alignItems: 'center',
                                  gap: '8px',
                                  fontSize: '10px',
                                  color: '#94a3b8',
                                }}
                              >
                                {doc.createdAt && <span>{formatTimestampDisplay(doc.createdAt)}</span>}
                                {doc.dispatchedBy && <span>Dispatched by {doc.dispatchedBy}</span>}
                              </div>
                            </div>
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                flexShrink: 0,
                                borderRadius: '5px',
                                backgroundColor: '#dc2626',
                                color: '#ffffff',
                                padding: '4px 10px',
                                fontSize: '10.5px',
                                fontWeight: 700,
                                textDecoration: 'none',
                              }}
                              className="transition hover:bg-red-500"
                            >
                              <FileText style={{ width: '12px', height: '12px' }} />
                              <span>PDF</span>
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: '11px', fontStyle: 'italic', color: '#64748b' }}>
                        No documents attached
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Role-Aware Bottom Footer */}
          <div
            style={{
              flexShrink: 0,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '8px',
              padding: '10px 16px',
              borderTop: '1px solid #243042',
              backgroundColor: '#141B26',
              boxSizing: 'border-box',
            }}
          >
            {isStaff ? (
              <>
                <Link
                  href={`/calendar/${show.id}/calls`}
                  prefetch={true}
                  onClick={handleClose}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    backgroundColor: '#f59e0b',
                    color: '#020617',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                  className="shadow transition hover:bg-amber-400"
                >
                  View Calls
                </Link>
                <Link
                  href={`/reports?show=${show.id}&report=signin_name`}
                  prefetch={true}
                  onClick={handleClose}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    backgroundColor: '#f59e0b',
                    color: '#020617',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                  className="shadow transition hover:bg-amber-400"
                >
                  Phone Sheet
                </Link>
                <Link
                  href={`/dispatch/${show.id}`}
                  prefetch={true}
                  onClick={handleClose}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    backgroundColor: '#f59e0b',
                    color: '#020617',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                  className="shadow transition hover:bg-amber-400"
                >
                  Job Details
                </Link>
                <button
                  type="button"
                  onClick={handleClose}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                  className="shadow transition hover:bg-red-500"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '6px',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  padding: '7px 20px',
                  fontSize: '12px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
                className="shadow transition hover:bg-red-500"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      {isStaff && (
        <VenueEditModal
          isOpen={Boolean(show && venueEditOpen)}
          venueId={targetVenueId}
          venue={resolvedVenue}
          onClose={() => setVenueEditOpen(false)}
          onSaved={(updated) => {
            setVenueOverride({ venueId: targetVenueId, data: updated })
            onVenueUpdated?.(updated)
          }}
        />
      )}
    </>,
    document.body
  )
}
