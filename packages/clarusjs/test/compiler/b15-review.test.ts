// @vitest-environment happy-dom
// #1318 review: path writes, row writes and lens() in the compiler.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
let n = 0
async function mount(src: string) {
  const id = `rv${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  return () => document.querySelector('output')!.textContent
}
const click = (sel: string, i = 0) => (document.querySelectorAll(sel)[i] as HTMLElement).click()
const tick = () => new Promise((r) => setTimeout(r, 0))
const warnings = (src: string) => compile(src, { file: 'x.tscl', target: 'client' }).warnings.map((w) => w.message)

test('a write inside a write: the inner one lands first, as in JavaScript', async () => {
  const log = await mount(`<script>
  let items = state([1, 2])
  let out = state('')
  function go() { const r = items.push(items.pop()); out = r + ':' + items.join() }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ out }}</output></div>`)
  click('.go')
  expect(log()).toBe('2:1,2')
})

test('a value that writes the same state is worked out before the copy', async () => {
  const log = await mount(`<script>
  let form = state({ a: 0, b: 0 })
  function bump() { form.b = 5; return 1 }
  function go() { form.a = bump() }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ form.a }}|{{ form.b }}</output></div>`)
  click('.go')
  expect(log()).toBe('1|5')
})

test('keys are worked out before an awaited value, and an awaited key compiles', async () => {
  const log = await mount(`<script>
  let rows = state([{ value: 0 }, { value: 0 }])
  async function go() {
    let i = 0
    rows[i++].value = await Promise.resolve(i)
    rows[await Promise.resolve(1)].value = await Promise.resolve(7)
  }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ rows.map((r) => r.value).join() }}</output></div>`)
  click('.go')
  await tick()
  expect(log()).toBe('1,7')
})

test('a parenthesised sequence stays one value, as an argument, a value and a key', async () => {
  const log = await mount(`<script>
  let form = state({ a: 0, list: [], m: [0, 0] })
  function go() { form.list.push((1, 2)); form.a = (3, 4); form.m[(0, 1)] = 9 }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ form.a }}|{{ form.list.join() }}|{{ form.m.join() }}</output></div>`)
  click('.go')
  expect(log()).toBe('4|2|0,9')
})

test('a logical assignment whose value awaits skips the value when it should', async () => {
  const log = await mount(`<script>
  let form = state({ ready: true })
  let out = state('')
  async function go() {
    try { form.ready ||= await Promise.reject(new Error('ran')); out = 'skipped' } catch (e) { out = e.message }
  }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ out }}</output></div>`)
  click('.go')
  await tick()
  expect(log()).toBe('skipped')
})

test("a row write whose path a handler's local shadows is not compiled to the local", () => {
  const src = `<script>\n  let todos = state([{ id: 1, done: false }])\n</script>\n<ul>@for (t of todos; track t.id) {<li (click)="const todos = []; t.done = true">x</li>}</ul>`
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code).not.toContain('__cl_write(todos')
  expect(warnings(src).some((w) => /changes the row t in place/.test(w))).toBe(true)
})

test('a handler that also changes the list keeps its row write uncompiled (the index moves); reads after a row write see it', async () => {
  const src = `<script>\n  let todos = state([{ id: 1, done: false }, { id: 2, done: false }])\n</script>\n<div><ul>@for (t of todos; track t.id) {<li class="t" (click)="todos.reverse(); t.done = true">x</li>}</ul><output></output></div>`
  expect(warnings(src).some((w) => /changes the row t in place/.test(w))).toBe(true)
  const log = await mount(`<script>
  let todos = state([{ id: 1, done: false }])
  let seen = state('')
</script>
<div><ul>@for (t of todos; track t.id) {<li><button type="button" class="t" (click)="t.done = !t.done; t.done = !t.done; seen = String(t.done)">x</button></li>}</ul><output>{{ seen }}|{{ todos[0].done }}</output></div>`)
  click('.t')
  expect(log()).toBe('false|false')
})

test("lens(): a local function named lens isn't the runtime's; a model is the island's own too", () => {
  const ok = `<script>\n  import { lens } from 'clarusjs/runtime'\n  let cart = state({ x: 1 })\n  function f(lens) { return lens(cart, 'x') }\n</script>\n<div>\n<p>{{ cart.x }}</p><button (click)="f(() => 0)">x</button>\n</div>`
  expect(() => compile(ok, { file: 'x.tscl', target: 'client' })).not.toThrow()
  const model = `<script>\n  import { lens } from 'clarusjs/runtime'\n  let value = defModel(() => ({ qty: 1 }))\n  const q = lens(value, 'qty')\n</script>\n<p>{{ value.qty }}</p>`
  expect(() => compile(model, { file: 'x.tscl', target: 'client' })).toThrow(/x\.tscl:4:\d+ lens\(\) takes a store/)
  const sh = `<script>\n  import { lens } from 'clarusjs/runtime'\n  import { store } from './s.ts'\n  let cart = shared(store)\n  const q = lens(cart, 'qty')\n</script>\n<p>{{ cart.qty }}</p>`
  expect(() => compile(sh, { file: 'x.tscl', target: 'client' })).toThrow(/shared\(lens\(store, 'qty'\)\)/)
})

test('a logical assignment whose value writes the same state keeps both writes', async () => {
  const log = await mount(`<script>
  let form = state({ a: 0, b: 0, tags: undefined })
  function go() { form.a ||= (form.b = 1); form.tags ??= []; form.tags.push('x') }
</script>
<div><button type="button" class="go" (click)="go()">go</button><output>{{ form.a }}|{{ form.b }}|{{ form.tags?.join() }}</output></div>`)
  click('.go')
  expect(log()).toBe('1|1|x')
})

test('#1318: a row written after a function the handler calls reorders the list is the row clicked', async () => {
  const log = await mount(`<script>
  let todos = state([{ id: 1, done: false }, { id: 2, done: false }, { id: 3, done: false }])
  function flip() { todos = todos.toReversed() }
</script>
<div><ul>@for (t of todos; track t.id) {<li><button type="button" class="t" (click)="flip(); t.done = true; t.done = !t.done; t.done = true">x</button></li>}</ul><output>{{ todos.map((t) => t.id + (t.done ? '+' : '-')).join() }}</output></div>`)
  click('.t', 0) // row 1
  expect(log()).toBe('3-,2-,1+')
})

test('#1331 review: a keyed row\'s logical assignment whose value runs code is written to the row', async () => {
  const log = await mount(`<script>
  let todos = state([{ id: 1, done: false }, { id: 2, done: false }])
  function yes() { return true }
</script>
<div><ul>@for (t of todos; track t.id) {<li><button type="button" class="t" (click)="t.done ||= yes()">x</button></li>}</ul><output>{{ todos.map((t) => t.id + (t.done ? '+' : '-')).join() }}</output></div>`)
  click('.t', 1)
  expect(log()).toBe('1-,2+')
})

test("#1331 review: a row tracked by t['id'] keeps its write when the handler has a local named id", async () => {
  const log = await mount(`<script>
  let todos = state([{ id: 1, done: false }, { id: 2, done: false }])
</script>
<div><ul>@for (t of todos; track t['id']) {<li><button type="button" class="t" (click)="const id = t.id; t.done = id > 0">x</button></li>}</ul><output>{{ todos.map((t) => t.id + (t.done ? '+' : '-')).join() }}</output></div>`)
  click('.t', 0)
  expect(log()).toBe('1+,2-')
})

test('#1331 review: a keyed row written in an effect the handler starts doesn\'t make the effect follow its list', async () => {
  const log = await mount(`<script>
  import { effect } from 'clarusjs/runtime'
  let todos = state([{ id: 1, done: false }, { id: 2, done: false }])
  const arm = (f) => effect(f)
</script>
<div><ul>@for (t of todos; track t.id) {<li><button type="button" class="t" (click)="arm(() => { t.done = true })">x</button></li>}</ul><output>{{ todos.map((t) => t.id + (t.done ? '+' : '-')).join() }}</output></div>`)
  click('.t', 1)
  expect(log()).toBe("1-,2+") // it ran, and its write (a new list) didn't run it again: no loop
})

test('#1331 review: a comma expression in track stays the key', async () => {
  const log = await mount(`<script>
  let todos = state([{ id: 1, done: false }, { id: 2, done: false }])
</script>
<div><ul>@for (t of todos; track t.done, t.id) {<li><button type="button" class="t" (click)="t.done = true">x</button></li>}</ul><output>{{ todos.map((t) => t.id + (t.done ? '+' : '-')).join() }}</output></div>`)
  click('.t', 1)
  expect(log()).toBe('1-,2+')
})
