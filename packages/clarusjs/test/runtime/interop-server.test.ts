// clarusjs/interop's from() on the server (#884): it never subscribes (a module's store outlives the request), and its
// value is the store's own, read by get(), or initial.
import { expect, test } from 'vitest'
import { from } from '../../src/runtime/interop.ts'

test('on the server from() reads get() or initial and never subscribes', () => {
  let subscribed = 0
  const store = { getState: () => ({ n: 4 }), subscribe: () => { subscribed++; return () => {} } }
  const n = from(store, { get: () => store.getState().n })
  expect(n.initial).toBe(4)
  expect(n.get()).toBe(4)
  const later = from<string>(() => { subscribed++ }, { initial: 'x' })
  expect(later.get()).toBe('x')
  expect(subscribed).toBe(0)
})
