// The dev server: pages through the server entry (with Vite's client on every page, so any edit reaches it),
// redirects, and pages compiled again when a component or a +layout.tscl is added or removed.
import { endpointEntries, fromModules, toOpenApi, type EndpointEntry } from './endpoint-manifest.ts'
import { writeRouteTypes } from '../check/route-types.ts'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { isRunnableDevEnvironment, normalizePath, type ViteDevServer } from 'vite'
import { basePath } from '../server/head.ts'
import { routeFromFile } from '../server/handler.ts'
import type { Folder } from '../server/folders.ts'
import { baseClashes, checkPublicGuards, publicFiles } from './base-clash.ts'
import { canonical, checkHeaders, defaultHeaders, headersFor, parseHeaders } from './headers.ts'
import type { Files } from './graph.ts'
import type { DevtoolsApi } from './devtools.ts'
import type { TraceRecord } from '../server/trace.ts'
import { reloadPages, trackSoft } from './hmr.ts'
import { bodyLimit, refused, requestUrl, sendRefusal, sendResponse, toRequest } from './node.ts'
import type { ClarusOptions } from './options.ts'
import { redirectFor } from './redirects.ts'
import { ENTRY } from './shared.ts'

/**
 * #803 / #805: Vite's console forwarding (`vite:forward-console`) maps a browser error's stack frames to modules, and
 * takes the first module of a frame's file as its id. A component whose only module is a file-only entry (its
 * stylesheet watches it, `addWatchFile` in plugin.ts; Tailwind's scans do the same) has a null id, and
 * `getModuleById(null)` throws inside the socket listener: the dev server exits. While that listener runs, the browser
 * environment's graph lists only modules with an id, so the frame keeps its file path. Must run before Vite's own
 * configureServer hooks (the plugin's configureServer is order 'pre').
 * ponytail: Vite bug (formatError's getUrlId in forwardConsole.ts, still in 8.4.6 and 8.5.0-beta.0); remove once a Vite
 * release skips id-less entries there and the package's Vite range starts at it.
 * TODO(#1288): the upstream Vite issue is drafted but not posted yet.
 */
function guardForwardConsole(server: ViteDevServer): void {
  const hot = server.environments.client.hot
  const graph = server.environments.client.moduleGraph
  const on = hot.on.bind(hot) as (event: string, listener: (...args: unknown[]) => void) => void
  hot.on = ((event: string, listener: (...args: unknown[]) => void) => {
    if (event !== 'vite:forward-console') return on(event, listener)
    on(event, (...args: unknown[]) => {
      const byFile = graph.getModulesByFile
      graph.getModulesByFile = (file) => {
        const mods = [...(byFile.call(graph, file) ?? [])].filter((m) => m.id)
        return mods.length ? new Set(mods) : undefined
      }
      try { listener(...args) } finally { graph.getModulesByFile = byFile }
    })
  }) as typeof hot.on
}

/** The endpoint manifest from the dev server (#1595): defineHandler() modules loaded through its SSR runner, fresh. */
export function devManifest(server: ViteDevServer, folders: Folder[]): Promise<EndpointEntry[]> {
  return endpointEntries(server.config.root, fromModules(async (file) => {
    const env = server.environments.ssr
    if (!isRunnableDevEnvironment(env)) throw new Error('the ssr environment does not run modules')
    return env.runner.import(file)
  }), folders)
}

/** The plugin's configureServer. */
/**
 * @internal What to say about each `_` page in a pages folder (#1649): it was served before `_` files became private.
 * ponytail: a migration hint; drop it a few minors after the change.
 */
export function privatePageWarnings(root: string, files: Files): string[] {
  return files.folders.filter((f) => !f.api).flatMap((f) => files.find(resolve(root, f.dir)))
    .map((f) => relative(root, f).split(sep).join('/'))
    .filter((f) => /(^|\/)_[^/]*$/.test(f)) // find lists page sources only (.tscl and configured ones, such as .md)
    .map((f) => `clarusjs: ${f} isn't a page: files starting with _ are private (#1649). Rename it to serve it.`)
}

export function configureDev(server: ViteDevServer, files: Files, options: Pick<ClarusOptions, 'redirects' | 'api' | 'headers'>, isComponent: (file: string) => boolean, devtools?: Pick<DevtoolsApi, 'client' | 'record'>): () => void {
  // Each request's trace (#1655), from the dev server entry's handler: kept for devtools, and sent to the browser once a
  // devtools plugin is in. Keyed by root: several dev servers can share a process.
  const hooks = ((globalThis as { __clTraces?: Map<string, (record: TraceRecord) => void> }).__clTraces ??= new Map())
  hooks.set(server.config.root, (record: TraceRecord) => {
    devtools?.record(record)
    if (devtools?.client) server.environments.client.hot.send({ type: 'custom', event: 'clarusjs:trace', data: record })
  })
  server.httpServer?.once('close', () => hooks.delete(server.config.root))
  const limit = bodyLimit(undefined, options.api?.bodyLimit) // #1619
  trackSoft(server)
  // The OpenAPI document of the app's endpoints (#1595), made on each request, so an edited schema shows at once.
  server.middlewares.use('/__clarusjs/openapi.json', (_req, res) => {
    const pkg = resolve(server.config.root, 'package.json')
    const own = existsSync(pkg) ? (JSON.parse(readFileSync(pkg, 'utf8')) as { name?: string; version?: string }) : {}
    devManifest(server, files.folders).then((entries) => {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(toOpenApi(entries, { title: own.name ?? 'app', version: own.version ?? '0.0.0' }, server.config.base), null, 2))
    }, (err: Error) => res.writeHead(500, { 'content-type': 'text/plain' }).end(`clarusjs: couldn't list the endpoints: ${err.message}`))
  })
  guardForwardConsole(server)
  // The headers rules (#869·7), as `clarusjs serve` applies the build's _headers, on the app's own answers only: pages,
  // endpoints (in the middleware below; what they set themselves wins) and public/ files (here, before Vite serves
  // them). Never on Vite's modules, source, /@fs/ or client. Left out in dev: Access-Control-* (CORS stays Vite's
  // server.cors), Cache-Control (dev's files change under one name, so they revalidate; an immutable public/assets/ file
  // would stay stale) and Content-Security-Policy (dev's pages load Vite's client and inject styles a built site's
  // policy blocks; the csp option's hashes come from the built pages).
  let withRules = (_req: { url?: string; originalUrl?: string }, _res: { hasHeader(n: string): boolean; setHeader(n: string, v: string): unknown }) => {}
  if (options.headers !== false) {
    if (options.headers) checkHeaders(options.headers)
    const prefix = basePath(server.config.base).replace(/\/$/, '')
    // As writeHeaders writes them (under the base), read back as serve reads them.
    const rules = parseHeaders([...Object.entries(defaultHeaders(server.config.build.assetsDir)), ...Object.entries(options.headers ?? {})]
      .map(([pattern, set]) => `${prefix}${pattern}\n${Object.entries(set).filter(([n]) => !/^(content-security-policy|cache-control$|access-control-)/i.test(n)).map(([n, v]) => `  ${n}: ${v}\n`).join('')}`).join(''))
    const pathOf = (url = '/') => { try { return canonical(decodeURIComponent(new URL(url, 'http://x').pathname)) } catch { return undefined } }
    // The URL as sent (Vite strips the base from req.url before later middlewares).
    withRules = (req, res) => {
      const path = pathOf(req.originalUrl ?? req.url)
      if (path) for (const [name, value] of headersFor(rules, path)) if (!res.hasHeader(name)) res.setHeader(name, value)
    }
    const publicDir = server.config.publicDir && resolve(server.config.publicDir)
    if (publicDir) server.middlewares.use((req, res, next) => {
      // Vite's own test (servePublicMiddleware): an import (?import, as the browser asks for '/x?url' or '/x?raw') or a
      // ?url request isn't the file but a module Vite generates, which its headers would mislabel.
      if (/[?&](?:import=?|url)(?:&|$)/.test(req.url ?? '')) return next()
      const path = pathOf(req.url)
      const inBase = path === prefix ? '/' : path?.startsWith(prefix + '/') ? path.slice(prefix.length) : undefined
      const file = inBase && resolve(publicDir, `.${inBase}`)
      if (file && file.startsWith(publicDir + sep) && statSync(file, { throwIfNoEntry: false })?.isFile()) withRules(req, res)
      next()
    })
  }
  // Paths that start with the base itself, as the build reports them, from the start: page routes (as patterns,
  // dynamic ones too), public files and redirects.
  const devPages = files.pages(server.config.root).map((f) => relative(server.config.root, f).split(sep).join('/'))
  const devRoutes = devPages.map((f) => routeFromFile(`/${f}`, files.folders))
  checkPublicGuards(server.config.root, server.config.publicDir, files.folders, devPages)
  for (const warning of privatePageWarnings(server.config.root, files)) server.config.logger.warn(warning)
  for (const clash of baseClashes(server.config.base, devRoutes, publicFiles(server.config.publicDir), Object.keys(options.redirects ?? {}))) {
    server.config.logger.warn(`clarusjs: ${clash}: links to it can't be told from links under the base; rename it or the base`)
  }
  // Compiles the components `which` picks again, in every environment, and the server entry (its stylesheet links and
  // component loaders follow the components pages use); then re-renders the pages. An island the browser loaded may
  // compile differently now, and nothing swaps it: then a full reload.
  const recompile = (which: (file: string) => boolean) => {
    const entry = '\0' + ENTRY
    let islands = false
    for (const env of Object.values(server.environments)) {
      for (const [file, mods] of env.moduleGraph.fileToModulesMap) if (isComponent(file) && which(file)) for (const mod of mods) {
        islands ||= env.name === 'client' && !!mod.id && mod.type === 'js'
        env.moduleGraph.invalidateModule(mod)
      }
      const own = env.moduleGraph.getModuleById(entry)
      if (own) env.moduleGraph.invalidateModule(own)
      if (!isRunnableDevEnvironment(env)) continue
      const evaluated = env.runner.evaluatedModules
      for (const [file, mods] of evaluated.fileToModulesMap) if (isComponent(file) && which(file)) for (const mod of mods) evaluated.invalidateModule(mod)
      const ran = evaluated.getModuleById(entry)
      if (ran) evaluated.invalidateModule(ran)
    }
    if (islands) server.environments.client.hot.send({ type: 'full-reload' })
    else reloadPages(server, { t: Date.now(), islands: [] })
  }
  // The route folders (#1620): a +layout.tscl in a page folder, a change in any (route types).
  const pageDirs = files.folders.filter((f) => !f.api).map((f) => normalizePath(resolve(server.config.root, f.dir)) + '/')
  const routeDirs = files.folders.map((f) => normalizePath(resolve(server.config.root, f.dir)) + '/')
  // A component file added or removed. A change to one is an ordinary module update.
  // isComponent takes module ids (x.tscl?import); the watcher's paths are files, never ids with a query, so a component
  // file is one ending with its extension: not .clarusjs/virtual/x.tscl?render.ts, which clarusjs check writes (#1873)
  const componentFile = (path: string) => isComponent(path.replaceAll('?', '\0'))
  const addedOrRemoved = (file: string) => {
    const path = normalizePath(file)
    if (!componentFile(path)) return
    // A +layout.tscl (#472): the pages under its folder were compiled without it (or with it).
    const folder = dirname(path) + '/'
    // admin.tscl too: it counts as inside admin/ (#847·8).
    if (/\/\+layout\.tscl$/.test(path) && pageDirs.some((d) => folder.startsWith(d))) return recompile((f) => normalizePath(f).startsWith(folder) || normalizePath(f).replace(/\.[^./]+$/, '/') === folder)
    // Any other (#1133): any page or component may use its tag (an automatic name now, or none any more) or @import
    // it (which failed while it didn't exist).
    recompile(() => true)
  }
  server.watcher.on('add', addedOrRemoved)
  server.watcher.on('unlink', addedOrRemoved)
  // A second save less than 50 ms after the first (#1743): Vite's watcher (chokidar) drops a file's change events for
  // 50 ms after one it emits, so the page would keep the first save. A component's text is read at each change and again
  // once that window has passed (each change replaces the check before it); if it moved on, the change is emitted for it.
  // ponytail: components and page sources only (the files this plugin compiles); other files keep chokidar's throttle.
  const checks = new Map<string, ReturnType<typeof setTimeout>>()
  const read = (file: string) => { try { return readFileSync(file, 'utf8') } catch { return undefined } }
  server.watcher.on('change', (file) => {
    if (!componentFile(normalizePath(file))) return
    const text = read(file)
    clearTimeout(checks.get(file))
    checks.set(file, setTimeout(() => {
      checks.delete(file)
      if (read(file) !== text) server.watcher.emit('change', file)
    }, 60).unref())
  })
  // .clarusjs/routes.d.ts and endpoints.d.ts (#1594): href() and api() typed without running clarusjs check, kept
  // current as src/pages changes; clarusjs:routes tells the browser (devtools) the routes changed.
  let typesTimer: ReturnType<typeof setTimeout> | undefined
  const writeTypes = (tell: boolean) => {
    try {
      if (writeRouteTypes(server.config.root, files.folders) && tell) server.environments.client.hot.send({ type: 'custom', event: 'clarusjs:routes', data: {} })
    } catch (err) {
      server.config.logger.warn(`clarusjs: couldn't write .clarusjs/ route types: ${(err as Error).message}`)
    }
  }
  writeTypes(false)
  const pagesChanged = (file: string) => {
    if (!routeDirs.some((d) => normalizePath(file).startsWith(d))) return
    clearTimeout(typesTimer)
    typesTimer = setTimeout(() => writeTypes(true), 100)
  }
  for (const event of ['add', 'unlink', 'change'] as const) server.watcher.on(event, pagesChanged)
  server.httpServer?.once('close', () => clearTimeout(typesTimer))
  // #889 P10: the server entry (and the runtime it imports) loaded as soon as the server listens, so the first page a
  // person opens after "ready" doesn't wait for that compile (the docs site: 4.2 s to 0.4 s). Only imported, never
  // rendered: no load() runs before a request. A failure here is the request's to report, so it's left to it.
  server.httpServer?.once('listening', () => {
    const env = server.environments.ssr
    // Not its pages: they stay lazy, compiled when first asked for (a big Markdown site's would all compile at once).
    if (isRunnableDevEnvironment(env)) env.runner.import(ENTRY).catch(() => {})
  })
  return () => {
    server.middlewares.use(async (req, res, next) => {
      try {
        const env = server.environments.ssr
        if (!isRunnableDevEnvironment(env)) return next()
        if (options.redirects) {
          const prefix = basePath(server.config.base).replace(/\/$/, '')
          const pathname = new URL(req.url ?? '/', 'http://x').pathname
          const to = redirectFor(options.redirects, pathname.startsWith(prefix + '/') ? pathname.slice(prefix.length) : pathname, prefix)
          if (to !== undefined) return void res.writeHead(301, { location: to }).end()
        }
        const app = await env.runner.import<{ default: { fetch(r: Request, platform: object): Promise<Response>; routeBodyLimit(p: string, m: string): Promise<number | undefined> } }>(ENTRY)
        // The route's own limit, which may be above the site's (#1609), for the URL fetch() gets.
        const most = (await app.default.routeBodyLimit(requestUrl(req), req.method ?? 'GET')) ?? limit
        const no = refused(req, most)
        if (no) return sendRefusal(res, no)
        let response = await app.default.fetch(toRequest(req, { limit: most, res }), { req, res })
        const html = response.headers.get('content-type')?.startsWith('text/html')
        // A 404 is the answer: the 404 page, a server route's own (an endpoint's JSON, #872), or the handler's plain one
        // (#889: no 404 page). Vite's files were tried before this middleware; next() would only be its "Cannot GET".
        // Every page loads Vite's client in dev, islands or not: a page that ships no JavaScript would otherwise
        // never hear a change (a <style> edit, a layout edit) and keep showing the old one until a manual reload.
        // And the dev script (runtime/dev.ts), first: it records the page as served before islands attach, and morphs
        // the page in place after an edit. Never in a build: only this middleware writes it.
        if (html && req.method !== 'HEAD') {
          // Read a copy: a response that isn't changed (a fragment, a bodyless 304) is sent as it came.
          const text = await response.clone().text()
          // An existing script is a <script> loading it, not the URL written anywhere (a code sample).
          const has = (src: string) => new RegExp(`<script\\b[^>]*\\ssrc=["'][^"']*/${src}["']`, 'i').test(text)
          if (/<\/head>/i.test(text)) {
            // Vite's own page hook, for what Vite and other plugins add to a page in dev: @vite/client, the Vite
            // DevTools dock, inspectors. Run on an empty document and its additions copied in, so the hook never
            // rewrites the page's own URLs (they're already under the base) or its scripts. Dev only: a build's pages
            // don't run it. A plugin that throws is logged and the page is sent without the additions.
            // ponytail: plugins that edit a page's existing markup (not add to it) don't apply; run the hook on the
            // page itself if one is ever needed.
            let page = text
            // Each region's additions as [prepended, appended]: a marker in the empty document splits them, so a
            // head-prepend or body-prepend tag goes before the page's own content, as Vite places it.
            let head = ['', `<script type="module" src="${server.config.base}@vite/client"></script>`], body = ['', '']
            try {
              const added = await server.transformIndexHtml(new URL(req.url ?? '/', 'http://x').pathname, '<!doctype html><html><head><!--cl-at--></head><body><!--cl-at--></body></html>', req.originalUrl)
              const split = (tag: string) => (new RegExp(`<${tag}[^>]*>([\\s\\S]*)</${tag}>`, 'i').exec(added)?.[1] ?? '').split('<!--cl-at-->').map((t) => t.trim())
              head = split('head')
              body = split('body')
            } catch (err) {
              server.config.logger.error(`clarusjs: a plugin's transformIndexHtml failed: ${(err as Error).message}`)
            }
            // A page that loads @vite/client itself keeps its own.
            if (has('@vite/client')) head = head.map((t) => t.replace(/<script\b[^>]*\ssrc=["'][^"']*\/@vite\/client["'][^>]*><\/script>/i, ''))
            const [headFirst = '', headLast = ''] = head, [bodyFirst = '', bodyLast = ''] = body
            if (headFirst) page = page.replace(/<head\b[^>]*>(\s*<meta charset[^>]*>)?/i, `$&${headFirst}`)
            if (headLast) page = page.replace(/<\/head>/i, `${headLast}</head>`)
            if (bodyFirst) page = page.replace(/<body\b[^>]*>/i, `$&${bodyFirst}`)
            if (bodyLast && /<\/body>/i.test(page)) page = page.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${bodyLast}</body>`)
            // A devtools plugin's client (#1650), when one is installed.
            if (devtools?.client && !page.includes(`src="${server.config.base}${devtools.client}"`)) page = page.replace(/<\/head>/i, `<script type="module" src="${server.config.base}${devtools.client}"></script></head>`)
            if (!has('cl-dev\\.js')) page = page.replace(/<head\b[^>]*>(\s*<meta charset[^>]*>)?/i, `$&<script type="module" src="${server.config.base}cl-dev.js"></script>`)
            const headers = new Headers(response.headers)
            headers.delete('content-length')
            response = new Response(page, { status: response.status, statusText: response.statusText, headers })
          }
        }
        withRules(req, res)
        await sendResponse(res, response)
      } catch (err) {
        next(err)
      }
    })
  }
}
