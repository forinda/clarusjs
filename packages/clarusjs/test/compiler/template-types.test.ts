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
  for (const code of [server, client]) expect(code).not.toMatch(/ as (?!__cl_)|satisfies|!\.|HTMLInputElement|Item\[\]/)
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

test('a handler with types in it is still checked for state changed in place, at its place', () => {
  const src = '<script lang="ts">\n  let items = state<string[]>([])\n</script>\n<button (click)="items.push(\'a\' as string)">{{ items.length }}</button>\n'
  const { warnings } = compile(src, { file: 'w.tscl', target: 'client' })
  expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/^w\.tscl:4:18 /)])
})
