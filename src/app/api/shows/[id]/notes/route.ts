import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase, resolveCallerName, type ShowNoteRow } from '@/lib/showNotesAndDocsServer'

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: showId } = await context.params
  if (!showId) {
    return NextResponse.json({ error: 'Missing show ID.' }, { status: 400 })
  }

  try {
    const sb = createServerSupabase(req)
    const { data, error } = await sb
      .from('show_notes')
      .select('id, show_id, note_text, is_public_calendar, created_by_name, created_at')
      .eq('show_id', showId)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json(
        { error: 'Failed to retrieve notes for this show. Please refresh and try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, notes: (data || []) as ShowNoteRow[] })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while retrieving show notes.' },
      { status: 500 }
    )
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: showId } = await context.params
  if (!showId) {
    return NextResponse.json({ error: 'Missing show ID.' }, { status: 400 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      note_text?: string
      is_public_calendar?: boolean
      created_by_name?: string
    }

    const noteText = String(body.note_text || '').trim()
    if (!noteText) {
      return NextResponse.json(
        { error: 'Note text cannot be empty. Please enter your note.' },
        { status: 400 }
      )
    }

    const isPubCalPrefix = noteText.toLowerCase().startsWith('pubcal://')
    const isPublicCalendar = Boolean(body.is_public_calendar || isPubCalPrefix)

    const sb = createServerSupabase(req)
    const creatorName = await resolveCallerName(req, sb, body.created_by_name)

    const { data, error } = await sb
      .from('show_notes')
      .insert({
        show_id: showId,
        note_text: noteText,
        is_public_calendar: isPublicCalendar,
        created_by_name: creatorName,
      })
      .select('id, show_id, note_text, is_public_calendar, created_by_name, created_at')
      .single()

    if (error || !data) {
      return NextResponse.json(
        { error: 'Failed to save note. Please verify the show exists and try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, note: data as ShowNoteRow }, { status: 201 })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while saving the show note.' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: showId } = await context.params
  if (!showId) {
    return NextResponse.json({ error: 'Missing show ID.' }, { status: 400 })
  }

  try {
    const searchParams = req.nextUrl.searchParams
    let noteId = searchParams.get('noteId') || searchParams.get('id')

    if (!noteId) {
      const body = (await req.json().catch(() => ({}))) as { noteId?: string; id?: string }
      noteId = body.noteId || body.id || null
    }

    if (!noteId) {
      return NextResponse.json(
        { error: 'Missing note ID to delete.' },
        { status: 400 }
      )
    }

    const sb = createServerSupabase(req)
    const { error } = await sb
      .from('show_notes')
      .delete()
      .eq('id', noteId)
      .eq('show_id', showId)

    if (error) {
      return NextResponse.json(
        { error: 'Failed to delete note. It may have already been removed.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, deletedId: noteId })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while deleting the show note.' },
      { status: 500 }
    )
  }
}
