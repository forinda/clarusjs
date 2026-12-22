// checkPlugin(): the plugin rules (https://clarusjs.com/reference/plugins) as one test helper, so a plugin's own tests
// fail when it drifts from them. Node only: it runs the plugin's setup and two real builds. Never imported by
// clarusjs/plugin or anything a browser loads.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBuilder } from 'vite'
import { setupPlugins, type ClarusPlugin, type PluginState } from './plugin.ts'
import clarusjs from './vite/plugin.ts'
import type { ClarusOptions } from './vite/options.ts'
import { fingerprint } from './vite/output.ts'

const docs = (anchor: string) => `https://clarusjs.com/reference/plugins#${anchor}`

/**
 * Check a plugin against the plugin rules: its shape and name, its setup (known steps, the same hooks when run
 * again), an adapter's `hostFiles`, and two real builds of `site` (default: a one-page site of its own), which must
 * pass the seal on dist/client and give the same output (dist/, client and server) byte for byte. Throws one error
 * listing every broken rule.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#testing-a-plugin
 * @example
 * import { test } from 'vitest'
 * test('my plugin keeps the rules', () => checkPlugin(myPlugin()))
 */
export async function checkPlugin(plugin: unknown, options: { site?: string; clarusjs?: ClarusOptions } = {}): Promise<void> {
  const broken: string[] = []
  const fail = (rule: string, detail: string, anchor: string) => broken.push(`- ${rule}: ${detail} (${docs(anchor)})`)
  const p = plugin as Partial<ClarusPlugin> | null
  const name = typeof p?.name === 'string' ? p.name : ''
  if (typeof p?.clarusjs?.setup !== 'function') {
    fail('shape', 'no clarusjs.setup: a clarusjs plugin is a Vite plugin with clarusjs: { setup(ctx) } (use definePlugin)', 'writing-a-plugin')
    throw report(name, broken)
  }
  if (!/^(clarusjs-|@[^/]+\/)/.test(name)) fail('name', `'${name}' should start with clarusjs- or be scoped (@you/${name || 'name'})`, 'writing-a-plugin')

  const site = options.site ?? ownSite()
  try {
    await checkSite(plugin, site, options, fail)
  } finally {
    if (!options.site) rmSync(site, { recursive: true, force: true })
  }
  if (broken.length) throw report(name, broken)
}

async function checkSite(plugin: unknown, site: string, options: { clarusjs?: ClarusOptions }, fail: (rule: string, detail: string, anchor: string) => number): Promise<void> {
  // Setup sees the config and env the builds give it, so apply() picks the same plugin in both.
  const ctx = { root: site, command: 'build' as const, mode: 'production' }
  const config = { root: site, configFile: false, plugins: [plugin] }
  const run = async () => { const state: PluginState = {}; await setupPlugins([plugin], ctx, state, config, { command: 'build', mode: 'production', isSsrBuild: false, isPreview: false }); return state }
  let first: PluginState | undefined
  try {
    first = await run()
    const again = await run()
    const steps = (s: PluginState) => [...(s.hooks ?? []).map((h) => h.step), ...(s.config ?? []).map(() => 'config')]
    if (steps(first).join() !== steps(again).join()) fail('idempotent', `setup registered ${steps(first).length} hook(s), then ${steps(again).length}: it may run again (a config reload), so keep it free of outside state`, 'testing-a-plugin')
  } catch (e) {
    fail('setup', (e as Error).message, 'the-build-pipeline')
  }
  for (const file of first?.adapter?.hostFiles ?? []) {
    if (isAbsolute(file) || file.split(/[\\/]/).includes('..')) fail('adapter', `hostFiles: '${file}' leaves dist/client: name files in it`, 'adapters')
    else if (file.includes('\\')) fail('adapter', `hostFiles: '${file}' uses \\, not /`, 'adapters')
  }
  // A broken setup stops here: the builds would only repeat it.
  if (first === undefined || (first.adapter?.hostFiles ?? []).some((f) => isAbsolute(f) || f.includes('\\') || f.split(/[\\/]/).includes('..'))) return
  try {
    const build = async () => {
      rmSync(resolve(site, 'dist'), { recursive: true, force: true })
      await (await createBuilder({ root: site, configFile: false, logLevel: 'silent', plugins: [clarusjs(options.clarusjs), plugin as ClarusPlugin] })).buildApp()
      return fingerprint(resolve(site, 'dist')) // client and server output both
    }
    const a = await build()
    const b = await build()
    const differ = [...new Set([...a.keys(), ...b.keys()])].filter((f) => a.get(f) !== b.get(f))
    if (differ.length) fail('deterministic', `${differ.join(', ')} differs between two builds of the same site: keep times and random values out of the output`, 'testing-a-plugin')
  } catch (e) {
    const message = (e as Error).message
    if (!message.includes('changed dist/client after the build checked it')) throw e
    fail('pipeline', message, 'the-build-pipeline')
  }
}

function report(name: string, broken: string[]): Error {
  return new Error(`clarusjs: ${name || 'a plugin'} breaks ${broken.length} plugin rule${broken.length > 1 ? 's' : ''}:\n${broken.join('\n')}`)
}

// A one-page site, with this clarusjs as its own (src/ and dist/ both sit one level under the package).
function ownSite(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-check-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(fileURLToPath(new URL('..', import.meta.url)), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
