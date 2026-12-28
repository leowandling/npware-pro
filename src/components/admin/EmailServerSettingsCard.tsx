'use client'

import { useState } from 'react'
import { Mail, Send, Eye, EyeOff, ShieldCheck, CheckCircle2, AlertTriangle, Key } from 'lucide-react'
import type { TableRow } from '@/lib/supabase'

interface EmailServerSettingsCardProps {
  org: TableRow<'org_settings'>
  onUpdateOrg: (updated: TableRow<'org_settings'>) => void
  supabaseClient: any
  flash: (msg: string) => void
}

export function EmailServerSettingsCard({
  org,
  onUpdateOrg,
  supabaseClient,
  flash,
}: EmailServerSettingsCardProps) {
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testEmailTo, setTestEmailTo] = useState('')
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [showResendKey, setShowResendKey] = useState(false)
  const [showSmtpPass, setShowSmtpPass] = useState(false)

  const orgAny = org as Record<string, any>

  const handleFieldChange = (field: string, value: any) => {
    onUpdateOrg({
      ...org,
      [field]: value,
    } as any)
  }

  const handleSave = async () => {
    setSaving(true)
    setTestResult(null)
    const payload = {
      email_provider: orgAny.email_provider || 'resend',
      email_from_name: orgAny.email_from_name || null,
      email_from_address: orgAny.email_from_address || null,
      email_reply_to: orgAny.email_reply_to || null,
      resend_api_key: orgAny.resend_api_key || null,
      smtp_host: orgAny.smtp_host || null,
      smtp_port: Number(orgAny.smtp_port || 587),
      smtp_user: orgAny.smtp_user || null,
      smtp_password: orgAny.smtp_password || null,
      smtp_secure: orgAny.smtp_secure !== false,
    }

    const { error } = await supabaseClient
      .from('org_settings')
      .update(payload)
      .eq('id', org.id)

    setSaving(false)
    if (error) {
      setTestResult({ ok: false, message: `Failed to save email settings: ${error.message}` })
    } else {
      flash('Saved Organization Email Server Settings')
    }
  }

  const handleSendTestEmail = async () => {
    if (!testEmailTo.trim()) {
      setTestResult({ ok: false, message: 'Please enter a recipient email address for the test.' })
      return
    }
    setTesting(true)
    setTestResult(null)

    try {
      const {
        data: { session },
      } = await supabaseClient.auth.getSession()
      const token = session?.access_token

      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          to: testEmailTo.trim(),
          subject: `[Test] NPware Pro Email Delivery Verification (${orgAny.org_name || 'Local'})`,
          text: `Hello,\n\nThis is a test notification email from NPware Pro for ${orgAny.org_name || 'Union Local'}.\nYour email delivery configuration (${orgAny.email_provider || 'resend'}) is working correctly!\n\nBest regards,\nNPware Pro Team`,
          html: `<div style="font-family:sans-serif;padding:16px;background:#090d16;color:#f8fafc;border-radius:8px;">
            <h2 style="color:#22d3ee;margin-top:0;">NPware Pro Test Email</h2>
            <p>This is a test notification email from <strong>${orgAny.org_name || 'Union Local'}</strong>.</p>
            <p>Your email server delivery channel (<code style="color:#34d399;">${orgAny.email_provider || 'resend'}</code>) is properly configured and functioning.</p>
            <hr style="border-color:#334155;margin:16px 0;"/>
            <p style="font-size:12px;color:#94a3b8;">Sent via NPware Pro Admin Control Center</p>
          </div>`,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setTestResult({ ok: false, message: data.error || `Test email failed with status ${res.status}` })
      } else {
        setTestResult({ ok: true, message: data.message || `Test email successfully sent to ${testEmailTo}` })
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error while sending test email.',
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="border border-cyan-500/40 rounded-xl p-5 bg-slate-900/90 shadow-xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <Mail className="h-6 w-6 text-cyan-400" />
          <div>
            <h2 className="text-base font-bold text-white">Organization Email Server &amp; Notifications</h2>
            <p className="text-xs text-slate-400">
              Configure Resend API or custom SMTP for automated dispatch offers, shift confirmations, and member notices.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition disabled:opacity-50 shadow-md shadow-cyan-500/20"
        >
          {saving ? 'Saving...' : 'Save Email Settings'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Provider Selector */}
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block">
            Email Provider
          </span>
          <select
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-white focus:border-cyan-500 focus:outline-none"
            value={orgAny.email_provider || 'resend'}
            onChange={(e) => handleFieldChange('email_provider', e.target.value)}
          >
            <option value="resend">Resend API (Recommended)</option>
            <option value="smtp">Custom SMTP Server</option>
          </select>
        </label>

        {/* From Name */}
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block">
            Sender Name
          </span>
          <input
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            value={orgAny.email_from_name || ''}
            onChange={(e) => handleFieldChange('email_from_name', e.target.value)}
            placeholder="I.A.T.S.E. Local Dispatch"
          />
        </label>

        {/* From Address */}
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block">
            Sender Email Address
          </span>
          <input
            type="email"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            value={orgAny.email_from_address || ''}
            onChange={(e) => handleFieldChange('email_from_address', e.target.value)}
            placeholder="dispatch@local.org"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Reply To */}
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 block">
            Reply-To Email (Optional)
          </span>
          <input
            type="email"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            value={orgAny.email_reply_to || ''}
            onChange={(e) => handleFieldChange('email_reply_to', e.target.value)}
            placeholder="businessagent@local.org"
          />
        </label>

        {/* Conditional Resend vs SMTP fields */}
        {orgAny.email_provider === 'smtp' ? (
          <div className="space-y-4 md:col-span-2 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <Key className="h-4 w-4" /> Custom SMTP Configuration
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-slate-400 block">SMTP Host</span>
                <input
                  className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  value={orgAny.smtp_host || ''}
                  onChange={(e) => handleFieldChange('smtp_host', e.target.value)}
                  placeholder="smtp.mailgun.org or smtp.gmail.com"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400 block">SMTP Port</span>
                <input
                  type="number"
                  className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  value={orgAny.smtp_port ?? 587}
                  onChange={(e) => handleFieldChange('smtp_port', Number(e.target.value))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400 block">TLS / SSL Secure</span>
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                    checked={orgAny.smtp_secure !== false}
                    onChange={(e) => handleFieldChange('smtp_secure', e.target.checked)}
                  />
                  <span className="text-xs text-slate-300">Enable SSL/TLS (Port 465/587)</span>
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400 block">SMTP Username</span>
                <input
                  className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  value={orgAny.smtp_user || ''}
                  onChange={(e) => handleFieldChange('smtp_user', e.target.value)}
                  placeholder="postmaster@domain.org"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs text-slate-400 block">SMTP Password</span>
                <div className="relative">
                  <input
                    type={showSmtpPass ? 'text' : 'password'}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-1.5 pr-9 text-xs text-white"
                    value={orgAny.smtp_password || ''}
                    onChange={(e) => handleFieldChange('smtp_password', e.target.value)}
                    placeholder="SMTP server password or app secret"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSmtpPass(!showSmtpPass)}
                    className="absolute right-2.5 top-1.5 text-slate-400 hover:text-white"
                  >
                    {showSmtpPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-2 md:col-span-2 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
              <Key className="h-4 w-4" /> Resend API Key
            </div>
            <div className="relative">
              <input
                type={showResendKey ? 'text' : 'password'}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 pr-10 text-sm font-mono text-white focus:border-cyan-500 focus:outline-none"
                value={orgAny.resend_api_key || ''}
                onChange={(e) => handleFieldChange('resend_api_key', e.target.value)}
                placeholder="re_123456789abcdef..."
              />
              <button
                type="button"
                onClick={() => setShowResendKey(!showResendKey)}
                className="absolute right-3 top-3 text-slate-400 hover:text-white"
              >
                {showResendKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Get your API key from <a href="https://resend.com" target="_blank" rel="noreferrer" className="text-cyan-400 underline">resend.com</a>. If left blank, the system will fall back to the server environment variable <code className="text-cyan-300">RESEND_API_KEY</code>.
            </p>
          </div>
        )}
      </div>

      {/* Test Email Section */}
      <div className="border-t border-slate-800 pt-4 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
          <Send className="h-4 w-4 text-cyan-400" /> Test Email Delivery
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="email"
            className="flex-1 min-w-[240px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
            value={testEmailTo}
            onChange={(e) => setTestEmailTo(e.target.value)}
            placeholder="Enter recipient email for test message..."
          />
          <button
            type="button"
            disabled={testing || !testEmailTo.trim()}
            onClick={handleSendTestEmail}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition disabled:opacity-50 flex items-center gap-2 shadow-md shadow-emerald-600/20"
          >
            <Send className="h-4 w-4" />
            {testing ? 'Sending Test...' : 'Send Test Email'}
          </button>
        </div>

        {testResult && (
          <div
            className={`rounded-lg p-3 text-xs flex items-start gap-2 border ${
              testResult.ok
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="leading-relaxed">{testResult.message}</div>
          </div>
        )}
      </div>

      {/* Go-Live Reminder Note */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-2">
        <div className="text-xs font-bold text-amber-300 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
          Go-Live Supabase Auth &amp; SMTP Configuration Notice
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Once your union local&apos;s custom email domain is ready and verified (with SPF, DKIM, and DMARC records configured), be sure to paste these exact SMTP credentials into the{' '}
          <strong className="text-white">Supabase Dashboard &rarr; Project Settings &rarr; Authentication &rarr; SMTP Settings</strong>. This ensures password-reset and authentication emails sent by Supabase bypass the 2-email/hour default sandbox limit and originate directly from your local&apos;s verified domain.
        </p>
      </div>
    </div>
  )
}
