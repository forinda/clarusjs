// A derived() that reads itself (#1895).
import { expect, test } from 'vitest'
import { derived, state } from '../../src/runtime/signals.ts'

test('#1895: a derived that reads itself throws a clear error, and a later write does not overflow the stack', () => {
  const s = state(0)
  let d: { get(): number } = { get: () => 0 }
  d = derived((): number => s.get() + (s.get() > 0 ? d.get() : 0))
  s.set(1)
  expect(() => d.get()).toThrow('[clarusjs] a derived() reads itself')
  expect(() => s.set(2)).not.toThrow()
  expect(() => d.get()).toThrow('[clarusjs] a derived() reads itself')
  s.set(0)
  expect(d.get()).toBe(0)
})

