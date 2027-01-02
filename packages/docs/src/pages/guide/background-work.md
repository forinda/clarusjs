---
title: "Background work"
group: "Server & APIs"
order: 9
description: "Work that goes on after the answer: waitUntil() on every host, what each host allows, and when work belongs in a queue instead."
---

# Background work

<p class="td-lead">Some work doesn't need to hold up the answer: a welcome email after a sign-up, a log line for an analytics service, a cache to warm. Start it, hand it to <a href="/reference/server#waituntil"><code>waitUntil()</code></a>, and answer at once. The host keeps the work going after the answer is sent.</p>

## waitUntil()

```ts
// src/pages/api/signup.ts
import { defineHandler, redirect, waitUntil } from 'clarusjs/server'
import { createUser, sendWelcome } from '../../server/users.ts'

export const POST = defineHandler(async ({ request }) => {
  const user = await createUser(await request.formData())
  waitUntil(sendWelcome(user)) // the visitor doesn't wait for the mail server
  return redirect('/welcome')
})
```

It works wherever the request is answered: an endpoint, a `load()`, a guard, `handle()`, and the helpers they call.

- **A failure can't change the answer,** which has gone out. It goes to [`handleError()`](/reference/server#handleerror) and the server's log.
- **Pass the work, not a function:** `waitUntil(sendWelcome(user))`, a promise that's already running.
- **Per request only.** In the `load()` of a page built once (`'static'` or `'client'`), it's an error that fails the build: the work would run once, at build time, never per visit. Make the route `'server'`.
- **Read what it needs first.** [`useLocals()`](/reference/server#uselocals) and `cookies` belong to the request, so read them before you start the work.

## What each host allows

| Host | What keeps the work going | How long it may run |
|---|---|---|
| `clarusjs serve` | the process; on `SIGTERM` it finishes the requests in flight and this work, then exits | until the host stops the process (a container's grace period) |
| Your own server | the process | until the process exits |
| Cloudflare | `ctx.waitUntil()` | 30 seconds after the answer |
| Netlify | `context.waitUntil()` | the function's time limit |
| Vercel | the function's `waitUntil` (what `@vercel/functions` uses; you don't need that package) | the function's maximum duration |

On Netlify, the function's `context` also reaches your code as [`platform`](/reference/server#platform) {since=0.46.0}: `platform.context.geo`, `platform.context.site` and the rest.

## When work belongs in a queue

`waitUntil()` is best effort. A deploy, a crash or the host's time limit can cut the work off, and then it's lost. That's fine for a log line or a warm cache. It isn't for an email that must be sent or a payment that must be recorded.

Work that must happen belongs in a queue: write it down in the same transaction as the change that needs it, and let a worker take it from there, retrying what fails. The [Scheduled work](/guide/scheduled-work) guide's jobs table is such a queue, worked through every few minutes by the host's scheduler, and it works on every host.

## Queues {since=0.46.0}

For work that should start at once, not at the next run, use the queue your host or your database gives you. Each takes the work from the endpoint and runs it elsewhere, with retries.

### Node: pg-boss

[pg-boss](https://github.com/timgit/pg-boss) keeps the queue in the Postgres you already run. The endpoint sends; a worker, a program of its own built with the site, takes the jobs:

```ts [src/server/queue.ts]
import pg from 'pg'
import { PgBoss } from 'pg-boss'

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
export const boss = new PgBoss(process.env.DATABASE_URL!)
boss.on('error', console.error)
export const ready = boss.start().then(() => boss.createQueue('welcome'))
```

The endpoint writes the user and the job in one transaction: both are saved, or neither is.

```ts [src/pages/api/signup.ts]
import { defineHandler, redirect } from 'clarusjs/server'
import { boss, db, ready } from '../../server/queue.ts'

export const POST = defineHandler(async ({ request }) => {
  const form = await request.formData()
  await ready
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const { rows: [user] } = await client.query('INSERT INTO users (email) VALUES ($1) RETURNING id', [form.get('email')])
    // pg-boss writes the job through this transaction's connection
    await boss.send('welcome', { userId: user.id }, { db: { executeSql: (text, values) => client.query(text, values) } })
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
  return redirect('/welcome')
})
```

```ts [src/jobs/worker.ts]
import { boss, ready } from '../server/queue.ts'
import { sendWelcome } from '../server/users.ts'

await ready
await boss.work<{ userId: string }>('welcome', async ([job]) => {
  await sendWelcome(job!.data.userId) // a throw retries it
})
```

With `clarusjs({ entries: { worker: 'src/jobs/worker.ts' } })`, `vite build` writes it to `dist/server/worker.mjs`, built as the server is (see [`entries`](/reference/vite-plugin#entries)). Run it beside the site: `node dist/server/worker.mjs`, as a second process or container. A job that fails is retried.

### Cloudflare Queues

The endpoint sends through the queue's binding, and the site's own worker takes the messages, with the [worker module](/guide/deploy#the-workers-other-exports)'s `queue()`:

```ts [src/pages/api/signup.ts]
import { defineHandler } from 'clarusjs/server'

export const POST = defineHandler(async ({ request, platform }) => {
  const { email } = await request.json()
  await platform!.env.WELCOME.send({ email })
  return new Response(null, { status: 202 })
})
```

```ts [src/worker.ts]
import { sendWelcome } from './server/users.ts'

export default {
  async queue(batch: MessageBatch<{ email: string }>) {
    for (const message of batch.messages) {
      await sendWelcome(message.body.email)
      message.ack() // one that isn't acked (it threw) is delivered again
    }
  },
} satisfies ExportedHandler<Env>
```

In `wrangler.jsonc`, the queue as a producer and a consumer: `"queues": { "producers": [{ "binding": "WELCOME", "queue": "welcome" }], "consumers": [{ "queue": "welcome" }] }`. Deploy as a Worker: Pages has no queue consumers.

### Netlify Async Workloads

Turn on the Async Workloads extension for your team, and add `@netlify/async-workloads`. The endpoint sends an event:

```ts [src/pages/api/signup.ts]
import { defineHandler, redirect } from 'clarusjs/server'
import { AsyncWorkloadsClient } from '@netlify/async-workloads'

const workloads = new AsyncWorkloadsClient()

export const POST = defineHandler(async ({ request }) => {
  const user = await createUser(await request.formData())
  const { sendStatus } = await workloads.send('welcome', { data: { userId: user.id } })
  // Not taken: say so, rather than promise an email that won't come (or write it to the jobs table to try again)
  if (sendStatus !== 'succeeded') return redirect('/welcome?email=later')
  return redirect('/welcome')
})
```

A function of its own takes it, in `netlify/functions/welcome.mts` (the adapter's function sits elsewhere, so both are deployed):

```ts [netlify/functions/welcome.mts]
import { asyncWorkloadFn, type AsyncWorkloadConfig } from '@netlify/async-workloads'
import { sendWelcome } from '../../src/server/users.ts'

export default asyncWorkloadFn(async (event) => {
  await sendWelcome(event.eventData.userId) // a throw retries it: 4 more times by default
})

export const asyncWorkloadConfig: AsyncWorkloadConfig = { events: ['welcome'] }
```

### Vercel

The Vercel adapter serves every server route from one function, and a queue's consumer is a function of its own that Vercel Queues (in beta) calls. Until the adapter can name one, use the jobs table with [Vercel Cron](/guide/scheduled-work#vercel-cron), or a hosted queue that calls one of your endpoints, as a webhook does.
