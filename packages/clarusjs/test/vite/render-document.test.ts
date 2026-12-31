// #2120 P2: renderDocument(name, props) renders a view as a whole HTML document, for an email: its <cl-head> in the
// head, the view's and its components' CSS in one <style> there, a transform hook last (a CSS inliner, say). An island
// is refused: an email runs no JavaScript. Through a real build and vite dev.
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
const fetchBuilt = (path: string) => execFileSync(process.execPath, ['--input-type=module', '-e', `
  const server = await import(process.argv[1])
  const r = await server.default.fetch(new Request('https://x.test' + process.argv[2]))
  console.log(r.status + ' ' + await r.text())
`, pathToFileURL(resolve(root, 'dist/server/index.mjs')).href, path], { encoding: 'utf8' }).trim()
const options = { routes: { '/api/*': 'server' as const } }

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-document-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/components/badge.tscl', '<script lang="ts">\n  const { text } = defProps<{ text: string }>()\n</script>\n<span class="badge">{{ text }}</span>\n<style>\n  .badge { color: red; }\n</style>\n')
  w('src/emails/welcome.tscl', "<script lang=\"ts\">\n  import badge from '../components/badge.tscl'\n  const { name } = defProps<{ name: string }>()\n</script>\n" +
    '<div>\n  <cl-head><title>Welcome</title></cl-head>\n  <h1 class="title">Hi {{ name }}</h1>\n  <badge text="new" />\n</div>\n<style>\n  .title { font-size: 20px; }\n</style>\n')
  w('src/emails/plain.tscl', '<html lang="en"><head><title>Plain</title></head><body><p>Plain</p></body></html>\n')
  w('src/emails/live.tscl', '<script lang="ts">\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  // #2122 review: a page's layout brings its CSS; a stylesheet only a view imports brings its files to dist/client
  w('src/pages/+layout.tscl', '<div class="shell"><slot /></div>\n<style>\n  .shell { padding: 1px; }\n</style>\n')
  w('src/emails/fancy.tscl', "@import './fancy.css'\n<p class=\"fancy\">Fancy</p>\n")
  w('src/emails/fancy.css', '.fancy { background: url(./big.woff2); }\n')
  writeFileSync(resolve(root, 'src/emails/big.woff2'), Buffer.alloc(8192, 7)) // over assetsInlineLimit: a file, not a data: URL
  w('src/pages/api/mail.ts', "import { renderDocument, renderText } from 'clarusjs/views'\n" +
    'export async function GET({ request }: { request: Request }) {\n  const q = new URL(request.url).searchParams\n' +
    "  try {\n    if (q.has('text')) return new Response(await renderText(q.get('view') as never, { name: q.get('name') ?? '' }))\n    return new Response(await renderDocument(q.get('view') as never, { name: q.get('name') ?? '' }, q.has('upper') ? { transform: async (html) => html.toUpperCase() } : {}))\n" +
    '  } catch (e) { return new Response(String((e as Error).message), { status: 500 }) }\n}\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await createBuilder({ root, logLevel: 'silent', configFile: false, plugins: [clarusjs(options)] }).then((b) => b.buildApp())
}, 180_000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

const welcome = (doc: string) => {
  expect(doc).toMatch(/^200 <!doctype html>\n<html><head><meta charset="utf-8"><title>Welcome<\/title><style>[^<]*<\/style><\/head><body>/)
  const css = doc.match(/<style>([^<]*)<\/style>/)![1]!
  // one <style>: the view's rule and its component's, in the build's order (minified in a build, as written in dev)
  expect(doc.match(/<style>/g)).toHaveLength(1)
  expect(css).toMatch(/\.badge\s*\{\s*color:\s*red;?\s*\}[\s\S]*\.title\s*\{\s*font-size:\s*20px;?\s*\}/)
  expect(doc).toContain('<h1 class="title">Hi &lt;Ada&gt;</h1>')
  expect(doc).toMatch(/<span class="badge cl-c-[\w-]+">new<\/span>/)
  expect(doc).toMatch(/<\/body><\/html>$/)
  expect(doc).not.toContain('cl-head')
}

test('the built server renders a view as a document: head, one <style> with its components\' CSS, body', () => {
  welcome(fetchBuilt('/api/mail?view=emails/welcome&name=%3CAda%3E'))
})

test('a view that is a document already gets a doctype, and no <style> without CSS', () => {
  expect(fetchBuilt('/api/mail?view=emails/plain')).toBe('200 <!doctype html>\n<html lang="en"><head><title>Plain</title></head><body><p>Plain</p></body></html>')
})

test('transform() gets the whole document and returns what is sent', () => {
  expect(fetchBuilt('/api/mail?view=emails/plain&upper')).toBe('200 <!DOCTYPE HTML>\n<HTML LANG="EN"><HEAD><TITLE>PLAIN</TITLE></HEAD><BODY><P>PLAIN</P></BODY></HTML>')
})

test('a view with an island is refused', () => {
  expect(fetchBuilt('/api/mail?view=emails/live')).toBe('500 clarusjs: renderDocument("emails/live") rendered an island (live): a document such as an email runs no JavaScript. Render the island\'s state as HTML, or use render() for part of a page')
})

test('a page rendered as a document gets its layout\'s CSS too', () => {
  const doc = fetchBuilt('/api/mail?view=pages/index')
  expect(doc).toMatch(/<style>[^<]*\.shell\s*\{\s*padding:\s*1px/)
  expect(doc).toMatch(/<div class="shell[^"]*">/)
})

test('a file a view\'s own stylesheet links is in the built site', async () => {
  const { existsSync } = await import('node:fs')
  const doc = fetchBuilt('/api/mail?view=emails/fancy')
  const url = doc.match(/url\(([^)]+\.woff2)\)/)?.[1]
  expect(url).toMatch(/^\/assets\//)
  expect(existsSync(resolve(root, 'dist/client', url!.slice(1)))).toBe(true)
})

test('renderText() gives the same view as text, from the built server (#2120)', () => {
  expect(fetchBuilt('/api/mail?view=emails/welcome&name=%3CAda%3E&text')).toBe('200 Hi <Ada>\n========\n\nnew')
})

test('vite dev renders the same document', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ root, logLevel: 'silent', configFile: false, server: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs(options)] })
  await server.listen()
  try {
    const r = await fetch(`http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/api/mail?view=emails/welcome&name=%3CAda%3E`)
    welcome(`${r.status} ${await r.text()}`)
  } finally { await server.close() }
}, 60_000)
