// @vitest-environment happy-dom
// #830 P3/P4, #825·6 (0.38, breaking): an attribute a parent passes wins over the one the component's root writes
// itself, and is added after the root's own [...]. Before 0.38 the root's own won and the passed one was dropped (the
// passed-attr warning). class, style and ARIA id lists still merge (fallthrough.test.ts).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode, unscoped } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const serve = (src: string, file: string) => compile(src, { file, target: 'server', scope: file.slice(0, 1), clientUrl: `/${file}.js` }).code
let n = 0
async function render(child: string, page: string) {
  const { render } = await importCode(serve(page, 'pages/page.tscl'), `pw-${n++}`, { './child.tscl': serve(child, 'child.tscl') })
  return unscoped(await render({}))
}
const tag = (html: string, name: string) => html.match(new RegExp(`<${name}[^>]*>`))![0]

test('a passed attribute wins over the root\'s own static one; without one passed, the root\'s own stays', async () => {
  const child = '<div role="region" data-kind="card"><slot /></div>\n'
  expect(tag(await render(child, "@import child from './child.tscl'\n<child role=\"note\" data-kind=\"wide\">x</child>\n"), 'div')).toBe('<div role="note" data-kind="wide">')
  expect(tag(await render(child, "@import child from './child.tscl'\n<child>x</child>\n"), 'div')).toBe('<div role="region" data-kind="card">')
})

test('a passed attribute wins over the root\'s own bound one', async () => {
  const child = "@input label: string = 'own'\n<p [id]=\"'p-' + label\" [data-label]=\"label\">{{ label }}</p>\n"
  expect(tag(await render(child, "@import child from './child.tscl'\n<child id=\"mine\" />\n"), 'p')).toBe('<p id="mine" data-label="own">')
  expect(tag(await render(child, "@import child from './child.tscl'\n<child />\n"), 'p')).toBe('<p id="p-own" data-label="own">')
  // null passed removes it, as on an element
  expect(tag(await render(child, "@import child from './child.tscl'\n<child [id]=\"null\" />\n"), 'p')).toBe('<p data-label="own">')
})

test('a root with its own [...] takes the passed attributes after it: each written once, the passed one winning', async () => {
  const child = "@input extra: Record<string, string> = { role: 'region', 'data-x': '1' }\n<div [...]=\"extra\"><slot /></div>\n"
  const div = tag(await render(child, "@import child from './child.tscl'\n<child role=\"note\" id=\"a\">x</child>\n"), 'div')
  expect(div).toContain('role="note"')
  expect(div).not.toContain('role="region"')
  expect(div).toContain('data-x="1"')
  expect(div).toContain('id="a"')
  expect(div.match(/role=/g)).toHaveLength(1)
})

async function mountIsland(child: string, page: string) {
  const childS = serve(child, 'child.tscl')
  const childC = compile(child, { file: 'child.tscl', target: 'client' }).code
  const p = await importCode(serve(page, 'pages/page.tscl'), `pw-p-${n++}`, { './child.tscl': childS })
  document.body.innerHTML = await p.render({})
  const c = await importCode(childC, `pw-c-${n++}`)
  await attachAll(document, async () => c)
}

test('in an island, the passed value stays when the root\'s own binding changes; not passed, the binding updates it', async () => {
  const child = "<script>\n  let open = state(false)\n</script>\n<button type=\"button\" [data-state]=\"open ? 'open' : 'closed'\" [aria-expanded]=\"open\" (click)=\"open = !open\">t</button>\n"
  await mountIsland(child, "@import child from './child.tscl'\n<child data-state=\"pinned\" />\n")
  const b = document.querySelector('button')!
  expect(b.getAttribute('data-state')).toBe('pinned')
  b.click()
  await Promise.resolve()
  expect(b.getAttribute('aria-expanded')).toBe('true')
  expect(b.getAttribute('data-state')).toBe('pinned')
  document.body.innerHTML = ''
  await mountIsland(child, "@import child from './child.tscl'\n<child />\n")
  const b2 = document.querySelector('button')!
  expect(b2.getAttribute('data-state')).toBe('closed')
  b2.click()
  await Promise.resolve()
  expect(b2.getAttribute('data-state')).toBe('open')
})

test('an island ships only the passed values its own bindings would overwrite: none passed, its props are as before', () => {
  const child = "<script>\n  let open = state(false)\n</script>\n<button type=\"button\" [data-state]=\"open ? 'open' : 'closed'\" (click)=\"open = !open\">t</button>\n"
  const code = serve(child, 'child.tscl')
  expect(code).toContain('__cl_shipAttrs(__cl_attrs, ["data-state"])')
  const plain = serve("<script>\n  let open = state(false)\n</script>\n<button type=\"button\" (click)=\"open = !open\">{{ open }}</button>\n", 'child.tscl')
  expect(plain).not.toContain('__cl_shipAttrs')
})

test('an @extends component\'s element attributes are passed too, so the passed one wins over the root\'s own', async () => {
  const child = "@extends button\n<button type=\"button\" class=\"btn\"><slot /></button>\n"
  expect(tag(await render(child, "@import child from './child.tscl'\n<child type=\"submit\">Go</child>\n"), 'button')).toBe('<button class="btn" type="submit">')
  expect(tag(await render(child, "@import child from './child.tscl'\n<child>Go</child>\n"), 'button')).toBe('<button type="button" class="btn">')
})

// #1791 review
test('review: a static root attribute stays static: its entities render once, and none passed keeps it', async () => {
  const child = '<div aria-label="A &amp; B" data-x="1&lt;2"><slot /></div>\n'
  expect(tag(await render(child, "@import child from './child.tscl'\n<child>x</child>\n"), 'div')).toBe('<div aria-label="A &amp; B" data-x="1&lt;2">')
  expect(tag(await render(child, "@import child from './child.tscl'\n<child aria-label=\"C\">x</child>\n"), 'div')).toBe('<div data-x="1&lt;2" aria-label="C">')
})

test('review: @extends input keeps its static type for [(value)], a number model writes a number', () => {
  const src = "@extends input\n<script lang=\"ts\">\n  let n = defModel<number>(() => 0)\n</script>\n<input type=\"number\" [(value)]=\"n\" />\n"
  const client = compile(src, { file: 'num.tscl', target: 'client' }).code
  const plain = compile(src.replace('@extends input\n', ''), { file: 'num.tscl', target: 'client' }).code
  expect(client.replace(/__cl_attrs[^\n]*\n/g, '')).toBe(plain.replace(/__cl_attrs[^\n]*\n/g, ''))
})

test('review: a custom element root with a static role attaches (no __cl_attrs it doesn\'t declare)', async () => {
  const child = "<script>\n  let n = state(0)\n</script>\n<x-widget role=\"button\" (click)=\"n++\">{{ n }}</x-widget>\n"
  const client = compile(child, { file: 'child.tscl', target: 'client' }).code
  expect(client).not.toContain('__cl_attrs')
  await mountIsland(child, "@import child from './child.tscl'\n<child role=\"link\" />\n")
  expect(document.querySelector('x-widget')!.getAttribute('role')).toBe('link')
})

test('review: new props from a parent replace the passed attributes an island keeps for its bindings', () => {
  const child = "<script>\n  let open = state(false)\n</script>\n<button type=\"button\" [data-state]=\"open ? 'open' : 'closed'\" (click)=\"open = !open\">t</button>\n"
  const client = compile(child, { file: 'child.tscl', target: 'client' }).code
  expect(client).toContain('let __cl_attrs = __cl_props.__cl_attrs ?? {};')
  expect(client).toMatch(/return \(__cl_p\) => __cl_batch\(\(\) => \{\n {4}__cl_attrs = __cl_p\.__cl_attrs \?\? \{\};/)
})

test('review: a root with its own [...] keeps both ids of an ARIA id list, its own first', async () => {
  const page = "@import child from './child.tscl'\n<child aria-describedby=\"extra\" role=\"note\">x</child>\n"
  const spread = "<div [...]=\"{ 'aria-describedby': 'hint', role: 'group' }\"><slot /></div>\n"
  expect(tag(await render(spread, page), 'div')).toBe('<div aria-describedby="hint extra" role="note">')
  const written = "<div aria-describedby=\"hint\" [...]=\"{ title: 'own' }\"><slot /></div>\n"
  expect(tag(await render(written, page), 'div')).toBe('<div aria-describedby="hint extra" title="own" role="note">')
})

test('review: a root input with a two-way binding keeps its own type: a passed one would change what the binding reads', async () => {
  const child = "@extends input\n<script lang=\"ts\">\n  let n = defModel<number>(() => 0)\n</script>\n<input type=\"number\" [(value)]=\"n\" />\n"
  const html = await render(child, "@import child from './child.tscl'\n<child type=\"checkbox\" />\n")
  expect(tag(html, 'input')).toContain('type="number"')
  expect(tag(html, 'input')).not.toContain('checkbox')
})

test('review: an @extends option root keeps a static selected as written', async () => {
  const child = "@extends option\n<option value=\"a\" selected>A</option>\n"
  const option = tag(await render(child, "@import child from './child.tscl'\n<select><child /></select>\n"), 'option')
  expect(option).toMatch(/ selected[ >]/)
  expect(option).toContain('value="a"')
})
