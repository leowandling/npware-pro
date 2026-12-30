import { NextRequest } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { extractSupabaseAccessToken } from '@/lib/cbaAccessServer'

export interface ShowNoteRow {
  id: string
  show_id: string
  note_text: string
  is_public_calendar: boolean
  created_by_name: string | null
  created_at: string
}

export interface ShowDocumentRow {
  id: string
  show_id: string
  file_name: string
  storage_path: string
  display_in_calendar: boolean
  created_by_name: string | null
  created_at: string
  is_legacy?: boolean
}

export function createServerSupabase(req?: NextRequest): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = serviceKey || anonKey
  if (!url || !key) {
    throw new Error('Supabase environment variables not configured.')
  }

  const authHeader = !serviceKey ? req?.headers.get('authorization') : null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(authHeader ? { global: { headers: { Authorization: authHeader } } } : {}),
  })
}

export function sanitizeDocFileName(rawName: string): string {
  const cleaned = String(rawName || 'document')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned || 'document'
}

export async function resolveCallerName(
  req: NextRequest,
  sb: SupabaseClient,
  fallbackName?: string | null
): Promise<string> {
  try {
    const token = extractSupabaseAccessToken(req)
    if (token) {
      const { data: authData } = await sb.auth.getUser(token)
      const user = authData?.user
      if (user) {
        // 1. Check crew_members by auth_user_id
        const { data: byAuth } = await sb
          .from('crew_members')
          .select('first_name, last_name, full_name')
          .eq('auth_user_id', user.id)
          .limit(1)
          .maybeSingle()

        if (byAuth) {
          const name = String(
            byAuth.full_name ||
            [byAuth.first_name, byAuth.last_name].filter(Boolean).join(' ') ||
            ''
          ).trim()
          if (name) return name
        }

        // 2. Check crew_members by email
        if (user.email) {
          const { data: byEmail } = await sb
            .from('crew_members')
            .select('first_name, last_name, full_name')
            .ilike('email', user.email)
            .limit(1)
            .maybeSingle()

          if (byEmail) {
            const name = String(
              byEmail.full_name ||
              [byEmail.first_name, byEmail.last_name].filter(Boolean).join(' ') ||
              ''
            ).trim()
            if (name) return name
          }
        }

        // 3. Check user_profiles table
        const { data: prof } = await sb
          .from('user_profiles')
          .select('full_name, first_name, last_name')
          .eq('user_id', user.id)
          .limit(1)
          .maybeSingle()

        if (prof) {
          const name = String(
            prof.full_name ||
            [prof.first_name, prof.last_name].filter(Boolean).join(' ') ||
            ''
          ).trim()
          if (name) return name
        }

        // 4. User metadata
        const metaName = String(
          user.user_metadata?.full_name || user.user_metadata?.name || ''
        ).trim()
        if (metaName) return metaName

        // 5. Email username fallback
        if (user.email) {
          const handle = user.email.split('@')[0]
          if (handle) return handle
        }
      }
    }
  } catch {
    // Graceful fallback on auth inspection error
  }

  const cleanFallback = String(fallbackName || '').trim()
  if (
    cleanFallback &&
    cleanFallback.toLowerCase() !== 'undefined' &&
    cleanFallback.toLowerCase() !== 'null'
  ) {
    return cleanFallback
  }

  return 'Dispatcher'
}
