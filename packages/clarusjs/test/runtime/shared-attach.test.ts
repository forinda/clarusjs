// @vitest-environment happy-dom
// #1079: a shared() store that holds another value when the island attaches than the one the server rendered.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const child = `<script lang="ts">
  const { n } = defProps<{ n: number }>()
</script>
<b class="child">child: {{ n }}</b>`

const page = `<script lang="ts">
  import { count as store } from './store.js'
  let count = shared(store)
</script>
<div>
  <p class="own">own: {{ count }}</p>
  <repro-child [n]="count" />
  @if (count > 0) {
    <p class="branch">branch shown</p>
  }
  <button type="button" (click)="count = count + 1">+1</button>
</div>`

test('#1079: on attach, text, @if and child props show the store\'s value, not the server\'s', async () => {
  // One store for the server, the browser and this test (each import of a dep is its own copy of the module).
  const store = "import { state } from 'clarusjs/runtime'\nexport const count = (globalThis.__cl_test_store ??= state(0))\n"
  const components = { 'repro-child': './child.tscl' }
  const deps = {
    './store.js': store,
    './child.tscl': compile(child, { file: 'child.tscl', target: 'server' }).code,
    './child.tscl?render': compile(child, { file: 'child.tscl', target: 'server' }).code,
  }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/p', components }).code, 'shared-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelector('.own')!.textContent).toBe('own: 0')
  const c = await importCode(compile(page, { file: 'page.tscl', target: 'client', components }).code, 'shared-c', deps)
  // The browser seeds the store before the island attaches (from the URL hash, say).
  ;(globalThis as any).__cl_test_store.set(5)
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect(document.querySelector('.own')!.textContent).toBe('own: 5')
  expect(document.querySelector('.child')!.textContent).toBe('child: 5')
  expect(document.querySelector('.branch')).not.toBeNull()
})

test('#1080: a child whose attributes a behaviour changed before attach is kept, not re-rendered', async () => {
  const deps = { './child.tscl': compile(child, { file: 'child.tscl', target: 'server' }).code, './child.tscl?render': compile(child, { file: 'child.tscl', target: 'server' }).code, './store.js': "import { state } from 'clarusjs/runtime'\nexport const count = (globalThis.__cl_test_store2 ??= state(1))\n" }
  const src = page.replace('__cl_test_store', '__cl_test_store2')
  const components = { 'repro-child': './child.tscl' }
  const s = await importCode(compile(src, { file: 'page.tscl', target: 'server', clientUrl: '/p', components }).code, 'keep-s', deps)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(src, { file: 'page.tscl', target: 'client', components }).code, 'keep-c', deps)
  const b = document.querySelector('.child')!
  b.setAttribute('tabindex', '0') // as roving focus does, before the island's regions run
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect(document.querySelector('.child')).toBe(b)
})

// #1078 review: a stateless wrapper's region compared its whole text at attach, a nested island's included, so an
// island that had changed its own text before the outer one attached was replaced, its state lost. Its text is its own.
test('#1078 review: a nested island inside a stateless wrapper is kept at attach when only its own text changed', async () => {
  const inner = `<script lang="ts">\n  let k = state(0)\n</script>\n<button type="button" class="inner" (click)="k = k + 1">k {{ k }}</button>`
  const wrap = `<script lang="ts">\n  const { label } = defProps<{ label: number }>()\n</script>\n<div class="wrap">{{ label }} <slot /></div>`
  const outer = `<script lang="ts">\n  let count = state(0)\n</script>\n<div>\n  <wrap-x [label]="count"><inner-x /></wrap-x>\n  <button type="button" (click)="count = count + 1">+</button>\n</div>`
  const components = { 'wrap-x': './wrap.tscl', 'inner-x': './inner.tscl' }
  const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}` }).code
  const deps = {
    './wrap.tscl': server(wrap, 'wrap.tscl'), './wrap.tscl?render': server(wrap, 'wrap.tscl'),
    './inner.tscl': server(inner, 'inner.tscl'), './inner.tscl?render': server(inner, 'inner.tscl'),
  }
  const s = await importCode(compile(outer, { file: 'outer.tscl', target: 'server', clientUrl: '/o', components }).code, 'nested-s', deps)
  document.body.innerHTML = s.render({})
  const nested = document.querySelector('cl-island[c="inner"], cl-island cl-island')!
  expect(nested).not.toBeNull()
  document.querySelector('.inner')!.textContent = 'k 3' // the nested island attached first and was clicked
  const c = await importCode(compile(outer, { file: 'outer.tscl', target: 'client', components }).code, 'nested-c', deps)
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, undefined)
  expect(document.querySelector('cl-island cl-island')).toBe(nested)
  expect(document.querySelector('.inner')!.textContent).toBe('k 3')
})

// #1078 review: a child re-rendered at attach (its text differs: a store seeded in the browser) dropped what the user
// had typed into a field of its slot content before the island attached.
test('#1078 review: a field typed into before attach keeps its value when the child around it is re-rendered', async () => {
  const wrap = `<script lang="ts">\n  const { n } = defProps<{ n: number }>()\n</script>\n<div class="w">n {{ n }} <slot /></div>`
  const outer = `<script lang="ts">\n  import { count as store } from './store.js'\n  let count = shared(store)\n</script>\n<div>\n  <wrap-y [n]="count"><input class="f" /></wrap-y>\n  <button type="button" (click)="count = count + 1">+</button>\n</div>`
  const components = { 'wrap-y': './wrap.tscl' }
  const deps = {
    './store.js': "import { state } from 'clarusjs/runtime'\nexport const count = (globalThis.__cl_test_store3 ??= state(0))\n",
    './wrap.tscl': compile(wrap, { file: 'wrap.tscl', target: 'server' }).code,
    './wrap.tscl?render': compile(wrap, { file: 'wrap.tscl', target: 'server' }).code,
  }
  const s = await importCode(compile(outer, { file: 'outer.tscl', target: 'server', clientUrl: '/o', components }).code, 'field-s', deps)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(outer, { file: 'outer.tscl', target: 'client', components }).code, 'field-c', deps)
  const field = document.querySelector('.f') as HTMLInputElement
  field.value = 'typed' // before the island attaches (and the element a click before attach is replayed on)
  ;(globalThis as any).__cl_test_store3.set(5) // seeded in the browser
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, undefined)
  expect(document.querySelector('.w')!.textContent).toContain('n 5')
  expect(document.querySelector('.f')).toBe(field)
  expect(field.value).toBe('typed')
})

// #1078 review (follow-up): a child whose text nodes came out a different number in the browser (a hole empty on the
// server, filled in the browser, or the other way) was rendered again whole at attach: a field typed into before attach
// lost its value, and a click held for replay its element. At attach the child is matched to the browser's render in
// place instead.
const holed = `<script lang="ts">\n  const { v } = defProps<{ v: string }>()\n</script>\n<div class="w"><span class="v">{{ v }}</span><slot /></div>`
async function holedPage(name: string, server: string, browser: string, slot = '<input class="f" />', attach = '') {
  const g = `__cl_test_holed_${name}`
  const outer = `<script lang="ts">\n  import { v as store } from './store.js'\n  let v = shared(store)\n  let clicks = state(0)\n</script>\n<div>\n  <holed-x [v]="v">${slot}</holed-x>\n  <p class="clicks">{{ clicks }}</p>\n</div>`
  const components = { 'holed-x': './holed.tscl' }
  const deps = {
    './store.js': `import { state } from 'clarusjs/runtime'\nexport const v = (globalThis.${g} ??= state(${JSON.stringify(server)}))\n`,
    './holed.tscl': compile(holed, { file: 'holed.tscl', target: 'server' }).code,
    './holed.tscl?render': compile(holed, { file: 'holed.tscl', target: 'server' }).code,
  }
  const outerServer = compile(outer, { file: 'outer.tscl', target: 'server', clientUrl: '/outer.js', components }).code
  const { render } = await importCode(compile(`@import outer from './outer.tscl'\n<outer${attach} />`, { file: 'page.tscl', target: 'server' }).code, `holed-p-${name}`, { ...deps, './outer.tscl': outerServer })
  document.body.innerHTML = render()
  const c = await importCode(compile(outer, { file: 'outer.tscl', target: 'client', components }).code, `holed-c-${name}`, deps)
  return { c, seed: () => (globalThis as any)[g].set(browser) }
}

test('#1078 review: a hole empty on the server and filled in the browser keeps a slot field typed into before attach', async () => {
  const { c, seed } = await holedPage('fill', '', 'from the hash')
  const field = document.querySelector('.f') as HTMLInputElement
  field.value = 'typed'
  seed()
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, undefined)
  expect(document.querySelector('.v')!.textContent).toBe('from the hash')
  expect(document.querySelector('.f')).toBe(field)
  expect(field.value).toBe('typed')
})

test('#1078 review: a hole filled on the server and empty in the browser keeps a slot field typed into before attach', async () => {
  const { c, seed } = await holedPage('empty', 'server', '')
  const field = document.querySelector('.f') as HTMLInputElement
  field.value = 'typed'
  seed()
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, undefined)
  expect(document.querySelector('.v')!.textContent).toBe('')
  expect(document.querySelector('.f')).toBe(field)
  expect(field.value).toBe('typed')
})

test('#1078 review: a click held before attach is replayed on its slot button when the child\'s text nodes change', async () => {
  const { attachAll } = await import('../../src/runtime/loader.ts')
  const { c, seed } = await holedPage('click', '', 'seeded', '<button type="button" class="b" (click)="clicks = clicks + 1">+</button>', ' attach="interaction"')
  seed()
  await attachAll(document, async () => c)
  const b = document.querySelector('.b') as HTMLElement
  b.click() // loads the island; the click is held, then replayed after attach
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0))
  expect(document.querySelector('.v')!.textContent).toBe('seeded')
  expect(document.querySelector('.b')).toBe(b)
  expect(document.querySelector('.clicks')!.textContent).toBe('1')
})

// A child inside <svg>: its browser render was parsed as HTML (a plain <template>), so morph() compared `circle` with
// `CIRCLE` and put HTML-namespace elements in, which don't draw. It parses as insertHtml does.
test('a child component in <svg> keeps its namespace and its nodes at attach', async () => {
  const dot = `<script lang="ts">\n  const { n } = defProps<{ n: number }>()\n</script>\n<g class="dot"><circle r="1" /><text class="t">{{ n }}</text></g>`
  const pic = `<script lang="ts">\n  import { count as store } from './store.js'\n  let count = shared(store)\n</script>\n<svg viewBox="0 0 9 9"><dot-x [n]="count" /></svg>`
  const components = { 'dot-x': './dot.tscl' }
  const deps = {
    './store.js': "import { state } from 'clarusjs/runtime'\nexport const count = (globalThis.__cl_test_store3 ??= state(0))\n",
    './dot.tscl': compile(dot, { file: 'dot.tscl', target: 'server' }).code,
    './dot.tscl?render': compile(dot, { file: 'dot.tscl', target: 'server' }).code,
  }
  const s = await importCode(compile(pic, { file: 'pic.tscl', target: 'server', clientUrl: '/p', components }).code, 'svg-s', deps)
  document.body.innerHTML = s.render({})
  const circle = document.querySelector('circle')!
  expect(circle.namespaceURI).toBe('http://www.w3.org/2000/svg')
  const c = await importCode(compile(pic, { file: 'pic.tscl', target: 'client', components }).code, 'svg-c', deps)
  ;(globalThis as any).__cl_test_store3.set(4)
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect(document.querySelector('.t')!.textContent).toBe('4')
  expect(document.querySelector('circle')).toBe(circle)
  for (const el of document.querySelectorAll('svg *')) expect(el.namespaceURI).toBe('http://www.w3.org/2000/svg')
})

// #1229: state set in the browser at attach (from location.hash, in an effect) updated a stateless child's text but
// left its bound attributes the server's. At attach an attribute the browser's render sets differently is set; none is
// removed, and tabindex and open (a behaviour may have set them first) stay.
test('#1229: at attach a child\'s bound attributes follow state set in the browser', async () => {
  const tab = `<script lang="ts">\n  const { on } = defProps<{ on: boolean }>()\n</script>\n<button type="button" class="tab" role="tab" [aria-selected]="on ? 'true' : 'false'" [class.on]="on" [tabindex]="on ? 0 : -1">tab {{ on }}</button>`
  const page = `<script lang="ts">\n  let on = state(false)\n  effect(() => { if ((globalThis as any).__cl_hash_on) on = true }) // location.hash, say\n</script>\n<div><tab-c [on]="on" /></div>`
  const components = { 'tab-c': './tab.tscl' }
  const tabS = compile(tab, { file: 'tab.tscl', target: 'server' }).code
  const deps = { './tab.tscl': tabS, './tab.tscl?render': tabS }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/p', components }).code, 'attrs-s', deps)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(page, { file: 'page.tscl', target: 'client', components }).code, 'attrs-c', deps)
  const b = document.querySelector('.tab')!
  expect(b.getAttribute('aria-selected')).toBe('false')
  b.setAttribute('data-behaviour', '') // a behaviour's own attribute: not removed
  ;(globalThis as any).__cl_hash_on = true // in the browser
  const island = document.querySelector('cl-island')!
  c.attach(island, {}, undefined)
  expect(document.querySelector('.tab')).toBe(b)
  expect(b.textContent).toBe('tab true')
  expect(b.getAttribute('aria-selected')).toBe('true')
  expect(b.classList.contains('on')).toBe(true)
  expect(b.hasAttribute('data-behaviour')).toBe(true)
  expect(b.getAttribute('tabindex')).toBe('-1') // a behaviour may own it (roving focus): the server's stays
})

// #1512 review: a form's controls named like Element's attribute methods shadow them on the form: the attach (and the
// later update) compares and sets the form's attributes through Element.prototype, so the island still attaches.
test('#1512 review: a child\'s form with fields named getAttribute and setAttribute still attaches and follows state', async () => {
  const form = `<script lang="ts">\n  const { on } = defProps<{ on: boolean }>()\n</script>\n<form class="f" [data-on]="on ? 'yes' : 'no'"><input name="getAttribute" /><input name="getAttributeNames" /><input name="setAttribute" /><input name="hasAttribute" /><input name="removeAttribute" /></form>`
  const page = `<script lang="ts">\n  let on = state(false)\n  effect(() => { if ((globalThis as any).__cl_form_on) on = true })\n</script>\n<div><form-c [on]="on" /><button type="button" (click)="on = !on">x</button></div>`
  const components = { 'form-c': './form.tscl' }
  const formS = compile(form, { file: 'form.tscl', target: 'server' }).code
  const deps = { './form.tscl': formS, './form.tscl?render': formS }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/p', components }).code, 'form-attrs-s', deps)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(page, { file: 'page.tscl', target: 'client', components }).code, 'form-attrs-c', deps)
  const f = document.querySelector('form')!
  // happy-dom doesn't shadow (browsers do, [LegacyOverrideBuiltIns]): every form's control by name, for this test
  const names = ['getAttribute', 'getAttributeNames', 'setAttribute', 'hasAttribute', 'removeAttribute']
  for (const n of names) Object.defineProperty(HTMLFormElement.prototype, n, { configurable: true, value: { name: n } }) // a control, not the method
  try {
    expect(typeof (f as any).getAttribute).not.toBe('function')
    ;(globalThis as any).__cl_form_on = true
    c.attach(document.querySelector('cl-island')!, {}, undefined)
    expect(Element.prototype.getAttribute.call(f, 'data-on')).toBe('yes')
    ;(document.querySelector('button') as HTMLButtonElement).click() // an update: attributes made the render's
    expect(Element.prototype.getAttribute.call(document.querySelector('form'), 'data-on')).toBe('no')
  } finally {
    for (const n of names) delete (HTMLFormElement.prototype as any)[n]
  }
})

// #1229 (what was left): a nested island (a stateful child inside an island) that reads location.hash when it attaches
// shows it in its text, an @if branch and a bound attribute, with no setTimeout.
test('#1229: a nested island setting state from the hash at attach updates its text, @if and attributes', async () => {
  const { attachAll } = await import('../../src/runtime/loader.ts')
  const inner = `<script lang="ts">\n  let tab = state('one')\n  effect(() => { const h = (globalThis as any).__cl_nested_hash; if (h) tab = h }) // location.hash, say\n</script>\n<section class="inner" [data-tab]="tab">\n  <b class="t">{{ tab }}</b>\n  @if (tab == 'two') {\n    <p class="two">second tab</p>\n  }\n  <button type="button" (click)="tab = 'one'">one</button>\n</section>`
  const outer = `<script lang="ts">\n  let n = state(0)\n</script>\n<div class="outer"><button type="button" (click)="n++">{{ n }}</button><inner-c /></div>`
  const components = { 'inner-c': './inner.tscl' }
  const innerS = compile(inner, { file: 'inner.tscl', target: 'server', clientUrl: '/inner.tscl' }).code
  const deps = { './inner.tscl': innerS, './inner.tscl?render': innerS }
  const s = await importCode(compile(outer, { file: 'outer.tscl', target: 'server', clientUrl: '/outer.tscl', components }).code, 'nested-hash-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelectorAll('cl-island').length).toBe(2)
  expect(document.querySelector('.t')!.textContent).toBe('one')
  const oc = await importCode(compile(outer, { file: 'outer.tscl', target: 'client', components }).code, 'nested-hash-oc', deps)
  const ic = await importCode(compile(inner, { file: 'inner.tscl', target: 'client' }).code, 'nested-hash-ic')
  const t = document.querySelector('.t')!
  ;(globalThis as any).__cl_nested_hash = 'two' // in the browser
  try {
    await attachAll(document, async (src: string) => (src.includes('inner') ? ic : oc))
    expect(document.querySelector('.t')).toBe(t) // attached in place, not re-rendered
    expect(t.textContent).toBe('two')
    expect(document.querySelector('.two')?.textContent).toBe('second tab')
    expect(document.querySelector('.inner')!.getAttribute('data-tab')).toBe('two')
    ;(document.querySelector('.outer > button') as HTMLButtonElement).click() // the outer island updating leaves it so
    expect(document.querySelector('.outer > button')!.textContent).toBe('1')
    expect(document.querySelector('.t')!.textContent).toBe('two')
    ;(document.querySelector('.inner button') as HTMLButtonElement).click()
    expect(document.querySelector('.t')!.textContent).toBe('one')
    expect(document.querySelector('.two')).toBeNull()
  } finally { delete (globalThis as any).__cl_nested_hash }
})

// #1455: a keyed @for item whose @if picks another branch in the browser than on the server shows the browser's
// branch at attach, components included, as text and props do since #1079.
test('#1455: at attach, a keyed @for item renders the @if branch the browser picks', async () => {
  const card = (name: string) => `<script lang="ts">\n  const { v } = defProps<{ v: string }>()\n</script>\n<section class="${name}">${name} {{ v }}</section>`
  const list = `<script lang="ts">
  import { sections as store } from './sections.js'
  let sections = shared(store)
</script>
<div>
  @for (s of sections; track s.id) {
    @if (s.kind === 'nav') { <nav-x [v]="s.v" /> }
    @else if (s.kind === 'pricing') { <pricing-x [v]="s.v" /> }
    @else { <p class="plain">plain {{ s.v }}</p> }
  }
  <button type="button" (click)="sections = []">clear</button>
</div>`
  const components = { 'nav-x': './nav.tscl', 'pricing-x': './pricing.tscl' }
  const server = (src: string, file: string) => compile(src, { file, target: 'server' }).code
  const deps = {
    './sections.js': "import { state } from 'clarusjs/runtime'\nexport const sections = (globalThis.__cl_test_sections ??= state([{ id: 1, kind: 'nav', v: 'a' }, { id: 2, kind: 'hero', v: 'b' }]))\n",
    './nav.tscl': server(card('nav'), 'nav.tscl'), './nav.tscl?render': server(card('nav'), 'nav.tscl'),
    './pricing.tscl': server(card('pricing'), 'pricing.tscl'), './pricing.tscl?render': server(card('pricing'), 'pricing.tscl'),
  }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/l', components }).code, 'branch-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelector('.nav')!.textContent).toBe('nav a')
  const c = await importCode(compile(list, { file: 'list.tscl', target: 'client', components }).code, 'branch-c', deps)
  ;(globalThis as any).__cl_test_sections.set([{ id: 1, kind: 'pricing', v: 'c' }, { id: 2, kind: 'nav', v: 'd' }])
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect([...document.querySelectorAll('section, .plain')].map((e) => e.textContent)).toEqual(['pricing c', 'nav d'])
})

test('#1455: the same, with the @for in a stateless child the island passes the list to', async () => {
  const card = (name: string) => `<script lang="ts">\n  const { v } = defProps<{ v: string }>()\n</script>\n<section class="${name}">${name} {{ v }}</section>`
  const preview = `<script lang="ts">
  const { sections } = defProps<{ sections: { id: number; kind: string; v: string }[] }>()
</script>
<main>
  @for (s of sections; track s.id) {
    @if (s.kind === 'nav') { <nav-x [v]="s.v" /> }
    @else if (s.kind === 'pricing') { <pricing-x [v]="s.v" /> }
    @else { <p class="plain">plain {{ s.v }}</p> }
  }
</main>`
  const list = `<script lang="ts">
  import { sections as store } from './sections.js'
  let sections = shared(store)
</script>
<div>
  <preview-x [sections]="sections" />
  <button type="button" (click)="sections = []">clear</button>
</div>`
  const components = { 'nav-x': './nav.tscl', 'pricing-x': './pricing.tscl', 'preview-x': './preview.tscl' }
  const server = (src: string, file: string) => compile(src, { file, target: 'server', components }).code
  const deps = {
    './sections.js': "import { state } from 'clarusjs/runtime'\nexport const sections = (globalThis.__cl_test_sections2 ??= state([{ id: 1, kind: 'nav', v: 'a' }, { id: 2, kind: 'hero', v: 'b' }]))\n",
    './nav.tscl': server(card('nav'), 'nav.tscl'), './nav.tscl?render': server(card('nav'), 'nav.tscl'),
    './pricing.tscl': server(card('pricing'), 'pricing.tscl'), './pricing.tscl?render': server(card('pricing'), 'pricing.tscl'),
    './preview.tscl': server(preview, 'preview.tscl'), './preview.tscl?render': server(preview, 'preview.tscl'),
  }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/l', components }).code, 'branch2-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelector('.nav')!.textContent).toBe('nav a')
  const c = await importCode(compile(list, { file: 'list.tscl', target: 'client', components }).code, 'branch2-c', deps)
  ;(globalThis as any).__cl_test_sections2.set([{ id: 1, kind: 'pricing', v: 'c' }, { id: 2, kind: 'nav', v: 'd' }])
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect([...document.querySelectorAll('section, .plain')].map((e) => e.textContent)).toEqual(['pricing c', 'nav d'])
})

test('#1455: the same, with the rows\' components islands of their own', async () => {
  const card = (name: string) => `<script lang="ts">\n  const { v } = defProps<{ v: string }>()\n  let open = state(false)\n</script>\n<section class="${name}">${name} {{ v }}<button type="button" (click)="open = !open">{{ open }}</button></section>`
  const preview = `<script lang="ts">
  const { sections } = defProps<{ sections: { id: number; kind: string; v: string }[] }>()
</script>
<main>
  @for (s of sections; track s.id) {
    @if (s.kind === 'nav') { <nav-x [v]="s.v" /> }
    @else if (s.kind === 'pricing') { <pricing-x [v]="s.v" /> }
    @else { <p class="plain">plain {{ s.v }}</p> }
  }
</main>`
  const list = `<script lang="ts">
  import { sections as store } from './sections.js'
  let sections = shared(store)
</script>
<div>
  <preview-x [sections]="sections" />
  <button type="button" (click)="sections = []">clear</button>
</div>`
  const components = { 'nav-x': './nav.tscl', 'pricing-x': './pricing.tscl', 'preview-x': './preview.tscl' }
  const server = (src: string, file: string) => compile(src, { file, target: 'server', components, clientUrl: `/${file}` }).code
  const deps = {
    './sections.js': "import { state } from 'clarusjs/runtime'\nexport const sections = (globalThis.__cl_test_sections3 ??= state([{ id: 1, kind: 'nav', v: 'a' }, { id: 2, kind: 'hero', v: 'b' }]))\n",
    './nav.tscl': server(card('nav'), 'nav.tscl'), './nav.tscl?render': server(card('nav'), 'nav.tscl'),
    './pricing.tscl': server(card('pricing'), 'pricing.tscl'), './pricing.tscl?render': server(card('pricing'), 'pricing.tscl'),
    './preview.tscl': server(preview, 'preview.tscl'), './preview.tscl?render': server(preview, 'preview.tscl'),
  }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/l', components }).code, 'branch3-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelector('.nav')!.textContent).toBe('nav afalse')
  const c = await importCode(compile(list, { file: 'list.tscl', target: 'client', components }).code, 'branch3-c', deps)
  ;(globalThis as any).__cl_test_sections3.set([{ id: 1, kind: 'pricing', v: 'c' }, { id: 2, kind: 'nav', v: 'd' }])
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect([...document.querySelectorAll('section, .plain')].map((e) => e.textContent)).toEqual(['pricing cfalse', 'nav dfalse'])
})

test('#1664 review: two components of one name (a/panel.tscl, b/panel.tscl): the other one replaces the server\'s', async () => {
  const card = (name: string) => `<script lang="ts">\n  const { v } = defProps<{ v: string }>()\n  let open = state(false)\n</script>\n<section class="${name}">${name} {{ v }}<button type="button" (click)="open = !open">{{ open }}</button></section>`
  const preview = `<script lang="ts">
  const { sections } = defProps<{ sections: { id: number; kind: string; v: string }[] }>()
</script>
<main>
  @for (s of sections; track s.id) {
    @if (s.kind === 'nav') { <nav-x [v]="s.v" /> }
    @else if (s.kind === 'pricing') { <pricing-x [v]="s.v" /> }
    @else { <p class="plain">plain {{ s.v }}</p> }
  }
</main>`
  const list = `<script lang="ts">
  import { sections as store } from './sections.js'
  let sections = shared(store)
</script>
<div>
  <preview-x [sections]="sections" />
  <button type="button" (click)="sections = []">clear</button>
</div>`
  const components = { 'nav-x': './a/panel.tscl', 'pricing-x': './b/panel.tscl', 'preview-x': './preview.tscl' }
  const server = (src: string, file: string) => compile(src, { file, target: 'server', components, clientUrl: `/${file}` }).code
  const deps = {
    './sections.js': "import { state } from 'clarusjs/runtime'\nexport const sections = (globalThis.__cl_test_sections4 ??= state([{ id: 1, kind: 'nav', v: 'a' }, { id: 2, kind: 'hero', v: 'b' }]))\n",
    './a/panel.tscl': server(card('nav'), 'a/panel.tscl'), './a/panel.tscl?render': server(card('nav'), 'a/panel.tscl'),
    './b/panel.tscl': server(card('pricing'), 'b/panel.tscl'), './b/panel.tscl?render': server(card('pricing'), 'b/panel.tscl'),
    './preview.tscl': server(preview, 'preview.tscl'), './preview.tscl?render': server(preview, 'preview.tscl'),
  }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/l', components }).code, 'branch4-s', deps)
  document.body.innerHTML = s.render({})
  expect(document.querySelector('.nav')!.textContent).toBe('nav afalse')
  expect(document.querySelector('cl-island cl-island')!.getAttribute('c')).toBe('panel') // b/panel.tscl's name too
  const c = await importCode(compile(list, { file: 'list.tscl', target: 'client', components }).code, 'branch4-c', deps)
  ;(globalThis as any).__cl_test_sections4.set([{ id: 1, kind: 'pricing', v: 'c' }, { id: 2, kind: 'nav', v: 'd' }])
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, island.hasAttribute('s') ? parse(island.getAttribute('s')!) : undefined)
  expect([...document.querySelectorAll('section, .plain')].map((e) => e.textContent)).toEqual(['pricing cfalse', 'nav dfalse'])
})
