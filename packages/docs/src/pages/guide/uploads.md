---
title: "Uploads"
group: "Server & APIs"
order: 3
description: "Files in an endpoint: a schema that checks them, a body limit per route, large files streamed, progress, hosts' limits and the checks uploads need."
---

# Uploads

<p class="td-lead">A file reaches your server as a form field. An <a href="/guide/fetching-recipes#uploading-a-file">island sends it</a> with <code>FormData</code>, an endpoint checks it and stores it. For files of more than a few megabytes, or on a serverless host, send them <a href="/guide/storage">straight to storage</a> instead.</p>

## Taking a file in an endpoint

[`defineHandler()`](/reference/server#definehandler) reads a `multipart/form-data` body into an object, a `File` for each file field, and checks it with your schema before the handler runs:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/avatar.ts
import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

const MAX = 2 * 1024 * 1024

const body = z.object({
  file: z
    .instanceof(File)
    .refine((f) => ['image/png', 'image/jpeg'].includes(f.type), 'PNG or JPEG only')
    .refine((f) => f.size <= MAX, 'Up to 2 MB'),
})

export const POST = defineHandler({ body, bodyLimit: MAX + 64 * 1024 }, async ({ body }) => {
  const key = `avatars/${crypto.randomUUID()}.${body.file.type === 'image/png' ? 'png' : 'jpg'}`
  await store(key, body.file) // your storage: a disk, a bucket (see Storage)
  return { key }
})
```
```ts [RequestHandler]
// src/pages/api/avatar.ts
import type { RequestHandler } from 'clarusjs/server'
import { z } from 'zod'

const MAX = 2 * 1024 * 1024

const body = z.object({
  file: z
    .instanceof(File)
    .refine((f) => ['image/png', 'image/jpeg'].includes(f.type), 'PNG or JPEG only')
    .refine((f) => f.size <= MAX, 'Up to 2 MB'),
})

export const config = { bodyLimit: MAX + 64 * 1024 }

export const POST: RequestHandler = async ({ request }) => {
  const parsed = body.safeParse(Object.fromEntries(await request.formData()))
  if (!parsed.success) return Response.json({ issues: parsed.error.issues }, { status: 400 })
  const { file } = parsed.data
  const key = `avatars/${crypto.randomUUID()}.${file.type === 'image/png' ? 'png' : 'jpg'}`
  await store(key, file) // your storage: a disk, a bucket (see Storage)
  return Response.json({ key })
}
```
:::

- **A file that fails the schema** gets a `400` with the issues, as any body does.
- **`bodyLimit`** is the most bytes this route takes. It may be above the site's limit ([`api.bodyLimit`](/reference/vite-plugin#apibodylimit), 1 MB by default): only this route takes more. A body past it gets a `413` (problem details, `title: 'Payload too large'`) while it arrives, before the whole of it is read. Leave room for the form's own bytes (field names, boundaries) above the file's size.
- **The body is held in memory** while it's parsed: count on about three times its size. Keep `bodyLimit` to what the route needs: a few such requests at once is that many times the memory.

Try it: the demo below sends a file to an endpoint like this one, which checks the type and size and answers the key it would store it under. The progress comes from the browser.

<uploadDemo />

## Showing progress

`fetch()` doesn't report how much of a body has been sent. [`upload()`](/reference/fetch#upload) from `clarusjs/fetch` does: it's [`request()`](/reference/fetch#request) sent with `XMLHttpRequest`, with an `onProgress` option:

```ts
import { upload } from 'clarusjs/fetch'

const ctl = new AbortController()
const saved = await upload('/api/avatar', {
  method: 'POST',
  body: form, // a FormData
  signal: ctl.signal, // ctl.abort() cancels it
  onProgress: ({ loaded, total }) => { if (total) percent = Math.round((loaded / total) * 100) },
})
```

The answer is read as `request()` reads it, and a refusal throws with its `status` and `data` (the problem details: `data.title` is `'Payload too large'` for a 413). The demo above is this, in an island.

## Large files

A large file doesn't need to pass through your server at all: have the endpoint sign an upload URL, and the browser sends the file [straight to storage](/guide/storage). That's the way on serverless hosts, whose limits are low (below).

On your own server (`clarusjs serve`), a plain endpoint can pass the body on as it arrives, without holding it:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/files/[name].ts
import { defineHandler } from 'clarusjs/server'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { Writable } from 'node:stream'

export const config = { bodyLimit: 500 * 1024 * 1024 } // 500 MB, this route only (a +config.ts sets it for a folder)

// No body schema, so the body is left unread for the handler to stream.
export const PUT = defineHandler(async ({ request }) => {
  const key = crypto.randomUUID()
  const path = `/var/uploads/${key}`
  try {
    await request.body!.pipeTo(Writable.toWeb(createWriteStream(path)))
  } catch (err) {
    await rm(path, { force: true }) // no partial file left behind (past the limit, or the client left)
    throw err // past config.bodyLimit, this is still answered 413
  }
  return Response.json({ key }, { status: 201 })
})
```
```ts [RequestHandler]
// src/pages/api/files/[name].ts
import type { RequestHandler } from 'clarusjs/server'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { Writable } from 'node:stream'

export const config = { bodyLimit: 500 * 1024 * 1024 } // 500 MB, this route only (a +config.ts sets it for a folder)

export const PUT: RequestHandler = async ({ request }) => {
  const key = crypto.randomUUID()
  const path = `/var/uploads/${key}`
  try {
    await request.body!.pipeTo(Writable.toWeb(createWriteStream(path)))
  } catch (err) {
    await rm(path, { force: true }) // no partial file left behind (past the limit, or the client left)
    throw err // past config.bodyLimit, this is still answered 413
  }
  return Response.json({ key }, { status: 201 })
}
```
:::

The browser sends the file itself as the body (`fetch(url, { method: 'PUT', body: file })`), not a form. Past `config.bodyLimit` the read fails and the answer is `413`.

## The hosts' limits

| Host | The most a request body may hold |
|---|---|
| `clarusjs serve`, `vite preview`, the dev server | the route's `bodyLimit`, else the site's (1 MB by default) |
| Vercel | 4.5 MB |
| Netlify | about 6 MB |
| Cloudflare | 100 MB (Free and Pro plans), and 128 MB of memory for the Worker |

On those hosts, upload to [storage](/guide/storage) for anything larger.

## Checks every upload needs

- **Name it yourself.** Use a key you make (`crypto.randomUUID()`), never the visitor's file name as a path or key: `../../etc/passwd` is a valid file name.
- **Check the type and size on the server.** The browser's `accept` and the file's `type` come from the visitor; check them in your schema, and, for images, read the file's first bytes if it matters.
- **Serve uploads where they can't run as your site.** An HTML or SVG file served from your own origin runs as your page. Serve uploads from another origin (a bucket's, a CDN's), or with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **Writes need a session.** An upload endpoint is a `POST` or `PUT`, which the [cross-site check](/reference/server#endpoints) already guards; check the visitor in a [guard](/reference/server#guard) as for any write.
