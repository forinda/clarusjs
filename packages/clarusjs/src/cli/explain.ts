// `clarusjs explain [route]`: where each part of a built route runs, in plain words, from dist/clarusjs-manifest.json
// (under the build's own build.outDir, if it sets one: #2079).
// With --flow (#1546): one navigation to the route, step by step (flowTrace, a pure function of the manifest and the
// project's files).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { isPageFile, routeFromFile, routeOrder, routeRegex } from '../server/handler.ts'
import { PAGES, type Folder } from '../server/folders.ts'
import type { Attach, Manifest, RouteInfo } from '../vite/manifest.ts'

export type ExplainResult = { exitCode: 0 | 1; text: string; json: string }

const WHEN: Record<Attach, string> = {
  load: 'on page load',
  idle: 'when the browser is idle',
  visible: 'when scrolled into view',
  interaction: 'on first interaction',
}
const kb = (bytes: number) => (bytes ? `${(bytes / 1024).toFixed(1)} KB` : '0 KB')
const row = (label: string, lines: string[]) => lines.map((l, i) => `  ${(i ? '' : label).padEnd(12)}${l}`)

// own: whether the page has a load() of its own; false when only its layouts' or components' loaders run (#854·6).
// Unknown (the project's files aren't here) reads as its own, as manifests have always meant.
function describe(path: string, r: RouteInfo, endpoint?: string, own = true): string {
  // Layouts and guards (#472), when it has any.
  const parts = [...(r.layouts?.length ? row('Layouts', r.layouts) : []), ...(r.guards?.length ? row('Guards', r.guards) : [])]
  // An endpoint (#854): its handler answers, nothing is rendered and no island runs.
  if (endpoint) return [path, ...row('Endpoint', [endpoint]), ...row('Answered', [`on every request, by its handler (${OUT}/server/index.mjs)`]), ...parts].join('\n')
  if (r.mode === 'server') {
    return [
      path,
      ...row('Rendered', [`on every request, by ${OUT}/server/index.mjs`]),
      ...row('Data', [r.loader === 'request' ? `${own ? 'load()' : "its layouts' or components' load()"} runs on every request${r.cookies ? ', and reads cookies' : ''}` : 'no loader']),
      // The components it may ship (#1649); a manifest from before that says only that it's decided per request.
      ...row('Islands', r.mayShip ? (r.mayShip.length ? r.mayShip.map((f) => `may ship ${f}`) : ['none']) : ['decided per request']),
      ...parts,
    ].join('\n')
  }
  const islands = r.islands.map((i) => `${i.component}${i.count > 1 ? ` ×${i.count}` : ''} (${kb(i.gzip)}, ${WHEN[i.attach]})${i.why ? `: island because of ${i.why.detail} at ${i.why.at}` : ''}`)
  return [
    path,
    ...row('Rendered', [r.mode === 'client' ? `in the browser, by the router (shell: ${OUT}/client/${r.html})` : `at build time, to ${OUT}/client/${r.html}`]),
    ...row('Data', [r.loader === 'build' ? (r.mode === 'client' ? 'load() ran once, at build time; fetched as __data.json' : 'load() ran once, at build time') : 'no loader']),
    ...row('Islands', islands.length ? islands : ['none']),
    ...row('JavaScript', [r.js.files.length ? `${kb(r.js.initialGzip)} on page load, ${kb(r.js.gzip)} in all (gzip, ${r.js.files.length} files)` : 'none']),
    ...row('CSS', [r.css.length ? r.css.join(', ') : 'none']),
    ...parts,
  ].join('\n')
}

function table(routes: Record<string, RouteInfo>): string {
  const width = Math.max(5, ...Object.keys(routes).map((r) => r.length)) + 2
  const line = (cells: string[]) => cells[0]!.padEnd(width) + cells[1]!.padEnd(9) + cells[2]!.padEnd(12) + cells[3]
  return [
    line(['Route', 'Islands', 'JS on load', 'JS in all']),
    ...Object.entries(routes).map(([path, r]) => r.mode === 'server'
      ? line([path, '-', 'per request', ''])
      : line([path, String(r.islands.reduce((n, i) => n + i.count, 0)), kb(r.js.initialGzip), kb(r.js.gzip)])),
  ].join('\n')
}

/** A navigation: a full page load, a fragment swap, Back/Forward, a client route's, or a request (fetch()) to the path. */
export type Flow = 'full' | 'fragment' | 'back' | 'client' | 'endpoint'
export const FLOWS: Flow[] = ['full', 'fragment', 'back', 'client', 'endpoint']
/** One step of a navigation: where it runs, what it is, its file, and whether the navigation went on past it. */
export type FlowStep = {
  where: 'browser' | 'host' | 'server'
  kind: 'hook' | 'handle' | 'guard' | 'load' | 'layout-load' | 'render' | 'swap' | 'attach' | 'file' | 'endpoint'
  file: string
  outcome: 'continued' | 'answered' | 'redirected' | 'cancelled' | 'skipped'
  /** Why a step was skipped, when the trace knows (`not a client route: full page load`). */
  note?: string
}
export type FlowTrace = { route: string; flow: Flow; steps: FlowStep[] }
/** What explain reads from the project besides the manifest: the route folders' files (root-relative), handle() in src/server.ts, and a file test. `folders`: the route folders (#1620), default src/pages. */
export type ProjectFiles = { pages: string[]; handle: boolean; exists(file: string): boolean; folders?: Folder[] }

const FLOW_TITLE: Record<Flow, string> = { full: 'full load', fragment: 'fragment navigation', back: 'Back or Forward', client: 'client navigation', endpoint: 'request' }

/**
 * The manifest entry for `path`, as the server picks it: its own entry (a prerendered page), else pages then endpoints,
 * each in the server's route order (routeOrder). `file`: its source in src/pages, when the project has it.
 */
function lookup(manifest: Manifest, path: string, project?: ProjectFiles): { key: string; file?: string; endpoint: boolean } | undefined {
  const sorted = (files: string[]) => files.map((file) => ({ file, route: routeFromFile(`/${file}`, project?.folders) })).sort((a, b) => routeOrder(a.route, b.route))
  const sources = (project?.pages ?? []).filter((f) => isPageFile(`/${f}`) && !/\.(load|d)\.ts$/.test(f))
  // Endpoints are the .ts files that export a handler; pages the .tscl files and the build's other page files (a .json
  // beside an endpoint is neither, #1590 review), matched first. See projectFiles.
  const endpoints = sorted(sources.filter((f) => f.endsWith('.ts')))
  const pages = sorted(sources.filter((f) => !f.endsWith('.ts')))
  const hit = <T extends { route: string }>(list: T[]) => list.find((x) => routeRegex(x.route).test(path))
  const page = hit(pages)
  const endpoint = !page && hit(endpoints)
  const source = page || endpoint || undefined
  // Own keys only: `explain constructor` is no route (#2027)
  if (Object.hasOwn(manifest.routes, path)) return { key: path, file: source?.file, endpoint: !!endpoint }
  if (source && Object.hasOwn(manifest.routes, source.route)) return { key: source.route, file: source.file, endpoint: !!endpoint }
  // Without the sources: the manifest's patterns in the server's order.
  const key = Object.keys(manifest.routes).filter((r) => r.includes('[')).sort(routeOrder).find((r) => routeRegex(r).test(path))
  return key ? { key, endpoint: false } : undefined
}

/** One navigation of kind `flow` to `path`, step by step, as the built site runs it. Undefined: no route there. */
export function flowTrace(manifest: Manifest, path: string, flow: Flow, project: ProjectFiles): FlowTrace | undefined {
  const found = lookup(manifest, path, project)
  if (!found) return undefined
  const { key, endpoint } = found
  const r = manifest.routes[key]!
  const file = found.file ?? key
  const steps: FlowStep[] = []
  const step = (where: FlowStep['where'], kind: FlowStep['kind'], file: string, outcome: FlowStep['outcome'] = 'continued', note?: string) => steps.push({ where, kind, file, outcome, ...(note && { note }) })
  const loadOf = (f: string) => f.replace(/\.[^./]+$/, '.load.ts')
  const dir = (r.html ?? '').replace(/index\.html$/, '') // a built page's folder in dist/client
  const hook = (name: string) => step('browser', 'hook', `${name}()`)
  // A request the server answers: handle(), the folders' guards outer first, then the endpoint, or load(), the layouts'
  // loads and the render (layouts outermost first). For a fragment the browser's swap answers.
  const server = (fragment: boolean) => {
    if (project.handle) step('server', 'handle', 'src/server.ts')
    for (const guard of r.guards ?? []) step('server', 'guard', guard)
    if (endpoint) return step('server', 'endpoint', file, 'answered')
    // The page's own load(), when it has one: a route's loader can be only its layouts' (#854·6)
    if (r.loader && (!found.file || project.exists(loadOf(file)))) step('server', 'load', loadOf(file))
    for (const layout of r.layouts ?? []) if (project.exists(loadOf(layout))) step('server', 'layout-load', loadOf(layout))
    for (const layout of r.layouts ?? []) step('server', 'render', layout)
    step('server', 'render', file, fragment ? 'continued' : 'answered')
  }
  const attach = () => { for (const island of r.islands) step('browser', 'attach', island.src) }
  // The router: the page's data (a file, built once), then it renders the page and its layouts in the browser.
  // Under a guard (#1545), the data is the server's answer, per request: handle(), the guards, then load().
  const routed = (navigated: boolean) => {
    if (r.guards?.length) {
      if (project.handle) step('server', 'handle', 'src/server.ts')
      for (const guard of r.guards) step('server', 'guard', guard)
      // The data's own entry (a server route's) says whether a load() runs: a .load.ts may export entries() only.
      if (manifest.routes[`${key.replace(/\/$/, '')}/__data.json`]?.loader) step('server', 'load', loadOf(file))
    } else step('host', 'file', `${OUT}/client/${dir}__data.json`)
    for (const layout of r.layouts ?? []) step('browser', 'render', layout)
    step('browser', 'render', file)
    if (navigated) hook('beforeSwap')
    step('browser', 'swap', file, 'answered')
    attach()
    if (navigated) hook('afterSwap')
  }
  // A document load: the host's file (static, a client route's shell) or the server's answer. A request (fetch()) gets
  // the same answer, without the browser's part.
  const full = (request = false) => {
    if (r.mode === 'server') return server(false)
    if (project.handle) step('server', 'handle', 'src/server.ts', 'skipped') // the host serves files without the server
    if (r.mode === 'client' && !request) {
      step('host', 'file', `${OUT}/client/${r.html}`)
      return routed(false)
    }
    step('host', 'file', `${OUT}/client/${r.html}`, 'answered')
    if (!request) attach()
  }
  // Fragments: static pages have their fragment file; a server page renders one when the site has fragments on.
  const fragments = Object.values(manifest.routes).some((x) => x.mode === 'static' && project.exists(`${OUT}/client/${(x.html ?? '').replace(/index\.html$/, '')}index.frag.html`))
  const fragment = () => {
    hook('beforeNavigate')
    const frag = r.mode === 'static' ? `${OUT}/client/${dir}index.frag.html` : `${path.replace(/\/+$/, '')}/index.frag.html`
    if (r.mode === 'static' && project.exists(frag)) {
      step('host', 'file', frag)
      hook('beforeSwap')
      step('browser', 'swap', frag, 'answered')
      attach()
      return hook('afterSwap')
    }
    if (r.mode === 'server' && !endpoint && fragments) {
      server(true)
      hook('beforeSwap')
      step('browser', 'swap', file, 'answered')
      return hook('afterSwap')
    }
    // No fragment to swap in (a client route, an endpoint, fragments off): the page loads normally.
    const why = r.mode === 'client' ? 'a client route' : endpoint ? 'an endpoint' : r.mode === 'static' ? 'no fragment file' : 'fragments are off'
    step('browser', 'swap', frag, 'skipped', `${why}: full page load`)
    full()
  }
  // The router takes over navigations to client routes only (from a client route's page); others load normally.
  const client = () => {
    hook('beforeNavigate')
    if (r.mode === 'client') return routed(true)
    step('browser', 'swap', file, 'skipped', `not a client route: full page load`)
    full()
  }
  if (flow === 'full') full()
  else if (flow === 'endpoint') full(true)
  else if (flow === 'fragment') fragment()
  // Back and Forward: taken over by the navigator of the page they go to, the router's or the fragments'.
  // ponytail: assumes the page being left has that navigator (a static page going Back to a client route loads it normally).
  else if (flow === 'client' || r.mode === 'client') client()
  else fragment()
  return { route: key, flow, steps }
}

function describeFlow(path: string, key: string, t: FlowTrace): string {
  const width = Math.max(...t.steps.map((s) => s.file.length)) + 2
  return [
    `${key === path ? key : `${key} (for ${path})`}, ${FLOW_TITLE[t.flow]}`,
    ...t.steps.map((s) => `  ${s.where.padEnd(9)}${s.kind.padEnd(13)}${s.file.padEnd(width)}${s.outcome}${s.note ? ` (${s.note})` : ''}`),
  ].join('\n')
}

// Whether a module exports a handler at run time, as the server checks. One that doesn't parse is left an endpoint.
const answers = (src: string): boolean => exportedMethods(src)?.length !== 0

/** The project's route folders' files and handle(), for flowTrace. */
function projectFiles(root: string, folders: Folder[] = PAGES): ProjectFiles {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  let server = ''
  try { server = readFileSync(resolve(root, 'src/server.ts'), 'utf8') } catch {}
  const text = (file: string) => { try { return readFileSync(resolve(root, file), 'utf8') } catch { return '' } }
  // The build's page files: its server entry names each configured page source by its file ("/src/pages/x.md"), so a
  // .md with no markdown() source (data) isn't one. explain doesn't load the Vite config itself.
  const entry = text(`${OUT}/server/index.mjs`)
  return {
    // A .ts exporting no handler is a helper, not an endpoint (the server answers 404 there), read from its source.
    // ponytail: handlers only re-exported (export * from) aren't seen.
    // An API folder holds endpoints only (#1620): a .tscl there is a helper component.
    pages: folders.flatMap((f) => walk(resolve(root, f.dir)).map((file) => [relative(root, file).split(sep).join('/'), f.api] as const))
      .filter(([f, api]) => (f.endsWith('.ts') ? answers(text(f)) : !api && (f.endsWith('.tscl') || entry.includes(`"/${f}"`))))
      .map(([f]) => f),
    handle: /\bexport\s+(?:(?:const|let|var)\s+handle\b|(?:async\s+)?function\s*\*?\s*handle\b|\{[^}]*\bhandle\b[^}]*\})/.test(server),
    exists: (file) => existsSync(resolve(root, file)),
    folders,
  }
}

// The build's output folder, as the project names it (#2079): read by explain() and every text it writes. ponytail: module
// state, set by each explain() (a CLI command, one at a time); flowTrace() and the texts read it. Upgrade: pass it down.
let OUT = 'dist'

export function explain(options: { root: string; route?: string; flow?: Flow; folders?: Folder[]; outDir?: string }): ExplainResult {
  // Written as the project would: relative to it when inside it (dist-clarus), else absolute
  const at = resolve(options.root, options.outDir ?? 'dist'), rel = relative(resolve(options.root), at)
  OUT = (rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : at).split(sep).join('/')
  let manifest: Manifest
  try {
    manifest = JSON.parse(readFileSync(resolve(options.root, OUT, 'clarusjs-manifest.json'), 'utf8')) as Manifest
  } catch {
    return { exitCode: 1, text: `No ${OUT}/clarusjs-manifest.json: run vite build first, then explain the built site.`, json: '{}' }
  }
  if (options.flow !== undefined && !FLOWS.includes(options.flow)) return { exitCode: 1, text: `Unknown flow ${options.flow}: use ${FLOWS.slice(0, -1).join(', ')} or ${FLOWS.at(-1)}`, json: '{}' }
  if (options.route === undefined) {
    if (options.flow) return { exitCode: 1, text: '--flow traces one route: name it, such as clarusjs explain /guide --flow full', json: '{}' }
    return { exitCode: 0, text: table(manifest.routes), json: JSON.stringify(manifest.routes, null, 2) }
  }
  // The path alone: a query or #hash doesn't choose the route.
  const path = `/${options.route.replace(/[?#].*$/, '').replace(/^\/+/, '')}`.replace(/(.)\/+$/, '$1') // guide/intro is /guide/intro (#2027)
  const project = projectFiles(options.root, options.folders)
  const found = lookup(manifest, path, project)
  const key = found?.key
  const route = key && manifest.routes[key]
  if (!route) return { exitCode: 1, text: `No route ${path}. Routes: ${Object.keys(manifest.routes).join(', ')}`, json: '{}' }
  if (options.flow) {
    const trace = flowTrace(manifest, path, options.flow, project)!
    return { exitCode: 0, text: describeFlow(path, key, trace), json: JSON.stringify(trace, null, 2) }
  }
  const endpoint = found.endpoint ? found.file : undefined
  const own = !found.file || project.exists(found.file.replace(/\.[^./]+$/, '.load.ts'))
  return { exitCode: 0, text: describe(key === path ? path : `${key} (for ${path})`, route, endpoint, own), json: JSON.stringify({ route: key, ...route, ...(endpoint && { endpoint }) }, null, 2) }
}
