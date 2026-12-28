'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  LayoutGrid,
  List,
  MapPin,
  RotateCcw,
  Users,
} from 'lucide-react'
import {
  CalendarJobCallsModal,
  type CalendarUserRole,
} from '@/components/CalendarJobCallsModal'
import type { QuickPreviewShow } from '@/components/JobQuickPreviewModal'
import type { VenueMapRecord } from '@/components/VenueMapField'
import {
  DEFAULT_VENUE_COLOR,
  VENUE_COLOR_SWATCHES,
  normalizeHexColor,
} from '@/components/VenueColorPicker'
import { formatTimeDisplay, toLocalDateKey } from '@/lib/dispatchCandidates'
import { matchesTestJobForCleanup, normalizeTestPrefix } from '@/lib/testModeJobs'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const EXCLUDED_STATUSES = new Set(['deleted', 'cancelled', 'archived'])
const MAX_SPAN_DAYS_WITHOUT_CALLS = 45

interface CalendarEmployer {
  id: string
  legal_name?: string | null
  calendar_color?: string | null
}

interface CalendarVenue extends VenueMapRecord {
  id: string
  calendar_color?: string | null
}

interface OrgSettingsInfo {
  id?: string | null
  org_name?: string | null
  local_code?: string | null
  logo_url?: string | null
  badge_monogram?: string | null
  show_calendar_calls?: boolean | null
  test_job_prefix?: string | null
}

interface MonthLaborCall {
  id: string
  show_id: string
  call_start: string
  call_end?: string | null
  call_phase?: string | null
  headcount_needed?: number | null
  shows?: QuickPreviewShow | QuickPreviewShow[] | null
}

const CAL_REF_CACHE_KEY = 'np_calendar_refs_v1'
const CAL_SHOW_COLS =
  'id, project_name, job_number, status, start_date, end_date, venue_id, employer_id, payroll_company_id, owner_steward_id, notes, created_at'

interface AdjacentShowRef {
  id: string
  project_name: string
  start_date: string
}

interface DateRangeSegment {
  start: string
  end: string
}

interface ActiveCalendarShow {
  show: QuickPreviewShow
  ranges: DateRangeSegment[]
  totalCallsInView: number
  totalHeadcountInView: number
  firstDateInMonth: string
  earliestCallTime: string | null
  overlapsSelectedMonth: boolean
}

interface CalendarDayCell {
  iso: string
  dayNum: number
  inMonth: boolean
  isToday: boolean
}

interface CalendarWeekRow {
  weekKey: string
  days: CalendarDayCell[]
}

interface PackedWeekSegment {
  key: string
  show: QuickPreviewShow
  startCol: number
  endCol: number
  track: number
  continuesLeft: boolean
  continuesRight: boolean
  barColor: string
  textColor: string
  label: string
  venueName: string
}

function getLocalMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function getLocalTodayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`
}

function formatDateIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m) return getLocalMonthKey()
  return getLocalMonthKey(new Date(y, m - 1 + deltaMonths, 1))
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m || m < 1 || m > 12) return ''
  return `${MONTH_NAMES[m - 1]} ${y}`
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'TBD'
  const parsed = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return String(iso)
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function computeSpanDays(startIso?: string | null, endIso?: string | null): number {
  if (!startIso) return 0
  const s = new Date(`${String(startIso).slice(0, 10)}T12:00:00`).getTime()
  const e = new Date(`${String(endIso || startIso).slice(0, 10)}T12:00:00`).getTime()
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0
  return Math.round((e - s) / 86_400_000)
}

function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return formatDateIso(new Date(y, m - 1, d + delta))
}

function collapseDatesToRanges(sortedDates: string[]): DateRangeSegment[] {
  if (sortedDates.length === 0) return []
  const ranges: DateRangeSegment[] = []
  let start = sortedDates[0]
  let prev = sortedDates[0]
  for (let i = 1; i < sortedDates.length; i += 1) {
    const cur = sortedDates[i]
    if (cur === prev) continue
    if (cur === addDaysIso(prev, 1)) {
      prev = cur
    } else {
      ranges.push({ start, end: prev })
      start = cur
      prev = cur
    }
  }
  ranges.push({ start, end: prev })
  return ranges
}

function buildMonthWeeks(monthKey: string, todayKey: string): CalendarWeekRow[] {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m) return []
  const firstOfMonth = new Date(y, m - 1, 1)
  const lastOfMonth = new Date(y, m, 0)
  const startOffset = firstOfMonth.getDay() // 0 = Sun
  const endOffset = 6 - lastOfMonth.getDay()

  const gridStart = new Date(y, m - 1, 1 - startOffset)
  const totalDays = startOffset + lastOfMonth.getDate() + endOffset
  const weeks: CalendarWeekRow[] = []

  for (let i = 0; i < totalDays; i += 7) {
    const days: CalendarDayCell[] = []
    for (let j = 0; j < 7; j += 1) {
      const dt = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i + j
      )
      const iso = formatDateIso(dt)
      days.push({
        iso,
        dayNum: dt.getDate(),
        inMonth: dt.getFullYear() === y && dt.getMonth() === m - 1,
        isToday: Boolean(todayKey && iso === todayKey),
      })
    }
    weeks.push({
      weekKey: days[0].iso,
      days,
    })
  }
  return weeks
}

function hashFallbackColor(seed: string): string {
  if (!seed) return DEFAULT_VENUE_COLOR
  let h = 0
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0
  }
  return VENUE_COLOR_SWATCHES[h % VENUE_COLOR_SWATCHES.length].hex
}

function resolveVenueBarColor(venue?: CalendarVenue, fallbackSeed = ''): string {
  const raw = String(venue?.calendar_color || '').trim()
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) {
    return normalizeHexColor(raw, DEFAULT_VENUE_COLOR)
  }
  return hashFallbackColor(fallbackSeed)
}

function getContrastTextColor(hex: string): string {
  const clean = normalizeHexColor(hex, DEFAULT_VENUE_COLOR).slice(1)
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.62 ? '#09090b' : '#ffffff'
}

function formatShowBarLabel(show: QuickPreviewShow): string {
  const name = String(show.project_name || 'Untitled Job').trim()
  const jobNum = String(show.job_number || '').trim()
  if (!jobNum) return name
  if (name.toLowerCase().includes(jobNum.toLowerCase())) return name
  return `${name} ${jobNum}`
}

function computeMonogram(org: OrgSettingsInfo | null): string {
  const explicit = org?.badge_monogram?.trim()
  if (explicit) return explicit.slice(0, 3).toUpperCase()
  const name = org?.org_name?.trim() || ''
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase() || 'CAL'
}

function isActiveShowStatus(status?: string | null): boolean {
  return !EXCLUDED_STATUSES.has(String(status || '').trim().toLowerCase())
}

function statusBadgeClass(status?: string | null): string {
  const s = String(status || '').trim().toLowerCase()
  if (s === 'open' || s === 'active') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
  if (s === 'in progress') return 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
  if (s === 'completed') return 'bg-zinc-700/80 text-zinc-300 border-zinc-600'
  return 'bg-amber-500/20 text-amber-200 border-amber-500/40'
}

export default function CalendarPage() {
  const router = useRouter()
  const prefetchedShowIds = useRef<Set<string>>(new Set())
  const [month, setMonth] = useState('')
  const [todayKey, setTodayKey] = useState('')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [employerFilter, setEmployerFilter] = useState('')
  const [venueFilter, setVenueFilter] = useState('')
  const [hideTestJobs, setHideTestJobs] = useState(false)

  const [orgSettings, setOrgSettings] = useState<OrgSettingsInfo | null>(null)
  const [logoLoadFailed, setLogoLoadFailed] = useState(false)
  const [userRole, setUserRole] = useState<CalendarUserRole>('tech')
  const [togglingCalls, setTogglingCalls] = useState(false)
  const [employers, setEmployers] = useState<CalendarEmployer[]>([])
  const [venues, setVenues] = useState<CalendarVenue[]>([])
  const [yearBounds, setYearBounds] = useState<{ minYear: number; maxYear: number }>({
    minYear: 2020,
    maxYear: 2028,
  })

  const [monthShows, setMonthShows] = useState<QuickPreviewShow[]>([])
  const [monthCalls, setMonthCalls] = useState<MonthLaborCall[]>([])
  const [prevAdjacent, setPrevAdjacent] = useState<AdjacentShowRef | null>(null)
  const [nextAdjacent, setNextAdjacent] = useState<AdjacentShowRef | null>(null)
  const [loadingMonth, setLoadingMonth] = useState(true)
  const [previewShow, setPreviewShow] = useState<QuickPreviewShow | null>(null)
  const [refErr, setRefErr] = useState<string | null>(null)
  const [monthErr, setMonthErr] = useState<string | null>(null)

  const isAdmin = userRole === 'admin'
  const isStaff = userRole === 'admin' || userRole === 'dispatcher' || userRole === 'steward'

  const prefetchShowTargets = (showId: string) => {
    if (!showId || prefetchedShowIds.current.has(showId)) return
    prefetchedShowIds.current.add(showId)
    router.prefetch(`/calendar/${showId}/calls`)
    if (isStaff) {
      router.prefetch(`/dispatch/${showId}`)
      router.prefetch(`/steward/${showId}`)
    }
  }

  // Resolve user role cleanly (admin / dispatcher / steward / tech)
  useEffect(() => {
    let active = true
    const resolveRole = async () => {
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      if (isLocalhost) {
        if (active) setUserRole('admin')
        return
      }
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (active) setUserRole('tech')
        return
      }
      const appRole = String(user.app_metadata?.role || '').toLowerCase()
      if (appRole === 'admin' || appRole === 'dispatcher' || appRole === 'steward') {
        if (active) setUserRole(appRole)
        return
      }
      if (user.email) {
        const { data: cm, error } = await supabase
          .from('crew_members')
          .select('is_admin, role')
          .ilike('email', user.email)
          .limit(1)
          .maybeSingle()
        if (!error && cm) {
          if (cm.is_admin === true || String(cm.role || '').toLowerCase() === 'admin') {
            if (active) setUserRole('admin')
            return
          }
          const r = String(cm.role || '').toLowerCase()
          if (r === 'dispatcher' || r === 'steward') {
            if (active) setUserRole(r)
            return
          }
        }
      }
      if (active) setUserRole('tech')
    }
    void resolveRole()
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void resolveRole()
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  // Initialize local current month/day and load reference tables (cached per session)
  useEffect(() => {
    let active = true

    ;(async () => {
      await Promise.resolve()
      if (!active) return

      const now = new Date()
      const currentYear = now.getFullYear()
      setMonth(getLocalMonthKey(now))
      setTodayKey(getLocalTodayKey(now))

      let hydratedFromCache = false
      try {
        const raw = window.sessionStorage.getItem(CAL_REF_CACHE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as {
            orgSettings?: OrgSettingsInfo | null
            employers?: CalendarEmployer[]
            venues?: CalendarVenue[]
            yearBounds?: { minYear: number; maxYear: number }
          }
          if (parsed && Array.isArray(parsed.venues) && parsed.venues.length > 0) {
            if (parsed.orgSettings) {
              setOrgSettings(parsed.orgSettings)
              setLogoLoadFailed(false)
            }
            setEmployers(parsed.employers || [])
            setVenues(parsed.venues)
            if (parsed.yearBounds) setYearBounds(parsed.yearBounds)
            hydratedFromCache = true
          }
        }
      } catch {
        // Ignore storage errors
      }

      if (hydratedFromCache) return

      const [orgRes, empRes, venRes, earliestRes, latestRes] = await Promise.all([
        supabase
          .from('org_settings')
          .select('id, org_name, local_code, logo_url, badge_monogram, show_calendar_calls, test_job_prefix')
          .limit(1)
          .maybeSingle(),
        supabase
          .from('employers')
          .select('id, legal_name, calendar_color')
          .order('legal_name')
          .limit(2000),
        supabase
          .from('venues')
          .select(
            'id, venue_name, address, phone, dock_instructions, parking_instructions, latitude, longitude, map_url, calendar_color'
          )
          .order('venue_name')
          .limit(2000),
        supabase
          .from('shows')
          .select('start_date')
          .not('status', 'in', '("deleted","cancelled","archived","DELETED","CANCELLED","ARCHIVED")')
          .order('start_date', { ascending: true })
          .limit(1),
        supabase
          .from('shows')
          .select('start_date')
          .not('status', 'in', '("deleted","cancelled","archived","DELETED","CANCELLED","ARCHIVED")')
          .order('start_date', { ascending: false })
          .limit(1),
      ])

      if (!active) return

      const errs: string[] = []
      if (orgRes.error) errs.push(`Org settings error: ${orgRes.error.message}`)
      if (empRes.error) errs.push(`Employers error: ${empRes.error.message}`)
      if (venRes.error) errs.push(`Venues error: ${venRes.error.message}`)
      if (earliestRes.error) errs.push(`Date range error: ${earliestRes.error.message}`)
      if (latestRes.error) errs.push(`Latest show range error: ${latestRes.error.message}`)
      setRefErr(errs.length > 0 ? errs.join(' | ') : null)

      const nextOrg = (orgRes.data as OrgSettingsInfo | null) || null
      const nextEmployers = (empRes.data || []) as CalendarEmployer[]
      const nextVenues = (venRes.data || []) as CalendarVenue[]

      if (nextOrg) {
        setOrgSettings(nextOrg)
        setLogoLoadFailed(false)
      }
      setEmployers(nextEmployers)
      setVenues(nextVenues)

      const earliestYear = Number(String(earliestRes.data?.[0]?.start_date || '').slice(0, 4))
      const latestYear = Number(String(latestRes.data?.[0]?.start_date || '').slice(0, 4))
      const nextBounds = {
        minYear:
          Number.isFinite(earliestYear) && earliestYear >= 1990 ? earliestYear : currentYear - 5,
        maxYear: Math.max(
          currentYear + 2,
          Number.isFinite(latestYear) && latestYear >= 1990 ? latestYear : currentYear + 2
        ),
      }
      setYearBounds(nextBounds)

      if (errs.length === 0 && nextVenues.length > 0) {
        try {
          window.sessionStorage.setItem(
            CAL_REF_CACHE_KEY,
            JSON.stringify({
              orgSettings: nextOrg,
              employers: nextEmployers,
              venues: nextVenues,
              yearBounds: nextBounds,
            })
          )
        } catch {
          // Ignore storage quota errors
        }
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const weeks = useMemo(() => (month ? buildMonthWeeks(month, todayKey) : []), [month, todayKey])

  // Load shows & labor_calls across the full visible month grid (leading..trailing week boundaries)
  useEffect(() => {
    if (!month || weeks.length === 0) return
    const [y, m] = month.split('-').map(Number)
    if (!y || !m) return

    let active = true

    const gridStartIso = weeks[0].days[0].iso
    const gridEndIso = weeks[weeks.length - 1].days[6].iso
    const daysCount = new Date(y, m, 0).getDate()
    const mm = String(m).padStart(2, '0')
    const monthStart = `${y}-${mm}-01`
    const monthEnd = `${y}-${mm}-${String(daysCount).padStart(2, '0')}`

    const [gsY, gsM, gsD] = gridStartIso.split('-').map(Number)
    const [geY, geM, geD] = gridEndIso.split('-').map(Number)
    const callRangeStart = new Date(gsY, gsM - 1, gsD - 1, 0, 0, 0, 0).toISOString()
    const callRangeEnd = new Date(geY, geM - 1, geD + 1, 23, 59, 59, 999).toISOString()

    ;(async () => {
      await Promise.resolve()
      if (!active) return
      setLoadingMonth(true)
      setMonthErr(null)

      const [showsRes, callsRes, prevRes, nextRes] = await Promise.all([
        supabase
          .from('shows')
          .select(CAL_SHOW_COLS)
          .lte('start_date', gridEndIso)
          .gte('end_date', gridStartIso)
          .order('start_date', { ascending: true })
          .limit(1000),
        supabase
          .from('labor_calls')
          .select(`id, show_id, call_start, call_end, call_phase, headcount_needed, shows(${CAL_SHOW_COLS})`)
          .is('cancelled_at', null)
          .gte('call_start', callRangeStart)
          .lte('call_start', callRangeEnd)
          .order('call_start', { ascending: true })
          .limit(5000),
        supabase
          .from('shows')
          .select('id, project_name, start_date')
          .not('status', 'in', '("deleted","cancelled","archived","DELETED","CANCELLED","ARCHIVED")')
          .lt('start_date', monthStart)
          .order('start_date', { ascending: false })
          .limit(1),
        supabase
          .from('shows')
          .select('id, project_name, start_date')
          .not('status', 'in', '("deleted","cancelled","archived","DELETED","CANCELLED","ARCHIVED")')
          .gt('start_date', monthEnd)
          .order('start_date', { ascending: true })
          .limit(1),
      ])

      if (!active) return

      const errs: string[] = []
      if (showsRes.error) errs.push(`Shows load error: ${showsRes.error.message}`)
      if (callsRes.error) errs.push(`Labor calls load error: ${callsRes.error.message}`)
      if (prevRes.error) errs.push(`Previous show lookup error: ${prevRes.error.message}`)
      if (nextRes.error) errs.push(`Next show lookup error: ${nextRes.error.message}`)

      const baseShows = ((showsRes.data || []) as QuickPreviewShow[]).filter((s) =>
        isActiveShowStatus(s.status)
      )
      const callsInGrid = ((callsRes.data || []) as MonthLaborCall[]).filter((c) => {
        const dk = toLocalDateKey(c.call_start)
        return dk >= gridStartIso && dk <= gridEndIso
      })

      const showMap = new Map<string, QuickPreviewShow>(baseShows.map((s) => [String(s.id), s]))
      for (const c of callsInGrid) {
        const embeddedShow = Array.isArray(c.shows) ? c.shows[0] : c.shows
        if (embeddedShow?.id && !showMap.has(String(embeddedShow.id)) && isActiveShowStatus(embeddedShow.status)) {
          showMap.set(String(embeddedShow.id), embeddedShow)
        }
      }

      const mergedShows = Array.from(showMap.values()).sort(
        (a, b) =>
          String(a.start_date || '').localeCompare(String(b.start_date || '')) ||
          String(a.project_name || '').localeCompare(String(b.project_name || ''))
      )

      setMonthShows(mergedShows)
      setMonthCalls(callsInGrid)
      setPrevAdjacent((prevRes.data?.[0] as AdjacentShowRef | undefined) || null)
      setNextAdjacent((nextRes.data?.[0] as AdjacentShowRef | undefined) || null)
      setMonthErr(errs.length > 0 ? errs.join(' | ') : null)
      setLoadingMonth(false)
    })()

    return () => {
      active = false
    }
  }, [month, weeks])

  const empMap = useMemo(() => new Map(employers.map((e) => [String(e.id), e])), [employers])
  const venMap = useMemo(() => new Map(venues.map((v) => [String(v.id), v])), [venues])

  const [y, m] = month ? month.split('-').map(Number) : [0, 0]
  const daysInMonth = y && m ? new Date(y, m, 0).getDate() : 0
  const monthStartIso = y && m ? `${month}-01` : ''
  const monthEndIso = y && m ? `${month}-${String(daysInMonth).padStart(2, '0')}` : ''

  // Compute effective continuous date ranges for each show in the visible grid
  const activeCalendarShows = useMemo<ActiveCalendarShow[]>(() => {
    if (!month || weeks.length === 0) return []
    const gridStartIso = weeks[0].days[0].iso
    const gridEndIso = weeks[weeks.length - 1].days[6].iso

    const callsByShow = new Map<string, MonthLaborCall[]>()
    for (const c of monthCalls) {
      const sid = String(c.show_id)
      const list = callsByShow.get(sid) || []
      list.push(c)
      callsByShow.set(sid, list)
    }

    const result: ActiveCalendarShow[] = []
    for (const s of monthShows) {
      const sid = String(s.id)
      const sCalls = callsByShow.get(sid) || []
      const callDates = Array.from(
        new Set(
          sCalls
            .map((c) => toLocalDateKey(c.call_start))
            .filter((dk) => dk >= gridStartIso && dk <= gridEndIso)
        )
      ).sort()

      const startIso = s.start_date ? String(s.start_date).slice(0, 10) : ''
      const endIso = s.end_date ? String(s.end_date).slice(0, 10) : startIso
      const spanDays = computeSpanDays(startIso, endIso)

      let ranges: DateRangeSegment[] = []
      if (startIso && spanDays <= MAX_SPAN_DAYS_WITHOUT_CALLS) {
        let effStart = startIso
        let effEnd = endIso >= startIso ? endIso : startIso
        if (callDates.length > 0) {
          if (callDates[0] < effStart) effStart = callDates[0]
          if (callDates[callDates.length - 1] > effEnd) effEnd = callDates[callDates.length - 1]
        }
        if (effStart <= gridEndIso && effEnd >= gridStartIso) {
          ranges = [{ start: effStart, end: effEnd }]
        }
      } else if (callDates.length > 0) {
        ranges = collapseDatesToRanges(callDates)
      } else if (startIso && startIso >= gridStartIso && startIso <= gridEndIso) {
        ranges = [{ start: startIso, end: startIso }]
      }

      if (ranges.length === 0) continue

      const overlapsSelectedMonth = ranges.some(
        (r) => r.start <= monthEndIso && r.end >= monthStartIso
      )
      const firstDateInMonth =
        ranges.find((r) => r.end >= monthStartIso)?.start || ranges[0].start
      const earliestCall = sCalls[0]?.call_start
        ? formatTimeDisplay(sCalls[0].call_start, '08:00')
        : null

      result.push({
        show: s,
        ranges,
        totalCallsInView: sCalls.length,
        totalHeadcountInView: sCalls.reduce(
          (sum, c) => sum + Math.max(1, Number(c.headcount_needed) || 1),
          0
        ),
        firstDateInMonth,
        earliestCallTime: earliestCall,
        overlapsSelectedMonth,
      })
    }

    return result.sort(
      (a, b) =>
        a.firstDateInMonth.localeCompare(b.firstDateInMonth) ||
        String(a.show.project_name || '').localeCompare(String(b.show.project_name || ''))
    )
  }, [month, weeks, monthShows, monthCalls, monthStartIso, monthEndIso])

  const testPrefix = normalizeTestPrefix(orgSettings?.test_job_prefix)

  const selectedMonthShows = useMemo(
    () => activeCalendarShows.filter((e) => e.overlapsSelectedMonth),
    [activeCalendarShows]
  )

  const monthTestJobsCount = useMemo(
    () =>
      selectedMonthShows.filter((e) =>
        matchesTestJobForCleanup(String(e.show.project_name || ''), testPrefix)
      ).length,
    [selectedMonthShows, testPrefix]
  )

  const filteredGridShows = useMemo(() => {
    return activeCalendarShows.filter((entry) => {
      if (hideTestJobs && matchesTestJobForCleanup(String(entry.show.project_name || ''), testPrefix)) return false
      if (employerFilter && String(entry.show.employer_id || '') !== employerFilter) return false
      if (venueFilter && String(entry.show.venue_id || '') !== venueFilter) return false
      return true
    })
  }, [activeCalendarShows, hideTestJobs, testPrefix, employerFilter, venueFilter])

  const filteredSelectedMonthShows = useMemo(
    () => filteredGridShows.filter((e) => e.overlapsSelectedMonth),
    [filteredGridShows]
  )

  // Compute week-segment spanning bars packed into tight vertical tracks for each week row
  const packedWeeks = useMemo(() => {
    return weeks.map((week) => {
      const weekStart = week.days[0].iso
      const weekEnd = week.days[6].iso
      const colByIso = new Map(week.days.map((d, idx) => [d.iso, idx + 1]))

      const rawSegments: Array<Omit<PackedWeekSegment, 'track'>> = []
      for (const entry of filteredGridShows) {
        const s = entry.show
        const ven = s.venue_id ? venMap.get(String(s.venue_id)) : undefined
        const barColor = resolveVenueBarColor(ven, String(s.venue_id || s.id))
        const textColor = getContrastTextColor(barColor)
        const label = formatShowBarLabel(s)
        const venueName = ven?.venue_name || 'Venue TBD'

        entry.ranges.forEach((range, rIdx) => {
          if (range.start > weekEnd || range.end < weekStart) return
          const clippedStart = range.start < weekStart ? weekStart : range.start
          const clippedEnd = range.end > weekEnd ? weekEnd : range.end
          const startCol = colByIso.get(clippedStart) || 1
          const endCol = colByIso.get(clippedEnd) || 7

          rawSegments.push({
            key: `${week.weekKey}::${s.id}::${rIdx}`,
            show: s,
            startCol,
            endCol,
            continuesLeft: range.start < weekStart,
            continuesRight: range.end > weekEnd,
            barColor,
            textColor,
            label,
            venueName,
          })
        })
      }

      // Sort by start column ASC, longer multi-day bars first, then alphabetical
      rawSegments.sort((a, b) => {
        if (a.startCol !== b.startCol) return a.startCol - b.startCol
        const spanDiff = b.endCol - b.startCol - (a.endCol - a.startCol)
        if (spanDiff !== 0) return spanDiff
        return a.label.localeCompare(b.label)
      })

      const trackEnds: number[] = []
      const segments: PackedWeekSegment[] = []

      for (const seg of rawSegments) {
        let track = trackEnds.findIndex((lastCol) => lastCol < seg.startCol)
        if (track === -1) {
          track = trackEnds.length
          trackEnds.push(seg.endCol)
        } else {
          trackEnds[track] = seg.endCol
        }
        segments.push({ ...seg, track })
      }

      return {
        week,
        segments,
        trackCount: trackEnds.length,
      }
    })
  }, [weeks, filteredGridShows, venMap])

  // Build unique venue color legend entries for the selected month
  const venueLegendItems = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; color: string; count: number }>()
    for (const entry of selectedMonthShows) {
      const vid = entry.show.venue_id ? String(entry.show.venue_id) : ''
      const key = vid || '__unassigned__'
      const ven = vid ? venMap.get(vid) : undefined
      const existing = counts.get(key)
      if (existing) {
        existing.count += 1
      } else {
        counts.set(key, {
          id: vid,
          name: ven?.venue_name || 'Venue TBD',
          color: resolveVenueBarColor(ven, vid || '__unassigned__'),
          count: 1,
        })
      }
    }
    return Array.from(counts.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [selectedMonthShows, venMap])

  const yearOptions = useMemo(() => {
    const minY = Math.min(yearBounds.minYear, y || yearBounds.minYear)
    const maxY = Math.max(yearBounds.maxYear, y || yearBounds.maxYear)
    const out: number[] = []
    for (let yr = maxY; yr >= minY; yr -= 1) {
      out.push(yr)
    }
    return out
  }, [yearBounds, y])

  const combinedErr = [refErr, monthErr].filter(Boolean).join(' | ')
  const hasFilters = Boolean(employerFilter || venueFilter)
  const showCalendarCalls = orgSettings?.show_calendar_calls !== false
  const canViewCalls = showCalendarCalls || isStaff
  const showLogoImg = Boolean(orgSettings?.logo_url?.trim()) && !logoLoadFailed
  const orgNameDisplay = orgSettings?.org_name?.trim() || ''
  const localCodeDisplay = orgSettings?.local_code?.trim() || ''
  const showLocalCodePill =
    Boolean(localCodeDisplay) &&
    !orgNameDisplay.toLowerCase().includes(localCodeDisplay.toLowerCase())
  const monogram = computeMonogram(orgSettings)

  const handleToggleCalendarCalls = async () => {
    if (!isAdmin || !orgSettings?.id || togglingCalls) return
    const nextVal = !showCalendarCalls
    setTogglingCalls(true)
    setRefErr(null)
    const { error } = await supabase
      .from('org_settings')
      .update({ show_calendar_calls: nextVal })
      .eq('id', orgSettings.id)
    setTogglingCalls(false)
    if (error) {
      setRefErr(`Failed updating calendar calls visibility: ${error.message}`)
      return
    }
    setOrgSettings((prev) => {
      const next = prev ? { ...prev, show_calendar_calls: nextVal } : prev
      try {
        const raw = window.sessionStorage.getItem(CAL_REF_CACHE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw)
          parsed.orgSettings = next
          window.sessionStorage.setItem(CAL_REF_CACHE_KEY, JSON.stringify(parsed))
        }
      } catch {}
      return next
    })
  }

  const handleSelectMonthIndex = (nextMonthIdx: number) => {
    const targetYear = y || yearOptions[0] || 2026
    setMonth(`${targetYear}-${String(nextMonthIdx + 1).padStart(2, '0')}`)
  }

  const handleSelectYear = (nextYear: number) => {
    const targetMonth = m || 1
    setMonth(`${nextYear}-${String(targetMonth).padStart(2, '0')}`)
  }

  const renderEmptyMonthNotice = () => {
    if (loadingMonth || filteredSelectedMonthShows.length > 0) return null

    if (hasFilters && selectedMonthShows.length > 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100">
          <div>
            <div className="font-bold text-amber-200">
              No shows match the active Employer / Venue filters in {formatMonthLabel(month)}.
            </div>
            <div className="text-[11px] text-amber-200/80">
              {selectedMonthShows.length} show{selectedMonthShows.length === 1 ? '' : 's'} exist in
              this month without filters.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setEmployerFilter('')
              setVenueFilter('')
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </button>
        </div>
      )
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-500/40 bg-zinc-900/90 px-4 py-3.5 text-xs">
        <div className="space-y-0.5">
          <div className="font-bold text-white">
            No scheduled shows in {formatMonthLabel(month) || 'this month'}
          </div>
          <div className="text-[11px] text-zinc-400">
            Jump directly to an adjacent month with scheduled jobs, or switch months above.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {nextAdjacent && (
            <button
              type="button"
              onClick={() => setMonth(nextAdjacent.start_date.slice(0, 7))}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
            >
              <span>
                Jump to Next Show ({formatMonthLabel(nextAdjacent.start_date.slice(0, 7))})
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          {prevAdjacent && (
            <button
              type="button"
              onClick={() => setMonth(prevAdjacent.start_date.slice(0, 7))}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-950/60 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900"
            >
              <span>
                Jump to Latest Show ({formatMonthLabel(prevAdjacent.start_date.slice(0, 7))})
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Header with Configurable Union Logo, Org Name, Navigation & Controls */}
      <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/95 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Union Logo + Configurable Org Name + Active Month */}
          <div className="flex min-w-0 items-center gap-3">
            {showLogoImg ? (
              <div className="flex h-12 shrink-0 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-950 px-2 py-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={orgSettings!.logo_url!}
                  alt={orgNameDisplay || 'Union Logo'}
                  onError={() => setLogoLoadFailed(true)}
                  className="max-h-10 max-w-[140px] object-contain"
                />
              </div>
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-sm font-black tracking-wide text-amber-300">
                {monogram}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {orgNameDisplay && (
                  <h1 className="truncate text-lg font-bold text-white">{orgNameDisplay}</h1>
                )}
                {showLocalCodePill && (
                  <span className="rounded border border-cyan-500/40 bg-cyan-950/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                    {localCodeDisplay}
                  </span>
                )}
                {month && (
                  <span className="rounded bg-zinc-950 px-2.5 py-0.5 text-sm font-bold text-amber-300">
                    {formatMonthLabel(month)}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                {loadingMonth
                  ? 'Loading schedule...'
                  : `${filteredSelectedMonthShows.length} show${
                      filteredSelectedMonthShows.length === 1 ? '' : 's'
                    } in ${formatMonthLabel(month)} \u2022 Click any job bar to view calls & assigned crew`}
              </p>
            </div>
          </div>

          {/* Admin Show/Hide Calls Toggle + View Mode Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && orgSettings?.id && (
              <button
                type="button"
                disabled={togglingCalls}
                onClick={() => void handleToggleCalendarCalls()}
                title="Control whether call schedules and assigned crew are visible to non-admin users on /calendar"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                  showCalendarCalls
                    ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70'
                    : 'border-amber-500/50 bg-amber-950/60 text-amber-200 hover:bg-amber-900/70'
                }`}
              >
                {showCalendarCalls ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Calls: Shown</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Calls: Hidden</span>
                  </>
                )}
              </button>
            )}

            <div className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                  viewMode === 'grid'
                    ? 'bg-cyan-500 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Month Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                  viewMode === 'list'
                    ? 'bg-cyan-500 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Upcoming List
              </button>
            </div>
          </div>
        </div>

        {/* Navigation + Filters Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMonth((prev) => shiftMonthKey(prev || getLocalMonthKey(), -1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-cyan-500/50 hover:bg-zinc-800 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => setMonth(getLocalMonthKey())}
              className="rounded border border-amber-500/50 bg-amber-950/50 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-900/70"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setMonth((prev) => shiftMonthKey(prev || getLocalMonthKey(), 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-cyan-500/50 hover:bg-zinc-800 hover:text-white"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>

            <div className="ml-1 flex items-center gap-1.5">
              <select
                aria-label="Select Month"
                value={m ? m - 1 : 0}
                onChange={(e) => handleSelectMonthIndex(Number(e.target.value))}
                className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
              >
                {MONTH_NAMES.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Select Year"
                value={y || yearOptions[0] || ''}
                onChange={(e) => handleSelectYear(Number(e.target.value))}
                className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs font-semibold text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Employer & Venue Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400">
              <Filter className="h-3 w-3" />
              Filter:
            </span>
            <select
              aria-label="Filter by Employer"
              value={employerFilter}
              onChange={(e) => setEmployerFilter(e.target.value)}
              className="max-w-[190px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            >
              <option value="">All Employers</option>
              {employers.map((emp) => (
                <option key={emp.id} value={String(emp.id)}>
                  {emp.legal_name || 'Unnamed Employer'}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Venue"
              value={venueFilter}
              onChange={(e) => setVenueFilter(e.target.value)}
              className="max-w-[190px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-cyan-400 focus:outline-none"
            >
              <option value="">All Venues</option>
              {venues.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {v.venue_name || 'Unnamed Venue'}
                </option>
              ))}
            </select>

            <label
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-semibold transition ${
                hideTestJobs
                  ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-amber-500/50'
              }`}
            >
              <input
                type="checkbox"
                checked={hideTestJobs}
                onChange={(e) => setHideTestJobs(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Hide Test Jobs{monthTestJobsCount > 0 ? ` (${monthTestJobsCount})` : ''}</span>
            </label>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setEmployerFilter('')
                  setVenueFilter('')
                }}
                className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {combinedErr && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200">
          {combinedErr}
        </div>
      )}

      {/* Venue Color Legend Filter Pills */}
      {venueLegendItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs">
          <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-zinc-400">
            <MapPin className="h-3 w-3 text-cyan-400" />
            Venues:
          </span>
          {venueLegendItems.map((item) => {
            const isSelected = Boolean(item.id && venueFilter === item.id)
            return (
              <button
                key={item.id || item.name}
                type="button"
                disabled={!item.id}
                onClick={() => {
                  if (!item.id) return
                  setVenueFilter((prev) => (prev === item.id ? '' : item.id))
                }}
                title={
                  item.id
                    ? isSelected
                      ? `Clear ${item.name} filter`
                      : `Filter by ${item.name}`
                    : 'Shows without an assigned venue'
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-950/70 text-white'
                    : 'border-zinc-700/80 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
                } disabled:cursor-default`}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '9999px',
                    backgroundColor: item.color,
                    display: 'inline-block',
                    flexShrink: 0,
                  }}
                />
                <span className="max-w-[180px] truncate">{item.name}</span>
                <span className="font-mono text-[10px] text-zinc-400">({item.count})</span>
              </button>
            )
          })}
        </div>
      )}

      {renderEmptyMonthNotice()}

      {/* Call Steward Multi-Day Spanning Week-Row Monthly Grid */}
      {viewMode === 'grid' && (
        <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 shadow-xl">
          {/* Weekday Column Header Row */}
          <div className="grid grid-cols-7 divide-x divide-zinc-800 border-b border-zinc-800 bg-zinc-900">
            {WEEKDAY_LABELS.map((dayName) => (
              <div
                key={dayName}
                className="px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-zinc-300"
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Non-Blocking Loading Skeleton before initial month weeks mount */}
          {packedWeeks.length === 0 ? (
            <div className="divide-y divide-zinc-800 animate-pulse">
              {Array.from({ length: 5 }).map((_, wIdx) => (
                <div key={wIdx} className="grid grid-cols-7 divide-x divide-zinc-800/80">
                  {Array.from({ length: 7 }).map((__, dIdx) => (
                    <div key={dIdx} className="h-24 p-2 space-y-1.5">
                      <div className="ml-auto h-3 w-4 rounded bg-zinc-800" />
                      <div className="h-4 w-full rounded bg-zinc-900" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
          /* Week Rows */
          <div className="divide-y divide-zinc-800">
            {packedWeeks.map(({ week, segments, trackCount }) => {
              const tracksMinHeight = Math.max(76, trackCount * 24 + 8)
              return (
                <div key={week.weekKey} className="relative bg-zinc-950">
                  {/* Vertical 7-Column Background Grid Lines */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid grid-cols-7 divide-x divide-zinc-800/90"
                  >
                    {week.days.map((day) => (
                      <div
                        key={day.iso}
                        className={
                          day.isToday
                            ? 'bg-amber-500/[0.06]'
                            : day.inMonth
                              ? 'bg-zinc-950'
                              : 'bg-zinc-900/40'
                        }
                      />
                    ))}
                  </div>

                  {/* Crisp Right-Aligned Day-Number Header Strip */}
                  <div className="relative z-10 grid grid-cols-7 divide-x divide-zinc-800/90 border-b border-zinc-800/60">
                    {week.days.map((day) => (
                      <div
                        key={day.iso}
                        className="flex items-center justify-end px-1.5 py-0.5 font-mono text-[11px]"
                      >
                        <span
                          className={
                            day.isToday
                              ? 'rounded bg-amber-400 px-1.5 py-0.2 font-extrabold text-zinc-950'
                              : day.inMonth
                                ? 'font-bold text-zinc-300'
                                : 'font-normal text-zinc-600'
                          }
                        >
                          {day.dayNum}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Spanning Job Bars Track Grid */}
                  <div
                    className="relative z-10"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                      gridAutoRows: '22px',
                      rowGap: '2px',
                      columnGap: '2px',
                      padding: '3px 2px 5px',
                      minHeight: `${tracksMinHeight}px`,
                    }}
                  >
                    {segments.map((seg) => (
                      <button
                        key={seg.key}
                        type="button"
                        onMouseEnter={() => prefetchShowTargets(String(seg.show.id))}
                        onFocus={() => prefetchShowTargets(String(seg.show.id))}
                        onClick={() => setPreviewShow(seg.show)}
                        title={`${seg.label} • ${seg.venueName} (${formatShortDate(
                          seg.show.start_date
                        )}${
                          seg.show.end_date && seg.show.end_date !== seg.show.start_date
                            ? ` – ${formatShortDate(seg.show.end_date)}`
                            : ''
                        })`}
                        style={{
                          gridColumn: `${seg.startCol} / ${seg.endCol + 1}`,
                          gridRow: `${seg.track + 1}`,
                          height: '22px',
                          lineHeight: '22px',
                          backgroundColor: seg.barColor,
                          color: seg.textColor,
                          borderTopLeftRadius: seg.continuesLeft ? '0px' : '4px',
                          borderBottomLeftRadius: seg.continuesLeft ? '0px' : '4px',
                          borderTopRightRadius: seg.continuesRight ? '0px' : '4px',
                          borderBottomRightRadius: seg.continuesRight ? '0px' : '4px',
                          padding: '0 6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                          overflow: 'hidden',
                          cursor: 'pointer',
                          border: 0,
                          textAlign: 'left',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                        className="shadow-sm transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-white/80"
                      >
                        {seg.continuesLeft && (
                          <span aria-hidden="true" style={{ opacity: 0.75, flexShrink: 0 }}>
                            ‹
                          </span>
                        )}
                        {matchesTestJobForCleanup(String(seg.show.project_name || ''), testPrefix) && (
                          <span className="shrink-0 rounded bg-amber-400 px-1 py-0 text-[9px] font-black uppercase leading-tight text-slate-950">
                            TEST
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate">{seg.label}</span>
                        {seg.continuesRight && (
                          <span aria-hidden="true" style={{ opacity: 0.75, flexShrink: 0 }}>
                            ›
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          )}
        </div>
      )}

      {/* Upcoming List View */}
      {viewMode === 'list' && (
        <div className="space-y-2">
          {loadingMonth ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 py-10 text-center text-xs text-zinc-400">
              Loading shows for {formatMonthLabel(month)}...
            </div>
          ) : (
            filteredSelectedMonthShows.map((entry) => {
              const s = entry.show
              const emp = s.employer_id ? empMap.get(String(s.employer_id)) : undefined
              const ven = s.venue_id ? venMap.get(String(s.venue_id)) : undefined
              const color = resolveVenueBarColor(ven, String(s.venue_id || s.id))

              return (
                <div
                  key={s.id}
                  onMouseEnter={() => prefetchShowTargets(String(s.id))}
                  onFocus={() => prefetchShowTargets(String(s.id))}
                  onClick={() => setPreviewShow(s)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setPreviewShow(s)
                    }
                  }}
                  style={{ borderLeftColor: color }}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 border-l-4 bg-zinc-950 p-3 text-xs transition hover:border-cyan-500/50 hover:bg-zinc-900"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {matchesTestJobForCleanup(String(s.project_name || ''), testPrefix) && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase text-slate-950">
                          TEST
                        </span>
                      )}
                      {s.job_number && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          #{s.job_number}
                        </span>
                      )}
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(
                          s.status
                        )}`}
                      >
                        {s.status || 'OPEN'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-200">
                        <CalendarIcon className="h-3 w-3 text-cyan-400" />
                        {formatShortDate(s.start_date)}
                        {s.end_date && s.end_date !== s.start_date
                          ? ` \u2013 ${formatShortDate(s.end_date)}`
                          : ''}
                      </span>
                      {canViewCalls && entry.earliestCallTime && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300">
                          <Clock className="h-3 w-3" />
                          {entry.earliestCallTime}
                        </span>
                      )}
                    </div>

                    <div className="truncate text-sm font-bold text-white">{s.project_name}</div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-cyan-400" />
                        <span>{emp?.legal_name || 'Employer TBD'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '9999px',
                            backgroundColor: color,
                            display: 'inline-block',
                            flexShrink: 0,
                          }}
                        />
                        <span>{ven?.venue_name || 'Venue TBD'}</span>
                      </span>
                      {canViewCalls && entry.totalCallsInView > 0 && (
                        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                          {entry.totalCallsInView} call{entry.totalCallsInView === 1 ? '' : 's'} (
                          {entry.totalHeadcountInView} crew)
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 flex-wrap items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewShow(s)}
                      className="rounded border border-zinc-600 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-700"
                    >
                      Calls
                    </button>
                    <Link
                      href={`/dispatch/${s.id}`}
                      prefetch={true}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                    >
                      <ClipboardList className="h-3.5 w-3.5" />
                      Dispatch
                    </Link>
                    <Link
                      href={`/steward/${s.id}`}
                      prefetch={true}
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Steward
                    </Link>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      <CalendarJobCallsModal
        show={previewShow}
        venue={previewShow?.venue_id ? venMap.get(String(previewShow.venue_id)) || null : null}
        venueColor={
          previewShow?.venue_id
            ? resolveVenueBarColor(
                venMap.get(String(previewShow.venue_id)),
                String(previewShow.venue_id)
              )
            : previewShow
              ? resolveVenueBarColor(undefined, String(previewShow.id))
              : null
        }
        employerName={
          previewShow?.employer_id
            ? empMap.get(String(previewShow.employer_id))?.legal_name || null
            : null
        }
        showCalendarCalls={showCalendarCalls}
        userRole={userRole}
        onVenueUpdated={(updated) => {
          if (!updated.id) return
          setVenues((prev) => {
            const next = prev.map((v) =>
              String(v.id) === String(updated.id) ? { ...v, ...updated, id: v.id } : v
            )
            try {
              const raw = window.sessionStorage.getItem(CAL_REF_CACHE_KEY)
              if (raw) {
                const parsed = JSON.parse(raw)
                parsed.venues = next
                window.sessionStorage.setItem(CAL_REF_CACHE_KEY, JSON.stringify(parsed))
              }
            } catch {}
            return next
          })
        }}
        onClose={() => setPreviewShow(null)}
      />
    </div>
  )
}
