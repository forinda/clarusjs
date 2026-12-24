// @vitest-environment happy-dom
// #833·8: defModel<T>(() => d, { get, set }), as Vue's defineModel({ get, set }). The child stores set(next) and sends
// set(next) up; it always reads get(...): its own value or the parent's, on the server too. So a bound child and an
// unbound one show the same value, and nothing flickers on the round trip. A set that throws writes nothing.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const compileError = (source: string): ClarusError => {
  try { compile(source, { file: 'x.tscl', target: 'client' }) } catch (e) { return e as ClarusError }
  throw new Error('expected compile to throw')
}

const stepper = `<script lang="ts">
  let count = defModel<number>(() => 0, {
    get: (v) => Math.max(0, v),
    set(v) { if (v > 10) throw new RangeError('at most 10'); return Math.round(v) },
  })
</script>
<div>
<span class="n">{{ count }}</span><button class="add" (click)="count = count + 1.4">+</button><button class="big" (click)="count = 99">big</button><button class="neg" (click)="count = -5">neg</button>
</div>
`
const parent = `@import stepper from './stepper.tscl'
<script>
  let n = state(-3)
</script>
<div><stepper [(count)]="n" /><p class="out">{{ n }}</p></div>
`

async function mount(withParent: boolean, props: Record<string, unknown> = {}) {
  const childServer = compile(stepper, { file: 'stepper.tscl', target: 'server', clientUrl: '/stepper.js' }).code
  const cc = await importCode(compile(stepper, { file: 'stepper.tscl', target: 'client' }).code, `opts-c-${withParent}`)
  if (!withParent) {
    const s = await importCode(childServer, 'opts-s')
    document.body.innerHTML = s.render(props)
    await attachAll(document, async () => cc)
    return
  }
  const deps = { './stepper.tscl': childServer, './stepper.tscl?render': childServer }
  const s = await importCode(compile(parent, { file: 'p.tscl', target: 'server', clientUrl: '/p.js' }).code, 'opts-ps', deps)
  const pc = await importCode(compile(parent, { file: 'p.tscl', target: 'client' }).code, 'opts-pc', deps)
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/p.js' ? pc : cc))
}
const n = () => document.querySelector('.n')!.textContent
const click = async (c: string) => { (document.querySelector(c) as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)) }

test('the server renders get(value): a parent passing -3 shows 0 before any script runs', async () => {
  const s = await importCode(compile(stepper, { file: 'stepper.tscl', target: 'server', clientUrl: '/stepper.js' }).code, 'opts-only-s')
  expect(s.render({ count: -3 })).toContain('<span class="n"><!--[0-->0<!--]--></span>')
})

test('the island is sent the value as it came: a get that isn\'t idempotent (v * 2) reads the same on both sides', async () => {
  const twice = stepper.replace('get: (v) => Math.max(0, v)', 'get: (v) => v * 2')
  const s = await importCode(compile(twice, { file: 'stepper.tscl', target: 'server', clientUrl: '/stepper.js' }).code, 'opts-twice-s')
  const c = await importCode(compile(twice, { file: 'stepper.tscl', target: 'client' }).code, 'opts-twice-c')
  document.body.innerHTML = s.render({ count: 3 })
  expect(n()).toBe('6')
  await attachAll(document, async () => c)
  await click('.add') // reads 6, writes round(7.4) = 7, reads 14
  expect(n()).toBe('14')
})

test('unbound: the child stores set(next) and reads get(it)', async () => {
  await mount(false, { count: 2 })
  expect(n()).toBe('2')
  await click('.add')
  expect(n()).toBe('3') // round(3.4)
  await click('.neg')
  expect(n()).toBe('0') // stored -5, read through get
})

test('bound: the parent receives set(next), and the child shows what an unbound one would', async () => {
  await mount(true)
  const out = () => document.querySelector('.out')!.textContent
  expect([n(), out()]).toEqual(['0', '-3']) // get(-3)
  await click('.add') // reads 0, writes 1.4: set makes it 1
  expect([n(), out()]).toEqual(['1', '1'])
  await click('.neg') // set(-5) = -5 goes up; the child reads get(-5) = 0
  expect([n(), out()]).toEqual(['0', '-5'])
})

test('a set that throws writes nothing, here or in the parent; the error is reported', async () => {
  const errors: unknown[] = []
  const was = globalThis.reportError
  globalThis.reportError = (e: unknown) => { errors.push(e) }
  try {
    await mount(true)
    await click('.add')
    await click('.big')
    expect([n(), document.querySelector('.out')!.textContent]).toEqual(['1', '1'])
    expect(String(errors[0])).toContain('at most 10')
  } finally { globalThis.reportError = was }
})

test('the options are an object of get and set, which use no name the script declares (get runs before the script)', () => {
  const m = (opts: string, script = '') => `<script lang="ts">\n  ${script}\n  let v = defModel<number>(() => 0, ${opts})\n</script>\n<div><span>{{ v }}</span><button (click)="v = 1">x</button></div>\n`
  expect(compileError(m('{ get: (v) => v, other: 1 }')).message).toMatch(/defModel\(\): its options are \{ get, set \}: "other" isn't one/)
  expect(compileError(m('opts')).message).toMatch(/defModel\(\): its options are an object written here, \{ get\(v\) \{ … \}, set\(v\) \{ … \} \}/)
  expect(compileError(m('{ get: (v) => Math.min(v, max) }', 'const max = 5')).message).toMatch(/defModel\(\): get and set run before the script: "max" isn't set yet \(use an import, or a constant written in them\)/)
  expect(() => compile(m('{ get: (v) => Math.min(v, LIMIT) }', "import { LIMIT } from './limits.ts'"), { file: 'x.tscl', target: 'client' })).not.toThrow()
  // a parameter's default reads the script too; a name declared inside get is its own, not the script's (#1788 review)
  expect(compileError(m('{ get(v, extra = limit) { return v + extra } }', 'const limit = 1')).message).toMatch(/"limit" isn't set yet/)
  expect(compileError(m('{ get: (v, { [key]: k } = {}) => v }', "const key = 'a'")).message).toMatch(/"key" isn't set yet/)
  for (const opts of ['{ get(v) { const limit = 5; return Math.min(v, limit) } }', '{ get: (v) => [v].map((limit) => limit)[0] }', '{ set(v) { try { return v } catch (limit) { return limit } } }'])
    expect(() => compile(m(opts, 'const limit = 10'), { file: 'x.tscl', target: 'client' }), opts).not.toThrow()
  // by scope: a name declared in the body or in an inner block doesn't hide the script's elsewhere (#1788 review, round 2)
  for (const opts of ['{ get(v, extra = limit) { const limit = 2; return v + extra } }', '{ get(v) { if (v > 0) { const limit = 5 } return Math.min(v, limit) } }'])
    expect(compileError(m(opts, 'const limit = 10')).message, opts).toMatch(/"limit" isn't set yet/)
  expect(() => compile(m('{ get(v) { for (const limit of [v]) return limit; return v } }', 'const limit = 10'), { file: 'x.tscl', target: 'client' })).not.toThrow()
  // a script function get calls runs then too: what it reads counts, however deep; one reading only what's set is fine
  expect(compileError(m('{ get: (v) => clamp(v) }', 'const limit = 5\n  function clamp(v: number) { return Math.min(v, lower(limit)) }\n  function lower(x: number) { return x }')).message).toMatch(/"limit" isn't set yet/)
  expect(compileError(m('{ get: (v) => clamp(v) }', 'function clamp(v: number) { return deep(v) }\n  function deep(v: number) { return Math.min(v, limit) }\n  const limit = 5')).message).toMatch(/"limit" isn't set yet/)
  expect(() => compile(m('{ get: (v) => clamp(v) }', 'function clamp(v: number) { return Math.min(v, 5) }'), { file: 'x.tscl', target: 'client' })).not.toThrow()
})

test('defModel(undefined, { get }): options without a fallback, the model still required (#1788 review)', async () => {
  const src = `<script lang="ts">\n  let v = defModel<number>(undefined, { get: (x) => Math.max(0, x) })\n</script>\n<div>\n<span class="n">{{ v }}</span><button (click)="v = -1">x</button>\n</div>\n`
  const out = compile(src, { file: 'r.tscl', target: 'server', clientUrl: '/r.js' })
  const s = await importCode(out.code, 'req-model-s')
  expect(s.render({ v: -4 })).toContain('>0<')
  expect(() => compile(src, { file: 'r.tscl', target: 'client' })).not.toThrow()
})

test('a script that assigns a model with options as it starts: the server shows what the browser will, get(set(x)), however it writes it (#1788 review)', async () => {
  const opts = '{ get: (v) => v * 2, set: (v) => v + 1 }' // 3 → stored 4 → reads 8
  const cases: [string, string, string][] = [
    ['count = 3', '8', 'plain'],
    ['function init() { count = 3 }\n  const tasks = [init]\n  tasks[0]()', '8', 'through a value'],
    [';[count] = [3]', '8', 'a pattern'],
    [';({ count } = { count: 3 })', '8', 'a shorthand pattern'],
    [';({ count = 3 } = {})', '8', 'a shorthand pattern with a default'],
    [';({ count = (count = 1) } = { count: 3 })', '8', 'a default that writes it too, not taken'],
    ['function init() { function write() { count = 3 } write() }\n  init()', '8', 'a nested function'],
    ['function init(x = (count = 3)) { return x }\n  init()', '8', 'a parameter default'],
    ['count += 3', '8', 'compound: get(0) + 3 = 3, stored 4'],
    ['count++', '4', 'update: stored get(0) + 1 + 1 = 2, reads 4'],
    ['function init(count: number) { count++ }\n  init(1)', '0', 'a parameter of that name is not the model'],
    ['{ const count = 5; void count }', '0', 'nor a block\'s const'],
  ]
  for (const [k, [line, want, what]] of cases.entries()) {
    const src = `<script lang="ts">\n  let count = defModel<number>(() => 0, ${opts})\n  ${line}\n</script>\n<div><span class="n">{{ count }}</span><button (click)="count = 1">x</button></div>\n`
    const s = await importCode(compile(src, { file: 'w.tscl', target: 'server', clientUrl: '/w.js' }).code, `write-s-${k}`)
    const c = await importCode(compile(src, { file: 'w.tscl', target: 'client' }).code, `write-c-${k}`)
    document.body.innerHTML = s.render({})
    expect(n(), `server, ${what}`).toBe(want)
    await attachAll(document, async () => c)
    expect(n(), `browser, ${what}`).toBe(want)
  }
})

test('the server box names nothing after the model: a model named v is written, not the setter\'s parameter; ++x gives what the browser reads (#1788 review)', async () => {
  const cases: [string, string, string][] = [
    ['let v = defModel<number>(() => 0, { get: (n) => n * 2, set: (n) => n + 1 })\n  v = 3', '{{ v }}', '8'],
    ['let count = defModel<number>(() => 0, { get: (n) => n * 2, set: (n) => n + 1 })\n  const seen = ++count', '{{ seen }}', '4'],
    ['let count = defModel<number>(() => 0, { get: (n) => n * 2, set: (n) => n + 1 })\n  const seen = count++', '{{ seen }}', '0'],
  ]
  for (const [k, [script, hole, want]] of cases.entries()) {
    const src = `<script lang="ts">\n  ${script}\n</script>\n<div><span class="n">${hole}</span><button (click)="void 0">x</button></div>\n`
    const s = await importCode(compile(src, { file: 'b.tscl', target: 'server', clientUrl: '/b.js' }).code, `box-s-${k}`)
    const c = await importCode(compile(src, { file: 'b.tscl', target: 'client' }).code, `box-c-${k}`)
    document.body.innerHTML = s.render({})
    expect(n(), `server ${k}`).toBe(want)
    await attachAll(document, async () => c)
    expect(n(), `browser ${k}`).toBe(want)
  }
})

test('the server keeps a model with options as the browser does: a field written in place, a default reading it, when a throwing get runs (#1789)', async () => {
  const cases: [string, string, string][] = [
    ['let cart = defModel<{ n: number }>(() => ({ n: 0 }), { set: (v) => ({ n: Math.round(v.n) }) })\n  cart.n = 1.5', '{{ cart.n }}', '2'],
    ['let cart = defModel<{ n: number[] }>(() => ({ n: [] }), { set: (v) => ({ n: v.n.slice(-1) }) })\n  cart.n.push(1, 2)', '{{ cart.n.join() }}', '2'],
    ['let count = defModel<number>(() => 0, { get: (v) => v * 2, set: (v) => v + 1 })\n  let mirror = 0\n  ;[count, mirror = count] = [3]\n  const seen = `${count},${mirror}`', '{{ seen }}', '8,3'],
    ['let count = defModel<number>(() => 0, { get: (v) => v * 2, set: (v) => v + 1 })\n  let mirror = 0\n  ;[count, mirror = count] = [3, 5]\n  const seen = `${count},${mirror}`', '{{ seen }}', '8,5'],
    ['let count = defModel<number>(() => 0, { get(v) { if (v < 0) throw new RangeError(\'negative\'); return v } })\n  let caught = false\n  try { count = -1 } catch { caught = true }\n  count = 2\n  const seen = `${count},${caught}`', '{{ seen }}', '2,false'],
    ['let count = defModel<number>(() => 0, { get: (v) => v * 2 })\n  const twice = () => count + 1\n  count = 4', '{{ twice() }}', '9'],
    ['let count = defModel<number>(() => 0, { get: (v) => v * 2 })\n  const o = { count }', '{{ o.count }}', '0'],
  ]
  for (const [k, [script, hole, want]] of cases.entries()) {
    const src = `<script lang="ts">\n  ${script}\n</script>\n<div><span class="n">${hole}</span><button (click)="void 0">x</button></div>\n`
    const s = await importCode(compile(src, { file: 'k.tscl', target: 'server', clientUrl: '/k.js' }).code, `kept-s-${k}`)
    const c = await importCode(compile(src, { file: 'k.tscl', target: 'client' }).code, `kept-c-${k}`)
    document.body.innerHTML = s.render({})
    const server = n()
    await attachAll(document, async () => c)
    expect([server, n()], `case ${k}`).toEqual([want, want])
  }
})
