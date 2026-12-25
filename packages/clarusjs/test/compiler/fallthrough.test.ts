// #463: attributes passed to a component land on its root element (Vue's attribute fallthrough). Attribute-like names
// only (id, role, tabindex, hidden, lang, dir, style, data-*, aria-*), and only when the child doesn't declare them as
// inputs; a passed one wins over the root's own (since 0.38, passed-wins.test.ts), except style and ARIA id lists, which merge.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode, unscoped } from '../helpers.ts'

const serve = (src: string, file: string) => compile(src, { file, target: 'server', scope: file.slice(0, 1), clientUrl: `/${file}.js` }).code
async function render(child: string, page: string) {
  const { render } = await importCode(serve(page, 'page.tscl'), 'ft', { './child.tscl': serve(child, 'child.tscl') })
  return unscoped(await render({}))
}
const tag = (html: string, name: string) => html.match(new RegExp(`<${name}[^>]*>`))![0]

test('static and bound attributes on a component land on its root element', async () => {
  const html = await render('@input label: string\n<button type="button">{{ label }}</button>\n',
    "@import child from './child.tscl'\n<child [label]=\"'Save'\" id=\"save\" data-test=\"save-btn\" [aria-controls]=\"'panel-' + 1\" hidden />\n")
  expect(tag(html, 'button')).toBe('<button type="button" id="save" data-test="save-btn" aria-controls="panel-1" hidden>')
  expect(html).toContain('>Save</button>')
})

test('the passed attribute wins over the root\'s own; style and ARIA id lists merge; a declared input is never an attribute', async () => {
  const child = '@input id: string = \'own-input\'\n<div role="region" aria-describedby="hint" style="color: red" [title]="id"><slot /></div>\n'
  const html = await render(child, "@import child from './child.tscl'\n<child id=\"mine\" role=\"note\" aria-describedby=\"extra\" style=\"margin: 0\">x</child>\n")
  const div = tag(html, 'div')
  expect(div).toContain('role="note"') // the passed one wins (0.38)
  expect(div).not.toContain('role="region"')
  expect(div).toContain('aria-describedby="hint extra"') // joined
  expect(div).toMatch(/style="color: red;? ?margin: 0;?"|style="margin: 0;? ?color: red;?"/)
  expect(div).toContain('title="mine"') // id is the child's input
  expect(div).not.toContain('id=')
})

test('other names are not attributes: a page\'s data or a layout\'s path never land on the root', async () => {
  const { render: r } = await importCode(serve('<main>page</main>\n', 'page.tscl'), 'ft2')
  expect(unscoped(await r({ user: 'ada', path: '/x', title: 'T', 'data-x': '1' }))).toBe('<main data-x="1">page</main>')
})

test('several top-level elements are a compile error since 0.38: there is no root for what a parent passes', () => {
  expect(() => compile('<p>a</p>\n<p>b</p>\n', { file: 'child.tscl', target: 'server', clientUrl: '/c.js' })).toThrow(/^child\.tscl:2:1 a component has one root element: wrap these in one \(clarusjs migrate does it\)$/)
})

test('a root that is itself a component passes them on', async () => {
  const outer = serve("@import inner from './inner.tscl'\n<inner />\n", 'outer.tscl')
  // inner, as a stub showing what it was given
  const inner = 'export function render(props) { return "<span>" + JSON.stringify(props) + "</span>" }'
  const { render: r } = await importCode(outer, 'ft3', { './inner.tscl': inner })
  expect(await r({ 'data-k': 'v', user: 'ada' })).toBe('<span>{"data-k":"v"}</span>')
})

test('review: clarusjs\'s own markers can\'t be passed (data-cl-*, cl-*): they would spoof the runtime\'s wiring', async () => {
  const { render: r } = await importCode(serve('<main>page</main>\n', 'page.tscl'), 'ft4')
  expect(await r({ 'data-cl-e': '0', 'data-cl-u': '1', 'data-cl-path': 'x', 'data-ok': '1' })).toBe('<main data-ok="1">page</main>')
})

test('#720: the same @if / @else root with its inputs in the script form (props()): a declaring script is no island, so they land', async () => {
  for (const script of [
    "<script lang=\"ts\">\n  const props = defProps<{ href?: string }>(() => ({ href: '' }))\n</script>\n",
    "<script lang=\"ts\">\n  const { href = '' } = defProps<{ href?: string }>()\n</script>\n",
  ]) {
    const ref = script.includes('const props') ? 'props.href' : 'href'
    const child = `${script}@if (${ref}) {\n  <a [href]="${ref}" data-part="b"><slot /></a>\n} @else {\n  <button type="button" data-part="b"><slot /></button>\n}\n`
    const button = await render(child, "@import child from './child.tscl'\n<child aria-pressed=\"true\">x</child>\n")
    expect(tag(button, 'button'), ref).toBe('<button type="button" data-part="b" aria-pressed="true">')
  }
  // An island's branches get them too (#825): it ships them for the branches its browser renders.
  const island = await render("<script lang=\"ts\">\n  let open = state(false)\n</script>\n@if (open) {\n  <a href=\"/x\">open</a>\n} @else {\n  <button type=\"button\" (click)=\"open = true\">closed</button>\n}\n", "@import child from './child.tscl'\n<child data-x=\"1\" />\n")
  expect(tag(island, 'button')).toContain('data-x="1"')
})

test('a top-level @if / @else with one element in each branch: the passed attributes land on the branch shown', async () => {
  const child = "@input href: string = ''\n@if (href) {\n  <a [href]=\"href\" data-part=\"b\"><slot /></a>\n} @else {\n  <button type=\"button\" data-part=\"b\"><slot /></button>\n}\n"
  const link = await render(child, "@import child from './child.tscl'\n<child href=\"/d\" aria-pressed=\"true\" data-x=\"1\" style=\"margin: 0\">x</child>\n")
  expect(tag(link, 'a')).toBe('<a href="/d" data-part="b" aria-pressed="true" data-x="1" style="margin: 0">')
  const button = await render(child, "@import child from './child.tscl'\n<child aria-pressed=\"true\">x</child>\n")
  expect(tag(button, 'button')).toBe('<button type="button" data-part="b" aria-pressed="true">')
  // Without an @else (#810: one root at most): on the branch shown, when one is.
  const maybe = await render("@input on: boolean = false\n@if (on) { <i>x</i> }\n", "@import child from './child.tscl'\n<child [on]=\"true\" data-x=\"1\" />\n")
  expect(tag(maybe, 'i')).toBe('<i data-x="1">')
})

test('#783: data-cl-persist on a component tag: on a static root as written, on an island\'s <cl-island> (kept whole across swaps)', async () => {
  const page = "@import child from './child.tscl'\n<child data-x=\"1\" data-cl-persist=\"toasts\" />\n"
  const plain = await render('<section data-part="region"></section>\n', page)
  expect(tag(plain, 'section')).toContain('data-cl-persist="toasts"')
  expect(tag(plain, 'section')).toContain('data-x="1"')
  // An island: the wrapper carries it, so a swap keeps the island and its wiring; its root inside doesn't.
  const island = await render('<script>\n  let n = state(0)\n</script>\n<section data-part="region"><button (click)="n++">{{ n }}</button></section>\n', page)
  expect(tag(island, 'cl-island')).toContain('data-cl-persist="toasts"')
  expect(tag(island, 'section')).not.toContain('data-cl-persist')
  expect(tag(island, 'section')).toContain('data-x="1"')
  // Other data-cl- names stay reserved: passed data can't spoof the runtime's wiring.
  const spoof = await render('<section></section>\n', "@import child from './child.tscl'\n<child data-cl-e=\"0\" data-cl-u=\"1\" />\n")
  expect(tag(spoof, 'section')).not.toMatch(/data-cl-[eu]=/)
})

test('#810 review: the root is the one oneRoot accepts: past what renders no box, and an @if without @else', async () => {
  const page = "@import child from './child.tscl'\n<child id=\"x\" />\n"
  expect(tag(await render('<input type="hidden" name="a" />\n<div>x</div>\n', page), 'div')).toContain('id="x"')
  expect(tag(await render('<div hidden>panel</div>\n<button>b</button>\n', page), 'button')).toContain('id="x"')
  expect(tag(await render('@if (true) { <p>a</p> }\n', page), 'p')).toContain('id="x"')
})

test('#809 review: a lone root that renders no box is still the root: what a parent passes lands on it', async () => {
  const page = "@import child from './child.tscl'\n<child id=\"x\" data-test=\"t\" />\n"
  expect(tag(await render('<input type="hidden" name="a" />\n', page), 'input')).toBe('<input type="hidden" name="a" id="x" data-test="t">')
  expect(tag(await render('<div hidden>panel</div>\n', page), 'div')).toContain('id="x"')
})

test('the data-cl- attributes authors write (data-cl-step, -field, -message, -swap), written on a component\'s tag, land on its root; from a spread, and the runtime\'s own markers, they never do', async () => {
  const child = '<fieldset><legend>x</legend></fieldset>\n'
  const html = await render(child, `@import child from './child.tscl'
<script>
  let fake = state({ 'data-cl-step': '', 'data-cl-e': '0', 'data-kept': 'yes' })
</script>
<form>
  <child id="a" data-cl-step />
  <child id="b" [data-cl-field]="true" data-cl-message="x" data-cl-swap />
  <child id="c" [...]="fake" />
  <child id="d" data-cl-e="0" data-cl-path="x" />
</form>
`)
  expect(tag(html, 'fieldset id="a"')).toMatch(/data-cl-step/)
  const b = html.match(/<fieldset[^>]*id="b"[^>]*>/)![0]
  expect(b).toMatch(/data-cl-field/)
  expect(b).toMatch(/data-cl-message="x"/)
  expect(b).toMatch(/data-cl-swap/)
  const c = html.match(/<fieldset[^>]*id="c"[^>]*>/)![0]
  expect(c).toContain('data-kept="yes"')
  expect(c).not.toMatch(/data-cl-/) // a spread's data can't mark a step, or fake wiring
  expect(html.match(/<fieldset[^>]*id="d"[^>]*>/)![0]).not.toMatch(/data-cl-/) // the runtime's markers stay the runtime's
})

test('#825-10: a passed object or function is no attribute (as in a spread), never data-x="[object Object]"', async () => {
  const child = '<div aria-describedby="hint" style="color: red"><slot /></div>\n'
  const page = "@import child from './child.tscl'\n<child [data-x]=\"{ a: 1 }\" [data-f]=\"() => 1\" [aria-describedby]=\"{ id: 'x' }\" data-ok=\"1\">x</child>\n"
  expect(tag(await render(child, page), 'div')).toBe('<div aria-describedby="hint" style="color: red" data-ok="1">')
})
