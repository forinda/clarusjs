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
<span class="n">{{ count }}</span><button class="add" (click)="count = count + 1.4">+</button><button class="big" (click)="count = 99">big</button><button class="neg" (click)="count = -5">neg</button>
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
  const m = (opts: string, script = '') => `<script lang="ts">\n  ${script}\n  let v = defModel<number>(() => 0, ${opts})\n</script>\n<span>{{ v }}</span><button (click)="v = 1">x</button>\n`
  expect(compileError(m('{ get: (v) => v, other: 1 }')).message).toMatch(/defModel\(\): its options are \{ get, set \}: "other" isn't one/)
  expect(compileError(m('opts')).message).toMatch(/defModel\(\): its options are an object written here, \{ get\(v\) \{ … \}, set\(v\) \{ … \} \}/)
  expect(compileError(m('{ get: (v) => Math.min(v, max) }', 'const max = 5')).message).toMatch(/defModel\(\): get and set run before the script: "max" isn't set yet \(use an import, or a constant written in them\)/)
  expect(() => compile(m('{ get: (v) => Math.min(v, LIMIT) }', "import { LIMIT } from './limits.ts'"), { file: 'x.tscl', target: 'client' })).not.toThrow()
})
