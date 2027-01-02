// #21: `clarusjs check` type-checks a project's .tscl files and reports file.tscl:line:col.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, onTestFinished, test, vi } from 'vitest'
import { check as checkProject } from '../../src/cli/check.ts'
import type { LintContext } from '../../src/compiler/lint.ts'

// Each test runs a whole TypeScript program: a few hundred ms here, but CI runs every package's tests at once on two
// cores, where one went past the default 5 s (#641's CI). 30 s leaves room without hiding a real hang.
vi.setConfig({ testTimeout: 30_000 })

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-cli-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
// These projects name components in one word (badge, card): multi-word-name has its own test, below.
const check = (options: Parameters<typeof checkProject>[0]) => checkProject({ ...options, lint: { 'multi-word-name': 'off', ...options.lint } })

test('a clean project passes', () => {
  const root = project({
    'src/components/badge.tscl': '@input label: string\n<b>{{ label }}</b>\n',
    'src/pages/index.tscl': `@import badge from '../components/badge.tscl'\n<badge [label]="'hi'" />\n`,
  })
  const result = check({ root, typescript })
  expect(result.diagnostics).toEqual([])
  expect(result.exitCode).toBe(0)
})

test('errors are reported per template position, with a text and a JSON form', () => {
  const root = project({
    'src/domain/user.ts': 'export interface User { name: string }\n',
    'src/pages/index.tscl': `@import type { User } from '../domain/user'\n@input user: User\n<h1>{{ user.nmae }}</h1>\n`,
  })
  const result = check({ root, typescript })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 3, column: 13, severity: 'error', code: 'TS2339', message: expect.stringContaining("Property 'nmae' does not exist") },
  ])
  expect(result.text).toMatch(/^src\/pages\/index\.tscl:3:13 error TS2339: Property 'nmae' does not exist/m)
  expect(JSON.parse(result.json)).toEqual(result.diagnostics)
})

test('template syntax errors are reported the same way', () => {
  const root = project({ 'src/pages/index.tscl': '<p>a</p>\n<div>\n  <span>\n' })
  const result = check({ root, typescript })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 3, column: 3, code: 'clarus', message: expect.stringContaining('unclosed <span>') })])
})

test('errors in plain .ts files of the project are reported too', () => {
  const root = project({
    'src/stores/n.ts': 'export const n: number = "x"\n',
    'src/pages/index.tscl': '<p>ok</p>\n',
  })
  const result = check({ root, typescript })
  expect(result.diagnostics).toEqual([expect.objectContaining({ file: 'src/stores/n.ts', line: 1, column: 14, severity: 'error', code: 'TS2322' })])
})

test('untyped parameters in island scripts are fine (scripts are JavaScript)', () => {
  const root = project({
    'src/components/c.tscl': `<script>\n  let xs = state([1])\n  function remove(x) { xs = xs.filter((i) => i !== x) }\n</script>\n<b (click)="remove(1)">{{ xs.length }}</b>\n`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
})

test('a project tsconfig is extended', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noUncheckedIndexedAccess: true } }),
    'src/pages/index.tscl': '@input xs: string[]\n<p>{{ xs[0].length }}</p>\n',
  })
  expect(check({ root, typescript }).diagnostics).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 2, column: 7 })])
})

test('the command line runs check, with --json and an exit code', async () => {
  const { spawnSync } = await import('node:child_process')
  const root = project({ 'src/pages/index.tscl': '@input n: number\n<p>{{ n.foo }}</p>\n' })
  // The project's own TypeScript, as an installed app has: the CLI resolves it from the project, and a temp folder
  // reaches none (pnpm's NODE_PATH supplied one only while nothing else in the workspace named typescript).
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(typescript, resolve(root, 'node_modules/typescript'), 'junction')
  const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', root, '--json'], { encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(JSON.parse(run.stdout)).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 2, column: 9, severity: 'error', code: 'TS2339' })])
  const help = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, '--help'], { encoding: 'utf8' })
  expect(help.stdout).toMatch(/check \[options\] \[dir\]/)
}, 30_000) // two Node processes: slow on Windows runners

test('#23: the type-checking guide shows the real output for its example', () => {
  const guide = readFileSync(resolve(import.meta.dirname, '../../../docs/src/pages/guide/type-checking.md'), 'utf8')
  const sample = guide.match(/\{\{-- src\/pages\/index\.tscl --\}\}\n([\s\S]*?)\n```/)![1]!
  const shown = guide.match(/\$ pnpm check\n([\s\S]*?)\n```/)![1]!
  const root = project({ 'src/nav.ts': `export const nav = [{ title: 'Intro', href: '/intro' }]\n`, 'src/pages/index.tscl': `${sample}\n` })
  const result = check({ root, typescript })
  expect(shown).toBe(`${result.text}\n\n${result.diagnostics.length} error`)
})

test('#31: what load() returns is checked against the page inputs', () => {
  const page = '@input name: string\n@input count: number = 0\n<p>{{ name }} {{ count }}</p>\n'
  const ok = project({
    'src/pages/users/[id].tscl': page,
    'src/pages/users/[id].load.ts': 'export async function load({ params }: { params: Record<string, string> }) {\n  return { name: params.id ?? "" }\n}\n',
  })
  expect(check({ root: ok, typescript }).diagnostics).toEqual([])
  const bad = project({
    'src/pages/users/[id].tscl': page,
    'src/pages/users/[id].load.ts': 'export function load() {\n  return { name: 42 }\n}\n',
  })
  expect(check({ root: bad, typescript }).diagnostics).toEqual([
    { file: 'src/pages/users/[id].tscl', line: 1, column: 1, severity: 'error', code: 'TS2322', message: expect.stringMatching(/^load\(\) returns a value that doesn.t fit this page.s inputs: .*not assignable/s) },
  ])
})

// #2145: a layout's or a component's load() can't answer a request (the server says so only when the page under it
// has no load() of its own, a 500): check says so where the load() is, whatever page uses it
test('#2145: a layout\'s or a component\'s load() that can return a Response is an error in its .load.ts', () => {
  const root = project({
    'src/pages/members/+layout.tscl': '<slot />\n',
    'src/pages/members/+layout.load.ts': 'export function load() {\n  return new Response(null, { status: 404 })\n}\n',
    'src/pages/members/prose.tscl': '<p>Prose</p>\n',
    // a page's own load() may answer: no error
    'src/pages/members/with-load.tscl': '@input name: string = ""\n<p>{{ name }}</p>\n',
    'src/pages/members/with-load.load.ts': 'export function load() {\n  return new Response(null, { status: 404 })\n}\n',
    'src/components/card.tscl': '@input title: string\n<p>{{ title }}</p>\n',
    'src/components/card.load.ts': '// the card\'s data\nexport async function load(): Promise<{ title: string } | Response> {\n  return { title: "x" }\n}\n',
    // one that returns only its inputs (or any, which says nothing) passes
    'src/components/badge.tscl': '@input label: string\n<b>{{ label }}</b>\n',
    'src/components/badge.load.ts': 'export const load = (): any => ({ label: "x" })\n',
    // a type of its own named Response (review): not the HTTP one
    'src/components/quote.tscl': '<script lang="ts">\ntype Response = { title: string }\nconst { title } = defProps<Response>()\n</script>\n<p>{{ title }}</p>\n',
    'src/components/quote.load.ts': 'export function load() {\n  return { title: "ok" }\n}\n',
  })
  const { diagnostics } = check({ root, typescript })
  expect(diagnostics).toEqual([
    { file: 'src/components/card.load.ts', line: 2, column: 1, severity: 'error', code: 'clarus', message: "a component's load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in the page's folder" },
    { file: 'src/pages/members/+layout.load.ts', line: 1, column: 1, severity: 'error', code: 'clarus', message: "a layout's load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in its folder" },
  ])
})

// #2155 review: a load() that a .load.ts re-exports with `export *` is checked as a named one is
test('#2155: a load() re-exported with export * is checked: a page\'s against its inputs, a component\'s for a Response', () => {
  const root = project({
    'src/pages/count.tscl': '@input n: number = 0\n<p>{{ n }}</p>\n',
    'src/pages/count.load.ts': "export * from '../data/count.ts'\n",
    'src/data/count.ts': 'export function load() {\n  return { n: "not a number" }\n}\n',
    'src/components/card.tscl': '@input title: string\n<p>{{ title }}</p>\n',
    'src/components/card.load.ts': "// the card's data\nexport * from './card-data.ts'\n",
    'src/components/card-data.ts': "export * from './card-data-load.ts'\n", // two deep
    'src/components/card-data-load.ts': 'export function load(): { title: string } | Response {\n  return { title: "x" }\n}\n',
    // a module that re-exports no load (or only a namespace) has no loader: nothing generated imports one
    'src/pages/plain.tscl': '<p>Plain</p>\n',
    'src/pages/plain.load.ts': "export * from '../data/other.ts'\nexport * as more from '../data/count.ts'\n",
    'src/data/other.ts': 'export const answer = 42\n',
  })
  const { diagnostics } = check({ root, typescript })
  expect(diagnostics.map((d) => `${d.file}:${d.line}`)).toEqual(['src/components/card.load.ts:2', expect.stringMatching(/^src\/pages\/count\./)])
  expect(diagnostics[0]!.message).toMatch(/never a Response/)
})

// #2164 review: a comment isn't an export, and the error sits at the export * that brings load in, not the first one
test('#2155 review: a commented-out export * or load is no loader; the error is at the export * that provides load', () => {
  const root = project({
    'src/pages/quiet.tscl': '@input n: number = 0\n<p>{{ n }}</p>\n',
    'src/pages/quiet.load.ts': "// export * from './data.ts'\n/* export function load() {} */\nexport const answer = 42\n",
    'src/pages/data.ts': 'export function load() {\n  return { n: "not a number" }\n}\n',
    'src/pages/commented.tscl': '<p>x</p>\n',
    'src/pages/commented.load.ts': "export * from './commented-data.ts'\n",
    'src/pages/commented-data.ts': '// export function load() { return {} }\nexport const other = 1\n',
    'src/components/card.tscl': '@input title: string\n<p>{{ title }}</p>\n',
    'src/components/card.load.ts': "export * from './other.ts'\nexport * from './card-data.ts'\n",
    'src/components/other.ts': 'export const answer = 42\n',
    'src/components/card-data.ts': 'export function load(): { title: string } | Response {\n  return { title: "x" }\n}\n',
  })
  const { diagnostics } = check({ root, typescript })
  expect(diagnostics.map((d) => `${d.file}:${d.line}`)).toEqual(['src/components/card.load.ts:2'])
})

test('#1800: the forms guide\'s "Errors on the page" sample passes: posted typed with Posted<V>', () => {
  const page = [
    '<script lang="ts">',
    '  type Signup = { email: string; address: { city: string } }',
    '  const { posted } = defProps<{ posted?: { values: Partial<Signup>; errors: Record<string, string> } }>()',
    '</script>',
    "<p>{{ posted?.values.email ?? '' }} {{ posted?.errors.email ?? '' }}</p>",
    '',
  ].join('\n')
  const load = (ret: string) => [
    "import type { LoadContext, Posted } from 'clarusjs/server'",
    'type Signup = { email: string; address: { city: string } }',
    `export function load({ posted }: LoadContext) {\n  return { posted: ${ret} }\n}`,
    '',
  ].join('\n')
  // values arrive as the visitor sent them: unknown until you say what they are
  const linked = (files: Record<string, string>) => {
    const root = project(files)
    mkdirSync(resolve(root, 'node_modules'))
    symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
    return root
  }
  const plain = linked({ 'src/pages/signup.tscl': page, 'src/pages/signup.load.ts': load('posted') })
  expect(check({ root: plain, typescript }).diagnostics).toEqual([expect.objectContaining({ code: 'TS2322', message: expect.stringMatching(/^load\(\) returns/) })])
  const typed = linked({ 'src/pages/signup.tscl': page, 'src/pages/signup.load.ts': load('posted as Posted<Partial<Signup>> | undefined') })
  expect(check({ root: typed, typescript }).diagnostics).toEqual([])
})

test('#31: a load exported as export { load } or export { x as load } is checked too', () => {
  const page = '@input name: string\n<p>{{ name }}</p>\n'
  for (const loader of ['const load = () => ({ name: 42 })\nexport { load }\n', 'function get() {\n  return { name: 42 }\n}\nexport { get as load }\n']) {
    expect(check({ root: project({ 'src/pages/a.tscl': page, 'src/pages/a.load.ts': loader }), typescript }).diagnostics).toEqual([
      { file: 'src/pages/a.tscl', line: 1, column: 1, severity: 'error', code: 'TS2322', message: expect.stringMatching(/^load\(\) returns a value that doesn.t fit/) },
    ])
  }
  // exported under another name, it isn't the loader
  expect(check({ root: project({ 'src/pages/a.tscl': page, 'src/pages/a.load.ts': 'const load = () => ({ name: 42 })\nexport { load as other }\n' }), typescript }).diagnostics).toEqual([])
})

test('#192: a load() that may return a Response (a redirect) has only its page inputs checked', () => {
  const page = '@input name: string\n<p>{{ name }}</p>\n'
  const loader = (value: string) => `export function load({ request }: { request: Request }) {\n  if (request.url.endsWith('?x')) return new Response(null, { status: 302, headers: { location: '/' } })\n  return { name: ${value} }\n}\n`
  expect(check({ root: project({ 'src/pages/a.tscl': page, 'src/pages/a.load.ts': loader('"a"') }), typescript }).diagnostics).toEqual([])
  expect(check({ root: project({ 'src/pages/a.tscl': page, 'src/pages/a.load.ts': loader('1') }), typescript }).diagnostics).toEqual([
    { file: 'src/pages/a.tscl', line: 1, column: 1, severity: 'error', code: 'TS2322', message: expect.stringMatching(/^load\(\) returns a value that doesn.t fit/) },
  ])
})

test('#184: href() is typed against the routes through the generated routes.d.ts: a wrong route or a missing param is an error', () => {
  const root = project({
    'src/pages/index.tscl': '<p>home</p>\n',
    'src/pages/guide/holes.md': '# Holes\n',
    'src/pages/releases/[version].tscl': '@input version: string\n<h1>{{ version }}</h1>\n',
    'src/server/links.ts': [
      "import { href } from 'clarusjs/navigation'",
      "export const ok = [href('/'), href('/guide/holes'), href('/releases/[version]', { version: '0.8.0' })]",
      "export const typo = href('/guid/holes')",
      "export const missing = href('/releases/[version]')",
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, typescript })
  expect(readFileSync(resolve(root, '.clarusjs/routes.d.ts'), 'utf8')).toContain('"/releases/[version]": { version: string }')
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/server/links.ts:3 TS2345', 'src/server/links.ts:4 TS2554'])
})

test('#1594: check writes .clarusjs/endpoints.d.ts: each endpoint route and its methods; helpers and loaders are not endpoints', () => {
  const root = project({
    'src/pages/index.tscl': '<p>home</p>\n',
    'src/pages/api/users/[id].ts': 'export const GET = () => new Response()\nexport const PATCH = () => new Response()\n',
    'src/pages/api/helpers.ts': 'export const helper = 1\n',
    'src/pages/index.load.ts': 'export const load = () => ({})\n',
  })
  check({ root, typescript })
  const out = readFileSync(resolve(root, '.clarusjs/endpoints.d.ts'), 'utf8')
  expect(out).toContain('"/api/users/[id]": { GET: typeof import("../src/pages/api/users/[id].ts").GET; PATCH:')
  expect(out).not.toMatch(/helpers|load/)
})

test('#1594: api() is typed against the endpoints through the generated endpoints.d.ts: route, method, params, query, body and answer', () => {
  const root = project({
    'src/pages/index.tscl': '<p>home</p>\n',
    'src/pages/api/users/[id].ts': [
      "import { defineHandler } from 'clarusjs/server'",
      "import { z } from 'zod'",
      'export const PATCH = defineHandler({',
      '  params: z.object({ id: z.coerce.number() }), query: z.object({ notify: z.stringbool().optional() }), body: z.object({ name: z.string() }),',
      '}, ({ params }) => ({ id: params.id, at: new Date() }))',
      "export const GET = () => new Response('x')",
      "export const DELETE = defineHandler({}, () => new Response(null, { status: 204 }))",
      '',
    ].join('\n'),
    'src/pages/api/files/[...path].ts': "import { defineHandler } from 'clarusjs/server'\nexport const GET = defineHandler({}, ({ params }) => ({ path: params.path }))\n",
    'src/server/calls.ts': [
      "import { api } from 'clarusjs/fetch'",
      "export const ok = async () => { const r = await api('/api/users/[id]', 'PATCH', { params: { id: 7 }, query: { notify: 'true' }, body: { name: 'Ada' } }); const at: string = r.at; const id: number = r.id; return [at, id] }",
      "export const typo = () => api('/api/user/[id]', 'GET', { params: { id: '1' } })",
      "export const method = () => api('/api/users/[id]', 'PUT', { params: { id: '1' } })",
      "export const missing = () => api('/api/users/[id]', 'PATCH', { params: { id: 1 } })",
      "export const extra = () => api('/api/users/[id]', 'PATCH', { params: { id: 1 }, body: { name: 'a', age: 1 } })",
      "export const plain = async () => { const v: number = await api('/api/users/[id]', 'GET', { params: { id: '1' } }); return v }",
      "export const rest = async () => { const r = await api('/api/files/[...path]', 'GET', { params: { path: 'a/b' } }); const p: string = r.path; return p }",
      "export const dated = async () => { const r = await api('/api/users/[id]', 'PATCH', { params: { id: 1 }, body: { name: 'a' } }); const d: Date = r.at; return d }",
      "export const noParams = () => api('/api/files/[...path]', 'GET')",
      "export const raw = async () => { const v: number = await api('/api/users/[id]', 'DELETE', { params: { id: '1' } }); return v }",
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../node_modules/zod'), resolve(root, 'node_modules/zod'), 'junction')
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}`)).toEqual([3, 4, 5, 6, 7, 9, 10, 11].map((n) => `src/server/calls.ts:${n}`))
})

test('#22: render() is typed against each view\'s inputs through the generated views.d.ts', () => {
  const root = project({
    'src/components/pill.tscl': '@input text: string\n@input tone: "info" | "tip" = "info"\n<b>{{ text }}</b>\n',
    'src/server/mail.ts': [
      "import { render } from 'clarusjs/views'",
      "export const ok = render('components/pill', { text: 'hi', tone: 'tip' })",
      "export const wrongProp = render('components/pill', { text: 1 })",
      "export const unknown = render('components/pil', {})",
      '',
    ].join('\n'),
  })
  // Like an app that installed clarusjs.
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, typescript })
  expect(existsSync(resolve(root, '.clarusjs/views.d.ts'))).toBe(true)
  expect(result.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/server/mail.ts:3 TS2322', 'src/server/mail.ts:4 TS2345'])
})

// #2234: a view's root takes id, class, role, data-* and aria-*, as the direct render and the runtime do. #2235: props
// may be left out when the view requires none.
test('#2234 #2235: render() takes root attributes, and no props for a view that needs none', () => {
  const root = project({
    'src/emails/welcome.tscl': '@input name: string\n<p>Hi {{ name }}</p>\n',
    'src/emails/doc.tscl': '<p>doc</p>\n',
    'src/emails/opt.tscl': '@input who: string = "you"\n<p>{{ who }}</p>\n',
    'src/server/mail.ts': [
      "import { render, renderDocument, renderText } from 'clarusjs/views'",
      "export const a = render('emails/welcome', { name: 'x', id: 'a', class: 'c', 'data-x': 1, 'aria-label': 'l' })",
      "export const b = render('emails/doc')",
      "export const c = renderDocument('emails/opt')",
      "export const d = renderText('emails/doc')",
      "export const e = render('emails/welcome')",
      "export const f = render('emails/welcome', { name: 'x', nope: 1 })",
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, typescript })
  expect(result.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/server/mail.ts:6 TS2554', 'src/server/mail.ts:7 TS2353'])
})

test('review: views.d.ts is declarations only, so an app tsconfig can include it (noImplicitAny on, relative type imports)', async () => {
  const { spawnSync } = await import('node:child_process')
  const root = project({
    'src/domain/user.ts': 'export interface User { name: string }\n',
    // A JavaScript script with an untyped parameter, and an input typed through a relative @import type.
    'src/components/card.tscl': "@import type { User } from '../domain/user'\n@input user: User\n<script>\n  let n = state(0)\n  function bump(x) { n = n + x }\n</script>\n<b (click)=\"bump(1)\">{{ user.name }} {{ n }}</b>\n",
    'src/server/mail.ts': "import { render } from 'clarusjs/views'\nexport const ok = render('components/card', { user: { name: 'Ada' } })\nexport const bad = render('components/card', { user: { nam: 'Ada' } })\n",
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noImplicitAny: true, noEmit: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', allowImportingTsExtensions: true, skipLibCheck: true }, include: ['src', '.clarusjs/views.d.ts'] }),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  check({ root, typescript })
  const registry = readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')
  expect(registry).not.toContain('virtual/')
  // The app's own tsc, with its own strict settings: only the deliberate mistake is reported.
  const bin = JSON.parse(readFileSync(resolve(typescript, 'package.json'), 'utf8')).bin
  const tsc = resolve(typescript, typeof bin === 'string' ? bin : bin.tsc)
  const run = spawnSync(process.execPath, [tsc, '-p', root, '--pretty', 'false'], { cwd: root, encoding: 'utf8' })
  const errors = run.stdout.split('\n').filter((l) => l.includes('error TS'))
  expect(errors).toHaveLength(1)
  expect(errors[0]).toMatch(/^src\/server\/mail\.ts\(3,.*'nam' does not exist/)
}, 30_000) // a tsc process: slow on Windows runners

test('#161: components from packages are type-checked where they are used (their own imports resolve too)', () => {
  const root = project({
    'node_modules/fake-theme/package.json': JSON.stringify({ name: 'fake-theme', type: 'module', exports: { './*': './src/*' } }),
    'node_modules/fake-theme/src/types.ts': 'export type Config = { name: string }\n',
    'node_modules/fake-theme/src/badge.tscl': '@input count: number\n<b>{{ count }}</b>\n',
    'node_modules/fake-theme/src/layout.tscl': "@import badge from './badge.tscl'\n@import type { Config } from './types.ts'\n@input config: Config\n<main><badge [count]=\"1\" />{{ config.name }}<slot /></main>\n",
    'src/pages/index.tscl': "@import layout from 'fake-theme/layout.tscl'\n@import badge from 'fake-theme/badge.tscl'\n<layout [config]=\"{ name: 'x' }\"><badge [count]=\"'three'\" /></layout>\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:3 TS2322'])
})

test('a JavaScript project\'s jsconfig.json is used like a tsconfig.json', () => {
  const root = project({ 'jsconfig.json': JSON.stringify({ compilerOptions: { strict: true, lib: ['ES2023', 'DOM'] } }), 'src/pages/index.tscl': '<p>hi</p>\n' })
  check({ root, typescript })
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).extends).toBe('../jsconfig.json')
})

test('#102: ~/ and tsconfig paths resolve in templates (components, data) as in the build; errors stay in the template', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM'], allowImportingTsExtensions: true, noEmit: true, paths: { '@/*': ['./src/*'] } } }),
    'src/components/card.tscl': '@input title: string\n<b>{{ title }}</b>\n',
    'src/data/site.ts': "export const name: string = 'x'\n",
    'src/pages/index.tscl': "@import card from '~/components/card.tscl'\n@import { name } from '@/data/site.ts'\n<card [title]=\"name\" />\n<p>{{ name.nope }}</p>\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:4 TS2339'])
})

// #142: page sources (Markdown and the like) are checked too, with errors at the source file's own line.
// A tiny source: its first line is a title the page drops; the rest is template text, passed through.
const pageSource = { extension: '.page', toTscl: (code: string) => `<h1>generated</h1>\n${code.split('\n').slice(1).join('\n')}` }

test('#142: a page source\'s mistyped component prop is reported at file.page:line:col, like the same .tscl page', () => {
  const page = "@import note from '../components/note.tscl'\n<p>intro</p>\n<note [count]=\"'x'\" />\n"
  const root = project({
    'src/components/note.tscl': '@input count: number\n<b>{{ count }}</b>\n',
    'src/pages/as-page.page': `Title line\n${page}`,
    'src/pages/as-tscl.tscl': page,
    'src/notes/ignored.page': 'Not under src/pages: not a page\n<note [count]="1" />\n',
  })
  const result = check({ root, typescript, sources: [pageSource] })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
    'src/pages/as-page.page:4:8 TS2322', // the same place as in the .tscl page, one line down (the title line)
    'src/pages/as-tscl.tscl:3:8 TS2322',
  ])
})

test('#142: a page source\'s .load.ts is paired with it, and its views are in the registry', () => {
  const root = project({
    'src/pages/data.page': 'Title\n@input name: string\n<p>{{ name }}</p>\n',
    'src/pages/data.load.ts': 'export function load() {\n  return { name: 42 }\n}\n',
  })
  const result = check({ root, typescript, sources: [pageSource] })
  expect(result.diagnostics.map((d) => `${d.file} ${d.code}`)).toEqual(['src/pages/data.page TS2322'])
  expect(readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')).toContain('"pages/data"')
})

test('#213: an unknown prop on a component without inputs is an error, like on one with inputs', () => {
  const root = project({
    'src/components/plain.tscl': '<p>plain</p>\n',
    'src/components/with.tscl': '@input label: string\n<p>{{ label }}</p>\n',
    'src/pages/index.tscl': "@import plain from '../components/plain.tscl'\n@import withInput from '../components/with.tscl'\n<plain [speed]=\"1\" />\n<withInput [label]=\"'x'\" [speed]=\"1\" />\n<plain />\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
    'src/pages/index.tscl:3:9 TS2353',
    'src/pages/index.tscl:4:27 TS2353',
  ])
})

test('#99: @type types a component\'s props: checked in the file and where it is used; errors in the type are located', () => {
  const root = project({
    'src/components/card.tscl': '@type User = { name: string; admin: boolean }\n@input user: User\n<p>{{ user.name }} {{ user.nmae }}</p>\n',
    'src/components/broken.tscl': '@type Id = Strng\n@input id: Id\n<p>{{ id }}</p>\n',
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card [user]=\"{ name: 'a', admin: true }\" />\n<card [user]=\"{ name: 'b' }\" />\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
    'src/components/broken.tscl:1:12 TS2552', // Strng: cannot find name, did you mean String?
    'src/components/card.tscl:3:28 TS2339', // user.nmae
    'src/pages/index.tscl:3:8 TS2741', // admin missing
  ])
  expect(readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')).toMatch(/declare namespace __cl_v\d+ \{\n  type User = \{ name: string; admin: boolean \}/)
})

test('#99: @interface and multi-line mapped, conditional and inferred @type types are checked like any TypeScript', () => {
  const root = project({
    'src/components/card.tscl': [
      '@interface Named { name: string }',
      '@interface User<Role = string> extends Named {',
      '  role: Role',
      '}',
      "@type Flags<K extends string> = { [P in K]: boolean }",
      '@type ElementOf<T> = T extends (infer U)[] ? U : never',
      "@input user: User<'admin' | 'guest'>",
      "@input flags: Flags<'dark'>",
      '@input first: ElementOf<number[]>',
      '<p>{{ user.name }} {{ user.role }} {{ flags.dark }} {{ first.toFixed() }} {{ flags.light }}</p>',
      '',
    ].join('\n'),
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<card [user]=\"{ name: 'a', role: 'owner' }\" [flags]=\"{ dark: true }\" [first]=\"1\" />\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([
    'src/components/card.tscl:10 TS2339', // flags.light: not in the mapped type
    'src/pages/index.tscl:2 TS2322', // role 'owner' isn't 'admin' | 'guest'
  ])
})

test('#99: multi-line @input types and function-typed inputs are checked, at their lines', () => {
  const root = project({
    'src/components/picker.tscl': "@input options: {\n  size: 'sm' | 'lg'\n  label?: string\n} = { size: 'sm' }\n@input onPick: (id: string) => void\n<p>{{ options.size }} {{ options.colour }}</p>\n",
    // Template expressions are JavaScript (the build rejects type annotations in them): a wrong value, not a wrong type.
    'src/pages/index.tscl': "@import picker from '../components/picker.tscl'\n<picker [options]=\"{ size: 'xl' }\" [onPick]=\"(id) => id\" />\n<picker [onPick]=\"42\" />\n",
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([
    'src/components/picker.tscl:6 TS2339', // options.colour
    'src/pages/index.tscl:2 TS2322', // size 'xl'
    'src/pages/index.tscl:3 TS2322', // onPick is a function
  ])
})

test('#217: inputs are deeply readonly: mutating one (or its arrays) is a type error; reading and copying are fine', () => {
  const root = project({
    'src/components/c.tscl': [
      '@input user: { name: string; tags: string[] }',
      '<script>',
      '  let copy = state({ ...user, tags: [...user.tags] })',
      "  function edit() { user.name = 'b'; user.tags.push('x'); copy.name = 'ok' }",
      '</script>',
      '<p>{{ user.name }} {{ copy.name }}</p>',
      '',
    ].join('\n'),
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
    'src/components/c.tscl:4:26 TS2540', // user.name: read-only property
    'src/components/c.tscl:4:48 TS2339', // push: not on a readonly array
  ])
})

test('#779: state<T>() starts from a readonly input without a clone or a cast; without <T> it stays readonly', () => {
  const root = project({
    'src/components/c.tscl': [
      '<script lang="ts">',
      '  type Row = { name: string; tags: string[] }',
      '  const { initial } = defProps<{ initial: Row }>()',
      '  let row = state<Row>(initial)',
      "  function edit() { row = { ...row, name: 'b', tags: [...row.tags, 'x'] } }",
      '  let same = state(initial)',
      "  function bad() { same.tags.push('x') }",
      '</script>',
      '<div><input [(value)]="row.name" /><button (click)="edit()">{{ row.tags.length }} {{ same.name }}</button></div>',
      '',
    ].join('\n'),
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([
    'src/components/c.tscl:7 TS2339', // push: same is still readonly (no <Row> given)
  ])
})

test('#219: [(x)] needs @model x and a writable target; a child may assign its @model but not change inside it', () => {
  const root = project({
    'src/components/field.tscl': "@input label: string\n@model value: { text: string } = { text: '' }\n<script>\n  function clear() { value = { text: '' } }\n  function bad() { value.text = 'x' }\n</script>\n<p>{{ label }} {{ value.text }}</p>\n",
    'src/components/form.tscl': [
      '@import field from \'./field.tscl\'',
      '@input fixed: { name: { text: string } }',
      '<script>',
      "  let form = state({ name: { text: '' } })",
      '</script>',
      "<field [label]=\"'ok'\" [(value)]=\"form.name\" />",
      "<field [(label)]=\"form.name.text\" [value]=\"form.name\" />",
      "<field [label]=\"'ro'\" [(value)]=\"fixed.name\" />",
      '<input [(value)]="form.name.text">',
      '',
    ].join('\n'),
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.filter((d) => d.code !== 'one-root').map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([
    'src/components/field.tscl:5 TS2540', // value.text: inside a @model is read-only too
    'src/components/form.tscl:7 TS2322', // [(label)]: label isn't a @model of field
    'src/components/form.tscl:8 TS2540', // fixed is a read-only input
  ])
})

test('state([]) starts an array of anything (scripts are JavaScript: no state<string[]>); custom events are CustomEvent', () => {
  const root = project({
    'src/components/c.tscl': "<script>\n  let log = state([])\n  function add(x) { log = [...log, x] }\n</script>\n<div (rate)=\"add($event.detail)\" (click)=\"add($event.nope)\">{{ log.length }}</div>\n",
  })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.line} ${d.code}`)).toEqual(['5 TS2339']) // only $event.nope on a MouseEvent
})

test('#832 P10: an element\'s events are typed from its own event map (video, audio, body, svg); unknown names stay CustomEvent', () => {
  const root = project({
    'src/components/c.tscl': [
      '<script>',
      '  function f(x) { return x }',
      '</script>',
      '<body (hashchange)="f($event.newURL)" (rate)="f($event.detail)">',
      '  <video (enterpictureinpicture)="f($event.pictureInPictureWindow)" (play)="f($event.nope)"></video>',
      '  <audio (encrypted)="f($event.initDataType)"></audio>',
      '  <svg (hashchange)="f($event.newURL)"><circle (hashchange)="f($event.newURL)" (click)="f($event.clientX)" /></svg>',
      '</body>',
      '',
    ].join('\n'),
  })
  // only $event.nope on play (an Event) and the circle's hashchange (not an SVG element's event: a CustomEvent)
  expect(check({ root, typescript }).diagnostics.filter((d) => d.code.startsWith('TS')).map((d) => `${d.line}:${d.column} ${d.code}`)).toEqual(['5:86 TS2339', '7:71 TS2339'])
})

// Review fixes for #212.
test('review: a symlinked root; a converted page importing a package component is still checked through it', () => {
  const real = project({
    'node_modules/ui/package.json': '{ "name": "ui" }',
    'node_modules/ui/card.tscl': '@input n: number\n<b>{{ n }}</b>\n',
    'src/pages/a.page': "title\n<card [n]=\"'x'\" />\n",
  })
  const link = `${real}-link`
  symlinkSync(real, link, 'junction')
  onTestFinished(() => rmSync(link, { force: true })) // the link only: the setup removes the temp project (#436)
  const addsImport = { extension: '.page', toTscl: (code: string) => `@import card from 'ui/card.tscl'\n${code.split('\n').slice(1).join('\n')}` }
  expect(check({ root: link, typescript, sources: [addsImport] }).diagnostics.map((d) => `${d.file} ${d.code}`)).toEqual(['src/pages/a.page TS2322'])
})

test('review: aliases to components outside the project, and exact aliases naming a .tscl file, resolve for checking', () => {
  const root = project({
    'app/tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM'], allowImportingTsExtensions: true, noEmit: true, paths: { '@theme/*': ['../theme/*'], '@card.tscl': ['./src/components/card.tscl'] } } }),
    'app/src/components/card.tscl': '@input n: number\n<b>{{ n }}</b>\n',
    'theme/badge.tscl': '@input label: string\n<i>{{ label }}</i>\n',
    'app/src/pages/index.tscl': "@import badge from '@theme/badge.tscl'\n@import card from '@card.tscl'\n<badge [label]=\"1\" />\n<card [n]=\"'x'\" />\n",
  })
  const result = check({ root: resolve(root, 'app'), typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:3 TS2322', 'src/pages/index.tscl:4 TS2322'])
})

test('review: [(x)] checks the child\'s model type can be written back into the parent\'s target', () => {
  const root = project({
    'src/components/field.tscl': '@model value: string | number = 0\n<p>{{ value }}</p>\n',
    'src/pages/index.tscl': "@import field from '../components/field.tscl'\n<script>\n  let form = state({ name: 'a' })\n</script>\n<field [(value)]=\"form.name\" />\n",
  })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:5 TS2322'])
})

// #304: lint rules, as warnings that don't fail check unless --strict (or a rule is raised to 'error').
test('lint findings are warnings: reported at their place, exit code 0', () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Home</h1>\n<img src="/a.png" />\n' })
  const result = check({ root, typescript })
  expect(result.diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 2, column: 1, severity: 'warning', code: 'img-alt', message: expect.stringContaining('<img> without alt'), id: 'CL0083', url: 'https://clarusjs.com/errors/CL0083' },
  ])
  expect(result.exitCode).toBe(0)
  expect(result.text).toMatch(/^src\/pages\/index\.tscl:2:1 warning img-alt: <img> without alt/m)
})

test('strict: warnings fail too', () => {
  const root = project({ 'src/pages/index.tscl': '<img src="/a.png" />\n' })
  expect(check({ root, typescript, strict: true }).exitCode).toBe(1)
})

test("the plugin's lint option turns rules off or raises them to errors", () => {
  const root = project({ 'src/pages/index.tscl': '<img src="/a.png" />\n<button></button>\n' })
  const result = check({ root, typescript, lint: { 'img-alt': 'off', 'accessible-name': 'error' } })
  expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([['accessible-name', 'error']])
  expect(result.exitCode).toBe(1)
})

test('only .tscl files are linted (a Markdown page is its source, not generated template text); a syntax error is one error', () => {
  const md = { extension: '.md', toTscl: () => '@input title: string\n<img src="/a.png" />\n' }
  const root = project({ 'src/pages/guide.md': '# Guide\n', 'src/pages/index.tscl': '<p>a</p>\n<div>\n' })
  const result = check({ root, typescript, sources: [md] })
  expect(result.diagnostics.map((d) => [d.file, d.code])).toEqual([['src/pages/index.tscl', 'clarus']])
})

test("a project's own lint rules run in check", () => {
  const root = project({ 'src/pages/index.tscl': '<p style="color: red">a</p>\n' })
  const noInlineStyle = { name: 'no-inline-style', check: ({ elements, report }: LintContext) => { for (const el of elements) { const s = el.attrs.find((a) => a.name === 'style'); if (s) report(s.start, 'inline style') } } }
  expect(check({ root, typescript, lintRules: [noInlineStyle] }).diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 1, column: 4, severity: 'warning', code: 'no-inline-style', message: 'inline style' },
  ])
})

test('#458 automatic imports: a component used by name is checked like an imported one', () => {
  const root = project({
    'src/components/forms/text-field.tscl': '@input label: string\n<b>{{ label }}</b>\n',
    'src/components/a/date-field.tscl': '<i></i>\n',
    'src/components/b/date-field.tscl': '<i></i>\n',
    'src/pages/index.tscl': `<text-field [label]="'ok'" />\n<forms-text-field [label]="1" />\n<my-widget></my-widget>\n`,
    'src/pages/other.tscl': '<p>\n  <date-field />\n</p>\n',
  })
  const result = check({ root, typescript })
  expect(result.diagnostics).toEqual([
    expect.objectContaining({ file: 'src/pages/index.tscl', line: 2, code: 'TS2322' }), // a number for a string input
    expect.objectContaining({ file: 'src/pages/other.tscl', line: 2, column: 3, code: 'clarus', message: expect.stringMatching(/<date-field> could be/) }),
  ])
  // Off: the tags are plain HTML again.
  expect(check({ root, typescript, components: { auto: false } }).diagnostics).toEqual([])
})

test('fix: lint fixes are written to the .tscl files, and what they fixed is no longer reported', () => {
  const pair = '@input a: string\n<h3>{{ a }}</h3>\n<p><slot /></p>\n'
  const root = project({
    'src/components/pair.tscl': pair,
    'src/pages/index.tscl': `@import pair from '../components/pair.tscl'\n<section><pair [a]="'x'">y</pair></section>\n`,
  })
  expect(check({ root, typescript }).diagnostics.map((d) => d.code)).toEqual(['one-root'])
  expect(readFileSync(resolve(root, 'src/components/pair.tscl'), 'utf8')).toBe(pair) // not without fix
  const result = check({ root, typescript, fix: true })
  expect(result.diagnostics).toEqual([])
  expect(result.fixed).toEqual(['src/components/pair.tscl'])
  expect(readFileSync(resolve(root, 'src/components/pair.tscl'), 'utf8')).toBe('@input a: string\n<div>\n<h3>{{ a }}</h3>\n<p><slot /></p>\n</div>\n')
})

test('#809 review: fix: a root <fragment> becomes a <div> through its own closing tag; a comment and a declaration after it stay', () => {
  const root = project({
    'src/components/note.tscl': '<fragment><p>x</p></fragment >\n{{-- note --}}\n',
    'src/components/named.tscl': '<fragment>{{-- </fragment> --}}<p>{{ a }}</p></fragment>\n@input a: string\n',
  })
  const result = check({ root, typescript, fix: true })
  expect(result.fixed?.sort()).toEqual(['src/components/named.tscl', 'src/components/note.tscl'])
  expect(result.diagnostics).toEqual([])
  expect(readFileSync(resolve(root, 'src/components/note.tscl'), 'utf8')).toBe('<div><p>x</p></div>\n{{-- note --}}\n')
  expect(readFileSync(resolve(root, 'src/components/named.tscl'), 'utf8')).toBe('<div>{{-- </fragment> --}}<p>{{ a }}</p></div>\n@input a: string\n')
})

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('#review: fix: a file it cannot write is reported, with its path', async () => {
  const { chmodSync } = await import('node:fs')
  const root = project({ 'src/components/pair.tscl': '<h3>a</h3>\n<p>b</p>\n' })
  chmodSync(resolve(root, 'src/components/pair.tscl'), 0o444)
  const result = check({ root, typescript, fix: true })
  expect(result.fixed).toEqual([])
  expect(result.diagnostics).toContainEqual(expect.objectContaining({ file: 'src/components/pair.tscl', code: 'fix', severity: 'error', message: expect.stringMatching(/^--fix could not write src\/components\/pair\.tscl: /) }))
})

test('a library component used only by name is type-checked like an imported one', () => {
  const root = project({
    'node_modules/@acme/ui/package.json': JSON.stringify({ name: '@acme/ui', exports: { './*': './src/*' }, clarusjs: { components: './src', prefix: 'acme' } }),
    'node_modules/@acme/ui/src/badge.tscl': '@input label: string\n<b>{{ label }}</b>\n',
    'src/pages/index.tscl': `<acme-badge [label]="'ok'" />\n<acme-badge [lable]="'typo'" />\n`,
  })
  const result = check({ root, typescript, components: { libraries: ['@acme/ui'] } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:2 TS2561'])
})

test('#444: (submit.prevent) types $event as the submit, and $values as the form\'s fields; a field that isn\'t there is fine', () => {
  const root = project({
    'src/pages/index.tscl': `<script>
  let sent = state('')
</script>
<form (submit.prevent)="sent = String($values.email) + $event.submitter?.id">
  <input name="email" (keydown.enter.prevent)="sent = $event.key">
</form>
`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
  const wrong = project({
    'src/pages/index.tscl': `<script>
  let n = state(0)
</script>
<form (submit.prevent)="n = $event.key"></form>
`,
  })
  expect(check({ root: wrong, typescript }).diagnostics).toEqual([
    expect.objectContaining({ line: 4, code: 'TS2339', message: expect.stringContaining("'key' does not exist on type 'SubmitEvent & { target: any; currentTarget: HTMLFormElement; }'") }), // the event itself, not a helper's name
  ])
})

test('#444: check reports a modifier that isn\'t one, where it is written, as the compiler does', () => {
  const root = project({
    'src/pages/index.tscl': `<script>
  let n = state(0)
</script>
<form (submit.prevnt)="n++"></form>
`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    expect.objectContaining({ file: 'src/pages/index.tscl', line: 4, column: 7, code: 'clarus', message: expect.stringContaining('unknown modifier .prevnt') }),
  ])
})

test('#585: @for let aliases are typed as what they name; an inner $index on an outer list is reported', () => {
  const root = project({
    'src/pages/index.tscl': `<script>
  let order = state({ sections: [{ title: '', items: [{ name: '' }] }] })
</script>
@for (section of order.sections; track $index; let s = $index, last = $last) {
  @for (item of section.items; track $index) {
    <input [(value)]="order.sections[s].items[$index].name">
    <b>{{ s.toFixed(0) }}{{ last ? '!' : '' }}{{ s.length }}</b>
  }
}
`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    // #845 N4: the outer rows, kept by position, rebuild their inner rows on a reorder
    expect.objectContaining({ line: 4, code: 'clarus', severity: 'warning', message: expect.stringContaining('@for tracked by $index keeps rows by position') }),
    expect.objectContaining({ line: 7, code: 'TS2339', message: expect.stringContaining("'length' does not exist on type 'number'") }),
  ])
  const wrong = project({
    'src/pages/index.tscl': `<script>
  let order = state({ sections: [{ items: [{ name: '' }] }] })
</script>
@for (section of order.sections; track $index) {
  @for (item of section.items; track $index) {
    <input [(value)]="order.sections[$index].items[$index].name">
  }
}
`,
  })
  expect(check({ root: wrong, typescript }).diagnostics).toEqual([
    expect.objectContaining({ line: 6, code: 'clarus', message: expect.stringContaining("$index here is the inner @for's, not the one over order.sections") }),
  ])
})

test('#432: check reports TypeScript syntax in a <script> where it is, as the compiler does', () => {
  const at = (script: string) => {
    const root = project({ 'src/pages/index.tscl': `<script>\n  import { request } from 'clarusjs/fetch'\n  let n = state(0)\n${script}\n</script>\n<p>{{ n }}</p>\n` })
    return check({ root, typescript }).diagnostics.map((d) => `${d.line}:${d.column} ${d.code} ${d.message}`)
  }
  expect(at("  const csv = () => request<string>('/a')")).toEqual([expect.stringMatching(/^4:21 clarus TypeScript syntax in a <script> \(scripts are JavaScript\): a type argument/)])
  expect(at('  let m: number = 1')).toEqual([expect.stringMatching(/^4:8 clarus .*a type annotation/)])
  expect(at('  const v = n as number')).toEqual([expect.stringMatching(/^4:15 clarus .*an as cast/)])
})

// What the build rejects, check reports: the compiler's own rules (here, a slot inside a component in an island) run too.
test('errors only the compiler finds (a slot inside component content in an island) are reported, as the build would', () => {
  const root = project({
    'src/components/box.tscl': '<div><slot /></div>\n',
    'src/components/menu-bar.tscl': `@import box from './box.tscl'\n<script>\n  let n = state(0)\n</script>\n<nav>\n  <button type="button" (click)="n++">{{ n }}</button>\n  <box><slot /></box>\n</nav>\n`,
  })
  const result = check({ root, typescript })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([
    { file: 'src/components/menu-bar.tscl', line: 7, column: 8, severity: 'error', code: 'clarus', message: expect.stringContaining('<slot /> goes outside'), id: 'CL0035', url: 'https://clarusjs.com/errors/CL0035' },
  ])
})

test('a child of an island with a <script server> is an error, as the build reports it; used by a static page it is fine', () => {
  const child = `<script server>\n  const at = 'build time'\n</script>\n<p>{{ at }}</p>\n`
  const island = `@import serverNote from '../components/server-note.tscl'\n<script>\n  let n = state(0)\n</script>\n<div>\n  <button type="button" (click)="n++">{{ n }}</button>\n  <server-note />\n</div>\n`
  const root = project({ 'src/components/server-note.tscl': child, 'src/components/note-island.tscl': island })
  const result = checkProject({ root, typescript })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([
    { file: 'src/components/server-note.tscl', line: 1, column: 1, severity: 'error', code: 'clarus', message: expect.stringContaining('<script server> runs on the server only, and this component renders in the browser'), id: 'CL0029', url: 'https://clarusjs.com/errors/CL0029' },
  ])
  // The same child under a static page only: rendered on the server, so nothing to report.
  const fine = project({ 'src/components/server-note.tscl': child, 'src/pages/index.tscl': `@import serverNote from '../components/server-note.tscl'\n<server-note />\n` })
  expect(checkProject({ root: fine, typescript }).diagnostics).toEqual([])
})

test('multi-word-name warns about a one-word component name, and --strict fails on it', () => {
  const root = project({
    'src/components/badge.tscl': '<b>hi</b>\n',
    'src/pages/index.tscl': `@import badge from '../components/badge.tscl'\n@import uiBadge from '../components/badge.tscl'\n<badge />\n<ui-badge />\n`,
  })
  const result = checkProject({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.severity} ${d.code}`)).toEqual(['src/pages/index.tscl:1 warning multi-word-name'])
  expect(result.exitCode).toBe(0)
  expect(checkProject({ root, typescript, strict: true }).exitCode).toBe(1)
})

test("@transition's name and options are type-checked (a misspelt option, a name that isn't a string)", () => {
  const island = (wrapper: string) => `<script>\n  let open = state(true)\n</script>\n<div>\n  <button type="button" (click)="open = !open">Toggle</button>\n  ${wrapper}\n</div>\n`
  const files = {
    'src/components/typo-panel.tscl': island("@transition ('fade', { mod: 'out-in' }) { @if (open) { <p>A</p> } }"),
    'src/components/number-panel.tscl': island('@transition (42) { @if (open) { <p>A</p> } }'),
    'src/components/good-panel.tscl': island("@transition ('fade', { mode: 'out-in', appear: true, duration: { enter: 200 } }) { @if (open) { <p>A</p> } }"),
    // #909: around an @await too
    'src/components/await-panel.tscl': island("@transition ('fade', { mod: 'out-in' }) { @await (Promise.resolve(1)) { <p>…</p> } @then (n) { <p>{{ n }}</p> } }"),
  }
  const root = project(files)
  // An app has clarusjs installed: its clarusjs/motion types are what the options are checked against.
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const found = check({ root, typescript }).diagnostics
  const at = (file: string) => found.filter((d) => d.file === `src/components/${file}`).map((d) => `${d.line}:${d.column} ${d.code}`)
  expect(at('typo-panel.tscl')).toEqual([`6:${'  @transition (\'fade\', { '.length + 1} TS2561`])
  expect(at('number-panel.tscl')).toEqual([`6:${'  @transition ('.length + 1} TS2345`])
  expect(at('good-panel.tscl')).toEqual([])
  expect(at('await-panel.tscl')).toEqual([`6:${'  @transition (\'fade\', { '.length + 1} TS2561`])
})

test('#602: .clarusjs/env.d.ts (the env option\'s types) is part of the checked program', () => {
  const root = project({
    'src/components/api-link.tscl': '<script>\n  const size = state(import.meta.env.VITE_CL_API.length)\n</script>\n<p>{{ size }}</p>\n',
    '.clarusjs/env.d.ts': 'interface ImportMetaEnv {\n  readonly VITE_CL_API: string\n}\ninterface ImportMeta {\n  readonly env: ImportMetaEnv\n}\n',
  })
  expect(checkProject({ root, typescript }).diagnostics).toEqual([])
})

test("#602: check reads the project's envPrefix for server-env-in-browser", () => {
  const root = project({ 'src/components/api-link.tscl': '<script>\n  const url = state(import.meta.env.PUBLIC_API)\n</script>\n<p>{{ url }}</p>\n' })
  expect(checkProject({ root, typescript }).diagnostics.map((d) => d.code)).toContain('server-env-in-browser')
  expect(checkProject({ root, typescript, envPrefix: 'PUBLIC_' }).diagnostics.map((d) => d.code)).not.toContain('server-env-in-browser')
})

test("@transition's arguments are type-checked around a @for too", () => {
  const root = project({ 'src/components/list-panel.tscl': "<script>\n  let xs = state([1])\n</script>\n<ul>\n  @transition ('list', { apear: true }) { @for (x of xs; track x) { <li>{{ x }}</li> } }\n</ul>\n" })
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.line} ${d.code}`)).toEqual(['5 TS2561'])
})

test('a client route renders in the browser: a <script server> in it, or in a component it uses, is an error; as a static page it is fine', () => {
  const page = `@import serverNote from '../../components/server-note.tscl'\n<server-note />\n`
  const note = `<script server>\n  const at = 'build time'\n</script>\n<p>{{ at }}</p>\n`
  const files = { 'src/pages/app/index.tscl': page, 'src/components/server-note.tscl': note }
  const client = checkProject({ root: project(files), typescript, routes: { '/app/*': 'client', '/app': 'client' } })
  expect(client.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/components/server-note.tscl:1 clarus'])
  expect(client.diagnostics[0]!.message).toContain('this component renders in the browser (a client route')
  expect(checkProject({ root: project(files), typescript }).diagnostics).toEqual([])
})

test('#734: a JavaScript component\'s props(), model() and events() are typed by their JSDoc, for itself and its parents', () => {
  const card = `<script>
  /**
   * @typedef {object} Props
   * @property {string} name - The person's name.
   * @property {number} [age]
   */
  /** @type {Props} */
  const { name, age = 0 } = defProps()
  /** @type {boolean} */
  let open = defModel(() => false)
  /** @type {{ pick: string }} */
  const emit = defEvents()
</script>
<button (click)="open = !open; emit('pick', name)">{{ name.toUpperCase() }} {{ age.toFixed(0) }}</button>
`
  const ok = project({ 'src/components/person-card.tscl': card, 'src/pages/index.tscl': `@import personCard from '../components/person-card.tscl'\n<script>\n  let last = state('')\n</script>\n<personCard [name]="'Ada'" [age]="36" (pick)="last = $event.toUpperCase()" />\n` })
  expect(check({ root: ok, typescript }).diagnostics).toEqual([])
  // Inside it: an event sent with the wrong type; from a parent: a prop of the wrong type, and one it doesn't have
  const badInside = card.replace("emit('pick', name)", 'emit(\'pick\', 1)')
  const bad = project({ 'src/components/person-card.tscl': badInside, 'src/pages/index.tscl': `@import personCard from '../components/person-card.tscl'\n<personCard [name]="1" [colour]="'red'" />\n` })
  const files = check({ root: bad, typescript }).diagnostics.map((d) => `${d.file}:${d.line}`)
  expect(files).toEqual(expect.arrayContaining(['src/components/person-card.tscl:14', 'src/pages/index.tscl:2']))
})

test('#734: a JavaScript component types its props from a .ts file: an inline import() type, or a JSDoc @import tag', () => {
  for (const card of [
    `<script>\n  /**\n   * @typedef {object} Props\n   * @property {import('../domain/user').User} user\n   */\n  /** @type {Props} */\n  const { user } = defProps()\n</script>\n<p>{{ user.name.toUpperCase() }}</p>\n`,
    `<script>\n  /** @import { User } from '../domain/user' */\n  /** @type {{ user: User }} */\n  const { user } = defProps()\n</script>\n<p>{{ user.name.toUpperCase() }}</p>\n`,
  ]) {
    const files = { 'src/domain/user.ts': 'export interface User { name: string }\n', 'src/components/user-card.tscl': card }
    expect(check({ root: project({ ...files, 'src/pages/index.tscl': `<user-card [user]="{ name: 'Ada' }" />\n` }), typescript }).diagnostics).toEqual([])
    // The imported type is applied, not any: a wrong value from the parent is an error
    expect(check({ root: project({ ...files, 'src/pages/index.tscl': `<user-card [user]="{ name: 1 }" />\n` }), typescript }).diagnostics).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 1 })])
  }
})

test('#768: a TypeScript package whose command isn\'t named tsc (TypeScript 6 as `typescript6`, bin tsc6) still checks', () => {
  const root = project({ 'src/pages/index.tscl': '@input n: number\n<p>{{ n.foo }}</p>\n' })
  const result = check({ root, typescript: resolve(import.meta.dirname, '../../node_modules/typescript6') })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:2 TS2339'])
}, 30_000) // a tsc process: slow on Windows runners

test('#769: under noUnusedParameters, a handler that doesn\'t read $event, $values or $info is not an error', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noUnusedParameters: true, noUnusedLocals: true, noEmit: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', allowImportingTsExtensions: true, skipLibCheck: true } }),
    'src/components/click-counter.tscl': '<script lang="ts">\n  const emit = defEvents<{ bump: number }>()\n  let count = state(0)\n</script>\n\n<div><button (click)="count++; emit(\'bump\', count)">{{ count }}</button>\n<form (submit.prevent)="count = 0"><button>Reset</button></form></div>\n',
    'src/pages/index.tscl': '<script lang="ts">\n  let total = state(0)\n</script>\n\n<click-counter (bump)="total++" />\n<p>{{ total }}</p>\n',
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code} ${d.message}`)).toEqual([])
}, 30_000) // tsc processes: slow on Windows runners

test('#1858: under noUnusedLocals, a page with a layout and no slot fill checks clean (the layout slot type is not reported)', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noUnusedLocals: true, noEmit: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', allowImportingTsExtensions: true } }),
    'src/pages/+layout.tscl': '<main><slot /><aside><slot name="side" /></aside></main>\n',
    'src/pages/about.tscl': '<h1>About</h1>\n',
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code} ${d.message}`)).toEqual([])
}, 30_000) // a tsc process: slow on Windows runners

test('#767: a component whose script only declares props is not an island: its <script server> child checks clean', () => {
  const root = project({
    'src/components/site-shell.tscl': '<script lang="ts">\n  const { path = \'/\' } = defProps<{ path?: string }>()\n</script>\n\n<main><p>{{ path }}</p><slot /><site-footer /></main>\n',
    'src/components/site-footer.tscl': '<script server lang="ts">\n  const year = new Date().getFullYear()\n</script>\n\n<footer>© {{ year }}</footer>\n',
    'src/pages/index.tscl': '<site-shell path="/"><h1>Home</h1></site-shell>\n',
  })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual([])
  // Under a real island it still renders in the browser, and the error stays.
  writeFileSync(resolve(root, 'src/components/site-shell.tscl'), '<script lang="ts">\n  let open = state(false)\n</script>\n\n<main><button (click)="open = !open">{{ open }}</button><site-footer /></main>\n')
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<site-shell />\n')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/components/site-footer.tscl:1 clarus'])
}, 30_000) // tsc processes: slow on Windows runners

// #887: check keeps its generated files and TypeScript's build info between runs, so a second run only rechecks what
// changed (about 1 s of a docs check). What changed, was added or was removed must still be seen.
test('a second check is incremental and sees edited, added and deleted components', () => {
  const root = project({
    'src/components/badge.tscl': '@input label: string\n<b>{{ label }}</b>\n',
    'src/pages/index.tscl': `@import badge from '../components/badge.tscl'\n<badge [label]="'hi'" />\n`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
  expect(existsSync(resolve(root, '.clarusjs/check.tsbuildinfo'))).toBe(true)
  // Edited: the page now passes a number.
  writeFileSync(resolve(root, 'src/pages/index.tscl'), `@import badge from '../components/badge.tscl'\n<badge [label]="1" />\n`)
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line}`)).toEqual(['src/pages/index.tscl:2'])
  // Added: a broken component.
  writeFileSync(resolve(root, 'src/pages/index.tscl'), `@import badge from '../components/badge.tscl'\n<badge [label]="'hi'" />\n`)
  writeFileSync(resolve(root, 'src/components/bad.tscl'), '<b>{{ nope.x }}</b>\n')
  expect(check({ root, typescript }).diagnostics.map((d) => d.file)).toEqual(['src/components/bad.tscl'])
  // Deleted: its generated file goes too, and so does its error.
  rmSync(resolve(root, 'src/components/bad.tscl'))
  expect(check({ root, typescript }).diagnostics).toEqual([])
  expect(existsSync(resolve(root, '.clarusjs/virtual/src/components/bad.tscl.ts'))).toBe(false)
})

test('#894: test files next to components check clean: render (node), x.tscl?render and attach (DOM), with typed props', () => {
  const root = project({
    'src/components/greeting.tscl': "<script lang=\"ts\">\n  import { render } from './helpers.ts'\n  const { name } = defProps<{ name: string }>()\n</script>\n\n<p>Hello, {{ render(name) }}<slot /></p>\n",
    'src/components/helpers.ts': 'export const render = (s: string) => s\n',
    'src/components/counter.tscl': '<script lang="ts">\n  const props = defProps<{ start?: number }>(() => ({ start: 0 }))\n  let count = state(props.start)\n</script>\n\n<button (click)="count++">{{ count }}</button>\n',
    'src/components/greeting.test.ts': [
      "import { render } from './greeting.tscl'",
      "export const a = render({ name: 'Ada', id: 'x', 'data-test': 'y' }, { default: '!' }, { class: 'hero' })",
    ].join('\n') + '\n',
    'src/components/counter.test.ts': [
      "import * as server from './counter.tscl?render'",
      "import * as client from './counter.tscl'",
      "export const html: string | Promise<string> = server.render({ start: 2 }, undefined, { class: 'x' })",
      'export const update = client.attach(document.body, { start: 2 }, undefined)',
    ].join('\n') + '\n',
    'src/components/wrong.test.ts': "import { render } from './greeting.tscl'\nexport const b = render({ name: 42 })\nexport const c = render({ name: 'Ada', nope: true })\n",
  })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/components/wrong.test.ts:2 TS2322', 'src/components/wrong.test.ts:3 TS2353'])
}, 30_000) // a tsc process: slow on Windows runners

// #894·2: x.tscl?render is typed by the component's props too, where a file name may hold a "?" (not on Windows: there
// it keeps the untyped declaration); one removed with its component
test.skipIf(process.platform === 'win32')('#894·2: x.tscl?render types its props; its declaration goes with its component', () => {
  const root = project({
    'src/components/greeting.tscl': '<script lang="ts">\n  const { name } = defProps<{ name: string }>()\n</script>\n\n<p>Hello, {{ name }}</p>\n',
    'src/components/greeting.test.ts': "import * as greeting from './greeting.tscl?render'\nexport const a = greeting.render({ name: 'Ada' })\nexport const b = greeting.render({ name: 42 })\n",
    // #1873 review: a file name with a quote; a component with no required props renders with none
    "src/components/what's-new.tscl": '<script lang="ts">\n  const { tone = \'plain\' } = defProps<{ tone?: string }>()\n</script>\n\n<p>{{ tone }}</p>\n',
    'src/components/news.test.ts': "import * as news from \"./what's-new.tscl?render\"\nexport const c = news.render()\nexport const d = news.render({ tone: 'loud' })\n",
  })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/components/greeting.test.ts:3 TS2322'])
  // #1873 review: under NodeNext (a "type": "module" package) TypeScript adds no extension, so ?render takes the untyped
  // declaration: no error from the declarations themselves, and none for the wrong prop either
  writeFileSync(resolve(root, 'package.json'), '{"type":"module"}')
  writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', strict: true } }))
  expect(check({ root, typescript }).diagnostics).toEqual([])
  rmSync(resolve(root, 'src/components/greeting.test.ts'))
  rmSync(resolve(root, 'src/components/greeting.tscl'))
  check({ root, typescript })
  expect(existsSync(resolve(root, '.clarusjs/virtual/src/components/greeting.tscl?render.ts'))).toBe(false)
}, 30_000)

test('#1048, #776: check reads a template\'s types as written: x! narrows, casts and annotations are checked where they are', () => {
  const at = (template: string) => {
    const root = project({ 'src/pages/index.tscl': `<script lang="ts">\n  let t = state('x')\n  let u = state<{ name: string } | null>(null)\n  const key = (e: KeyboardEvent) => e.key\n</script>\n${template}\n` })
    return check({ root, typescript }).diagnostics.map((d) => `${d.line}:${d.column} ${d.code}`)
  }
  expect(at('<input [value]="u!.name" (input)="t = ($event.target as HTMLInputElement).value" />')).toEqual([])
  expect(at('<p>{{ u.name }}</p>')).toEqual(['6:7 TS18047'])
  expect(at('<p>{{ t as number }}</p>')).toEqual(['6:7 TS2352'])
  expect(at('<input (focus)="(e: FocusEvent) => key(e)" />')).toEqual(['6:40 TS2740']) // FocusEvent isn't a KeyboardEvent
  expect(at('<p [title]="<string>t"></p>')).toEqual(['6:13 clarus'])
  // A handler given as a function keeps its assertion for the checker: cb is unknown, cb as any is a fine handler.
  const cb = (handler: string) => check({ root: project({ 'src/pages/index.tscl': `<script lang="ts">\n  const cb: unknown = () => {}\n</script>\n<button (click)="${handler}">x</button>\n` }), typescript }).diagnostics.map((d) => `${d.line}:${d.column} ${d.code}`)
  expect(cb('cb')).toEqual([expect.stringMatching(/^4:\d+ TS/)])
  expect(cb('cb as any')).toEqual([])
  expect(cb('(cb as () => void)')).toEqual([])
  expect(cb('(/* keep */ cb as () => void)')).toEqual([]) // a comment in the parentheses: still balanced
  expect(cb('(cb) as () => void')).toEqual([])
  expect(cb('cb satisfies () => void')).toContainEqual(expect.stringMatching(/^4:\d+ TS1360/)) // the satisfies is checked too
})

test('an error TypeScript reports without a file (a missing types entry) is reported, and fails the check', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, types: ['no-such-types'] } }),
    'src/pages/index.tscl': '<p>hi</p>\n',
  })
  const result = check({ root, typescript })
  expect(result.diagnostics).toEqual([expect.objectContaining({ file: '.clarusjs/tsconfig.check.json', line: 1, column: 1, code: 'TS2688', message: expect.stringContaining("'no-such-types'") })])
  expect(result.exitCode).toBe(1)
})

test('TypeScript 7.1 with contentMappers in the tsconfig: check runs without the mapper (no TS18068), and still finds errors', () => {
  const files = (template: string) => project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true }, contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }] }),
    'src/pages/index.tscl': `@input n: number\n${template}\n`,
  })
  const beta = resolve(import.meta.dirname, '../../node_modules/typescript')
  expect(check({ root: files('<p>{{ n }}</p>'), typescript: beta })).toMatchObject({ diagnostics: [], exitCode: 0 })
  expect(check({ root: files('<p>{{ n.nope }}</p>'), typescript: beta }).diagnostics.map((d) => `${d.line}:${d.column} ${d.code}`)).toEqual(['2:9 TS2339'])
})

// #874 (3): the compiler's warnings (what compiles but likely isn't meant) are check's too, so --strict, --json, the
// editor and the MCP check see them, not only the build.
test("#874: the compiler's warnings are reported: @for without track in an island, a state changed in place", () => {
  const island = `<script>\n  let items = state([{ id: 1, name: 'a' }])\n  function add() { items?.push({ id: 2, name: 'b' }) }\n</script>\n<ul>\n  <button type="button" (click)="add()">add</button>\n  @for (x of items; track x.id) {\n    <li>{{ x.name }}</li>\n  }\n  @for (item of items) {\n    <li>{{ item.name }}</li>\n  }\n</ul>\n`
  const root = project({ 'src/components/todo-list.tscl': island })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.line} ${d.severity} ${d.code}: ${d.message}`)).toEqual([
    expect.stringMatching(/^3 warning clarus: .*changes items in place/),
    expect.stringMatching(/^10 warning clarus: @for without track/),
  ])
  expect(result.exitCode).toBe(0)
  expect(result.json).toContain('@for without track')
  expect(check({ root, typescript, strict: true }).exitCode).toBe(1)
})

test("#874: a compiler warning lint already reports (one-root) isn't repeated, nor one on a line TypeScript reports", () => {
  const root = project({
    'src/components/two-roots.tscl': '<p>a</p>\n<p>b</p>\n',
    'src/components/typo-list.tscl': `<script>\n  let items = state([{ id: 1 }])\n</script>\n<ul>\n  <button type="button" (click)="items = []">clear</button>\n  @for (item of itemz) {\n    <li>{{ item.id }}</li>\n  }\n</ul>\n`,
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([
    'src/components/two-roots.tscl:2 one-root',
    expect.stringMatching(/^src\/components\/typo-list\.tscl:6 TS/),
  ])
})

// #847 / #850: a page's folder and config layouts wrap it, so its top-level @slot fills are their slots' (as the build).
test("#847: a page filling its folder layout's slot at the top level checks clean", () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><aside><slot name="sidebar" /></aside><main><slot /></main></div>\n',
    'src/pages/index.tscl': "@slot('sidebar') {\n  <p>side</p>\n}\n<h1>Home</h1>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
})

test("#847: a page filling a config layout's slot checks clean; a slot no layout has is still an error", () => {
  const root = project({
    'src/layouts/site.tscl': '<div><nav><slot name="crumbs" /></nav><main><slot /></main></div>\n',
    'src/pages/docs/index.tscl': "@slot('crumbs') {\n  <p>Docs</p>\n}\n<h1>Docs</h1>\n",
    'src/pages/index.tscl': "@slot('sidebar') {\n  <p>side</p>\n}\n<h1>Home</h1>\n",
  })
  const result = check({ root, typescript, layouts: [{ layout: '/src/layouts/site.tscl', include: ['/docs/*'] }] })
  expect(result.diagnostics).toEqual([
    expect.objectContaining({ file: 'src/pages/index.tscl', line: 1, column: 1, severity: 'error', code: 'clarus' }),
  ])
})

test('#847: @layout in a +layout.tscl is reported where it is, as the build fails on it', () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><slot /></div>\n@layout none\n',
    'src/pages/index.tscl': '<h1>Home</h1>\n',
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    expect.objectContaining({ file: 'src/pages/+layout.tscl', line: 2, column: 1, severity: 'error', code: 'clarus', message: expect.stringMatching(/^@layout in a folder layout/) }),
  ])
})

// #862 / #850: a fill for a slot the component doesn't have fails the render, unlocated: check reports it where it is.
test('#862: a fill for a slot the component has no slot for is a located error with the closest name', () => {
  const root = project({
    'src/components/card.tscl': '<div><h2><slot name="title" /></h2><slot /><footer><slot name="footer" /></footer></div>\n',
    'src/components/box.tscl': '<div><slot /></div>\n',
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n@import box from '../components/box.tscl'\n<div>\n<card>\n  @slot('titel') {\n    Hi\n  }\n  @slot('footer') {\n    ok\n  }\n</card>\n<box>\n  @slot(\"aside\") {\n    x\n  }\n</box>\n</div>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 5, column: 9, severity: 'error', code: 'clarus', message: '<card> has no slot "titel": did you mean "title"? (its slots: footer, title)' },
    { file: 'src/pages/index.tscl', line: 13, column: 9, severity: 'error', code: 'clarus', message: "<box> has no named slots: remove @slot('aside'), or put its content in the tag itself for the default slot" },
  ])
})

test('#1964: content in the tag of a component with no default slot is a located error; whitespace and fills alone are fine', () => {
  const root = project({
    'src/components/card.tscl': '<div><h2><slot name="title" /></h2></div>\n',
    'src/components/badge.tscl': '<b>badge</b>\n',
    'src/components/box.tscl': '<div><slot /></div>\n',
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n@import badge from '../components/badge.tscl'\n@import box from '../components/box.tscl'\n<div>\n<card>\n  <p>lost</p>\n</card>\n<badge>new</badge>\n<card>\n  @slot('title') { ok }\n</card>\n<box><p>shown</p></box>\n</div>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 6, column: 3, severity: 'error', code: 'clarus', message: "<card> has no default slot, so the content in its tag isn't shown: put it in one of its slots (@slot('title') { … }; its slots: title)" },
    { file: 'src/pages/index.tscl', line: 8, column: 8, severity: 'error', code: 'clarus', message: "<badge> has no default slot, so the content in its tag isn't shown: it has no slots: remove the content" },
  ])
})

test("#862: a page's fill for a slot its folder layout doesn't have is a located error", () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><aside><slot name="sidebar" /></aside><main><slot /></main></div>\n',
    'src/pages/index.tscl': "@slot('sidebr') {\n  <p>side</p>\n}\n<h1>Home</h1>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 1, column: 7, severity: 'error', code: 'clarus', message: 'its layout src/pages/+layout.tscl has no slot "sidebr": did you mean "sidebar"? (its slots: sidebar)' },
  ])
})

// #850·1: a page's top-level fills go to the innermost layout with each slot, as the build routes them.
test("#850: a page's fills for its outer and inner layouts' slots are typed by each; one neither has is located", () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><aside><slot name="sidebar" [width]="2" /></aside><slot /></div>\n',
    'src/pages/docs/+layout.tscl': '<section><nav><slot name="crumbs" /></nav><slot /></section>\n',
    'src/pages/docs/intro.tscl': "@slot('sidebar', { width }) {\n  <p>{{ width.toFixed(1) }}</p>\n}\n@slot('crumbs') {\n  <p>Docs</p>\n}\n<h1>Intro</h1>\n@slot('sidbar') {\n  x\n}\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/docs/intro.tscl', line: 8, column: 7, severity: 'error', code: 'clarus', message: 'its layouts src/pages/+layout.tscl and src/pages/docs/+layout.tscl have no slot "sidbar": did you mean "sidebar"? (their slots: crumbs, sidebar)' },
  ])
})

// #1732 review: only the innermost layout takes the default slot (the build never routes it outward), so a page whose
// inner layout has no <slot /> can't fill default because the outer one has it.
test("#850: an outer layout's default slot doesn't take a page's default fill", () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><slot /></div>\n',
    'src/pages/docs/+layout.tscl': '<section><nav><slot name="crumbs" /></nav></section>\n',
    'src/pages/docs/intro.tscl': "@slot('crumbs') {\n  <p>Docs</p>\n}\n@slot('default') {\n  <h1>Intro</h1>\n}\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    expect.objectContaining({ file: 'src/pages/docs/intro.tscl', line: 4, severity: 'error', message: expect.stringContaining('"default"') }),
  ])
})

// #850 P2: a folder layout's own top-level fills go to the layouts around it, as the build routes them.
test("#850 P2: a section layout filling its parent's slot checks clean, typed by it; one no layout around it has is located", () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><aside><slot name="sidebar" [width]="2" /></aside><slot /></div>\n',
    'src/pages/docs/+layout.tscl': "@slot('sidebar', { width }) {\n  <p>{{ width.toFixed(1) }}</p>\n}\n<section><nav><slot name=\"crumbs\" /></nav><slot /></section>\n",
    'src/pages/docs/intro.tscl': "@slot('crumbs') {\n  <p>Docs</p>\n}\n<h1>Intro</h1>\n",
    'src/pages/blog/+layout.tscl': "@slot('sidbar') {\n  x\n}\n<section><slot /></section>\n",
    'src/pages/blog/index.tscl': '<h1>Blog</h1>\n',
    'src/pages/shop/+layout.tscl': "@slot('sidebar', { width }) {\n  <p>{{ width.toUpperCase() }}</p>\n}\n<section><slot /></section>\n",
    'src/pages/shop/index.tscl': '<h1>Shop</h1>\n',
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/blog/+layout.tscl', line: 1, column: 7, severity: 'error', code: 'clarus', message: 'its layout src/pages/+layout.tscl has no slot "sidbar": did you mean "sidebar"? (its slots: sidebar)' },
    expect.objectContaining({ file: 'src/pages/shop/+layout.tscl', line: 2, message: expect.stringContaining("'toUpperCase' does not exist on type 'number'") }),
  ])
})

// #1746: check types a folder layout's fills by the slots of every layout around it (generateTs), so it reports a slot
// none of them has without compile()'s layoutSlots, and one an outer layout has checks clean.
test('#1746: a nested folder layout filling a slot no layout around it has is located; an outer layout\'s slot checks clean', () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><aside><slot name="aside" /></aside><slot /></div>\n',
    'src/pages/docs/+layout.tscl': '<section><slot /></section>\n',
    'src/pages/docs/api/+layout.tscl': "@slot('asid') {\n  x\n}\n<article><slot /></article>\n",
    'src/pages/docs/api/index.tscl': '<h1>API</h1>\n',
    'src/pages/docs/guide/+layout.tscl': "@slot('aside') {\n  x\n}\n<article><slot /></article>\n",
    'src/pages/docs/guide/index.tscl': '<h1>Guide</h1>\n',
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/docs/api/+layout.tscl', line: 1, column: 7, severity: 'error', code: 'clarus', message: 'its layouts src/pages/+layout.tscl and src/pages/docs/+layout.tscl have no slot "asid": did you mean "aside"? (their slots: aside)' },
  ])
})

// #833: an island's inputs go to the browser as data (runtime/serialize.ts), so a function passed to one fails the render.
test('#833: a function passed to an island is a located error naming the input', () => {
  const root = project({
    'src/components/picker.tscl': "<script lang=\"ts\">\n  const { onPick, label = 'x' } = defProps<{ onPick?: (v: string) => void; label?: string }>()\n  let n = state(0)\n</script>\n<button type=\"button\" (click)=\"n++; onPick?.('a')\">{{ label }} {{ n }}</button>\n",
    'src/components/plain.tscl': "<script lang=\"ts\">\n  const { format } = defProps<{ format: (n: number) => string }>()\n</script>\n<b>{{ format(1) }}</b>\n",
    'src/pages/index.tscl': "@import picker from '../components/picker.tscl'\n@import plain from '../components/plain.tscl'\n<div>\n  <picker [onPick]=\"(v) => v\" label=\"a\" />\n  <plain [format]=\"(n) => String(n)\" />\n</div>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([
    { file: 'src/pages/index.tscl', line: 4, column: 12, severity: 'error', code: 'clarus', message: expect.stringMatching(/^<picker> is an island: its input onPick can't be a function \(an island's inputs are sent to the browser as data\)/) },
  ])
})

// #850: a project without TypeScript gets a message saying to install it, not a MODULE_NOT_FOUND stack.
test('#850: without typescript installed, check says to install it (and still reports template errors)', () => {
  const root = project({ 'package.json': '{ "name": "app" }\n', 'src/pages/index.tscl': '<p>a</p>\n<div>\n' })
  const result = check({ root })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([
    { file: 'package.json', line: 1, column: 1, severity: 'error', code: 'tsc', message: expect.stringMatching(/^clarusjs check needs TypeScript, and this project has none: install it \(pnpm add -D typescript/) },
    expect.objectContaining({ file: 'src/pages/index.tscl', code: 'clarus', message: expect.stringContaining('unclosed <div>') }),
  ])
})

// #844: the props declarations check generates end with `;`, so a script starting with ( or [ isn't read as a call.
test('#844: a script whose first line starts with ( or [ checks clean', () => {
  const root = project({
    'src/components/paren-list.tscl': "@input n: number\n<script lang=\"ts\">\n  (() => n)()\n  let total = state(0)\n</script>\n<button type=\"button\" (click)=\"total++\">{{ total }}</button>\n",
    'src/components/bracket-list.tscl': "@input n: number\n<script lang=\"ts\">\n  [1, 2].forEach((x) => x + n)\n  let total = state(0)\n</script>\n<button type=\"button\" (click)=\"total++\">{{ total }}</button>\n",
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
})

// #830: with the object form, a script may destructure its own names from props (const { tone, ...rest } = props).
test('#830: destructuring the object form of defProps() in the script checks clean', () => {
  const root = project({
    'src/components/tone-badge.tscl': "<script lang=\"ts\">\n  const props = defProps<{ tone: string; label: string; size?: number }>()\n  const { tone, ...rest } = props\n</script>\n<b [title]=\"tone\">{{ rest.label }}{{ label }}</b>\n",
  })
  // (The template compiler's own error on this script is the compiler's, fixed there: TypeScript's only here.)
  expect(check({ root, typescript }).diagnostics.filter((d) => d.code !== 'clarus')).toEqual([])
})

// #825-3: a style passed to a component takes what an element's [style] takes: a string, an object or an array.
test('#825: a passed [style] may be an object or an array', () => {
  const root = project({
    'src/components/child.tscl': '<div style="color: blue"><slot /></div>\n',
    'src/pages/index.tscl': `@import child from '../components/child.tscl'\n<child [style]="{ fontSize: '2em' }">a</child>\n<child [style]="['margin: 0', { padding: 0 }]">b</child>\n<child style="margin: 0">c</child>\n`,
  })
  expect(check({ root, typescript }).diagnostics).toEqual([])
})

test('#1347: a catch-all that is not its route\'s last segment, or two catch-alls of one folder, are reported on the page', () => {
  const root = project({
    'src/pages/[...slug]/edit.tscl': '<h1>Edit</h1>\n',
    'src/pages/docs/[...a].tscl': '<h1>A</h1>\n',
    'src/pages/docs/[[...b]].tscl': '<h1>B</h1>\n',
    'src/pages/blog/[...slug].tscl': '<h1>Blog</h1>\n',
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.message}`).sort()).toEqual([
    'src/pages/[...slug]/edit.tscl:1:1 [...slug] must be the last segment of /[...slug]/edit (a catch-all takes the rest of the path)',
    'src/pages/docs/[[...b]].tscl:1:1 src/pages/docs/[...a].tscl and src/pages/docs/[[...b]].tscl are both catch-alls of /docs: remove one',
  ])
  expect(result.exitCode).toBe(1)
})

// #833 item 7: an event a component doesn't declare, on its tag, is reported by name with the events it has, once,
// instead of TypeScript's union of every DOM event name.
test('#833: (rtae) on a component with events: "rtae" is not an event of <star-rating>, with the ones it has', () => {
  const root = project({
    'src/components/star-rating.tscl': '<script lang="ts">\n  const emit = defEvents<{ rate: number; \'value-change\': number; close: void }>()\n</script>\n\n<button (click)="emit(\'rate\', 1)">rate</button>\n',
    'src/pages/index.tscl': '<script lang="ts">\n  let n = state(0)\n</script>\n\n<star-rating (rtae)="n = $event" />\n<p>{{ n }}</p>\n',
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const found = check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`)
  expect(found).toEqual(['src/pages/index.tscl:5 "rtae" is not an event of <star-rating>: close, rate, value-change'])
  // Its own events and a DOM event bubbling from what it renders are fine; a component sending none says so.
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<script lang="ts">\n  let n = state(0)\n</script>\n\n<star-rating (value-change)="n = $event" (click)="n++" />\n<plain-box (opne)="n++" />\n<p>{{ n }}</p>\n')
  writeFileSync(resolve(root, 'src/components/plain-box.tscl'), '<div class="box"><slot /></div>\n')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`)).toEqual(['src/pages/index.tscl:6 "opne" is not an event of <plain-box>, which sends none'])
}, 30_000) // tsc processes: slow on Windows runners

// #1737: a native event on a component tag is typed by the component's root element's event map, not HTMLElementEventMap.
test('#1737: (enterpictureinpicture) on a <video>-root component is a PictureInPictureEvent; a <div>-root one is unchanged', () => {
  const root = project({
    'src/components/video-player.tscl': '<video src="a.mp4"></video>\n',
    'src/components/plain-box.tscl': '<div class="box"><slot /></div>\n',
    'src/pages/index.tscl': [
      '<script lang="ts">',
      '  function f(x: unknown) { return x }',
      '</script>',
      '<video-player (enterpictureinpicture)="f($event.pictureInPictureWindow)" (click)="f($event.clientX)" />',
      '<plain-box (click)="f($event.clientX)" (keydown)="f($event.nope)" />',
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:5 TS2339'])
}, 30_000) // tsc processes: slow on Windows runners

// #1590 review: a near miss (TypeScript's TS2820, "Did you mean…") gets the same message, its suggestion not listed
// twice, and a component with many events has every one named (TypeScript shortens long unions unless told not to).
test('#833: (clsoe) and a component with 35 events: every event named, once', () => {
  const many = Array.from({ length: 35 }, (_, i) => `ev${String(i).padStart(2, '0')}: void`).join('; ')
  const root = project({
    'src/components/star-rating.tscl': '<script lang="ts">\n  const emit = defEvents<{ rate: number; \'value-change\': number; close: void }>()\n</script>\n\n<button (click)="emit(\'rate\', 1)">rate</button>\n',
    'src/components/many-events.tscl': `<script lang="ts">\n  const emit = defEvents<{ ${many} }>()\n</script>\n\n<button (click)="emit('ev00')">go</button>\n`,
    'src/pages/index.tscl': '<script lang="ts">\n  let n = state(0)\n</script>\n\n<star-rating (clsoe)="n++" />\n<many-events (nope)="n++" />\n<p>{{ n }}</p>\n',
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const found = check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`)
  const names = Array.from({ length: 35 }, (_, i) => `ev${String(i).padStart(2, '0')}`).join(', ')
  expect(found).toEqual([
    'src/pages/index.tscl:5 "clsoe" is not an event of <star-rating>: close, rate, value-change',
    `src/pages/index.tscl:6 "nope" is not an event of <many-events>: ${names}`,
  ])
}, 30_000) // tsc processes: slow on Windows runners

test('#1597 review: api() types: plain bodies, optional and form bodies, filename params, HEAD, empty answers, readers, export * and destructured exports', () => {
  const root = project({
    'src/pages/index.tscl': '<p>home</p>\n',
    'src/pages/api/posts.ts': [
      "import { defineHandler } from 'clarusjs/server'",
      "import { z } from 'zod'",
      'export const POST = defineHandler({ body: z.object({ name: z.string().optional() }) }, () => ({ ok: true as const, note: undefined as string | undefined }))',
      'export const PUT = defineHandler({ body: z.object({ name: z.string() }) }, () => undefined)',
      'export const DELETE = defineHandler({}, () => (Math.random() > 0.5 ? { gone: true } : undefined))',
      'export const GET = defineHandler({}, () => ({ n: 1 }))',
      '',
    ].join('\n'),
    'src/pages/api/raw.ts': "export const POST = () => new Response('x')\n",
    'src/pages/api/items/[id].ts': "import { defineHandler } from 'clarusjs/server'\nimport { z } from 'zod'\nexport const GET = defineHandler({ params: z.object({ extra: z.string().optional() }) }, () => null)\n",
    'src/pages/api/star.ts': "export * from '../../handlers/star.ts'\n",
    'src/handlers/star.ts': "export const GET = () => new Response('x')\nexport const helper = 1\n",
    'src/pages/api/split.ts': "const h = { GET: () => new Response('x') }\nexport const { GET } = h\n",
    'src/server/calls.ts': [
      "import { api } from 'clarusjs/fetch'",
      "export const plainBody = () => [api('/api/raw', 'POST', { body: { a: 1 } }), api('/api/raw', 'POST', { body: new FormData() })]",
      "export const omitted = () => api('/api/posts', 'POST')",
      "export const empty = () => api('/api/posts', 'POST', { body: {} })",
      "export const form = () => api('/api/posts', 'POST', { body: new FormData() })",
      "export const noId = () => api('/api/items/[id]', 'GET')",
      "export const head = async () => { const v: undefined = await api('/api/posts', 'HEAD'); return v }",
      "export const optional = async () => { const r = await api('/api/posts', 'POST', { body: {} }); const n: string = r.note; return n }",
      "export const nothing = async () => { const v: undefined = await api('/api/posts', 'PUT', { body: { name: 'a' } }); return v }",
      "export const maybe = async () => { const r = await api('/api/posts', 'DELETE'); return r.gone }",
      "export const asResponse = () => api('/api/posts', 'GET', {}, { as: 'response' })",
      "export const star = () => api('/api/star', 'GET')",
      "export const split = () => api('/api/split', 'GET')",
      "const reader = { as: 'response' as const, signal: new AbortController().signal }",
      "export const viaVariable = () => api('/api/posts', 'GET', {}, reader)",
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../node_modules/zod'), resolve(root, 'node_modules/zod'), 'junction')
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.message.slice(0, 90)}`)).toEqual([3, 6, 8, 10, 11, 15].map((n) => expect.stringContaining(`src/server/calls.ts:${n} `)))
})

test('#1599: an optional catch-all param ([[...rest]]) may be left out of api() params; a required one may not', () => {
  const root = project({
    'src/pages/index.tscl': '<p>home</p>\n',
    'src/pages/api/blog/[[...path]].ts': "export const GET = () => new Response('x')\n",
    'src/pages/api/docs/[...slug].ts': "export const GET = () => new Response('x')\n",
    'src/pages/api/[team]/files/[[...path]].ts': "export const GET = () => new Response('x')\n",
    'src/pages/notes/[[...path]].tscl': '<p>notes</p>\n',
    'src/pages/api/twice/[path]/[[...path]].ts': "export const GET = () => new Response('x')\n",
    'src/server/calls.ts': [
      "import { api } from 'clarusjs/fetch'",
      "import { href } from 'clarusjs/navigation'",
      "export const bare = () => api('/api/blog/[[...path]]', 'GET')",
      "export const given = () => api('/api/blog/[[...path]]', 'GET', { params: { path: 'a/b' } })",
      "export const required = () => api('/api/docs/[...slug]', 'GET')",
      "export const mixed = () => api('/api/[team]/files/[[...path]]', 'GET', { params: { team: 't' } })",
      "export const mixedMissing = () => api('/api/[team]/files/[[...path]]', 'GET', { params: {} })",
      "export const page = () => [href('/notes/[[...path]]'), href('/notes/[[...path]]', { path: 'a/b' })]",
      "export const twice = () => api('/api/twice/[path]/[[...path]]', 'GET')",
      '',
    ].join('\n'),
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.message.slice(0, 90)}`)).toEqual([5, 7, 9].map((n) => expect.stringContaining(`src/server/calls.ts:${n} `)))
})

// #777: <icon [name] [map]>: [name] is typed against the map's keys
test('#777: an icon [name] that is not a key of its [map] is a type error at [name]', () => {
  const root = project({
    'src/pages/index.tscl': `<script lang="ts">\n  const ICONS = { home: 'lucide:house', team: 'lucide:users' } as const\n  const tab = (): 'home' | 'gone' => 'home'\n  const ok = (): 'home' | 'team' => 'team'\n</script>\n<p><icon [name]="tab()" [map]="ICONS" /><icon [name]="ok()" [map]="ICONS" /><icon [name]="ok()" [map]="{ home: 'lucide:house' }" /></p>\n`,
  })
  const typed = check({ root, typescript }).diagnostics.filter((d) => d.code.startsWith('TS'))
  expect(typed.map((d) => `${d.line}:${d.column} ${d.code}`)).toEqual(['6:18 TS2345', '6:91 TS2345'])
})

// #873 P8: a folder with nothing to check (a wrong path in CI) fails, saying so, instead of "No errors."
test('#873: no .tscl files or pages under the root is exit code 1, with a message', () => {
  const root = project({ 'README.md': '# not an app\n' })
  const result = check({ root, typescript })
  expect(result.exitCode).toBe(1)
  expect(result.diagnostics).toEqual([])
  expect(result.text).toBe(`no .tscl files or pages under ${root}`)
  expect(result.json).toBe('[]')
})

test('#1669 review: with nothing left to check, the previous run\'s generated files and declarations go too', () => {
  const root = project({ 'src/pages/about.tscl': '<h1>About</h1>\n' })
  expect(check({ root, typescript }).exitCode).toBe(0)
  expect(readFileSync(resolve(root, '.clarusjs/routes.d.ts'), 'utf8')).toContain('/about')
  expect(existsSync(resolve(root, '.clarusjs/virtual'))).toBe(true)
  rmSync(resolve(root, 'src/pages/about.tscl'))
  expect(check({ root, typescript }).exitCode).toBe(1)
  expect(readFileSync(resolve(root, '.clarusjs/routes.d.ts'), 'utf8')).not.toContain('/about')
  expect(existsSync(resolve(root, '.clarusjs/virtual'))).toBe(false)
})

// #870 item 9b: a component's own `id` input met the passed attributes' `id?: string` and became never.
test('#870: an input named like a passed attribute (id, role, lang) takes its own type at the call site', () => {
  const root = project({
    'src/components/user-card.tscl': '<script lang="ts">\n  const props = defProps<{ id: number; role: \'admin\' | \'guest\' }>()\n</script>\n<p>{{ props.id }} {{ props.role }}</p>\n',
    'src/pages/index.tscl': '@import userCard from \'../components/user-card.tscl\'\n<div><userCard [id]="42" role="admin" /></div>\n',
    'src/pages/bad.tscl': '@import userCard from \'../components/user-card.tscl\'\n<div><userCard [id]="\'42\'" role="admin" /></div>\n',
  })
  const result = check({ root, typescript })
  expect(result.text).not.toContain('index.tscl')
  expect(result.text).toMatch(/bad\.tscl:2:\d+ error TS2322: Type 'string' is not assignable to type 'number'/)
})

test("plugin problems (two plugins providing one key, …) are errors on the Vite config", () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n' })
  const result = check({ root, typescript, problems: [{ file: 'vite.config.ts', message: 'clarusjs: clarusjs-a and clarusjs-b both provide app.db' }] })
  expect(result.diagnostics).toEqual([{ file: 'vite.config.ts', line: 1, column: 1, severity: 'error', code: 'plugin', message: 'clarusjs: clarusjs-a and clarusjs-b both provide app.db' }])
  expect(result.exitCode).toBe(1)
})

test('plugin problems are kept when there are no pages to check: the empty-project failure lists them too', () => {
  const root = project({ 'README.md': 'nothing here\n' })
  const result = check({ root, typescript, problems: [{ file: 'vite.config.ts', message: 'clarusjs: x and y both provide app.db' }] })
  expect(result.exitCode).toBe(1)
  expect(JSON.parse(result.json).map((d: { message: string }) => d.message)).toEqual(['clarusjs: x and y both provide app.db'])
})

test('#847·3 (0.38): a (name) folder is a route group, so check no longer warns at it; a page clashing through one is an error', () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n', 'src/pages/(marketing)/pricing.tscl': '<h1>Pricing</h1>\n' })
  const result = check({ root, typescript })
  expect(result.diagnostics.filter((d) => d.code === 'route-group')).toEqual([])
  expect(result.exitCode).toBe(0)
  const clash = check({ root: project({ 'src/pages/pricing.tscl': '<h1>A</h1>\n', 'src/pages/(marketing)/pricing.tscl': '<h1>B</h1>\n' }), typescript })
  expect(clash.exitCode).toBe(1)
  expect(clash.diagnostics.map((d) => d.message).join('\n')).toContain('are both the page /pricing')
})

test('#1724: check warns at a page or endpoint whose name mixes a [param] with other text', () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Hi</h1>\n', 'src/pages/api/[id].task.create.ts': 'export const POST = () => new Response()\n', 'src/pages/api/[id].ts': 'export const GET = () => new Response()\n', 'src/pages/users/[id].load.ts': 'export const load = () => ({})\n', 'src/pages/users/[id].tscl': '<h1>U</h1>\n', 'src/pages/api/[id].helpers.ts': 'export const x = 1\n' })
  const result = check({ root, typescript })
  const found = result.diagnostics.filter((d) => d.code === 'route-segment')
  expect(found.map((d) => [d.file, d.severity])).toEqual([['src/pages/api/[id].task.create.ts', 'warning']])
  expect(found[0]!.message).toContain('[id]/task/create')
  expect(result.exitCode).toBe(0)
})

test('#1716: props destructured from an imported type are typed by it: a misuse inside, a wrong value from a parent, a name it lacks', () => {
  const root = project({
    'src/domain/task.ts': 'export interface Task { title: string; done?: boolean }\n',
    'src/components/item.tscl': `<script lang="ts">\n  import type { Task } from '../domain/task'\n  const { title, done = false } = defProps<Task>()\n</script>\n<p>{{ title.toFixed() }} {{ done }}</p>\n`,
    'src/components/bad.tscl': `<script lang="ts">\n  import type { Task } from '../domain/task'\n  const { owner } = defProps<Task>()\n</script>\n<p>{{ owner }}</p>\n`,
    'src/pages/index.tscl': `@import item from '../components/item.tscl'\n<item [title]="1" />\n`,
  })
  const result = check({ root, typescript })
  const at = (file: string) => result.diagnostics.filter((d) => d.file === file).map((d) => `${d.line} ${d.code} ${d.message.split('\n')[0]}`)
  expect(at('src/components/item.tscl')).toEqual([expect.stringMatching(/^5 TS2551 Property 'toFixed' does not exist on type 'string'/)])
  expect(at('src/pages/index.tscl')).toEqual([expect.stringMatching(/^2 TS2322 Type 'number' is not assignable to type 'string'/)])
  expect(at('src/components/bad.tscl')).toEqual([expect.stringMatching(/^3 TS2339 Property 'owner' does not exist on type 'Task'/)])
})

test("#1725: a route's ./$types gives its params: one route in the folder, Params; several, Params<'[file]'>; a handler's context through Context", () => {
  const root = project({
    'src/pages/api/notes/[id].ts': "import { defineHandler } from 'clarusjs/server'\nimport type { Context } from './$types'\nexport const GET = defineHandler(({ params }: Context) => ({ id: params.id, bad: params.slug }))\n",
    'src/pages/blog/[slug].load.ts': "import type { Params } from './$types'\nexport const load = ({ params }: { params: Params }) => ({ slug: params.slug.toUpperCase(), n: params.page })\n",
    'src/pages/blog/[slug].tscl': '<h1>post</h1>\n',
    'src/pages/shop/index.tscl': '<h1>shop</h1>\n',
    'src/pages/shop/[item].ts': "import type { Params } from './$types'\nexport const GET = ({ params }: { params: Params<'[item]'> }) => Response.json(params.item)\nconst all: Params<'index'> = {}\nconst wrong: Params<'[nope]'> = {}\n",
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction') // as an app has it
  const result = check({ root, typescript })
  const at = (file: string) => result.diagnostics.filter((d) => d.file === file).map((d) => `${d.line} ${d.code}`)
  expect(at('src/pages/api/notes/[id].ts')).toEqual(['3 TS2339']) // params.slug: the route has only id
  expect(at('src/pages/blog/[slug].load.ts')).toEqual(['2 TS2339']) // params.page
  expect(at('src/pages/shop/[item].ts')).toEqual(['4 TS2344']) // '[nope]' isn't a route here
  expect(readFileSync(resolve(root, '.clarusjs/types/src/pages/blog/$types.d.ts'), 'utf8')).toContain('Generated by clarusjs')
})

test("#896·12: ./$types also gives LoadContext and RequestHandler with the route's params: a load() or handler typed by its import alone", () => {
  const root = project({
    'src/pages/notes/[id].load.ts': "import type { LoadContext } from './$types'\nexport const load = ({ params, url }: LoadContext) => ({ id: params.id.toUpperCase(), q: url.search, bad: params.slug })\n",
    'src/pages/notes/[id].tscl': '<h1>note</h1>\n',
    'src/pages/files/[...path].ts': "import type { RequestHandler } from './$types'\nexport const GET: RequestHandler = ({ params }) => Response.json(params.path.split('/'))\nexport const POST: RequestHandler = ({ params }) => Response.json(params.name)\n",
    'src/pages/files/+guard.ts': "import type { GuardContext } from 'clarusjs/server'\nexport const guard = ({ params }: GuardContext<{ path: string }>) => { params.path.length }\n",
  })
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const result = check({ root, typescript })
  const at = (file: string) => result.diagnostics.filter((d) => d.file === file).map((d) => `${d.line} ${d.code}`)
  expect(at('src/pages/notes/[id].load.ts')).toEqual(['2 TS2339']) // params.slug: the route has only id
  expect(at('src/pages/files/[...path].ts')).toEqual(['3 TS2339']) // params.name
  expect(at('src/pages/files/+guard.ts')).toEqual([])
})

test('#1819: an option or export with no effect where it\'s written is reported on its file: a guard without guard and a loader instead of load as errors, a routes or headers pattern matching nothing as warnings', () => {
  const root = project({
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/pages/form.tscl': '<h1>Form</h1>\n',
    'src/pages/form.load.ts': 'export const loader = () => ({})\n',
    'src/pages/admin/index.tscl': '<h1>Admin</h1>\n',
    'src/pages/admin/+guard.ts': 'export const Guard = () => undefined\n',
  })
  const result = check({ root, typescript, routes: { '/acount/*': 'server', '/admin/*': 'server' }, noEffect: { configFile: 'vite.config.ts', headers: { '/nope/*': { 'X-A': 'b' }, '/admin/*': { 'X-A': 'b' } } } })
  expect(result.diagnostics.filter((d) => d.code === 'no-effect').map((d) => `${d.severity} ${d.file}: ${d.message.split(':')[0]}`).sort()).toEqual([
    'error src/pages/admin/+guard.ts: exports Guard, not guard',
    'error src/pages/form.load.ts: exports loader, which nothing reads',
    "warning vite.config.ts: headers",
    "warning vite.config.ts: routes",
  ])
  expect(result.exitCode).toBe(1)
})

test('#1820: check warns about a page folder that misses the root layout another folder has', () => {
  const root = project({
    'src/pages/+layout.tscl': '<div><header>HEADER</header><slot /></div>\n',
    'src/pages/index.tscl': '<h1>Home</h1>\n',
    'src/more/extra.tscl': '<h1>Extra</h1>\n',
  })
  const result = check({ root, typescript, folders: [{ dir: 'src/pages', prefix: '' }, { dir: 'src/more', prefix: '' }] })
  expect(result.diagnostics.filter((d) => d.code === 'no-effect')).toEqual([expect.objectContaining({ file: 'src/more', severity: 'warning', message: expect.stringContaining('src/more has no +layout.tscl') })])
  expect(result.exitCode).toBe(0)
})

test("#1962: an island's content for a slot its component places twice, holding a block, is a warning at the block", () => {
  const root = project({
    'src/components/twice.tscl': '<div><b><slot /></b><i><slot /></i><slot name="one" /></div>\n',
    'src/components/counter-twice.tscl': `@import twice from './twice.tscl'\n<script>let n = state(0)</script>\n<twice><button (click)="n++">{{ n }}</button>@if (n > 1) { <span>many</span> }@slot('one') {@if (n) { <u>x</u> }}</twice>\n`,
    'src/components/plain-twice.tscl': `@import twice from './twice.tscl'\n@input n: number = 0\n<twice>@if (n > 1) { <span>many</span> }</twice>\n`,
    // #1990 review: a slot in the child's @for is placed more than once; a fill that receives data is plain HTML
    'src/components/rows.tscl': '@input items: number[] = [1, 2]\n<ul>@for (x of items; track x) {<li><slot /></li>}<slot name="row" [item]="1" /><slot name="row" [item]="2" /></ul>\n',
    // ...but the branches of an @if render one at a time: one slot each, placed once
    'src/components/either.tscl': '@input wide: boolean = false\n<div>@if (wide) {<b><slot /></b>} @else {<i><slot /></i>}</div>\n',
    'src/components/counter-either.tscl': `@import either from './either.tscl'\n<script>let n = state(0)</script>\n<either><button (click)="n++">{{ n }}</button>@if (n > 1) { <span>many</span> }</either>\n`,
    // ...an @if on $slots alone is fixed, not updated; and a fallback whose slot is filled isn't rendered
    'src/components/counter-fixed.tscl': `@import twice from './twice.tscl'\n<script>let n = state(0)</script>\n<div><button (click)="n++">{{ n }}</button><slot name="extra" /><twice>@if ($slots.extra) { <em>extra</em> }</twice></div>\n`,
    'src/components/framed.tscl': '<div><header><slot name="header"><slot /></slot></header><main><slot /></main></div>\n',
    'src/components/counter-framed.tscl': `@import framed from './framed.tscl'\n<script>let n = state(0)</script>\n<framed><button (click)="n++">{{ n }}</button>@slot('header') {<h2>Title</h2>}@if (n > 1) { <span>many</span> }</framed>\n`,
    'src/components/counter-rows.tscl': `@import rows from './rows.tscl'\n<script>let n = state(0)</script>\n<rows><button (click)="n++">{{ n }}</button>@if (n > 1) { <span>many</span> }@slot('row', { item }) {@if (item > 1) { <u>x</u> }}</rows>\n`,
  })
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.severity}: ${d.message}`)).toEqual([
    expect.stringMatching(/^src\/components\/counter-rows\.tscl:3:45 warning: <rows> places its default slot more than once, so this content is rendered more than once, but its @if updates only in the last copy/),
    expect.stringMatching(/^src\/components\/counter-twice\.tscl:3:46 warning: <twice> places its default slot more than once/),
  ])
  expect(result.exitCode).toBe(0)
})


test('#2051 a page source\'s error with a line and column is reported there; one without, at 1:1', () => {
  const root = project({ 'src/pages/a.page': 'x\n', 'src/pages/b.page': 'y\n' })
  const located = { extension: '.page', toTscl: (_: string, file: string) => { throw file.endsWith('a.page') ? Object.assign(new Error('a.page:3:5 bad'), { line: 3, column: 5 }) : new Error('b.page: bad') } }
  expect(check({ root, typescript, sources: [located] }).diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
    'src/pages/a.page:3:5 clarus',
    'src/pages/b.page:1:1 clarus',
  ])
})
