// A large Markdown site (198 pages, each a few MB of highlighted code) spent three minutes before Vite printed
// anything: Vite's builder resolves the config again for each environment, so the plugin's config hook ran three
// times, and each run parsed and client-compiled every page again (reachable components, layouts, the stateful
// check). One page was parsed 32 times in one build. Each file's parse and its stateful check are done once per
// source text, however many times the config is resolved.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { parse } from '../../src/compiler/parse.ts'

vi.mock('../../src/compiler/index.ts', async (original) => {
  const m = await original<typeof import('../../src/compiler/index.ts')>()
  return { ...m, compile: vi.fn(m.compile) }
})
vi.mock('../../src/compiler/parse.ts', async (original) => {
  const m = await original<typeof import('../../src/compiler/parse.ts')>()
  return { ...m, parse: vi.fn(m.parse) }
})
import clarusjs, { type Source } from '../../src/vite/plugin.ts'

test('build: each page is parsed and checked for state once per source, though the config hook runs per environment', async () => {
  // The real path: under a Windows 8.3 short TEMP the two builds see an island by two spellings and lower it twice
  // (a follow-up); this test counts the sharing itself.
  const root = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-build-work-')))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  const note: Source = { extension: '.note', toTscl: (code) => `<p>${code.trim()}</p>\n` }
  for (const n of ['a', 'b', 'c']) w(`src/pages/${n}.note`, `Page ${n}.`)
  w('src/pages/+layout.tscl', '<main><slot /></main>\n')
  w('src/components/counter.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/index.tscl', '@import Counter from "../components/counter.tscl"\n<Counter />\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  vi.mocked(parse).mockClear()
  vi.mocked(compile).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ sources: [note] })] })).buildApp()
  const name = (file: string) => file.replace(/\\/g, '/').split('/src/')[1]
  const count = (calls: string[]) => calls.reduce((m, f) => m.set(f, (m.get(f) ?? 0) + 1), new Map<string, number>())
  // Client compiles, for the stateful check: none for a page without a <script> (its parse says it can't be an island,
  // and every Markdown page is one). A component with a script: the check, and its island's own build.
  const client = count(vi.mocked(compile).mock.calls.filter(([, o]) => o.target === 'client').map(([, o]) => name(o.file)!))
  expect(client.get('pages/a.note') ?? 0).toBe(0)
  expect(client.get('components/counter.tscl')).toBe(2)
  // Parses: one shared by the page graph, reachable components, layouts, the stateful check and the transform's import
  // check in each environment (#887); then each compile's own (the island: the stateful check and its builds).
  const parses = count(vi.mocked(parse).mock.calls.map(([, file]) => name(file ?? '')!))
  expect(parses.get('pages/a.note')).toBe(2)
  expect(parses.get('pages/+layout.tscl')).toBe(2)
  expect(parses.get('components/counter.tscl')).toBe(2) // 4 before #1745 (the graph's options differed; the island's reason parsed again), 5 before #887 P3 (a file's server and client compiles share one parse and lowering), 7 before #887
}, 60_000)

test('build: an island with a <style> is client-compiled once for its CSS and stateful check together (#887)', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-build-work-css-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/counter.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style>\nbutton { color: red }\n</style>\n')
  w('src/pages/index.tscl', '@import Counter from "../components/counter.tscl"\n<Counter />\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  vi.mocked(compile).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const calls = vi.mocked(compile).mock.calls.filter(([, o]) => o.target === 'client' && o.file.replace(/\\/g, '/').endsWith('/components/counter.tscl'))
  // One for the stylesheet and the stateful check, one for the island's own module.
  expect(calls).toHaveLength(2)
}, 60_000)

test('build: the graph and the transform lower each file once, with the same compile options (#1745)', async () => {
  const root = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-build-work-front-')))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/+layout.tscl', '<main><slot /><slot name="aside" /></main>\n')
  // A styled page under a layout (the transform passes its layouts' slots), a styled component, and an island.
  w('src/pages/index.tscl', '@import Card from "../components/card.tscl"\n@import Counter from "../components/counter.tscl"\n<section>\n  <Card />\n  <Counter />\n</section>\n<style>\nsection { color: red }\n</style>\n')
  w('src/components/card.tscl', '<p>card</p>\n<style>\np { color: blue }\n</style>\n')
  w('src/components/counter.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style>\nbutton { color: green }\n</style>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  vi.mocked(parse).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const parses = vi.mocked(parse).mock.calls.map(([, file]) => (file ?? '').replace(/\\/g, '/').split('/src/')[1]).reduce((m, f) => m.set(f, (m.get(f) ?? 0) + 1), new Map<string | undefined, number>())
  // One shared parse (parseFile, the island's reason too), then one lowering for the graph's client compile (CSS, the
  // stateful check) and every transform: before #1745 the graph's options differed (no collapseWhitespace, base or
  // layout slots), a second lowering; the island's reason (build manifest) parsed it again.
  expect(parses.get('pages/index.tscl')).toBe(2)
  expect(parses.get('components/card.tscl')).toBe(2)
  expect(parses.get('components/counter.tscl')).toBe(2)
}, 60_000)

test('the shared client compile is redone when the source, scope, layouts or names change (dev edits)', async () => {
  const { clientCompile } = await import('../../src/vite/graph.ts')
  const file = resolve(tmpdir(), 'clarus-client-compile/a.tscl')
  const v1 = '<script>\nlet n = state(0)\n</script>\n<b (click)="n++">{{ n }}</b>\n<style>\nb { color: red }\n</style>\n'
  const names = {}
  vi.mocked(compile).mockClear()
  expect(clientCompile(file, v1, { scope: 'x', components: names }).css).toContain('red')
  expect(clientCompile(file, v1, { scope: 'x', components: names }).stateful).toBe(true)
  expect(compile).toHaveBeenCalledTimes(1)
  // An edit: the style and the script change.
  const v2 = '<b>static</b>\n<style>\nb { color: blue }\n</style>\n'
  expect(clientCompile(file, v2, { scope: 'x', components: names })).toMatchObject({ stateful: false, css: expect.stringContaining('blue') })
  // Another scope, other layouts, new names (a component added): each compiles again.
  clientCompile(file, v2, { scope: 'y', components: names })
  clientCompile(file, v2, { scope: 'y', layouts: ['/l.tscl'], components: names })
  const added = {}
  clientCompile(file, v2, { scope: 'y', layouts: ['/l.tscl'], components: added })
  // Whitespace collapsed (a build): its own lowering too.
  clientCompile(file, v2, { scope: 'y', layouts: ['/l.tscl'], components: added, collapseWhitespace: true })
  clientCompile(file, v2, { scope: 'y', layouts: ['/l.tscl'], components: added, collapseWhitespace: true })
  expect(compile).toHaveBeenCalledTimes(6)
})

test('build: a project reached through another name for its folder (a symlink; on Windows backslashes or a short name) still parses each page once per use', async () => {
  const real = mkdtempSync(resolve(tmpdir(), 'clarus-build-work-real-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(real, path, '..'), { recursive: true }); writeFileSync(resolve(real, path), text) }
  w('src/pages/a.note', 'Page a.')
  w('src/pages/b.note', 'Page b.')
  mkdirSync(resolve(real, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(real, 'node_modules/clarusjs'), 'junction')
  const root = `${real}-link`
  symlinkSync(real, root, 'junction')
  const note: Source = { extension: '.note', toTscl: (code) => `<p>${code.trim()}</p>\n` }
  vi.mocked(parse).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ sources: [note] })] })).buildApp()
  // the disk walk names the page by the link, Vite by the real path: one file, one cached parse
  const parses = vi.mocked(parse).mock.calls.filter(([, file]) => (file ?? '').replace(/\\/g, '/').endsWith('/src/pages/a.note'))
  expect(parses.length).toBeLessThanOrEqual(3)
}, 60_000)

test('build: a page is converted once, though Vite loads the config again (a new plugin, a new source) for each environment', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-build-convert-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  for (const n of ['a', 'b']) w(`src/pages/${n}.note`, `Page ${n}.`)
  const calls: string[] = []
  // What Vite does with a config file: evaluates it again for each environment, so each run has its own plugin and source.
  const load = () => clarusjs({ sources: [{ extension: '.note', toTscl: (code, file) => { calls.push(file); return `<p>${code.trim()}</p>\n` } }] })
  const env = { command: 'build' as const, mode: 'production', isSsrBuild: false, isPreview: false }
  for (let k = 0; k < 3; k++) await (load().config as (c: object, e: typeof env) => unknown)({ root, logLevel: 'silent' }, env)
  expect(calls.map((f) => f.replace(/\\/g, '/').split('/src/')[1]).sort()).toEqual(['pages/a.note', 'pages/b.note'])
  // A source that converts differently is its own: its pages are converted again.
  const other = clarusjs({ sources: [{ extension: '.note', toTscl: (code, file) => { calls.push(file); return `<div>${code.trim()}</div>\n` } }] })
  await (other.config as (c: object, e: typeof env) => unknown)({ root, logLevel: 'silent' }, env)
  expect(calls).toHaveLength(4)
})

test('#1742: a project under another spelling of its folder (a Windows 8.3 short TEMP) gives an island one scope class in both builds, lowered once', async () => {
  // tmpdir() as given: on GitHub's Windows runners (and the VM with TEMP=C:\LONGTE~1) the short spelling
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-build-short-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/counter.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style scoped>\nbutton { color: red }\n</style>\n')
  w('src/pages/index.tscl', '@import Counter from "../components/counter.tscl"\n<Counter />\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  vi.mocked(parse).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  const classes = new Set(html.match(/cl-c-[\w-]+/g))
  expect(classes.size).toBe(1)
  const css = readdirSync(resolve(root, 'dist/client/assets')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(resolve(root, 'dist/client/assets', f), 'utf8')).join('')
  expect(css).toContain([...classes][0])
  // one parse shared by the page graph and both builds' checks, one for the compiles' shared lowering
  const parses = vi.mocked(parse).mock.calls.filter(([, file]) => (file ?? '').replace(/\\/g, '/').endsWith('/src/components/counter.tscl'))
  expect(parses.length, parses.map(([, file]) => file).join('\n')).toBe(2)
}, 60_000)

test('#1742: an island\'s scope is the same whichever spelling of the root and the file it is worked out from (a symlink here, a Windows short name on CI)', async () => {
  const { scopeFor } = await import('../../src/vite/shared.ts')
  const real = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-scope-')))
  mkdirSync(resolve(real, 'src/components'), { recursive: true })
  writeFileSync(resolve(real, 'src/components/counter.tscl'), '<b>x</b>\n')
  const link = `${real}-link`
  symlinkSync(real, link, 'junction')
  const file = resolve(real, 'src/components/counter.tscl')
  expect(scopeFor(link, file)).toBe(scopeFor(real, file))
  expect(scopeFor(real, resolve(link, 'src/components/counter.tscl'))).toBe(scopeFor(real, file))
})
