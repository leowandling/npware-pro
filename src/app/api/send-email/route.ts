import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

interface SendEmailRequestBody {
  to?: unknown
  subject?: unknown
  text?: unknown
  html?: unknown
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null

    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!sbUrl || !sbKey) {
      return NextResponse.json({ error: 'Supabase environment variables not configured.' }, { status: 500 })
    }

    const sb = createClient(sbUrl, sbKey)

    // Verify user if token provided
    if (token) {
      const { data: userData, error: userErr } = await sb.auth.getUser(token)
      if (userErr || !userData?.user) {
        return NextResponse.json({ error: 'Unauthorized or invalid session token.' }, { status: 401 })
      }
    }

    // Fetch organization email settings
    const { data: orgRow, error: orgErr } = await sb
      .from('org_settings')
      .select('email_provider, email_from_name, email_from_address, email_reply_to, resend_api_key, smtp_host, smtp_port, smtp_user, smtp_password, smtp_secure')
      .limit(1)
      .maybeSingle()

    if (orgErr) {
      console.error('Failed to fetch org email settings:', orgErr.message)
    }

    let body: SendEmailRequestBody = {}
    try {
      body = (await req.json()) as SendEmailRequestBody
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 })
    }

    const to = typeof body.to === 'string' ? body.to.trim() : ''
    const subject = typeof body.subject === 'string' ? body.subject.trim() : ''
    const text = typeof body.text === 'string' ? body.text : ''
    const html = typeof body.html === 'string' ? body.html : (text ? `<p>${text.replace(/\n/g, '<br/>')}</p>` : '')

    if (!to) {
      return NextResponse.json({ error: 'Recipient email address ("to") is required.' }, { status: 450 })
    }
    if (!subject) {
      return NextResponse.json({ error: 'Email subject is required.' }, { status: 400 })
    }

    const provider = orgRow?.email_provider === 'smtp' ? 'smtp' : 'resend'
    const fromName = orgRow?.email_from_name || 'NPware Pro Notifications'
    const fromAddress = orgRow?.email_from_address || process.env.EMAIL_FROM_ADDRESS || 'notifications@npware.local'
    const replyTo = orgRow?.email_reply_to || undefined
    const formattedFrom = `${fromName} <${fromAddress}>`

    if (provider === 'resend') {
      const apiKey = orgRow?.resend_api_key?.trim() || process.env.RESEND_API_KEY
      if (!apiKey) {
        return NextResponse.json(
          { error: 'Resend API Key is not configured in Organization Settings or environment variables.' },
          { status: 400 }
        )
      }

      const resendPayload: Record<string, unknown> = {
        from: formattedFrom,
        to: [to],
        subject,
        html: html || text,
      }
      if (replyTo) {
        resendPayload.reply_to = replyTo
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(resendPayload),
      })

      const resJson = await res.json().catch(() => ({}))
      if (!res.ok) {
        return NextResponse.json(
          { error: `Resend API Error (${res.status}): ${JSON.stringify(resJson)}` },
          { status: 400 }
        )
      }

      return NextResponse.json({
        ok: true,
        message: `Email successfully sent via Resend to ${to}`,
        id: (resJson as any)?.id || null,
      })
    } else {
      // SMTP provider
      const host = orgRow?.smtp_host?.trim()
      const port = Number(orgRow?.smtp_port || 587)
      const user = orgRow?.smtp_user?.trim()
      const pass = orgRow?.smtp_password || ''
      const secure = orgRow?.smtp_secure !== false

      if (!host) {
        return NextResponse.json(
          { error: 'SMTP Host is not configured in Organization Settings.' },
          { status: 400 }
        )
      }

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465 ? true : secure,
        auth: user ? { user, pass } : undefined,
      })

      const mailOptions: Record<string, unknown> = {
        from: formattedFrom,
        to,
        subject,
        text: text || undefined,
        html: html || undefined,
      }
      if (replyTo) {
        mailOptions.replyTo = replyTo
      }

      const info = await transporter.sendMail(mailOptions)

      return NextResponse.json({
        ok: true,
        message: `Email successfully sent via SMTP (${host}:${port}) to ${to}`,
        messageId: info.messageId,
      })
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error while sending email.' },
      { status: 500 }
    )
  }
}
