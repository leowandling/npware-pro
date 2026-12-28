import type { SupabaseClient } from '@supabase/supabase-js'

export const CONTRACT_PDF_BUCKET = 'contract-pdfs'
export const RATESHEET_PDF_BUCKET = 'ratesheet-pdfs'
export const DISPATCH_DOC_BUCKET = 'dispatch-docs'

export function sanitizePdfFileName(rawName: string): string {
  const cleaned = String(rawName || 'document.pdf')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!cleaned) return 'document.pdf'
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`
}

export function buildPdfStoragePath(prefix: string, recordId: string, fileName: string): string {
  const safePrefix = String(prefix || 'docs').replace(/[^a-zA-Z0-9_-]/g, '')
  const safeId = String(recordId || 'draft').replace(/[^a-zA-Z0-9_-]/g, '')
  const safeFile = sanitizePdfFileName(fileName)
  return `${safePrefix}/${safeId}/${Date.now()}_${safeFile}`
}

export function buildContractPdfStoragePath(contractId: string, fileName: string): string {
  return buildPdfStoragePath('master-contracts', contractId, fileName)
}

export function isPdfFile(file: File | null | undefined): boolean {
  if (!file) return false
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

export function getContractPdfHref(contractId: string | number): string {
  return `/api/contracts/${encodeURIComponent(String(contractId))}/pdf`
}

export function getRateSheetPdfHref(rateSheetId: string | number): string {
  return `/api/rate-sheets/${encodeURIComponent(String(rateSheetId))}/pdf`
}

export function getShowPdfHref(showId: string | number): string {
  return `/api/shows/${encodeURIComponent(String(showId))}/pdf`
}

export async function uploadPdfViaEndpoint(
  supabase: SupabaseClient,
  endpointUrl: string,
  file: File
): Promise<{ path: string; fileName: string; error?: string }> {
  if (!isPdfFile(file)) {
    return { path: '', fileName: file.name, error: 'Only PDF files (.pdf) can be uploaded.' }
  }

  const fd = new FormData()
  fd.append('file', file)

  const headers: Record<string, string> = {}
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData?.session?.access_token
    if (token) headers.Authorization = `Bearer ${token}`
  } catch {}

  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: fd,
    })
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      pdf_storage_path?: string
      pdf_file_name?: string
      error?: string
    }
    if (!res.ok || !json.ok || !json.pdf_storage_path) {
      return {
        path: '',
        fileName: file.name,
        error: json.error || `PDF upload failed (${res.status})`,
      }
    }
    return {
      path: json.pdf_storage_path,
      fileName: json.pdf_file_name || file.name,
    }
  } catch (e: unknown) {
    return {
      path: '',
      fileName: file.name,
      error: e instanceof Error ? e.message : 'Network error uploading PDF',
    }
  }
}

export async function uploadMasterContractPdfViaApi(
  supabase: SupabaseClient,
  contractId: string,
  file: File
): Promise<{ path: string; fileName: string; error?: string }> {
  return uploadPdfViaEndpoint(supabase, getContractPdfHref(contractId), file)
}

export async function uploadRateSheetPdfViaApi(
  supabase: SupabaseClient,
  rateSheetId: string | number,
  file: File
): Promise<{ path: string; fileName: string; error?: string }> {
  return uploadPdfViaEndpoint(supabase, getRateSheetPdfHref(rateSheetId), file)
}

export async function uploadShowPdfViaApi(
  supabase: SupabaseClient,
  showId: string | number,
  file: File
): Promise<{ path: string; fileName: string; error?: string }> {
  return uploadPdfViaEndpoint(supabase, getShowPdfHref(showId), file)
}
