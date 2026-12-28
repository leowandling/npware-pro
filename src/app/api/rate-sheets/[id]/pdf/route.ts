import { NextRequest } from 'next/server'
import { RATESHEET_PDF_BUCKET } from '@/lib/contractPdfStorage'
import { handlePdfGet, handlePdfPost, type PdfRouteConfig } from '@/lib/serverPdfRoute'

const CFG: PdfRouteConfig = {
  table: 'contracts',
  titleColumn: 'contract_name',
  entityLabel: 'Rate Sheet',
  bucket: RATESHEET_PDF_BUCKET,
  pathPrefix: 'rate-sheets',
  hasUpdatedAt: false,
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  return handlePdfGet(req, id, CFG)
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  return handlePdfPost(req, id, CFG)
}
