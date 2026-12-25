// #1819: an option that has no effect where it's written is reported, on the file it's written in.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { appRoutes, exportProblems, optionWarnings } from '../../src/vite/option-checks.ts'
import { PAGES } from '../../src/server/folders.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-options-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), text) }
  return root
}

const pageList = ['src/pages/index.tscl', 'src/pages/account/index.tscl', 'src/pages/blog/[slug].tscl', 'src/pages/guide/intro.md']
test('appRoutes: pages of any source (Markdown too) and endpoints, as files name them; + and _ files aren\'t routes', () => {
  expect(appRoutes([...pageList, 'src/pages/+layout.tscl'], ['src/pages/api/items.ts', 'src/pages/_helper.ts'], PAGES).sort()).toEqual(['/', '/account', '/api/items', '/blog/[slug]', '/guide/intro'])
})

test('a routes pattern no page or endpoint matches is a warning on the config file; one that matches says nothing', () => {
  const routeList = appRoutes(pageList, ['src/pages/api/items.ts'], PAGES)
  expect(optionWarnings({ file: 'vite.config.ts', routes: { '/*': 'static', '/account/*': 'server', '/blog/[slug]': 'server', '/api/*': 'server', '/acount/*': 'server' }, routeList })).toEqual([
    { file: 'vite.config.ts', severity: 'warning', message: expect.stringMatching(/^routes: '\/acount\/\*' matches no page or endpoint/) },
  ])
})

test('a headers pattern no route, public/ file or built asset matches is a warning', () => {
  const routeList = appRoutes(pageList, ['src/pages/api/items.ts'], PAGES)
  const warnings = optionWarnings({
    file: 'vite.config.ts', routeList, publicFiles: ['/robots.txt', '/fonts/a.woff2'], assetsDir: 'assets',
    headers: { '/*': {}, '/blog/hello': {}, '/blog/*': {}, '/api/items': {}, '/fonts/*': {}, '/robots.txt': {}, '/assets/*': {}, '/nope/*': {}, '/blog/a/b': {} },
  })
  expect(warnings.map((w) => w.message)).toEqual([
    "headers: '/nope/*' matches no page, endpoint or public/ file",
    "headers: '/blog/a/b' matches no page, endpoint or public/ file",
  ])
  expect(optionWarnings({ file: 'vite.config.ts', routeList, headers: false })).toEqual([])
})

test('a +guard.ts exporting no guard, or a .load.ts exporting loader and no load, is an error on that file', () => {
  const app = project({
    'src/pages/admin/+guard.ts': 'export const Guard = () => {}\n',
    'src/pages/ok/+guard.ts': 'export const guard = () => {}\n',
    'src/pages/none/+guard.ts': 'export const check = () => {}\n',
    'src/pages/form.load.ts': 'export const loader = () => ({})\nexport const POST = () => new Response()\n',
    'src/pages/post.load.ts': 'export const POST = () => new Response()\n', // a POST alone: fine
    'src/pages/both.load.ts': 'export const load = () => ({})\nexport const loadMore = 1\n', // load is there: fine
    'src/components/card.load.ts': 'export function Load() { return {} }\n',
  })
  expect(exportProblems(app, PAGES).sort((a, b) => a.file.localeCompare(b.file))).toEqual([
    { file: 'src/components/card.load.ts', severity: 'error', message: expect.stringMatching(/^exports Load, which nothing reads/) },
    { file: 'src/pages/admin/+guard.ts', severity: 'error', message: expect.stringMatching(/^exports Guard, not guard: every request under it would answer 500/) },
    { file: 'src/pages/form.load.ts', severity: 'error', message: expect.stringMatching(/^exports loader, which nothing reads/) },
    { file: 'src/pages/none/+guard.ts', severity: 'error', message: expect.stringMatching(/^exports no guard/) },
  ])
})

test('vite build fails on an export nothing reads, and warns about a routes pattern matching nothing, naming the files', async () => {
  const { createBuilder, createLogger } = await import('vite')
  const { default: clarusjs } = await import('../../src/vite/plugin.ts')
  const { symlinkSync } = await import('node:fs')
  const build = async (files: Record<string, string>, routes: Record<string, 'server' | 'static'>) => {
    const app = project({ 'src/pages/index.tscl': '<h1>Home</h1>\n', ...files })
    mkdirSync(resolve(app, 'node_modules'))
    symlinkSync(resolve(import.meta.dirname, '../..'), resolve(app, 'node_modules/clarusjs'), 'junction')
    const warned: string[] = []
    const logger = { ...createLogger('silent'), warn: (m: string) => void warned.push(m), error: () => {} }
    await (await createBuilder({ root: app, configFile: false, customLogger: logger, plugins: [clarusjs({ routes })] })).buildApp()
    return warned
  }
  await expect(build({ 'src/pages/admin/index.tscl': '<h1>Admin</h1>\n', 'src/pages/admin/+guard.ts': 'export const Guard = () => undefined\n' }, { '/*': 'server' }))
    .rejects.toThrow('clarusjs: src/pages/admin/+guard.ts: exports Guard, not guard')
  expect((await build({}, { '/*': 'static', '/acount/*': 'server' })).join('\n')).toContain("clarusjs: vite.config.ts: routes: '/acount/*' matches no page or endpoint")
}, 120_000)
