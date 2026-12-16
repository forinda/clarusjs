// The server entry (virtual:clarusjs/server-entry): the fetch handler with every page, loader, endpoint and guard, and
// the URLs each page links: its stylesheets, the island loader, the router or fragment navigator, client pages.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { isEndpointFile } from '../check/route-types.ts'
import { normalizePath } from 'vite'
import { routeError, routeFromFile } from '../server/handler.ts'
import type { ModeTable } from '../server/modes.ts'
import type { Alias } from './aliases.ts'
import { clientPages, componentLoaderOf, pageGraph, type Files } from './graph.ts'
import type { ClarusOptions } from './options.ts'
import { clientUrlFor, here, LOADER_ENTRY, NAV_ENTRY, real, ROUTER_ENTRY, STYLES_ENTRY } from './shared.ts'
import { componentCss, STYLE_SUFFIX, styleOrder } from './styles.ts'

/** What the server entry is generated from. `urls`: the client build's URLs by entry name or source key; none in dev. */
export type EntryContext = {
  root: string
  files: Files
  aliases: Alias[]
  modes: ModeTable
  extensions: string[]
  options: Pick<ClarusOptions, 'fragments' | 'site' | 'head' | 'api'>
  base: string
  command: 'build' | 'serve'
  urls: Map<string, string> | undefined
}

/**
 * Two page files that are one route (admin.tscl and admin/index.tscl, a page and a Markdown page, [id] and [slug] in one
 * folder, two catch-alls of one folder), or a catch-all that isn't its route's last segment: each problem, on the file
 * it is reported at (`text`: the build's error). Files relative to the root, with forward slashes.
 */
export function routeProblems(pages: string[]): { file: string; message: string; text: string }[] {
  const out: { file: string; message: string; text: string }[] = []
  const seen = new Map<string, string>()
  for (const file of pages) {
    const route = routeFromFile(`/${file}`)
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
        : `${other} and ${file} are both the page ${routeFromFile(`/${other}`)}: rename or remove one`
      out.push({ file, message, text: `clarusjs: ${message}` })
    } else seen.set(shape, file)
  }
  return out
}

/** The build's error for the first of routeProblems, or undefined. */
export const routeClash = (pages: string[]): string | undefined => routeProblems(pages)[0]?.text

/** Throws when two page files are one route (routeClash). */
export function checkRouteClash(root: string, files: Files): void {
  const clash = routeClash(files.pages(root).map((f) => relative(root, f).split(sep).join('/')))
  if (clash) throw new Error(clash)
}

/** The server entry's code. */
/** src/pages .ts files that export no method (helper modules), as /src/… ids. */
function helperModules(root: string): string[] {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  return walk(resolve(root, 'src/pages')).map((f) => relative(root, f).split(sep).join('/')).filter((f) => isEndpointFile(f) && exportedMethods(readFileSync(resolve(root, f), 'utf8'))?.length === 0).map((f) => `/${f}`).sort()
}

export function serverEntry({ root, files, aliases, modes, extensions, options, base, command, urls }: EntryContext): string {
  checkRouteClash(root, files)
  const glob = (dir: string) => JSON.stringify(extensions.map((e) => `${dir}/**/*${e}`))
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
  for (const [route, { components }] of graph) {
    const loaders = components.map((c) => componentLoaderOf(root, c)).filter((f): f is string => !!f && !relative(root, f).startsWith('..'))
    if (loaders.length) componentLoaders[route] = loaders.map((f) => `/${relative(root, f).split(sep).join('/')}`).sort()
  }
  // Dev (#728): each component the page uses that has a <style>, as its own stylesheet, in the order the build's one
  // stylesheet has them (so rules of equal specificity come out the same), after the page's imported sheets.
  // The components the pages use (not every reachable one: walking them all costs most of a rebuild), each with a
  // <style>, in the build's order (styleOrder): as src/ lists them, then the rest (packages) by path.
  const pageOf = new Map(files.pages(root).map((p) => [routeFromFile(`/${relative(root, p).split(sep).join('/')}`), p]))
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
  // Built: the hashed stylesheet, if any component has styles. Dev: each page links its components' own (above).
  const stylesUrl = urls ? urls.get(STYLES_ENTRY) : undefined
  // Built: hashed chunk URLs. Dev: the source, served as JS by Vite.
  const client: Record<string, string> = {}
  for (const [route, file] of clientPages(root, modes, files)) {
    const key = `${relative(root, file).split(sep).join('/')}?render`
    const url = urls ? urls.get(key) ?? urls.get(`${real(file)}?render`) : dev(`${clientUrlFor(root, file).replace(/\?.*$/, '')}?render&import`)
    if (!url) throw new Error(`clarusjs: no client chunk for ${key}`)
    client[route] = url
  }
  return `import { createHandler } from ${JSON.stringify(here('../server/handler'))}\n` +
    `import { registerViews, render } from ${JSON.stringify(here('../server/views'))}\n` +
    // Every view under src/, for render(name, props) in server code. Also exported for apps that import the build.
    `registerViews(import.meta.glob(${JSON.stringify(['/src/**/*.tscl', ...extensions.slice(1).map((e) => `/src/pages/**/*${e}`)])}))\n` +
    `export { render }\n` +
    // The endpoint modules, also for the build's api.openapi option (#1596), which loads defineHandler() modules for their schemas.
    `export const __cl_endpoints = import.meta.glob(['/src/pages/**/*.ts', '!/src/pages/**/*.load.ts', '!/src/pages/**/*.d.ts', '!/src/pages/**/+*'])\n` +
    `export default createHandler(import.meta.glob(${glob('/src/pages')}), {\n` +
    `  loaderUrl: ${JSON.stringify(loaderUrl)},\n` +
    `  data: import.meta.glob('/src/pages/**/*.load.ts'),\n` +
    // Component loaders (#97): a .load.ts next to a component outside src/pages, run for the pages that use it.
    `  componentLoaders: ${JSON.stringify(componentLoaders)},\n` +
    // A folder layout's +layout.load.ts too (#472): a glob of its own, since the ! above would drop it.
    `  componentData: { ...import.meta.glob(['/src/**/*.load.ts', '!/src/pages/**']), ...import.meta.glob('/src/pages/**/+layout.load.ts') },\n` +
    // Endpoints: the other .ts files under src/pages, exporting GET, POST, … (see the server reference).
    `  guards: import.meta.glob('/src/pages/**/+guard.{ts,js,mts,mjs}'),\n` +
    `  endpoints: __cl_endpoints,\n` +
    // Helper modules (#1595): .ts files there that export no method, read from their source; not server routes.
    `  helpers: ${JSON.stringify(helperModules(root))},\n` +
    `  modes: ${JSON.stringify(modes)},\n` +
    `  routerUrl: ${JSON.stringify(routerUrl)},\n` +
    `  client: ${JSON.stringify(client)},\n` +
    `  base: ${JSON.stringify(base)},\n` +
    // The api.bodyLimit option (#1619): BODY_LIMIT wins at run time.
    `  bodyLimit: ${JSON.stringify(options.api?.bodyLimit)},\n` +
    `  fragments: ${options.fragments === true},\n` +
    // The dev server shows a failing page's error itself; builds and production answer with the 500 page.
    `  dev: ${command === 'serve'},\n` +
    `  navUrl: ${JSON.stringify(navUrl)},\n` +
    // The build's id (#923): the client entries' URLs carry content hashes that include their imports', so any change
    // in the browser's code changes it.
    `  build: ${JSON.stringify(urls && createHash('sha256').update([...new Set(urls.values())].sort().join()).digest('base64url').slice(0, 12))},\n` +
    `  stylesUrl: ${JSON.stringify(stylesUrl)},\n` +
    `  css: ${JSON.stringify(css)},\n` +
    // src/head.ts is optional: its transformHead (a function, so not a plugin option) runs on every page's head.
    `  site: ${JSON.stringify(options.site)},\n` +
    `  head: { ...${JSON.stringify(options.head ?? {})}, transform: Object.values(import.meta.glob('/src/head.ts', { eager: true }))[0]?.transformHead },\n` +
    // src/server.ts is optional too: its handle() runs once per request, before any page loads (cookies, locals); handleError() hears server errors.
    `  hooks: Object.values(import.meta.glob('/src/server.ts', { eager: true }))[0],\n` +
    `})\n`
}
