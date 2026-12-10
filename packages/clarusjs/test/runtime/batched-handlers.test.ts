// @vitest-environment happy-dom
// #1299 (#885 C11, #839 P4): the writes one event's handlers make run the effects once, after the handlers, as in Vue,
// Svelte and Solid; and batch() gives back what its function returns.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { batch, effect, state } from '../../src/runtime/signals.ts'
import { importCode } from '../helpers.ts'

const g = globalThis as { __log?: string[] }
afterEach(() => { document.body.innerHTML = ''; delete g.__log })

const island = `<script>
  let a = state(0)
  let b = state(0)
  effect(() => { const seen = a + ',' + b; globalThis.__log?.push(seen) })
  function both() { a++; b++ }
</script>
<div>
  <button type="button" class="inline" (click)="a++; b++">both</button>
  <button type="button" class="fn" (click)="both()">fn</button>
  <p class="out" (click)="a = 10"><span class="inner" (click)="b = 20">{{ a }}/{{ b }}</span></p>
</div>`

async function mount(name: string) {
  const s = await importCode(compile(island, { file: 'bh.tscl', target: 'server', clientUrl: '/bh.tscl' }).code, `${name}-s`)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(island, { file: 'bh.tscl', target: 'client' }).code, `${name}-c`)
  await attachAll(document, async () => c)
  g.__log = []
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()

test('one event\'s writes run an effect once, with all of them, inline or in a function', async () => {
  await mount('bh1')
  click('.inline')
  expect(g.__log).toEqual(['1,1'])
  click('.fn')
  expect(g.__log).toEqual(['1,1', '2,2'])
})

test('handlers on the element and on one further out, for one event, update once together', async () => {
  await mount('bh2')
  click('.inner')
  expect(g.__log).toEqual(['10,20'])
  expect(document.querySelector('.inner')!.textContent).toBe('10/20')
})

test('batch() gives back what its function returns, nested too', () => {
  const n = state(1)
  const seen: number[] = []
  effect(() => { seen.push(n.get()) })
  expect(batch(() => { n.set(2); return 'done' })).toBe('done')
  expect(batch(() => batch(() => 7))).toBe(7)
  expect(seen).toEqual([1, 2])
})

// The ui-site chip input: two writes to a bound @model in one handler, each reading the last. The parent's new props
// arrive after the handler (its update is batched), so the child keeps what it wrote meanwhile.
const chips = `<script lang="ts">
  let values = defModel<string[]>(() => [])
  function add(v: string) { values = [...values, v] }
</script>
<div class="chips"><button type="button" class="two" (click)="add('a'); add('b')">two</button><span class="own">{{ values.join(',') }}</span></div>
`
const holder = `@import chips from './chips.tscl'
<script>
  let tags = state(['x'])
</script>
<div><chips [(values)]="tags" /><p class="tags">{{ tags.join(',') }}</p></div>
`

test('two writes to a bound @model in one handler both land, in the child and in the parent', async () => {
  const server = compile(chips, { file: 'chips.tscl', target: 'server', clientUrl: '/chips.js' }).code
  const deps = { './chips.tscl': server, './chips.tscl?render': server }
  const s = await importCode(compile(holder, { file: 'holder.tscl', target: 'server', clientUrl: '/holder.js' }).code, 'bh-m-s', deps)
  const pc = await importCode(compile(holder, { file: 'holder.tscl', target: 'client' }).code, 'bh-m-pc', deps)
  const cc = await importCode(compile(chips, { file: 'chips.tscl', target: 'client' }).code, 'bh-m-cc')
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/holder.js' ? pc : cc))
  click('.two')
  expect(document.querySelector('.tags')!.textContent).toBe('x,a,b')
  expect(document.querySelector('.own')!.textContent).toBe('x,a,b')
})
