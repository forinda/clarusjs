---
title: "Scheduled work"
group: "Server & APIs"
order: 8
description: "Work that runs by itself: an endpoint a scheduler calls with a key, past the guard, each job run once, and a health check for when cron stops."
---

# Scheduled work

<p class="td-lead">Most apps with a database soon need work that runs by itself: close what's overdue, delete old sessions, send reminders. Have a scheduler <strong>call an endpoint</strong> every few minutes, and have the endpoint run whatever is due. It works on every host, from a VPS to functions, and needs nothing from clarusjs but an endpoint.</p>

## Why not setInterval

A `setInterval` in the server looks simpler, but it runs once per process: two instances send every reminder twice. A host that stops idle apps (cPanel, a sleeping container) never runs it, and on functions (Netlify, Vercel, Cloudflare) there's no process between requests at all. A scheduler outside the app has none of these problems: it calls a URL, on time, whether the app was awake or not.

## The endpoint

The scheduler calls `POST /api/jobs/run` with a key. The endpoint checks the key, runs the jobs that are due, and answers 500 when one failed, so the scheduler sees it:

```ts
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
```

- **The key** is a long random string (`openssl rand -hex 32`) in the server's `JOBS_KEY` variable, and in the scheduler's settings: nowhere in your code. See [Environment variables](/guide/environment-variables).
- **No Origin needed.** A `POST` from another site gets a 403 ([what the server does for you](/guide/api-routes#what-the-server-does-for-you)), but a request with neither `Origin` nor cookies, as `curl` and other servers send, is allowed. A browser's cross-site write is still refused, key or not.
- **`GET` too,** only because Vercel Cron sends `GET`. Without Vercel, export `POST` alone.

The jobs themselves, with the key check:

```ts
// src/server/jobs.ts
export type Job = { id: string; name: string }

export interface JobStore {
  /** The jobs due at `now` that no call holds. */
  due(now: Date): Promise<Job[]>
  /** Hold a job until `until`; false when another call holds it. */
  claim(id: string, now: Date, until: Date): Promise<boolean>
  /** The job ran: remove it, or move it to its next run. */
  done(id: string): Promise<void>
  /** A run finished, for the health check. */
  ran(at: Date): Promise<void>
  lastRun(): Promise<Date | undefined>
}

export type Tasks = Record<string, (job: Job) => Promise<void>>

/** Whether the request carries the key, as `Authorization: Bearer <key>`, compared in constant time. */
export async function hasKey(request: Request, key = process.env.JOBS_KEY): Promise<boolean> {
  const sent = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!key || !sent) return false
  // Equal-length hashes, compared to the end: how long it takes says nothing about how much of the key matched
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([hash(key), hash(sent)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
}

/** Run the jobs that are due, each by one call only. A job that fails keeps its hold until it runs out, then runs again. */
export async function runDueJobs(store: JobStore, tasks: Tasks, now = new Date()) {
  const ran: string[] = []
  const failed: string[] = []
  const until = new Date(now.getTime() + 10 * 60_000) // longer than a job takes
  for (const job of await store.due(now)) {
    if (!(await store.claim(job.id, now, until))) continue // another call has it
    try {
      await tasks[job.name]!(job)
      await store.done(job.id)
      ran.push(job.id)
    } catch (e) {
      console.error(`job ${job.id} (${job.name}) failed`, e)
      failed.push(job.id)
    }
  }
  await store.ran(now)
  return { ran, failed }
}
```

The key is compared through its hash, to the last byte: a plain `===` stops at the first wrong character, and how long it took tells an attacker how much of the key they guessed. `crypto.subtle` works on Node, Deno, Bun and Cloudflare Workers alike.

## Getting past the guard

A `+guard.ts` that sends visitors without a session to sign in would send cron there too: cron has no session. Let the jobs endpoints through, since they check their own key:

```ts
// src/pages/+guard.ts
import { redirect, type GuardContext } from 'clarusjs/server'

export function guard({ request, url }: GuardContext) {
  // Cron has no session: the jobs endpoints check their own key
  if (url.pathname.startsWith('/api/jobs/')) return
  if (!request.headers.get('cookie')?.includes('session=')) return redirect('/sign-in')
}
```

## Each job runs once

Two calls can overlap: a run that takes longer than the interval, a retry, two schedulers by mistake. Each job is **claimed** before it runs, in one statement that only one call can win:

```sql
UPDATE jobs SET held_until = now() + interval '10 minutes'
WHERE id = $1 AND (held_until IS NULL OR held_until < now())
RETURNING id
```

A row back means this call holds the job (in SQLite and MySQL, without `RETURNING`: one row changed). The other call gets nothing and skips it. Read the due jobs first (`WHERE run_at <= now() AND (held_until IS NULL OR held_until < now())`), claim each, run it, then delete it or move its `run_at` to the next run. That's `JobStore` above: `claim()` is this statement, `done()` the delete or the move.

A job that fails keeps its hold until it runs out, so it runs again on the first call after. Make the hold longer than a job takes, or a slow job is run twice.

## Safe to run again

A restart or a timeout can cut a job off after its work but before `done()`: it then runs again. Write each job so a second run does no harm:

- **Check before you act:** send a reminder only if `reminded_at` is empty, and set it in the same transaction as the send's record.
- **Work by state, not by event:** "close every task overdue and still open" can run any number of times; "close the task from event 42" can't.
- **Small batches:** a function host stops a request after some seconds (Netlify's scheduled functions at 30). Take a few jobs per call (`LIMIT 50`) and leave the rest for the next.

## Noticing when cron stops

When the scheduler stops calling (a deleted crontab, an expired plan, a changed key), nothing fails: the work just doesn't happen. Record when a run finished, and answer 503 from a health endpoint once it's late, for an uptime monitor to watch:

```ts
// src/pages/api/jobs/health.ts
import { defineHandler } from 'clarusjs/server'
import { store } from '../../../server/store.ts'

// For an uptime monitor: 503 once no run has finished for 15 minutes (cron every 5)
export const GET = defineHandler(async () => {
  const last = await store.lastRun()
  const late = !last || Date.now() - last.getTime() > 15 * 60_000
  return Response.json({ lastRun: last?.toISOString() ?? null }, { status: late ? 503 : 200 })
})
```

The run endpoint's 500 covers the other side: `curl -f` exits with an error, and cron mails it to you (set `MAILTO` in the crontab).

## A worker process {since=0.46.0}

On a host that runs a process of its own (a VPS, a container), a long-running worker can drain a queue between requests: it claims each job with a lock and retries with a backoff. Build it with the app through the [`entries`](/reference/vite-plugin#entries) option, and it gets your aliases, your env check and every view, so the jobs that send email render it:

```ts
// vite.config.ts
clarusjs({ entries: { worker: 'src/jobs/worker.ts' } })
```

```ts
// src/jobs/worker.ts
import { renderDocument } from 'clarusjs/views'
import { nextJob } from '@/server/queue'

for (;;) {
  const job = await nextJob() // waits for one, holding its lock
  const html = await renderDocument('emails/reminder', job.props)
  // … send it, mark the job done
}
```

Run it with `node dist/server/worker.mjs`, beside the page server. The endpoint above stays the answer for hosts without a process (functions, cPanel): one job queue can serve both.

## Each host's scheduler

Every five minutes, on each host. Replace `example.com` with your site.

### A VPS: crontab

`crontab -e`, then:

```sh
JOBS_KEY=<key>
MAILTO=you@example.com
*/5 * * * * curl -fsS -X POST -H "Authorization: Bearer $JOBS_KEY" https://example.com/api/jobs/run > /dev/null
```

### cPanel

**Cron Jobs**, then *Add New Cron Job*: every five minutes, with the same `curl` command and the key written in it. Its *Cron Email* receives what fails.

### Vercel Cron

In `vercel.json`:

```json
{ "crons": [{ "path": "/api/jobs/run", "schedule": "*/5 * * * *" }] }
```

Vercel calls it with `GET`, and with `Authorization: Bearer` followed by the `CRON_SECRET` variable, if you set one: set `CRON_SECRET` and `JOBS_KEY` to the same key. How often a cron job may run depends on your plan.

### Netlify scheduled functions

A function of its own, in `netlify/functions/run-jobs.mts` (the adapter's function sits elsewhere, so both are deployed), that calls the endpoint:

```js
export default async () => {
  const answer = await fetch(`${process.env.URL}/api/jobs/run`, { method: 'POST', headers: { authorization: `Bearer ${process.env.JOBS_KEY}` } })
  if (!answer.ok) throw new Error(`jobs: ${answer.status}`)
}

export const config = { schedule: '*/5 * * * *' }
```

Scheduled functions run on published deploys only, not in deploy previews.

### Cloudflare Cron Triggers

Deployed as a Worker, the site's own worker can run the jobs: export a `scheduled()` handler from a [worker module](/guide/deploy#the-workers-other-exports) {since=0.46.0}. It calls `runDueJobs()` itself, so there's no endpoint to call and no key to keep:

```ts [src/worker.ts]
import { runDueJobs } from './server/jobs.ts'
import { store, tasks } from './server/store.ts'

export default {
  async scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDueJobs(store, tasks))
  },
} satisfies ExportedHandler<Env>
```

With `cloudflare({ worker: 'src/worker.ts' })` in `vite.config.ts` and `"triggers": { "crons": ["*/5 * * * *"] }` in `wrangler.jsonc`. `ScheduledController`, `ExecutionContext`, `ExportedHandler` and `Env` are the types `wrangler types` writes (see [the worker's types](/guide/deploy#the-workers-other-exports)). The health endpoint still tells you when the runs stop.

On Pages, which has no Cron Triggers, deploy a small Worker of its own that calls the endpoint. Its `wrangler.toml` has `[triggers] crons = ["*/5 * * * *"]`, and `JOBS_KEY` as a secret (`wrangler secret put JOBS_KEY`):

```js
export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(fetch('https://example.com/api/jobs/run', { method: 'POST', headers: { authorization: `Bearer ${env.JOBS_KEY}` } }))
  },
}
```
