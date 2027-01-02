// The server entry (virtual:clarusjs/server-entry): the fetch handler with every page, loader, endpoint and guard, and
// the URLs each page links: its stylesheets, the island loader, the router or fragment navigator, client pages.
import { siteImage } from './image-size.ts'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { exportedMethods, prerenderedEndpoint } from '../check/endpoint-exports.ts'
import { isEndpointFile } from '../check/route-types.ts'
import { normalizePath } from 'vite'
import { routeError, routeFromFile, segmentParam } from '../server/handler.ts'
import type { ModeTable } from '../server/modes.ts'
import { PAGES, testGlobs, type Folder } from '../server/folders.ts'
import type { Alias } from './aliases.ts'
import { clientPages, componentLoaderOf, pageGraph, type Files } from './graph.ts'
import type { ClarusOptions } from './options.ts'
import { clientUrlFor, here, LOADER_ENTRY, NAV_ENTRY, real, ROUTER_ENTRY, VIEWS_ENTRY } from './shared.ts'
import { componentCss, STYLE_SUFFIX, styleGroups, styleOrder } from './styles.ts'

/** What the server entry is generated from. `urls`: the client build's URLs by entry name or source key; none in dev. */
// An import.meta.glob() of the patterns. Vite's glob skips node_modules and dot folders unless exhaustive (#2087): a
// page folder there gets an exhaustive glob.
const hidden = (pattern: string) => /\/(?:node_modules|\.[^/]+)\//.test(pattern)
function globOf(patterns: string[], options = ''): string {
  const not = patterns.filter((p) => p.startsWith('!'))
  const plain = patterns.filter((p) => !p.startsWith('!') && !hidden(p))
  const deep = patterns.filter((p) => !p.startsWith('!') && hidden(p))
  const one = (ps: string[], o: string) => `import.meta.glob(${JSON.stringify([...ps, ...not])}${o ? `, ${o}` : ''})`
  if (!deep.length) return one(plain, options)
  const exhaustive = options ? options.replace(/ \}$/, ', exhaustive: true }') : '{ exhaustive: true }'
  return plain.length ? `{ ...${one(plain, options)}, ...${one(deep, exhaustive)} }` : one(deep, exhaustive)
}

export type EntryContext = {
  root: string
  files: Files
  aliases: Alias[]
  modes: ModeTable
  extensions: string[]
  options: Pick<ClarusOptions, 'fragments' | 'site' | 'head' | 'api' | 'csrf' | 'classMerge' | 'engines'>
  base: string
  command: 'build' | 'serve'
  urls: Map<string, string> | undefined
  /** Plugins' maker modules (ctx.provide), in setup order. */
  provides?: { point: 'server' | 'request' | 'browser'; owner: string; module: string }[]
  /** Env contract modules (the app's, then each plugin's): checked when the server starts. */
  envs?: { owner: string; module: string }[]
  /** Vite's public folder: site.image's size is read from its file there (#852·4). */
  publicDir?: string | false
}

/**
 * Two page files that are one route (admin.tscl and admin/index.tscl, a page and a Markdown page, [id] and [slug] in one
 * folder, two catch-alls of one folder), or a catch-all that isn't its route's last segment: each problem, on the file
 * it is reported at (`text`: the build's error). Files relative to the root, with forward slashes.
 */
export function routeProblems(pages: string[], folders: Folder[] = PAGES): { file: string; message: string; text: string }[] {
  const out: { file: string; message: string; text: string }[] = []
  const seen = new Map<string, string>()
  for (const file of pages) {
    const route = routeFromFile(`/${file}`, folders)
    const error = routeError(route)
    if (error) {
      out.push({ file, message: error, text: `clarusjs: ${file}: ${error}` })
      continue
    }
    // Parameters by position: /blog/[id] and /blog/[slug] match the same addresses; so do [...a] and [[...b]].
    const shape = route.replace(/\/\[\[?\.\.\.[^/\]]+\]\]?$/, '/*').replace(/\/\[[^/\]]+\](?=\/|$)/g, '/[]')
    const other = seen.get(shape)
    if (other !== undefined) {
      const message = shape.endsWith('/*')
        ? `${other} and ${file} are both catch-alls of ${shape.slice(0, -2) || '/'}: remove one`
        : `${other} and ${file} are both the page ${routeFromFile(`/${other}`, folders)}: rename or remove one`
      out.push({ file, message, text: `clarusjs: ${message}` })
    } else seen.set(shape, file)
  }
  return out
}

/**
 * #1724: a [param] takes a whole segment, so a file or folder name mixing one with other text ([id].task.create.ts,
 * [id]-old.tscl, a dotted naming from another framework) is one literal segment. One warning per file.
 */
export function segmentWarnings(files: string[], folders: Folder[] = PAGES): { file: string; message: string }[] {
  const out: { file: string; message: string }[] = []
  for (const file of files) {
    const parts = file.replace(/\.[^./]+$/, '').split('/')
    const bad = parts.find((s) => /[[\]]/.test(s) && !segmentParam(s))
    if (!bad) continue
    const dots = bad.split(/\.(?![^[]*\])/) // outside brackets
    const fix = dots.length > 1 ? `; for separate segments use folders: ${dots.join('/')}` : ''
    out.push({ file, message: `${bad} is one literal segment of ${routeFromFile(`/${file}`, folders)}, not a param: a [param] must be a whole file or folder name${fix}` })
  }
  return out
}

/** The build's error for the first of routeProblems, or undefined. */
export const routeClash = (pages: string[], folders: Folder[] = PAGES): string | undefined => routeProblems(pages, folders)[0]?.text

/**
 * Two endpoint files of one route in different folders (#1620): a page folder's and an API folder's, or two API
 * folders'. Files from the root, as endpointFiles lists them.
 */
export function endpointClash(endpoints: string[], folders: Folder[]): string | undefined {
  const seen = new Map<string, string>()
  for (const file of endpoints) {
    // Param names don't make routes differ, their kinds do: [id], [...rest] and [[...rest]] are three shapes.
    const shape = routeFromFile(`/${file}`, folders)
      .replace(/\[\[\.\.\.[^/\]]+\]\]/g, '[[...]]')
      .replace(/\[\.\.\.[^/\]]+\]/g, '[...]')
      .replace(/\/\[[^/\].[][^/\]]*\](?=\/|$)/g, '/[]')
    const other = seen.get(shape)
    if (other !== undefined) return `clarusjs: ${other} and ${file} are both the endpoint ${routeFromFile(`/${file}`, folders)}: rename or remove one`
    seen.set(shape, file)
  }
  return undefined
}

/** Throws when two page files are one route (routeClash), or two endpoint files (endpointClash). */
export function checkRouteClash(root: string, files: Files): void {
  const clash = routeClash(files.pages(root).map((f) => relative(root, f).split(sep).join('/')), files.folders) ??
    endpointClash(endpointFiles(root, files.folders).filter((f) => exportedMethods(readFileSync(resolve(root, f), 'utf8'))?.length !== 0), files.folders)
  if (clash) throw new Error(clash)
}

/** Every endpoint file (a .ts in a route folder, not a loader, declaration or + file), from the root, with forward slashes. */
export function endpointFiles(root: string, folders: Folder[] = PAGES): string[] {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  return folders.flatMap((f) => walk(resolve(root, f.dir))).map((f) => relative(root, f).split(sep).join('/')).filter((f) => isEndpointFile(f, folders))
}

/** #1724: the files segmentWarnings reads for endpoints: those exporting a method (or re-exporting), not helpers. */
export const routeEndpointFiles = (root: string, folders: Folder[] = PAGES): string[] =>
  endpointFiles(root, folders).filter((f) => exportedMethods(readFileSync(resolve(root, f), 'utf8'))?.length !== 0)

/** The route folders' .ts files that export no method (helper modules), as /src/… ids. */
function helperModules(root: string, folders: Folder[]): string[] {
  return endpointFiles(root, folders).filter((f) => exportedMethods(readFileSync(resolve(root, f), 'utf8'))?.length === 0).map((f) => `/${f}`).sort()
}

/** The endpoint files that `export const prerender = true` (#872), as /src/… ids: written by the build, not server routes. */
function prerenderedEndpoints(root: string, folders: Folder[]): string[] {
  return endpointFiles(root, folders).filter((f) => prerenderedEndpoint(readFileSync(resolve(root, f), 'utf8'))).map((f) => `/${f}`).sort()
}

/** The server entry's code. */
export function serverEntry({ root, files, aliases, modes, extensions, options, base, command, urls, provides: all = [], envs = [], publicDir }: EntryContext): string {
  const provides = all.filter((p) => p.point !== 'browser')
  const engines = options.engines ?? []
  // an engine's module: from the app root (./src/engines/ejs.ts), absolute (a plugin's file), or a package's
  const engineModule = (m: string) => (m.startsWith('.') ? normalizePath(resolve(root, m)) : isAbsolute(m) ? normalizePath(m) : m)
  checkRouteClash(root, files)
  const folders = files.folders
  const pageDirs = folders.filter((f) => !f.api).map((f) => `/${f.dir}`)
  const dirs = folders.map((f) => `/${f.dir}`)
  const glob = (patterns: string[]) => JSON.stringify(patterns)
  const mg = globOf
  // Dev (#1170): a source URL under Vite's base (the build's URLs carry it already). In dev the base is a path.
  const dev = (url: string) => base.replace(/\/$/, '') + url
  const loaderUrl = urls?.get(LOADER_ENTRY) ?? dev('/cl-loader.js')
  const routerUrl = urls?.get(ROUTER_ENTRY) ?? dev('/cl-router.js')
  const navUrl = urls?.get(NAV_ENTRY) ?? dev('/cl-nav.js')
  // Each page's imported stylesheets: built URLs (by source key), or the source served by Vite in dev.
  const css: Record<string, string[]> = {}
  const graph = pageGraph(root, files, aliases)
  // Each page's component loaders (#97): those of the components it uses, by Vite path.
  const componentLoaders: Record<string, string[]> = {}
  // By real paths, as the compiled component names its loader: a root reached through a symlink or a Windows short name
  const realRoot = real(root)
  for (const [route, { components }] of graph) {
    const loaders = components.map((c) => componentLoaderOf(root, c, files.folders)).filter((f): f is string => !!f && !relative(realRoot, real(f)).startsWith('..'))
    if (loaders.length) componentLoaders[route] = loaders.map((f) => `/${relative(realRoot, real(f)).split(sep).join('/')}`).sort()
  }
  // Dev (#728): each component the page uses that has a <style>, as its own stylesheet, in the order the build's one
  // stylesheet has them (so rules of equal specificity come out the same), after the page's imported sheets.
  // The components the pages use (not every reachable one: walking them all costs most of a rebuild), each with a
  // <style>, in the build's order (styleOrder): as src/ lists them, then the rest (packages) by path.
  const pageOf = new Map(files.pages(root).map((p) => [routeFromFile(`/${relative(root, p).split(sep).join('/')}`, files.folders), p]))
  const key = (f: string) => normalizePath(real(f))
  const used = new Map<string, string>()
  if (!urls) for (const [route, { components }] of graph) for (const f of [...components, pageOf.get(route) ?? '']) if (f && !used.has(key(f))) used.set(key(f), f)
  const order = styleOrder(root, files)
  const styled = [...used.keys()]
    .filter((k) => { try { return componentCss(root, files, used.get(k)!) !== '' } catch { return false } })
    .sort((a, b) => order(used.get(a)!, used.get(b)!))
  for (const [route, { css: sheets, components }] of graph) {
    const own = new Set([...components, pageOf.get(route) ?? ''].map(key))
    const mine = styled.filter((k) => own.has(k)).map((k) => dev(clientUrlFor(root, used.get(k)!).replace(/\?.*$/, '') + STYLE_SUFFIX))
    if (!sheets.length && !mine.length) continue
    css[route] = [...sheets.map((sheet) => {
      const key = relative(root, sheet).split(sep).join('/')
      const url = urls ? urls.get(key) ?? urls.get(real(sheet)) : dev(clientUrlFor(root, sheet).replace(/\?.*$/, ''))
      if (!url) throw new Error(`clarusjs: no built stylesheet for ${key}`)
      return url
    }), ...mine]
  }
  // Built: hashed chunk URLs. Dev: the source, served as JS by Vite.
  const client: Record<string, string> = {}
  for (const [route, file] of clientPages(root, modes, files)) {
    const key = `${relative(root, file).split(sep).join('/')}?render`
    const url = urls ? urls.get(key) ?? urls.get(`${real(file)}?render`) : dev(`${clientUrlFor(root, file).replace(/\?.*$/, '')}?render&import`)
    if (!url) throw new Error(`clarusjs: no client chunk for ${key}`)
    client[route] = url
    // The CSS its render module imports (#905): the shell links it with the page's other sheets.
    const sheets = (urls?.get(`${key}#css`) ?? urls?.get(`${real(file)}?render#css`))?.split('\n') ?? []
    if (sheets.length) css[route] = [...new Set([...(css[route] ?? []), ...sheets])]
  }
  // Built (#824 P1): each page's component stylesheet, last, as dev links its components' own after its sheets (above).
  // Marked data-cl-c by the server (componentCss), so the fragment navigator knows them whatever assetFileNames calls them.
  const componentSheets = new Set<string>()
  if (urls) for (const [route, name] of styleGroups(root, files, graph, clientPages(root, modes, files).keys()).byRoute) {
    const url = urls.get(name)
    if (!url) throw new Error(`clarusjs: no built stylesheet for ${name}`)
    css[route] = [...(css[route] ?? []), url]
    componentSheets.add(url)
  }
  // vite dev (#1655): each request's trace, to the plugin for devtools (dev-server.ts sets the hook, per root).
  const trace = command === 'serve' ? `  trace: __cl_tracer((r) => globalThis.__clTraces?.get(${JSON.stringify(root)})?.(r)),\n` : ''
  // Plugins' maker modules (ctx.provide): imported here only, so they never reach a browser bundle.
  const providers = (point: string) => `[${provides.flatMap((p, i) => (p.point === point ? [`[${JSON.stringify(p.owner)}, __cl_provide${i}]`] : [])).join(', ')}]`
  return provides.map((p, i) => `import __cl_provide${i} from ${JSON.stringify(p.module.replace(/\\/g, '/'))}\n`).join('') +
    envs.map((e, i) => `import * as __cl_env${i} from ${JSON.stringify(e.module.replace(/\\/g, '/'))}\n`).join('') +
    `import { createHandler } from ${JSON.stringify(here('../server/handler'))}\n` +
    (trace && `import { tracer as __cl_tracer } from ${JSON.stringify(here('../server/trace'))}\n`) +
    `import ${JSON.stringify(VIEWS_ENTRY)}\n` +
    `import { render, renderDocument, renderText } from ${JSON.stringify(here('../server/views'))}\n` +
    `export { render, renderDocument, renderText }\n` +
    // The endpoint modules, also for the build's api.openapi option (#1596), which loads defineHandler() modules for their schemas.
    // Vite's glob skips dot folders: .well-known's endpoints (#872) get one of their own, exhaustive only there
    // (exhaustive also searches node_modules).
    `export const __cl_endpoints = { ...${mg(dirs.flatMap((d) => [`${d}/**/*.ts`, `!${d}/**/*.load.ts`, `!${d}/**/*.d.ts`, ...testGlobs(d), `!${d}/**/+*`]))}, ...import.meta.glob(${glob(dirs.flatMap((d) => [`${d}/.well-known/**/*.ts`, `!${d}/**/*.load.ts`, `!${d}/**/*.d.ts`, ...testGlobs(d), `!${d}/**/+*`]))}, { exhaustive: true }) }\n` +
    `export default createHandler(${mg(pageDirs.flatMap((d) => extensions.map((e) => `${d}/**/*${e}`)))}, {\n` +
    `  loaderUrl: ${JSON.stringify(loaderUrl)},\n` +
    `  data: ${mg(pageDirs.map((d) => `${d}/**/*.load.ts`))},\n` +
    // The route folders (#1620): each file's route, guards and folder options.
    `  folders: ${JSON.stringify(folders)},\n` +
    // Component loaders (#97): a .load.ts next to a component outside the route folders, run for the pages that use it.
    `  componentLoaders: ${JSON.stringify(componentLoaders)},\n` +
    // A folder layout's +layout.load.ts too (#472): a glob of its own, since the ! above would drop it.
    `  componentData: { ...${mg(['/src/**/*.load.ts', ...pageDirs.map((d) => `!${d}/**`)])}, ...${mg(pageDirs.map((d) => `${d}/**/+layout.load.ts`))} },\n` +
    // Endpoints: the other .ts files in the route folders, exporting GET, POST, … (see the server reference).
    // .well-known's guards and configs too (#1669 review): its endpoints are found, so its +guard.ts must run.
    `  guards: { ...${mg(dirs.map((d) => `${d}/**/+guard.{ts,js,mts,mjs}`))}, ...import.meta.glob(${glob(dirs.map((d) => `${d}/.well-known/**/+guard.{ts,js,mts,mjs}`))}, { exhaustive: true }) },\n` +
    // Folder around hooks (#2127), as guards are found: pages' and endpoints' folders, .well-known's too.
    `  arounds: { ...${mg(dirs.map((d) => `${d}/**/+around.{ts,js,mts,mjs}`))}, ...import.meta.glob(${glob(dirs.map((d) => `${d}/.well-known/**/+around.{ts,js,mts,mjs}`))}, { exhaustive: true }) },\n` +
    // Folder options for endpoints (#1621), loaded with the server: a route's body limit is known before its body is read.
    `  configs: { ...${mg(dirs.map((d) => `${d}/**/+config.{ts,js,mts,mjs}`), '{ eager: true }')}, ...import.meta.glob(${glob(dirs.map((d) => `${d}/.well-known/**/+config.{ts,js,mts,mjs}`))}, { eager: true, exhaustive: true }) },\n` +
    `  endpoints: __cl_endpoints,\n` +
    // Helper modules (#1595): .ts files there that export no method, read from their source; not server routes.
    `  helpers: ${JSON.stringify(helperModules(root, folders))},\n` +
    `  prerendered: ${JSON.stringify(prerenderedEndpoints(root, folders))},\n` +
    `  modes: ${JSON.stringify(modes)},\n` +
    `  routerUrl: ${JSON.stringify(routerUrl)},\n` +
    `  client: ${JSON.stringify(client)},\n` +
    `  base: ${JSON.stringify(base)},\n` +
    // The api.bodyLimit option (#1619): BODY_LIMIT wins at run time.
    `  bodyLimit: ${JSON.stringify(options.api?.bodyLimit)},\n` +
    `  fragments: ${options.fragments === true},\n` +
    // Each entry chunk's imports (#906, #834 P2), listed in pages and fragments so they download with the island
    (urls ? `  preloads: ${JSON.stringify(Object.fromEntries([...urls].filter(([k]) => k.endsWith('#imports')).map(([k, v]) => [k.slice(0, -8), v.split('\n')])))},\n` : '') +
    // The dev server shows a failing page's error itself; builds and production answer with the 500 page.
    `  dev: ${command === 'serve'},\n` +
    (provides.length ? `  providers: { server: ${providers('server')}, request: ${providers('request')} },\n` : '') +
    (envs.length ? `  env: [${envs.map((e, i) => `[${JSON.stringify(e.owner)}, ${JSON.stringify(e.module)}, __cl_env${i}]`).join(', ')}],\n` : '') +
    trace +
    `  navUrl: ${JSON.stringify(navUrl)},\n` +
    // The build's id (#923): the client entries' URLs carry content hashes that include their imports', so any change
    // in the browser's code changes it.
    `  build: ${JSON.stringify(urls && createHash('sha256').update([...new Set(urls.values())].sort().join()).digest('base64url').slice(0, 12))},\n` +
    `  css: ${JSON.stringify(css)},\n` +
    `  componentCss: ${JSON.stringify([...componentSheets])},\n` +
    // src/head.ts is optional: its transformHead (a function, so not a plugin option) runs on every page's head.
    `  site: ${JSON.stringify(siteImage(options.site, publicDir, base))},\n` +
    `  csrf: ${JSON.stringify(options.csrf)},\n` +
    `  head: { ...${JSON.stringify(options.head ?? {})}, transform: Object.values(import.meta.glob('/src/head.ts', { eager: true }))[0]?.transformHead },\n` +
    // src/server.ts is optional too: its handle() runs once per request, before any page loads (cookies, locals); handleError() hears server errors.
    `  hooks: Object.values(import.meta.glob('/src/server.ts', { eager: true }))[0],\n` +
    `})\n`
}

/**
 * The views module (#2153): the app's class merger, then every view under the page folders registered for
 * render(name, props), with their CSS for renderDocument(). The page server imports it, and so does each of the
 * entries option's files, so a worker renders the same views. @internal
 */
export function viewsEntry({ root, files, extensions, options, base = '/' }: Pick<EntryContext, 'root' | 'files' | 'extensions' | 'options'> & { base?: string }): string {
  // This app's views (#2224): an id from its root (the same across a dev reload, no path in the output), its base for
  // h() outside a request (#2233), its site's URL for renderText()'s links (#2237)
  const meta = JSON.stringify({ id: createHash('sha1').update(root).digest('base64url').slice(0, 10), base, ...(options.site?.url ? { site: options.site.url } : {}) })
  const engines = options.engines ?? []
  const engineModule = (m: string) => (m.startsWith('.') ? normalizePath(resolve(root, m)) : isAbsolute(m) ? normalizePath(m) : m)
  const pageDirs = files.folders.filter((f) => !f.api).map((f) => `/${f.dir}`)
  const mg = globOf
  return (
    // #825 P6: the app's class merger, registered where the compiled components import their server runtime
    (options.classMerge ? `import * as __cl_classMerge from ${JSON.stringify(normalizePath(resolve(root, options.classMerge)))}\nimport { setClassMerge as __cl_setClassMerge } from 'clarusjs/runtime/server'\n` +
      `if (typeof __cl_classMerge.default !== 'function') throw new Error(${JSON.stringify(`clarusjs: classMerge: ${options.classMerge} has no default export (a function (own, passed) => string)`)})\n__cl_setClassMerge(__cl_classMerge.default)\n` : '') +
    `import { engineViews, registerViews, registerViewStyles } from ${JSON.stringify(here('../server/views'))}\n` +
    // Template engines' modules (#2120): imported here only, so they stay in the server
    engines.map((e, i) => `import __cl_engine${i} from ${JSON.stringify(engineModule(e.module))}\n`).join('') +
    // Every view under src/, for render(name, props) in server code. Also exported for apps that import the build.
    // An engine's templates come as text (eager: an include is read while its template renders).
    `registerViews({ ...${mg(['/src/**/*.tscl', ...pageDirs.filter((d) => !d.startsWith('/src/')).map((d) => `${d}/**/*.tscl`), ...extensions.slice(1).flatMap((e) => pageDirs.map((d) => `${d}/**/*${e}`))])}` +
    engines.map((e, i) => `, ...engineViews(${mg(['/src/**/*' + e.extension, ...pageDirs.filter((d) => !d.startsWith('/src/')).map((d) => `${d}/**/*${e.extension}`)], "{ query: '?raw', import: 'default', eager: true }")}, __cl_engine${i})`).join('') + ` }, ${meta})\n` +
    // Each .tscl view's CSS, for renderDocument() (#2120 P2): a module per view, loaded when it's rendered as a document
    `registerViewStyles(${mg(['/src/**/*.tscl', ...pageDirs.filter((d) => !d.startsWith('/src/')).map((d) => `${d}/**/*.tscl`)], "{ query: '?view-css', import: 'default' }")})\n`
  )
}
