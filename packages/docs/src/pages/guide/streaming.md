---
title: "Streaming"
group: "Server & APIs"
order: 7
description: "Sending an answer as it's made: server-sent events with eventStream(), NDJSON, streamed downloads, and each host's limits."
---

# Streaming

<p class="td-lead">An endpoint can send its answer a piece at a time: a <code>Response</code> whose body is a stream goes to the browser as it's written. Use it for live updates (server-sent events), long lists (NDJSON) and large downloads.</p>

## Server-sent events

[`eventStream()`](/reference/server#eventstream) answers with events the browser reads with `EventSource`:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/progress.ts
import { defineHandler, eventStream } from 'clarusjs/server'

export const GET = defineHandler(() =>
  eventStream(async ({ send, signal }) => {
    for (let n = 1; n <= 5 && !signal.aborted; n++) {
      send({ event: 'tick', id: String(n), data: { n } })
      await new Promise((next) => setTimeout(next, 400))
    }
    send({ event: 'done', data: '' }) // a Response returned as it is
  }))
```
```ts [RequestHandler]
// src/pages/api/progress.ts
import { eventStream, type RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = () =>
  eventStream(async ({ send, signal }) => {
    for (let n = 1; n <= 5 && !signal.aborted; n++) {
      send({ event: 'tick', id: String(n), data: { n } })
      await new Promise((next) => setTimeout(next, 400))
    }
    send({ event: 'done', data: '' })
  })
```
:::

```ts
// in an island
const source = new EventSource('/api/progress')
source.addEventListener('tick', (e) => { ticks = [...ticks, JSON.parse(e.data).n] })
source.addEventListener('done', () => source.close())
```

Try it:

<events-demo />

- **`EventSource` reconnects** when the stream ends, sending the last `id` as `Last-Event-ID`. Send a last event (`done` here) and close it, or the browser asks again.
- **Events aren't held back:** the answer tells proxies and CDNs not to buffer or compress it.
- **It's a `GET`,** so it carries cookies but no body. Pass what it needs in the query, or read the stream with [`events()`](/reference/fetch#events) from `clarusjs/fetch`, which takes any method and body (it doesn't reconnect).

## NDJSON

For a list the browser can show as it arrives, send a JSON value per line:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/rows.ts
import { defineHandler } from 'clarusjs/server'

export const GET = defineHandler(() => {
  const encoder = new TextEncoder()
  const rows = db.rows()[Symbol.asyncIterator]()
  // A row per pull(): read as fast as the client reads, so a slow one doesn't queue the whole result.
  const body = new ReadableStream({
    async pull(controller) {
      const { done, value } = await rows.next()
      if (done) controller.close()
      else controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'))
    },
    cancel: () => rows.return?.(), // the visitor left: stop the query
  })
  return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } })
})
```
```ts [RequestHandler]
// src/pages/api/rows.ts
import type { RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = () => {
  const encoder = new TextEncoder()
  const rows = db.rows()[Symbol.asyncIterator]()
  // A row per pull(): read as fast as the client reads, so a slow one doesn't queue the whole result.
  const body = new ReadableStream({
    async pull(controller) {
      const { done, value } = await rows.next()
      if (done) controller.close()
      else controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'))
    },
    cancel: () => rows.return?.(), // the visitor left: stop the query
  })
  return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } })
}
```
:::

Read it with [`ndjson()`](/reference/fetch#ndjson) from `clarusjs/fetch`, a value at a time as the lines arrive:

```ts
import { ndjson } from 'clarusjs/fetch'

for await (const row of ndjson<Row>('/api/rows')) rows = [...rows, row]
```

[`events()`](/reference/fetch#events) reads server-sent events the same way, without `EventSource`, so with any method and body. Leaving the loop, or aborting its `signal`, cancels the request. Here both read as the answer arrives, and Stop aborts:

<reader-demo />

## Downloads

A large file is sent as it's read, without holding it: pass a stream as the body, and name it with `Content-Disposition`:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/export.ts (on clarusjs serve)
import { defineHandler } from 'clarusjs/server'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'

export const GET = defineHandler(() =>
  new Response(Readable.toWeb(createReadStream('/var/exports/latest.csv')) as ReadableStream, {
    headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="export.csv"' },
  }))
```
```ts [RequestHandler]
// src/pages/api/export.ts (on clarusjs serve)
import type { RequestHandler } from 'clarusjs/server'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'

export const GET: RequestHandler = () =>
  new Response(Readable.toWeb(createReadStream('/var/exports/latest.csv')) as ReadableStream, {
    headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="export.csv"' },
  })
```
:::

A file in a bucket is better sent [from the bucket](/guide/storage#downloads), with a redirect to a signed URL.

## Stopping when the visitor leaves

When the visitor closes the tab, the answer's stream is cancelled: `eventStream()`'s `signal` aborts, and a `ReadableStream`'s `cancel()` runs. `request.signal` aborts too (see [Endpoints](/reference/server#endpoints) for where). Pass it to the work you start, so a stream nobody reads stops costing you.

An error while the stream is being sent can't change the answer, whose status has gone out: the stream ends early, and the error goes to the server's log and [`handleError()`](/reference/server#handleerror).

## Telling everyone {since=0.46.0}

A stream belongs to the server that answered it. With one server, a message for everyone (a new comment, a price that changed) goes to a list of that server's streams. With more than one, each server holds some of the streams, so the message goes through something they all hear: Postgres `LISTEN`/`NOTIFY`, or Redis pub/sub. Each server listens once, and hands what it hears to its own streams:

```ts [src/server/broadcast.ts]
import pg from 'pg'

// Each open stream of this server: what it does with a message, and how it ends
const streams = new Map<(message: string) => void, () => void>()
let listening: Promise<void> | undefined

// One connection per server that LISTENs. When it drops, every stream ends: each browser's EventSource reconnects,
// and the first to come back listens again
const listen = () => (listening ??= (async () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  const drop = () => { listening = undefined; client.end().catch(() => {}); for (const end of streams.values()) end() }
  client.on('error', drop)
  client.on('end', drop)
  client.on('notification', ({ payload }) => { for (const hear of streams.keys()) hear(payload ?? '') })
  await client.connect()
  await client.query('LISTEN news')
})().catch((error) => { listening = undefined; throw error })) // a failed start isn't kept: the next one tries again

/** Hands each message to `hear` until `signal` aborts or the connection drops. */
export async function follow(hear: (message: string) => void, signal: AbortSignal): Promise<void> {
  await listen()
  if (signal.aborted) return // gone while it connected
  await new Promise<void>((end) => {
    streams.set(hear, end)
    signal.addEventListener('abort', () => end(), { once: true })
  })
  streams.delete(hear)
}

/** To every server's streams; a payload holds up to 8,000 bytes: send an id for more. */
export const publish = (db: pg.Pool, message: string) => db.query('SELECT pg_notify($1, $2)', ['news', message])
```

```ts [src/pages/api/news.ts]
import { defineHandler, eventStream } from 'clarusjs/server'
import { follow } from '../../server/broadcast.ts'

export const GET = defineHandler(() =>
  eventStream(({ send, signal }) => follow((message) => send({ event: 'news', data: message }), signal)))
```

Declare `DATABASE_URL` with `clarusjs({ env: { server: ['DATABASE_URL'] } })` (the [`env` option](/reference/vite-plugin#env)): a build without it fails, naming it.

- **Send what happened, not everything:** a short message (`{ "comment": 42 }`), and the page fetches the rest.
- **Missed messages stay missed:** `NOTIFY` keeps nothing, so a browser that reconnects gets only what's sent after. When that matters, save each message in a table with an id, send the id with it (`send({ id, … })`), and on a reconnect send what's after the request's `Last-Event-ID` first.
- **On Cloudflare**, a Durable Object is the one place every request reaches: a room holds its sockets and sends to all of them (see [a chat room](/guide/deploy#a-chat-room)).
- **Functions (Netlify, Vercel)** stop a stream at their time limit. `EventSource` reconnects on its own, and a listener per function instance adds up: there, a hosted pub/sub service may be cheaper.

## The hosts' limits

| Host | Streams | Limits |
|---|---|---|
| `clarusjs serve` | yes | none of its own; a proxy in front may buffer (nginx: `X-Accel-Buffering: no`, which `eventStream()` sends) |
| Vercel | yes | the function's maximum duration (300 s by default) |
| Netlify | yes | 60 s and 20 MB per streamed answer |
| Cloudflare | yes | no duration limit while the client is connected; CPU time limits still apply |

For a stream longer than the host allows, let `EventSource` reconnect and carry on from `Last-Event-ID`.
