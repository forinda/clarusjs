---
title: "Storage"
group: "Server & APIs"
order: 4
description: "Files in S3, R2 and S3-compatible stores: the endpoint signs an upload URL and the browser sends the file straight to the bucket."
---

# Storage

<p class="td-lead">Keep files in an object store (Amazon S3, Cloudflare R2, or any S3-compatible one) rather than on your server's disk. The usual way: your endpoint <strong>signs</strong> a short-lived upload URL, and the browser sends the file <strong>straight to the bucket</strong>. The file never passes through your server, so its body limit and memory don't matter.</p>

## Presigned uploads

1. The island asks your endpoint for an upload URL, with the file's type and size.
2. The endpoint checks the visitor, picks a key, and signs a `PUT` URL for it, valid for a minute.
3. The browser `PUT`s the file to that URL.
4. The island tells your endpoint it's done; the endpoint checks the object is there and its size (a `HEAD`) before it records it.

Try it: this demo does steps 1 to 3 against a simulated bucket on this site, which takes a `PUT` only with a valid, unexpired signature.

<storageDemo />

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

::: code-group handler
```ts [defineHandler()]
// src/pages/api/upload-url.ts
import { defineHandler } from 'clarusjs/server'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { z } from 'zod'

// WHEN_REQUIRED: no checksum of an empty body in the URL, which some S3-compatible stores check against the upload.
const s3 = new S3Client({ region: process.env.S3_REGION, requestChecksumCalculation: 'WHEN_REQUIRED' })
const body = z.object({ type: z.enum(['image/png', 'image/jpeg', 'application/pdf']), size: z.number().max(50_000_000) })

export const POST = defineHandler({ body }, async ({ body, locals }) => {
  const key = `uploads/${locals.user.id}/${crypto.randomUUID()}`
  const command = new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: body.type })
  // content-type signed: a PUT with another type fails the signature check.
  return { key, url: await getSignedUrl(s3, command, { expiresIn: 60, signableHeaders: new Set(['content-type']) }) }
})
```
```ts [RequestHandler]
// src/pages/api/upload-url.ts
import type { RequestHandler } from 'clarusjs/server'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { z } from 'zod'

// WHEN_REQUIRED: no checksum of an empty body in the URL, which some S3-compatible stores check against the upload.
const s3 = new S3Client({ region: process.env.S3_REGION, requestChecksumCalculation: 'WHEN_REQUIRED' })
const body = z.object({ type: z.enum(['image/png', 'image/jpeg', 'application/pdf']), size: z.number().max(50_000_000) })

export const POST: RequestHandler = async ({ request, locals }) => {
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ issues: parsed.error.issues }, { status: 400 })
  const key = `uploads/${locals.user.id}/${crypto.randomUUID()}`
  const command = new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: parsed.data.type })
  // content-type signed: a PUT with another type fails the signature check.
  return Response.json({ key, url: await getSignedUrl(s3, command, { expiresIn: 60, signableHeaders: new Set(['content-type']) }) })
}
```
:::

Signing `content-type` means the bucket refuses a `PUT` with another type than the one you checked. The size isn't bound by the URL: check it when the upload is done, and delete an object that's too large:

```ts
// src/pages/api/upload-done.ts: the island calls it with the key once the PUT succeeded
import { DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'

const head = await s3.send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: body.key }))
if ((head.ContentLength ?? 0) > 50_000_000) {
  await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: body.key }))
  return Response.json({ error: 'Too large' }, { status: 413 })
}
// record it
```

## Signing on Cloudflare Workers

The R2 binding can't sign URLs. Sign with R2's S3 API and [`aws4fetch`](https://github.com/mhart/aws4fetch), which runs on Workers:

::: code-group handler
```ts [defineHandler()]
// src/pages/api/upload-url.ts
import { defineHandler } from 'clarusjs/server'
import { AwsClient } from 'aws4fetch'
import { body } from './upload-schema.ts' // the type and size schema above

const r2 = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! })

export const POST = defineHandler({ body }, async ({ body }) => {
  const key = `uploads/${crypto.randomUUID()}`
  const url = new URL(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${process.env.R2_BUCKET}/${key}`)
  url.searchParams.set('X-Amz-Expires', '60')
  const signed = await r2.sign(new Request(url, { method: 'PUT', headers: { 'content-type': body.type } }), { aws: { signQuery: true, allHeaders: true } })
  return { key, url: signed.url }
})
```
```ts [RequestHandler]
// src/pages/api/upload-url.ts
import type { RequestHandler } from 'clarusjs/server'
import { AwsClient } from 'aws4fetch'
import { body } from './upload-schema.ts' // the type and size schema above

const r2 = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! })

export const POST: RequestHandler = async ({ request }) => {
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ issues: parsed.error.issues }, { status: 400 })
  const key = `uploads/${crypto.randomUUID()}`
  const url = new URL(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${process.env.R2_BUCKET}/${key}`)
  url.searchParams.set('X-Amz-Expires', '60')
  const signed = await r2.sign(new Request(url, { method: 'PUT', headers: { 'content-type': parsed.data.type } }), { aws: { signQuery: true, allHeaders: true } })
  return Response.json({ key, url: signed.url })
}
```
:::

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

Serve files from the bucket's own origin (or a CDN in front of it), not through your site: an HTML or SVG file on your site's origin would run as your page. For private files, have an endpoint check the visitor and redirect to a signed `GET` URL (`GetObjectCommand` with `getSignedUrl`, or `aws4fetch`) that expires in a minute.

## Other S3-compatible stores

The same code works with any store that speaks the S3 API (Backblaze B2, DigitalOcean Spaces, MinIO, Wasabi): give `S3Client` the store's `endpoint` (and `forcePathStyle: true` for MinIO), or `aws4fetch` the store's URL.

## Checks

- **Pick the key on the server,** under the visitor's own prefix, and never from the file name.
- **Check the type and size before signing,** and sign the type, so the bucket enforces it. The URL doesn't bind the size: check it afterwards.
- **Keep the expiry short:** a minute is enough to start an upload.
- **Confirm before you record it:** the browser saying it's done isn't proof; `HEAD` the key from the server, check its size, and delete it if it's too large.
