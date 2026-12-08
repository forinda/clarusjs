// The slow report demo's record: which steps ran for ?run=<id> (see src/pages/demos/slow-report).
import type { RequestHandler } from 'clarusjs/server'
import { stepsOf } from '../../demo-report-runs.ts'

export const GET: RequestHandler = ({ request }) =>
  Response.json(stepsOf(new URL(request.url).searchParams.get('run') ?? ''), { headers: { 'cache-control': 'no-store' } })
