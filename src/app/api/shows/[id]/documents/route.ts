import { NextRequest, NextResponse } from 'next/server'
import { DISPATCH_DOC_BUCKET } from '@/lib/contractPdfStorage'
import {
  createServerSupabase,
  resolveCallerName,
  sanitizeDocFileName,
  type ShowDocumentRow,
} from '@/lib/showNotesAndDocsServer'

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

    // Fetch documents and show details in parallel
    const [docsRes, showRes] = await Promise.all([
      sb
        .from('show_documents')
        .select('id, show_id, file_name, storage_path, display_in_calendar, display_in_dispatch, created_by_name, created_at')
        .eq('show_id', showId)
        .order('created_at', { ascending: false }),
      sb
        .from('shows')
        .select('id, project_name, pdf_storage_path, pdf_file_name, created_at')
        .eq('id', showId)
        .maybeSingle(),
    ])

    if (docsRes.error) {
      return NextResponse.json(
        { error: 'Failed to retrieve documents for this show. Please refresh and try again.' },
        { status: 500 }
      )
    }

    const docs: Array<ShowDocumentRow & { display_in_dispatch?: boolean; is_legacy: boolean }> = ((docsRes.data || []) as ShowDocumentRow[]).map((d) => ({
      ...d,
      is_legacy: false,
    }))

    // Check if there is a legacy primary PDF attached to public.shows
    const show = showRes.data as {
      id: string
      project_name?: string | null
      pdf_storage_path?: string | null
      pdf_file_name?: string | null
      created_at?: string | null
    } | null

    if (show?.pdf_storage_path && show.pdf_storage_path.trim()) {
      const alreadyIncluded = docs.some(
        (d) => d.storage_path.trim() === show.pdf_storage_path?.trim()
      )
      if (!alreadyIncluded) {
        docs.push({
          id: 'legacy-primary-pdf',
          show_id: showId,
          file_name: show.pdf_file_name || 'Primary Call Sheet / Document.pdf',
          storage_path: show.pdf_storage_path.trim(),
          display_in_calendar: false,
          display_in_dispatch: false,
          created_by_name: 'Primary Attachment',
          created_at: show.created_at || new Date().toISOString(),
          is_legacy: true,
        })
      }
    }

    return NextResponse.json({ ok: true, documents: docs })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while retrieving show documents.' },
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
    const fd = await req.formData()
    // Accept multiple files from 'files' or single file from 'file'
    let rawFiles = fd.getAll('files') as File[]
    if (!rawFiles || rawFiles.length === 0) {
      rawFiles = fd.getAll('file') as File[]
    }

    const files = rawFiles.filter(
      (f): f is File => f instanceof File && f.size > 0 && typeof f.name === 'string'
    )

    if (files.length === 0) {
      return NextResponse.json(
        { error: 'No files were provided. Please select one or more files to upload.' },
        { status: 400 }
      )
    }

    const sb = createServerSupabase(req)
    const creatorName = await resolveCallerName(
      req,
      sb,
      fd.get('created_by_name') as string | null
    )
    const initialDispCal = fd.get('display_in_calendar') === 'true'
    const initialDispDisp = fd.get('display_in_dispatch') === 'true'

    const insertedDocs: ShowDocumentRow[] = []
    const errors: string[] = []

    for (const file of files) {
      const safeName = sanitizeDocFileName(file.name)
      const storagePath = `shows/${showId}/docs/${Date.now()}_${Math.random().toString(36).substring(2, 7)}_${safeName}`

      const buffer = Buffer.from(await file.arrayBuffer())
      const { error: uploadError } = await sb.storage
        .from(DISPATCH_DOC_BUCKET)
        .upload(storagePath, buffer, {
          contentType: file.type || 'application/octet-stream',
          upsert: true,
        })

      if (uploadError) {
        errors.push(`Failed to upload "${file.name}": ${uploadError.message}`)
        continue
      }

      const { data: docData, error: insertError } = await sb
        .from('show_documents')
        .insert({
          show_id: showId,
          file_name: file.name,
          storage_path: storagePath,
          display_in_calendar: initialDispCal,
          display_in_dispatch: initialDispDisp,
          created_by_name: creatorName,
        })
        .select('id, show_id, file_name, storage_path, display_in_calendar, display_in_dispatch, created_by_name, created_at')
        .single()

      if (insertError || !docData) {
        // Rollback uploaded storage object
        await sb.storage.from(DISPATCH_DOC_BUCKET).remove([storagePath]).catch(() => undefined)
        errors.push(`Failed to save document record for "${file.name}".`)
        continue
      }

      insertedDocs.push(docData as ShowDocumentRow)
    }

    if (insertedDocs.length === 0 && errors.length > 0) {
      return NextResponse.json(
        { error: 'Upload failed: ' + errors.join('; ') },
        { status: 500 }
      )
    }

    return NextResponse.json(
      {
        ok: true,
        documents: insertedDocs,
        warnings: errors.length > 0 ? errors : undefined,
      },
      { status: 201 }
    )
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while uploading show documents.' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: showId } = await context.params
  if (!showId) {
    return NextResponse.json({ error: 'Missing show ID.' }, { status: 400 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      docId?: string
      id?: string
      display_in_calendar?: boolean
      display_in_dispatch?: boolean
    }

    const docId = body.docId || body.id
    if (!docId) {
      return NextResponse.json(
        { error: 'Missing document ID to update.' },
        { status: 400 }
      )
    }

    const hasCal = typeof body.display_in_calendar === 'boolean'
    const hasDisp = typeof body.display_in_dispatch === 'boolean'
    const displayInCalendar = Boolean(body.display_in_calendar)
    const displayInDispatch = Boolean(body.display_in_dispatch)
    const sb = createServerSupabase(req)

    // If updating the legacy primary PDF, convert it to a persistent show_documents row
    if (docId === 'legacy-primary-pdf') {
      const { data: show } = await sb
        .from('shows')
        .select('pdf_storage_path, pdf_file_name')
        .eq('id', showId)
        .maybeSingle()

      if (!show?.pdf_storage_path) {
        return NextResponse.json(
          { error: 'Legacy primary document was not found on this show.' },
          { status: 404 }
        )
      }

      const creatorName = await resolveCallerName(req, sb)
      const { data: inserted, error: insErr } = await sb
        .from('show_documents')
        .insert({
          show_id: showId,
          file_name: show.pdf_file_name || 'Primary Call Sheet / Document.pdf',
          storage_path: show.pdf_storage_path,
          display_in_calendar: displayInCalendar,
          created_by_name: creatorName,
        })
        .select('id, show_id, file_name, storage_path, display_in_calendar, display_in_dispatch, created_by_name, created_at')
        .single()

      if (insErr || !inserted) {
        return NextResponse.json(
          { error: 'Failed to update calendar visibility for primary document.' },
          { status: 500 }
        )
      }

      return NextResponse.json({ ok: true, document: inserted as ShowDocumentRow })
    }

    const { data, error } = await sb
      .from('show_documents')
      .update({ ...(hasCal ? { display_in_calendar: displayInCalendar } : {}), ...(hasDisp ? { display_in_dispatch: displayInDispatch } : {}) })
      .eq('id', docId)
      .eq('show_id', showId)
      .select('id, show_id, file_name, storage_path, display_in_calendar, display_in_dispatch, created_by_name, created_at')
      .single()

    if (error || !data) {
      return NextResponse.json(
        { error: 'Failed to update document calendar visibility.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, document: data as ShowDocumentRow })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while updating document settings.' },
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
    let docId = searchParams.get('docId') || searchParams.get('id')

    if (!docId) {
      const body = (await req.json().catch(() => ({}))) as { docId?: string; id?: string }
      docId = body.docId || body.id || null
    }

    if (!docId) {
      return NextResponse.json(
        { error: 'Missing document ID to delete.' },
        { status: 400 }
      )
    }

    const sb = createServerSupabase(req)

    // Handle deletion of legacy primary document
    if (docId === 'legacy-primary-pdf') {
      const { data: show } = await sb
        .from('shows')
        .select('pdf_storage_path')
        .eq('id', showId)
        .maybeSingle()

      if (show?.pdf_storage_path) {
        await sb.storage.from(DISPATCH_DOC_BUCKET).remove([show.pdf_storage_path]).catch(() => undefined)
      }

      await sb
        .from('shows')
        .update({ pdf_storage_path: null, pdf_file_name: null })
        .eq('id', showId)

      return NextResponse.json({ ok: true, deletedId: docId })
    }

    // Lookup show_documents row to retrieve storage_path
    const { data: doc, error: fetchErr } = await sb
      .from('show_documents')
      .select('id, storage_path')
      .eq('id', docId)
      .eq('show_id', showId)
      .maybeSingle()

    if (fetchErr || !doc) {
      return NextResponse.json(
        { error: 'Document not found or already deleted.' },
        { status: 404 }
      )
    }

    if (doc.storage_path) {
      await sb.storage.from(DISPATCH_DOC_BUCKET).remove([doc.storage_path]).catch(() => undefined)
    }

    const { error: deleteErr } = await sb
      .from('show_documents')
      .delete()
      .eq('id', docId)
      .eq('show_id', showId)

    if (deleteErr) {
      return NextResponse.json(
        { error: 'Failed to delete document record from database.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ ok: true, deletedId: docId })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while deleting the document.' },
      { status: 500 }
    )
  }
}
