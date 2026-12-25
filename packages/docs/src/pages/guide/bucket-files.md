---
title: "Files in a bucket"
group: "Server & APIs"
order: 5
description: "A bucket module with every method app.files has (get, stat, list, respond), so one app runs on a disk folder or a bucket, private files included."
---

# Files in a bucket

<p class="td-lead">The <a href="/guide/storage#one-module-for-your-files">storage module</a> picks a bucket or the <code>cpanelStorage()</code> folder, but its bucket can only <code>put</code>, <code>url</code> and <code>delete</code>. This one has every method of <code>app.files</code>, so code that reads, lists or serves files runs on either store, chosen by one variable. It uses the vendor's SDK in your own code: clarusjs ships no bucket driver.</p>

## The module

Install the AWS SDK (`@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`), then copy this file. `Files` is the type `app.files` has, from `@clarusjs/deploy/storage`:

```ts
// src/server/s3-files.ts
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { Files } from '@clarusjs/deploy/storage'

export type S3Options = { bucket: string; region?: string; endpoint?: string; publicUrl?: string; maxBytes?: number }

/** `Files`, plus what only a bucket can do: URLs the browser uses without your server. */
export interface S3Files extends Files {
  /** A URL the browser can `PUT` one file of exactly `size` bytes to, and the headers to send with it. */
  signUpload(key: string, size: number, expiresIn?: number): Promise<{ url: string; headers: Record<string, string> }>
  /** A URL that opens `key` for a short time; with `filename`, it downloads under that name. */
  signDownload(key: string, options?: { filename?: string; expiresIn?: number }): Promise<string>
}

// The types you take. A file's type comes from its key's extension, as on a disk.
const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8', zip: 'application/zip',
}
const typeOf = (key: string) => TYPES[key.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'
const valid = (key: string) => key.length <= 1024 && key.split('/').every((part) => /^(?!\.)[^/\\\0]+$/.test(part))

export function s3Files({ bucket, region = 'us-east-1', endpoint, publicUrl, maxBytes }: S3Options): S3Files {
  // The keys come from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. WHEN_REQUIRED: some S3-compatible stores refuse the
  // SDK's newer checksums.
  const s3 = new S3Client({ region, endpoint, forcePathStyle: Boolean(endpoint), requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' })
  const at = (key: string) => {
    if (!valid(key)) throw new Error(`Invalid file key ${JSON.stringify(key)}`)
    return { Bucket: bucket, Key: key }
  }
  // `value` for these S3 errors; any other failure (permissions, no such bucket, network) still throws
  const on = <T, V>(names: string[], value: V, run: Promise<T>): Promise<T | V> =>
    run.catch((err: Error) => { if (names.includes(err.name)) return value; throw err })

  const files: S3Files = {
    async put(key, body) {
      // Held in memory, counted as it's read, and refused once past maxBytes: send large files straight to the bucket,
      // with signUpload()
      const reader = new Response(body as BodyInit).body!.getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        size += part.value.byteLength
        if (maxBytes !== undefined && size > maxBytes) {
          await reader.cancel()
          throw new Error(`${key} is larger than ${maxBytes} bytes`)
        }
        chunks.push(part.value)
      }
      const bytes = new Uint8Array(size)
      chunks.reduce((offset, chunk) => (bytes.set(chunk, offset), offset + chunk.byteLength), 0)
      await s3.send(new PutObjectCommand({ ...at(key), Body: bytes, ContentType: typeOf(key) }))
    },
    async get(key) {
      const stream = await files.getStream(key)
      return stream && new Uint8Array(await new Response(stream).arrayBuffer())
    },
    async getStream(key, range) {
      if (!valid(key)) return null
      const { start = 0, end } = range ?? {}
      const Range = start || end !== undefined ? `bytes=${start}-${end ?? ''}` : undefined
      const read = s3.send(new GetObjectCommand({ ...at(key), Range })).then(({ Body }) => Body!.transformToWebStream() as ReadableStream<Uint8Array>)
      return on(['NoSuchKey'], null, on(['InvalidRange'], new Blob([]).stream(), read)) // InvalidRange: past the end
    },
    async stat(key) {
      if (!valid(key)) return null
      const head = await on(['NotFound', 'NoSuchKey'], null, s3.send(new HeadObjectCommand(at(key))))
      return head && { key, size: head.ContentLength ?? 0, lastModified: head.LastModified!, contentType: typeOf(key) }
    },
    exists: async (key) => (await files.stat(key)) !== null,
    async delete(key) {
      if (valid(key)) await s3.send(new DeleteObjectCommand(at(key)))
    },
    async list(options) {
      const { prefix, cursor, limit = 1000 } = options ?? {}
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, StartAfter: cursor, MaxKeys: limit })) // S3 gives 1000 at most
      const found = (page.Contents ?? []).map((o) => ({ key: o.Key!, size: o.Size ?? 0, lastModified: o.LastModified!, contentType: typeOf(o.Key!) }))
      return page.IsTruncated ? { files: found, cursor: found.at(-1)!.key } : { files: found }
    },
    url(key) {
      if (!publicUrl) throw new Error('This bucket is private: use respond() or signDownload()')
      return `${publicUrl.replace(/\/+$/, '')}/${at(key).Key.split('/').map(encodeURIComponent).join('/')}`
    },
    // A redirect to the bucket, which handles ranges; the file never passes through your server or runs on its origin.
    // SVG, HTML and XML can run scripts where they open: those download instead, as on a disk.
    async respond(key) {
      if (!(await files.exists(key))) return new Response('Not found', { status: 404 })
      const active = /svg|html|xml/.test(typeOf(key))
      const location = await files.signDownload(key, active ? { filename: key.split('/').pop() } : {})
      return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } })
    },
    async signUpload(key, size, expiresIn = 60) {
      if (!Number.isSafeInteger(size) || size < 0 || (maxBytes !== undefined && size > maxBytes)) throw new Error(`Invalid size ${size} for ${key}`)
      const type = typeOf(key)
      // Both signed: the bucket refuses another type or another size
      const url = await getSignedUrl(s3, new PutObjectCommand({ ...at(key), ContentType: type, ContentLength: size }), { expiresIn, signableHeaders: new Set(['content-type', 'content-length']) })
      return { url, headers: { 'content-type': type } } // the browser sends content-length itself
    },
    signDownload(key, options) {
      const { filename, expiresIn = 60 } = options ?? {}
      const name = filename && `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`
      return getSignedUrl(s3, new GetObjectCommand({ ...at(key), ResponseContentDisposition: name || undefined }), { expiresIn })
    },
  }
  return files
}
```

- **Missing is `null`, failing is an error:** `get`, `getStream` and `stat` give `null` for a key that isn't there, and throw for wrong credentials, a missing bucket or the network, as the disk folder does.
- **The type comes from the key's extension,** as on the disk: name keys with the extension of a type you allow (`invoices/42.pdf`).
- **`put` holds the file in memory,** up to `maxBytes` (it stops reading past it): keep it for small files, and send large ones [straight to the bucket](#uploads-straight-to-the-bucket). `signUpload()` refuses a size over `maxBytes` too.
- **SVG, HTML and XML download** from `respond()` instead of opening, since they can run scripts where they open, as on a disk.
- **Any S3-compatible store:** give `endpoint` for MinIO, R2, Spaces, B2 or Wasabi ([other stores](/guide/storage#other-s3-compatible-stores)).

## One store or the other

```ts
// src/server/files.ts
import { app } from 'clarusjs/server'
import type { Files } from '@clarusjs/deploy/storage'
import { s3Files } from './s3-files.ts'

let store: Files | undefined
export const files = (): Files =>
  (store ??= process.env.S3_BUCKET ? s3Files({ bucket: process.env.S3_BUCKET, region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT, publicUrl: process.env.S3_PUBLIC_URL }) : app.files)
```

On cPanel, leave `S3_BUCKET` unset and the files stay in the uploads folder of [`cpanelStorage()`](/guide/deploy#uploads); anywhere else, set it.

## Private files

Documents, invoices, ID photos: a private bucket answers a plain link with 403, so `url()` can't serve them (it throws without `publicUrl`). Serve them from one route that checks who's asking, then answers with `respond()`:

```ts
// src/pages/files/[...key].ts
import { defineHandler, error } from 'clarusjs/server'
import { files } from '../../server/files.ts'

export const GET = defineHandler(async ({ params, locals, request }) => {
  if (!locals.user || !params.key.startsWith(`users/${locals.user.id}/`)) return error(404)
  return files().respond(params.key, request)
})
```

On a disk, `respond()` sends the file, with ranges and the headers that keep it from running as your site. From a bucket it answers with a redirect to a link signed for a minute: the file comes from the bucket's origin, never through your server, and the bucket handles ranges.

## Uploads straight to the bucket

Only a bucket can take a file without your server. `signUpload()` gives the browser a URL for one `PUT` of exactly the size you checked, with the type of the key's extension:

```ts
const bucket = s3Files({ bucket: process.env.S3_BUCKET! })
const { url, headers } = await bucket.signUpload(`users/${user.id}/${crypto.randomUUID()}.pdf`, body.size)
// the browser: await upload(url, { method: 'PUT', body: file, headers }) from clarusjs/fetch
```

Confirm it arrived with `stat()` before you record it, as in [Presigned uploads](/guide/storage#presigned-uploads).

## Downloads under a name

`signDownload(key, { filename })` signs a link that saves the file under that name (`Content-Disposition: attachment`), for a stored key like `invoices/7f3a.pdf` that should download as `Invoice 2026-12.pdf`. Hand it out from a route that checks the visitor, as above.

## Before you rely on it

This site type-checks the module, but runs it against no store. Run your own app's tests against your bucket, or against MinIO in Docker for a start: `put`, `get` a range, `list` past one page, `delete`, and `get` of a missing key giving `null`.
