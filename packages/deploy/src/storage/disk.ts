// Files under one folder on disk, by key (#1799): what cpanelStorage() provides as app.files. Node only. A key is a
// relative path of plain segments (no .., no hidden names, so never the folder's .htaccess); a symbolic link leading out
// of the folder is never followed. Writes go to a hidden temporary file, renamed into place once complete.
import { randomUUID } from 'node:crypto'
import { constants, createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { SCRIPT } from './htaccess.ts'

/** What `put()` takes: bytes, text, a Blob (a `File` from a form) or a stream. */
export type Body = Uint8Array | ArrayBuffer | Blob | ReadableStream<Uint8Array> | string

/** One stored file. `contentType` comes from the key's extension. */
export type FileInfo = { key: string; size: number; lastModified: Date; contentType: string }

/** A page of `list()`: pass `cursor` back for the next; none on the last page. */
export type ListPage = { files: FileInfo[]; cursor?: string }

/** Bytes `start` to `end`, both included, as in `Range: bytes=start-end`. */
export type ByteRange = { start?: number; end?: number }

/** Where an app keeps uploaded files. */
export interface Files {
  /** Store `body` under `key`, replacing what was there. */
  put(key: string, body: Body): Promise<void>
  /** The bytes under `key`, or `null` when there are none. */
  get(key: string): Promise<Uint8Array | null>
  /** The file as a stream (only `range`'s bytes, with one), or `null` when missing. */
  getStream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null>
  stat(key: string): Promise<FileInfo | null>
  exists(key: string): Promise<boolean>
  /** Remove `key`; one that isn't there is not an error. */
  delete(key: string): Promise<void>
  /** Files whose key starts with `prefix`, in key order, `limit` (default 1000) at a time. */
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<ListPage>
  /** The address a browser loads `key` from: `baseUrl` and the key. */
  url(key: string): string
  /**
   * The file as a response to `request`: its type, `Range` support, and headers that keep it from running as your site
   * (`nosniff`, `Content-Security-Policy: sandbox`, HTML, SVG and XML as downloads). 404 when missing.
   */
  respond(key: string, request: Request): Promise<Response>
}

export type DiskStorageOptions = {
  /** The folder files live under; created on first write. */
  root: string
  /** Where the files are served from (`/uploads`, `https://media.example.com`), for `url()`. */
  baseUrl?: string
  /** The largest file `put()` takes, in bytes. */
  maxBytes?: number
}

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  svg: 'image/svg+xml', ico: 'image/x-icon', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8', json: 'application/json', xml: 'application/xml', html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg',
  wav: 'audio/wav', zip: 'application/zip', woff2: 'font/woff2',
}
// Types a browser can run script in, opened from the site's origin: sent as downloads
const ACTIVE = /^(text\/html|image\/svg\+xml|application\/xml)/

/** The type a key's extension names; `application/octet-stream` for anything else. */
export const typeOf = (key: string): string => TYPES[/\.([a-z0-9]+)$/i.exec(key)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream'

const SEGMENT = /^(?!\.)[^/\\\0]+$/

/** Files under `root` on disk. */
export function diskStorage(options: DiskStorageOptions): Files {
  const root = resolve(options.root)
  const check = (key: string) => {
    // a name a server could run (shell.php, shell.php.jpg) is refused too, whatever serves the folder
    if (key.length > 1024 || SCRIPT.test(key) || !key.split('/').every((s) => SEGMENT.test(s))) throw new Error(`clarusjs storage: invalid key ${JSON.stringify(key)}`)
    return resolve(root, ...key.split('/'))
  }
  // The real path of the folder a key's file is in, if it's inside the root (a link out of it isn't followed)
  const inside = async (path: string) => {
    const real = await realpath(dirname(path)).catch(() => null)
    const top = await realpath(root).catch(() => root)
    return real !== null && (real === top || real.startsWith(top + sep))
  }
  // The file at a key, if it is one: a regular file, not a link, inside the root
  const file = async (key: string) => {
    let path: string
    try { path = check(key) } catch { return null }
    const info = await lstat(path).catch(() => null)
    return info?.isFile() && (await inside(path)) ? { path, info } : null
  }
  const info = (key: string, size: number, lastModified: Date): FileInfo => ({ key, size, lastModified, contentType: typeOf(key) })

  const files: Files = {
    async put(key, body) {
      const path = check(key)
      // Each folder on the way, made one at a time once the ones above it are known to be real folders, not links: a
      // refused write leaves nothing behind outside the root
      await mkdir(root, { recursive: true })
      let dir = root
      for (const segment of key.split('/').slice(0, -1)) {
        dir = resolve(dir, segment)
        let found = await lstat(dir).catch(() => null)
        if (!found) {
          await mkdir(dir).catch((err: NodeJS.ErrnoException) => { if (err.code !== 'EEXIST') throw err })
          found = await lstat(dir)
        }
        if (!found.isDirectory()) throw new Error(`clarusjs storage: invalid key ${JSON.stringify(key)}`)
      }
      if (!(await inside(path))) throw new Error(`clarusjs storage: invalid key ${JSON.stringify(key)}`)
      const temp = resolve(dirname(path), `.${randomUUID()}.tmp`)
      const stream = typeof body === 'string' || body instanceof Uint8Array || body instanceof ArrayBuffer ? new Blob([body as BlobPart]).stream() : body instanceof Blob ? body.stream() : body
      let size = 0
      const counted = stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, out) {
          size += chunk.byteLength
          if (options.maxBytes !== undefined && size > options.maxBytes) throw new Error(`clarusjs storage: ${key} is larger than ${options.maxBytes} bytes`)
          out.enqueue(chunk)
        },
      }))
      const out = createWriteStream(temp)
      try {
        await counted.pipeTo(Writable.toWeb(out) as WritableStream<Uint8Array>)
        await rename(temp, path)
      } catch (err) {
        // Closed first: the abort closes the file a moment later, and Windows keeps a file deleted while still open
        // listed until it closes (CI found the temp file left behind). Its open may also come after this point.
        if (!out.closed) await new Promise((done) => { out.once('close', done); out.destroy() })
        await rm(temp, { force: true })
        throw err
      }
    },
    async get(key) {
      const found = await file(key)
      return found ? new Uint8Array(await readFile(found.path)) : null
    },
    async getStream(key, range = {}) {
      const found = await file(key)
      if (!found) return null
      const start = range.start ?? 0
      const end = Math.min(range.end ?? Infinity, found.info.size - 1)
      if (end < start) return new Blob([]).stream() // an empty file, or a range past its end
      return Readable.toWeb(createReadStream(found.path, { start, end })) as ReadableStream<Uint8Array>
    },
    async stat(key) {
      const found = await file(key)
      return found ? info(key, found.info.size, found.info.mtime) : null
    },
    async exists(key) {
      return (await file(key)) !== null
    },
    async delete(key) {
      const found = await file(key)
      if (found) await rm(found.path, { force: true })
    },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const all: FileInfo[] = []
      // ponytail: walks the whole folder for each page; an index if folders reach hundreds of thousands of files
      const walk = async (dir: string, at: string) => {
        for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
          if (entry.name.startsWith('.')) continue // temporary files, .htaccess
          const key = at + entry.name
          if (entry.isDirectory()) await walk(resolve(dir, entry.name), key + '/')
          else if (entry.isFile() && key.startsWith(prefix) && (cursor === undefined || key > cursor)) {
            // deleted since readdir: left out, not an error
            const s = await lstat(resolve(dir, entry.name)).catch((err: NodeJS.ErrnoException) => { if (err.code === 'ENOENT') return null; throw err })
            if (s) all.push(info(key, s.size, s.mtime))
          }
        }
      }
      await walk(root, '')
      all.sort((a, b) => (a.key < b.key ? -1 : 1))
      const page = all.slice(0, limit)
      return all.length > limit ? { files: page, cursor: page[page.length - 1]!.key } : { files: page }
    },
    url(key) {
      if (options.baseUrl === undefined) throw new Error('clarusjs storage: url() needs a baseUrl')
      check(key)
      return options.baseUrl.replace(/\/+$/, '') + '/' + key.split('/').map(encodeURIComponent).join('/')
    },
    async respond(key, request) {
      const found = await file(key)
      if (!found) return new Response('Not found', { status: 404 })
      // One open file for the headers and the body: a put() replacing it meanwhile can't make them disagree. Never
      // through a link (O_NOFOLLOW, where the platform has it)
      const handle = await open(found.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)).catch(() => null)
      if (!handle) return new Response('Not found', { status: 404 })
      const now = await handle.stat().catch(async (err) => { await handle.close(); throw err }) // the stream owns it only from here
      const size = now.size
      const body = (start: number, end: number) => {
        if (end < start) return (void handle.close(), null)
        return Readable.toWeb(handle.createReadStream({ start, end })) as ReadableStream<Uint8Array> // closes the file when done or cancelled
      }
      const type = typeOf(key)
      const headers = new Headers({ 'content-type': type, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox', 'last-modified': now.mtime.toUTCString() })
      if (ACTIVE.test(type)) headers.set('content-disposition', 'attachment')
      const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '')
      if (asked && (asked[1] || asked[2])) {
        const start = asked[1] ? Number(asked[1]) : Math.max(size - Number(asked[2]), 0)
        const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1
        if (start >= size || start > end) {
          await handle.close()
          return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
        }
        headers.set('content-range', `bytes ${start}-${end}/${size}`)
        headers.set('content-length', String(end - start + 1))
        return new Response(body(start, end), { status: 206, headers })
      }
      headers.set('content-length', String(size))
      return new Response(body(0, size - 1), { headers })
    },
  }
  return files
}
