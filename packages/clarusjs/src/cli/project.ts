// What `clarusjs check` needs from the app's Vite config: the clarusjs plugin's page sources (Markdown, …) and
// resolve.alias, so check sees the same pages and imports as the build. Read with Vite's own config loader.
import type { LibraryOption } from '../vite/libraries.ts'
import type { EnvOption } from '../vite/env.ts'
import { setupPlugins, type PluginState } from '../plugin.ts'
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
  // ponytail: provide only, with apply as a build sees it; their ctx.extend() options aren't applied to the check yet.
  const state: PluginState = {}
  let setupError: string | undefined
  if (plugin) {
    try {
      await setupPlugins(loaded.config.plugins, { root: resolve(root, loaded.config.root ?? '.'), command: 'build', mode: 'production' }, state, loaded.config, { command: 'build', mode: 'production', isSsrBuild: false, isPreview: false })
    } catch (e) { setupError = e instanceof Error ? e.message : String(e) }
  }
  return { sources: plugin?.api?.sources ?? [], viteAliases: loaded.config.resolve?.alias, lint: plugin?.api?.lint, lintRules: plugin?.api?.lintRules ?? [], components: plugin?.api?.components, env: plugin?.api?.env, envPrefix: loaded.config.envPrefix, routes: plugin?.api?.routes, folders: plugin?.api?.folders, layouts: plugin?.api?.layouts, provides: state.provides, setupError }
}
