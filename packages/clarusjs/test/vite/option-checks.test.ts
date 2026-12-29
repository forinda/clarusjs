// #1819: an option that has no effect where it's written is reported, on the file it's written in.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { appRoutes, componentDirWarnings, exportProblems, folderLayoutWarnings, optionWarnings, sharedPathWarnings } from '../../src/vite/option-checks.ts'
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

test('#1820: a page folder without a root +layout.tscl, beside one with it, is a warning on that folder; a config layout for every page, or no root layout anywhere, says nothing', () => {
  const folders = [{ dir: 'src/pages', prefix: '' }, { dir: 'src/more', prefix: '' }, { dir: 'src/blog', prefix: '/blog' }, { dir: 'src/api', prefix: '/api', api: true as const }]
  const app = project({
    'src/pages/+layout.tscl': '<div><header>HEADER</header><slot /></div>',
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/more/extra.tscl': '<h1>Extra</h1>',
    'src/blog/+layout.tscl': '<article><slot /></article>',
    'src/blog/index.tscl': '<h1>Blog</h1>',
    'src/api/items.ts': "export const GET = () => new Response('[]')\n",
  })
  expect(folderLayoutWarnings(app, folders, [])).toEqual([
    { file: 'src/more', severity: 'warning', message: expect.stringMatching(/^src\/more has no \+layout\.tscl, unlike src\/pages: its pages aren't wrapped by src\/pages\/\+layout\.tscl \(layouts go by folder, guards by URL\)/) },
  ])
  expect(folderLayoutWarnings(app, folders, [{ layout: '/src/layouts/site.tscl' }])).toEqual([]) // wraps every page
  expect(folderLayoutWarnings(app, folders, [{ layout: '/src/layouts/site.tscl', include: ['/blog/*'] }])).toHaveLength(1) // not every page
  const bare = project({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/more/extra.tscl': '<h1>Extra</h1>' })
  expect(folderLayoutWarnings(bare, folders, [])).toEqual([])
  const empty = project({ 'src/pages/+layout.tscl': '<slot />', 'src/pages/index.tscl': '<h1>Home</h1>' }) // src/more has no pages
  expect(folderLayoutWarnings(empty, folders, [])).toEqual([])
  // #1836 review: coverage is per page, by the layouts option's own matching. Layouts covering src/more's one page, or
  // excluding only the API, wrap every page that would lose its layout.
  expect(folderLayoutWarnings(app, folders, [{ layout: '/src/layouts/site.tscl', include: ['/extra', '/blog/*'] }])).toEqual([])
  expect(folderLayoutWarnings(app, folders, [{ layout: '/src/layouts/site.tscl', exclude: ['/api/*'] }])).toEqual([])
  expect(folderLayoutWarnings(app, folders, [{ layout: '/src/layouts/site.tscl', exclude: ['/extra'] }])).toHaveLength(1)
  // A page is what the registered extensions make one: README.md isn't without a Markdown source, extra.txt is with a .txt one
  const notes = project({ 'src/pages/+layout.tscl': '<slot />', 'src/pages/index.tscl': '<h1>Home</h1>', 'src/more/README.md': '# notes', 'src/more/extra.txt': 'hi' })
  expect(folderLayoutWarnings(notes, folders, [])).toEqual([])
  expect(folderLayoutWarnings(notes, folders, [], ['.tscl', '.txt'])).toHaveLength(1)
})

test('#1924: an endpoint a page answers for (same path, a [param] page, a catch-all) is a warning on the endpoint; one no page shadows says nothing', () => {
  const pages = ['src/pages/about.tscl', 'src/pages/items/[slug].tscl', 'src/pages/docs/[...path].md', 'src/pages/new/index.tscl']
  const endpoints = ['src/pages/about.ts', 'src/pages/items/[id].ts', 'src/pages/items/export.json.ts', 'src/pages/docs/search.ts', 'src/pages/api/items.ts', 'src/pages/new/[id].ts']
  expect(sharedPathWarnings(pages, endpoints, PAGES)).toEqual([
    { file: 'src/pages/about.ts', severity: 'warning', message: "its path /about is also src/pages/about.tscl's, and a page answers first: this endpoint is never reached (move one of them; a page takes a form's POST in its .load.ts)" },
    { file: 'src/pages/items/[id].ts', severity: 'warning', message: expect.stringMatching(/^its path \/items\/\[id\] is also src\/pages\/items\/\[slug\]\.tscl's/) },
    { file: 'src/pages/items/export.json.ts', severity: 'warning', message: expect.stringMatching(/^its path \/items\/export\.json is also src\/pages\/items\/\[slug\]\.tscl's/) },
    { file: 'src/pages/docs/search.ts', severity: 'warning', message: expect.stringMatching(/^its path \/docs\/search is also src\/pages\/docs\/\[\.\.\.path\]\.md's/) },
  ])
})

test('#1958: a path in site.url is reported (it is left out of every URL made from it); an origin is fine', async () => {
  const { optionWarnings } = await import('../../src/vite/option-checks.ts')
  const [w] = optionWarnings({ file: 'vite.config.ts', routeList: [], siteUrl: 'https://example.com/blog' })
  expect(w?.message).toMatch(/site\.url: its path \('\/blog'\) is left out.*'https:\/\/example\.com'.*'\/blog\/'/)
  expect(optionWarnings({ file: 'vite.config.ts', routeList: [], siteUrl: 'https://example.com/' })).toEqual([])
})

test('#2028: a components.dirs folder outside src/ is reported (components are found under src/ only)', () => {
  expect(componentDirWarnings('vite.config.ts', ['src/components', './src/ui', 'components']).map((w) => w.message)).toEqual([
    "components.dirs: 'components' is outside src/, where components are found: it names no component (move the folder under src/)",
  ])
  expect(componentDirWarnings('vite.config.ts', undefined)).toEqual([])
})
