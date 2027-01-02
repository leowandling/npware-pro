'use client'

import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export default function LoginPage() {
  const [mode, setMode] = useState<'signin' | 'forgot'>('signin')
  const [channel, setChannel] = useState<'email' | 'sms'>('email')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [otpToken, setOtpToken] = useState('')
  const [otpStep, setOtpStep] = useState<'send' | 'verify'>('send')

  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function finishAuthRedirect(token: string | undefined, fallback: string) {
    if (token) {
      const sec = window.location.protocol === 'https:' ? '; Secure' : ''
      document.cookie = `npware_sb_token=${encodeURIComponent(token)}; Path=/; Max-Age=604800; SameSite=Lax${sec}`
      await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: token }),
        credentials: 'same-origin',
      }).catch(() => {})
    }
    const qs = new URLSearchParams(window.location.search)
    const raw = qs.get('redirect') || qs.get('next') || ''
    const safeRedir = raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback
    window.location.assign(safeRedir)
  }
    const qs = new URLSearchParams(window.location.search)
    const raw = qs.get('redirect') || qs.get('next') || ''
    const safeRedir = raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback
    window.location.assign(safeRedir)
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)

    if (error) {
      setErrorMsg(error.message)
      return
    }

    await finishAuthRedirect(data.session?.access_token, '/')
  }

  async function handleForgotEmail(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })
    setLoading(false)

    if (error) {
      setErrorMsg(error.message)
      return
    }

    setSuccessMsg('Password reset email sent! Check your inbox for the reset link.')
  }

  async function handleSendSmsOtp(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    const { error } = await supabase.auth.signInWithOtp({ phone })
    setLoading(false)

    if (error) {
      setErrorMsg(error.message)
      return
    }

    setOtpStep('verify')
    setSuccessMsg('Verification code sent via SMS! Enter your 6-digit code below.')
  }

  async function handleVerifySmsOtp(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token: otpToken,
      type: 'sms',
    })
    setLoading(false)

    if (error) {
      setErrorMsg(error.message)
      return
    }

    await finishAuthRedirect(data.session?.access_token, '/auth/reset-password')
  }

  return (
    <div className="mx-auto mt-12 max-w-md rounded-lg border border-slate-800 bg-[#1E293B] p-6 shadow-2xl">
      <h1 className="text-lg font-semibold text-white">
        {mode === 'signin' ? 'Sign in to NPware Pro' : 'Reset Your Password'}
      </h1>
      <p className="mt-1 text-sm text-slate-400">
        {mode === 'signin'
          ? 'Union Dispatch & Payroll Portal'
          : 'Choose your recovery method below'}
      </p>

      {errorMsg && (
        <div className="mt-4 rounded bg-rose-500/15 p-3 text-xs text-rose-300 border border-rose-500/30">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="mt-4 rounded bg-emerald-500/15 p-3 text-xs text-emerald-300 border border-emerald-500/30">
          {successMsg}
        </div>
      )}

      {mode === 'signin' ? (
        <form onSubmit={handleSignIn} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase text-slate-400">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium uppercase text-slate-400">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('forgot')
                setErrorMsg(null)
                setSuccessMsg(null)
              }}
              className="text-cyan-400 hover:underline"
            >
              Forgot Password?
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-cyan-500 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="flex rounded-md bg-slate-900 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setChannel('email')
                setOtpStep('send')
                setErrorMsg(null)
                setSuccessMsg(null)
              }}
              className={`flex-1 rounded py-1.5 text-xs font-bold transition ${
                channel === 'email' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Email Reset Link
            </button>
            <button
              type="button"
              onClick={() => {
                setChannel('sms')
                setOtpStep('send')
                setErrorMsg(null)
                setSuccessMsg(null)
              }}
              className={`flex-1 rounded py-1.5 text-xs font-bold transition ${
                channel === 'sms' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Text / SMS Code
            </button>
          </div>

          {channel === 'email' ? (
            <form onSubmit={handleForgotEmail} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase text-slate-400">Account Email</label>
                <input
                  type="email"
                  required
                  placeholder="name@union.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-cyan-500 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {loading ? 'Sending Link...' : 'Send Reset Link'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {otpStep === 'send' ? (
                <form onSubmit={handleSendSmsOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium uppercase text-slate-400">Mobile Phone Number</label>
                    <input
                      type="tel"
                      required
                      placeholder="+1 (555) 000-0000"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-md bg-cyan-500 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {loading ? 'Sending SMS Code...' : 'Send SMS Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifySmsOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium uppercase text-slate-400">6-Digit SMS Code</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      placeholder="123456"
                      value={otpToken}
                      onChange={(e) => setOtpToken(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-center text-lg font-mono tracking-widest text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-md bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {loading ? 'Verifying Code...' : 'Verify Code & Continue'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOtpStep('send')}
                    className="w-full text-xs text-slate-400 hover:text-white"
                  >
                    Resend Code or Change Number
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => {
                setMode('signin')
                setErrorMsg(null)
                setSuccessMsg(null)
              }}
              className="text-xs text-cyan-400 hover:underline"
            >
              &larr; Back to Sign In
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
