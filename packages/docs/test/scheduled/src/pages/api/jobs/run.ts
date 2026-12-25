// src/pages/api/jobs/run.ts
import { defineHandler, error } from 'clarusjs/server'
import { hasKey, runDueJobs } from '../../../server/jobs.ts'
import { store, tasks } from '../../../server/store.ts'

const run = defineHandler(async ({ request }) => {
  if (!(await hasKey(request))) return error(401)
  const result = await runDueJobs(store, tasks)
  return Response.json(result, { status: result.failed.length ? 500 : 200 })
})

export const POST = run // crontab, cPanel, a Netlify function, a Worker
export const GET = run // Vercel Cron, which sends GET
