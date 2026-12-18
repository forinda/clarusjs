// What the dev server tells devtools (#1650): plain functions over the plugin's own data, read by @clarusjs/devtools
// through the plugin's `api.devtools`. Dev only and read-only; every path is from the project root (docs/architecture.md,
// Devtools).
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { routeFromFile, routeOrder, routeRegex, segmentParam } from '../server/handler.ts'
import { modeFor, type Mode, type ModeTable } from '../server/modes.ts'
import type { Alias } from './aliases.ts'
import { islandWhy, mayShip, routeParts, type Files } from './graph.ts'
import type { IslandWhy } from './manifest.ts'
import type { EndpointEntry } from './endpoint-manifest.ts'
import type { TraceRecord } from '../server/trace.ts'
import type { DevtoolsPanel } from '../plugin.ts'
import type { ViteDevServer } from 'vite'
import type { check, Diagnostic } from '../cli/check.ts'
import { endpointFiles } from './server-entry.ts'
import { scopeFor } from './shared.ts'
import type { PluginReport } from './plugin-report.ts'

/** A page or an endpoint, and where each of its parts is. */
export type DevRoute = {
  pattern: string
  kind: 'page' | 'endpoint'
  /** Its file, from the project root, as every path here. */
  file: string
  mode: Mode
  /** Its params' names, in order. */
  params: string[]
  /** Outermost first. */
  layouts: string[]
  /** Outer first. */
  guards: string[]
  /** Its own `.load.ts`, and its layouts' `+layout.load.ts`. */
  loaders: { page?: string; layouts: string[] }
  /** An endpoint's methods. */
  methods?: string[]
  /** The components it may ship as islands. */
  mayShip: string[]
}

/** The plugin's `api.devtools`: what a devtools plugin reads while `vite dev` runs. */
export type DevtoolsApi = {
  /** The script the dev server adds to each page, from the base (a devtools plugin sets it); none: nothing is added. */
  client?: string
  routes(): DevRoute[]
  match(path: string): { pattern: string; kind: DevRoute['kind']; params: Record<string, string> } | null
  /** Each component's scope id (its `cl-c-<id>` class) to its file. */
  components(): Record<string, string>
  /** Concrete paths for a page's pattern (#1653): the pattern when it has no params, else one per `entries()` row. */
  suggest(pattern: string): Promise<string[]>
  /** Why a component is an island (#1654), at file:line:col; null for a static one. */
  why(file: string): IslandWhy | null
  /** `clarusjs check`'s diagnostics for the project, with root paths. */
  diagnostics(): Promise<Diagnostic[]>
  /** The last 200 requests' traces (#1655), oldest first: each step, its time, and who answered. */
  traces(): TraceRecord[]
  /** Each endpoint's methods, params and schemas (#1656), as `api.endpoints()` gives them. */
  endpoints(): Promise<EndpointEntry[]>
  /** Each clarusjs plugin: its adapter, build steps, extended options, provided keys and env states, never a value. */
  plugins(): Promise<PluginReport[]>
  /** Every plugin's devtools panel, with its plugin (ctx.devtools.panel), known once the config has resolved. */
  panels(): (DevtoolsPanel & { owner: string })[]
  /** @internal The dev server's handler hands each request's trace here (#1655). */
  record(trace: TraceRecord): void
}

const posix = (path: string) => path.split(sep).join('/')
const loadOf = (file: string) => file.replace(/(\.[^./]+)?$/, '.load.ts')
// Rule 2: answers name only files under the root, by their real paths (a symlink in the root may lead out of it). A
// component imported from outside it still works; it isn't listed.
const insideOf = (root: string) => {
  const real = (f: string) => { try { return realpathSync(f) } catch { return '' } }
  const top = real(root)
  return (rel: string) => {
    const f = real(resolve(root, rel))
    const up = relative(top, f)
    return !!f && !!top && up !== '..' && !up.startsWith(`..${sep}`) && !isAbsolute(up) // a folder named ..cache is inside
  }
}
// An endpoint's methods; none listed when its exports can't be read (export * from …).
const methodsOf = (methods: string[] | null) => (methods ? { methods } : {})

/** @internal The plugin's `api.devtools`, over its files; `root` is read when called (the root is set in the config hook). */
export function devtoolsApi({ root, files, modes, aliases, server, checkOptions, endpoints: manifest, plugins, panels }: {
  root: () => string
  files: Files
  modes: () => ModeTable
  aliases: () => Alias[]
  server: () => ViteDevServer | undefined
  /** clarusjs check's options from the plugin's own (src/cli/project.ts reads the same from a Vite config). */
  checkOptions: () => Omit<Parameters<typeof check>[0], 'root'>
  /** The plugin's api.endpoints(). */
  endpoints: () => Promise<EndpointEntry[]>
  /** The plugins' report (plugin-report.ts). */
  plugins: () => Promise<PluginReport[]>
  panels: () => (DevtoolsPanel & { owner: string })[]
}): DevtoolsApi {
  // The last requests' traces (#1655), oldest first.
  const traces: TraceRecord[] = []
  const routes = (): DevRoute[] => {
    const at = root()
    const inside = insideOf(at)
    const pages = files.pages(at).map((f) => posix(relative(at, f)))
    // Helpers (no exported method) aren't routes; unknown exports (export *) are kept, as the server keeps them.
    const endpoints = endpointFiles(at, files.folders).filter((f) => exportedMethods(readFileSync(resolve(at, f), 'utf8'))?.length !== 0)
    const parts = routeParts(at, files, endpoints) // pages first, then endpoints, in the same order
    const ships = mayShip(at, files, aliases())
    const exists = (f: string) => existsSync(resolve(at, f))
    return [...pages, ...endpoints].map((file, i): DevRoute => {
      const { route, layouts, guards } = parts[i]!
      const params = route.split('/').flatMap((seg) => segmentParam(seg)?.key ?? [])
      if (i >= pages.length) return { pattern: route, kind: 'endpoint', file, mode: 'server', params, layouts, guards, loaders: { layouts: [] }, ...methodsOf(exportedMethods(readFileSync(resolve(at, file), 'utf8'))), mayShip: [] }
      const page = loadOf(file)
      return { pattern: route, kind: 'page', file, mode: modeFor(route, modes()), params, layouts, guards, loaders: { ...(exists(page) ? { page } : {}), layouts: layouts.map(loadOf).filter(exists) }, mayShip: ships(route).filter(inside) }
    }).sort((a, b) => routeOrder(a.pattern, b.pattern) || (a.kind === b.kind ? 0 : a.kind === 'page' ? -1 : 1))
  }
  return {
    plugins,
    panels,
    traces: () => [...traces],
    endpoints: manifest,
    record(trace) {
      traces.push(trace)
      if (traces.length > 200) traces.shift()
    },
    routes,
    // As the server answers: every page first (a catch-all page takes an endpoint's URL), then the endpoints.
    // As the server: pages first, then endpoints, each the first that matches. A param that can't be decoded ends that
    // phase (a page's falls through to the endpoints; an endpoint's is a 404), and a trailing slash is dropped.
    match(path) {
      const at = path.length > 1 ? path.replace(/\/+$/, '') : path // '//' trims to '', no route
      const all = routes()
      for (const kind of ['page', 'endpoint'] as const) {
        for (const r of all.filter((x) => x.kind === kind)) {
          const m = routeRegex(r.pattern).exec(at)
          if (!m) continue
          try {
            return { pattern: r.pattern, kind, params: Object.fromEntries(r.params.map((k, i) => [k, decodeURIComponent(m[i + 1] ?? '')])) }
          } catch {
            break
          }
        }
      }
      return null
    },
    async suggest(pattern) {
      const route = routes().find((r) => r.pattern === pattern && r.kind === 'page')
      if (!route) return []
      if (!route.params.length) return [pattern]
      const dev = server()
      if (!route.loaders.page || !dev) return []
      const mod = (await dev.ssrLoadModule(resolve(root(), route.loaders.page))) as { entries?: () => Record<string, string>[] | Promise<Record<string, string>[]> }
      const fill = (params: Record<string, string>) => pattern.split('/').map((seg) => {
        const p = segmentParam(seg)
        // A rest param's value is several segments: each is encoded, the slashes kept.
        return p ? String(params[p.key] ?? '').split('/').map(encodeURIComponent).join('/') : seg
      }).join('/')
      return ((await mod.entries?.()) ?? []).map(fill)
    },
    why(file) {
      return (insideOf(root())(file) && islandWhy(root(), files)(file)) || null
    },
    // ponytail: check runs in the dev server's process and blocks it while it runs (a second or two on a mid-size app);
    // a worker if that hurts.
    async diagnostics() {
      const { check } = await import('../cli/check.ts')
      const at = root(), inside = insideOf(at)
      return check({ root: at, ...checkOptions() }).diagnostics
        .map((d) => ({ ...d, file: posix(isAbsolute(d.file) ? relative(at, d.file) : d.file) }))
        .filter((d) => inside(d.file))
    },
    components: () => { const at = root(), inside = insideOf(at); return Object.fromEntries(files.components(at).map((f) => [scopeFor(at, f), posix(relative(at, f))] as const).filter(([, f]) => inside(f))) },
  }
}
