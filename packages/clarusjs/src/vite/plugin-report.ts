// api.devtools.plugins() (experimental): each clarusjs plugin as devtools shows it, from what its setup registered.
// Keys and states only: provided values aren't made, env values never leave this file.
import path from 'node:path'
import type { ViteDevServer } from 'vite'
import { envTable, parseEnv, type EnvContract } from '../env.ts'
import type { DevtoolsPanel, PluginState } from '../plugin.ts'

// One plugin: its build steps, extended options, keys per provide point (a module that can't load here is named
// instead) and env variables' states; `problem`: why its env couldn't be read (two contracts clash).
export type PluginReport = {
  name: string
  adapter?: string
  steps: string[]
  options: string[]
  provides: { server: string[]; request: string[]; browser: string[] }
  env: { key: string; side: 'server' | 'browser'; state: 'set' | 'missing' | 'invalid'; problem?: string }[]
  /** Its devtools panels (ctx.devtools.panel), when it has any. */
  panels?: DevtoolsPanel[]
  problem?: string
}

const LOAD_MS = 2000

/**
 * A module's path from the root (devtools answers never hold one outside it): outside the root, or on another drive
 * (where relative() gives back the absolute path), its bare name; a package path as written. @internal
 */
export function fromRoot(root: string, module: string, p: Pick<typeof path, 'relative' | 'isAbsolute' | 'basename' | 'sep'> = path): string {
  if (!p.isAbsolute(module)) return module
  const rel = p.relative(root, module)
  return rel.startsWith('..') || p.isAbsolute(rel) ? p.basename(module) : rel.split(p.sep).join('/')
}

export async function pluginReport(state: PluginState, server: ViteDevServer, contracts: [string, EnvContract<any, any>][]): Promise<PluginReport[]> {
  const root = server.config.root
  const named = (module: string) => fromRoot(root, module)
  const ssr = server.environments.ssr as unknown as { runner: { import(id: string): Promise<{ default?: object }> } }
  // Server and request modules through the runner the server entry uses (one instance); never waits long.
  const keys = (module: string) => Promise.race([
    ssr.runner.import(module).then((m) => Object.keys(m.default ?? {})),
    new Promise<never>((_, reject) => setTimeout(reject, LOAD_MS).unref?.()),
  ]).catch(() => [`(could not load: ${named(module)})`])
  let table: EnvContract['contract'] | undefined
  let problem: string | undefined
  try { table = contracts.length ? envTable(contracts) : undefined } catch (e) { problem = (e as Error).message.replace(/^clarusjs: env: /, '') }
  const sources = { server: process.env, browser: server.config.env as Record<string, string> }
  const names = [...new Set(state.plugins ?? [])] // one card per name: plugins sharing one (unnamed ones) share it
  return Promise.all(names.map(async (name): Promise<PluginReport> => {
    const provides: PluginReport['provides'] = { server: [], request: [], browser: [] }
    for (const p of state.provides ?? []) {
      if (p.owner !== name) continue
      // A browser module isn't run here (browser code, maybe with browser-only side effects): named, not read.
      provides[p.point].push(...(p.point === 'browser' ? [`(browser module: ${named(p.module)})`] : await keys(p.module)))
    }
    const env: PluginReport['env'] = []
    // Its variables: those of the contracts it registered (whatever their name), checked against the one table.
    for (const [owner, contract] of contracts) {
      if (owner !== name || !table) continue
      for (const side of ['server', 'browser'] as const) {
        for (const key of Object.keys(contract.contract[side])) {
          try { parseEnv({ [key]: table[side][key]! }, '-', sources[side]); env.push({ key, side, state: 'set' }) } catch (e) {
            const message = (e as Error).message.slice(`clarusjs: env: ${key} (-): `.length)
            // parseEnv's messages are clarusjs's own (env.ts: a thrown message is never shown), so none holds a value.
            env.push(message === 'missing' ? { key, side, state: 'missing' } : { key, side, state: 'invalid', problem: message })
          }
        }
      }
    }
    const panels = (state.panels ?? []).filter((p) => p.owner === name).map(({ owner, ...panel }) => panel)
    const adapter = state.adapter && state.adapterOwner === name ? state.adapter.id : undefined
    const mine = (owner: string) => owner === name || owner === adapter
    return {
      name,
      ...(adapter ? { adapter } : {}),
      steps: [...new Set([...(state.hooks ?? []).filter((h) => mine(h.owner)).map((h) => h.step), ...(state.config ?? []).filter((h) => h.owner === name).map(() => 'config')])],
      options: [...new Set((state.extensions ?? []).filter((x) => x.owner === name).flatMap((x) => Object.keys(x.options)))],
      provides,
      env,
      ...(panels.length ? { panels } : {}),
      ...(problem && contracts.some(([o]) => o === name) ? { problem } : {}),
    }
  }))
}
