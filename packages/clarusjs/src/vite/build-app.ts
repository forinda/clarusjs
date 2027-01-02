// vite build: the client build, then the server build, then every page prerendered from it; then what the built site
// needs beside its pages: the route manifest, 404.html and 500.html, _headers and redirects, the link check, sitemap.xml
// and robots.txt, precompressed copies, and the deploy adapter's output.
import { endpointEntries, fromBuild, toOpenApi } from './endpoint-manifest.ts'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import type { ViteBuilder } from 'vite'
import { rootLinks, routeFromFile, routeRegex } from '../server/handler.ts'
import { basePath } from '../server/head.ts'
import { parseRoute, type BuildStep, type PluginState, type SiteBuild } from '../plugin.ts'
import { prerender, routeToFile, writeFlatPages } from './build.ts'
import { isClientShell, writeManifest } from './manifest.ts'
import { checkLinks } from './links.ts'
import { secretsIn } from './server-only.ts'
import { checkRedirects, writeRedirects } from './redirects.ts'
import { checkHeaders, headerConflicts, headersCode, headersFor, readHeaders, writeHeaders } from './headers.ts'
import { cspHeader } from './csp.ts'
import { baseClashes, checkPublicGuards, publicFiles } from './base-clash.ts'
import { gitDates, isShallow, sitemapFiles } from './sitemap.ts'
import { islandWhy, mayShip, routeParts, type Files } from './graph.ts'
import type { Alias } from './aliases.ts'
import { checkRouteClash, endpointFiles } from './server-entry.ts'
import type { ClarusOptions } from './options.ts'
import { duration, fingerprint, lastmodTime, metaAttr, precompress, progress, watchApp } from './output.ts'
import { locateCssError } from './styles.ts'

/**
 * The plugin's buildApp: the whole build, in order (the server build needs the client's hashed URLs, prerendering the
 * server build). `readMs`: how long the config hook took to read the components, for the closing line.
 */
export async function buildApp(builder: ViteBuilder, options: ClarusOptions, files: Files, readMs = 0, aliases: Alias[] = [], plugins: PluginState = {}): Promise<void> {
  const { client, ssr } = builder.environments
  if (!client || !ssr) return
  // vite build --watch: Vite's own per-environment watchers would rebuild client and server separately, in any
  // order (the server build needs the client's new hashes) and never prerender. The whole sequence reruns instead.
  const watching = !!client.config.build.watch
  if (watching) client.config.build.watch = ssr.config.build.watch = null
  const once = async () => {
    const logger = builder.config.logger
    // On a terminal only when Vite logs everything (a quieter logLevel: our lines go through its logger, or not at all).
    const say = { logger, ...(builder.config.logLevel !== 'info' ? { tty: false } : {}) }
    let mark = performance.now()
    const lap = () => { const t = performance.now(); const ms = t - mark; mark = t; return ms }
    // Before anything is built: an old path must not be a page.
    if (options.headers) {
      checkHeaders(options.headers)
      // Cache-Control from two patterns that meet: joined into a contradiction by every host (#869)
      for (const warning of headerConflicts(options.headers, builder.config.build.assetsDir)) logger.warn(warning)
    }
    checkRouteClash(builder.config.root, files)
    checkRedirects(options.redirects ?? {}, files.pages(builder.config.root).map((f) => routeFromFile(`/${relative(builder.config.root, f).split(sep).join('/')}`, files.folders)))
    // The last build's _headers (a kept output folder, build.emptyOutDir: false) goes first: the one there once the client
    // build has run is this build's own (public's, another plugin's), and the site's rules are added to it (#1857 review).
    // Vite copies the public folder once per builder (a watch rebuild doesn't): public's comes back here.
    // The output folders, under build.outDir (#2079)
    const out = resolve(builder.config.root, client.config.build.outDir)
    const headersFile = resolve(out, '_headers')
    const publicHeaders = client.config.build.copyPublicDir && client.config.publicDir ? resolve(client.config.publicDir, '_headers') : ''
    if (options.headers !== false) rmSync(headersFile, { force: true })
    // #824 P5: a CSS error in a gathered component sheet, at the component's own line
    await builder.build(client).catch((err: unknown) => { throw locateCssError(builder.config.root, files, err) ?? err })
    if (options.headers !== false && publicHeaders && existsSync(publicHeaders) && !existsSync(headersFile)) copyFileSync(publicHeaders, headersFile)
    const clientMs = lap()
    await builder.build(ssr)
    const serverMs = lap()
    const entry = resolve(builder.config.root, ssr.config.build.outDir, 'index.mjs')
    const dist = dirname(out)
    const manifestFile = resolve(dist, 'clarusjs-manifest.json')
    rmSync(manifestFile, { force: true }) // a page reading the manifest must never see the previous build's
    let rendering: ReturnType<typeof progress> | undefined
    const onRoute = (_: number, total: number, route: string) => (rendering ??= progress('prerendering', total, say)).tick(route)
    const { routes, readers, loaded, server, pages: allPages = [] } = await prerender(entry, out, manifestFile, undefined, onRoute)
    // Pages a case-insensitive or normalising file system (macOS, Windows) would write as one file: one would be lost (#2015)
    for (const [a, b] of fileClashes(routes)) logger.warn(`clarusjs: ${a} and ${b} are one file on macOS and Windows (names compared ignoring case and accents' encoding): one page would replace the other there; rename one`)
    rendering?.done()
    const parts = routeParts(builder.config.root, files, endpointFiles(builder.config.root, files.folders))
    const ships = mayShip(builder.config.root, files, aliases)
    const why = islandWhy(builder.config.root, files)
    writeManifest(dist, routes, builder.config.base, loaded, server, parts, ships, why)
    // Pages that read the manifest saw none on the first pass: render them again now that it exists.
    if (readers.length) {
      await prerender(entry, out, manifestFile, readers)
      writeManifest(dist, routes, builder.config.base, loaded, server, parts, ships, why)
    }
    const prerenderMs = lap()
    // The OpenAPI document (#1596), from the built server's defineHandler() modules: made now (a module that fails stops the
    // build early).
    let openapi: { file: string; path: string; text: string } | undefined
    const wantsOpenapi = options.api?.openapi
    if (wantsOpenapi) {
      const own = wantsOpenapi === true ? {} : wantsOpenapi
      const pkgFile = resolve(builder.config.root, 'package.json')
      const pkg = (existsSync(pkgFile) ? JSON.parse(readFileSync(pkgFile, 'utf8')) : {}) as { name?: string; version?: string }
      const doc = toOpenApi(await endpointEntries(builder.config.root, fromBuild(entry, builder.config.root, files.folders), files.folders), { title: own.info?.title ?? pkg.name ?? 'app', version: own.info?.version ?? pkg.version ?? '0.0.0' }, builder.config.base)
      const file = resolve(out, (own.path ?? '/openapi.json').replace(/^\/+/, ''))
      if (!file.startsWith(resolve(out) + sep)) throw new Error(`openapi: path ${own.path} is outside the build`)
      const path = own.path ?? '/openapi.json'
      // A page or public file there isn't ours to replace; an earlier build's document (emptyOutDir: false) is: a JSON
      // file with an openapi key that isn't in public/.
      const published = !!builder.config.publicDir && existsSync(resolve(builder.config.publicDir, relative(out, file)))
      const earlier = (): boolean => { try { return 'openapi' in JSON.parse(readFileSync(file, 'utf8')) } catch { return false } }
      if (existsSync(file) && (published || !earlier())) throw new Error(`openapi: ${path} would replace a file of the build`)
      // Written now, so the link check finds it; checked at the end, so a file the build writes, replaces or removes
      // after this (sitemap.xml, .vite/, an adapter's files) fails the build rather than the document going missing.
      const text = JSON.stringify(doc, null, 2)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
      openapi = { file, path, text }
    }
    // Links between pages and to anchors, checked against what was written.
    const pageRoutes = routes.filter((r) => !/\/(__data\.json|index\.frag\.html)$/.test(r))
    // A guarded client route has no data file (#1545): its shell's route table says what it is.
    const clientRoutes = pageRoutes.filter((r) => routes.includes(r === '/' ? '/__data.json' : `${r}/__data.json`) || isClientShell(readFileSync(resolve(out, routeToFile(r)), 'utf8')))
    // A page's own sitemap markers (opt-out, lastmod): read, then removed from every built page (error pages and
    // client routes too, before 404.html and 500.html are copied), whether a sitemap is written or not.
    const markers = new Map<string, { out: boolean; lastmod?: number }>()
    const fonts = new Set<string>()
    const mount = basePath(builder.config.base)
    for (const page of pageRoutes) {
      const file = resolve(out, routeToFile(page))
      let html = readFileSync(file, 'utf8')
      for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
        if (/^preload$/i.test(metaAttr(tag, 'rel') ?? '') && /^font$/i.test(metaAttr(tag, 'as') ?? '')) {
          // From the page's URL under the base (as the browser resolves it); another origin's is never a public file.
          const url = new URL(metaAttr(tag, 'href') ?? '', `http://x${mount}${page.slice(1)}`)
          if (url.origin === 'http://x' && url.pathname.startsWith(mount)) fonts.add(url.pathname)
        }
      }
      const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag)
      const optOut = tags.find((tag) => metaAttr(tag, 'name')?.toLowerCase() === 'sitemap' && metaAttr(tag, 'content') === 'false')
      const dated = tags.find((tag) => metaAttr(tag, 'name')?.toLowerCase() === 'sitemap:lastmod')
      let lastmod: number | undefined
      if (dated) {
        const value = metaAttr(dated, 'content') ?? ''
        const time = lastmodTime(value)
        if (Number.isNaN(time)) throw new Error(`clarusjs: ${page}: sitemap:lastmod '${value}' isn't a date (YYYY-MM-DD)`)
        lastmod = time / 1000
      }
      for (const marker of [optOut, dated]) if (marker) html = html.replace(marker, '')
      if (optOut || dated) writeFileSync(file, html)
      markers.set(page, { out: !!optOut, ...(lastmod === undefined ? {} : { lastmod }) })
    }
    // 404.html, which static hosts serve for unknown paths at any depth: the 404 page with its relative links
    // resolved from the site root (also at /404 itself, so the link check sees what visitors get).
    if (pageRoutes.includes('/404') && !clientRoutes.includes('/404')) {
      const html = rootLinks(readFileSync(resolve(out, routeToFile('/404')), 'utf8'), basePath(builder.config.base))
      writeFileSync(resolve(out, routeToFile('/404')), html)
      writeFileSync(resolve(out, '404.html'), html)
    } else if (clientRoutes.includes('/404')) {
      builder.config.logger.warn("clarusjs: 404.tscl is a client route, so unknown addresses get the host's own page (Netlify's \"Page not found\"): the router can't load a page for an address no file or server has. Make it static or server in routes: https://clarusjs.com/guide/routing#error-pages")
    } else if (!(allPages.includes('/404') && server.some((x) => x.route === '/404'))) {
      // #2098: a server-rendered 404 page answers unknown addresses itself (Node, createMiddleware(), an adapter's function);
      // an endpoint at /404 doesn't: the server answers unknown addresses with a page only
      builder.config.logger.warn("clarusjs: no 404 page: unknown addresses get the host's own page (Netlify's \"Page not found\"). Add 404.tscl to the pages folder (built ahead, or rendered on the server): https://clarusjs.com/guide/routing#error-pages")
    }
    // 500.html, for hosts that serve it when something fails: the 500 page, with links from the site root.
    if (pageRoutes.includes('/500') && !clientRoutes.includes('/500')) {
      const html = rootLinks(readFileSync(resolve(out, routeToFile('/500')), 'utf8'), basePath(builder.config.base))
      writeFileSync(resolve(out, routeToFile('/500')), html)
      writeFileSync(resolve(out, '500.html'), html)
    }
    // The pages step (BuildStep): site files, before the CSP, _headers, secret check and precompression.
    const hooks = plugins.hooks ?? []
    // Every site's pages as <path>.html too (SEO: one URL per page): a static host that serves a folder's index.html at
    // /path/ and redirects /path to it (Netlify, Cloudflare, GitHub Pages) serves the canonical /path instead, and
    // redirects /path/ to it, with no host plugin. Written after the pages step's last hook, so every change reaches
    // the copies; a plugin's writeFlatPages() asks for what is done anyway. A copy there already is refreshed (a kept
    // output folder's), unless it's a public file or one a plugin wrote (#1857 review).
    const written = new Set<string>()
    const flatSaid = new Set<string>()
    const keep = (file: string) => written.has(file) || (!!builder.config.publicDir && existsSync(resolve(builder.config.publicDir, file)))
    const siteBuild = (step: BuildStep, owner: string): SiteBuild => {
      const final = (what: string) => {
        if (step === 'pages') throw new Error(`clarusjs: ${owner}: ${what}() in the pages step: _headers is written after it; read it in package`)
      }
      return {
        root: resolve(builder.config.root), client: out, server: { dir: dirname(entry), entry }, serverRoutes: server.map((s) => parseRoute(s.route)),
        base: basePath(builder.config.base), fragments: options.fragments === true,
        writeFile(path, text) {
          const file = resolve(out, path)
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file, text)
          written.add(relative(out, file).split(sep).join('/'))
          // A page a pages hook writes is a page: the link check and the sitemap see it (its markers stay).
          const page = step === 'pages' && /(^|\/)index\.html$/.test(path) ? `/${path.replace(/\/?index\.html$/, '')}` : undefined
          if (page && !routes.includes(page)) { routes.push(page); pageRoutes.push(page); markers.set(page, { out: false }) }
        },
        writeFlatPages: () => {
          // #2227: deprecated, said once per plugin
          if (!flatSaid.has(owner)) { flatSaid.add(owner); builder.config.logger.warn(`clarusjs: ${owner} calls writeFlatPages(), which does nothing since 0.42: every build writes each page's <path>.html itself. Take the call out (it's removed in 2.0)`) }
          if (step !== 'pages') writeFlatPages(out, routes, server.map((s) => s.route), keep)
        },
        readHeaders: () => (final('readHeaders'), readHeaders(out)), headersCode: () => (final('headersCode'), headersCode(out)),
      }
    }
    for (const hook of hooks) if (hook.step === 'pages') await hook.run(siteBuild('pages', hook.owner))
    writeFlatPages(out, routes, server.map((s) => s.route), keep)
    // Redirect pages exist (links to old paths stay valid); their anchors are the target's, so they go unchecked.
    if (options.csp && options.headers === false) throw new Error('clarusjs: csp is sent in _headers: it needs headers (not false)')
    if (options.headers !== false) {
      const headers = { ...options.headers }
      if (options.csp) {
        // Hashed from the finished pages; a CDN base's origin serves the assets
        const [name, value] = cspHeader(out, options.csp, /^https?:\/\//.test(builder.config.base) ? new URL(builder.config.base).origin : '')
        if (Object.values(headers).some((set) => Object.keys(set).some((n) => /^content-security-policy/i.test(n)))) throw new Error('clarusjs: csp and a Content-Security-Policy in headers: set one of them')
        headers['/*'] = { ...headers['/*'], [name]: value }
      }
      writeHeaders(out, headers, basePath(builder.config.base).replace(/\/$/, ''), builder.config.build.assetsDir)
    }
    // #1023. ponytail: same-origin, unencoded paths
    for (const path of fonts) {
      if (!publicFiles(builder.config.publicDir).includes(path.slice(mount.length - 1)) || headersFor(readHeaders(out), path).has('cache-control')) continue
      builder.config.logger.warn(`clarusjs: preloaded font ${path} from public/ revalidates on every load: move it under src/, load it with url() in CSS and preload it by its relative path (href="../fonts/x.woff2"), or add a headers rule (immutable, rename on change)`)
    }
    // Pages, server routes, public files and redirects that start with the base itself (/about/ base, /about
    // route): their links look like the base's own. Before the redirects' old paths join the routes below.
    checkPublicGuards(builder.config.root, builder.config.publicDir, files.folders, files.pages(builder.config.root).map((f) => relative(builder.config.root, f).split(sep).join('/')))
    for (const clash of baseClashes(builder.config.base, [...pageRoutes, ...server.map((x) => x.route)], publicFiles(builder.config.publicDir), Object.keys(options.redirects ?? {}))) {
      builder.config.logger.warn(`clarusjs: ${clash}: links to it can't be told from links under the base; rename it or the base`)
    }
    if (options.redirects) {
      // An empty .nojekyll file the app doesn't ship is ours, maybe an earlier build's (emptyOutDir off): it gives way
      // to a redirect under it (/.nojekyll/old), and is written again below if there's room.
      const marker = resolve(out, '.nojekyll')
      if (existsSync(marker) && statSync(marker).isFile() && !statSync(marker).size && !(builder.config.publicDir && existsSync(resolve(builder.config.publicDir, '.nojekyll')))) rmSync(marker)
      writeRedirects(out, options.redirects, basePath(builder.config.base).replace(/\/$/, ''), routes, options.site?.url)
      const moved = Object.keys(options.redirects).map((from) => (from.length > 1 ? from.replace(/\/+$/, '') : from))
      pageRoutes.push(...moved)
      clientRoutes.push(...moved)
    }
    // GitHub Pages deployed from a branch runs Jekyll, which leaves out files starting with _ (__data.json): an empty
    // .nojekyll turns it off (#917). Other hosts ignore it. One the app ships in public/ (a file, or a folder) is kept,
    // and so is a folder a redirect made (/.nojekyll/old): after the redirects.
    if (!existsSync(resolve(out, '.nojekyll'))) writeFileSync(resolve(out, '.nojekyll'), '')
    const issues = checkLinks({
      outDir: out,
      routes: pageRoutes,
      serverRoutes: server.map((x) => x.route),
      clientRoutes,
      base: builder.config.base,
      site: options.site?.url,
      // Paths another build serves: the option's, and other plugins' (api.clarusLinksIgnore(): a docs theme's versions)
      ignore: [...(options.links?.ignore ?? []), ...builder.config.plugins.flatMap((p) => (p.api as { clarusLinksIgnore?: () => string[] } | undefined)?.clarusLinksIgnore?.() ?? [])],
      ...(options.links?.clientHash ? { clientHash: options.links.clientHash } : {}),
    })
    // a same-origin link outside the base: a warning (GitHub Pages' sibling sites share the origin)
    const levels = { pages: options.links?.pages ?? 'error', anchors: options.links?.anchors ?? 'warn', outside: options.links?.outside ?? 'warn' }
    // Each problem names the page's source file, and the line where the link is written literally.
    const sourceOf = new Map(files.pages(builder.config.root).map((f) => [routeFromFile(`/${relative(builder.config.root, f).split(sep).join('/')}`, files.folders), f]))
    const fileOf = (page: string) => sourceOf.get(page) ?? [...sourceOf].find(([route]) => routeRegex(route).test(page))?.[1]
    const locate = (page: string, href: string) => {
      const file = fileOf(page)
      if (!file) return page
      const rel = relative(builder.config.root, file).split(sep).join('/')
      // the source has the link without the base the build gave it
      const written = href.startsWith(builder.config.base) ? href.slice(builder.config.base.length - 1) : href
      // The link as a whole value: quoted ("/x", '/x') or a Markdown link's target ((/x)); else, for a longer path, a
      // substring (the base root's written form, '/', is in almost every line).
      // Every line for the complete value first: '/docs/' is also inside '/docs/logo.svg' on an earlier line.
      const whole = (l: string, x: string) => ['"', "'"].some((q) => l.includes(q + x + q)) || l.includes(`](${x})`) || l.includes(`](${x} `)
      const lines = readFileSync(file, 'utf8').split('\n')
      let line = lines.findIndex((l) => whole(l, href) || whole(l, written))
      if (line === -1) line = lines.findIndex((l) => (href.length > 1 && l.includes(href)) || (written.length > 1 && l.includes(written)))
      return line === -1 ? `${rel} (${page})` : `${rel}:${line + 1}`
    }
    const errors: string[] = []
    const report = (level: string, text: string) => (level === 'error' || options.links?.strict ? errors.push(text) : builder.config.logger.warn(`clarusjs: ${text}`))
    // An outside link once per href, with its pages (a shared footer's link): page → where, as one line serves many
    const outside = new Map<string, Map<string, string>>()
    for (const issue of issues) {
      if (levels[issue.kind] === 'off') continue
      const at = locate(issue.page, issue.href)
      if (issue.kind !== 'outside') report(levels[issue.kind], `${at}: ${issue.message}`)
      else outside.set(issue.message, (outside.get(issue.message) ?? new Map()).set(issue.page, at))
    }
    for (const [message, pages] of outside) {
      const at = [...new Set(pages.values())]
      report(levels.outside, pages.size > 1 ? `${message} in ${pages.size} pages: ${at.slice(0, 3).join(', ')}${at.length > 3 ? ', …' : ''}` : `${at[0]}: ${message}`)
    }
    if (errors.length) throw new Error(`clarusjs: broken links:\n  ${errors.join('\n  ')}`)
    // sitemap.xml: static pages (not client shells, not noindex), dated by their source file's last commit.
    if (options.site && options.sitemap !== false) {
      // A shallow clone's oldest commit stands for all before it (#2132): every page would get that date, so none do
      const shallow = isShallow(builder.config.root)
      if (shallow) builder.config.logger.warn("clarusjs: sitemap: this is a shallow clone, so the pages' git dates would all be its one commit's: none are written. Clone the full history (actions/checkout's fetch-depth: 0), or set a page's own with <meta name=\"sitemap:lastmod\">")
      const dates = new Map(shallow ? [] : files.folders.filter((f) => !f.api).flatMap((f) => [...gitDates(builder.config.root, f.dir)]))
      // A page's date: its file's or its .load.ts's last change, whichever is newer (#2132): the data is its content too
      const dateOf = (file: string | undefined) => {
        if (!file) return undefined
        const own = dates.get(file), data = dates.get(file.replace(/\.[^./\\]+$/, '.load.ts'))
        return own === undefined ? data : data === undefined ? own : Math.max(own, data)
      }
      const epoch = process.env.SOURCE_DATE_EPOCH ? Number(process.env.SOURCE_DATE_EPOCH) : undefined
      const exclude = (typeof options.sitemap === 'object' ? options.sitemap.exclude ?? [] : [])
        .map((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*|\*/g, (s) => (s === '**' ? '.*' : '[^/]+'))}$`))
      // Pages that opted out (markers, read above) or are noindex aren't listed.
      const images = typeof options.sitemap !== 'object' || options.sitemap.images !== false
      const sitemapMeta = (page: string): { out: boolean; lastmod?: number; images: string[]; alternates: { hreflang: string; href: string }[] } => {
        const file = resolve(out, routeToFile(page))
        // comments left out (#1957): a commented-out noindex doesn't drop the page
        const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
        const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag)
        const attr = metaAttr
        const { out: optOut, lastmod } = markers.get(page) ?? { out: false }
        // The page's images, as written (sitemapXml resolves them): not decorative ones (alt=""), not data: URLs.
        const decode = (v: string) => v.replace(/&(amp|quot|#39|lt|gt);/g, (_, e: string) => ({ amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' })[e]!)
        const pics = images ? [...new Set([...html.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => tag)
          .filter((tag) => attr(tag, 'alt') !== '')
          .map((tag) => decode(attr(tag, 'src') ?? ''))
          .filter((src) => src && !/^data:/i.test(src)))].slice(0, 1000) : [] // ponytail: the extension's 1,000 per page
        // Its translations: <link rel="alternate" hreflang="…" href="…"> in its head (kept there; they belong in both).
        const alternates = [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag)
          .filter((tag) => /(^|\s)alternate(\s|$)/i.test(attr(tag, 'rel') ?? '') && attr(tag, 'hreflang') && attr(tag, 'href'))
          .map((tag) => ({ hreflang: attr(tag, 'hreflang')!, href: decode(attr(tag, 'href')!) }))
        return { out: optOut || tags.some((tag) => attr(tag, 'name')?.toLowerCase() === 'robots' && /\b(noindex|none)\b/i.test(attr(tag, 'content') ?? '')), ...(lastmod === undefined ? {} : { lastmod }), images: pics, alternates }
      }
      // not a status page (/404, /500, /403…: #1954), never indexed
      const pages = pageRoutes.filter((page) => !/^\/[45]\d\d$/.test(page) && !clientRoutes.includes(page))
        .map((path) => ({ path, meta: sitemapMeta(path) }))
      // Pages kept out (exclude, their own opt-out, noindex): include doesn't bring them back.
      const keptOut = new Set(pages.filter(({ path, meta }) => meta.out || exclude.some((re) => re.test(path))).map((p) => p.path))
      const listedPages = pages.filter(({ path }) => !keptOut.has(path))
      const entries = listedPages.map(({ path, meta }) => ({ path, lastmod: meta.lastmod ?? dateOf(fileOf(path)) ?? epoch, images: meta.images, alternates: meta.alternates }))
      // URLs the build can't list (server routes, client routes): from the config, an array or a function.
      const include = typeof options.sitemap === 'object' ? options.sitemap.include : undefined
      const extra = typeof include === 'function' ? await include() : include ?? []
      const listed = new Set(entries.map((p) => p.path))
      for (const path of extra) {
        if (typeof path !== 'string' || !path.startsWith('/')) throw new Error(`clarusjs: sitemap.include: '${String(path)}' isn't a path (start it with /)`)
        if (listed.has(path) || keptOut.has(path) || exclude.some((re) => re.test(path))) continue
        entries.push({ path, lastmod: undefined, images: [], alternates: [] })
        listed.add(path)
      }
      for (const { file, xml } of sitemapFiles(options.site.url, builder.config.base, entries)) writeFileSync(resolve(out, file), xml)
    }
    // robots.txt: allow everything, and point at the sitemap. A robots.txt in public/ (already copied) wins.
    if (options.site && options.robots !== false && !existsSync(resolve(out, 'robots.txt'))) {
      // at the site's address with the base's path (#1957), as the sitemap's own URLs: not a CDN base's host
      const sitemap = options.sitemap !== false ? `\nSitemap: ${new URL('sitemap.xml', new URL(basePath(builder.config.base), options.site.url.replace(/\/?$/, '/'))).href}\n` : ''
      writeFileSync(resolve(out, 'robots.txt'), `User-agent: *\nAllow: /\n${sitemap}`)
    }
    // Before precompressing, so the copies get their .br/.gz too.
    // Vite's manifest was for this build (island URLs, clarusjs-manifest.json); it isn't part of the site.
    rmSync(resolve(out, '.vite'), { recursive: true, force: true })
    // A secret from the environment in what visitors download (island state, a bundled module): the build stops.
    const leaked = secretsIn(out, process.env, [builder.config.envPrefix ?? 'VITE_'].flat())
    if (leaked.length) throw new Error(`clarusjs: a secret is in the built site, readable by any visitor: ${leaked.join(', ')}. Keep it in load(), an endpoint or <script server>`)
    if (options.compress) precompress(out)
    // The package step: host output. dist/client stays as checked, but for an adapter's hostFiles (checked again).
    const checked = fingerprint(out)
    let hostChanged = false
    for (const hook of hooks) {
      if (hook.step !== 'package') continue
      await hook.run(siteBuild('package', hook.owner))
      const host = (file: string) => hook.hostFiles.some((h) => h.endsWith('/') ? file.startsWith(h) : file === h)
      const now = fingerprint(out)
      const changed = [...new Set([...checked.keys(), ...now.keys()])].filter((f) => checked.get(f) !== now.get(f))
      const unsealed = changed.filter((f) => !host(f))
      if (unsealed.length) throw new Error(`clarusjs: ${hook.owner} changed dist/client after the build checked it: ${unsealed.join(', ')}. Write site files in the pages step; an adapter declares its host files (hostFiles)`)
      if (changed.length) hostChanged = true
      for (const f of changed) now.has(f) ? checked.set(f, now.get(f)!) : checked.delete(f)
    }
    if (hostChanged) {
      const late = secretsIn(out, process.env, [builder.config.envPrefix ?? 'VITE_'].flat())
      if (late.length) throw new Error(`clarusjs: a secret is in the built site, readable by any visitor: ${late.join(', ')}. Keep it in load(), an endpoint or <script server>`)
    }
    const still = (o: { file: string; text: string }): boolean => { try { return readFileSync(o.file, 'utf8') === o.text } catch { return false } }
    if (openapi && !still(openapi)) throw new Error(`openapi: ${openapi.path} is also written by the build (replaced or removed after the document): choose another path`)
    // Where the time went: a slow build shows which phase to look at. Reading happens in the config hook, before
    // Vite's first line (once per process: a watch rebuild reads from the caches).
    const checksMs = lap()
    const phases: [string, number][] = [['reading', readMs], ['client', clientMs], ['server', serverMs], ['prerender', prerenderMs], ['checks', checksMs]]
    const pages = pageRoutes.length - (options.redirects ? Object.keys(options.redirects).length : 0)
    logger.info(`clarusjs ✓ built ${pages} page${pages === 1 ? '' : 's'} in ${duration(phases.reduce((a, [, ms]) => a + ms, 0))} — ${phases.map(([name, ms]) => `${name} ${duration(ms)}`).join(' · ')}`)
    readMs = 0
  }
  await once()
  if (watching) watchApp(builder, () => (files.forget?.(), once()))
}

/** Pairs of built routes that name one file where names are compared ignoring case and Unicode normalisation. @internal */
export function fileClashes(routes: string[]): [string, string][] {
  const byKey = new Map<string, string>()
  const out: [string, string][] = []
  for (const route of routes) {
    // The file the route is written to, decoded per segment as routeToFile() does (100%/%C3%A9: a literal %, then é)
    const key = routeToFile(route).normalize('NFC').toLowerCase()
    const first = byKey.get(key)
    if (first === undefined) byKey.set(key, route)
    else if (first !== route) out.push([first, route])
  }
  return out
}
