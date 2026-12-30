// vite preview: the built site as a static host serves it (/guide/x is guide/x/index.html), with its _headers,
// precompressed copies, server routes from the built handler, and 404.html for anything else.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PreviewServer } from 'vite'
import { canonical, dropCacheRules, headersFor, readHeaders } from './headers.ts'
import { alias, aliasTarget, isCopy } from './one-url.ts'
import { acceptsEncoding, bodyLimit, refused, requestUrl, sendRefusal, sendResponse, toRequest } from './node.ts'

/** The plugin's configurePreviewServer. appType 'custom' turns off Vite's own lookup. */
export function configurePreview(server: PreviewServer): () => void {
  bodyLimit() // a bad BODY_LIMIT fails when preview starts, naming it
  const outDir = resolve(server.config.root, server.config.build.outDir)
  const base = server.config.base // e.g. '/' or '/docs/'; Vite strips it after this middleware
  const rules = readHeaders(outDir)
  // The _headers rules set on each response, so a personal answer drops those only (#1995 review)
  const ruled = new WeakMap<object, Map<string, string>>()
  server.middlewares.use((req, res, next) => {
    let url: string
    try {
      url = decodeURIComponent((req.url ?? '/').split('?')[0]!)
    } catch {
      // A malformed %-escape: the client's error, said plainly (not a 500 with a stack from further down).
      res.statusCode = 400
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      return res.end('Bad Request: malformed URL')
    }
    const inBase = url === base.slice(0, -1) ? '/' : url.startsWith(base) ? '/' + url.slice(base.length) : undefined
    // One URL per page (SEO), as `clarusjs serve` answers: a built page's path with a trailing slash is a 301 to it without.
    // ponytail: built pages only; a server route's slash form is answered as it is (serve redirects it too).
    const read = req.method === 'GET' || req.method === 'HEAD'
    // The other forms of a page's URL too (one-url.ts), as serve answers them: its <path>.html copy (written for static
    // hosts), its own <path>/index.html, their .br / .gz; a 301 to the page, so its _headers rules apply. Not a public
    // <path>.html of its own (#1857 review). Only a path already in its one form (no //, \, dot segments): //x/ would
    // redirect to //x, another host.
    const a = read && inBase !== undefined && canonical(url) === url && !/\/\/|\\/.test(url) ? alias(inBase) : undefined
    const sent = (req.url ?? '/').split('?')[0]!
    const to = a && aliasTarget(sent, inBase!, a)
    const page = a && resolve(outDir, `.${a.page}/index.html`)
    const copy = a?.copy && resolve(outDir, `.${a.copy}`)
    if (a && page && page.startsWith(outDir + sep) && existsSync(page) && (!copy || isCopy(existsSync(copy) ? copy : undefined, page))) {
      // escaped (/guide/index%2ehtml): no clean redirect to make, and served it would miss the page's rules
      if (to === undefined) {
        res.statusCode = 400
        res.setHeader('content-type', 'text/plain; charset=utf-8')
        return res.end('Bad Request: an escaped form of a page\'s URL')
      }
      const query = (req.url ?? '').split(/\?(.*)/s)[1]
      res.statusCode = 301
      res.setHeader('location', to + (query === undefined ? '' : `?${query}`))
      return res.end()
    }
    if (inBase !== undefined) {
      // A built page wins; anything else (assets, /x.css) falls through to Vite's static files.
      const file = resolve(outDir, `.${inBase.replace(/\/?$/, '/')}index.html`)
      // Escaped again for Vite's static files, which decode it: a param holding %20 (a file named a%20b) stays one (#2014)
      if (file.startsWith(outDir + sep) && existsSync(file)) req.url = base + file.slice(outDir.length + 1).split(/[\\/]/).map(encodeURIComponent).join('/')
      precompressed(req, res, outDir, base)
    }
    // _headers, as the hosts that read it and `clarusjs serve` apply it.
    const set = headersFor(rules, canonical(url))
    ruled.set(res, set)
    for (const [name, value] of set) res.setHeader(name, value)
    next()
  })
  // Server routes go to the built handler, as they would in production; anything else that isn't a file is a 404.
  return () => {
    server.middlewares.use(async (req, res, next) => {
      try {
        const entry = resolve(server.config.root, server.config.build.outDir, '../server/index.mjs') // beside client/ (#2079)
        if (!existsSync(entry)) return next()
        const app = (await import(pathToFileURL(entry).href)) as { default: { fetch(r: Request, platform: object): Promise<Response>; isServerPath(p: string): boolean; serverRoutes?: string[]; bodyLimit?: number; routeBodyLimit?(p: string, m: string): Promise<number | undefined> } }
        // a 404 page rendered per request has no 404.html: what no file answered is the handler's, which renders it (#1821)
        const notFound = !!app.default.serverRoutes?.includes('/404') && !existsSync(resolve(outDir, '404.html'))
        const owned = app.default.isServerPath((req.url ?? '/').split('?')[0]!)
        if (!owned && !notFound) return next()
        // The build's limit (api.bodyLimit, BODY_LIMIT winning) (#1619)
        const most = (await app.default.routeBodyLimit?.(requestUrl(req), req.method ?? 'GET')) ?? bodyLimit(undefined, app.default.bodyLimit)
        const no = refused(req, most)
        if (no) return sendRefusal(res, no)
        // A server route's 404 is its answer (an endpoint's JSON, #872), as in production
        // not a route's path: the 404 page itself, without matching a route (a static one's entries() mustn't run)
        const response = await app.default.fetch(toRequest(req, { limit: most, res }), owned ? { req, res } : { req, res, [Symbol.for('clarusjs.not-found')]: true })
        dropCacheRules(res, response, ruled.get(res) ?? new Map()) // a personal answer keeps no _headers cache rules (#1995)
        await sendResponse(res, response)
      } catch (err) {
        next(err)
      }
    })
    // Nothing else answered: 404.html with status 404, as a static host serves it.
    server.middlewares.use((req, res, next) => {
      const page = resolve(outDir, '404.html')
      if ((req.method !== 'GET' && req.method !== 'HEAD') || !existsSync(page)) return next()
      res.statusCode = 404
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(req.method === 'HEAD' ? undefined : readFileSync(page))
    })
  }
}

/**
 * vite preview serves a file's precompressed copy (`x.js.br`, `x.js.gz`, written by `compress`) when the browser
 * accepts it, as nginx gzip_static and production hosts do, so what preview measures is what ships. It only points
 * the request at the copy: Vite's static server (sirv) then sends it with `Content-Encoding` and the original's type.
 */
function precompressed(req: IncomingMessage, res: ServerResponse, outDir: string, base: string): void {
  // A byte range is of the file as stored: the original.
  if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) return
  const [path, query] = (req.url ?? '/').split('?') as [string, string | undefined]
  if (!path.startsWith(base)) return
  let file: string
  try {
    file = resolve(outDir, decodeURIComponent(path.slice(base.length)))
  } catch {
    return
  }
  if (!file.startsWith(outDir + sep) || !existsSync(file)) return
  const copies = (['br', 'gzip'] as const).filter((enc) => existsSync(file + (enc === 'br' ? '.br' : '.gz')))
  if (!copies.length) return
  // Which file answers depends on Accept-Encoding.
  res.setHeader('Vary', 'Accept-Encoding')
  const accept = String(req.headers['accept-encoding'] ?? '')
  const pick = copies.find((enc) => acceptsEncoding(accept, enc))
  if (pick) req.url = `${path}${pick === 'br' ? '.br' : '.gz'}${query === undefined ? '' : `?${query}`}`
}
