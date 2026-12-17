// What the dev server tells devtools (#1650): plain functions over the plugin's own data, read by @clarusjs/devtools
// through the plugin's `api.devtools`. Dev only and read-only; every path is from the project root (docs/architecture.md,
// Devtools).
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { exportedMethods } from '../check/endpoint-exports.ts'
import { routeFromFile, routeOrder, routeRegex, segmentParam } from '../server/handler.ts'
import { modeFor, type Mode, type ModeTable } from '../server/modes.ts'
import type { Alias } from './aliases.ts'
import { mayShip, routeParts, type Files } from './graph.ts'
import { endpointFiles } from './server-entry.ts'
import { scopeFor } from './shared.ts'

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
export function devtoolsApi(root: () => string, files: Files, modes: () => ModeTable, aliases: () => Alias[]): DevtoolsApi {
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
    components: () => { const at = root(), inside = insideOf(at); return Object.fromEntries(files.components(at).map((f) => [scopeFor(at, f), posix(relative(at, f))] as const).filter(([, f]) => inside(f))) },
  }
}
