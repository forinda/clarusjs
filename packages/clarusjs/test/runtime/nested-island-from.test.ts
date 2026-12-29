// @vitest-environment happy-dom
// #1897: a nested island's from() (clarusjs/interop) subscribes once, when the island attaches: not again while its
// parent renders its HTML in the browser (an @for row, an @if branch, a re-render with new props). A ?render module's
// own effect(), onDispose() and browser are the build's no-op ones (vite/plugin.ts, #833); a module it imports, such as
// interop, is the page's.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

let k = 0
const tick = () => new Promise((r) => setTimeout(r, 0))
function zustand<S extends object>(initial: S) {
  let st = initial
  const fns = new Set<(s: S, p: S) => void>()
  return {
    fns,
    getState: () => st,
    setState(part: Partial<S>) { const p = st; st = { ...st, ...part }; fns.forEach((f) => f(st, p)) },
    subscribe(fn: (s: S, p: S) => void) { fns.add(fn); return () => fns.delete(fn) },
  }
}
const store = `export const zus = globalThis.__nif_zus\n`

async function mount(files: Record<string, string>, main: string) {
  const id = k++
  const sdeps: Record<string, string> = { './store.js': store }, cdeps: Record<string, string> = { './store.js': store }
  for (const [f, src] of Object.entries(files)) if (f !== main) {
    sdeps[`./${f}`] = compile(src, { file: f, target: 'server', clientUrl: `/${f}` }).code
    cdeps[`./${f}?render`] = sdeps[`./${f}`]!
    cdeps[`./${f}`] = sdeps[`./${f}`]!
  }
  const mods: Record<string, any> = {}
  for (const [f, src] of Object.entries(files)) mods[`/${f}`] = await importCode(compile(src, { file: f, target: 'client' }).code, `nif-c${id}-${f}`, cdeps)
  const s = await importCode(compile(files[main]!, { file: main, target: 'server', clientUrl: `/${main}` }).code, `nif-s${id}`, sdeps)
  document.body.innerHTML = s.render({})
  ;(globalThis as any).__nif_open = 0
  ;(globalThis as any).__nif_zus.fns.clear() // the server render ran in a DOM here: a real server never subscribes
  await attachAll(document, async (url: string) => mods[url])
  await tick()
}

const child = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { zus } from './store.js'
  let { id } = defProps<{ id: number }>()
  let n = shared(from(zus, { get: () => zus.getState().n, set: (n) => zus.setState({ n }) }))
</script>
<span class="c">{{ id }}:{{ n }}</span>`
const parent = `<script lang="ts">
  import Child from './child.tscl'
  let ids = state([1, 2, 3])
  let on = state(true)
</script>
<div>
<button id="clear" (click)="ids = []">clear</button>
<button id="toggle" (click)="on = !on">toggle</button>
@for (id of ids; track id) { <Child [id]="id" /> }
@if (on) { <Child [id]="99" /> }
</div>`

test('nested islands in @for rows and an @if branch subscribe once each and unsubscribe when removed', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: 0 }))
  await mount({ 'child.tscl': child, 'p.tscl': parent }, 'p.tscl')
  const counts = [z.fns.size]
  ;(document.querySelector('#clear') as HTMLElement).click(); await tick(); counts.push(z.fns.size)
  ;(document.querySelector('#toggle') as HTMLElement).click(); await tick(); counts.push(z.fns.size)
  ;(document.querySelector('#toggle') as HTMLElement).click(); await tick(); counts.push(z.fns.size)
  ;(document.querySelector('#toggle') as HTMLElement).click(); await tick(); counts.push(z.fns.size)
  expect(counts).toEqual([4, 1, 0, 1, 0])
})
test('many rows: 500 nested islands subscribe and all unsubscribe when the list empties', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: 0 }))
  const big = parent.replace('state([1, 2, 3])', 'state(Array.from({ length: 500 }, (_, i) => i))').replace('@if (on) { <Child [id]="99" /> }', '')
  await mount({ 'child.tscl': child, 'p.tscl': big }, 'p.tscl')
  expect(z.fns.size).toBe(500)
  ;(document.querySelector('#clear') as HTMLElement).click()
  await tick()
  expect(z.fns.size).toBe(0)
})

test('[(value)] two-way into an external store: typing writes the store; what the store made of it shows', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: '' as unknown as number }))
  const input = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { zus } from './store.js'
  let q = shared(from(zus, { get: () => String(zus.getState().n), set: (v) => zus.setState({ n: (v as string).toUpperCase() as any }) }))
</script>
<div><input [(value)]="q" /><b>{{ q }}</b></div>`
  await mount({ 'i.tscl': input }, 'i.tscl')
  const el = document.querySelector('input')!
  el.value = 'abc'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(z.getState().n).toBe('ABC')
  expect(document.querySelector('b')!.textContent).toBe('ABC')
  expect(el.value).toBe('ABC')
  z.setState({ n: 'from-elsewhere' as any })
  await tick()
  expect(el.value).toBe('from-elsewhere')
})

test('[(value)] on a number input bound to an external numeric store', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: 1 }))
  const input = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { zus } from './store.js'
  let n = shared(from(zus, { get: () => zus.getState().n, set: (n) => zus.setState({ n }) }))
</script>
<div><input type="number" [(value)]="n" /></div>`
  await mount({ 'n.tscl': input }, 'n.tscl')
  const el = document.querySelector('input')!
  el.value = '7'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(z.getState().n).toBe(7)
})

test('one module-level from() read by two islands: one subscription; both update', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: 0 }))
  const a = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { zus } from './store.js'
  let n = shared(from(zus, { get: () => zus.getState().n }))
</script>
<div><i class="a">{{ n }}</i><button (click)="zus.setState({ n: n + 1 })">+</button></div>`
  const page = `<script lang="ts">import A from './a.tscl'</script><div><A /><A /></div>`
  await mount({ 'a.tscl': a, 'pg.tscl': page }, 'pg.tscl')
  ;(document.querySelector('button') as HTMLElement).click()
  await tick()
  expect([...document.querySelectorAll('.a')].map((e) => e.textContent)).toEqual(['1', '1'])
})

test('a nested island re-rendered with new props: subscriptions do not pile up', async () => {
  const z = ((globalThis as any).__nif_zus = zustand({ n: 0 }))
  const p2 = `<script lang="ts">
  import Child from './child.tscl'
  let c = state(0)
</script>
<div><button id="inc" (click)="c++">+</button><Child [id]="c" /></div>`
  await mount({ 'child.tscl': child, 'p2.tscl': p2 }, 'p2.tscl')
  const counts = [z.fns.size]
  for (let i = 0; i < 5; i++) { (document.querySelector('#inc') as HTMLElement).click(); await tick(); counts.push(z.fns.size) }
  expect(document.querySelector('.c')!.textContent).toBe('5:0')
  expect(counts).toEqual([1, 1, 1, 1, 1, 1])
})

test('a producer source (a socket, a channel) in a nested island in a row is opened once per row', async () => {
  ;(globalThis as any).__nif_zus = zustand({ n: 0 })
  ;(globalThis as any).__nif_open = 0
  const sock = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  let { id } = defProps<{ id: number }>()
  let v = shared(from<number>((set) => { globalThis.__nif_open++; return () => { globalThis.__nif_open-- } }, { initial: 0 }))
</script>
<span class="c">{{ id }}:{{ v }}</span>`
  const list = `<script lang="ts">
  import Sock from './sock.tscl'
  let ids = state([1, 2, 3])
</script>
<div><button id="clear" (click)="ids = []">clear</button>@for (id of ids; track id) { <Sock [id]="id" /> }</div>`
  await mount({ 'sock.tscl': sock, 'l.tscl': list }, 'l.tscl')
  ;(globalThis as any).__nif_open_after_attach = (globalThis as any).__nif_open
  expect((globalThis as any).__nif_open).toBe(3)
})

