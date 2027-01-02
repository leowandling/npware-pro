import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'

function tryExtractTokenFromSupabaseCookie(rawVal: string): string | null {
  const trimmed = rawVal.trim()
  if (!trimmed) return null

  const decodeCandidates: string[] = [trimmed]
  if (trimmed.startsWith('base64-')) {
    try {
      const decoded = Buffer.from(trimmed.slice('base64-'.length), 'base64').toString('utf8')
      decodeCandidates.unshift(decoded)
    } catch {
      // Ignore
    }
  }

  for (const candidate of decodeCandidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed[0].length > 20) {
        return parsed[0]
      }
      if (
        parsed &&
        typeof parsed === 'object' &&
        'access_token' in parsed &&
        typeof (parsed as { access_token?: unknown }).access_token === 'string'
      ) {
        return (parsed as { access_token: string }).access_token
      }
    } catch {
      // Fall through
    }
  }
  return null
}

function extractSupabaseAccessToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || ''
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i)
  if (bearerMatch?.[1]?.trim()) {
    return bearerMatch[1].trim()
  }

  const directCookie = req.cookies.get('npware_sb_token')?.value?.trim() || req.cookies.get('sb-access-token')?.value?.trim()
  if (directCookie) {
    return decodeURIComponent(directCookie)
  }

  const allCookies = req.cookies.getAll()
  const authBases = new Map<string, Map<number, string>>()
  for (const c of allCookies) {
    if (!c.name.startsWith('sb-')) continue
    const singleMatch = c.name.match(/^(sb-[^-]+-auth-token)$/)
    if (singleMatch) {
      const tok = tryExtractTokenFromSupabaseCookie(c.value)
      if (tok) return tok
    }
    const chunkMatch = c.name.match(/^(sb-[^-]+-auth-token)\.(\d+)$/)
    if (chunkMatch) {
      const base = chunkMatch[1]
      const idx = Number(chunkMatch[2])
      if (!authBases.has(base)) authBases.set(base, new Map())
      authBases.get(base)!.set(idx, c.value)
    }
  }

  for (const chunks of authBases.values()) {
    const joined = Array.from(chunks.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v)
      .join('')
    const tok = tryExtractTokenFromSupabaseCookie(joined)
    if (tok) return tok
  }

  return null
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl

  if (
    pathname === '/login' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/api/') ||
    pathname === '/availability-911' ||
    pathname === '/dispatch/911'
  ) {
    return NextResponse.next()
  }

  const loginUrl = new URL('/login', req.url)
  loginUrl.searchParams.set('redirect', `${pathname}${search || ''}`)

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.redirect(loginUrl)
  }

  const accessToken = extractSupabaseAccessToken(req)
  if (!accessToken) {
    return NextResponse.redirect(loginUrl)
  }

  const sb = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: userData, error: userErr } = await sb.auth.getUser(accessToken)
  if (userErr || !userData?.user) {
    const res = NextResponse.redirect(loginUrl)
    res.cookies.delete('npware_sb_token')
    return res
  }

  if (pathname.startsWith('/admin')) {
    const userId = userData.user.id
    const userEmail = userData.user.email || ''
    const appRole = userData.user.app_metadata?.role
    let role = appRole ? String(appRole).toLowerCase().trim() : null

    if (role !== 'admin') {
      const { data: crew } = await sb
        .from('crew_members')
        .select('role')
        .or(`auth_user_id.eq.${userId},email.ilike.${userEmail || 'none'}`)
        .maybeSingle()

      if (crew?.role) {
        role = String(crew.role).toLowerCase().trim()
      }
    }

    const appMeta = (userData.user.app_metadata || {}) as Record<string, unknown>
    const userMeta = (userData.user.user_metadata || {}) as Record<string, unknown>
    const isDispatcherFlag = Boolean(appMeta.is_dispatcher || userMeta.is_dispatcher)

    const isAdmin = role === 'admin' || String(appRole).toLowerCase().trim() === 'admin'
    const isDispatcher = role === 'dispatcher' || role === 'dispatch' || isDispatcherFlag

    const isDispatchListsPath =
      pathname === '/admin/dispatch-lists' || pathname.startsWith('/admin/dispatch-lists/')

    if (isDispatchListsPath) {
      if (!isAdmin && !isDispatcher) {
        return NextResponse.redirect(new URL('/dispatch?error=unauthorized', req.url))
      }
    } else {
      if (!isAdmin) {
        return NextResponse.redirect(new URL('/dispatch?error=admin_only', req.url))
      }
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|json|txt|xml)$).*)'],
}
