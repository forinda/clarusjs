// Plugins' options (ctx.extend) under the app's: lists and maps only, never switches. The app wins; two plugins that
// set the same key differently are an error naming both, so no plugin silently overrides another.
import { COMPONENT_DIRS } from '../compiler/components.ts'
import type { EnvOption } from './env.ts'
import type { ClarusOptions } from './options.ts'

/**
 * What a plugin may add to clarusjs's options: lists and maps, merged under the app's.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#options
 */
export type PluginOptions = {
  components?: { dirs?: string[]; libraries?: NonNullable<ClarusOptions['components']>['libraries'] }
  sources?: ClarusOptions['sources']
  engines?: ClarusOptions['engines']
  lintRules?: ClarusOptions['lintRules']
  layouts?: ClarusOptions['layouts']
  redirects?: ClarusOptions['redirects']
  headers?: Exclude<ClarusOptions['headers'], false>
  csp?: { directives?: Record<string, string[]> }
  head?: { tags?: NonNullable<ClarusOptions['head']>['tags'] }
  env?: EnvOption
  routes?: ClarusOptions['routes']
  /** Server programs beside the page server (#2162: an adapter's own, such as the Cloudflare worker module). */
  entries?: ClarusOptions['entries']
}
export const PLUGIN_OPTIONS = ['components', 'sources', 'engines', 'lintRules', 'layouts', 'redirects', 'headers', 'csp', 'head', 'env', 'routes', 'entries']

type Extension = { owner: string; options: PluginOptions }
const choose = 'Set it in clarusjs() to choose'
const show = (v: unknown) => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v))

/** The app's options with every plugin's added; neither input is changed. */
export function mergeOptions(app: ClarusOptions, extensions: Extension[]): ClarusOptions {
  if (!extensions.length) return app
  const out: ClarusOptions = { ...app }
  // A list keyed by name: the app's entries, then each plugin's; the app's win, two plugins' clash.
  const list = <T>(what: string, own: T[] | undefined, pick: (o: PluginOptions) => T[] | undefined, key: (x: T) => string = String): T[] | undefined => {
    const added = extensions.filter((e) => pick(e.options)?.length)
    if (!added.length) return own
    const result = [...(own ?? [])]
    const by = new Map<string, string>(result.map((x) => [key(x), 'the app']))
    for (const { owner, options } of added) for (const item of pick(options)!) {
      const k = key(item)
      const first = by.get(k)
      if (first === 'the app' || first === owner) continue
      if (first) throw new Error(`clarusjs: ${first} and ${owner} both add ${what} '${k}'. ${choose}`)
      by.set(k, owner)
      result.push(item)
    }
    return result
  }
  // A map: the app's keys win; two plugins with different values clash.
  // `fold`: how keys compare (header names: without case); the first spelling (the app's, else a plugin's) is kept.
  const map = <V>(what: string, own: Record<string, V> | undefined, pick: (o: PluginOptions) => Record<string, V> | undefined, fold = (k: string) => k): Record<string, V> | undefined => {
    const added = extensions.filter((e) => pick(e.options))
    if (!added.length) return own
    const result: Record<string, V> = { ...own }
    const spelled = new Map(Object.keys(own ?? {}).map((k) => [fold(k), k]))
    const set = new Map<string, string>()
    for (const { owner, options } of added) for (const [k, v] of Object.entries(pick(options)!)) {
      const f = fold(k)
      if (set.get(f) === undefined && spelled.has(f)) continue // the app's
      const key = spelled.get(f) ?? k
      const first = set.get(f)
      if (first !== undefined && JSON.stringify(result[key]) !== JSON.stringify(v)) throw new Error(`clarusjs: ${first} and ${owner} both set ${what}['${k}']: ${show(result[key])} and ${show(v)}. ${choose}`)
      set.set(f, owner)
      spelled.set(f, key)
      result[key] = v
    }
    return result
  }
  const libraryName = (l: string | { from: string }) => (typeof l === 'string' ? l : l.from)
  // Folders and variable names: shared by right, so joined without repeats, never a clash.
  const union = (own: string[] | undefined, pick: (o: PluginOptions) => string[] | undefined) =>
    extensions.some((e) => pick(e.options)?.length) ? [...new Set([...(own ?? []), ...extensions.flatMap((e) => pick(e.options) ?? [])])] : own
  const dirs = union(app.components?.dirs ?? (extensions.some((e) => e.options.components?.dirs?.length) ? COMPONENT_DIRS : undefined), (o) => o.components?.dirs)
  const libraries = list('component library', app.components?.libraries, (o) => o.components?.libraries, libraryName)
  if (dirs || libraries) out.components = { ...app.components, ...(dirs && { dirs }), ...(libraries && { libraries }) }
  const sources = list('page source', app.sources, (o) => o.sources, (s) => s.extension)
  if (sources) out.sources = sources
  // One plugin adding an extension twice (#2122 review), in one ctx.extend() call or two: the same engine is one (a
  // setup run again); two modules clash
  const byOwner = new Map<string, Map<string, string>>()
  for (const { owner, options } of extensions) {
    const seen = byOwner.get(owner) ?? new Map<string, string>()
    byOwner.set(owner, seen)
    for (const e of options.engines ?? []) {
      const before = seen.get(e.extension)
      if (before !== undefined && before !== e.module) throw new Error(`clarusjs: ${owner} adds template engine '${e.extension}' twice, with ${before} and ${e.module}: one engine renders an extension`)
      seen.set(e.extension, e.module)
    }
  }
  const engines = list('template engine', app.engines, (o) => o.engines, (e) => e.extension)
  if (engines) out.engines = engines
  const lintRules = list('lint rule', app.lintRules, (o) => o.lintRules, (r) => r.name)
  if (lintRules) out.lintRules = lintRules
  // Layouts and head tags have no name: plugins' are added after the app's, as written.
  const layouts = [...(app.layouts ?? []), ...extensions.flatMap((e) => e.options.layouts ?? [])]
  if (layouts.length) out.layouts = layouts
  const tags = [...(app.head?.tags ?? []), ...extensions.flatMap((e) => e.options.head?.tags ?? [])]
  if (tags.length) out.head = { ...app.head, tags }
  const lists = typeof app.env === 'string' ? undefined : app.env // a contract module is read apart (env contracts)
  const server = union(lists?.server, (o) => o.env?.server)
  const browser = union(lists?.browser, (o) => o.env?.browser)
  if (server || browser) out.env = { ...lists, ...(server && { server }), ...(browser && { browser }) }
  const routes = map('routes', app.routes, (o) => o.routes)
  if (routes) out.routes = routes
  const entries = map('entries', app.entries, (o) => o.entries)
  if (entries) out.entries = entries
  const redirects = map('redirects', app.redirects, (o) => o.redirects)
  if (redirects) out.redirects = redirects
  if (app.headers !== false) {
    const rules: Record<string, Record<string, string>> = { ...app.headers }
    const patterns = new Set(extensions.flatMap((e) => Object.keys(e.options.headers ?? {})))
    for (const pattern of patterns) {
      const merged = map(`headers['${pattern}']`, app.headers?.[pattern], (o) => o.headers?.[pattern], (name) => name.toLowerCase())
      if (merged) rules[pattern] = merged
    }
    if (patterns.size) out.headers = rules
  }
  // A plugin's directives apply only when the app turns CSP on: no plugin switches a policy on.
  if (app.csp) {
    const directives: Record<string, string[]> = { ...app.csp.directives }
    for (const e of extensions) for (const [d, values] of Object.entries(e.options.csp?.directives ?? {})) directives[d] = [...new Set([...(directives[d] ?? []), ...values])]
    out.csp = { ...app.csp, directives }
  }
  return out
}

/** A deep copy, frozen: what config hooks read (functions, such as a page source's toTscl, are kept as they are). */
export function frozenCopy<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy)) as T
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, frozenCopy(v)]))) as T
  }
  return value
}
