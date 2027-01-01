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

Work that must happen belongs in a queue: write it down in the same transaction as the change that needs it, and let a worker take it from there, retrying what fails. The [Scheduled work](/guide/scheduled-work) guide's jobs table is such a queue, worked through every few minutes by the host's scheduler.
