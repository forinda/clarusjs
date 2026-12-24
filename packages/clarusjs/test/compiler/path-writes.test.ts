// @vitest-environment happy-dom
// #1299 (#839 C1): a change in place to a state (form.a.b = 1, items.push(x), delete form.a, a Map's set()) compiles
// to a copy along its path, set on the state, so the page updates. Values off the path keep their identity.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

let n = 0
async function mount(src: string) {
  const id = `pw${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  const server = document.querySelector('output')!.textContent
  await attachAll(document, async () => c)
  const log = () => document.querySelector('output')!.textContent
  return { server, log }
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()
const warnings = (src: string) => compile(src, { file: 'x.tscl', target: 'client' }).warnings.map((w) => w.message)

test('writes into a state in a function and in a handler update the page', async () => {
  const { log } = await mount(`<script>
  let form = state({ addr: { city: 'a' }, n: 1, tags: ['x'], gone: 1 })
  function go() { form.addr.city = 'b'; form.n += 2; form.n++; form.tags.push('y'); delete form.gone }
</script>
<div><button type="button" class="go" (click)="go()">go</button><button type="button" class="h" (click)="form.addr.city = 'c'; form.tags[0] = 'z'">h</button>
<output>{{ form.addr.city }}|{{ form.n }}|{{ form.tags.join() }}|{{ 'gone' in form }}</output></div>
`)
  expect(log()).toBe('a|1|x|true')
  click('.go')
  expect(log()).toBe('b|4|x,y|false')
  click('.h')
  expect(log()).toBe('c|4|z,y|false')
})

test('each write keeps what JavaScript gives back, and what is off the path keeps its identity', async () => {
  const { log } = await mount(`<script>
  let items = state([{ id: 1, done: false }, { id: 2, done: false }])
  let out = state('')
  function go() {
    const first = items[1]
    const len = items.push({ id: 3, done: false })
    const old = items[0].id++
    const set = (items[0].done = true)
    out = [len, old, set, items[0].id, first === items[1]].join()
  }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ out }}</output></div>
`)
  click('.go')
  expect(log()).toBe('3,1,true,2,true')
})

test('Map and Set methods on a state update the page', async () => {
  const { log } = await mount(`<script>
  let m = state(new Map([['a', 1]]))
  let s = state({ seen: new Set(['x']) })
  function go() { m.set('b', 2); m.delete('a'); s.seen.add('y') }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ [...m.keys()].join() }}|{{ [...s.seen].join() }}</output></div>
`)
  click('.go')
  expect(log()).toBe('b|x,y')
})

test('an effect that changes a state in place does not follow that state', async () => {
  const { log } = await mount(`<script>
  let tick = state(0)
  let seen = state([])
  effect(() => { seen.push(tick) })
</script>
<div><button type="button" class="go" (click)="tick++">go</button><output>{{ seen.join() }}</output></div>
`)
  const before = log() // the effect ran on the server and again in the browser
  click('.go')
  expect(log()).toBe(`${before},1`) // once more, not again for its own write
})

test('a top-level write in place runs once: the server renders it and the browser keeps that', async () => {
  const { server, log } = await mount(`<script>
  let items = state([1])
  items.push(2)
  let form = state({ a: 1 })
  form.a++
</script>
<div><output>{{ items.join() }}|{{ form.a }}</output></div>
`)
  expect(server).toBe('1,2|2')
  expect(log()).toBe('1,2|2')
})

test('the server copies too: an initial value from outside the component is never changed', async () => {
  const src = `<script lang="ts">
  import { seed } from './seed.ts'
  let items = state(seed)
  items.push(2)
</script>
<div>
<p>{{ items.length }}</p><button (click)="items.push(3)">x</button>
</div>`
  const code = compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code
  expect(code).toContain('__cl_at(')
  expect(code).not.toMatch(/items\.push\(2\)/)
})

test('no "changes in place" warning where the write is compiled; inputs and derived values keep it', () => {
  expect(warnings(`<script>
  let form = state({ a: 1 })
  function go() { form.a = 2 }
</script>
<div><p>{{ form.a }}</p><button (click)="go(); form.a++">x</button></div>`).filter((w) => /in place/.test(w))).toEqual([])
  expect(warnings(`<script>
  let n = state(1)
  const box = derived(() => ({ v: n }))
  function go() { box.v = 2 }
</script>
<div><p>{{ box.v }}</p><button (click)="go()">x</button></div>`).some((w) => /box\.v = … changes box in place/.test(w))).toBe(true)
})

test('await in the value or in a method argument still works, with no semicolons', async () => {
  const { log } = await mount(`<script>
  let form = state({ a: 1, list: [] })
  async function go() {
    const wait = (1)
    form.a = await Promise.resolve(5 * wait)
    form.list.push(await Promise.resolve('k'))
  }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ form.a }}|{{ form.list.join() }}</output></div>
`)
  click('.go')
  await new Promise((r) => setTimeout(r, 0))
  expect(log()).toBe('5|k')
})

test("a model's own value changed in place is written through the model", async () => {
  const { log } = await mount(`<script>
  let value = defModel(() => ({ n: 1, tags: [] }))
  function go() { value.n++; value.tags.push('a') }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ value.n }}|{{ value.tags.join() }}</output></div>
`)
  click('.go')
  expect(log()).toBe('2|a')
})

test("a @for row's item changed in place in a handler changes the list, at that row", async () => {
  const { log } = await mount(`<script>
  let todos = state([{ id: 1, done: false, tags: [] }, { id: 2, done: false, tags: [] }])
</script>
<div><ul>@for (t of todos; track t.id) {<li><button type="button" class="t" (click)="t.done = !t.done; t.tags.push('x')">{{ t.done }}</button></li>}</ul>
<output>{{ todos.map((t) => t.done + ':' + t.tags.length).join() }}</output></div>
`)
  ;(document.querySelectorAll('.t')[1] as HTMLElement).click()
  expect(log()).toBe('false:0,true:1')
  ;(document.querySelectorAll('.t')[1] as HTMLElement).click()
  expect(log()).toBe('false:0,false:2')
})

test('a row of a nested @for, its outer loop naming its index, changes the outer list at both rows', async () => {
  const { log } = await mount(`<script>
  let groups = state([{ id: 1, items: [{ id: 1, n: 0 }, { id: 2, n: 0 }] }])
</script>
<div><ul>@for (g of groups; track g.id; let i = $index) {<li><ul>@for (t of g.items; track t.id) {<li><button type="button" class="t" (click)="t.n++">{{ t.n }}</button></li>}</ul></li>}</ul>
<output>{{ groups[0].items.map((t) => t.n).join() }}</output></div>
`)
  ;(document.querySelectorAll('.t')[1] as HTMLElement).click()
  expect(log()).toBe('0,1')
})

test("rows the compiler can't write keep the warning: a list worked out in the template, an outer loop with no index name", () => {
  const ws = (t: string) => warnings(`<script>\n  let items = state([])\n</script>\n<ul>${t}</ul>`).filter((w) => /in place/.test(w))
  expect(ws('<div>\n@for (t of items; track t.id) {<li (click)="t.n++">x</li>}\n</div>')).toEqual([])
  expect(ws('<div>\n@for (t of items.slice(1); track t.id) {<li (click)="t.n++">x</li>}\n</div>')).toHaveLength(1)
  expect(ws('<div>\n@for (g of items; track g.id) {<li><ul>@for (t of g.ts; track t.id) {<li (click)="g.open = true">x</li>}</ul></li>}\n</div>')).toHaveLength(1)
})
