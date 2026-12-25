---
title: "Storage"
group: "Server & APIs"
order: 4
description: "Where uploads go on each host: a disk folder (cPanel, a VPS, Docker) or an S3-compatible bucket, chosen in one module, with presigned uploads to the bucket."
---

# Storage

<p class="td-lead">Uploaded files go to a folder on a disk that lasts (cPanel, a VPS, a Docker volume) or to an object store (Amazon S3, Cloudflare R2, or any S3-compatible one). With a bucket, the usual way is for your endpoint to <strong>sign</strong> a short-lived upload URL, so the browser sends the file <strong>straight to the bucket</strong>: it never passes through your server, so its body limit and memory don't matter.</p>

## Where files go

| Host | Files go | How |
|---|---|---|
| [cPanel](/guide/deploy#uploads) | a folder in your account, served by Apache | [`cpanelStorage()`](/guide/deploy#uploads) |
| a VPS, [Docker](#on-a-disk-docker-and-a-vps) | a folder on a disk that lasts (a volume) | `cpanelStorage()` with `UPLOADS_DIR` |
| Netlify, Vercel, Cloudflare | a bucket: their disks don't last between requests | the recipes below |
| anywhere, for images and video | [Cloudinary](/guide/cloudinary), which also resizes them | its upload API |

Whichever it is, keep the choice in [one module](#one-module-for-your-files), so moving host changes a variable, not your code.

## One module for your files {since=0.39.0}

The rest of the app imports `files()` from here, and never knows where the files are: a bucket when `S3_BUCKET` is set, the uploads folder of [`cpanelStorage()`](/guide/deploy#uploads) otherwise.

```ts
// src/server/files.ts
import { app } from 'clarusjs/server'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

export type Store = { put(key: string, file: Blob): Promise<void>; url(key: string): string; delete(key: string): Promise<void> }

function bucket(name: string): Store {
  const s3 = new S3Client({ region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT, forcePathStyle: Boolean(process.env.S3_ENDPOINT) })
  return {
    async put(key, file) {
      await s3.send(new PutObjectCommand({ Bucket: name, Key: key, Body: new Uint8Array(await file.arrayBuffer()), ContentType: file.type }))
    },
    url: (key) => `${process.env.S3_PUBLIC_URL}/${key}`, // the bucket's public address, or a CDN in front of it
    async delete(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: name, Key: key }))
    },
  }
}

let store: Store | undefined
export const files = (): Store => (store ??= process.env.S3_BUCKET ? bucket(process.env.S3_BUCKET) : app.files)
```

```ts
// src/pages/api/avatar.ts: the same on every host
import { defineHandler } from 'clarusjs/server'
import { files } from '../../server/files.ts'

export const POST = defineHandler({ body }, async ({ body }) => { // body: the file's checks, as in Uploads
  const key = `avatars/${crypto.randomUUID()}.${body.file.type === 'image/png' ? 'png' : 'jpg'}` // the type Uploads' checks allow
  await files().put(key, body.file)
  return { url: files().url(key) }
})
```

- **The vendor's SDK stays in your code,** not in clarusjs: when it changes, this file changes, nothing else. Another store is another function with the same three methods.
- **Three methods only.** For `get`, `stat`, `list`, `respond` and private files, use [Files in a bucket](/guide/bucket-files): every method of `app.files`, so the rest of the app works on either store.
- **Through your server, the file counts against the host's body limit** (4.5 MB on Vercel, about 6 MB on Netlify). Larger files go [straight to the bucket](#presigned-uploads).

## On a disk: Docker and a VPS

A container's own disk goes when it's replaced: keep uploads on a volume, and point `cpanelStorage()` at it.

```sh
docker run -p 3000:3000 -v uploads:/data/uploads -e UPLOADS_DIR=/data/uploads -e ORIGIN=https://example.com my-site
```

The site serves them through [one route](/guide/deploy#uploads) (`app.files.respond()`, with `Range` and the protective headers), or a reverse proxy serves the folder itself, with the same headers:

```nginx
location /uploads/ {
  alias /data/uploads/;
  add_header X-Content-Type-Options nosniff always;
  add_header Content-Security-Policy sandbox always;
  location ~* \.(html?|svg|xml)$ { add_header Content-Disposition attachment always; add_header X-Content-Type-Options nosniff always; add_header Content-Security-Policy sandbox always; }
}
```

Back up the volume: unlike cPanel's, a container host doesn't do it for you.

## Presigned uploads

1. The island asks your endpoint for an upload URL, with the file's type and size.
2. The endpoint checks the visitor, the type and the size, picks a key, and signs a `PUT` URL for exactly that type and size, valid for a minute.
3. The browser `PUT`s the file to that URL.
4. The island tells your endpoint it's done; the endpoint checks the object is there (a `HEAD`) before it records it.

Try it: this demo does steps 1 to 3 against a simulated bucket on this site, which takes a `PUT` only with a valid, unexpired signature, of the signed type and size.

<storage-demo />

The island's part:

```ts
const type = file.type || 'application/octet-stream'
const signed = await request('/api/upload-url', { method: 'POST', body: { type, size: file.size } })
const put = await fetch(signed.url, { method: 'PUT', body: file, headers: { 'content-type': type } })
if (!put.ok) throw new Error('The upload failed.')
```

For progress, send it with [`upload()`](/reference/fetch#upload) instead, with the same method, body and headers, as in [Uploads](/guide/uploads#showing-progress).

## Signing on Node and Vercel

With the AWS SDK (`@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`):

```ts
// src/pages/api/upload-url.ts
import { defineHandler } from 'clarusjs/server'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { z } from 'zod'

// WHEN_REQUIRED: no checksum of an empty body in the URL, which some S3-compatible stores check against the upload.
const s3 = new S3Client({ region: process.env.S3_REGION, requestChecksumCalculation: 'WHEN_REQUIRED' })
const body = z.object({ type: z.enum(['image/png', 'image/jpeg', 'application/pdf']), size: z.number().int().positive().max(50_000_000) })

export const POST = defineHandler({ body }, async ({ body, locals }) => {
  const key = `uploads/${locals.user.id}/${crypto.randomUUID()}`
  const command = new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: body.type, ContentLength: body.size })
  // content-type and content-length signed: a PUT with another type or size fails the signature check.
  const signableHeaders = new Set(['content-type', 'content-length'])
  return { key, url: await getSignedUrl(s3, command, { expiresIn: 60, signableHeaders }) }
})
```

Signing both headers means the bucket refuses a `PUT` with another type or another size than the ones you checked, before it stores anything. The island's code stays the same: the browser sets `content-length` itself, from the file.

The browser saying the upload is done isn't proof it arrived. Before you record it, `HEAD` the key from the server:

```ts
// src/pages/api/upload-done.ts: the island calls it with the key once the PUT succeeded
import { HeadObjectCommand } from '@aws-sdk/client-s3'

// null only for a missing key: wrong credentials or a network failure still throw
const head = await s3.send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: body.key }))
  .catch((err: Error) => { if (err.name === 'NotFound') return null; throw err })
if (!head) return Response.json({ error: 'Not uploaded' }, { status: 404 })
// record it, with head.ContentLength and head.ContentType
```

A file whose upload is never confirmed stays in the bucket unrecorded. To clear those, sign uploads under a prefix of their own (`pending/`), copy each one to its final key when it's confirmed, and give the bucket a lifecycle rule that expires `pending/` after a day.

## Signing on Cloudflare Workers

The R2 binding can't sign URLs. Sign with R2's S3 API and [`aws4fetch`](https://github.com/mhart/aws4fetch), which runs on Workers:

```ts
// src/pages/api/upload-url.ts
import { defineHandler } from 'clarusjs/server'
import { AwsClient } from 'aws4fetch'
import { body } from './upload-schema.ts' // the type and size schema above

const r2 = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! })

export const POST = defineHandler({ body }, async ({ body }) => {
  const key = `uploads/${crypto.randomUUID()}`
  const url = new URL(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${process.env.R2_BUCKET}/${key}`)
  url.searchParams.set('X-Amz-Expires', '60')
  // allHeaders: both headers signed, so R2 refuses another type or size
  const headers = { 'content-type': body.type, 'content-length': String(body.size) }
  const signed = await r2.sign(new Request(url, { method: 'PUT', headers }), { aws: { signQuery: true, allHeaders: true } })
  return { key, url: signed.url }
})
```

Reading and writing from the Worker itself (no signing) goes through the binding, as [`platform.env`](/reference/server#platform): `await platform.env.FILES.put(key, request.body)`, `await platform.env.FILES.get(key)`.

## Bucket CORS

The browser sends the `PUT` to the bucket's origin, so the bucket must allow your site's. On S3 (and R2, in the bucket's settings):

```json
[
  {
    "AllowedOrigins": ["https://example.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Add `http://localhost:5173` for development, in a bucket you use only for that.

## Small files through the endpoint

When the server must see the file (to resize an image, to scan it), or for small files such as avatars, take it in an endpoint as in [Uploads](/guide/uploads) and write it to the bucket from there:

```ts
await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: Buffer.from(await body.file.arrayBuffer()), ContentType: body.file.type }))
```

This counts against your host's body limit (4.5 MB on Vercel, about 6 MB on Netlify) and its memory.

## Downloads

Serve files from the bucket's own origin (or a CDN in front of it), not through your site: an HTML or SVG file on your site's origin would run as your page. For private files, have an endpoint check the visitor and redirect to a signed `GET` URL ([Private files](/guide/bucket-files#private-files) does it with `respond()`) (`GetObjectCommand` with `getSignedUrl`, or `aws4fetch`) that expires in a minute.

## Other S3-compatible stores

The same code works with any store that speaks the S3 API (Backblaze B2, DigitalOcean Spaces, MinIO, Wasabi): give `S3Client` the store's `endpoint` (and `forcePathStyle: true` for MinIO), or `aws4fetch` the store's URL.

## Checks

- **Pick the key on the server,** under the visitor's own prefix, and never from the file name.
- **Check the type and size before signing,** and sign both, so the bucket enforces them.
- **Keep the expiry short:** a minute is enough to start an upload.
- **Confirm before you record it:** the browser saying it's done isn't proof; `HEAD` the key from the server.
