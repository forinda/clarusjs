import { expect, test, vi } from 'vitest'
import { batch, derived, effect, onDispose, scope, state, untrack } from '../../src/runtime/signals.ts'

test('effect re-runs once per set', () => {
  const s = state(1)
  let runs = 0
  effect(() => { s.get(); runs++ })
  s.set(2)
  expect(runs).toBe(2)
})

test('setting an equal value notifies nobody', () => {
  const s = state(1)
  let runs = 0
  effect(() => { s.get(); runs++ })
  s.set(2)
  s.set(2)
  expect(runs).toBe(2)
})

test('derived follows its source', () => {
  const s = state(1)
  const d = derived(() => s.get() * 2)
  s.set(5)
  expect(d.get()).toBe(10)
})

test('effect reading a derived re-runs when the base changes', () => {
  const s = state(1)
  const d = derived(() => s.get() * 2)
  const seen: number[] = []
  effect(() => { seen.push(d.get()) })
  s.set(3)
  expect(seen).toEqual([2, 6])
})

test('disposed effect stops re-running', () => {
  const s = state(1)
  let runs = 0
  const stop = effect(() => { s.get(); runs++ })
  stop()
  s.set(9)
  expect(runs).toBe(1)
})

test('dependencies are dynamic', () => {
  const flag = state(true)
  const a = state(0)
  let runs = 0
  effect(() => { runs++; if (flag.get()) a.get() })
  flag.set(false)
  const before = runs
  a.set(1)
  expect(runs).toBe(before)
})

test('scope() disposes every effect and cleanup created inside it', async () => {
  const { scope, onDispose } = await import('../../src/runtime/signals.ts')
  const s = state(0)
  let runs = 0
  let cleaned = 0
  const dispose = scope(() => {
    effect(() => { s.get(); runs++ })
    onDispose(() => cleaned++)
  })
  s.set(1)
  expect(runs).toBe(2)
  dispose()
  s.set(2)
  expect(runs).toBe(2)
  expect(cleaned).toBe(1)
})

test('nested scopes are disposed with their parent', async () => {
  const { scope } = await import('../../src/runtime/signals.ts')
  const s = state(0)
  let inner = 0
  const dispose = scope(() => { scope(() => { effect(() => { s.get(); inner++ }) }) })
  dispose()
  s.set(1)
  expect(inner).toBe(1)
})

test('untrack() reads without subscribing', async () => {
  const { untrack } = await import('../../src/runtime/signals.ts')
  const a = state(0)
  const b = state(0)
  let runs = 0
  effect(() => { a.get(); untrack(() => b.get()); runs++ })
  b.set(1)
  expect(runs).toBe(1)
  a.set(1)
  expect(runs).toBe(2)
})

test('#720: an effect\'s returned cleanup runs before each re-run and when it stops, untracked', () => {
  const n = state(1)
  const other = state(0)
  const log: string[] = []
  const stop = effect(() => {
    const v = n.get()
    log.push(`run ${v}`)
    return () => { log.push(`clean ${v}`); other.get() } // reads in a cleanup don't subscribe the effect
  })
  n.set(2)
  expect(log).toEqual(['run 1', 'clean 1', 'run 2'])
  other.set(1) // not a dependency: nothing happens
  expect(log).toEqual(['run 1', 'clean 1', 'run 2'])
  stop()
  expect(log).toEqual(['run 1', 'clean 1', 'run 2', 'clean 2'])
  n.set(3) // stopped
  expect(log).toHaveLength(4)
})

test('#720: an effect that returns nothing (or a non-function) is as before', () => {
  const n = state(1)
  const seen: number[] = []
  const stop = effect(() => { seen.push(n.get()) })
  n.set(2)
  stop()
  expect(seen).toEqual([1, 2])
})

// One effect's cleanup throwing must not stop the signal's other subscribers, nor the effect itself afterwards.
test('a cleanup that throws: every subscriber still runs, the error is rethrown, and the effect keeps working', () => {
  const s = state(0)
  const first: number[] = []
  const second: number[] = []
  let fail = true
  effect(() => {
    first.push(s.get())
    return () => { if (fail) { fail = false; throw new Error('cleanup') } }
  })
  effect(() => { second.push(s.get()) })
  expect(() => s.set(1)).toThrow('cleanup')
  expect(first).toEqual([0, 1])
  expect(second).toEqual([0, 1])
  s.set(2)
  s.set(3)
  expect(first).toEqual([0, 1, 2, 3])
  expect(second).toEqual([0, 1, 2, 3])
})

test('an effect that throws does not stop the signal\'s other subscribers', () => {
  const s = state(0)
  const seen: number[] = []
  effect(() => { if (s.get() === 1) throw new Error('run') })
  effect(() => { seen.push(s.get()) })
  expect(() => s.set(1)).toThrow('run')
  s.set(2)
  expect(seen).toEqual([0, 1, 2])
})

test('#885 review: an effect that writes a signal it read only last run does not run itself again from inside', () => {
  const flag = state(true)
  const n = state(0)
  let runs = 0
  effect(() => {
    runs++
    if (flag.get()) n.get()
    else n.set(untrack(() => n.get()) + 1)
  })
  flag.set(false)
  expect([runs, n.get()]).toEqual([2, 1])
  n.set(5) // no longer read: nothing runs
  expect(runs).toBe(2)
})

test('#885 review: a cleanup that writes what the effect read last run does not run it again from inside', () => {
  const flag = state(0)
  const n = state(0)
  const order: string[] = []
  effect(() => {
    const f = flag.get()
    if (f === 0) n.get()
    order.push(`run ${f}`)
    return () => { order.push(`clean ${f}`); n.set(n.get() + 1) }
  })
  flag.set(1)
  expect(order).toEqual(['run 0', 'clean 0', 'run 1'])
})

test('#885 review: a write to what a running effect already read runs it again after this run, not never', () => {
  const a = state(0)
  const d = derived(() => a.get() * 2)
  effect(() => { if (d.get() === 2) a.set(2) })
  a.set(1)
  expect(a.get()).toBe(2)
  expect(d.get()).toBe(4)
})

test('#885 review: a cleanup writing to a signal the effect no longer reads does not run it again', () => {
  const which = state(true)
  const left = state(0)
  let runs = 0
  effect(() => {
    runs++
    if (which.get()) {
      left.get()
      return () => left.set(left.get() + 1)
    }
  })
  which.set(false)
  expect(runs).toBe(2)
})

test('#885 B2: what an effect creates when it runs again is not disposed with the scope whose write ran it', () => {
  const store = state(0)
  const t = state('a')
  const seen: string[] = []
  // Island B: an effect that wires a row (a scope with an effect) each time the store changes, as @for does.
  effect(() => {
    if (store.get()) scope(() => effect(() => { seen.push(t.get()) }))
  })
  // Island A writes the store while it wires, then leaves the page.
  const disposeA = scope(() => store.set(1))
  disposeA()
  t.set('B')
  expect(seen).toEqual(['a', 'B'])
})

test('#885 C24: an onDispose that throws: the scope still disposes the rest, then rethrows', () => {
  const s = state(0)
  const seen: number[] = []
  const dispose = scope(() => {
    effect(() => { seen.push(s.get()) })
    onDispose(() => { throw new Error('dispose') })
  })
  expect(dispose).toThrow('dispose')
  s.set(1)
  expect(seen).toEqual([0])
})

test('#885 C20: an effect that stops itself while it runs has its cleanup run, not kept', () => {
  let cleaned = 0
  const s = state(0)
  let self: (() => void) | undefined
  self = effect(() => {
    if (s.get()) self!()
    return () => { cleaned++ }
  })
  s.set(1) // cleanup of run 1 runs before run 2; run 2 stops itself: its cleanup runs too
  expect(cleaned).toBe(2)
})

test('#885 C26: a derived that throws when made throws where it is read, not where it is declared', () => {
  const text = state('')
  let d!: { get(): unknown }
  expect(() => { d = derived(() => JSON.parse(text.get())) }).not.toThrow()
  expect(() => d.get()).toThrow()
  text.set('1')
  expect(d.get()).toBe(1)
})

// The first error is the one thrown; one after it is reported (reportError in a browser, console.error elsewhere).
const reported = (run: () => void) => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  let thrown: unknown
  try { run() } catch (x) { thrown = x }
  const calls = spy.mock.calls.map((c) => (c[0] as Error).message)
  spy.mockRestore()
  return { thrown: (thrown as Error | undefined)?.message, reported: calls }
}

test('batch: when fn and an effect it runs both throw, fn\'s error is thrown and the effect\'s reported', () => {
  const s = state(0)
  effect(() => { if (s.get()) throw new Error('effect') })
  expect(reported(() => batch(() => { s.set(1); throw new Error('fn') }))).toEqual({ thrown: 'fn', reported: ['effect'] })
})

test('batch: when two effects throw, the first is thrown and the second reported', () => {
  const s = state(0)
  effect(() => { if (s.get()) throw new Error('one') })
  effect(() => { if (s.get()) throw new Error('two') })
  expect(reported(() => s.set(1))).toEqual({ thrown: 'one', reported: ['two'] })
})

test('scope: when fn throws and undoing it throws too, fn\'s error is thrown and the cleanup\'s reported', () => {
  expect(reported(() => scope(() => { onDispose(() => { throw new Error('dispose') }); throw new Error('fn') }))).toEqual({ thrown: 'fn', reported: ['dispose'] })
})

test('scope: when two cleanups throw, the first to run is thrown and the other reported', () => {
  const dispose = scope(() => {
    onDispose(() => { throw new Error('runs second') })
    onDispose(() => { throw new Error('runs first') })
  })
  expect(reported(dispose)).toEqual({ thrown: 'runs first', reported: ['runs second'] })
})

test('scope: its dispose, called with an argument (as a listener, with the event), disposes and throws nothing', () => {
  const s = state(0)
  const seen: number[] = []
  const dispose = scope(() => { effect(() => { seen.push(s.get()) }) }) as (x?: unknown) => void
  expect(() => dispose(new Event('click'))).not.toThrow()
  s.set(1)
  expect(seen).toEqual([0])
})

// In a browser build (import.meta.env.SSR false, which vitest can't set: it is always true here) an error after the
// first goes to reportError, so window.onerror and error trackers see it: build.test.ts checks the built runtime.
test('#885: on the server an error after the first is logged, never sent to a runtime\'s reportError (Deno ends the process on one nothing handles); a throwing effect stops no other', () => {
  const sent: unknown[] = []
  vi.stubGlobal('reportError', (x: unknown) => { sent.push(x) })
  const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const s = state(0)
    const seen: number[] = []
    effect(() => { if (s.get()) throw new Error('one') })
    effect(() => { if (s.get()) throw new Error('two') })
    effect(() => { seen.push(s.get()) })
    expect(() => s.set(1)).toThrow('one')
    expect(sent).toEqual([])
    expect(console_.mock.calls.map((c) => (c[0] as Error).message)).toEqual(['two'])
    expect(seen).toEqual([0, 1])
  } finally {
    vi.unstubAllGlobals()
    console_.mockRestore()
  }
})

test('#885 B7: an effect that writes what it reads, forever, ends in an error that says so, not a stack overflow', () => {
  const n = state(0)
  let thrown: unknown
  try { effect(() => { n.set(n.get() + 1) }) } catch (x) { thrown = x }
  expect(thrown).not.toBeInstanceOf(RangeError)
  expect(String(thrown)).toMatch(/an effect keeps re-triggering itself/)
  // and the signals still work afterwards
  const s = state(0)
  const seen: number[] = []
  effect(() => { seen.push(s.get()) })
  s.set(1)
  expect(seen).toEqual([0, 1])
})

test('#885 B7: two effects writing each other\'s signal, forever, end in the same error', () => {
  const a = state(0)
  const b = state(0)
  effect(() => { b.set(a.get() + 1) })
  let thrown: unknown
  try { effect(() => { a.set(b.get() + 1) }) } catch (x) { thrown = x } // its first run starts the loop
  expect(String(thrown)).toMatch(/an effect keeps re-triggering itself/)
})

test('#885 B7: a long chain of effects, each writing the next, is not taken for a loop', () => {
  const s = Array.from({ length: 501 }, () => state(0))
  for (let i = 0; i < 500; i++) effect(() => { s[i + 1]!.set(s[i]!.get()) })
  s[0]!.set(7)
  expect(s[500]!.get()).toBe(7)
})

// #1559: an effect created inside another (an @if's branch wiring) runs after it in a batch, whatever order the writes
// came in: the outer one removes the inner one first when the condition turns false, so the inner never sees the new
// state its guard excludes.
test.each([['the branch state first', true], ['the condition first', false]])('#1559: one batch writing %s: the inner effect never runs with state its outer guard excludes', (_, branchFirst) => {
  const open = state(true)
  const cur = state<{ spam: boolean } | undefined>({ spam: true })
  const seen: string[] = []
  const stop = effect(() => {
    if (open.get()) effect(() => { seen.push(cur.get()!.spam ? 'spam' : 'ok') })
  })
  expect(() => batch(() => {
    if (branchFirst) { cur.set(undefined); open.set(false) } else { open.set(false); cur.set(undefined) }
  })).not.toThrow()
  expect(seen).toEqual(['spam'])
  stop()
})

test('#1559: inner effects still run in the batch when their outer one stays', () => {
  const open = state(true)
  const n = state(1)
  const seen: number[] = []
  const stop = effect(() => { if (open.get()) effect(() => { seen.push(n.get()) }) })
  batch(() => { n.set(2); open.set(true) })
  expect(seen).toEqual([1, 2])
  stop()
})

// #1559 review: a parent the inner effect pulls first may throw (a derived it reads throws); the inner effect stays
// markable, so later writes still reach it.
// #1590 review: the parent's error doesn't cost the inner effect its own update: y=1 is recorded even if nothing
// writes y again (the parent recovering to the same value doesn't run it).
test('#1559: an inner effect whose parent throws while pulled still takes its own update', () => {
  const x = state(0)
  const y = state(0)
  const d = derived(() => { if (x.get() === 1) throw new Error('boom'); return true })
  const seen: number[] = []
  const stop = effect(() => { if (d.get()) effect(() => { seen.push(y.get()) }) })
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const onError = (e: ErrorEvent) => e.preventDefault()
  globalThis.addEventListener?.('error', onError)
  expect(() => batch(() => { y.set(1); x.set(1) })).toThrow('boom')
  x.set(2)
  globalThis.removeEventListener?.('error', onError)
  errors.mockRestore()
  expect(seen).toEqual([0, 1])
  stop()
})

test('#1559: an inner effect whose parent throws while pulled still runs on later writes', () => {
  const x = state(0)
  const y = state(0)
  const d = derived(() => { if (x.get() === 1) throw new Error('boom'); return true })
  const seen: number[] = []
  const stop = effect(() => { if (d.get()) effect(() => { seen.push(y.get()) }) })
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const onError = (e: ErrorEvent) => e.preventDefault()
  globalThis.addEventListener?.('error', onError)
  try { batch(() => { y.set(1); x.set(1) }) } catch {}
  x.set(2) // d is true again: unchanged, so the outer effect keeps its inner one
  y.set(2)
  globalThis.removeEventListener?.('error', onError)
  errors.mockRestore()
  expect(seen.at(-1)).toBe(2)
  stop()
})
