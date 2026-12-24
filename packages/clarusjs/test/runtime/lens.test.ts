// #1299 (#839 C7): lens(signal, ...path) is a signal for one part of another. Reading follows only that part; writing
// sets a copy along the path (a path write), so the rest keeps its identity.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { effect, lens, state } from '../../src/runtime/index.ts'

test('get reads the path, set writes a copy along it, and what is off the path keeps its identity', () => {
  const cart = state({ items: [{ name: 'tea', qty: 1 }, { name: 'milk', qty: 1 }], note: '' })
  const qty = lens(cart, 'items', 0, 'qty')
  const before = cart.get()
  expect(qty.get()).toBe(1)
  qty.set(3)
  expect(cart.get().items[0]).toEqual({ name: 'tea', qty: 3 })
  expect(cart.get()).not.toBe(before)
  expect(cart.get().items[1]).toBe(before.items[1])
  expect(qty.initial).toBe(1) // the initial value along the path, as shared() renders on the server
})

test("what reads a lens runs when its part changes, not when another part does; the same value writes nothing", () => {
  const cart = state({ items: [{ qty: 1 }, { qty: 1 }] })
  const first = lens(cart, 'items', 0, 'qty')
  const seen: number[] = []
  effect(() => { seen.push(first.get()) })
  let roots = 0
  effect(() => { cart.get(); roots++ })
  lens(cart, 'items', 1, 'qty').set(5)
  expect(seen).toEqual([1])
  first.set(2)
  expect(seen).toEqual([1, 2])
  const r = roots
  first.set(2)
  expect(roots).toBe(r)
})

test('a lens of a lens writes through both', () => {
  const s = state({ a: { b: { c: 1 } } })
  const b = lens(s, 'a', 'b')
  const c = lens(b, 'c')
  c.set(9)
  expect(s.get()).toEqual({ a: { b: { c: 9 } } })
  expect(b.get()).toEqual({ c: 9 })
})

test("in an island's script, lens() of the island's own state is a located error: write the path instead", () => {
  const src = `<script>\n  import { lens } from 'clarusjs/runtime'\n  let cart = state({ qty: 1 })\n  const qty = lens(cart, 'qty')\n</script>\n<div>\n<p>{{ cart.qty }}</p><button (click)="cart.qty++">+</button>\n</div>`
  expect(() => compile(src, { file: 'x.tscl', target: 'client' })).toThrow(/x\.tscl:4:\d+ lens\(\) takes a store.*cart\.qty/)
})
