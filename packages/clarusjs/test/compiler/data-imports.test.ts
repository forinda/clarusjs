// @vitest-environment happy-dom
// #77: data imports in templates.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { parse } from '../../src/compiler/parse.ts'
import { importCode } from '../helpers.ts'

const nav = `export const nav = [{ title: 'Intro', href: '/intro' }, { title: 'Islands', href: '/islands' }]\nexport const site = 'clarusjs'\nexport default { tagline: 'Clear' }\n`
function compileError(source: string): ClarusError {
  try { compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }) } catch (e) { return e as ClarusError }
  throw new Error('expected compile to throw')
}

test('parses brace imports and non-.tscl default imports as data', () => {
  const f = parse(`@import { nav, site as name } from './nav.ts'\n@import meta from './nav.ts'\n@import badge from './badge.tscl'\n<p>x</p>`, 'x.tscl')
  expect(f.dataImports.map((d) => ({ clause: d.clause, from: d.from }))).toEqual([
    { clause: '{ nav, site as name }', from: './nav.ts' },
    { clause: 'meta', from: './nav.ts' },
  ])
  expect(f.imports.map((i) => i.name)).toEqual(['badge'])
})

test('a component without a script renders imported data on the server', async () => {
  const src = `@import { nav, site } from './nav.js'\n@import meta from './nav.js'\n<div><nav>@for (item of nav) {<a [href]="item.href">{{ item.title }}</a>}</nav><p>{{ site }}: {{ meta.tagline }}</p></div>`
  const { render } = await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'data-s', { './nav.js': nav })
  expect(render()).toBe('<div><nav><a href="/intro">Intro</a><a href="/islands">Islands</a></nav><p>clarusjs: Clear</p></div>')
})

test('a component without a script may import node: modules (server-only); its client module stays empty', () => {
  const src = `@import { readFileSync } from 'node:fs'\n<p>{{ typeof readFileSync }}</p>`
  expect(compile(src, { file: 'x.tscl', target: 'server' }).code).toContain(`import { readFileSync } from 'node:fs'`)
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code).toBe('export {}\n')
})

test('an island imports data in the browser too, and node: imports are an error there', async () => {
  const src = `@import { nav } from './nav.js'\n<script>let i = state(0)</script>\n<b (click)="i = (i + 1) % nav.length">{{ nav[i].title }}</b>`
  const client = compile(src, { file: 'x.tscl', target: 'client' }).code
  expect(client).toContain(`import { nav } from './nav.js'`)
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'data-is', { './nav.js': nav })
  const c = await importCode(client, 'data-ic', { './nav.js': nav })
  document.body.innerHTML = s.render()
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, { i: 0 })
  ;(island.querySelector('b') as HTMLElement).click()
  expect(island.textContent).toBe('Islands')
  expect(compileError(`@import { readFileSync } from 'node:fs'\n<script>let n = state(0)</script>\n<b (click)="n++">x</b>`).message)
    .toMatch(/^x\.tscl:1:1 .*node:fs.*browser/)
})

test('#801: inline type specifiers in @import { … } are left out of the module, as TypeScript leaves them out', async () => {
  const src = (clause: string) => `@import ${clause} from './nav.js'\n@input user: { name: string } | null = null\n<p>{{ site }} {{ user ? 'yes' : 'no' }}</p>`
  const server = (clause: string) => compile(src(clause), { file: 'x.tscl', target: 'server' }).code
  expect(server('{ type Nav, site }')).toContain(`import { site } from './nav.js'`)
  expect(server('{ site, type Nav as N, type Other }')).toContain(`import { site } from './nav.js'`)
  expect(server('{ type Nav, site }')).not.toMatch(/\btype\b/)
  // It still renders (the JavaScript parses)
  const { render } = await importCode(server('{ type Nav, site }'), 'data-801', { './nav.js': nav })
  expect(render()).toBe('<p>clarusjs no</p>')
  // Only types: no import at all (the module isn't loaded for nothing; @import type does the same)
  expect(compile(`@import { type Nav } from './nav.js'\n<p>x</p>`, { file: 'x.tscl', target: 'server' }).code).not.toContain('./nav.js')
  // In an island's browser module too
  const island = compile(`@import { type Nav, nav } from './nav.js'\n<script>let i = state(0)</script>\n<b (click)="i++">{{ nav[i].title }}</b>`, { file: 'x.tscl', target: 'client' }).code
  expect(island).toContain(`import { nav } from './nav.js'`)
})

test('#801 review: only inline type modifiers go; a value named type, quoted names and an empty import stay', async () => {
  const server = (clause: string, from = './nav.js') => compile(`@import ${clause} from '${from}'\n<p>x</p>`, { file: 'x.tscl', target: 'server' }).code
  // { type as T }: the value named type, renamed (not a modifier)
  expect(server('{ type as T }')).toContain(`import { type as T } from './nav.js'`)
  // { type as as B }: the type named as, renamed; { type as }: the type named as. Both go.
  expect(server('{ type as as B, site }')).toContain(`import { site } from './nav.js'`)
  expect(server('{ type as, site }')).toContain(`import { site } from './nav.js'`)
  // A quoted export name with a comma is kept as written
  expect(server('{ "a,b" as label }')).toContain(`import { "a,b" as label } from './nav.js'`)
  expect(server('{ "a,b" as label, type Nav }')).toContain(`import { "a,b" as label } from './nav.js'`)
  // @import {} runs the module for its side effects: kept
  expect(server('{}', './register.js')).toContain(`import {} from './register.js'`)
  // The names a value import brings in, for the template's scope: T, not type
  const { render } = await importCode(compile(`@import { type as T } from './nav.js'\n<p>{{ T }}</p>`, { file: 'x.tscl', target: 'server' }).code, 'data-801b', { './nav.js': 'export const type = "kind"\n' })
  expect(render()).toBe('<p>kind</p>')
})

test('#801 review: escaped quotes and comments in a clause stay in their specifier', () => {
  const server = (clause: string) => compile(`@import ${clause} from './nav.js'\n<p>x</p>`, { file: 'x.tscl', target: 'server' }).code
  expect(server(String.raw`{ type Nav, "a\",b" as label }`)).toContain(String.raw`import { "a\",b" as label } from './nav.js'`)
  expect(server(`{ site /* " */, type Nav, other /* " */ }`)).toContain(`import { site /* " */, other /* " */ } from './nav.js'`)
  expect(server(`{ site, /* , */ type Nav }`)).toContain(`import { site } from './nav.js'`)
})

test('#801 review: comment markers inside a quoted name are part of the name', async () => {
  const { importNames } = await import('../../src/compiler/parse.ts')
  expect(importNames('{ "x//y" as z }')).toEqual(['z'])
  expect(importNames(`{ 'a/*b' as c, d /* e */ }`)).toEqual(['c', 'd'])
  const server = compile(`@import { "x//y" as z, type T } from './nav.js'\n<p>{{ z }}</p>`, { file: 'x.tscl', target: 'server' }).code
  expect(server).toContain(`import { "x//y" as z } from './nav.js'`)
})
