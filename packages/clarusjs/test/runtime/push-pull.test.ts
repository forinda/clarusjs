// Push-pull: a derived is marked on a write and recomputed when read, once, from consistent inputs.
import { expect, test } from 'vitest'
import { batch, derived, effect, state } from '../../src/runtime/signals.ts'

test('diamond: a derived of two deriveds of one state computes once per change and never sees a mixed state', () => {
  const s = state(1)
  const a = derived(() => s.get() * 2)
  const b = derived(() => s.get() * 3)
  const seen: string[] = []
  const c = derived(() => { seen.push(`${a.get()}/${b.get()}`); return a.get() + b.get() })
  effect(() => { c.get() })
  seen.length = 0
  s.set(2)
  expect(seen).toEqual(['4/6'])
  expect(c.get()).toBe(10)
})

test('an effect reading two deriveds of one state runs once per change, with both fresh', () => {
  const s = state(1)
  const a = derived(() => s.get() * 2)
  const b = derived(() => s.get() * 3)
  const seen: string[] = []
  effect(() => { seen.push(`${a.get()}/${b.get()}`) })
  s.set(2)
  expect(seen).toEqual(['2/3', '4/6'])
})

test('a derived read right after a write in a batch gives the fresh value', () => {
  const s = state(1)
  const d = derived(() => s.get() * 2)
  let read = 0
  batch(() => { s.set(5); read = d.get() })
  expect(read).toBe(10)
})

test('a derived read in an effect right after the effect writes its input gives the fresh value', () => {
  const go = state(false)
  const s = state(1)
  const d = derived(() => s.get() * 2)
  const seen: number[] = []
  effect(() => { if (go.get()) { s.set(7); seen.push(d.get()) } })
  go.set(true)
  expect(seen).toEqual([14])
})

test('a derived nothing reads is not recomputed on each write', () => {
  const s = state(0)
  let runs = 0
  const d = derived(() => { runs++; return s.get() })
  for (let i = 1; i <= 5; i++) s.set(i)
  expect(runs).toBe(1) // made
  expect(d.get()).toBe(5)
  expect(runs).toBe(2)
})

test('a derived the effect no longer needs is not computed from inputs that would break it', () => {
  const list = state([{ name: 'a' }])
  const show = state(true)
  const first = derived(() => list.get()[0]!.name)
  const seen: string[] = []
  effect(() => { seen.push(show.get() ? first.get() : '-') })
  expect(() => batch(() => { show.set(false); list.set([]) })).not.toThrow()
  expect(seen).toEqual(['a', '-'])
})

test('a derived whose value did not change does not run its effects', () => {
  const s = state(1)
  const odd = derived(() => s.get() % 2)
  let runs = 0
  effect(() => { odd.get(); runs++ })
  s.set(3)
  expect(runs).toBe(1)
})

test('a chain of deriveds is fresh at the end of the chain inside a batch', () => {
  const s = state(1)
  const a = derived(() => s.get() + 1)
  const b = derived(() => a.get() + 1)
  const c = derived(() => b.get() + 1)
  let read = 0
  batch(() => { s.set(10); read = c.get() })
  expect(read).toBe(13)
})

test("an effect's writes run right after it, before the rest of the queue (an @if's branch before the effects it removes)", () => {
  const s = state(0)
  const t = state(0)
  const order: string[] = []
  effect(() => { if (s.get()) { order.push('A'); t.set(s.get()) } }) // the outer @for: updates its rows' signal
  effect(() => { if (s.get()) order.push('B') }) // queued with A: runs after what A's write set off
  effect(() => { if (t.get()) order.push('C') }) // a row's effect: reads what A wrote
  s.set(1)
  expect(order).toEqual(['A', 'C', 'B'])
})

test('a derived that throws while pulled leaves what reads it able to run again once the input is fixed', () => {
  const raw = state('1')
  const d = derived(() => JSON.parse(raw.get()) as number)
  const seen: number[] = []
  effect(() => { seen.push(d.get()) })
  expect(() => raw.set('{')).toThrow()
  raw.set('2')
  expect(seen).toEqual([1, 2])
})

test('a derived that throws during an effect\'s run stays a dependency: fixing its input runs the effect again', () => {
  const raw = state('1')
  const tick = state(0)
  const d = derived(() => JSON.parse(raw.get()) as number)
  const seen: number[] = []
  effect(() => { tick.get(); seen.push(d.get()) })
  expect(() => batch(() => { tick.set(1); raw.set('{') })).toThrow()
  raw.set('2')
  expect(seen).toEqual([1, 2])
})
