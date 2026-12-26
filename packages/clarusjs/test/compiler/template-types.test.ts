// @vitest-environment happy-dom
// #1048, #776: template expressions and handlers take TypeScript's expression-level type syntax (x!, x as T,
// x satisfies T). The compiler turns it to spaces, as for <script lang="ts">: the output is JavaScript, every error keeps
// its place, and clarusjs check reads the types as written. <T>x is refused: it reads as a tag next to HTML.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const src = `<script lang="ts">
  type Item = { name: string; done?: boolean }
  const { user, items } = defProps<{ user?: { name: string }; items: Item[] }>()
  let t = state('x')
  let open = state<boolean | null>(true)
</script>
<div>
  <p class="name">{{ user!.name }} {{ (t as string).length }} {{ t satisfies string }}</p>
  <input [value]="t as string" title="{{ user!.name }}!" (input)="t = ($event.target as HTMLInputElement).value" />
  @if (open!) { <b>open</b> }
  @for (item of items as Item[]; track item.name!; let i = $index) { <i>{{ item.name! }}{{ i }}</i> }
  <span class="t">{{ t }}</span>
</div>
`

test('!, as and satisfies compile to JavaScript in every expression position, and run', async () => {
  const server = compile(src, { file: 'ts.tscl', target: 'server', clientUrl: '/ts.js' }).code
  const client = compile(src, { file: 'ts.tscl', target: 'client' }).code
  for (const code of [server, client]) expect(code).not.toMatch(/ as (?!__cl_|render \}|attach \})|satisfies|!\.|HTMLInputElement|Item\[\]/)
  const mod = await importCode(server, 'tmpl-ts')
  const html = await mod.render({ user: { name: 'Ada' }, items: [{ name: 'a' }] })
  expect(html).toContain('Ada')
  expect(html).toContain('title="Ada!"')
  expect(html).toContain('<b>open</b>')
  document.body.innerHTML = html
  await attachAll(document.body, async () => importCode(client, 'tmpl-ts-c'))
  const input = document.querySelector('input')!
  input.value = 'typed'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.querySelector('.t')!.textContent).toBe('typed')
})

test('a JavaScript expression is read as JavaScript: a < b > (c) stays two comparisons', async () => {
  const mod = await importCode(compile('@input a: number\n@input b: number\n@input c: number\n<p>{{ a<b>(c) }}</p>\n', { file: 'cmp.tscl', target: 'server' }).code, 'tmpl-cmp')
  expect(await mod.render({ a: 1, b: 2, c: 0 })).toContain('true')
})

test('<T>x is refused, located, saying to write x as T', () => {
  expect(() => compile('@input x: unknown\n<p [title]="<string>x"></p>\n', { file: 'a.tscl', target: 'server' })).toThrow(/a\.tscl:2:\d+ .*<string>x.* x as string/)
})

test('[(value)]="a!.b" is a writable path; [(value)]="a as B" is a located error', () => {
  const field = "@model value: string = ''\n<input [value]=\"value\" (input)=\"value = $event.target.value\" />\n"
  const use = (path: string) => `@import field from './field.tscl'\n<script lang="ts">\n  let form = state<{ b: string } | null>({ b: '' })\n</script>\n<field [(value)]="${path}" />\n`
  expect(compile(field, { file: 'field.tscl', target: 'client' }).code).toBeTruthy()
  const client = compile(use('form!.b'), { file: 'b.tscl', target: 'client' }).code
  expect(client).not.toContain('!')
  expect(() => compile(use('form as any'), { file: 'b.tscl', target: 'client' })).toThrow(/b\.tscl:5:\d+ .*two-way binding/)
})

test('a handler with types in it is still checked for state changed in place, at its place (an optional chain: not compiled to a copy)', () => {
  const src = '<script lang="ts">\n  let items = state<string[]>([])\n</script>\n<button (click)="items?.push(\'a\' as string)">{{ items.length }}</button>\n'
  const { warnings } = compile(src, { file: 'w.tscl', target: 'client' })
  expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^w\.tscl:4:18 /)])
})

// Blanked types must not join two statements (as ts-blank-space does): `m as number\n(f)(n)` is two statements in
// TypeScript, and `m          \n(f)(n)` one call in JavaScript.
// TypeScript itself says how many statements each is (m!\n(f) is one call; `as T\n+1` one sum).
const joins = ['n = m as number\n(globalThis.f)(n)', 'n = m as any\n[0].length', 'n = m satisfies unknown\n`t`', 'n = m!\n(globalThis.f)(n)', 'n = m as number\n+1', 'n = m as number\n-1', 'n = m as number\n/x/g.test(n)', 'class A { x = 1 as number\n[k] = 2 }']

test('stripped types keep statement boundaries as TypeScript reads them: in <script lang="ts"> and in a handler', async () => {
  const { stripTypes, stripExpr } = await import('../../src/compiler/strip-types.ts')
  const { parse } = await import('acorn')
  const ts = (await import('typescript6')).default
  const count = (code: string) => (parse(code, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as { body: { body?: { body: unknown[] } }[] }).body.map((s) => s.body?.body.length ?? 1).join()
  const tsCount = (code: string) => ts.createSourceFile('a.ts', code, ts.ScriptTarget.Latest).statements.map((s) => (ts.isClassDeclaration(s) ? s.members.length : 1)).join()
  expect(joins.map(tsCount)).toEqual(['1,1', '1,1', '1,1', '1', '1', '1', '1', '2'])
  for (const code of joins) {
    for (const out of [stripTypes(code).code, stripExpr(code, true).code]) {
      expect(out.length, code).toBe(code.length)
      expect(count(out), JSON.stringify(out)).toBe(tsCount(code))
    }
  }
  // A statement that goes on past the type is left as it is: (a as T)\n(b) is one call in TypeScript too.
  expect(count(stripTypes('n = (m as any)\n(1)').code)).toBe('1')
})

test('the emitted handler runs as TypeScript reads it', async () => {
  const src = '<script lang="ts">\n  let n = state(0)\n  let m = state<unknown>(5)\n</script>\n<button (click)="n = m as number\n(globalThis as any).seen = n">{{ n }}</button>\n'
  const server = compile(src, { file: 'j.tscl', target: 'server', clientUrl: '/j.js' }).code
  const client = compile(src, { file: 'j.tscl', target: 'client' }).code
  document.body.innerHTML = (await importCode(server, 'join-s')).render({})
  await attachAll(document.body, async () => importCode(client, 'join-c'))
  document.querySelector('button')!.click()
  expect((globalThis as { seen?: unknown }).seen).toBe(5)
})

test('[(value)]="form![\'a .b\']": spaces inside the path\'s string stay, only the ! goes', async () => {
  const field = "@model value: string = ''\n<input [value]=\"value\" (input)=\"value = $event.target.value\" />\n"
  const use = (path: string) => `@import field from './field.tscl'\n<script lang="ts">\n  let form = state<Record<string, string> | null>({ 'a .b': 'spaced', 'a.b': 'dotted' })\n</script>\n<field [(value)]="${path}" />\n`
  expect(compile(field, { file: 'field.tscl', target: 'client' }).code).toBeTruthy()
  const client = compile(use("form!['a .b']"), { file: 'b.tscl', target: 'client' }).code
  expect(client).toContain("['a .b']")
  expect(client).not.toContain("['a.b']")
})

test('an @if condition written <T>x around an @for is a located error in check, not a raw SyntaxError', async () => {
  const { generateTs } = await import('../../src/check/generate.ts')
  const src = '@input x: unknown\n@input items: number[]\n@if (<boolean>x) {\n@for (i of items; track i) { <p>{{ i }}</p> }\n}\n'
  expect(() => { try { generateTs(src, 'a.tscl') } catch (e) { if (e instanceof SyntaxError) throw e } }).not.toThrow()
  expect(() => compile(src, { file: 'a.tscl', target: 'server' })).toThrow(/a\.tscl:3:\d+ .*<boolean>x/)
})

test('a handler function\'s typed range is balanced, with comments and parentheses around it', async () => {
  const { handlerFunction } = await import('../../src/compiler/script.ts')
  const typed = (code: string) => { const f = handlerFunction(code)!; return code.slice(...f.typed) }
  expect(typed('(/* keep */ cb)')).toBe('cb')
  expect(typed('(cb as any)')).toBe('cb as any')
  expect(typed('(cb) as any')).toBe('(cb) as any')
  expect(typed('(/* keep */ cb as any) // note')).toBe('cb as any')
  expect(typed('obj?.save satisfies Handler')).toBe('obj?.save satisfies Handler')
  expect(typed('cb')).toBe('cb')
})
