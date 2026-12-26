// clarusjs plugins (experimental): an ordinary Vite plugin with a `clarusjs` key. The `clarusjs()` plugin runs each
// one's setup in its `config` hook, in vite.config order; what setup registers is kept on the plugin's state.
// Node only: plugins run at build and dev time, never in a browser.
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'
import { segmentParam } from './server/handler.ts'
import type { ParsedRule } from './vite/headers.ts'
import { PLUGIN_OPTIONS, type PluginOptions } from './vite/merge-options.ts'
import type { ClarusOptions } from './vite/options.ts'

export type { PluginOptions }

/**
 * One segment of a route as its file names it: `[id]` is a param, `[...rest]` rest 1, `[[...rest]]` rest 2.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#parseroute
 */
export type RouteSegment = { text: string; param?: { key: string; rest: 0 | 1 | 2 } }
/**
 * A route as its file names it (`/docs/[...slug]`), segment by segment.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#parseroute
 */
export type AdapterRoute = { path: string; segments: RouteSegment[] }

/**
 * What a build hook gets: the built site, its server bundle and routes, and helpers that keep it off clarusjs
 * internals.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#adapters
 */
export interface SiteBuild {
  /** The project root (Vite's `root`). */
  root: string
  /** The static site as it ships (dist/client). */
  client: string
  /** The server bundle: its folder and its entry, whose default export is `{ fetch, isServerPath }`. */
  server: { dir: string; entry: string }
  /** Routes rendered per request. Empty when every route is a file. */
  serverRoutes: AdapterRoute[]
  /** The path pages live under, with its slashes: `/`, or `/docs/`. An absolute base (https://cdn.example/docs/) moves only the assets: `/`. */
  base: string
  /** Fragment navigation is on: each page has `<path>/index.frag.html`, which the server routes answer too. */
  fragments: boolean
  /**
   * Write a file under `client` (folders made as needed). In the package step, only an adapter's `hostFiles`. A
   * `<path>/index.html` written in the pages step is a page: links to it pass the check and the sitemap lists it.
   */
  writeFile(path: string, text: string): void
  /**
   * Each page's `<path>/index.html` copied to `<path>.html`, for hosts that serve `/path` from it without a redirect.
   * Since 0.42 every build makes them after the pages step's last hook, so this does nothing more: a plugin that adds
   * pages writes them in the pages step (then they are pages, copied with the rest). Kept for plugins that also support
   * older versions.
   */
  writeFlatPages(): void
  /** The site's `_headers` rules (from the `headers` option and public/_headers). Final in the package step only. */
  readHeaders(): ParsedRule[]
  /** JavaScript defining `withHeaders(response, path)`, applying `_headers` (hosts that apply it to static files only). Package step only. */
  headersCode(): string
}

/**
 * A deployment target: its `pages` and `package` hooks join the build pipeline (see `BuildStep`) where the adapter
 * registers, in `plugins` order.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#adapters
 */
export interface Adapter {
  /** Its package path (`@clarusjs/deploy/netlify`): unique by npm, shown in errors. */
  id: string
  /** The host runs the server with nothing installed: bundle every dependency into it. */
  ssrNoExternal?: boolean
  /** Files in `client` the package step may write, for the host (`_worker.js/`, a folder; `_routes.json`). Secret-checked. */
  hostFiles?: string[]
  pages?: BuildHook
  package?: BuildHook
}

/**
 * A step of `vite build` plugins join: `pages` (site files, before the CSP, headers, secret check and
 * precompression), then `package` (host output; dist/client is then sealed but for `hostFiles`).
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#the-build-pipeline
 */
export type BuildStep = 'pages' | 'package'
/**
 * A build hook: one step of the pipeline (see `BuildStep`), may be async.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#the-build-pipeline
 */
export type BuildHook = (build: SiteBuild) => void | Promise<void>

/**
 * What a plugin's `setup` gets.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#the-context
 */
export interface PluginContext {
  root: string
  command: 'build' | 'serve'
  mode: string
  /** Register a deployment adapter. One per build. */
  adapter(adapter: Adapter): void
  /** Run `hook` in a step of the build pipeline (see `BuildStep`). The package step may not change `client`. */
  hook(step: BuildStep, hook: BuildHook): void
  /** Read the options once every plugin has set up: the app's with every plugin's added (frozen). Dev and build. */
  hook(step: 'config', hook: (options: Readonly<ClarusOptions>) => void | Promise<void>): void
  /** Add to clarusjs's options: lists and maps only, merged under the app's (the app wins; two plugins that differ are an error). */
  extend(options: PluginOptions): void
  /**
   * Give the app values it reads anywhere on the server: a maker module (a package path, an absolute file or a file
   * URL) whose default export maps each key to its maker. `server`: `app.<key>`, made once; `request`:
   * `useLocals().<key>`, made per request; `browser`: `app.<key>` from `clarusjs/runtime`, made in the browser (its
   * makers get the `VITE_` variables). Each is made on first read.
   */
  provide: { server(module: string | URL): void; request(module: string | URL): void; browser(module: string | URL): void }
  /** Register an env contract module (`defineEnv()` from `clarusjs/env`, its default export or `env`): checked at build, in dev and when the server starts. */
  env(module: string | URL): void
  /** Devtools while `vite dev` runs: `panel()` adds the plugin's own page (one it serves) to them. */
  devtools: { panel(panel: DevtoolsPanel): void }
}

/**
 * A plugin's devtools panel: a page the plugin serves on the dev server (its own middleware), shown in an iframe. With
 * Vite DevTools it is a dock entry; without, it opens from the plugin's card in the clarusjs devtools' Plugins tab.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#devtools-panels
 */
export interface DevtoolsPanel {
  /** Unique across plugins: letters, digits, `-` and `_`. */
  id: string
  title: string
  /** An Iconify name (`ph:database`) or an image URL, for the Vite DevTools dock. */
  icon?: string
  /** A path on the dev server, starting with `/` (`/__db/`). */
  url: string
}

/**
 * A Vite plugin with a `clarusjs` key.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins
 */
export type ClarusPlugin = Plugin & { clarusjs: { setup(ctx: PluginContext): void | Promise<void> } }

/**
 * A clarusjs plugin: returned as is, typed. A plain Vite plugin object with a `clarusjs` key works the same.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#defineplugin
 * @example
 * ```ts
 * import { definePlugin } from 'clarusjs/plugin'
 * export default () => definePlugin({ name: 'my-plugin', clarusjs: { setup(ctx) { ctx.hook('pages', (build) => build.writeFile('hello.txt', 'hi')) } } })
 * ```
 */
export function definePlugin<T extends ClarusPlugin>(plugin: T): T {
  return plugin
}

/**
 * A route as its file names it, parsed.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#parseroute
 * @example
 * ```ts
 * parseRoute('/docs/[...slug]').segments[2] // { text: '[...slug]', param: { key: 'slug', rest: 1 } }
 * ```
 */
export function parseRoute(path: string): AdapterRoute {
  return { path, segments: path.split('/').map((text) => {
    const param = segmentParam(text)
    return param ? { text, param: { key: param.key, rest: param.rest as 0 | 1 | 2 } } : { text }
  }) }
}

/** @internal A registered hook, with who registered it (errors name them) and the host files it may write. */
export type RegisteredHook = { step: BuildStep; owner: string; run: BuildHook; hostFiles: string[] }
/** @internal A config hook, with its plugin. */
export type ConfigHook = { owner: string; run: (options: Readonly<ClarusOptions>) => void | Promise<void> }
// A registered module's path as the file system names it (symlinks and Windows short names resolved), so the server
// entry and the app's own imports of it resolve to one module, not two; a package name or a missing file as given.
// A registered module by its real path (Windows' 8.3 short names, symlinks), so it is one module with the app's import of
// it. Named without its extension, it is the file Vite loads (its resolve.extensions order), so plugins.d.ts can name
// a .mjs one by its extension (TypeScript finds .d.mts types only that way).
const modulePath = (module: string | URL) => {
  const file = module instanceof URL ? fileURLToPath(module) : module
  for (const ext of ['', '.mjs', '.js', '.mts', '.ts']) { try { return realpathSync.native(file + ext) } catch {} }
  try { return join(realpathSync.native(dirname(file)), basename(file)) } catch { return file } // not there yet: its folder
}

/** @internal What the plugins' setup registered. */
export type PluginState = { adapter?: Adapter; hooks?: RegisteredHook[]; config?: ConfigHook[]; extensions?: { owner: string; options: PluginOptions }[]; provides?: { point: 'server' | 'request' | 'browser'; owner: string; module: string }[]; envs?: { owner: string; module: string }[]; panels?: (DevtoolsPanel & { owner: string })[]; plugins?: string[]; adapterOwner?: string }

/** @internal Run each clarusjs plugin's setup, in order (arrays flattened, promises awaited). */
export async function setupPlugins(plugins: unknown, ctx: Omit<PluginContext, 'adapter' | 'hook' | 'extend' | 'provide' | 'env' | 'devtools'>, state: PluginState, config: object = {}, viteEnv?: object): Promise<void> {
  const flat = async (p: unknown): Promise<unknown[]> => {
    const v = await p
    return Array.isArray(v) ? (await Promise.all(v.map(flat))).flat() : [v]
  }
  type VitePlugin = Partial<ClarusPlugin> & { enforce?: 'pre' | 'post'; apply?: string | ((config: object, env: object) => boolean) }
  // Vite's order: apply filters, then enforce pre, normal, post (stable within each), as its own hooks run.
  // apply() gets the config env Vite gives its own filter (isPreview, isSsrBuild too) when there is one.
  const env = viteEnv ?? { command: ctx.command, mode: ctx.mode }
  const applies = (p: VitePlugin) => !p.apply || (typeof p.apply === 'function' ? p.apply(config, env) : p.apply === ctx.command)
  const all = (await flat(plugins)).filter((p): p is VitePlugin => !!p && typeof p === 'object' && applies(p as VitePlugin))
  const rank = (p: VitePlugin) => (p.enforce === 'pre' ? 0 : p.enforce === 'post' ? 2 : 1)
  const hooks = (state.hooks ??= [])
  for (const plugin of all.sort((a, b) => rank(a) - rank(b))) {
    const setup = plugin.clarusjs?.setup
    if (!setup) continue
    const name = plugin.name ?? 'a plugin'
    ;(state.plugins ??= []).push(name)
    let open = true
    const live = (what: string) => {
      if (!open) throw new Error(`clarusjs: ${name}: ${what}() after setup finished: call it in setup`)
    }
    await setup({ ...ctx,
      adapter(adapter) {
        live('adapter')
        if (state.adapter) throw new Error(`clarusjs: two deployment adapters, ${state.adapter.id} and ${adapter.id}: keep one`)
        state.adapter = adapter
        state.adapterOwner = name
        for (const step of STEPS) {
          const run = adapter[step]
          if (run) hooks.push({ step, owner: adapter.id, run, hostFiles: step === 'package' ? adapter.hostFiles ?? [] : [] })
        }
      },
      hook(step: BuildStep | 'config', run: BuildHook | ConfigHook['run']) {
        live('hook')
        if (step === 'config') { (state.config ??= []).push({ owner: name, run: run as ConfigHook['run'] }); return }
        if (!STEPS.includes(step)) throw new Error(`clarusjs: ${name}: unknown step '${step}': use 'config', 'pages' or 'package'`)
        hooks.push({ step, owner: name, run: run as BuildHook, hostFiles: [] })
      },
      extend(options) {
        live('extend')
        const bad = Object.keys(options).find((k) => !PLUGIN_OPTIONS.includes(k))
        if (bad) throw new Error(`clarusjs: ${name}: extend() can't set ${bad}: plugins add to ${PLUGIN_OPTIONS.join(', ')}`)
        ;(state.extensions ??= []).push({ owner: name, options })
      },
      provide: Object.fromEntries((['server', 'request', 'browser'] as const).map((point) => [point, (module: string | URL) => {
        live('provide')
        ;(state.provides ??= []).push({ point, owner: name, module: modulePath(module) })
      }])) as PluginContext['provide'],
      env(module) {
        live('env')
        ;(state.envs ??= []).push({ owner: name, module: modulePath(module) })
      },
      devtools: {
        panel({ id, title, icon, url }) {
          live('devtools.panel')
          if (!/^[\w-]+$/.test(id)) throw new Error(`clarusjs: ${name}: devtools.panel() id '${id}': use letters, digits, - and _`)
          // Its own page on the dev server: never another origin (// and /\ are one to a browser, which also drops tabs and
          // line breaks from URLs), nor a scheme the iframe would run.
          if (!/^\/(?![/\\])/.test(url) || /[\u0000-\u001f\u007f]/.test(url)) throw new Error(`clarusjs: ${name}: devtools.panel() url '${url}' must be a path on the dev server, starting with /`)
          const first = state.panels?.find((p) => p.id === id)
          if (first) throw new Error(`clarusjs: ${first.owner} and ${name} both add the devtools panel '${id}'`)
          ;(state.panels ??= []).push({ owner: name, id, title, ...(icon ? { icon } : {}), url })
        },
      },
    })
    open = false
  }
}
const STEPS: readonly BuildStep[] = ['pages', 'package']

/**
 * @internal The deprecated `adapter: 'netlify'` option: the same adapter, from @clarusjs/deploy as the app installed
 * it. ponytail: goes when the option does (1.0); `clarusjs migrate` doesn't rewrite vite.config, the warning says how.
 */
export async function legacyAdapter(name: string, ctx: Omit<PluginContext, 'adapter' | 'hook' | 'extend' | 'provide' | 'env' | 'devtools'>, state: PluginState, warn: (message: string) => void): Promise<void> {
  const id = `@clarusjs/deploy/${name}`
  let file: string
  try {
    file = createRequire(resolve(ctx.root, 'package.json')).resolve(id)
  } catch {
    throw new Error(`clarusjs: adapter '${name}' is now in @clarusjs/deploy: install it (pnpm add -D @clarusjs/deploy), then import ${name} from '${id}' and add ${name}() to plugins`)
  }
  warn(`clarusjs: the adapter option is deprecated: import ${name} from '${id}' and add ${name}() to plugins (clarusjs migrate --write does it)`)
  const make = (await import(pathToFileURL(file).href) as { default: () => unknown }).default
  await setupPlugins([make()], ctx, state)
}
