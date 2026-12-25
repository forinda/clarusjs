// #1315: a child component an island imports with ?lazy. Its render function arrives by a dynamic import(), so the
// island's chunk doesn't carry it. At attach the server's HTML is already there: only a branch the browser renders
// (or a child region it re-renders) needs the module, and those wait for it.
import { state } from './signals.ts'

type Render = (...args: unknown[]) => string
// A lazy child's render: undefined (and its import started) until the module is in.
/** @internal */
export type LazyRender = ((...args: unknown[]) => string | undefined) & { ready(): boolean }

// The render of a lazily imported child. Reading it (render or ready()) tracks its arrival, so an effect that read it
// runs again once it's in: a child region renders then (until then it returns undefined, which a region skips). A
// failed import is reported and tried again at the next read. `idle`: the import starts once the browser is idle.
/** @internal */
export function lazy(load: () => Promise<{ render: Render }>, idle?: boolean): LazyRender {
  const m = state<{ r: Render } | undefined>(undefined)
  let p: Promise<unknown> | undefined
  const go = () => {
    p ??= load().then((x) => m.set({ r: x.render }), (e) => {
      p = undefined
      console.error('[clarusjs] a lazy component failed to load', e)
    })
  }
  if (idle) (globalThis.requestIdleCallback ?? setTimeout)(go)
  const render = ((...a: unknown[]) => {
    const r = m.get()
    if (r) return r.r(...a)
    go()
  }) as LazyRender
  render.ready = () => !!m.get() || (go(), false)
  return render
}

// An @if whose branches hold lazy children (#1315): the branch `which` picks once every lazy child in it is in, and
// until then the branch shown (or the @placeholder, `hold`). The first answer is the server's branch, whose HTML is
// already there. Every missing child's import starts at once.
/** @internal */
export function lazyBranch(which: () => number, deps: (LazyRender[] | 0)[], hold = -1): () => number {
  let last: number | undefined
  return () => {
    const k = which()
    if (last === undefined || !(deps[k] || []).filter((l) => !l.ready()).length) return (last = k)
    return hold < 0 ? last : hold
  }
}
