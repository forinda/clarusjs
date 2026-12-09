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
