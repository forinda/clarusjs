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
