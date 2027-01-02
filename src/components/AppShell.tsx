'use client'
import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { AppDialogHost } from '@/components/AppDialogHost'
import { usePathname } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { syncCbaAuthCookie } from '@/lib/useCbaAccess'
import { HelpBubble } from '@/components/HelpBubble'
import { normalizeRole } from '@/lib/ssnGovernance'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const SIDEBAR_STORAGE_KEY = 'npware_sidebar_collapsed'
const SIDEBAR_CHANGE_EVENT = 'npware-sidebar-change'

export interface NavItem {
  label: string
  href: string
  icon: string
  help?: string
  dispatcherOrAdminOnly?: boolean
  adminOnly?: boolean
}

export interface NavCategory {
  id: string
  title: string
  help: string
  items: NavItem[]
  adminOnly?: boolean
}

interface OrgConfig {
  org_name?: string | null
  local_code?: string | null
  logo_url?: string | null
  badge_monogram?: string | null
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    id: 'dispatch',
    title: 'Dispatch & Calls',
    help: 'Labor dispatching, shift booking, and emergency callouts. Submenus: Jobs / Events, 911 Availability, Schedule, Dispatch Lists.',
    items: [
      { label: 'Jobs / Events', href: '/dispatch', icon: '\u{1F4BC}', help: 'Master dispatch board for filling show calls and managing job rosters.' },
      { label: '911 Availability', href: '/dispatch/911', icon: '\u{23F1}', help: 'Emergency standby crew list for rapid same-day call replacement.' },
      { label: 'Schedule', href: '/schedule', icon: '\u{1F4CB}', help: 'Weekly work schedule and technician shift calendar.' },
      { label: 'Dispatch Lists', href: '/admin/dispatch-lists', icon: '\u{1F4D1}', help: 'Set default booking list (like WR List) and move crew members between referral lists.', dispatcherOrAdminOnly: true },
    ],
  },
  {
    id: 'venues',
    title: 'Venues & Dates',
    help: 'Master monthly calendar, venues, and signatory employer directories. Submenus: Calendar, Employers, Venues.',
    items: [
      { label: 'Calendar', href: '/calendar', icon: '\u{1F4C5}', help: 'Monthly color-coded union calendar with show schedules and call times.' },
      { label: 'Employers', href: '/employers', icon: '\u{1F3E2}', help: 'Signatory companies, labor contractors, and billing profiles.' },
      { label: 'Venues', href: '/venues', icon: '\u{1F4CD}', help: 'Concert halls, arenas, loading dock directions, and map locations.' },
    ],
  },
  {
    id: 'crew',
    title: 'Crew & Roster',
    help: 'Union employee directory, daily call sheets, skill qualifications, and referral lists. Submenus: Employees, Daily schedule, Skills, Dispatch Lists.',
    items: [
      { label: 'Employees', href: '/crew', icon: '\u{1F465}', help: 'Full union roster, member classifications, and contact details.' },
      { label: 'Daily schedule', href: '/daily-schedule', icon: '\u{1F5D3}', help: 'Daily call sheet schedule and technician sign-in log.' },
      { label: 'Skills', href: '/skills', icon: '\u{1F527}', help: 'Master skills matrix, default pay levels, and member qualifications.' },
    ],
  },
  {
    id: 'files',
    title: 'Files & Reports',
    help: 'Union document storage, cloud drive, and 19-tile payroll reports hub. Submenus: Files, Drive, Reports.',
    items: [
      { label: 'Files', href: '/files', icon: '\u{1F4C1}', help: 'Uploaded union files, steward tear-offs, and show attachments.' },
      { label: 'Drive', href: '/drive', icon: '\u{2601}', help: 'Cloud storage folder for contract documents and agreements.' },
      { label: 'Reports', href: '/reports', icon: '\u{1F4C4}', help: '19-tile union reports hub including ABI Quick-Entry and shift counts.' },
    ],
  },
  {
    id: 'comms',
    title: 'Communications',
    help: 'SMS alerts, technician notifications, and system support. Submenus: Notify, Support, Status.',
    items: [
      { label: 'Notify', href: '/notify', icon: '\u{1F4AC}', help: 'Multi-channel broadcast messaging and dispatch SMS alerts.' },
      { label: 'Support', href: '/support', icon: '\u{2699}', help: 'Help desk documentation and system support resources.' },
      { label: 'Status', href: '/status', icon: '\u{26A0}', help: 'Platform health status and real-time database sync monitor.' },
    ],
  },
  {
    id: 'admin',
    title: 'Admin',
    help: 'Master union administration. Submenus: Master CBAs, Rate Sheets, Skills & Levels, Rules & Venues, User Security, Seniority & Dispatch Lists.',
    adminOnly: true,
    items: [
      { label: 'Admin', href: '/admin/rules', icon: '\u{1F6E0}', help: 'Configure union local settings, CBAs, rate sheets, and security.' },
    ],
  },
]

function subscribeSidebarPref(callback: () => void) {
  if (typeof window === 'undefined') return () => {}
  const handler = () => callback()
  window.addEventListener('storage', handler)
  window.addEventListener(SIDEBAR_CHANGE_EVENT, handler)
  return () => {
    window.removeEventListener('storage', handler)
    window.removeEventListener(SIDEBAR_CHANGE_EVENT, handler)
  }
}

function getSidebarPrefSnapshot(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
  } catch {
    return null
  }
}

function getSidebarPrefServerSnapshot(): string | null {
  return null
}

function computeBrandMonogram(orgCfg: OrgConfig | null): string {
  const explicit = orgCfg?.badge_monogram?.trim()
  if (explicit) return explicit.slice(0, 3).toUpperCase()
  const name = (orgCfg?.org_name || 'NPware Pro').trim()
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase() || 'NP'
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [empCount, setEmpCount] = useState(0)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isDispatcher, setIsDispatcher] = useState(false)
  const [orgCfg, setOrgCfg] = useState<OrgConfig | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [hoverTip, setHoverTip] = useState<{ label: string; top: number } | null>(null)

  const storedPref = useSyncExternalStore(
    subscribeSidebarPref,
    getSidebarPrefSnapshot,
    getSidebarPrefServerSnapshot
  )

  const collapsed =
    storedPref !== null
      ? storedPref === 'true'
      : Boolean(pathname?.startsWith('/steward/'))

  const toggleCollapsed = useCallback(() => {
    const next = !collapsed
    setHoverTip(null)
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      window.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT))
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [collapsed])

  useEffect(() => {
    let active = true
    ;(async () => {
      await Promise.resolve()
      if (!active) return
      try {
        const cached = window.sessionStorage.getItem('np_shell_org_v1')
        if (cached) {
          const parsed = JSON.parse(cached) as OrgConfig
          if (parsed) {
            setOrgCfg(parsed)
            return
          }
        }
      } catch {
        // Ignore storage errors
      }
      const { data, error } = await supabase
        .from('org_settings')
        .select('org_name,local_code,logo_url,badge_monogram')
        .limit(1)
        .maybeSingle()
      if (active && !error && data) {
        setOrgCfg(data as OrgConfig)
        try {
          window.sessionStorage.setItem('np_shell_org_v1', JSON.stringify(data))
        } catch {}
      }
    })()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    supabase
      .from('crew_members')
      .select('id', { count: 'estimated', head: true })
      .then(({ count, error }) => {
        if (active && !error && typeof count === 'number') setEmpCount(count)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const brandTitle = orgCfg?.org_name || 'NPware Pro'
    const m = pathname?.match(/^\/(dispatch|steward)\/([0-9a-fA-F-]{36})/)
    if (!m) {
      document.title = `${brandTitle} - Dispatch & Payroll`
      return
    }
    const section = m[1] === 'steward' ? 'Reconciliation' : 'Dispatch'
    let active = true
    supabase
      .from('shows')
      .select('project_name, job_number')
      .eq('id', m[2])
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data?.project_name) return
        document.title =
          data.project_name +
          (data.job_number ? ` (#${data.job_number})` : '') +
          ` - ${section}`
      })
    return () => {
      active = false
    }
  }, [pathname, orgCfg?.org_name])

  useEffect(() => {
    let active = true
    const checkRole = async () => {
      const { data: sessData } = await supabase.auth.getSession()
      syncCbaAuthCookie(sessData?.session?.access_token || null)

      const localRole = typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null
      if (localRole) {
        const norm = normalizeRole(localRole)
        if (norm === 'ADMIN') {
          if (active) {
            setIsAdmin(true)
            setIsDispatcher(false)
          }
          return
        }
        if (norm === 'DISPATCHER') {
          if (active) {
            setIsAdmin(false)
            setIsDispatcher(true)
          }
          return
        }
        if (norm === 'CREW' || localRole === 'TECH') {
          if (active) {
            setIsAdmin(false)
            setIsDispatcher(false)
          }
          return
        }
      }

      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')

      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        if (active) {
          if (isLocalhost) {
            setIsAdmin(true)
            setIsDispatcher(false)
          } else {
            setIsAdmin(false)
            setIsDispatcher(false)
          }
        }
        return
      }

      const appMeta = (user.app_metadata || {}) as Record<string, unknown>
      const userMeta = (user.user_metadata || {}) as Record<string, unknown>
      const metaRole = String(appMeta.role || userMeta.role || '')

      let crewRole: string | null = null
      if (user.email || user.id) {
        const { data: cm } = await supabase
          .from('crew_members')
          .select('role')
          .or(`auth_user_id.eq.${user.id},email.ilike.${user.email || 'none'}`)
          .limit(1)
          .maybeSingle()
        if (cm?.role) {
          crewRole = cm.role
        }
      }

      const rawRole = crewRole || metaRole
      const resolvedRole = normalizeRole(rawRole)

      const isDispatcherFlag = Boolean(appMeta.is_dispatcher || userMeta.is_dispatcher)
      const admin = resolvedRole === 'ADMIN' || metaRole.toLowerCase().trim() === 'admin'
      const dispatcher = resolvedRole === 'DISPATCHER' || isDispatcherFlag

      if (active) {
        setIsAdmin(admin)
        setIsDispatcher(dispatcher)
      }
    }

    void checkRole()
    const handleStorageChange = () => {
      void checkRole()
    }
    window.addEventListener('storage', handleStorageChange)
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      syncCbaAuthCookie(nextSession?.access_token || null); setAuthTokenCookie(nextSession?.access_token)
      void checkRole()
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileOpen])

  const visibleCategories = NAV_CATEGORIES.filter((cat) => {
    if (cat.adminOnly && !isAdmin) return false
    return true
  })
    .map((cat) => {
      const items = cat.items.filter((item) => {
        if (item.adminOnly && !isAdmin) return false
        if (item.dispatcherOrAdminOnly && !isAdmin && !isDispatcher) return false
        return true
      })
      return { ...cat, items }
    })
    .filter((cat) => cat.items.length > 0)

  const orgDisplayName = orgCfg?.org_name?.trim() || 'NPware Pro'
  const monogram = computeBrandMonogram(orgCfg)

  const renderBrandMark = () =>
    orgCfg?.logo_url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={orgCfg.logo_url}
        alt={orgDisplayName}
        className="h-6 w-6 shrink-0 rounded-full object-cover"
      />
    ) : (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-black text-slate-950">
        {monogram}
      </div>
    )

  async function handleSignOut() {
    try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
    await fetch('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin' }).catch(() => {})
    const host = window.location.hostname
    const domains = ['', `; Domain=${host}`, host.endsWith('npware.com') ? '; Domain=.npware.com' : '']
    const names = new Set(['npware_sb_token', 'sb-access-token', 'sb-refresh-token'])
    document.cookie.split(';').forEach((part) => {
      const name = part.split('=')[0]?.trim()
      if (name && (name.startsWith('sb-') || name.startsWith('npware_'))) names.add(name)
    })
    names.forEach((name) => {
      domains.forEach((dom) => {
        document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${dom}`
        document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Secure${dom}`
      })
    })
    Object.keys(window.localStorage).forEach((k) => {
      if (k.startsWith('sb-') || k === 'npware_role') window.localStorage.removeItem(k)
    })
    window.location.replace('/login')
  }

  return (
    <div className="flex min-h-screen w-full max-w-full bg-[#111827] text-slate-100">
      {/* Desktop Ultra-Slim Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-800 bg-[#18202C] transition-[width] duration-150 md:flex ${
          collapsed ? 'w-12' : 'w-48'
        }`}
      >
        <div
          className={`flex h-11 shrink-0 items-center border-b border-slate-800 ${
            collapsed ? 'justify-center px-1' : 'justify-between gap-1.5 px-2'
          }`}
        >
          {!collapsed && (
            <Link
              href="/dispatch"
              title={orgDisplayName}
              className="flex min-w-0 items-center gap-1.5 overflow-hidden"
            >
              {renderBrandMark()}
              <span className="truncate text-xs font-bold tracking-tight text-white">
                {orgDisplayName}
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-slate-700/80 bg-slate-900/80 text-xs font-bold text-amber-300 transition hover:border-amber-400/60 hover:bg-slate-800 hover:text-amber-200"
          >
            {collapsed ? '\u00BB' : '\u00AB'}
          </button>
        </div>

        <nav className="flex-1 divide-y divide-slate-800/80 overflow-y-auto px-1.5 py-1 text-xs">
          {visibleCategories.map((cat) => (
            <div key={cat.id} className="space-y-0.5 py-1.5">
              {!collapsed && (
                <div className="flex items-center justify-between px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="truncate">{cat.title}</span>
                  <HelpBubble text={cat.help} title={cat.title} align="left" />
                </div>
              )}
              {cat.items.map((item) => {
                const isDispatchLists = item.href === '/admin/dispatch-lists'
                const active = isDispatchLists
                  ? pathname === '/admin/dispatch-lists' || pathname?.startsWith('/admin/dispatch-lists/')
                  : item.href === '/admin/rules'
                    ? pathname?.startsWith('/admin') && !pathname?.startsWith('/admin/dispatch-lists')
                    : pathname === item.href ||
                      (item.href !== '/dispatch' && pathname?.startsWith(item.href))
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    onMouseEnter={(e) => {
                      if (!collapsed) return
                      const rect = e.currentTarget.getBoundingClientRect()
                      setHoverTip({ label: item.label, top: rect.top + rect.height / 2 })
                    }}
                    onMouseLeave={() => setHoverTip(null)}
                    onFocus={(e) => {
                      if (!collapsed) return
                      const rect = e.currentTarget.getBoundingClientRect()
                      setHoverTip({ label: item.label, top: rect.top + rect.height / 2 })
                    }}
                    onBlur={() => setHoverTip(null)}
                    className={`flex items-center rounded text-xs font-medium transition ${
                      collapsed
                        ? 'mx-auto h-8 w-8 justify-center px-0'
                        : 'gap-2 px-2 py-1.5'
                    } ${
                      active
                        ? 'bg-amber-500 font-bold text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="w-4 shrink-0 text-center text-[13px] leading-none">
                      {item.icon}
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-slate-800 p-2">
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/40 bg-rose-950/40 px-2 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900/60 hover:text-white"
            title="Sign out of NPware Pro"
          >
            <span>🚪</span>
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Collapsed Rail Hover Tooltip (Fixed so overflow-y-auto never clips it) */}
      {collapsed && hoverTip && (
        <div
          style={{ top: hoverTip.top }}
          className="pointer-events-none fixed left-14 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-white shadow-lg md:block"
        >
          {hoverTip.label}
        </div>
      )}

      {/* Mobile Slide-Over Nav Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation Menu"
          className="fixed inset-0 z-50 flex bg-black/70 md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false)
          }}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-52 flex-col border-r border-slate-800 bg-[#18202C] shadow-2xl"
          >
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-2.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {renderBrandMark()}
                <span className="truncate text-xs font-bold text-white">{orgDisplayName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-slate-300 hover:text-white"
              >
                &times;
              </button>
            </div>
            <nav className="flex-1 divide-y divide-slate-800/80 overflow-y-auto px-2 py-1.5 text-xs">
              {visibleCategories.map((cat) => (
                <div key={cat.id} className="space-y-0.5 py-1.5">
                  <div className="flex items-center justify-between px-2 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span className="truncate">{cat.title}</span>
                    <HelpBubble text={cat.help} title={cat.title} align="left" />
                  </div>
                  {cat.items.map((item) => {
                    const isDispatchLists = item.href === '/admin/dispatch-lists'
                    const active = isDispatchLists
                      ? pathname === '/admin/dispatch-lists' || pathname?.startsWith('/admin/dispatch-lists/')
                      : item.href === '/admin/rules'
                        ? pathname?.startsWith('/admin') && !pathname?.startsWith('/admin/dispatch-lists')
                        : pathname === item.href ||
                          (item.href !== '/dispatch' && pathname?.startsWith(item.href))
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2 rounded px-2 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'bg-amber-500 font-bold text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <span className="w-4 shrink-0 text-center text-[13px] leading-none">
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area (Expands cleanly into reclaimed sidebar width) */}
      <div className="flex min-w-0 max-w-full flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#18202C] px-3 py-1.5 text-xs sm:px-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-bold text-amber-300 hover:bg-slate-700 md:hidden"
            >
              &#9776;
            </button>
            <span className="font-bold text-white">
              {orgDisplayName}
              {orgCfg?.local_code ? ` (${orgCfg.local_code})` : ''}
            </span>
            <span className="text-slate-300">
              Active Employees: <strong className="text-cyan-400">{empCount.toLocaleString()}</strong>
            </span>
            <span className="hidden text-slate-400 lg:inline">Monthly SMS Sent: 0 X 0.009=$0.00</span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-3 text-slate-300">
            <Link href="/profile" className="hover:text-white">
              My Profile
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs font-medium text-slate-200 hover:border-rose-500/60 hover:bg-rose-950/50 hover:text-rose-200"
            >
              Sign Out
            </button>
          </div>
        </header>
        <main className="min-w-0 max-w-full flex-1 overflow-x-hidden p-3">{children}</main>
        <AppDialogHost />
      </div>
    </div>
  )
}

function setAuthTokenCookie(token: string | null | undefined) {
  if (typeof document === 'undefined') return
  const sec = window.location.protocol === 'https:' ? '; Secure' : ''
  if (token && token.trim()) {
    document.cookie = `npware_sb_token=${encodeURIComponent(token.trim())}; Path=/; Max-Age=604800; SameSite=Lax${sec}`
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#111827]">{children}</div>}>
      <ShellInner>{children}</ShellInner>
    </Suspense>
  )
}
