// A derived() that reads itself (#1895), and one that throws while an effect's check pulls it (#1896).
import { expect, test } from 'vitest'
import { derived, effect, state } from '../../src/runtime/signals.ts'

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

test('#1896: a derived that throws is met where an effect reads it, not by the writer; the effect runs again', () => {
  const a = state(0)
  const d = derived(() => { if (a.get() === 1) throw new Error('bad'); return a.get() })
  const seen: string[] = []
  effect(() => { try { seen.push(String(d.get())) } catch (x) { seen.push((x as Error).message) } })
  expect(() => a.set(1)).not.toThrow()
  a.set(2)
  expect(seen).toEqual(['0', 'bad', '2'])
})
