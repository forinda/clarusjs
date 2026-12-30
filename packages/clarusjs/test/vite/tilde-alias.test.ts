// #2096: a project that maps ~ itself (tsconfig paths, resolve.alias) gets its own mapping, not the built-in ~/ → src/.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { projectAliases, resolveAlias } from '../../src/vite/aliases.ts'
import { viewsDeclaration } from '../../src/check/generate.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-tilde-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  return root
}

test("a tsconfig ~/* wins over the built-in ~/ (src/)", () => {
  const root = project({ 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"], "~/*": ["./src/client/*"] } } }' })
  const aliases = projectAliases(root)
  expect(resolveAlias('~/app.css', aliases)).toBe(resolve(root, 'src/client/app.css'))
  expect(resolveAlias('@/client/app.css', aliases)).toBe(resolve(root, 'src/client/app.css'))
  expect(aliases.filter((a) => a.find === '~/')).toHaveLength(1)
})

test('a Vite resolve.alias for ~ wins too, written with or without its slash', () => {
  const root = project({})
  expect(resolveAlias('~/a.ts', projectAliases(root, { '~': resolve(root, 'app') }))).toBe(resolve(root, 'app/a.ts'))
  expect(resolveAlias('~/a.ts', projectAliases(root, [{ find: '~/', replacement: resolve(root, 'app') + '/' }]))).toBe(resolve(root, 'app/a.ts'))
})

test('without a mapping of its own, ~/ is still src/', () => {
  const root = project({ 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }' })
  expect(resolveAlias('~/app.css', projectAliases(root))).toBe(resolve(root, 'src/app.css'))
})

test("check's view registry leaves ~/ to the project's own paths when it maps ~ itself", () => {
  const views = [{ file: 'src/components/user-card.tscl', source: "@import type { User } from '~/types.ts'\n@input user: User\n<p>{{ user.name }}</p>\n" }]
  expect(viewsDeclaration(views)).toContain('"../src/types.ts"')
  expect(viewsDeclaration(views, { builtinTilde: false })).toContain('"~/types.ts"')
})

import { readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { createBuilder } from 'vite'
import clarusjs from '../../src/vite/plugin.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const site = (tsconfig: string, vite?: object) => {
  const root = project({
    ...(tsconfig ? { 'tsconfig.json': tsconfig } : {}),
    'src/client/app.css': 'h1 { color: rebeccapurple; }\n',
    'src/client/name.ts': "export const name = 'Client'\n",
    'src/pages/+layout.tscl': "@import '~/app.css'\n<html><head><title>x</title></head><body><slot /></body></html>\n",
    'src/pages/index.tscl': "@import { name } from '~/name.ts'\n@input greeting: string\n<h1>{{ greeting }} {{ name }}</h1>\n",
    'src/pages/index.load.ts': "import { name } from '~/name.ts'\nexport const load = () => ({ greeting: `Hello from ${name}` })\n",
  })
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return { root, vite }
}
const build = async ({ root, vite }: { root: string; vite?: object }) => {
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()], ...(vite ?? {}) })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  const css = (readdirSync(resolve(root, 'dist/client/assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.css')).map((f) => readFileSync(resolve(root, 'dist/client/assets', f), 'utf8')).join('')
  return { html, css }
}

test('vite build: a tsconfig ~/* reaches its own folder in a stylesheet @import, a module @import and a .load.ts', async () => {
  const { html, css } = await build(site('{ "compilerOptions": { "paths": { "@/*": ["./src/*"], "~/*": ["./src/client/*"] } } }'))
  expect(html).toContain('<h1>Hello from Client Client</h1>')
  expect(css).toContain('h1{color:')
}, 120_000)

test("vite build: a Vite resolve.alias for ~ reaches its folder too", async () => {
  const s = site('')
  const { html, css } = await build({ ...s, vite: { resolve: { alias: { '~': resolve(s.root, 'src/client') } } } })
  expect(html).toContain('<h1>Hello from Client Client</h1>')
  expect(css).toContain('h1{color:')
}, 120_000)

import { check } from '../../src/cli/check.ts'

test("check's view registry writes a Vite-only alias as the path it reaches, so an app's own tsconfig resolves it (review)", () => {
  const root = project({
    'src/client/types.ts': 'export type User = { name: string }\n',
    'src/components/user-card.tscl': "@import type { User } from '~/types.ts'\n@input user: User\n<p>{{ user.name }}</p>\n",
  })
  check({ root, typescript: resolve(import.meta.dirname, '../../node_modules/typescript'), lint: { 'multi-word-name': 'off' }, viteAliases: { '~': resolve(root, 'src/client') } })
  const views = readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')
  expect(views).toContain('"../src/client/types.ts"')
  expect(views).not.toContain('"~/types.ts"')
}, 30_000)
