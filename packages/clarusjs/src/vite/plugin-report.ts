// api.devtools.plugins() (experimental): each clarusjs plugin as devtools shows it, from what its setup registered.
// Keys and states only: provided values aren't made, env values never leave this file.
import type { ViteDevServer } from 'vite'
import { envTable, parseEnv, type EnvContract } from '../env.ts'
import type { PluginState } from '../plugin.ts'

// One plugin: its build steps, extended options, keys per provide point (a module that can't load here is named
// instead) and env variables' states.
export type PluginReport = {
  name: string
  adapter?: string
  steps: string[]
  options: string[]
  provides: { server: string[]; request: string[]; browser: string[] }
  env: { key: string; side: 'server' | 'browser'; state: 'set' | 'missing' | 'invalid'; problem?: string }[]
}

export async function pluginReport(state: PluginState, server: ViteDevServer, contracts: [string, EnvContract<any, any>][]): Promise<PluginReport[]> {
  const ssr = server.environments.ssr as unknown as { runner: { import(id: string): Promise<{ default?: object }> } }
  const keys = async (module: string) => {
    try { // a non-runnable ssr environment (no runner) lands in catch too
      return Object.keys((await ssr.runner.import(module)).default ?? {})
    } catch { return [`(could not load: ${module})`] }
  }
  const table = contracts.length ? envTable(contracts) : undefined
  const sources = { server: process.env, browser: server.config.env as Record<string, string> }
  return Promise.all((state.plugins ?? []).map(async (name): Promise<PluginReport> => {
    const provides: PluginReport['provides'] = { server: [], request: [], browser: [] }
    for (const p of state.provides ?? []) if (p.owner === name) provides[p.point].push(...await keys(p.module))
    const env: PluginReport['env'] = []
    for (const side of ['server', 'browser'] as const) {
      for (const [key, entry] of Object.entries(table?.[side] ?? {})) {
        if (table!.owners[key] !== name) continue
        try { parseEnv({ [key]: entry }, name, sources[side]); env.push({ key, side, state: 'set' }) } catch (e) {
          const problem = (e as Error).message.replace(/^clarusjs: env: [^:]*: /, '')
          env.push(problem === 'missing' ? { key, side, state: 'missing' } : { key, side, state: 'invalid', problem })
        }
      }
    }
    return {
      name,
      ...(state.adapter && state.adapterOwner === name ? { adapter: state.adapter.id } : {}),
      steps: [...new Set([...(state.hooks ?? []).filter((h) => h.owner === name).map((h) => h.step), ...(state.config ?? []).filter((h) => h.owner === name).map(() => 'config')])],
      options: [...new Set((state.extensions ?? []).filter((x) => x.owner === name).flatMap((x) => Object.keys(x.options)))],
      provides,
      env,
    }
  }))
}
