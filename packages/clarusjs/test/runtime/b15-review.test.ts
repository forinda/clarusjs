// @vitest-environment happy-dom
// #1318 review: the signals core (#885 C8), path copies, lens() and @for.
import { expect, test } from 'vitest'
import { batch, derived, effect, state } from '../../src/runtime/signals.ts'
import { at } from '../../src/runtime/paths.ts'

test('an effect that read a value, wrote another, and read again runs again', () => {
  const a = state(0)
  let rendered = -1
  effect(() => {
    rendered = a.get()
    if (a.get() === 0) a.set(1)
    a.get()
  })
  expect(rendered).toBe(1)
})

test('a derived that threw is computed again after a write, even one written back', () => {
  const a = state(0)
  const d = derived(() => { const v = a.get(); if (v === 1) throw new Error('one'); return v })
  expect(d.get()).toBe(0)
  a.set(1)
  expect(() => d.get()).toThrow('one')
  batch(() => { a.set(2); a.set(1) })
  expect(() => d.get()).toThrow('one')
})

test("a plain object's own __proto__ field is copied as a field, and its prototype kept", () => {
  const v = JSON.parse('{"qty":1,"__proto__":{"note":"keep"}}')
  const c = at(v, [], (o) => { o.qty = 2 })[0] as object
  expect(Object.getPrototypeOf(c)).toBe(Object.prototype)
  expect(JSON.stringify(c)).toBe('{"qty":2,"__proto__":{"note":"keep"}}')
  const bare = Object.assign(Object.create(null), { a: 1 })
  expect(Object.getPrototypeOf(at(bare, [], (o) => { o.a = 2 })[0])).toBe(null)
})
