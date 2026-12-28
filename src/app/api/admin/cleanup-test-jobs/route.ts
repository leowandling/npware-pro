import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const ids: string[] = Array.isArray(body?.ids) ? body.ids.map(String).filter(Boolean) : []
    const matchPrefix = String(body?.matchPrefix || 'zzzzz_').trim().toLowerCase()
    if (ids.length === 0 || matchPrefix.length < 3 || !matchPrefix.startsWith('zzz')) {
      return NextResponse.json({ error: 'Invalid test show selection or prefix.' }, { status: 400 })
    }
    const authHeader = req.headers.get('authorization') || ''
    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      authHeader ? { global: { headers: { Authorization: authHeader } } } : undefined
    )
    const { data: shows, error: fetchErr } = await sb.from('shows').select('id, project_name').in('id', ids)
    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 })

    const safeIds = (shows || [])
      .filter((s) => String(s.project_name || '').trim().toLowerCase().startsWith(matchPrefix))
      .map((s) => s.id)
    if (safeIds.length === 0) return NextResponse.json({ deletedIds: [] })

    const { data: calls } = await sb.from('labor_calls').select('id').in('show_id', safeIds)
    const callIds = (calls || []).map((c) => c.id)
    if (callIds.length > 0) {
      for (const tbl of ['timecards', 'call_assignments', 'dispatch_offers', 'dispatch_waves']) {
        await sb.from(tbl).delete().in('call_id', callIds)
      }
    }
    for (const tbl of ['timecards', 'call_assignments', 'steward_assignments', 'show_documents', 'labor_calls']) {
      await sb.from(tbl).delete().in('show_id', safeIds)
    }

    const { data: delShows } = await sb.from('shows').delete().in('id', safeIds).select('id')
    if (delShows && delShows.length > 0) {
      return NextResponse.json({ deletedIds: delShows.map((r) => String(r.id)) })
    }

    const clearedIds: string[] = []
    for (const sid of safeIds) {
      const { error: updErr } = await sb
        .from('shows')
        .update({ status: 'deleted', project_name: `[CLEARED_TEST_${sid}]` })
        .eq('id', sid)
      if (!updErr) clearedIds.push(String(sid))
    }
    if (clearedIds.length === 0) {
      return NextResponse.json({ error: 'Blocked by Supabase RLS on "shows" (add SUPABASE_SERVICE_ROLE_KEY to .env.local or enable DELETE policy).' }, { status: 403 })
    }
    return NextResponse.json({ deletedIds: clearedIds })
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Cleanup failed' }, { status: 500 })
  }
}