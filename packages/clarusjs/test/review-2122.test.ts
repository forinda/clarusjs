// #2122 review: template engines and renderDocument() (#2120). Each case below failed before its fix.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { check } from '../src/cli/check.ts'
import { viewsDeclaration } from '../src/check/generate.ts'
import { engineViews, registerViews, registerViewStyles, render, renderDocument } from '../src/server/views.ts'
import { mergeOptions } from '../src/vite/merge-options.ts'
import clarusjs from '../src/vite/plugin.ts'

let root = ''
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }) })
const app = (files: Record<string, string>) => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-2122-'))
  for (const [path, t] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  return root
}

test('a template\'s data is any object, so an interface-typed value passes as well as a literal', () => {
  expect(viewsDeclaration([], { templates: ['src/emails/welcome.ejs'] })).toContain('    "emails/welcome": object')
})

test('an app of endpoints and templates, with no .tscl, is still checked and gets its views.d.ts', () => {
  app({ 'src/pages/api/mail.ts': 'export const GET = () => new Response("")\n', 'src/emails/welcome.ejs': '<p>Hi</p>' })
  const result = check({ root, engineExtensions: ['.ejs'] })
  expect(result.text).not.toContain('no .tscl files or pages')
  expect(readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')).toContain('"emails/welcome": object')
})

test('two .tscl views with one name (page folders in two src/ trees) don\'t stop the server; a template clashing with a view does', async () => {
  const view = (html: string) => async () => ({ render: () => html })
  expect(() => registerViews({ '/src/pages/index.tscl': view('a'), '/packages/blog/src/pages/index.tscl': view('b') })).not.toThrow()
  expect(await render('pages/index', {})).toBe('b') // as before: the later one
  expect(() => registerViews({ '/src/emails/x.tscl': view(''), ...engineViews({ '/src/emails/x.ejs': '' }, (t) => t) })).toThrow('two views are named "emails/x"')
})

test('two engines for one extension in the app, or in one plugin with two modules, are errors', () => {
  expect(() => clarusjs({ engines: [{ extension: '.ejs', module: './a.ts' }, { extension: '.ejs', module: './b.ts' }] }))
    .toThrow('clarusjs: engines lists .ejs twice (./a.ts and ./b.ts): one engine renders an extension')
  expect(() => mergeOptions({}, [{ owner: 'mail', options: { engines: [{ extension: '.ejs', module: '/a.ts' }, { extension: '.ejs', module: '/b.ts' }] } }]))
    .toThrow("clarusjs: mail adds template engine '.ejs' twice, with /a.ts and /b.ts: one engine renders an extension")
  // across two ctx.extend() calls of one plugin too (#2122 review, follow-up)
  expect(() => mergeOptions({}, [{ owner: 'mail', options: { engines: [{ extension: '.ejs', module: '/a.ts' }] } }, { owner: 'mail', options: { engines: [{ extension: '.ejs', module: '/b.ts' }] } }]))
    .toThrow("clarusjs: mail adds template engine '.ejs' twice, with /a.ts and /b.ts: one engine renders an extension")
  // the same engine twice (a setup run again) is one
  expect(mergeOptions({}, [{ owner: 'mail', options: { engines: [{ extension: '.ejs', module: '/a.ts' }, { extension: '.ejs', module: '/a.ts' }] } }]).engines).toEqual([{ extension: '.ejs', module: '/a.ts' }])
})

test('renderDocument() finds real tags only: not in a comment, a script or a title', async () => {
  const view = (html: string) => async () => ({ render: () => html })
  registerViews({
    '/src/m/comment.tscl': view('<!-- <html> --><p>B</p>'),
    '/src/m/head.tscl': view('<html><head><!-- </head> --><title></head></title></head><body>B</body></html>'),
    '/src/m/island.tscl': view('<!-- <cl-island c="example"> --><p>B</p><script>"<cl-head>x</cl-head>"</script>'),
  })
  registerViewStyles({ '/src/m/head.tscl': async () => ['p{}'] })
  expect(await renderDocument('m/comment', {})).toBe('<!doctype html>\n<html><head><meta charset="utf-8"></head><body><!-- <html> --><p>B</p></body></html>')
  expect(await renderDocument('m/head', {})).toBe('<!doctype html>\n<html><head><!-- </head> --><title></head></title><style>p{}</style></head><body>B</body></html>')
  expect(await renderDocument('m/island', {})).toBe('<!doctype html>\n<html><head><meta charset="utf-8"></head><body><!-- <cl-island c="example"> --><p>B</p><script>"<cl-head>x</cl-head>"</script></body></html>')
})

test('render() takes an interface-typed value for a template\'s data, in a checked project', () => {
  app({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/emails/welcome.ejs': '<p>Hi <%= name %></p>',
    'src/mail.ts': "import { render } from 'clarusjs/views'\ninterface Receipt { name: string }\nconst receipt: Receipt = { name: 'Ada' }\nexport const mail = () => render('emails/welcome', receipt)\n",
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, engineExtensions: ['.ejs'], typescript: resolve(import.meta.dirname, '../node_modules/typescript') })
  expect(result.diagnostics).toEqual([])
}, 60_000)
