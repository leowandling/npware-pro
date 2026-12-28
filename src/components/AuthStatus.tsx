'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export function AuthStatus() {
  const router = useRouter()
  const [email, setEmail] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? null)
      setLoaded(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setEmail(session?.user?.email ?? null)
      setLoaded(true)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  if (!loaded) return <span className="text-slate-500">...</span>

  if (email) {
    return (
      <div className="flex items-center gap-3">
        <span className="text-emerald-300">{email}</span>
        <button
          type="button"
          onClick={handleSignOut}
          className="rounded bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
        >
          Sign Out
        </button>
      </div>
    )
  }

  return (
    <Link href="/login" className="rounded bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700">
      Sign In
    </Link>
  )
}
