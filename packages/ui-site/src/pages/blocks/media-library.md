---
title: "Media library"
group: "Blocks"
order: 26
description: "The files your server keeps as a grid of previews, a page at a time, with uploads, Copy link and Delete, and calls you replace."
layout: "/src/layouts/wide.tscl"
---

# Media library

<block-view name="media-library">

<iframe src="/view/media-library" title="Media library preview" loading="lazy" style="height: 720px"></iframe>

<<< ../../registry/blocks/media-library/media-library.tscl

<<< ../../registry/blocks/media-library/data.ts

<<< ../../registry/card.tscl

<<< ../../registry/file-upload.tscl

<<< ../../registry/progress.tscl

<<< ../../registry/button.tscl

<<< ../../registry/empty.tscl

<<< ../../registry/alert-dialog.tscl

<<< ../../registry/dialog.css

</block-view>

## Use it

Copy `media-library.tscl` into `src/pages/` (as `media.tscl`), `data.ts` beside it, and the components it imports into `src/components/ui/`. It lists your files a page at a time (Load more), uploads what's dropped or picked with its progress, copies a file's link, and deletes a file once the alert is answered. The three calls in `data.ts` are stubs: replace them with your own.

```ts
// data.ts
import { request, upload as send } from 'clarusjs/fetch'

export const list = ({ cursor, signal }: { cursor?: string; signal?: AbortSignal } = {}) =>
  request<Page>(cursor ? `/api/media?${new URLSearchParams({ cursor })}` : '/api/media', { signal })

export const upload = (file: File, { onProgress, signal }: { onProgress: (done: number) => void; signal?: AbortSignal }) => {
  const form = new FormData()
  form.append('file', file)
  return send<Media>('/api/media', { method: 'POST', body: form, signal, onProgress: ({ loaded, total }) => onProgress(total ? loaded / total : 0) })
}

export const remove = (key: string) => request('/api/media', { method: 'DELETE', body: { key } })
```

With [`cpanelStorage()`](https://clarusjs.com/guide/deploy#uploads), the endpoint is short:

```ts
// src/pages/api/media.ts
import { app, defineHandler, type RequestHandler } from 'clarusjs/server'
import { z } from 'zod'

const MAX = 10 * 1024 * 1024
const show = (f: { key: string; size: number; contentType: string }) =>
  ({ key: f.key, name: f.key.split('/').pop()!, url: app.files.url(f.key), size: f.size, type: f.contentType })

export const GET: RequestHandler = async ({ url }) => {
  const page = await app.files.list({ prefix: 'media/', cursor: url.searchParams.get('cursor') ?? undefined, limit: 24 })
  return Response.json({ files: page.files.map(show), cursor: page.cursor })
}

// The types taken, each with the extension it's stored under (the type it's served with comes from the extension)
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'application/pdf': 'pdf' }
const file = z.object({ file: z.instanceof(File).refine((f) => f.type in EXT && f.size <= MAX) })
export const POST = defineHandler({ body: file, bodyLimit: MAX + 64 * 1024 }, async ({ body }) => {
  const key = `media/${crypto.randomUUID()}.${EXT[body.file.type]}`
  await app.files.put(key, body.file)
  return show((await app.files.stat(key))!)
})

export const DELETE = defineHandler({ body: z.object({ key: z.string().startsWith('media/') }) }, async ({ body }) => {
  await app.files.delete(body.key)
  return { ok: true }
})
```

Check who's asking before each one: only the site's editors should list, add or delete files. A bucket or [Cloudinary](https://clarusjs.com/guide/cloudinary) works the same way behind these calls: see [Storage](https://clarusjs.com/guide/storage).

<needs name="media-library" />
