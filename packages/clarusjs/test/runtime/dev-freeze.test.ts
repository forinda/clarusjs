// #1299 (#839 C2): in development a state's value is frozen, deeply (plain objects and arrays), when made and when
// set, so a change in place (which updates nothing) throws where it's written instead. A production build drops it.
import { expect, test } from 'vitest'
import { state } from '../../src/runtime/signals.ts'

test('a state\'s plain objects and arrays are frozen in development, nested too, so a change in place throws', () => {
  const todos = state([{ text: 'a', done: false, tags: ['x'] }])
  expect(() => { todos.get()[0]!.done = true }).toThrow(TypeError)
  expect(() => { todos.get()[0]!.tags.push('y') }).toThrow(TypeError)
  expect(() => { todos.get().push({ text: 'b', done: false, tags: [] }) }).toThrow(TypeError)
  todos.set([...todos.get(), { text: 'b', done: false, tags: [] }]) // a new value is fine, and frozen too
  expect(() => { todos.get()[1]!.text = 'c' }).toThrow(TypeError)
  expect(todos.get().map((t) => t.text)).toEqual(['a', 'b'])
})

test('a Map, a Set, a Date and a class instance are left as they are; primitives and cycles are fine', () => {
  class Box { n = 1 }
  const s = state({ map: new Map([['a', 1]]), set: new Set([1]), when: new Date(0), box: new Box() })
  s.get().map.set('b', 2)
  s.get().set.add(2)
  s.get().when.setFullYear(2000)
  s.get().box.n = 2
  expect(s.get().box.n).toBe(2)
  const loop: { self?: unknown } = {}
  loop.self = loop
  expect(() => state(loop)).not.toThrow()
  expect(state(5).get()).toBe(5)
})

test('a signal held in a state stays writable: it is the state\'s own node (#1788 review)', () => {
  const inner = state(0)
  const outer = state({ inner })
  inner.set(1)
  expect(inner.get()).toBe(1)
  outer.set({ inner })
  inner.set(2)
  expect(inner.get()).toBe(2)
})

test('a class instance is left alone before anything of it is read; an object only shaped like a signal is frozen (#1788 review)', () => {
  class Box { get set(): never { throw new Error('not ready') } }
  expect(() => state(new Box())).not.toThrow()
  const s = state({ initial: 0, set() {}, items: [] as number[] })
  expect(() => s.get().items.push(1)).toThrow()
})

test('a value is told from a signal without calling its accessors (#1788 review)', () => {
  const value = Object.defineProperty({ items: [] as number[] }, 'get', { get() { throw new Error('not ready') } })
  expect(() => state(value)).not.toThrow()
})
