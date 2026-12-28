import { NextRequest } from 'next/server'
import { DISPATCH_DOC_BUCKET } from '@/lib/contractPdfStorage'
import { handlePdfGet, handlePdfPost, type PdfRouteConfig } from '@/lib/serverPdfRoute'

const CFG: PdfRouteConfig = {
  table: 'shows',
  titleColumn: 'project_name',
  entityLabel: 'Show',
  bucket: DISPATCH_DOC_BUCKET,
  pathPrefix: 'shows',
  hasUpdatedAt: true,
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
