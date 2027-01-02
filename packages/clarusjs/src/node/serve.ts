// A production server for any Node host (`clarusjs serve`, or serve() from clarusjs/node): dist/client's files,
// server routes through the built handler (dist/server/index.mjs), the headers in _headers, and the 404 page.
// No dependencies: node:http, and a table of content types.
// Its declarations name node:http: a reference to Node's types, kept in them, so an app needs no types: ["node"] (#2251)
/// <reference types="node" preserve="true" />
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { basePath } from '../server/head.ts'
import { EDGE } from '../server/private.ts'
import { settled } from '../server/wait-until.ts'
import { CACHE_RULE, canonical, headersFor, personal, readHeaders } from '../vite/headers.ts'
import { alias, aliasTarget, isCopy, type Alias } from '../vite/one-url.ts'
import { acceptsEncoding, bodyLimit, refused, requestUrl, send, sendRefusal, toRequest } from '../vite/node.ts'
export { sendResponse, toRequest, type ToRequestOptions } from '../vite/node.ts'

const TEXT = 'charset=utf-8'
const TYPES: Record<string, string> = {
  '.html': `text/html; ${TEXT}`, '.js': `text/javascript; ${TEXT}`, '.mjs': `text/javascript; ${TEXT}`, '.css': `text/css; ${TEXT}`,
  '.json': `application/json; ${TEXT}`, '.map': `application/json; ${TEXT}`, '.webmanifest': `application/manifest+json; ${TEXT}`,
  '.txt': `text/plain; ${TEXT}`, '.md': `text/markdown; ${TEXT}`, '.xml': `application/xml; ${TEXT}`, '.svg': `image/svg+xml; ${TEXT}`,
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
}
// Files and folders the build leaves for hosts, not visitors (compared in lower case: some file systems ignore case).
const HIDDEN = new Set(['_headers', '_redirects', '_routes.json', '.assetsignore', '_worker.js'])

type App = { fetch(request: Request, platform?: NodePlatform): Promise<Response>; isServerPath(pathname: string): boolean; serverRoutes?: string[]; base?: string; site?: string; bodyLimit?: number; routeBodyLimit?(url: string, method: string): Promise<number | undefined> }

/** @stability stable @see https://clarusjs.com/guide/deploy#node */
export type ServeOptions = {
  /** The project folder (the one with dist/), or a build's own build.outDir (the one with client/). Default: the current folder. */
  root?: string
  /** Default: $PORT, else 3000. 0 picks a free port. */
  port?: number
  /** Default: $HOST, else 0.0.0.0 (every interface, as a container needs). */
  host?: string
  /** The site's public address, request URLs' origin. Default: $ORIGIN, else site.url, else the Host header (client-chosen). */
  origin?: string
  /**
   * With no origin, the Host names served besides localhost and IP addresses (Vite's `server.allowedHosts` rules:
   * `.example.com` allows its subdomains too; `true` allows any). Default: $ALLOWED_HOSTS (comma-separated, `*` for any).
   */
  allowedHosts?: string[] | true
  /**
   * Compress what the client accepts (br, else gzip): text (a complete answer of 1 KB or more, a stream of any size), a
   * server route's answer and a file with no precompressed copy (compress: true in the plugin writes those, still sent
   * with false). Default true; false when a proxy in front does it.
   */
  compress?: boolean
}

// Text worth compressing; not an event stream, which compression would hold back (#2151)
const PACKS = /^(?:text\/(?!event-stream)|application\/(?:json|javascript|xml|manifest\+json|problem\+json|[\w.-]+\+(?:json|xml))|image\/svg\+xml)/i
// Vary: Accept-Encoding, added to one an earlier middleware set (Vary: Origin), never replacing it
const varies = (res: ServerResponse) => {
  const names = [res.getHeader('vary') ?? []].flat().flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean)
  if (!names.some((n) => n === '*' || n.toLowerCase() === 'accept-encoding')) res.setHeader('vary', [...names, 'Accept-Encoding'].join(', '))
}
// Whether an answer may be compressed here: not one already encoded or marked no-transform, whoever set it (the
// response, a _headers rule, a middleware in front)
const mayPack = (res: ServerResponse, response?: Response) => {
  const header = (name: string) => response?.headers.get(name) ?? res.getHeader(name)
  return header('content-encoding') == null && !/no-transform/i.test(String(header('cache-control') ?? ''))
}
/**
 * #2154: a cookie set on res (by a session middleware in front, before the answer or as its headers are written, as
 * express-session does, or through platform.res) goes out with the answer, so the answer is never public: checked each
 * time a cookie or a cache header is set, until the headers are sent, whatever order the hooks run in.
 */
function kept(res: ServerResponse): void {
  const set = res.setHeader.bind(res)
  const check = () => {
    if (!res.hasHeader('set-cookie') || res.headersSent) return
    const own = res.getHeader('cache-control')
    // public and s-maxage off, whatever else is there (a hook may append its own value to ours)
    const ds = own === undefined ? [] : [own].flat().flatMap((v) => String(v).split(',')).map((d) => d.trim()).filter((d) => d && !/^(public|s-maxage\s*=.*)$/i.test(d))
    const cc = ds.some((d) => /^(private|no-store)$/i.test(d)) ? ds.join(', ') : own === undefined ? 'private, no-store' : ['private', ...ds].join(', ')
    if (cc !== (own === undefined ? undefined : String(own))) set('cache-control', cc)
    for (const h of res.getHeaderNames()) if (EDGE.test(h)) res.removeHeader(h)
  }
  const watch = (name: string) => /^(set-cookie|cache-control)$/i.test(name) || EDGE.test(name)
  res.setHeader = ((name: string, value: never) => { set(name, value); if (watch(name)) check(); return res }) as typeof res.setHeader
  const append = res.appendHeader?.bind(res)
  if (append) res.appendHeader = ((name: string, value: never) => { append(name, value); if (watch(name)) check(); return res }) as typeof res.appendHeader
  // With no header set, Node writes the ones writeHead() is handed (a hook's) as they are, without a setter; with its
  // header map made (one header set and taken off), it sets each, through the setters above (review).
  // ponytail: leans on Node's writeHead() taking that path whenever the map exists.
  if (!res.getHeaderNames().length) { set('x-clarusjs', ''); res.removeHeader('x-clarusjs') }
  check()
}
// br, else gzip, as the request accepts
const encodingFor = (req: IncomingMessage): 'br' | 'gzip' | undefined => {
  const accept = String(req.headers['accept-encoding'] ?? '')
  return acceptsEncoding(accept, 'br') ? 'br' : acceptsEncoding(accept, 'gzip') ? 'gzip' : undefined
}

/**
 * Whether a request's Host may be served when no origin is known: request URLs are built from it, so another name
 * that resolves to this server must not look like this site.
 */
function hostAllowed(header: string | undefined, allowed: string[] | true): boolean {
  if (allowed === true || header === undefined) return true
  let name: string
  try { name = new URL(`http://${header}`).hostname } catch { return false }
  if (name.startsWith('[') || /^[\d.]+$/.test(name) || name === 'localhost' || name.endsWith('.localhost')) return true
  return allowed.some((h) => (h = h.trim().toLowerCase()).startsWith('.') ? name === h.slice(1) || name.endsWith(h) : name === h)
}

/**
 * What load(), guards and endpoints get as `platform` when served on Node (`clarusjs serve`, createListener(),
 * createMiddleware(), vite dev and preview): the host's request and response, with whatever its middleware put on them
 * (Express's `req.user`). Typed by augmenting Platform:
 * `declare module 'clarusjs/server' { interface Platform extends Partial<NodePlatform> {} }`.
 * @stability stable
 * @see https://clarusjs.com/guide/own-server
 */
export type NodePlatform = { req: IncomingMessage; res: ServerResponse }

/** @stability stable @see https://clarusjs.com/guide/own-server */
export type MiddlewareOptions = Pick<ServeOptions, 'origin' | 'allowedHosts' | 'compress'> & {
  /** Answer dist/client's files (default true); false leaves them to the host (a CDN, its own static middleware). */
  static?: boolean
  /** Answer what the site doesn't own with its 404 page (default false: next(), so the host's routes after it run). */
  notFound?: boolean
}

type Next = (err?: unknown) => void

/**
 * The request listener for a built site, for your own `http.createServer()` (or a framework that takes one). Each
 * request: a file under dist/client (a page at `<path>/index.html`), else a server route or endpoint, else 404.html.
 * @example
 * import { createServer } from 'node:http'
 * const site = await createListener('.')
 * createServer((req, res) => (req.url === '/healthz' ? res.end('ok') : site(req, res))).listen(3000)
 * @stability stable
 * @see https://clarusjs.com/guide/deploy#node
 */
export async function createListener(root = '.', options: Pick<ServeOptions, 'origin' | 'allowedHosts' | 'compress'> = {}): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> {
  const site = await siteHandler(root, { ...options, notFound: true })
  return (req, res) => site(req, res)
}

/**
 * A `(req, res, next)` middleware for a built site, for Express, Connect, or Fastify through `@fastify/middie`: it
 * answers dist/client's files and the server routes and endpoints, and calls `next()` for anything else, so the host's
 * own routes after it run. Mounted under a path (`app.use('/docs', …)`), that path must be the build's `base`.
 * @example
 * import express from 'express'
 * import { createMiddleware } from 'clarusjs/node'
 * const app = express()
 * app.use(await createMiddleware('.'))
 * app.get('/healthz', (req, res) => res.send('ok'))
 * @stability stable
 * @see https://clarusjs.com/guide/own-server
 */
export async function createMiddleware(root = '.', options: MiddlewareOptions = {}): Promise<(req: IncomingMessage, res: ServerResponse, next: Next) => Promise<void>> {
  const site = await siteHandler(root, options)
  return (req, res, next) => site(req, res, next)
}

async function siteHandler(root: string, options: MiddlewareOptions) {
  bodyLimit() // a bad BODY_LIMIT fails first, naming it
  // root: the project folder (its dist/), or a build's output folder itself, for a build.outDir of its own (#2079)
  // (a build's: its manifest beside client/, never just a folder named client/)
  const out = existsSync(resolve(root, 'clarusjs-manifest.json')) && existsSync(resolve(root, 'client')) ? resolve(root) : resolve(root, 'dist')
  const client = resolve(out, 'client')
  const entry = resolve(out, 'server/index.mjs')
  if (!existsSync(client)) throw new Error(`clarusjs serve: no ${client}; run vite build first (or name the build's output folder, for a build.outDir of its own)`)
  const app = existsSync(entry) ? ((await import(pathToFileURL(entry).href)) as { default: App }).default : undefined
  // The build's limit (api.bodyLimit, BODY_LIMIT winning, #1619); a site without server code, BODY_LIMIT's.
  const limit = bodyLimit(undefined, app?.bodyLimit)
  // The base's path: an absolute base (https://cdn.example/docs/) is served at /docs/.
  const base = basePath(app?.base ?? '/')
  const rules = readHeaders(client)
  const realClient = realpathSync(client)
  const origin = options.origin ?? process.env.ORIGIN ?? app?.site
  // Every request URL is built on it: one that isn't a URL (example.com, no scheme) stops startup, not 500s each route (#2003)
  if (origin) {
    let ok = false
    try { ok = /^https?:$/.test(new URL(origin).protocol) } catch {}
    if (!ok) throw new Error(`clarusjs serve: the origin ${JSON.stringify(origin)} (${options.origin !== undefined ? 'the origin option' : process.env.ORIGIN !== undefined ? 'ORIGIN' : 'site.url'}) is not a URL: write it with its scheme, as https://example.com`)
  }
  const env = process.env.ALLOWED_HOSTS
  const allowedHosts = options.allowedHosts ?? (env === '*' || env === 'true' ? true : env?.split(',') ?? [])

  // A file under dist/client: the path itself, else its page.
  const fileFor = (path: string): string | undefined => {
    for (const candidate of [path, `${path.replace(/\/?$/, '/')}index.html`]) {
      const file = resolve(client, `.${candidate}`)
      const parts = file.slice(client.length + 1).split(sep)
      if (!file.startsWith(client + sep) || HIDDEN.has(parts[0]!.toLowerCase())) continue
      // Dotfiles (.env, .git/) aren't the site's, except /.well-known/; nor is what a link points to outside the folder.
      if (parts.some((part, i) => part.startsWith('.') && !(i === 0 && part === '.well-known'))) continue
      if (existsSync(file) && statSync(file).isFile() && realpathSync(file).startsWith(realClient + sep)) return file
    }
    return undefined
  }
  // Whether a <path>.html is the build's copy of its page, once per file: the files don't change while serving
  const copies = new Map<string, boolean>()
  const copyOf = (copy: string, pageFile: string) => {
    if (!copies.has(copy)) copies.set(copy, isCopy(fileFor(copy), pageFile))
    return copies.get(copy)!
  }
  // `answer`: a server route's response; a personal one gets no cache rules (#1995)
  const withRules = (res: ServerResponse, pathname: string, answer?: Response) => {
    // (a cookie set on the Node response, by a middleware in front or through the platform's res, counts too)
    const mine = answer && personal(answer.headers.has('set-cookie') || res.hasHeader('set-cookie'), answer.headers.get('cache-control') ?? String(res.getHeader('cache-control') ?? ''))
    for (const [name, value] of headersFor(rules, pathname)) if (!res.hasHeader(name) && !(mine && CACHE_RULE.test(name))) res.setHeader(name, value)
  }
  // A weak ETag from the content, so replicas built apart agree; hashed once per path until its size or mtime changes.
  // ponytail: one entry per file served, never evicted (dist/client is finite); reads the file whole to hash it.
  const etags = new Map<string, { key: string; etag: string }>()
  const etagFor = (file: string, stat: { size: number; mtimeMs: number }) => {
    const key = `${stat.size}-${stat.mtimeMs}`
    const hit = etags.get(file)
    if (hit?.key === key) return hit.etag
    let etag: string
    try {
      etag = `W/"${createHash('sha1').update(readFileSync(file)).digest('base64url')}"`
    } catch {
      return undefined // unreadable: no ETag, and the read below answers 500
    }
    etags.set(file, { key, etag })
    return etag
  }
  // A file compressed on the fly, once per content (its ETag); null when reading it fails (the read below answers).
  // ponytail: kept for the process, never evicted, as the ETags are (dist/client is finite).
  const packs = new Map<string, Buffer | null>()
  const packedFile = (file: string, encoding: 'br' | 'gzip', etag: string): Buffer | null => {
    const key = `${encoding} ${etag} ${file}`
    if (!packs.has(key)) {
      try {
        const data = readFileSync(file)
        packs.set(key, encoding === 'br' ? brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : gzipSync(data))
      } catch {
        packs.set(key, null)
      }
    }
    return packs.get(key)!
  }
  function sendFile(req: IncomingMessage, res: ServerResponse, file: string, pathname: string, status = 200): void {
    const stat = statSync(file)
    const etag = etagFor(file, stat)
    res.setHeader('content-type', TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream')
    withRules(res, pathname)
    if (!res.hasHeader('cache-control')) res.setHeader('cache-control', 'no-cache') // revalidated by its ETag
    // The build's .br / .gz copies: the answer varies by Accept-Encoding, a 304 too (#2008)
    const copies = (['br', 'gzip'] as const).filter((enc) => existsSync(file + (enc === 'br' ? '.br' : '.gz')))
    // None: compressed here, text of 1 KB or more (#2151)
    const packs = !copies.length && options.compress !== false && stat.size >= 1024 && PACKS.test(String(res.getHeader('content-type'))) && mayPack(res)
    if (copies.length || packs) varies(res)
    if (status === 200 && etag) {
      res.setHeader('etag', etag)
      if (noneMatch(req.headers['if-none-match'], etag)) {
        res.statusCode = 304
        return void res.end()
      }
    }
    // The build's .br / .gz copy (compress: true), when the client takes it.
    // ponytail: no Range requests (video seeking); a CDN in front, or add them when a site needs it.
    let body = file
    if (copies.length) {
      const pick = copies.find((enc) => acceptsEncoding(String(req.headers['accept-encoding'] ?? ''), enc))
      if (pick) {
        res.setHeader('content-encoding', pick)
        body = file + (pick === 'br' ? '.br' : '.gz')
      }
    }
    res.statusCode = status
    const encoding = packs ? encodingFor(req) : undefined
    const packed = encoding && etag ? packedFile(file, encoding, etag) : undefined
    if (packed) {
      res.setHeader('content-encoding', encoding!)
      res.setHeader('content-length', packed.length)
      return void res.end(req.method === 'HEAD' ? undefined : packed)
    }
    res.setHeader('content-length', statSync(body).size)
    if (req.method === 'HEAD') return void res.end()
    // A file that can't be read (permissions, removed since the lookup): a 500, never an unhandled stream error that
    // ends the process. Piped only once open, so an open error still has the response to answer with (pipeline would
    // destroy it first). An error later, mid-file, can only cut the response.
    const stream = createReadStream(body)
    stream.on('error', (err) => {
      if (res.headersSent) return void res.destroy(err)
      res.statusCode = 500
      res.removeHeader('content-length')
      res.removeHeader('content-encoding')
      res.end()
    })
    stream.once('open', () => stream.pipe(res))
    res.once('close', () => stream.destroy())
  }

  return async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse, next?: Next): Promise<void> => {
    const forbidden = () => {
      res.statusCode = 403
      res.setHeader('content-type', `text/plain; ${TEXT}`)
      res.end('Forbidden: unknown host. Set ORIGIN to the site URL, or allow the host with --allowed-hosts or ALLOWED_HOSTS.')
    }
    // A listener refuses an unknown Host outright; a middleware only before a server route (files, and the host's
    // routes after it, don't build URLs from it)
    const unknownHost = !origin && !hostAllowed(req.headers.host, allowedHosts)
    if (unknownHost && !next) return forbidden()
    // Mounted under a path (Express: req.url without it, req.originalUrl with it), the whole path is the one to read,
    // and the mount path must be the base's, or every URL would be off by it
    // (the middleware's only: a listener reads req.url, as it always has)
    const full = (next && req.originalUrl) || req.url || '/'
    const own = (req.url ?? '/').split('?')[0]!
    const path = full.split('?')[0]!
    const mount = path.endsWith(own) ? path.slice(0, path.length - own.length) : own === '/' ? path : ''
    if (mount && !base.startsWith(mount.replace(/\/$/, '') + '/')) {
      const err = new Error(`clarusjs: mounted at ${mount}, but the build's base is ${base}: mount it at ${base.slice(0, -1) || '/'}, or build with base: '${mount.replace(/\/$/, '')}/'`)
      if (next) return next(err)
      console.error(err)
      res.statusCode = 500
      return void res.end()
    }
    const bad = () => {
      res.statusCode = 400
      res.setHeader('content-type', `text/plain; ${TEXT}`)
      res.end('Bad Request: malformed URL')
    }
    // One path for everything: the file lookup, the _headers rules, the route check and the handler. Dot segments
    // (%2e too) resolved as browsers do, and runs of / collapsed, as the file system reads them; so /x/../admin/ and
    // //admin/ are /admin/, with /admin/*'s headers, wherever they go.
    const [raw, query] = full.split(/\?(.*)/s) as [string, string | undefined]
    let encoded: string
    let pathname: string
    try {
      // Prefixed, not resolved against a base: //x would be read as a host.
      encoded = new URL(raw.startsWith('/') ? `http://x${raw}` : raw).pathname.replace(/\/{2,}/g, '/')
      pathname = decodeURIComponent(encoded)
    } catch {
      return bad()
    }
    // Encoded slashes or backslashes that would make another path once decoded (/x/..%2fadmin): refused.
    if (canonical(pathname) !== pathname) return bad()
    // As a middleware, the host's own routes and guards before it matched the path as sent: one that only normalizes to
    // another (/x/../admin, //admin, an escaped letter /%61dmin, slash /admin%2fx or backslash) could have got past a guard
    // on /admin. Refused.
    if (next && (encoded !== raw || /%(?:2[def]|3\d|[46][1-9a-f]|[57][0-9a]|5[cf]|7e)/i.test(raw))) return bad()
    // The base as sent (%64ocs isn't docs): stripped from the encoded path, then decoded with it.
    const inBaseEncoded = encoded === base.slice(0, -1) ? '/' : encoded.startsWith(base) ? '/' + encoded.slice(base.length) : undefined
    const inBase = inBaseEncoded === undefined ? undefined : decodeURIComponent(inBaseEncoded)
    const readable = req.method === 'GET' || req.method === 'HEAD'
    // One URL per page (SEO): the other forms of a page's URL are a 301 to it (one-url.ts): its path with a trailing
    // slash (a server route's too), its <path>.html copy written for static hosts and its own <path>/index.html (their
    // .br / .gz asked for by name), so a host's guard on the page's path and its _headers rules see the one path. Not the
    // base's root; not a path nothing here answers (a host's); not a public <path>.html of its own (#1857 review).
    const a = inBase === undefined ? undefined : alias(inBase)
    const to = a && readable ? aliasTarget(encoded, inBase!, a) : undefined
    const isPage = (a: Alias) => {
      if (inBase!.endsWith('/')) return (options.static !== false && !!fileFor(a.page)) || !!app?.isServerPath(a.page)
      const pageFile = options.static !== false ? fileFor(`${a.page}/index.html`) : undefined
      return !!pageFile && (!a.copy || copyOf(a.copy, pageFile))
    }
    if (a && readable && isPage(a)) {
      // escaped (/guide/index%2ehtml): no clean redirect to make, and served it would miss the page's rules
      if (to === undefined) return bad()
      res.statusCode = 301
      res.setHeader('location', to + (query === undefined ? '' : `?${query}`))
      return void res.end()
    }
    const file = inBase !== undefined && readable && options.static !== false ? fileFor(inBase) : undefined
    if (file) return sendFile(req, res, file, pathname)
    // A 404 page rendered per request has no 404.html: what nothing else answers is the handler's, which renders it
    // (#1821). Not as a middleware: there the host's own routes come next.
    const handlerNotFound = () => (!next || options.notFound) && !!app?.serverRoutes?.includes('/404') && !fileFor('/404.html')
    const owned = app && inBase !== undefined && app.isServerPath(inBase)
    if (app && inBase !== undefined && (owned || handlerNotFound())) {
      if (unknownHost) return forbidden()
      try {
        // The handler's routes are base-free, as in vite preview: the same path (still %-escaped), without the base.
        req.url = inBaseEncoded + (query === undefined ? '' : `?${query}`)
        // The route's own limit, which may be above the site's (#1609); BODY_LIMIT still sets the site's.
        const most = (await app.routeBodyLimit?.(requestUrl(req, origin), req.method ?? 'GET')) ?? limit
        const no = refused(req, most)
        if (no) return sendRefusal(res, no)
        // not a route's path: the 404 page itself, without matching a route (a static one's entries() mustn't run)
        const response = await app.fetch(toRequest(req, { origin, limit: most, res }), owned ? { req, res } : { req, res, [Symbol.for('clarusjs.not-found')]: true })
        kept(res)
        withRules(res, pathname, response)
        // Compressed when it's text, not already encoded, and may be transformed (#2151)
        // (not a range: its offsets are of the bytes as they are)
        const packs = options.compress !== false && ![204, 206, 304].includes(response.status) && !response.headers.has('content-range')
          && PACKS.test(response.headers.get('content-type') ?? '') && mayPack(res, response)
        if (packs) varies(res)
        return await send(res, response, packs ? encodingFor(req) : undefined)
      } catch (err) {
        // A body a parser in front already read and can't be sent on: say so (the message is ours, nothing private)
        if ((err as Record<symbol, unknown>)?.[Symbol.for('clarusjs.parsed-body')]) {
          return void res.writeHead(500, { 'content-type': 'application/problem+json' }).end(JSON.stringify({ type: 'about:blank', title: 'Internal Server Error', status: 500, detail: (err as Error).message }))
        }
        console.error(err)
        res.statusCode = 500
        return void res.end()
      }
    }
    if (next && !options.notFound) return next()
    // Another method for a file that is there (a POST to /notes.txt): 405 with what it takes, not a 404 (#2009)
    if (!readable && inBase !== undefined && options.static !== false && fileFor(inBase)) {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD')
      res.setHeader('content-type', `text/plain; ${TEXT}`)
      return void res.end('Method Not Allowed')
    }
    const notFound = fileFor('/404.html')
    if (notFound && readable) return sendFile(req, res, notFound, pathname, 404)
    res.statusCode = 404
    res.setHeader('content-type', `text/plain; ${TEXT}`)
    res.end('Not Found')
  }
}

/**
 * Serves a built site. Resolves once it listens.
 * @example
 * const server = await serve({ root: '.', port: 8080 })
 * @stability stable
 * @see https://clarusjs.com/guide/deploy#node
 */
export async function serve(options: ServeOptions = {}): Promise<Server> {
  const listener = await createListener(options.root, options)
  // A request has 30 s to arrive whole (Node's default is 300 s): a slow client can't hold a connection for 5 minutes
  // (#896). REQUEST_TIMEOUT changes it (for uploads on slow links), as does the server this returns. Node checks every
  // connectionsCheckingInterval: 5 s, so a request is cut off within 35 s, not 60.
  const raw = process.env.REQUEST_TIMEOUT
  const requestTimeout = raw === undefined ? 30_000 : Number(raw)
  if (raw?.trim() === '' || !Number.isInteger(requestTimeout) || requestTimeout < 0) throw new Error(`REQUEST_TIMEOUT: a whole number of milliseconds (0: none), not ${JSON.stringify(raw)}`)
  const server = createServer({ requestTimeout, connectionsCheckingInterval: 5_000 }, (req, res) => void listener(req, res))
  // MAX_CONNECTIONS (#896·14): at most this many open at once; Node closes the ones past it. None by default.
  const cap = process.env.MAX_CONNECTIONS
  if (cap !== undefined) {
    if (!/^\d+$/.test(cap) || !Number.isSafeInteger(+cap) || +cap < 1) throw new Error(`MAX_CONNECTIONS: a whole number of connections, 1 or more, not ${JSON.stringify(cap)}`)
    server.maxConnections = +cap
  }
  // A port is a whole number 0 to 65535: an empty or misspelt PORT (or --port) stops here, naming it, rather than a random
  // port ('' is 0) or Node's own message about options.port (#2004)
  const from = options.port !== undefined ? 'port' : 'PORT'
  const given: number | string = options.port ?? process.env.PORT ?? 3000
  const port = typeof given === 'number' ? given : /^\d+$/.test(given.trim()) ? Number(given) : NaN
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`clarusjs serve: ${from} ${JSON.stringify(String(given))} is not a port: a whole number from 0 to 65535`)
  const host = options.host ?? process.env.HOST ?? '0.0.0.0'
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, host, done))
  return server
}

/**
 * Stops a served site (clarusjs serve on SIGTERM, #2162): the server stops taking connections and finishes the
 * requests in flight, then the waitUntil() work still going ends. A host that stops the process later (a container's
 * grace period) cuts off what is left.
 * @internal
 */
export async function stop(server: Server): Promise<void> {
  await new Promise<void>((done) => server.close(() => done()))
  await settled()
}

// If-None-Match: `*`, or a comma-separated list compared weakly (W/ ignored on both sides, RFC 9110 §13.1.2).
function noneMatch(header: string | undefined, etag: string): boolean {
  if (!header) return false
  const opaque = etag.replace(/^W\//, '')
  return header.split(',').some((tag) => {
    const t = tag.trim()
    return t === '*' || t.replace(/^W\//, '') === opaque
  })
}
