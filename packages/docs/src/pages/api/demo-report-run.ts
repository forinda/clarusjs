// The slow report demo's record: which steps ran for ?run=<id> (see src/pages/demos/slow-report).
import type { RequestHandler } from 'clarusjs/server'
import { runKey, stepsOf } from '../../demo-report-runs.ts'

export const GET: RequestHandler = ({ request }) =>
  Response.json(stepsOf(runKey(new URL(request.url))), { headers: { 'cache-control': 'no-store' } })
