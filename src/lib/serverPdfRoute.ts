import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { buildPdfStoragePath, sanitizePdfFileName } from '@/lib/contractPdfStorage'

export interface PdfRouteConfig {
  table: 'master_contracts' | 'contracts' | 'shows'
  titleColumn: 'title' | 'contract_name' | 'project_name'
  entityLabel: string
  bucket: string
  pathPrefix: string
  hasUpdatedAt: boolean
}

function createServerSupabase(req?: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = serviceKey || anonKey
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or Supabase API key')
  }

  const authHeader = !serviceKey ? req?.headers.get('authorization') : null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(authHeader ? { global: { headers: { Authorization: authHeader } } } : {}),
  })
}

export async function handlePdfGet(
  req: NextRequest,
  rawId: string,
  cfg: PdfRouteConfig
): Promise<NextResponse> {
  const recordId = String(rawId || '').trim()
  if (!recordId) {
    return NextResponse.json({ error: `Missing ${cfg.entityLabel} ID.` }, { status: 400 })
  }

  try {
    const sb = createServerSupabase(req)
    const { data, error: dbErr } = await sb
      .from(cfg.table)
      .select(`id, ${cfg.titleColumn}, pdf_storage_path, pdf_file_name`)
      .eq('id', recordId)
      .maybeSingle()

    if (dbErr) {
      return NextResponse.json({ error: `Lookup failed: ${dbErr.message}` }, { status: 500 })
    }
    const row = data as Record<string, unknown> | null
    if (!row) {
      return NextResponse.json({ error: `${cfg.entityLabel} not found.` }, { status: 404 })
    }

    const storagePath = typeof row.pdf_storage_path === 'string' ? row.pdf_storage_path.trim() : ''
    const displayTitle = String(row[cfg.titleColumn] || cfg.entityLabel)
    const fileName = typeof row.pdf_file_name === 'string' ? row.pdf_file_name : ''

    if (!storagePath) {
      return NextResponse.json(
        { error: `No PDF is attached to "${displayTitle}" yet.` },
        { status: 404 }
      )
    }

    const { data: signed, error: signErr } = await sb.storage
      .from(cfg.bucket)
      .createSignedUrl(storagePath, 3600)

    if (!signErr && signed?.signedUrl) {
      return NextResponse.redirect(signed.signedUrl, 302)
    }

    // Fallback: stream inline PDF directly if signed URL creation fails
    const { data: blob, error: dlErr } = await sb.storage.from(cfg.bucket).download(storagePath)
    if (dlErr || !blob) {
      return NextResponse.json(
        {
          error: `Stored PDF could not be opened: ${signErr?.message || dlErr?.message || 'Object not found'}`,
        },
        { status: 404 }
      )
    }

    const safeName = sanitizePdfFileName(fileName || `${displayTitle}.pdf`)
    const bytes = await blob.arrayBuffer()
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeName}"`,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Unexpected server error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function handlePdfPost(
  req: NextRequest,
  rawId: string,
  cfg: PdfRouteConfig
): Promise<NextResponse> {
  const recordId = String(rawId || '').trim()
  if (!recordId) {
    return NextResponse.json({ error: `Missing ${cfg.entityLabel} ID.` }, { status: 400 })
  }

  try {
    const fd = await req.formData()
    const file = fd.get('file') as File | null
    if (!file || file.size <= 0) {
      return NextResponse.json({ error: 'Please select a PDF file to upload.' }, { status: 400 })
    }

    const buf = Buffer.from(await file.arrayBuffer())
    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf') ||
      buf.subarray(0, 5).toString('ascii') === '%PDF-'
    if (!isPdf) {
      return NextResponse.json(
        { error: 'Only PDF files (.pdf) can be uploaded.' },
        { status: 400 }
      )
    }

    const sb = createServerSupabase(req)
    const { data: existing, error: fetchErr } = await sb
      .from(cfg.table)
      .select('id, pdf_storage_path')
      .eq('id', recordId)
      .maybeSingle()

    if (fetchErr) {
      return NextResponse.json({ error: `Lookup failed: ${fetchErr.message}` }, { status: 500 })
    }
    if (!existing) {
      return NextResponse.json({ error: `${cfg.entityLabel} not found.` }, { status: 404 })
    }

    const storagePath = buildPdfStoragePath(cfg.pathPrefix, recordId, file.name)
    const { error: uploadErr } = await sb.storage
      .from(cfg.bucket)
      .upload(storagePath, buf, {
        contentType: 'application/pdf',
        upsert: true,
      })

    if (uploadErr) {
      return NextResponse.json(
        { error: `Storage upload failed: ${uploadErr.message}` },
        { status: 500 }
      )
    }

    const updatePayload: Record<string, unknown> = {
      pdf_storage_path: storagePath,
      pdf_file_name: file.name,
    }
    if (cfg.hasUpdatedAt) {
      updatePayload.updated_at = new Date().toISOString()
    }

    const { error: updateErr } = await sb.from(cfg.table).update(updatePayload).eq('id', recordId)
    if (updateErr) {
      await sb.storage.from(cfg.bucket).remove([storagePath]).catch(() => undefined)
      return NextResponse.json(
        { error: `Database update failed: ${updateErr.message}` },
        { status: 500 }
      )
    }

    const prevPath =
      typeof (existing as { pdf_storage_path?: unknown }).pdf_storage_path === 'string'
        ? String((existing as { pdf_storage_path?: string }).pdf_storage_path)
        : null
    if (prevPath && prevPath !== storagePath) {
      await sb.storage.from(cfg.bucket).remove([prevPath]).catch(() => undefined)
    }

    return NextResponse.json({
      ok: true,
      pdf_storage_path: storagePath,
      pdf_file_name: file.name,
    })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'PDF upload failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
