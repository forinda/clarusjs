// #2120 P1: template engines, from the app's options and from a plugin, in a real build: render() in an endpoint of
// the built server renders a template through its engine, with an include; and the engine options' mistakes.
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, type PluginOption } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { definePlugin } from '../../src/plugin.ts'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
// the engine modules: a tiny EJS-like one (<%= x %> escaped, <%- include('f') %>) and a Handlebars-like one ({{x}})
const TINY = "import type { EngineRender } from 'clarusjs/views'\n" +
  "const render: EngineRender = (t, data, { load }) => t.replace(/<%- include\\('([^']+)'\\) %>/g, (_, p) => load(p) ?? '').replace(/<%= (\\w+) %>/g, (_, k) => String(data[k]).replace(/</g, '&lt;'))\n" +
  'export default render\n'
const CURLY = "export default (t: string, data: Record<string, unknown>) => t.replace(/\\{\\{(\\w+)\\}\\}/g, (_, k) => String(data[k]))\n"
const fetchBuilt = (path: string) => execFileSync(process.execPath, ['--input-type=module', '-e', `
  const server = await import(process.argv[1])
  const r = await server.default.fetch(new Request('https://x.test' + process.argv[2]))
  console.log(r.status + ' ' + await r.text())
`, pathToFileURL(resolve(root, 'dist/server/index.mjs')).href, path], { encoding: 'utf8' }).trim() // a file URL: import() takes no C:\ path on Windows

const build = (options: Parameters<typeof clarusjs>[0], plugins: PluginOption[] = []) => createBuilder({ root, logLevel: 'silent', configFile: false, plugins: [clarusjs(options), ...plugins] }).then((b) => b.buildApp())

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-engines-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/engines/tiny.ts', TINY)
  w('engines/curly.ts', CURLY) // a plugin's, outside src/
  w('src/emails/welcome.ejs', "<p>Hi <%= name %></p><%- include('./parts/footer.ejs') %>")
  w('src/emails/parts/footer.ejs', '<footer>Thanks</footer>')
  w('src/notes/short.hbs', '<i>{{name}}</i>')
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/api/mail.ts', "import { render } from 'clarusjs/views'\n" +
    "export async function GET({ request }: { request: Request }) {\n  const name = new URL(request.url).searchParams.get('name') ?? ''\n" +
    "  return new Response((await render('emails/welcome', { name })) + (await render('notes/short', { name })))\n}\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const curly = definePlugin({ name: 'curly-engine', clarusjs: { setup(ctx) { ctx.extend({ engines: [{ extension: '.hbs', module: resolve(root, 'engines/curly.ts') }] }) } } })
  await build({ routes: { '/api/*': 'server' }, engines: [{ extension: '.ejs', module: './src/engines/tiny.ts' }] }, [curly])
}, 180_000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('the built server renders an engine\'s template, its include, and a plugin\'s engine\'s', () => {
  expect(fetchBuilt('/api/mail?name=%3CAda%3E')).toBe('200 <p>Hi &lt;Ada></p><footer>Thanks</footer><i><Ada></i>')
})

test('the templates aren\'t files of the built site', async () => {
  const { existsSync } = await import('node:fs')
  expect(['emails/welcome.ejs', 'src/emails/welcome.ejs'].some((f) => existsSync(resolve(root, 'dist/client', f)))).toBe(false)
})

test('an engine\'s mistakes are errors when the plugin is made', () => {
  expect(() => clarusjs({ engines: [{ extension: 'ejs', module: './e.ts' }] })).toThrow('clarusjs: an engine extension must look like ".ejs", got "ejs"')
  expect(() => clarusjs({ engines: [{ extension: '.tscl', module: './e.ts' }] })).toThrow('clarusjs: .tscl files are compiled directly; an engine needs its own extension')
  expect(() => clarusjs({ engines: [{ extension: '.md', module: './e.ts' }], sources: [{ extension: '.md', toTscl: (c) => c }] })).toThrow('clarusjs: .md is a page source\'s extension; an engine needs its own')
  expect(() => clarusjs({ engines: [{ extension: '.ejs', module: '' }] })).toThrow('clarusjs: engines[0] (.ejs) needs a module: the file whose default export renders a template')
})

test('vite dev renders through the engines too, and an edited template is read again', async () => {
  const { createServer } = await import('vite')
  const curly = definePlugin({ name: 'curly-engine', clarusjs: { setup(ctx) { ctx.extend({ engines: [{ extension: '.hbs', module: resolve(root, 'engines/curly.ts') }] }) } } })
  const server = await createServer({ root, logLevel: 'silent', configFile: false, server: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs({ routes: { '/api/*': 'server' }, engines: [{ extension: '.ejs', module: './src/engines/tiny.ts' }] }), curly] })
  await server.listen()
  try {
    const url = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/api/mail?name=Ada`
    expect(await (await fetch(url)).text()).toBe('<p>Hi Ada</p><footer>Thanks</footer><i>Ada</i>')
    writeFileSync(resolve(root, 'src/emails/parts/footer.ejs'), '<footer>Bye</footer>')
    let text = ''
    for (let i = 0; i < 400 && !text.includes('Bye'); i++) { await new Promise((r) => setTimeout(r, 50)); text = await (await fetch(url)).text() }
    expect(text).toBe('<p>Hi Ada</p><footer>Bye</footer><i>Ada</i>')
  } finally {
    writeFileSync(resolve(root, 'src/emails/parts/footer.ejs'), '<footer>Thanks</footer>')
    await server.close()
  }
}, 60_000)
