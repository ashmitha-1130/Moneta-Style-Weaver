import { handle } from '../../../../lib/server/http.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request, { params }) {
  return handle(request, (await params).path)
}
export const POST = GET
