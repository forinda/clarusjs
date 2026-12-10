// #885 C8 (#1299): a state written and written back before its readers look is no change: they don't run.
import { expect, test } from 'vitest'
import { batch, derived, effect, state } from '../../src/runtime/signals.ts'

test('a write undone in the same batch runs no effect; a real change still does', () => {
  const a = state(0)
  const seen: number[] = []
  effect(() => { seen.push(a.get()) })
  batch(() => { a.set(1); a.set(0) })
  expect(seen).toEqual([0])
  batch(() => { a.set(1); a.set(2) })
  expect(seen).toEqual([0, 2])
})

test('an effect that saw the in-between value runs again when the value goes back', () => {
  const a = state(0)
  const seen: number[] = []
  const later: number[] = []
  effect(() => { seen.push(a.get()) })
  // one effect writes a, a second effect (run after it, in the same flush) writes it back
  const go = state(0)
  effect(() => { if (go.get()) a.set(5) })
  effect(() => { if (go.get()) { later.push(a.get()); a.set(0) } })
  go.set(1)
  expect(later[0]).toBe(5) // it saw the in-between value (and runs again, having read a and written it)
  expect(seen.at(-1)).toBe(0) // whatever ran in between, it ends showing a's value
})

test('a derived in between: written back, nothing downstream runs', () => {
  const a = state(1)
  const d = derived(() => a.get() + 1)
  const seen: number[] = []
  effect(() => { seen.push(d.get() + a.get()) })
  batch(() => { a.set(7); a.set(1) })
  expect(seen).toEqual([3])
})
