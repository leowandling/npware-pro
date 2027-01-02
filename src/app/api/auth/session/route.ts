import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const token = typeof body?.access_token === 'string' ? body.access_token.trim() : ''
  const res = NextResponse.json({ ok: true })
  const isProd = process.env.NODE_ENV === 'production'
  if (token) {
    res.cookies.set('npware_sb_token', token, {
      path: '/',
      maxAge: 604800,
      sameSite: 'lax',
      secure: isProd,
    })
  } else {
    res.cookies.delete('npware_sb_token')
  }
  return res
}