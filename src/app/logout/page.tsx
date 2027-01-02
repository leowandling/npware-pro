'use client'
import { useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export default function LogoutPage() {
  useEffect(() => {
    void (async () => {
      try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
      document.cookie.split(';').forEach((part) => {
        const name = part.split('=')[0]?.trim()
        if (name && (name.startsWith('sb-') || name.startsWith('npware_'))) {
          document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`
          document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Secure`
          document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Domain=.npware.com; Secure`
        }
      })
      Object.keys(window.localStorage).forEach((k) => {
        if (k.startsWith('sb-') || k === 'npware_role') window.localStorage.removeItem(k)
      })
      window.location.replace('/login')
    })()
  }, [])
  return <div className="p-6 text-sm text-slate-300">Signing out...</div>
}