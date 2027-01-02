// Build-time helpers for the Vite plugin: find components, and prerender every route to static HTML.
import { resolveAlias, type Alias } from './aliases.ts'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import type { ComponentNames } from '../compiler/components.ts'
import { kebabOf } from '../compiler/parse.ts'
import { parseFile } from './graph.ts'
import { routeRegex } from '../server/handler.ts'

/** Absolute paths of every component file under `srcDir` (`.tscl`, or any page source extension given). */
export function findClarusFiles(srcDir: string, extensions: string[] = ['.tscl']): string[] {
  let entries: string[]
  try {
    entries = readdirSync(srcDir, { recursive: true }) as string[]
  } catch {
    return []
  }
  return entries.filter((f) => extensions.some((ext) => f.endsWith(ext))).map((f) => resolve(srcDir, f)).sort()
}

/**
 * @internal Vite reads ? and # in a module's path as a query and a hash: a component or page named with one can't be
 * imported, or reached as a page; refused by name (#2018). `files` are under `dir`; only their own part is checked.
 */
export function refuseQueryNames(dir: string, files: string[]): string[] {
  const odd = files.find((f) => /[?#]/.test(f.slice(dir.length)))
  if (odd) throw new Error(`clarusjs: ${odd}: a file name can't hold "?" or "#" (Vite reads them as a query and a hash); rename it`)
  return files
}

/**
 * '/' → 'index.html', '/about/team' → 'about/team/index.html', '/users/a%20b' → 'users/a b/index.html'.
 * Segments are decoded because static hosts look files up by the decoded path. A decoded segment can't add a level:
 * entries() values never contain '/' (and a page file's own name has none).
 */
export function routeToFile(route: string): string {
  const path = route.replace(/^\/+|\/+$/g, '').split('/').map((seg) => {
    try { return decodeURIComponent(seg) } catch { return seg } // '100%' is a name, not an escape
  }).join('/')
  // A client page's data file is written as itself, next to the page's shell.
  if (path === '__data.json' || path.endsWith('/__data.json')) return path
  // A page's fragment, likewise.
  if (path === 'index.frag.html' || path.endsWith('/index.frag.html')) return path
  return path ? `${path}/index.html` : 'index.html'
}

/**
 * Each page's `<path>/index.html` copied to `<path>.html` (not /, not over a file already there), for hosts that serve
 * a folder's index.html at `/path/` and redirect `/path` to it (Netlify, Cloudflare): with `path.html` they serve the
 * canonical `/path` and redirect `/path/` to it (#1026). Doubles the HTML on disk; both hosts upload by content hash.
 * A page named index (/a/index) is not copied when a server route (as its file names it, /a or /[x]) answers its
 * folder: a/index.html would be served at /a/ before the server's function.
 */
export function writeFlatPages(outDir: string, routes: string[], serverRoutes: string[] = [], keep: (file: string) => boolean = () => true): void {
  const served = (path: string) => serverRoutes.some((r) => routeRegex(r).test(path))
  const pages = new Set(routes.map(routeToFile)) // this build's own: /a/index's copy would land on /a's (#1857 review)
  for (const route of routes) {
    const file = routeToFile(route)
    if (!file.endsWith('/index.html')) continue // '/', a data file, a fragment
    const flat = file.slice(0, -'/index.html'.length)
    if (/(^|\/)index$/.test(flat) && served(route.replace(/\/index\/?$/, '') || '/')) continue
    const from = resolve(outDir, file)
    const to = resolve(outDir, `${flat}.html`)
    // One there already stays when `keep` says so (a public file, one a plugin wrote); else it's an earlier build's copy
    // in a kept output folder (build.emptyOutDir: false), refreshed (#1857 review)
    if (existsSync(from) && !pages.has(`${flat}.html`) && !(existsSync(to) && keep(`${flat}.html`))) copyFileSync(from, to)
  }
}

/**
 * Call the built handler for every route (or only `only`) and write the HTML into `outDir`. Any failure fails the
 * build. Runs in a fresh Node process so a rebuilt server bundle is never served from a module cache. Returns the
 * routes rendered and those that read the route manifest (readManifest() from `manifestFile`). `onRoute` hears of
 * each route as it is written (how many so far, of how many), for a build's progress.
 */
export async function prerender(serverEntry: string, outDir: string, manifestFile: string, only?: string[], onRoute?: (done: number, total: number, route: string) => void): Promise<{ routes: string[]; readers: string[]; loaded: string[]; server: { route: string; loader: boolean; cookies?: boolean }[]; pages?: string[] }> {
  const script = `
    import { mkdirSync, writeFileSync, writeSync } from 'node:fs'
    import { dirname, resolve, sep } from 'node:path'
    import { pathToFileURL } from 'node:url'
    const routeToFile = ${routeToFile.toString()}
    const [entry, outDir, only] = process.argv.slice(2)
    const { default: handler } = await import(pathToFileURL(entry).href)
    let routes
    try {
      routes = only ? JSON.parse(only) : await handler.paths()
    } catch (err) {
      process.stderr.write('prerender: ' + (err && err.message || err))
      process.exit(1)
    }
    const readers = []
    const loaded = []
    let written = 0
    const origin = handler.site ? new URL(handler.site).origin : 'http://localhost'
    // The handler shares a client page's load() between its shell and its __data.json only while prerendering.
    globalThis.__clPrerender = true
    for (const route of routes) {
      globalThis.__clManifestRead = false
      globalThis.__clLoaderRan = false
      globalThis.__clAnswered = undefined
      let response
      try {
        // At the site's address (site.url), so an absolute URL a load() makes from url.origin is the site's (#1940)
        response = await handler.fetch(new Request(origin + route))
      } catch (err) {
        process.stderr.write('prerender ' + route + ': ' + (err && err.message || err))
        process.exit(1)
      }
      if (response.status !== 200) {
        // Who answered (a load() returning a Response), and where a redirect sends: the build can't write either.
        const to = response.headers.get('location')
        const status = response.status + (to ? ' → ' + to : '')
        const by = globalThis.__clAnswered
        process.stderr.write('prerender ' + route + ': ' + (by
          ? by[0] + ' answered ' + status + ". A prerendered page can't depend on the request: make the route 'server' (routes: { '" + by[1] + "': 'server' }) or move the check to the client."
          : 'status ' + status))
        process.exit(1)
      }
      // A prerendered endpoint (#872) is written at its own path, as it is: /llms.txt is llms.txt.
      const raw = (handler.prerendered ?? []).includes(route)
      // decoded as a page's path is ('100%' is a name, not an escape); / is index.html
      const rawPath = route === '/' ? 'index.html' : route.slice(1).split('/').map((seg) => { try { return decodeURIComponent(seg) } catch { return seg } }).join('/')
      const file = resolve(outDir, raw ? rawPath : routeToFile(route))
      // Whatever a route decodes to, its page must land inside the output folder.
      if (!file.startsWith(resolve(outDir) + sep)) {
        process.stderr.write('prerender ' + route + ': outside the output folder')
        process.exit(1)
      }
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, raw ? new Uint8Array(await response.arrayBuffer()) : await response.text()) // an endpoint's bytes as they are
      // Progress, then the result, on their own pipe (fd 3): stdout and stderr are the app's, for its logs (#1525).
      writeSync(3, JSON.stringify([++written, routes.length, route]) + '\\n')
      if (globalThis.__clManifestRead) readers.push(route)
      if (globalThis.__clLoaderRan) loaded.push(route)
    }
    const server = []
    for (const route of handler.serverRoutes ?? []) server.push({ route, loader: await handler.hasLoader(route), cookies: await handler.readsCookies?.(route) ?? false })
    // Pages only: a prerendered endpoint's file is no page for the manifest, the link check or the sitemap.
    writeSync(3, JSON.stringify({ routes: routes.filter((r) => !(handler.prerendered ?? []).includes(r)), readers, loaded, server, pages: handler.routes ?? [] }) + '\\n')
  `
  // The script on stdin (#2226): `-e` would add Node's built-in modules (path, fs…) as globals, so a page reading an
  // undeclared one would build and fail as a server route
  const args = ['--input-type=module', '-', serverEntry, outDir, ...(only ? [JSON.stringify(only)] : [])]
  const env = { ...process.env, CLARUS_MANIFEST: manifestFile }
  const child = spawn(process.execPath, args, { env, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })
  child.stdin!.end(script)
  type Result = { routes: string[]; readers: string[]; loaded: string[]; server: { route: string; loader: boolean; cookies?: boolean }[]; pages?: string[] }
  let result: Result | undefined
  let stderr = ''
  let pending = ''
  // What the app logs while rendering passes through: stdout as it comes, stderr with the error or once it succeeds.
  child.stdout!.on('data', (d: Buffer) => process.stdout.write(d))
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d })
  ;(child.stdio[3] as NodeJS.ReadableStream).setEncoding('utf8').on('data', (d: string) => {
    const lines = (pending + d).split('\n')
    pending = lines.pop()!
    for (const l of lines) {
      if (!l) continue
      const line = JSON.parse(l) as [number, number, string] | Result
      if (Array.isArray(line)) onRoute?.(...line)
      else result = line
    }
  })
  const status = await new Promise<number | null>((done, fail) => { child.on('error', fail); child.on('close', done) })
  if (status !== 0 || !result) throw new Error(stderr.trim() || `prerender failed (exit ${status})`)
  if (stderr) process.stderr.write(stderr)
  return result
}

/** The package a file belongs to, from its last node_modules segment (pnpm: node_modules/.pnpm/x@1/node_modules/x/…). @internal */
export function packageOf(file: string): string | undefined {
  return /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(file)?.[1]!.replace(/\\/g, '/')
}

/**
 * Where a package specifier imported by `from` leads, as Node finds it: from the importing file first (a library's own
 * dependencies live in its node_modules), then from the app. Undefined when neither finds it.
 * @internal The build and the plugin's page graph share it.
 */
export function resolvePackage(root: string, from: string, spec: string): string | undefined {
  for (const origin of [from, resolve(root, 'package.json')]) {
    try { return createRequire(origin).resolve(spec) } catch {}
  }
  return undefined
}

/**
 * Component files reachable from `start` through @import lines (and tags `names` imports automatically): relative paths, root-relative ('/src/…') and package
 * specifiers ('@clarusjs/theme-docs/layout.tscl', resolved as Node would from the app). Real paths, so a workspace
 * package linked into node_modules is one file, not two.
 */
export function reachableComponents(root: string, start: string[], read: (file: string) => string, extensions: string[], aliases: Alias[] = [], names?: ComponentNames): string[] {
  const seen = new Set<string>()
  const queue = start.map((f) => realpathSync(f))
  while (queue.length) {
    const file = queue.shift()!
    if (seen.has(file)) continue
    seen.add(file)
    for (const target of importedComponents(root, file, read, extensions, aliases, names)) if (!seen.has(target)) queue.push(target)
  }
  return [...seen]
}

// An import's file: relative, root-relative, a path alias or a package.
export function importFile(root: string, file: string, from: string, aliases: Alias[]): string | undefined {
  const spec = from.replace(/\?.*$/, '')
  try {
    const found = spec.startsWith('.') ? resolve(dirname(file), spec) : spec.startsWith('/') ? resolve(root, spec.slice(1)) : resolveAlias(spec, aliases) ?? resolvePackage(root, file, spec)
    return found ? realpathSync(found) : undefined
  } catch { return undefined } // an unresolvable import is reported when the component compiles
}

// The message for an import nothing matches, the same from the build and from clarusjs check (#2097).
export const unresolvedMessage = (from: string) => `cannot resolve '${from}': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it`

// Vite tries these after a path written without its extension, as a module import may be ('./lib/name', './lib').
const TRY = ['', '.ts', '.js', '.mts', '.mjs', '.tsx', '.jsx', '.json', '/index.ts', '/index.js']

/**
 * #2097: whether an @import of `file` points nowhere, resolved as the build does: a relative or root path, a path alias,
 * one of Vite's own regex aliases (`vite`: its resolve.alias), or a package. A URL or a virtual module (`x:…`) isn't
 * checked. A package counts once its folder is there: its exports may name an import condition only, which require
 * can't resolve and Vite can. Where this can't tell, it says the import resolves (the build still checks it): a
 * package.json "imports" specifier (#name), whose conditions are Vite's to pick, and a package's subpath.
 */
export function unresolvedImport(root: string, file: string, from: string, aliases: Alias[], vite: unknown = []): boolean {
  const spec = from.replace(/\?.*$/, '')
  if (/^[a-z][\w+.-]*:/i.test(spec)) return false
  const aliased = spec.startsWith('.') || spec.startsWith('/') ? undefined : resolveAlias(spec, aliases)
  // An alias to a package name ('source-package' → 'target-package') is a package import.
  if (aliased !== undefined && !isAbsolute(aliased) && !aliased.startsWith('.')) return unresolvedImport(root, file, aliased.replace(/\\/g, '/'), [], vite)
  const path = spec.startsWith('.') ? resolve(dirname(file), spec) : spec.startsWith('/') ? resolve(root, spec.slice(1)) : aliased
  if (path) {
    // A module path written with its output extension ('./config.js' for config.ts), as TypeScript and Vite take it.
    const swapped = /\.[mc]?jsx?$/.test(path) ? ['.ts', '.tsx', '.mts', '.cts'].map((x) => path.replace(/\.[mc]?jsx?$/, x)) : []
    return !TRY.some((x) => existsSync(path + x)) && !swapped.some((p) => existsSync(p))
  }
  if (spec.startsWith('#')) return false
  const list = Array.isArray(vite) ? vite : []
  if (list.some((a: { find?: unknown }) => a?.find instanceof RegExp && a.find.test(spec))) return false
  if (resolvePackage(root, file, spec)) return false
  const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]!
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(resolve(dir, 'node_modules', name, 'package.json'))) return false
    if (dirname(dir) === dir) return true
  }
}

/**
 * #1642: where a page renders the document (`<html>`): its own `<html>`, or a component that renders one (through the
 * components it uses too). An island page there can't work: its `<cl-island>` would wrap
 * `<html>`, which the HTML parser drops.
 */
export function documentIn(root: string, file: string, read: (file: string) => string, aliases: Alias[] = [], names?: ComponentNames): { start: number; via?: { tag: string; file: string } } | undefined {
  const parsedOf = (f: string) => { try { return parseFile(f, read(f), names) } catch { return undefined } } // errors: on compile
  const ownHtml = (nodes: unknown): { start: number } | undefined => {
    if (Array.isArray(nodes)) { for (const n of nodes) { const found = ownHtml(n); if (found) return found } return undefined }
    if (!nodes || typeof nodes !== 'object') return undefined
    const n = nodes as { type?: string; tag?: string; start?: number }
    if (n.type === 'element' && n.tag === 'template') return undefined // inert content (#1664 review)
    if (n.type === 'element' && n.tag === 'html') return { start: n.start ?? 0 }
    for (const v of Object.values(nodes)) if (v && typeof v === 'object') { const found = ownHtml(v); if (found) return found }
    return undefined
  }
  // The components a file uses (under @if and @for too, #1664 review), each with the file it imports
  const top = (f: string) => {
    const parsed = parsedOf(f)
    const out: { start: number; tag: string; file: string }[] = []
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk)
      if (!v || typeof v !== 'object') return
      const n = v as { type?: string; tag?: string; start?: number }
      if (n.type === 'element' && n.tag === 'template') return // inert content, as in ownHtml
      const imp = n.type === 'element' ? parsed!.imports.find((i) => i.name === n.tag) : undefined
      const target = imp && importFile(root, f, imp.from, aliases)
      if (target) out.push({ start: n.start ?? 0, tag: kebabOf(imp.name), file: target })
      for (const x of Object.values(v)) if (x && typeof x === 'object') walk(x)
    }
    if (parsed) walk(parsed.nodes)
    return out
  }
  const seen = new Set<string>()
  const renders = (f: string): boolean => {
    if (seen.has(f)) return false
    seen.add(f)
    return !!ownHtml(parsedOf(f)?.nodes) || top(f).some((c) => renders(c.file))
  }
  const own = ownHtml(parsedOf(file)?.nodes)
  if (own) return own
  const via = top(file).find((c) => renders(c.file))
  return via && { start: via.start, via: { tag: via.tag, file: via.file } }
}

/** The message for documentIn's finding, at the page. */
export const documentIslandMessage = (via: { tag: string; file: string } | undefined, root: string): string =>
  `this page is an island but renders the document (<html>)${via ? `, through <${via.tag}> (${relative(root, via.file).split(sep).join('/')})` : ''}: its <cl-island> can't wrap <html>, so it never attaches. Move its state into a component inside <body> (https://clarusjs.com/guide/layouts#state-in-a-page-that-renders-the-document)`

/** The component files `file` imports (one step of reachableComponents), as real paths. */
export function importedComponents(root: string, file: string, read: (file: string) => string, extensions: string[], aliases: Alias[] = [], names?: ComponentNames): string[] {
  let imports: { from: string }[]
  // With the automatic imports (#458, libraries too): a component used only by its tag is reachable as well.
  try {
    imports = parseFile(file, read(file), names).imports
  } catch { return [] } // compile errors are reported elsewhere
  const out: string[] = []
  for (const { from } of imports) {
    if (!extensions.some((e) => from.replace(/\?.*$/, '').endsWith(e))) continue
    const found = importFile(root, file, from, aliases)
    if (found) out.push(found)
  }
  return out
}
