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
