// @vitest-environment happy-dom
// #825 P5: const attrs = defAttrs<'input'>() takes what a parent passes and places it where the component says
// (<input [...]="attrs" />), not on its root. Since 1.0 every name that isn't a prop passes (attribute values only),
// whatever the type argument (a tag, an element type, any type: check's alone); @attrs is the form without a script.
import { afterEach, expect, test } from 'vitest'
import { compile, ClarusError } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode, unscoped } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2) }).code
const field = `<script lang="ts">
  const { label = '' } = defProps<{ label?: string }>()
  const attrs = defAttrs<'input'>()
</script>
<div class="field"><label for="f">{{ label }}</label><input id="f" [...]="attrs" /></div>
`
let n = 0
async function render(child: string, tag: string) {
  const page = `@import my-field from './field.tscl'\n<main>${tag}</main>\n`
  const { render } = await importCode(server(page, 'page.tscl'), `da${n++}`, { './field.tscl': server(child, 'field.tscl') }, true)
  return unscoped(await render({}))
}

test('#825 P5: the passed attributes land where the component places them, not on its root; the element\'s own names pass', async () => {
  const html = await render(field, '<my-field label="Email" autocomplete="email" maxlength="40" data-test="e" aria-describedby="hint" />')
  expect(html).toContain('<div class="field">')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" autocomplete="email" maxlength="40" data-test="e" aria-describedby="hint">')
  expect(html).not.toMatch(/<div[^>]*data-test/)
})

test('defAttrs() without a tag takes every name that isn\'t a prop, as Vue\'s $attrs does; a declared prop is never one', async () => {
  const plain = field.replace("defAttrs<'input'>()", 'defAttrs()')
  const html = await render(plain, '<my-field label="L" autocomplete="email" data-test="e" subs="3" />')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" autocomplete="email" data-test="e" subs="3">')
  expect(html).not.toContain('label="L"')
})

test('defAttrs takes any element, an element interface, an alias or an imported type: the type is check\'s, the names are every one passed', async () => {
  const forms = ["'div'", "'marquee'", 'HTMLDivElement', 'HTMLInputElement & { subs: number }', 'Box', 'Field<"x">']
  for (const t of forms) {
    const src = `<script lang="ts">\n  import type { Box, Field } from './types.ts'\n  const { label = '' } = defProps<{ label?: string }>()\n  const attrs = defAttrs<${t}>()\n</script>\n<section><b>{{ label }}</b><div class="in" [...]="attrs"></div></section>\n`
    const html = await render(src, '<my-field label="L" placeholder="p" subs="3" data-x="1" tone="accent" />')
    expect(html, t).toContain('<div placeholder="p" subs="3" data-x="1" tone="accent" class="in"></div>')
  }
})

test('defAttrs holds attribute values only: an object or a function is a prop, and clarusjs\'s markers never pass', async () => {
  const plain = field.replace("defAttrs<'input'>()", 'defAttrs()')
  const html = await render(plain, '<my-field [cfg]="{ a: 1 }" [pick]="() => 1" [n]="3" [hidden]="true" data-cl-e="9" title="t" />')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" n="3" hidden title="t">')
})

test('a spread on the component\'s tag splits as written keys do: a prop\'s name is the prop, the rest attributes', async () => {
  const plain = field.replace("defAttrs<'input'>()", 'defAttrs()')
  const html = await render(plain, '<my-field [...]="{ label: \'Email\', placeholder: \'you\', subs: 3, cfg: { a: 1 } }" />')
  expect(html).toContain('<label for="f">Email</label>')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" placeholder="you" subs="3">')
})

test('#825 P5: in an island the passed attributes reach the element in the branches the browser renders', async () => {
  const island = `<script lang="ts">
  const attrs = defAttrs<'input'>()
  let on = state(true)
</script>
<div>@if (on) { <input class="a" [...]="attrs" /> } @else { <input class="b" [...]="attrs" /> }<button type="button" (click)="on = !on">t</button></div>
`
  const page = "@import my-field from './field.tscl'\n<main><my-field placeholder=\"Name\" data-test=\"x\" /></main>\n"
  const p = await importCode(server(page, 'page.tscl'), `da${n++}`, { './field.tscl': server(island, 'field.tscl') }, true)
  const c = await importCode(compile(island, { file: 'field.tscl', target: 'client', scope: 'fi' }).code, `da${n++}`)
  document.body.innerHTML = p.render({})
  await attachAll(document, async () => c)
  expect(document.querySelector('input.a')!.getAttribute('placeholder')).toBe('Name')
  document.querySelector('button')!.click()
  await new Promise((r) => setTimeout(r, 0))
  const b = document.querySelector('input.b')!
  expect([b.getAttribute('placeholder'), b.getAttribute('data-test')]).toEqual(['Name', 'x'])
})

test('#825 P5: defAttrs is one per component, a const, with no arguments, and not beside @extends', () => {
  const err = (src: string) => { try { compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }) } catch (e) { return e } }
  expect(err('<script lang="ts">\n  let attrs = defAttrs()\n</script>\n<div [...]="attrs"></div>\n')).toBeInstanceOf(ClarusError)
  expect(String(err('<script lang="ts">\n  const attrs = defAttrs(1)\n</script>\n<div [...]="attrs"></div>\n'))).toMatch(/f\.tscl:2:\d+ defAttrs\(\)/)
  expect(String(err('<script lang="ts">\n  const a = defAttrs()\n  const b = defAttrs()\n</script>\n<div [...]="a"></div>\n'))).toMatch(/one defAttrs\(\)/)
  expect(String(err('@extends button\n<script lang="ts">\n  const a = defAttrs<\'button\'>()\n</script>\n<button [...]="a"></button>\n'))).toMatch(/@extends.*defAttrs|defAttrs.*@extends/)
})

test('defAttrs takes only what a parent wrote on the tag: never a loader\'s data, and a page\'s route data only by the usual names', async () => {
  const { withLoaded } = await import('../../src/runtime/server.ts')
  const box = `<script lang="ts">\n  const attrs = defAttrs()\n</script>\n<section><div [...]="attrs"></div></section>\n`
  const loaded = compile(box, { file: 'src/components/box.tscl', target: 'server', loader: 'src/components/box.tscl' }).code
  const { render } = await importCode(loaded, `da${n++}`)
  const data = new Map([['src/components/box.tscl', { token: 's3cret', title: 'leak' }]])
  const html = withLoaded(data, () => render({ placeholder: 'p' }, undefined, { cx: undefined }))
  expect(html).toContain('placeholder="p"')
  expect(html).not.toContain('s3cret')
  expect(html).not.toContain('leak')
  // A page rendered by the server handler (its props are route data, not a parent's tag): the usual names only.
  const page = await importCode(compile(box, { file: 'src/pages/p.tscl', target: 'server' }).code, `da${n++}`)
  const out = page.render({ token: 's3cret', 'data-x': '1' }, undefined, { route: { path: '/p', params: {} } })
  expect(out).not.toContain('s3cret')
  expect(out).toContain('data-x="1"')
})

test('in a plain JavaScript script, the names defProps() destructures are the props, every other name an attribute', async () => {
  const js = `<script>\n  const { label = '', subs = 0 } = defProps()\n  const attrs = defAttrs()\n</script>\n<div class="field"><label>{{ label }} {{ subs }}</label><input [...]="attrs" /></div>\n`
  const html = await render(js, '<my-field label="L" [subs]="3" placeholder="p" data-x="1" />')
  expect(html).toContain('<label>L 3</label>')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input placeholder="p" data-x="1">')
})

test('@attrs, without a script: every name that isn\'t an @input, placed by [...]="$attrs", with a tag, a type or nothing', async () => {
  for (const t of ['', ' input', ' HTMLInputElement & { subs: number }', ' Field']) {
    const src = `@import type { Field } from './types.ts'\n@input label: string = ''\n@attrs${t}\n<div class="field"><label>{{ label }}</label><input [...]="$attrs" /></div>\n`
    const html = await render(src, '<my-field label="L" placeholder="p" subs="3" data-x="1" />')
    expect(html, t).toContain('<label>L</label>')
    expect(html.match(/<input[^>]*>/)![0], t).toBe('<input placeholder="p" subs="3" data-x="1">')
    // Still stateless: nothing ships.
    expect(compile(src, { file: 'field.tscl', target: 'client' }).code.trim(), t).toBe('export {}')
  }
})

test('@attrs is one per component, and not with defAttrs() or @extends', () => {
  const err = (src: string) => { try { compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }) } catch (e) { return String(e) } }
  expect(err('@attrs\n@attrs\n<div [...]="$attrs"></div>\n')).toMatch(/f\.tscl:2:1 .*one @attrs/)
  expect(err('@attrs\n<script lang="ts">\n  const a = defAttrs()\n</script>\n<div [...]="a"></div>\n')).toMatch(/@attrs.*defAttrs\(\)|defAttrs\(\).*@attrs/)
  expect(err('@extends button\n@attrs\n<button [...]="$attrs"></button>\n')).toMatch(/@extends/)
})

test('in an island, the attributes follow the parent\'s re-render, in the template and in the script', async () => {
  const island = `<script lang="ts">\n  const attrs = defAttrs()\n  let k = state(0)\n  const hint = derived(() => String(attrs.placeholder ?? ''))\n</script>\n<div><input [...]="attrs" /><b>{{ hint }}</b><button type="button" (click)="k = k + 1">{{ k }}</button></div>\n`
  const c = await importCode(compile(island, { file: 'field.tscl', target: 'client', scope: 'fi' }).code, `da${n++}`)
  const s = await importCode(server(island, 'field.tscl'), `da${n++}`)
  document.body.innerHTML = s.render({ placeholder: 'a' }, undefined, { cx: undefined })
  const root = document.body.firstElementChild as HTMLElement
  const update = c.attach(root, { __cl_attrs: { placeholder: 'a' } })
  update({ __cl_attrs: { placeholder: 'b', 'data-x': '1' } })
  const input = root.querySelector('input')!
  expect([input.getAttribute('placeholder'), input.getAttribute('data-x'), root.querySelector('b')!.textContent]).toEqual(['b', '1', 'b'])
})

test('the same attrs may be spread on two elements', async () => {
  const src = `<script lang="ts">\n  const attrs = defAttrs()\n</script>\n<div><input [...]="attrs" /><output [...]="attrs"></output></div>\n`
  const html = await render(src, '<my-field title="t" />')
  expect(html).toContain('<input title="t">')
  expect(html).toContain('<output title="t"></output>')
})

test('a layout with defAttrs() takes nothing from the page it wraps: path and params are the framework\'s, not a parent\'s tag', async () => {
  const layout = `<script lang="ts">\n  const attrs = defAttrs()\n</script>\n<div [...]="attrs"><slot /></div>\n`
  const deps = { './l.tscl': compile(layout, { file: 'l.tscl', target: 'server', scope: 's' }).code }
  const page = await importCode(compile('<h1>x</h1>\n', { file: 'src/pages/a.tscl', target: 'server', clientUrl: '/x.js', scope: 's', layouts: ['./l.tscl'] }).code, `da${n++}`, deps)
  const html = await page.render({ slug: 'secret-slug' }, undefined, { route: { path: '/a', params: {} } })
  expect(html).not.toContain('path=')
  expect(html).not.toContain('secret-slug')
})

test('#1965: the layout call @clarusjs/content writes for a Markdown page (<cl-layout>) is the framework\'s too: title, description and path are no attributes', async () => {
  const layout = `<script lang="ts">\n  const attrs = defAttrs()\n</script>\n<div [...]="attrs"><slot /></div>\n`
  const deps = { './l.tscl': compile(layout, { file: 'l.tscl', target: 'server', scope: 's' }).code }
  const md = "@import cl-layout from './l.tscl'\n<cl-layout [...]=\"({ title: 'Notes', description: 'd', path: '/notes' })\"><p>x</p></cl-layout>\n"
  const page = await importCode(compile(md, { file: 'src/pages/notes.tscl', target: 'server', scope: 's' }).code, `da${n++}`, deps)
  expect(unscoped(await page.render({}))).toBe('<div><p>x</p></div>')
})

test('an island\'s attrs signal is the runtime\'s, whatever the script names state', async () => {
  for (const src of [
    `<script>\n  const state = (x) => x\n  const attrs = defAttrs()\n</script>\n<div><input [...]="attrs" /><button (click)="console.log(1)">b</button></div>\n`,
    `<script>\n  const state = defAttrs()\n</script>\n<div><input [...]="state" /><button (click)="console.log(1)">b</button></div>\n`,
  ]) {
    const c = await importCode(compile(src, { file: 'field.tscl', target: 'client', scope: 'fi' }).code, `da${n++}`)
    const s = await importCode(server(src, 'field.tscl'), `da${n++}`)
    document.body.innerHTML = s.render({ placeholder: 'a' }, undefined, { cx: undefined })
    const root = document.body.firstElementChild as HTMLElement
    const update = c.attach(root, { __cl_attrs: { placeholder: 'a' } })
    update({ __cl_attrs: { placeholder: 'b' } })
    expect(root.querySelector('input')!.getAttribute('placeholder')).toBe('b')
  }
})

test('@attrs with defAttrs() is refused in a plain JavaScript script too', () => {
  expect(() => compile('@attrs\n<script>\n  const a = defAttrs()\n</script>\n<div [...]="a"></div>\n', { file: 'f.tscl', target: 'server', clientUrl: '/f.js' })).toThrow(/@attrs and defAttrs\(\)/)
})

test('@attrs with a lowercase name declared as a type is that type, wherever it is declared; $attrs is its own name (#1886 review)', async () => {
  const { parse } = await import('../../src/compiler/parse.ts')
  expect(parse('@attrs fields\n@type fields = { custom: string }\n<div [...]="$attrs"></div>\n', 'f.tscl').attrs).toMatchObject({ type: 'fields' })
  expect(parse("@import type { fields } from './t.ts'\n@attrs fields\n<div [...]=\"$attrs\"></div>\n", 'f.tscl').attrs).toMatchObject({ type: 'fields' })
  expect(parse('@attrs input\n<div [...]="$attrs"></div>\n', 'f.tscl').attrs).toMatchObject({ tag: 'input' })
  const err = (src: string) => { try { compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }) } catch (e) { return String(e) } }
  expect(err('@attrs\n@input $attrs: string\n<div [...]="$attrs"></div>\n')).toMatch(/f\.tscl:2:\d+ .*\$attrs/)
  expect(err('@attrs\n<script>\n  const $attrs = 1\n</script>\n<div [...]="$attrs"></div>\n')).toMatch(/f\.tscl:3:\d+ .*\$attrs/)
})

test('the $attrs clash is a real top-level binding only: not a comment, a string or an inner scope (#1886 review)', () => {
  const ok = (script: string) => compile(`@attrs\n<script>\n${script}\n</script>\n<div [...]="$attrs"><button (click)="go()">b</button></div>\n`, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' })
  for (const s of ['// const $attrs = 1\nfunction go() {}', 'const text = "const $attrs = 1"\nfunction go() { return text }', 'function label($attrs) { return $attrs }\nfunction go() { const $attrs = 1; return label($attrs) }']) {
    expect(() => ok(s), s).not.toThrow()
  }
  expect(() => ok('import { $attrs } from "./x.js"\nfunction go() {}')).toThrow(/f\.tscl:3:\d+ .*\$attrs/)
  expect(() => ok('const $attrs = 1\nfunction go() {}')).toThrow(/f\.tscl:3:7 .*\$attrs/)
})

test('a hoisted var $attrs in a block or a loop head clashes too, located; block let/const do not (#1886 review)', () => {
  const ok = (script: string) => compile(`@attrs\n<script>\n${script}\n</script>\n<div [...]="$attrs"><button (click)="go()">b</button></div>\n`, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' })
  expect(() => ok('{ var $attrs = 1 }\nfunction go() {}')).toThrow(/f\.tscl:3:\d+ .*\$attrs/)
  expect(() => ok('for (var $attrs of []) {}\nfunction go() {}')).toThrow(/f\.tscl:3:\d+ .*\$attrs/)
  expect(() => ok('{ const $attrs = 1; void $attrs }\nfunction go() { var $attrs = 2; return $attrs }')).not.toThrow()
})
