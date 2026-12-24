// @vitest-environment happy-dom
// Signal rewrites in a <script> and in handlers that compiled to code the browser runs differently from the server:
// #1226 (an assignment whose value is used), #883 C3 (locals in a switch case or a class static block shadowing a
// signal), C1 (a destructured state()) and C5 (count.set()/count.get() written on a signal name).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

let n = 0
/** Server-render `src`, attach its client module, and return the <output>'s text after render and after attach. */
async function mount(src: string) {
  const id = `rw${n++}`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  const server = document.querySelector('output')!.textContent
  await attachAll(document, async () => c)
  const log = () => document.querySelector('output')!.textContent
  return { server, log }
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()
const fails = (src: string): ClarusError => {
  try { compile(src, { file: 'x.tscl', target: 'client' }) } catch (e) { return e as ClarusError }
  throw new Error('compiled')
}

test('#1226: a chained assignment sets every state, in the script and in a handler', async () => {
  const { server, log } = await mount(`<script>
  let a = state(1)
  let b = state(2)
  a = b = 5
</script>
<div>
<button type="button" (click)="a = b = 7">set</button>
<output>{{ a }}|{{ b }}</output>
</div>
`)
  expect(server).toBe('5|5')
  expect(log()).toBe('5|5')
  click('button')
  expect(log()).toBe('7|7')
})

test('#1226: a compound assignment used as a value gives the new value', async () => {
  const { server, log } = await mount(`<script>
  let a = state(1)
  let x = state(0)
  let s = state('')
  let m = state(null)
  x = (a += 1)
  function more() { x = (a *= 3); s = (s ||= 'z') + (m ??= 'q') }
</script>
<div>
<button type="button" (click)="more()">more</button>
<output>{{ a }}|{{ x }}|{{ s }}|{{ m }}</output>
</div>
`)
  expect(server).toBe('2|2||')
  expect(log()).toBe('2|2||')
  click('button')
  expect(log()).toBe('6|6|zq|q')
})

test('#1226: a form reset a = b = c = "" clears every field', async () => {
  const { log } = await mount(`<script>
  let a = state('x')
  let b = state('y')
  let c = state('z')
  const r = derived(() => a + b + c)
</script>
<div>
<button type="button" (click)="a = b = c = ''">reset</button>
<output>{{ a }}|{{ b }}|{{ c }}|{{ r }}</output>
</div>
`)
  expect(log()).toBe('x|y|z|xyz')
  click('button')
  expect(log()).toBe('|||')
})

test('#883 C3: a let in a switch case shadows a signal of the same name', async () => {
  const { server, log } = await mount(`<script>
  let k = state(0)
  function pick(v) {
    switch (v) {
      case 1:
        let k = 'one'
        return k
      default:
        return 'other'
    }
  }
  const label = pick(1)
  // The discriminant is outside the cases' scope: it reads the state.
  function outer() {
    switch (k) {
      case 0:
        let k = 'zero'
        return k
      default:
        return 'n'
    }
  }
  const w = outer()
</script>
<div>
<button type="button" (click)="k++">+</button>
<output>{{ k }}|{{ label }}|{{ w }}</output>
</div>
`)
  expect(server).toBe('0|one|zero')
  click('button') // attached: the script ran in the browser without reading 'one'.get()
  expect(log()).toBe('1|one|zero')
})

test('#883 C3: a let in a class static block shadows a signal of the same name', async () => {
  const { server, log } = await mount(`<script>
  let k = state(0)
  class C {
    static v
    static {
      let k = 4
      C.v = k + 1
    }
  }
  const v = C.v
</script>
<div>
<button type="button" (click)="k++">+</button>
<output>{{ k }}|{{ v }}</output>
</div>
`)
  expect(server).toBe('0|5')
  click('button')
  expect(log()).toBe('1|5')
})

test('#883 C3: a var in a nested block shadows a signal of the same name in the whole function', async () => {
  const { server, log } = await mount(`<script>
  let count = state(0)
  function f(x) {
    if (x) { var count = 5 }
    return count
  }
  function g() {
    for (var i = 0; i < 1; i++) { try { var count = 'g' } catch {} }
    const h = () => count // the arrow sees g's var
    return h()
  }
  function k() {
    { const inner = () => { var count = 1; return count }; inner() }
    return count // inner's var is its own: this reads the state
  }
  const a = f(true)
  const b = g()
</script>
<div>
<button type="button" (click)="count++">+</button>
<output>{{ count }}|{{ a }}|{{ b }}|{{ k() }}</output>
</div>
`)
  expect(server).toBe('0|5|g|0')
  click('button')
  expect(log()).toBe('1|5|g|1')
})

test('#883 C1: a destructured state(), derived() or shared() is a located error', () => {
  for (const [decl, col] of [['let { a, b } = state({ a: 1, b: 2 })', 7], ['let [a, b] = state([1, 2])', 7], ['const { a } = derived(() => ({ a: 1 }))', 9]] as const) {
    const e = fails(`<script>\n  ${decl}\n</script>\n<p>{{ a }}</p>\n`)
    expect(e).toBeInstanceOf(ClarusError)
    expect(e.message).toMatch(new RegExp(`^x\\.tscl:2:${col} `))
    expect(e.message).toContain('declare one state per name, or one state holding the object')
  }
})

test('#883 C5: count.set()/count.get() on a signal name is a located error saying what to write', () => {
  const set = fails(`<script>\n  let count = state(0)\n  function inc() { count.set(count.get() + 1) }\n</script>\n<button type="button" (click)="inc()">{{ count }}</button>\n`)
  expect(set).toBeInstanceOf(ClarusError)
  expect(set.message).toMatch(/^x\.tscl:3:20 /)
  expect(set.message).toContain('write count = …')
  expect(set.message).not.toContain('Map')
  const get = fails(`<script>\n  let count = state(0)\n  const twice = derived(() => count.get() * 2)\n</script>\n<p>{{ twice }}</p>\n`)
  expect(get.message).toMatch(/^x\.tscl:3:31 /)
  expect(get.message).toContain('read it as count')
})

test('#883 C5: in a handler, the warning says to assign, not to copy a Map', () => {
  const { warnings } = compile(`<script>\n  let count = state(0)\n</script>\n<button type="button" (click)="count.set(count.get() + 1)">{{ count }}</button>\n`, { file: 'x.tscl', target: 'client' })
  expect(warnings.map((w) => w.message)).toEqual([expect.stringContaining('write count = …')])
  expect(warnings[0]!.message).not.toContain('Map')
})

test('#883 C5: a real Map or Set in state keeps get(key) and set(key, value), compiled to a copy (#1299)', () => {
  const src = `<script>\n  let m = state(new Map())\n  let tags = state(new Set())\n  function put(k, v) { m.set(k, v) }\n  const one = derived(() => m.get('a'))\n  const has = derived(() => tags.has(1))\n</script>\n<button type="button" (click)="put('a', 1)">{{ one }} {{ has }}</button>\n`
  const { warnings } = compile(src, { file: 'x.tscl', target: 'client' })
  expect(warnings.map((w) => w.message)).toEqual([])
  // A shadowing local of the same name is its own Map.
  expect(() => compile(`<script>\n  let count = state(0)\n  function f() { const count = new Map(); count.set(1); return count.get() }\n</script>\n<p>{{ count }}</p>\n`, { file: 'x.tscl', target: 'client' })).not.toThrow()
})

test('#883 C2: a destructuring assignment sets each state it names, in a function and in a handler, and keeps its value', async () => {
  const { server, log } = await mount(`<script>
  let a = state(1)
  let b = state(2)
  let c = state('')
  let plain = 0
  let last = state('')
  function swap() { [a, b] = [b, a] }
  function load(p) { const r = ({ a, b: plain, c = 'd' + a } = p); last = JSON.stringify(r) }
  function rest(xs) { [a, ...c] = xs }
</script>
<div>
<button type="button" class="swap" (click)="swap()">swap</button>
<button type="button" class="load" (click)="load({ a: 9, b: 4 })">load</button>
<button type="button" class="rest" (click)="rest([5, 'x', 'y'])">rest</button>
<button type="button" class="inline" (click)="[b, a] = [a * 10, b * 10]">inline</button>
<output>{{ a }}|{{ b }}|{{ String(c) }}|{{ plain }}|{{ last }}</output>
</div>
`)
  expect(server).toBe('1|2||0|')
  expect(log()).toBe('1|2||0|')
  click('.swap')
  expect(log()).toBe('2|1||0|')
  // b: plain writes the plain let, not the state b. c's default reads a as just assigned (9), as JavaScript (and the
  // server's render) does.
  click('.load')
  expect(log()).toBe('9|1|d9|0|{"a":9,"b":4}')
  click('.rest')
  expect(log()).toBe('5|1|x,y|0|{"a":9,"b":4}')
  click('.inline')
  expect(log()).toBe('10|50|x,y|0|{"a":9,"b":4}')
})

test('#883 C2 review: a right side written as a sequence stays one value', async () => {
  const { log } = await mount(`<script>
  let a = state(1)
  let b = state(2)
</script>
<div>
<button type="button" class="seq" (click)="[a, b] = (0, [3, 4])">seq</button>
<output>{{ a }}|{{ b }}</output>
</div>
`)
  click('.seq')
  expect(log()).toBe('3|4')
})

test('#883 C2 review: an effect that destructures into signals follows only what it reads', async () => {
  const { log } = await mount(`<script>
  let src = state([1, 2])
  let a = state({ x: 0 })
  let b = state({ x: 0 })
  effect(() => { [a, b] = src.map((x) => ({ x })) }) // new objects each run: following a and b would loop
</script>
<div>
<button type="button" class="next" (click)="src = [3, 4]">next</button>
<output>{{ a.x }}|{{ b.x }}</output>
</div>
`)
  expect(log()).toBe('1|2')
  click('.next')
  expect(log()).toBe('3|4')
})

test('#883 C2 review 2: a target that throws keeps the writes made before it, as JavaScript does', async () => {
  const { log } = await mount(`<script>
  let a = state(0)
  let b = state(0)
  const box = { set c(v) { throw Error('no') } }
  function go() { try { [a, box.c, b] = [1, 2, 3] } catch {} }
</script>
<div>
<button type="button" class="go" (click)="go()">go</button>
<output>{{ a }}|{{ b }}</output>
</div>
`)
  click('.go')
  expect(log()).toBe('1|0')
})

test('#883 C2 review 2: await or yield in such a pattern is a located error', () => {
  const src = `<script>
  let a = state(0)
  async function load(p) { ({ a = await p.fallback } = p) }
</script>
<div>
<p>{{ a }}</p><button (click)="load({})">x</button>
</div>`
  expect(() => compile(src, { file: 'x.tscl', target: 'client' })).toThrow(/x\.tscl:3:\d+ .*await/)
})

test('#883 C2 review 3: a target a later default reads, but never reached, is not written', async () => {
  const { log } = await mount(`<script>
  let a = state(0)
  let b = state(0)
  const box = { set c(v) { a = 9; throw Error('stop') } }
  function go() { try { [box.c, a, b = a] = [1, 2] } catch {} }
</script>
<div>
<button type="button" class="go" (click)="go()">go</button>
<output>{{ a }}|{{ b }}</output>
</div>
`)
  click('.go')
  expect(log()).toBe('9|0') // as JavaScript: box.c's setter wrote a, then threw before a and b were assigned
})

test('#883 C2 review 3: await in such a pattern in an event handler is a located error too', () => {
  const src = `<script>
  let a = state(0)
</script>
<div>
<p>{{ a }}</p><button (click)="[a = await Promise.resolve(7)] = []">x</button>
</div>`
  expect(() => compile(src, { file: 'x.tscl', target: 'client' })).toThrow(/x\.tscl:5:\d+ .*await/)
})
