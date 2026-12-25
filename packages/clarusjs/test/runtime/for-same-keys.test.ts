// @vitest-environment happy-dom
// #1299: a @for whose keys match its rows one for one (an item changed, as a path write or a two-way binding into
// rows[$index] does) gives each row its item and skips the keyed diff and the reorder; anything else still diffs.
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

let n = 0
async function mount(src: string) {
  const id = `fk${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
}
const texts = () => [...document.querySelectorAll('li')].map((li) => li.textContent).join()

test('one item changed: its row updates, no node moves or is replaced, and a later reorder still diffs', async () => {
  await mount(`<script>
  let rows = state([{ id: 1, n: 0 }, { id: 2, n: 0 }, { id: 3, n: 0 }])
</script>
<div><ul>@for (r of rows; track r.id) {<li>{{ r.id }}:{{ r.n }}</li>}</ul>
<button type="button" class="one" (click)="rows[1].n++">one</button><button type="button" class="flip" (click)="rows = rows.toReversed()">flip</button></div>
`)
  const lis = [...document.querySelectorAll('li')]
  const changes: MutationRecord[] = []
  const watch = new MutationObserver((m) => changes.push(...m))
  watch.observe(document.querySelector('ul')!, { childList: true })
  ;(document.querySelector('.one') as HTMLElement).click()
  await Promise.resolve()
  expect(texts()).toBe('1:0,2:1,3:0')
  expect(watch.takeRecords().concat(changes)).toEqual([])
  expect([...document.querySelectorAll('li')]).toEqual(lis)
  ;(document.querySelector('.flip') as HTMLElement).click()
  expect(texts()).toBe('3:0,2:1,1:0')
})

test('a list that is not an array, and rows with repeated keys, still update', async () => {
  await mount(`<script>
  let tags = state(new Set(['a', 'b']))
  let dup = state([{ k: 1, v: 'x' }, { k: 1, v: 'y' }])
</script>
<div><ul>@for (t of tags; track t) {<li>{{ t }}</li>}@for (d of dup; track d.k) {<li>{{ d.v }}</li>}</ul>
<button type="button" class="go" (click)="tags.add('c'); dup[1].v = 'z'">go</button></div>
`)
  expect(texts()).toBe('a,b,x,y')
  ;(document.querySelector('.go') as HTMLElement).click()
  expect(texts()).toBe('a,b,c,x,z')
})

test("a two-way binding into rows[$index] writes that item only: the others keep their identity", async () => {
  const src = `<script>
  let rows = state([{ id: 1, name: 'a' }, { id: 2, name: 'b' }])
  let first = state(null)
</script>
<div><button type="button" class="mark" (click)="first = rows[0]">mark</button><ul>@for (r of rows; track r.id) {<li><input [(value)]="rows[$index].name" /></li>}</ul><output>{{ rows.map((r) => r.name).join() }}|{{ rows[0] === first }}</output></div>`
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code).toContain('__cl_write(rows, [$index.get()], (__cl_o) => __cl_o.name = ')
  await mount(src)
  ;(document.querySelector('.mark') as HTMLElement).click()
  const input = document.querySelectorAll('input')[1]!
  input.value = 'B'
  input.dispatchEvent(new Event('input'))
  expect(document.querySelector('output')!.textContent).toBe('a,B|true')
})

test('a list with a hole (delete rows[i]) still updates', async () => {
  await mount(`<script>
  let rows = state([{ id: 1 }, { id: 2 }, { id: 3 }])
</script>
<div><ul>@for (r of rows; track $index) {<li>{{ r?.id ?? '-' }}</li>}</ul>
<button type="button" class="hole" (click)="delete rows[1]">hole</button><button type="button" class="add" (click)="rows.push({ id: 4 })">add</button></div>
`)
  ;(document.querySelector('.hole') as HTMLElement).click()
  expect(texts()).toBe('1,-,3')
  ;(document.querySelector('.add') as HTMLElement).click()
  expect(texts()).toBe('1,-,3,4')
})

test('#842: the dev warning for a repeated key prints an object key readably, and a cyclic one without throwing', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await mount(`<script lang="ts">
  const k = { id: 7 }
  let on = state(true)
  const cyc = () => { const c: any = {}; c.self = c; return [{ c, v: 'p' }, { c, v: 'q' }] }
</script>
<div><ul>@for (d of on ? [{ k, v: 'x' }, { k, v: 'y' }] : []; track d.k) {<li>{{ d.v }}</li>}@for (d of on ? cyc() : []; track d.c) {<li>{{ d.v }}</li>}</ul></div>
`)
    const msgs = warn.mock.calls.map((a) => String(a[0])).filter((m) => m.includes('duplicate key'))
    expect(msgs).toHaveLength(2)
    expect(msgs[0]).toContain('duplicate key {"id":7}')
    expect(msgs[1]).toContain('duplicate key [object Object]')
    expect(texts()).toBe('x,y,p,q')
  } finally { warn.mockRestore() }
})

// #842 P6: rows keyed by object identity (track r, or by an object) are all recreated when the same records come back
// as new objects (a refetch): correct, but silent. Development says so once per list (Angular's NG0956); keys by id,
// or a list that only grows, say nothing.
test('#842: development warns once when every row of a list keyed by objects is recreated', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await mount(`<script>
  let rows = state([{ id: 1 }, { id: 2 }])
  let byId = state([{ id: 1 }, { id: 2 }])
  let more = state([{ id: 1 }])
</script>
<div><ul>@for (r of rows; track r) {<li>{{ r.id }}</li>}@for (r of byId; track r.id) {<li>{{ r.id }}</li>}@for (r of more; track r) {<li>{{ r.id }}</li>}</ul>
<button type="button" class="refetch" (click)="rows = rows.map((r) => ({ ...r })); byId = byId.map((r) => ({ ...r }))">refetch</button>
<button type="button" class="grow" (click)="more = [...more, { id: 2 }]">grow</button></div>
`)
    const said = () => warn.mock.calls.map((a) => String(a[0])).filter((m) => m.includes('recreated'))
    ;(document.querySelector('.grow') as HTMLElement).click()
    expect(said()).toEqual([])
    ;(document.querySelector('.refetch') as HTMLElement).click()
    expect(said()).toEqual(['[clarusjs] @for: every row was recreated, its object keys all new; for the same records fetched again, track by an id (track item.id)'])
    ;(document.querySelector('.refetch') as HTMLElement).click()
    expect(said()).toHaveLength(1) // once per list
  } finally { warn.mockRestore() }
})
