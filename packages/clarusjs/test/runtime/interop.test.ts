// @vitest-environment happy-dom
// clarusjs/interop's from() (#884): an external store as a clarusjs signal. The stores are hand-written to each
// library's contract (subscribe and what it returns, whether it calls back on subscribe, what it passes).
import { expect, test } from 'vitest'
import { from } from '../../src/runtime/interop.ts'
import { effect, scope } from '../../src/runtime/signals.ts'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

// Svelte store contract / nanostores / Preact: calls back on subscribe, returns a stop function.
function writable<T>(value: T) {
  const fns = new Set<(v: T) => void>()
  return {
    fns,
    get: () => value,
    set(v: T) { value = v; fns.forEach((f) => f(v)) },
    subscribe(fn: (v: T) => void) { fns.add(fn); fn(value); return () => fns.delete(fn) },
  }
}

// RxJS BehaviorSubject: calls back on subscribe, returns { unsubscribe }.
function subject<T>(value: T) {
  const fns = new Set<(v: T) => void>()
  return {
    fns,
    getValue: () => value,
    next(v: T) { value = v; fns.forEach((f) => f(v)) },
    subscribe(fn: (v: T) => void) { fns.add(fn); fn(value); return { unsubscribe: () => fns.delete(fn) } },
  }
}

// Zustand vanilla: no call on subscribe, listeners get (state, previous), setState merges.
function zustand<S extends object>(initial: S) {
  let state = initial
  const fns = new Set<(s: S, p: S) => void>()
  return {
    fns,
    getState: () => state,
    setState(part: Partial<S>) { const p = state; state = { ...state, ...part }; fns.forEach((f) => f(state, p)) },
    subscribe(fn: (s: S, p: S) => void) { fns.add(fn); return () => fns.delete(fn) },
  }
}

// Redux: listeners get nothing, state through getState(), changes through dispatch().
function redux() {
  let state = { count: 0 }
  const fns = new Set<() => void>()
  return {
    fns,
    getState: () => state,
    dispatch(a: { type: 'inc' }) { if (a.type === 'inc') state = { count: state.count + 1 }; fns.forEach((f) => f()) },
    subscribe(fn: () => void) { fns.add(fn); return () => fns.delete(fn) },
  }
}

test('a store that calls back on subscribe: its value, its changes, and the call on subscribe applies nothing twice', () => {
  const store = writable(1)
  let runs = 0
  const stop = scope(() => {
    const n = from(store)
    expect(n.get()).toBe(1) // given on subscribe (without get or initial, the server has none)
    effect(() => { n.get(); runs++ })
    store.set(2)
    expect(n.get()).toBe(2)
  })
  expect(runs).toBe(2)
  expect(store.fns.size).toBe(1)
  stop()
  expect(store.fns.size).toBe(0) // unsubscribed with its scope
})

test('subscribe returning { unsubscribe } (RxJS): read, written through set, unsubscribed with the scope', () => {
  const s = subject('a')
  const stop = scope(() => {
    const v = from(s, { get: () => s.getValue(), set: (x) => s.next(x) })
    let seen: string[] = []
    effect(() => { seen.push(v.get()) })
    v.set('b')
    expect(s.getValue()).toBe('b')
    expect(seen).toEqual(['a', 'b']) // the store's echo of the write applies nothing again
  })
  stop()
  expect(s.fns.size).toBe(0)
})

test('a producer (set) => dispose, with initial for the value before it first sets', () => {
  let push!: (v: number) => void
  let disposed = false
  const stop = scope(() => {
    const n = from<number>((set) => { push = set; return () => { disposed = true } }, { initial: 0 })
    expect(n.get()).toBe(0)
    push(4)
    expect(n.get()).toBe(4)
  })
  stop()
  expect(disposed).toBe(true)
})

test('Zustand: get reads the store (now and on each change), set writes it, and a write runs each effect once', () => {
  const zus = zustand({ n: 2, other: 'x' })
  const n = from(zus, { get: () => zus.getState().n, set: (v) => zus.setState({ n: v }) })
  expect(n.initial).toBe(2)
  const seen: number[] = []
  const stop = effect(() => { seen.push(n.get()) })
  n.set(3)
  expect(zus.getState().n).toBe(3)
  zus.setState({ n: 5 })
  zus.setState({ other: 'y' }) // n unchanged: no run
  expect(seen).toEqual([2, 3, 5])
  stop()
  expect(zus.fns.size).toBe(1) // made outside a scope (a module's top level): it stays subscribed
})

test('Redux: listeners get nothing, get maps the state', () => {
  const store = redux()
  const count = from(store, { get: () => store.getState().count })
  store.dispatch({ type: 'inc' })
  expect(count.get()).toBe(1)
})

test('without set, a write changes the signal only, until the store next changes', () => {
  const zus = zustand({ n: 0 })
  const n = from(zus, { get: () => zus.getState().n })
  n.set(9)
  expect(n.get()).toBe(9)
  expect(zus.getState().n).toBe(0)
  zus.setState({ n: 1 })
  expect(n.get()).toBe(1)
})

test('set keeps what the store made of the write (a store that clamps)', () => {
  const zus = zustand({ n: 0 })
  const n = from(zus, { get: () => zus.getState().n, set: (v) => zus.setState({ n: Math.min(v, 10) }) })
  n.set(50)
  expect(n.get()).toBe(10)
})

test('without get, set keeps a value the store sends back during the write (a store that clamps)', () => {
  const store = writable(0)
  scope(() => {
    const n = from(store, { set: (v) => store.set(Math.min(v, 10)) })
    const seen: number[] = []
    effect(() => { seen.push(n.get()) })
    n.set(50)
    expect(n.get()).toBe(10)
    expect(seen).toEqual([0, 10])
    n.set(5) // a silent store would leave 5 too; this one sends it back
    expect(seen).toEqual([0, 10, 5])
  })
})

// #884 P1: the island's state() was serialized and the browser started from the server's value. shared(from()) reads
// the store's own value when the island attaches (late, or again after a fragment navigation).
const island = `<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { zus } from './store.js'
  let n = shared(from(zus, { get: () => zus.getState().n, set: (n) => zus.setState({ n }) }))
</script>
<button type="button" (click)="n = n + 1">zus {{ n }}</button>`

test('#884 P1: an island reading shared(from(store)) shows the store\'s live value on attach and again after navigation', async () => {
  ;(globalThis as any).__cl_test_zus = zustand({ n: 0 })
  const zus = (globalThis as any).__cl_test_zus
  const deps = { './store.js': 'export const zus = globalThis.__cl_test_zus\n' }
  const s = await importCode(compile(island, { file: 'z.tscl', target: 'server', clientUrl: '/z' }).code, 'interop-s', deps)
  const c = await importCode(compile(island, { file: 'z.tscl', target: 'client' }).code, 'interop-c', deps)
  const { parse } = await import('../../src/runtime/serialize.ts')
  const attach = () => {
    const el = document.querySelector('cl-island')!
    return scope(() => c.attach(el, {}, el.hasAttribute('s') ? parse(el.getAttribute('s')!) : undefined))
  }
  const html = s.render({})
  zus.fns.clear() // the server's render here ran in a DOM; a server never subscribes (interop-server.test.ts)
  document.body.innerHTML = html
  expect(document.querySelector('button')!.textContent).toBe('zus 0')
  zus.setState({ n: 2 }) // changed before the island attaches
  const leave = attach()
  expect(document.querySelector('button')!.textContent).toBe('zus 2')
  document.querySelector('button')!.click()
  expect(zus.getState().n).toBe(3)
  expect(document.querySelector('button')!.textContent).toBe('zus 3')
  // A fragment navigation: the island leaves, the next page's (rendered by the server at 0) attaches.
  leave()
  expect(zus.fns.size).toBe(0)
  document.body.innerHTML = html
  attach()
  expect(document.querySelector('button')!.textContent).toBe('zus 3')
})

test("#1898: an effect that throws on a store's change is reported; the store's other listeners still run", () => {
  const fns = new Set<() => void>()
  let v = 0
  const store = { subscribe: (fn: () => void) => (fns.add(fn), () => fns.delete(fn)) }
  const notify = () => fns.forEach((f) => f())
  const reported: unknown[] = []
  const was = globalThis.reportError
  globalThis.reportError = (x: unknown) => void reported.push(x)
  try {
    scope(() => {
      const a = from(store, { get: () => v })
      effect(() => { if (a.get() === 1) throw new Error('island broke') })
    })
    let other = 0
    fns.add(() => { other++ })
    v = 1
    expect(notify).not.toThrow()
    expect(other).toBe(1)
    expect(reported.map(String)).toEqual(['Error: island broke'])
  } finally { globalThis.reportError = was }
})

test("#1899: from() never freezes a library's own objects in development", () => {
  const o = { items: [1] }
  let fn: (v: typeof o) => void = () => {}
  scope(() => { from<typeof o>((set) => { fn = set; set(o) }) })
  o.items.push(2) // the library changes its own object, as a Svelte store's update() may
  const next = { items: [3] }
  fn(next)
  expect(Object.isFrozen(o) || Object.isFrozen(o.items) || Object.isFrozen(next)).toBe(false)
})
