import { NextRequest, NextResponse } from 'next/server'
import { DISPATCH_DOC_BUCKET, sanitizePdfFileName } from '@/lib/contractPdfStorage'
import { createServerSupabase, sanitizeDocFileName } from '@/lib/showNotesAndDocsServer'

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const { id: showId, docId } = await context.params
  if (!showId || !docId) {
    return NextResponse.json({ error: 'Missing show ID or document ID.' }, { status: 400 })
  }

  const isDownload = req.nextUrl.searchParams.get('download') === '1' ||
                     req.nextUrl.searchParams.get('download') === 'true'

  try {
    const sb = createServerSupabase(req)
    let storagePath = ''
    let fileName = ''

    if (docId === 'legacy-primary-pdf') {
      const { data: show, error: showErr } = await sb
        .from('shows')
        .select('project_name, pdf_storage_path, pdf_file_name')
        .eq('id', showId)
        .maybeSingle()

      if (showErr || !show || !show.pdf_storage_path) {
        return NextResponse.json(
          { error: 'Primary document not found on this show.' },
          { status: 404 }
        )
      }
      storagePath = show.pdf_storage_path.trim()
      fileName = show.pdf_file_name || `${show.project_name || 'Show'}_Call_Sheet.pdf`
    } else {
      const { data: doc, error: docErr } = await sb
        .from('show_documents')
        .select('file_name, storage_path')
        .eq('id', docId)
        .eq('show_id', showId)
        .maybeSingle()

      if (docErr || !doc || !doc.storage_path) {
        return NextResponse.json(
          { error: 'The requested document could not be found.' },
          { status: 404 }
        )
      }
      storagePath = doc.storage_path.trim()
      fileName = doc.file_name
    }

    const safeName = sanitizeDocFileName(fileName)

    // Attempt to generate a 1-hour signed URL
    const { data: signed, error: signErr } = await sb.storage
      .from(DISPATCH_DOC_BUCKET)
      .createSignedUrl(storagePath, 3600, {
        download: isDownload ? safeName : false,
      })

    if (!signErr && signed?.signedUrl) {
      return NextResponse.redirect(signed.signedUrl, 302)
    }

    // Direct stream fallback if signed URL creation is unavailable
    const { data: blob, error: dlErr } = await sb.storage
      .from(DISPATCH_DOC_BUCKET)
      .download(storagePath)

    if (dlErr || !blob) {
      return NextResponse.json(
        { error: 'Stored document could not be opened from storage.' },
        { status: 404 }
      )
    }

    const bytes = await blob.arrayBuffer()
    const contentType = blob.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': isDownload
          ? `attachment; filename="${safeName}"`
          : `inline; filename="${safeName}"`,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'An unexpected server error occurred while retrieving the document.' },
      { status: 500 }
    )
  }
}
