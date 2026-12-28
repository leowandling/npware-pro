import { NextRequest } from 'next/server'
import { assertServerMasterContractAccess } from '@/lib/cbaAccessServer'
import { CONTRACT_PDF_BUCKET } from '@/lib/contractPdfStorage'
import { handlePdfGet, handlePdfPost, type PdfRouteConfig } from '@/lib/serverPdfRoute'

const CFG: PdfRouteConfig = {
  table: 'master_contracts',
  titleColumn: 'title',
  entityLabel: 'Master Contract',
  bucket: CONTRACT_PDF_BUCKET,
  pathPrefix: 'master-contracts',
  hasUpdatedAt: true,
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const denied = await assertServerMasterContractAccess(req, id)
  if (denied) return denied
  return handlePdfGet(req, id, CFG)
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  return handlePdfPost(req, id, CFG)
}
