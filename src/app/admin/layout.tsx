'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { usePathname, useRouter } from 'next/navigation'
import { normalizeRole } from '@/lib/ssnGovernance'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export function AdminRoleGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [authResolved, setAuthResolved] = useState(false)
  const [isAdminUser, setIsAdminUser] = useState(false)
  const [isDispatcherUser, setIsDispatcherUser] = useState(false)
  const [authInfo, setAuthInfo] = useState<{ email: string | null; role: string | null } | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: sessionData } = await sb.auth.getSession()
      const sessionUser = sessionData?.session?.user

      const { data: userData } = await sb.auth.getUser()
      const user = userData?.user || sessionUser

      if (!active) return

      if (!user) {
        if (active) {
          setIsAdminUser(false)
          setIsDispatcherUser(false)
          setAuthInfo({ email: null, role: null })
          setAuthResolved(true)
        }
        const redirectPath = pathname || '/admin'
        router.replace(`/login?redirect=${encodeURIComponent(redirectPath)}`)
        return
      }

      const email = user.email || null
      const localRole = typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null

      let crewRole: string | null = null
      try {
        const { data: crew } = await sb
          .from('crew_members')
          .select('role')
          .or(`auth_user_id.eq.${user.id},email.ilike.${email || 'none'}`)
          .maybeSingle()
        if (crew?.role) {
          crewRole = crew.role
        }
      } catch {
        // ignore crew error
      }

      const appMeta = (user.app_metadata || {}) as Record<string, unknown>
      const userMeta = (user.user_metadata || {}) as Record<string, unknown>
      const appMetaRole = appMeta?.role ? String(appMeta.role) : null
      const rawRole = localRole || crewRole || appMetaRole
      const resolvedRole = normalizeRole(rawRole)

      if (!active) return

      const isDispatcherFlag = Boolean(appMeta?.is_dispatcher || userMeta?.is_dispatcher)
      const admin = resolvedRole === 'ADMIN' || String(appMetaRole).toLowerCase() === 'admin'
      const dispatcher = resolvedRole === 'DISPATCHER' || isDispatcherFlag

      setAuthInfo({ email, role: resolvedRole })
      setIsAdminUser(admin)
      setIsDispatcherUser(dispatcher)
      setAuthResolved(true)
    })()

    return () => {
      active = false
    }
  }, [router, pathname])

  const isDispatchLists = pathname === '/admin/dispatch-lists' || pathname?.startsWith('/admin/dispatch-lists/')
  const isAuthorized = isAdminUser || (isDispatchLists && isDispatcherUser)

  if (!authResolved) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-slate-950 text-slate-200">
        <div className="space-y-2 text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent"></div>
          <p className="text-xs font-semibold text-slate-400">Verifying access...</p>
        </div>
      </div>
    )
  }

  if (!isAuthorized) {
    return (
      <div className="mx-auto mt-20 max-w-lg rounded-xl border border-slate-800 bg-[#1E293B] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400 font-bold text-xl">
          !
        </div>
        <h1 className="text-xl font-bold text-white">
          {isDispatchLists ? 'Dispatcher Access Required' : 'Admin Access Required'}
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          You are signed in as <span className="font-semibold text-cyan-400">{authInfo?.email || 'Unknown User'}</span> with role <span className="font-semibold text-amber-400 uppercase">{authInfo?.role || 'CREW'}</span>.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {isDispatchLists
            ? 'This dispatch lists section requires a dispatcher or administrator account. If you believe this is an error, please contact your union administrator.'
            : 'Administrative sections require an administrator account. If you believe this is an error, please contact your union administrator.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => router.push('/dispatch')}
            className="rounded-md bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Go to Dispatch
          </button>
          <button
            onClick={async () => {
              await sb.auth.signOut()
              if (typeof window !== 'undefined') {
                window.localStorage.removeItem('npware_role')
              }
              router.push('/login')
            }}
            className="rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Sign Out / Switch Account
          </button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminRoleGate>{children}</AdminRoleGate>
}
