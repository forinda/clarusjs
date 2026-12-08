// A slow check (one second, like a session lookup) before the slow report. If the visitor leaves meanwhile, the
// server never starts the page's load(): see ./index.load.ts and /api/demo-report-run.
import type { GuardContext } from 'clarusjs/server'
import { step } from '../../../demo-report-runs.ts'

export async function guard({ url }: GuardContext) {
  step(url, 'guard')
  await new Promise((r) => setTimeout(r, 1000))
}
