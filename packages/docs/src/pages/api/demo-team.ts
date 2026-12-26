// The page data demo's endpoint (guide/stores): ?id=1 answers that team. The page seeds the answer, so the browser asks
// only when the demo's Refresh marks it stale.
import type { RequestHandler } from 'clarusjs/server'
import { teamOf } from '../../demo-team.ts'

export const GET: RequestHandler = ({ request }) => {
  const id = Number(new URL(request.url).searchParams.get('id')) || 1
  return Response.json({ ...teamOf(id), name: `Team ${id} (fetched)` }, { headers: { 'cache-control': 'no-store' } })
}
