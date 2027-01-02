// What `clarusjs check` needs from the app's Vite config: the clarusjs plugin's page sources (Markdown, …) and
// resolve.alias, so check sees the same pages and imports as the build. Read with Vite's own config loader.
import { existsSync } from 'node:fs'
import type { LibraryOption } from '../vite/libraries.ts'
import type { EnvOption } from '../vite/env.ts'
import { setupPlugins, type PluginState } from '../plugin.ts'
import { mergeOptions } from '../vite/merge-options.ts'
import { owners } from '../server/provide.ts'
import { envDeclared, envTable } from '../env.ts'
import { contractAliases, loadContracts } from '../vite/env-contracts.ts'
import type { ClarusOptions } from '../vite/options.ts'
import type { ModeTable } from '../server/modes.ts'
import type { Folder } from '../server/folders.ts'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import type { CheckSource } from './check.ts'
import type { LintConfig, LintRuleDef } from '../compiler/lint.ts'

type Plugin = { name?: string; api?: { sources?: CheckSource[]; engines?: { extension: string }[]; lint?: LintConfig; lintRules?: LintRuleDef[]; components?: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] }; env?: EnvOption; routes?: ModeTable; folders?: Folder[]; layouts?: { layout: string; include?: string[]; exclude?: string[] }[]; envModule?: string; app?: ClarusOptions } }

/** Vite's plugins option: plugins, falsy entries, nested arrays and promises of any of these. */
async function flatten(plugins: unknown): Promise<Plugin[]> {
  const value = await plugins
  if (Array.isArray(value)) return (await Promise.all(value.map(flatten))).flat()
  return value && typeof value === 'object' ? [value as Plugin] : []
}

type Project = { /** #1819: what the no-effect checks read: the config file, its headers, public/ and the assets folder. */ noEffect?: { configFile: string; headers?: Record<string, unknown> | false; publicDir?: string; assetsDir?: string; siteUrl?: string }; sources: CheckSource[]; /** #2120: the template engines' extensions */ engineExtensions?: string[]; entries?: Record<string, string>; viteAliases: unknown; lint: LintConfig | undefined; lintRules: LintRuleDef[]; components?: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] }; env?: EnvOption; /** #2172: what the env contracts declare, required or not, for env.d.ts */ envDeclared?: { server: Record<string, boolean>; browser: Record<string, boolean> }; envPrefix?: string | string[]; /** The build's output folder, absolute (#2079). */ outDir?: string; routes?: ModeTable; folders?: Folder[]; layouts?: { layout: string; include?: string[]; exclude?: string[] }[]; provides?: { module: string }[]; setupError?: string; problems?: { file: string; message: string }[] }
const none: Project = { sources: [], viteAliases: undefined, lint: undefined, lintRules: [] }

// The config file Vite reads, in its order, for an error raised while loading it
const configFile = (root: string) => resolve(root, ['vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.cjs', 'vite.config.mts', 'vite.config.cts'].find((f) => existsSync(resolve(root, f))) ?? 'vite.config.ts')

// The config file from the root; its bare name when relative() can't say (Windows' short and long paths of one folder).
const configName = (root: string, file: string) => {
  const rel = relative(resolve(root), file)
  return rel.startsWith('..') || isAbsolute(rel) ? basename(file) : rel.split(sep).join('/')
}

// What a build would fail on that check can see now: a key two plugins provide, an env variable declared two ways (the
// app's contract first, as the build loads them). Maker modules are imported for their keys: their makers are lazy,
// but their top-level code runs. One that fails to load here (browser code) is left to the build.
async function clashes(state: PluginState, root: string, appEnv: unknown, resolveAlias: unknown, declared: { value?: Project['envDeclared'] } = {}): Promise<string[]> {
  const { runnerImport } = await import('vite')
  const problems: string[] = []
  const load = async (module: string) => {
    try { return (await runnerImport<{ default?: Record<string, unknown> }>(module, { root, configFile: false, logLevel: 'silent' })).module.default ?? {} } catch { return undefined }
  }
  for (const [point, label] of [['server', 'app'], ['request', 'locals'], ['browser', 'the browser app']] as const) {
    const list: [string, Record<string, unknown>][] = []
    for (const p of state.provides ?? []) {
      if (p.point !== point) continue
      const makers = await load(p.module)
      if (makers) list.push([p.owner, makers])
    }
    try { owners(label, list) } catch (e) { problems.push((e as Error).message) }
  }
  const envs = [...(typeof appEnv === 'string' ? [{ owner: 'app', module: resolve(root, appEnv) }] : []), ...(state.envs ?? [])]
  if (envs.length) {
    try {
      const contracts = await loadContracts(envs, root, contractAliases(root, resolveAlias)) // the build's aliases (#2173 review)
      envTable(contracts)
      declared.value = envDeclared(contracts) // for .clarusjs/env.d.ts, as the build writes it (#2172)
    } catch (e) { problems.push((e as Error).message) }
  }
  return problems
}

/** `clashes`: also load the plugins' modules to find what a build would fail on (check; explain needs only folders). */
export async function loadProject(root: string, { clashes: find = false } = {}): Promise<Project> {
  let vite: typeof import('vite')
  try { vite = await import('vite') } catch { return none } // vite is a peer dependency
  let loaded: Awaited<ReturnType<typeof vite.loadConfigFromFile>>
  try {
    loaded = await vite.loadConfigFromFile({ command: 'build', mode: 'production' }, undefined, resolve(root), 'silent')
  } catch (e) {
    // The plugin refuses its options when it's made (head.tags, site.url; #2116): for check, an error on the config,
    // located, rather than a crash with a stack
    const message = e instanceof Error ? e.message : String(e)
    if (find && message.startsWith('clarusjs: ')) return { ...none, problems: [{ file: configName(root, configFile(root)), message }] }
    throw e
  }
  if (!loaded) return none
  const plugin = (await flatten(loaded.config.plugins)).find((p) => p.name === 'clarusjs')
  // The plugins' setup, as a build runs it: what they provide, for check's .clarusjs/plugins.d.ts. A setup that throws
  // (it needs a secret, say) is reported and the rest still checks.
  const state: PluginState = {}
  let setupError: string | undefined
  let refused: string | undefined
  if (plugin) {
    try {
      await setupPlugins(loaded.config.plugins, { root: resolve(root, loaded.config.root ?? '.'), command: 'build', mode: 'production' }, state, loaded.config, { command: 'build', mode: 'production', isSsrBuild: false, isPreview: false })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      // clarusjs' own refusals (a bad panel, two adapters) fail the build: errors on the config. A plugin's own throw
      // (it needs a secret, say) stays a note, and the rest still checks.
      if (message.startsWith('clarusjs: ')) refused = message
      else setupError = message
    }
  }
  const api = plugin?.api
  // What plugins add with ctx.extend(), under the app's options, as the build merges them.
  // The app's whole options (redirects and headers too), so its values win as in the build.
  let own = { ...api?.app, sources: api?.sources, engines: api?.engines, lintRules: api?.lintRules, components: api?.components, env: api?.env, routes: api?.routes, layouts: api?.layouts } as ClarusOptions
  // A clash between plugins' options fails the build: an error on the config, like the clashes below.
  const found: string[] = refused ? [refused] : []
  if (state.extensions?.length) {
    try { own = mergeOptions(own, state.extensions) } catch (e) { found.push((e as Error).message) }
  }
  const declared: { value?: Project['envDeclared'] } = {}
  if (find && plugin) found.push(...await clashes(state, resolve(root, loaded.config.root ?? '.'), api?.envModule, loaded.config.resolve?.alias, declared))
  const problems = find && plugin ? found.map((message) => ({ file: configName(root, loaded.path), message })) : undefined
  return { ...(problems ? { problems } : {}), ...(declared.value ? { envDeclared: declared.value } : {}), sources: own.sources ?? [], engineExtensions: (own.engines ?? []).map((e) => e.extension), entries: own.entries && Object.fromEntries(Object.entries(own.entries).map(([name, file]) => [name, typeof file === 'string' && file ? resolve(root, loaded.config.root ?? '.', file) : file])), viteAliases: loaded.config.resolve?.alias, lint: api?.lint, lintRules: own.lintRules ?? [], components: own.components, env: own.env as Project['env'], envPrefix: loaded.config.envPrefix, outDir: loaded.config.build?.outDir ? resolve(root, loaded.config.root ?? '.', loaded.config.build.outDir) : undefined, routes: own.routes, folders: api?.folders, layouts: own.layouts as Project['layouts'], provides: state.provides, setupError, ...(plugin ? { noEffect: { configFile: configName(root, loaded.path), headers: (own as { headers?: Record<string, unknown> | false }).headers, publicDir: loaded.config.publicDir === false ? undefined : resolve(root, loaded.config.root ?? '.', loaded.config.publicDir ?? 'public'), assetsDir: loaded.config.build?.assetsDir, siteUrl: (own as { site?: { url?: string } }).site?.url } } : {}) }
}
