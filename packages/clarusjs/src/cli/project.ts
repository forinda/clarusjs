// What `clarusjs check` needs from the app's Vite config: the clarusjs plugin's page sources (Markdown, …) and
// resolve.alias, so check sees the same pages and imports as the build. Read with Vite's own config loader.
import type { LibraryOption } from '../vite/libraries.ts'
import type { EnvOption } from '../vite/env.ts'
import { setupPlugins, type PluginState } from '../plugin.ts'
import { mergeOptions } from '../vite/merge-options.ts'
import type { ClarusOptions } from '../vite/options.ts'
import type { ModeTable } from '../server/modes.ts'
import type { Folder } from '../server/folders.ts'
import { resolve } from 'node:path'
import type { CheckSource } from './check.ts'
import type { LintConfig, LintRuleDef } from '../compiler/lint.ts'

type Plugin = { name?: string; api?: { sources?: CheckSource[]; lint?: LintConfig; lintRules?: LintRuleDef[]; components?: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] }; env?: EnvOption; routes?: ModeTable; folders?: Folder[]; layouts?: { layout: string; include?: string[]; exclude?: string[] }[]; provides?: { module: string }[]; setupError?: string } }

/** Vite's plugins option: plugins, falsy entries, nested arrays and promises of any of these. */
async function flatten(plugins: unknown): Promise<Plugin[]> {
  const value = await plugins
  if (Array.isArray(value)) return (await Promise.all(value.map(flatten))).flat()
  return value && typeof value === 'object' ? [value as Plugin] : []
}

type Project = { sources: CheckSource[]; viteAliases: unknown; lint: LintConfig | undefined; lintRules: LintRuleDef[]; components?: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] }; env?: EnvOption; envPrefix?: string | string[]; routes?: ModeTable; folders?: Folder[]; layouts?: { layout: string; include?: string[]; exclude?: string[] }[]; provides?: { module: string }[]; setupError?: string }
const none: Project = { sources: [], viteAliases: undefined, lint: undefined, lintRules: [] }

export async function loadProject(root: string): Promise<Project> {
  let vite: typeof import('vite')
  try { vite = await import('vite') } catch { return none } // vite is a peer dependency
  const loaded = await vite.loadConfigFromFile({ command: 'build', mode: 'production' }, undefined, resolve(root), 'silent')
  if (!loaded) return none
  const plugin = (await flatten(loaded.config.plugins)).find((p) => p.name === 'clarusjs')
  // The plugins' setup, as a build runs it: what they provide, for check's .clarusjs/plugins.d.ts. A setup that throws
  // (it needs a secret, say) is reported and the rest still checks.
  const state: PluginState = {}
  let setupError: string | undefined
  if (plugin) {
    try {
      await setupPlugins(loaded.config.plugins, { root: resolve(root, loaded.config.root ?? '.'), command: 'build', mode: 'production' }, state, loaded.config, { command: 'build', mode: 'production', isSsrBuild: false, isPreview: false })
    } catch (e) { setupError = e instanceof Error ? e.message : String(e) }
  }
  const api = plugin?.api
  // What plugins add with ctx.extend(), under the app's options, as the build merges them.
  let own = { sources: api?.sources, lintRules: api?.lintRules, components: api?.components, env: api?.env, routes: api?.routes, layouts: api?.layouts } as ClarusOptions
  if (state.extensions?.length) {
    try { own = mergeOptions(own, state.extensions) } catch (e) { setupError ??= e instanceof Error ? e.message : String(e) }
  }
  return { sources: own.sources ?? [], viteAliases: loaded.config.resolve?.alias, lint: api?.lint, lintRules: own.lintRules ?? [], components: own.components, env: own.env as Project['env'], envPrefix: loaded.config.envPrefix, routes: own.routes, folders: api?.folders, layouts: own.layouts as Project['layouts'], provides: state.provides, setupError }
}
