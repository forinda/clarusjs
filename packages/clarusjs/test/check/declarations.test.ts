// #228: the declarations clarusjs check writes (.clarusjs/views.d.ts, routes.d.ts) type-check on their own under strict
// options, for the test fixtures and the docs site: a malformed generated declaration fails here even when no check
// test reads it.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { exportedMethods } from '../../src/check/endpoint-exports.ts'
import { endpointsDeclaration, routesDeclaration, viewsDeclaration } from '../../src/check/generate.ts'

const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
const projects = ['test/fixtures/site', 'test/fixtures/site-modes', 'test/fixtures/site-cjs', 'test/fixtures/mapper-app', '../docs'].map((p) => resolve(import.meta.dirname, '../..', p))

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.') ? [] : walk(resolve(dir, e.name))) : [resolve(dir, e.name)]))

/** Strict tsc on `views` and `routes` written one level below `root` (like .clarusjs/): errors in those two files. */
function strictErrors(root: string, views: string, routes: string, endpoints = 'export {}\n'): string[] {
  const out = resolve(root, '.clarusjs-strict')
  mkdirSync(out, { recursive: true })
  try {
    writeFileSync(resolve(out, 'views.d.ts'), views)
    writeFileSync(resolve(out, 'routes.d.ts'), routes)
    writeFileSync(resolve(out, 'endpoints.d.ts'), endpoints)
    writeFileSync(resolve(out, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { strict: true, noUnusedLocals: true, noUnusedParameters: true, noEmit: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', allowImportingTsExtensions: true, skipLibCheck: false, types: [] }, // skipLibCheck would skip the .d.ts files themselves
      files: ['views.d.ts', 'routes.d.ts', 'endpoints.d.ts'],
    }))
    const bin = JSON.parse(readFileSync(resolve(typescript, 'package.json'), 'utf8')).bin
    const tsc = resolve(typescript, typeof bin === 'string' ? bin : bin.tsc)
    const run = spawnSync(process.execPath, [tsc, '-p', out, '--pretty', 'false'], { cwd: out, encoding: 'utf8' })
    expect(run.stdout + run.stderr).not.toMatch(/error TS(6053|18003|5083)/) // the files and config were really read
    // Only what's wrong in the generated files: a source file they import is its own project's business.
    return run.stdout.split('\n').filter((l) => /^(views|routes|endpoints)\.d\.ts\(/.test(l))
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

test('the harness reports a malformed declaration (so the checks below can fail)', () => {
  const root = resolve(import.meta.dirname, '../fixtures/site')
  const bad = "declare namespace __cl_v0 {\n  type Unused = string\n  interface Inputs { title: Strin }\n}\ndeclare module 'clarusjs/views' {\n  interface Views { x: __cl_v0.Inputs }\n}\nexport {}\n"
  const errors = strictErrors(root, bad, routesDeclaration([]))
  expect(errors.join('\n')).toMatch(/Strin/)
})

test.each(projects.map((p) => [relative(resolve(import.meta.dirname, '../../..'), p), p]))('%s: views.d.ts and routes.d.ts pass strict tsc', (_, root) => {
  const files = walk(resolve(root, 'src')).map((f) => relative(root, f).replace(/\\/g, '/'))
  const views = files.filter((f) => f.endsWith('.tscl')).map((file) => ({ file, source: readFileSync(resolve(root, file), 'utf8') }))
  expect(views.length).toBeGreaterThan(0)
  const endpoints = endpointsDeclaration(files.filter((f) => /^src\/pages\/.*\.ts$/.test(f) && !/\.(load|d)\.ts$/.test(f)).map((file) => ({ file, methods: exportedMethods(readFileSync(resolve(root, file), 'utf8')) ?? [] })))
  expect(strictErrors(root, viewsDeclaration(views), routesDeclaration(files), endpoints)).toEqual([])
}, 60_000)

test('views.d.ts: a type import from ~/ (src/) is written from .clarusjs/, so it resolves without a paths entry', () => {
  const out = viewsDeclaration([{ file: 'src/components/table.tscl', source: "@import type { Row } from '~/explained.ts'\n@input rows: Row[]\n<p>{{ rows.length }}</p>\n" }])
  expect(out).toContain('import * as __cl_i0 from "../src/explained.ts"')
  expect(out).toContain('import Row = __cl_i0.Row')
  expect(out).not.toContain('~/')
})

test('review (#670): views.d.ts carries a <script lang="ts">\'s own types and type imports, so props<T>() inputs resolve', () => {
  const root = resolve(import.meta.dirname, '../../../docs') // it has src/explained.ts (Row)
  const source = `<script lang="ts">
  import type { Row } from '~/explained.ts'
  interface User { name: string; rows: Row[] }
  const props = defProps<{ user: User; tone?: 'a' | 'b' }>(() => ({ tone: 'a' }))
</script>
<p>{{ props.user.name }}</p>
`
  const out = viewsDeclaration([{ file: 'src/components/user-card.tscl', source }])
  expect(out).toContain('interface User { name: string; rows: Row[] }')
  expect(out).toContain('import * as __cl_i0 from "../src/explained.ts"')
  expect(out).toContain('import Row = __cl_i0.Row')
  expect(strictErrors(root, out, routesDeclaration([]))).toEqual([])
})

test('review (#670): a script type that names a value import with typeof still resolves in views.d.ts', () => {
  const root = resolve(import.meta.dirname, '../../../docs')
  const source = `<script lang="ts">
  import { sidebar } from '~/sidebar.ts'
  interface Props { nav: typeof sidebar }
  const props = defProps<Props>()
</script>
<p>{{ props.nav }}</p>
`
  const out = viewsDeclaration([{ file: 'src/components/nav-card.tscl', source }])
  expect(out).toContain('const sidebar: typeof import("../src/sidebar.ts").sidebar')
  expect(strictErrors(root, out, routesDeclaration([]))).toEqual([])
})

test('#2135: an @import value an @input type names with typeof resolves in views.d.ts too', () => {
  const root = resolve(import.meta.dirname, '../../../docs')
  const source = `@import { STATUS as S } from '~/status-icons'\n@input status: keyof typeof S\n<span><icon [name]="status" [map]="S" /></span>\n`
  const out = viewsDeclaration([{ file: 'src/components/badge.tscl', source }])
  expect(out).toContain('const S: typeof import("../src/status-icons").STATUS')
  expect(strictErrors(root, out, routesDeclaration([]))).toEqual([])
})

test('review (#670): views.d.ts keeps generic, namespace and default type imports, from @import type and from a script', async () => {
  const { mkdtempSync, mkdirSync: mk, writeFileSync: wf } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const root = mkdtempSync(resolve(tmpdir(), 'cl-views-'))
  mk(resolve(root, 'src'))
  wf(resolve(root, 'src/types.ts'), 'export type Box<T> = { value: T }\nexport type User = { name: string }\ntype Def<T = number> = { id: T }\nexport default Def\n')
  const fromScript = `<script lang="ts">
  import type { Box } from '../types.ts'
  import type * as Model from '../types.ts'
  import type Def from '../types.ts'
  const props = defProps<{ item: Box<string>; user: Model.User; def: Def<string> }>()
</script>
<p>{{ props.item.value }}</p>
`
  const fromDirective = "@import type { Box } from '../types.ts'\n@import type * as Model from '../types.ts'\n@import type Def from '../types.ts'\n@input item: Box<number>\n@input user: Model.User\n@input def: Def<string>\n<p>{{ item.value }}</p>\n"
  const out = viewsDeclaration([{ file: 'src/components/a.tscl', source: fromScript }, { file: 'src/components/b.tscl', source: fromDirective }])
  // both views are there (a view whose source doesn't parse is left out, which would check nothing)
  expect(out).toContain('"components/a": __cl_v0.Inputs')
  expect(out).toContain('"components/b": __cl_v1.Inputs')
  expect(strictErrors(root, out, routesDeclaration([]))).toEqual([])
})

test('review (#670): typeof on a namespace value import (import * as theme) resolves in views.d.ts', async () => {
  const { mkdtempSync, mkdirSync: mk, writeFileSync: wf } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const root = mkdtempSync(resolve(tmpdir(), 'cl-views-ns-'))
  mk(resolve(root, 'src'))
  wf(resolve(root, 'src/keys.ts'), "export const themeKey = { name: 'theme' as const }\n")
  const source = `<script lang="ts">
  import * as theme from '../keys.ts'
  const props = defProps<{ key: typeof theme.themeKey }>()
</script>
<p>{{ props.key.name }}</p>
`
  expect(strictErrors(root, viewsDeclaration([{ file: 'src/components/a.tscl', source }]), routesDeclaration([]))).toEqual([])
})
