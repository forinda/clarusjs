// src/pages/api/jobs/health.ts
import { defineHandler } from 'clarusjs/server'
import { store } from '../../../server/store.ts'

// For an uptime monitor: 503 once no run has finished for 15 minutes (cron every 5)
export const GET = defineHandler(async () => {
  const last = await store.lastRun()
  const late = !last || Date.now() - last.getTime() > 15 * 60_000
  return Response.json({ lastRun: last?.toISOString() ?? null }, { status: late ? 503 : 200 })
})
