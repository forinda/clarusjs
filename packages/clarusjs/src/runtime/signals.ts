// Fine-grained reactivity used by compiled attach() functions. Browser only.

// Signal and ReadSignal are interfaces, not type aliases: editors show them by name (Signal<string[]>), as Vue's Ref,
// rather than spelling out their members.
/**
 * A value that can change, and the code that reads it runs again: `get()`, `set(value)`, and the value it started with.
 * In an island's script you read and write a `state()` as a plain variable; in a `.ts` module, through these.
 * @see https://clarusjs.com/reference/runtime#state
 */
export interface Signal<T> { get(): T; set(v: T): void; readonly initial: T }
/**
 * A value to read, not write: what `derived()` gives.
 * @see https://clarusjs.com/reference/runtime#derived
 */
export interface ReadSignal<T> { get(): T }

type Effect = { run(): void; deps: Set<Set<Effect>>; active: number }

let current: Effect | null = null
// Cleanups registered while a scope() is running: effect stops, event listener removals, child scopes.
let currentScope: (() => void)[] | null = null

/**
 * Run `fn`; everything it creates (effects, onDispose cleanups, nested scopes) is undone by the returned dispose. An
 * island's script already runs in one, disposed when the island leaves the page.
 * @example
 * ```ts
 * const stop = scope(() => {
 *   effect(() => console.log(count.get()))
 * })
 * stop() // the effect stops
 * ```
 * @see https://clarusjs.com/reference/runtime#scope
 */
export function scope(fn: () => void): () => void {
  const prev = currentScope
  const cleanups: (() => void)[] = []
  currentScope = cleanups
  // The outermost scope is a wiring pass: what waits for it runs at its end.
  const outer = !after
  if (outer) after = []
  const dispose = () => { for (const c of cleanups.splice(0).reverse()) c() }
  try {
    fn()
    currentScope = prev
    if (outer) {
      const waiting = after!
      after = null
      for (const run of waiting) run()
    }
  } catch (err) {
    // Half wired, or what waited for the wiring threw: undone (a failed island attach leaves no handler behind)
    dispose()
    throw err
  } finally {
    currentScope = prev
    if (outer) after = null
  }
  onDispose(dispose)
  return dispose
}

// What waits for the wiring pass that's running (null when none is).
let after: (() => void)[] | null = null

/** Run `fn` when the wiring pass ends (now if none), in the scope it was asked from (#550). @internal */
export function afterWiring(fn: () => void): void {
  if (!after) return fn()
  const owner = currentScope
  after.push(() => {
    const prev = currentScope
    currentScope = owner
    try { fn() } finally { currentScope = prev }
  })
}

/**
 * Run `fn` when the enclosing scope is disposed (an island leaving the page, an @if branch or @for row going away).
 * Outside a scope it does nothing.
 * @example
 * ```ts
 * if (browser) {
 *   const onResize = () => (width = innerWidth)
 *   addEventListener('resize', onResize)
 *   onDispose(() => removeEventListener('resize', onResize))
 * }
 * ```
 * @see https://clarusjs.com/reference/runtime#ondispose
 */
export function onDispose(fn: () => void): void {
  currentScope?.push(fn)
}

/**
 * Read signals without making the running effect (or template expression) depend on them: it doesn't run again
 * when they change.
 * @example
 * ```ts
 * effect(() => {
 *   log(query.get(), untrack(() => page.get())) // runs again when query changes, not page
 * })
 * ```
 * @see https://clarusjs.com/reference/runtime#untrack
 */
export function untrack<T>(fn: () => T): T {
  const prev = current
  current = null
  try { return fn() } finally { current = prev }
}

// Effects waiting for the current batch to end (null outside a batch).
let queue: Set<Effect> | null = null

// On the server, each request's own store values (server/handler.ts sets it); in the browser, nothing.
// A browser build drops this (Vite sets import.meta.env.SSR to false there); anywhere else it is on.
const server = (import.meta as { env?: { SSR?: boolean } }).env?.SSR !== false
const g = globalThis as { __clScope?: { get(s: object, shared: unknown): unknown; set(s: object, v: unknown): boolean; busy(): boolean } }

/**
 * Run `fn`, then the effects its writes affect, once each: they never see some of its writes without the others.
 * @example
 * ```ts
 * batch(() => {
 *   first.set('Ada')
 *   last.set('Lovelace')
 * }) // an effect reading both runs once, with both names
 * ```
 * @see https://clarusjs.com/reference/runtime#batch
 */
export function batch(fn: () => void): void {
  if (queue) return fn()
  queue = new Set()
  let error: [unknown] | undefined
  try {
    fn()
  } finally {
    const waiting = queue
    queue = null
    // Every effect runs even if one throws (a store's other islands keep updating); the first error is rethrown after.
    // run() skips an effect stopped in the meantime (one disposed earlier in this loop).
    for (const e of waiting) try { e.run() } catch (x) { error ??= [x] }
  }
  if (error) throw error[0]
}

/**
 * A reactive value: what reads it (the template, an effect, a derived value) updates when it changes. In an island's
 * script, `let count = state(0)` is read and written as a plain variable (`count++`); in a `.ts` module (a store),
 * through `get()` and `set()`.
 * @example
 * ```ts
 * // stores/cart.ts
 * export const items = state<string[]>([])
 * export const add = (item: string) => items.set([...items.get(), item])
 * ```
 * @see https://clarusjs.com/reference/runtime#state
 */
export function state<T>(initial: T): Signal<T> {
  let value = initial
  const subs = new Set<Effect>()
  // A store (made outside any request: a module's top level) is scoped per request on the server; state made while
  // answering one (a component's) is that request's own already, and keeps its identity.
  const scope = server && !g.__clScope?.busy() ? g.__clScope : undefined
  const s: Signal<T> = {
    initial, // what the server renders for a shared store: never a value another request set
    get() {
      if (current?.active) { subs.add(current); current.deps.add(subs) }
      return scope ? scope.get(s, value) as T : value
    },
    set(v) {
      if (scope?.set(s, v) || Object.is(v, value)) return
      value = v
      // Its effects run once the batch (this one, or the one running) ends; one running now that has read it already
      // runs again when it ends (#885 review), and one that read it only last run, not.
      batch(() => { for (const e of subs) e.active == 3 ? e.deps.has(subs) && (e.active = 4) : queue!.add(e) })
    },
  }
  return s
}

/**
 * Run `fn` now and again whenever a signal it read changes. Returns a function that stops it; in an island it stops
 * when the island leaves the page. A function `fn` returns is its cleanup: it runs before the next run and when the
 * effect stops (a timer cleared, a listener removed), without subscribing to what it reads.
 * @example
 * ```ts
 * effect(() => {
 *   document.title = `${count.get()} new messages`
 * })
 * effect(() => {
 *   const timer = setInterval(tick, delay.get())
 *   return () => clearInterval(timer)
 * })
 * ```
 * @see https://clarusjs.com/reference/runtime#effect
 */
export function effect(fn: () => void | (() => void)): () => void {
  let cleanup: unknown
  // The cleanup is cleared before it is called (untracked): one that throws runs once, and the effect still runs again.
  const clean = () => {
    const c = cleanup
    cleanup = undefined
    if (typeof c == 'function') untrack(c as () => void)
  }
  const e: Effect = {
    deps: new Set(),
    active: 1,
    run() {
      // 1: idle, 2: cleaning up, 3: running, 4: running and changed (set() marks it), 0: stopped. Not from inside its
      // own run (#885 review): a write to what it read would recurse.
      if (e.active != 1) return
      try {
        do {
          e.active = 2
          // It stays subscribed while it runs, and leaves only what it didn't read again: a Set keeps a member added
          // again in its place, so a signal's effects run in the order they first subscribed (an @if before the branch
          // it made, #885), not least recently run first.
          const old = e.deps
          e.deps = new Set()
          try { clean() } finally {
            const prev = current
            current = e
            if (e.active) e.active = 3
            try { cleanup = fn() } finally {
              current = prev
              for (const subs of old) if (!e.deps.has(subs)) subs.delete(e)
            }
          }
        } while (e.active == 4)
      } finally { e.active &&= 1 }
    },
  }
  e.run()
  const stop = () => { e.active = 0; for (const subs of e.deps) subs.delete(e); clean() }
  onDispose(stop)
  return stop
}

// ponytail: eager derived, may compute twice on diamond graphs; switch to push-pull (alien-signals style) when nested derived lands
/**
 * A value computed from other signals, kept up to date as they change. Read-only. In an island's script it reads as
 * a plain variable.
 * @example
 * ```ts
 * let price = state(20)
 * let quantity = state(3)
 * const total = derived(() => price * quantity) // 60, then follows both
 * ```
 * @see https://clarusjs.com/reference/runtime#derived
 */
export function derived<T>(fn: () => T): ReadSignal<T> {
  if (server && g.__clScope) return { get: fn } // on the server: computed when read, from the request's values
  const s = state<T>(undefined as T)
  effect(() => s.set(fn()))
  return { get: s.get }
}

/**
 * Use a store (a module-level `state()`) in an island: `let items = shared(todos)` makes `items` read and write the
 * store, so every island using it stays in sync. On the server it renders the store's initial value.
 * @example
 * ```ts
 * import { todos } from '../stores/todos.ts'
 * let items = shared(todos)
 * function add(text) { items = [...items, text] } // every island showing todos updates
 * ```
 * @see https://clarusjs.com/reference/runtime#shared
 */
export function shared<T>(store: Signal<T>): Signal<T> {
  return store
}
