// Fine-grained reactivity used by compiled attach() functions. Browser only.

// Signal and ReadSignal are interfaces, not type aliases: editors show them by name (Signal<string[]>), as Vue's Ref,
// rather than spelling out their members.
/**
 * A value that can change, and the code that reads it runs again: `get()`, `set(value)`, and the value it started with.
 * In an island's script you read and write a `state()` as a plain variable; in a `.ts` module, through these.
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#state
 */
export interface Signal<T> { get(): T; set(v: T): void; readonly initial: T }
/**
 * A value to read, not write: what `derived()` gives.
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#derived
 */
export interface ReadSignal<T> { get(): T }

// A node of the graph. s: what reads it (states and deriveds), d: what it read last run (deriveds and effects),
// f: 0 clean, 1 check (a source two steps up changed: pull to see), 2 dirty (recompute), 3 stopped.
// r: recompute (derived) or run (effect); an effect has no s. d: each source read, with the value it had then (a
// state's; v is a state's value now): a state written and written back before its readers look doesn't run them (#885 C8).
type Node = { s?: Set<Node>; d: Map<Node, unknown>; f: number; r?: () => void; v?: unknown; p?: Node | null; /** a state's key (perPage() resets to the page's sent value, #1904) */ k?: string }

let current: Node | null = null
// The effect or derived value whose run is going on (untrack leaves it): an effect made now is that run's (an @if's
// branch wiring, #1559).
let running: Node | null = null
// Cleanups registered while a scope() is running: effect stops, event listener removals, child scopes.
let currentScope: (() => void)[] | null = null

/**
 * Run `fn`; everything it creates (effects, onDispose cleanups, nested scopes) is undone by the returned dispose. An
 * island's script already runs in one, disposed when the island leaves the page.
 * @example
 * ```ts run
 * const count = state(0)
 * const seen: number[] = []
 * const stop = scope(() => {
 *   effect(() => { seen.push(count.get()) })
 * })
 * count.set(1)
 * stop() // the effect stops
 * count.set(2)
 * seen // => [0, 1]
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#scope
 */
export function scope(fn: () => void): () => void {
  const prev = currentScope
  const cleanups: (() => void)[] = []
  currentScope = cleanups
  // The outermost scope is a wiring pass: what waits for it runs at its end.
  const outer = !after
  if (outer) after = []
  // Every cleanup runs even if one throws (an island leaving keeps none of its listeners); the first error comes after,
  // the rest are reported. Undoing a failed fn passes its error, to be the one thrown.
  const dispose = (error?: [unknown]) => {
    for (const c of cleanups.splice(0).reverse()) try { c() } catch (x) { error ? report(x) : (error = [x]) }
    if (error) throw error[0]
  }
  try {
    fn()
    currentScope = prev
    if (outer) {
      const waiting = after!
      after = null
      for (const run of waiting) run()
    }
  } catch (err) {
    // Half wired, or what waited for the wiring threw: undone (a failed island attach leaves no handler behind). err is
    // what's thrown; a cleanup's error is reported.
    dispose([err])
  } finally {
    currentScope = prev
    if (outer) after = null
  }
  onDispose(dispose)
  return () => dispose() // never with an argument (a listener's event) taken for an error
}

// What waits for the wiring pass that's running (null when none is).
let after: (() => void)[] | null = null

/** The scope what's created now belongs to (null: none). @internal */
export const currentOwner = (): (() => void)[] | null => currentScope

/** Run `fn` with `scope` as the owner of what it creates (#1299; null: none, its caller disposes it). @internal */
export function within<T>(scope: (() => void)[] | null, fn: () => T): T {
  const prev = currentScope
  currentScope = scope
  try { return fn() } finally { currentScope = prev }
}

/** Run `fn` when the wiring pass ends (now if none), in the scope it was asked from (#550). @internal */
export function afterWiring(fn: () => void): void {
  if (!after) return fn()
  const o = currentScope
  after.push(() => within(o, fn))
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
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#ondispose
 */
export function onDispose(fn: () => void): void {
  currentScope?.push(fn)
}

/**
 * Read signals without making the running effect (or template expression) depend on them: it doesn't run again
 * when they change.
 * @example
 * ```ts run
 * const query = state('tea'), page = state(1)
 * const runs: string[] = []
 * effect(() => {
 *   runs.push(`${query.get()} p${untrack(() => page.get())}`) // runs again when query changes, not page
 * })
 * page.set(2)
 * query.set('cups')
 * runs // => ['tea p1', 'cups p2']
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#untrack
 */
export function untrack<T>(fn: () => T): T {
  const prev = current
  current = null
  try { return fn() } finally { current = prev }
}

// Effects waiting for the current batch to end (null outside a batch). An effect runs only in a batch of its own, so
// never inside its own run: a write to what it read queues it again, to run after.
let queue: Node[] | null = null
// How many batches of effects are running inside each other.
let depth = 0

// An error after the first (which is thrown): reported, not lost. In a browser through reportError (#885), so
// window.onerror and error trackers see it; on the server, logged: Deno, Bun and Workers have a reportError too, and
// Deno ends the process on one nothing handles.
const report = (x: unknown) => ((!server && globalThis.reportError) || console.error)(x)

// Mark n (and, the first time, what reads it) as needing a look; an effect joins the queue.
const mark = (n: Node, f: number) => {
  if (n.f < f) {
    if (!n.f) n.s ? n.s.forEach((x) => x.d.has(n) && mark(x, 1)) : queue!.push(n)
    n.f = f
  }
}

// Bring n up to date: a check pulls its sources in the order it read them, and stops at the first that changed.
const up = (n: Node) => {
  // The effect that made n first (#1559): its run may stop n (an @if whose branch goes), so n never runs with state
  // that run excludes, whatever order the writes came in. One that throws decides nothing: n still takes its own
  // update (#1590 review: nothing may write what it read again), and the parent's error is thrown after; n's own, if
  // it throws too, reported.
  let e: [unknown] | undefined
  if (n.p) try { up(n.p) } catch (x) { e = [x] }
  try {
    // A source that throws while pulled still leaves n clean (not stuck at check), so the next write marks it again.
    // A state source changed if its value isn't the one n read (a write undone in the meantime is no change).
    // A derived source that throws while pulled makes n run (#1896): its run reads it and meets the error there, not the
    // write that set off the check.
    if (n.f == 1) try { for (const [d, seen] of n.d) if (d.r ? (pull(d, n), n.f > 1) : !Object.is(seen, d.v) && (n.f = 2)) break } finally { if (n.f == 1) n.f = 0 }
    if (n.f == 2) { n.f = 0; n.r!() }
  } catch (x) { if (!e) throw x; report(x) }
  if (e) throw e[0]
}

const pull = (d: Node, n: Node) => { try { up(d) } catch { n.f = 2 } }

// Run fn as n, recording what it reads; what n read last run and not this one forgets it. A source keeps n in its
// place in its set, so a signal's effects run in the order they first subscribed (#885).
const track = <T>(n: Node, fn: () => T): T => {
  const old = n.d
  const prev = current
  const o = running
  n.d = new Map()
  current = running = n
  // A run that throws checks as changed next time (#1318 review): what it read isn't what its last value came from.
  try { return fn() } catch (x) { for (const k of n.d.keys()) n.d.set(k, n); throw x } finally {
    current = prev
    running = o
    for (const x of old.keys()) if (!n.d.has(x)) x.s!.delete(n)
  }
}

/** @internal fn, to call later as if inside the effect run in progress now: effects it makes update after that
 * effect (#1559), as a branch wired in it does (@transition's out-in wires its next branch after the leave). */
export const later = (fn: () => void): (() => void) => {
  const p = running
  return () => { const o = running; running = p; try { fn() } finally { running = o } }
}

// Stop n: it leaves what it read, and nothing marks it again.
const drop = (n: Node) => { n.f = 3; for (const x of n.d.keys()) x.s!.delete(n) }

// A stopped effect (one that stopped itself mid-run) subscribes to nothing more: it would never run to leave again.
// A state's set of readers is made when it's first read (#1301 P4): a row's $index nothing reads costs no Set.
// The first value a run reads is the one it used (#1318 review): read again after a write, it still runs again.
const read = (n: Node, v?: unknown) => {
  if (current == n) throw new Error('[clarusjs] a derived() reads itself') // #1895: it would read its last value, then loop
  if (current && current.f < 3) { (n.s ||= new Set()).add(current); current.d.has(n) || current.d.set(n, v) }
}

// On the server, each request's own store values (server/handler.ts sets it); in the browser, nothing.
// A browser build drops this (Vite sets import.meta.env.SSR to false there); anywhere else it is on.
const server = (import.meta as { env?: { SSR?: boolean } }).env?.SSR !== false
const g = globalThis as { __clScope?: { get(s: object, shared: unknown): unknown; set(s: object, v: unknown): boolean; busy(): boolean; own?(): object | undefined; copy?(v: unknown): unknown; id(): string; written?(s: object): { v: unknown } | undefined }; __clSent?: Record<string, unknown> }

/**
 * Resolves once the writes made so far are on the page: an event's update is applied after all its handlers
 * return, so a handler that shows or un-hides an element waits for it before focusing or scrolling to it.
 * @example
 * ```ts
 * const open = state(true)
 * const trigger = document.createElement('button')
 * open.set(false) // takes [inert] off the trigger
 * await tick()
 * trigger.focus()
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#tick
 */
export const tick = (): Promise<void> => Promise.resolve()

/**
 * Run `fn`, then the effects its writes affect, once each: they never see some of its writes without the others.
 * Returns what `fn` returns. An island's event handlers run in one already.
 * @example
 * ```ts run
 * const first = state(''), last = state('')
 * const names: string[] = []
 * effect(() => { names.push(`${first.get()} ${last.get()}`.trim()) })
 * batch(() => {
 *   first.set('Ada')
 *   last.set('Lovelace')
 * }) // an effect reading both runs once, with both names
 * names // => ['', 'Ada Lovelace']
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#batch
 */
export function batch<T>(fn: () => T): T {
  if (queue) return fn()
  queue = []
  const owner = currentScope
  let error: [unknown] | undefined, result!: T
  try { result = fn() } catch (x) { error = [x] }
  const waiting = queue
  queue = null
  // Each effect runs in a batch of its own: what it writes runs right after it, before the rest (an @if's branch
  // updates before the effects inside it, which it may remove), and never inside it. Every effect runs even if one
  // throws (a store's other islands keep updating); the first error (fn's, if it threw) is rethrown after, the rest
  // reported. up() skips one stopped or already brought up to date in the meantime. A run again belongs to no scope
  // (#885 B2): what it creates (an @if's branch, a @for's rows) is its own block's to dispose, not that of an island
  // whose wiring wrote what it read.
  // Effects that queue each other (or themselves) again and again nest deeper each time: stopped with an error that
  // says why, not a stack overflow (#885 B7). A chain of a few thousand effects, each writing the next, overflows.
  if (depth > 999) throw Error('an effect keeps re-triggering itself')
  currentScope = null
  depth++
  for (const e of waiting) try { batch(() => up(e)) } catch (x) { error ? report(x) : (error = [x]) }
  depth--
  currentScope = owner
  if (error) throw error[0]
  return result
}

// Development only (#1299, #839 C2): a state's plain objects and arrays, frozen deeply, so a change in place (which
// updates nothing) throws where it's written. Vite replaces import.meta.env.DEV, so a production build drops it. Maps,
// Sets, Dates and class instances are left alone: freezing them breaks their own methods' callers. So is a signal held
// in one: a state is its own node, written when set (#1788 review).
const freeze = <T>(v: T, seen = new Set<object>()): T => {
  // the prototype first: a class instance's accessors aren't read (#1788 review)
  if (v && typeof v == 'object' && !seen.has(v) && [Object.prototype, Array.prototype, null].includes(Object.getPrototypeOf(v)) && !(['get', 'set'].every((k) => typeof Object.getOwnPropertyDescriptor(v, k)?.value == 'function') && 'initial' in v)) {
    seen.add(v)
    for (const k of Object.keys(v)) freeze((v as Record<string, unknown>)[k], seen)
    Object.freeze(v)
  }
  return v
}

// #1899: from()'s state (interop.ts) holds a library's own objects, which development never freezes
let thaw = false
/** @internal Runs fn with the state it makes unfrozen in development: from()'s, whose values a library owns. */
export const thawed = <T>(fn: () => T): T => { thaw = true; try { return fn() } finally { thaw = false } }

/**
 * A reactive value: what reads it (the template, an effect, a derived value) updates when it changes. In an island's
 * script, `let count = state(0)` is read and written as a plain variable (`count++`); in a `.ts` module (a store),
 * through `get()` and `set()`.
 * @example
 * ```ts run
 * // stores/cart.ts
 * export const items = state<string[]>([])
 * export const add = (item: string) => items.set([...items.get(), item])
 *
 * // anywhere that imports it
 * add('tea')
 * items.get() // => ['tea']
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#state
 */
export function state<T>(initial: T, options?: { key?: string }): Signal<T> {
  const raw = thaw
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && !raw) freeze(initial)
  const key = options?.key, sent = g.__clSent // the page's sent stores, in the browser (runtime/loader.ts)
  // On the server every request has its own value of a store (#1891): the scope is looked up when the store is read or
  // written, not when it's made, so a store made before the request handler loaded (src/server.ts, a plugin's module)
  // is scoped too. State made while answering a request (a component's, or a store module first run inside it) keeps
  // its identity in that request; any other request reads its starting value, never what that request wrote.
  const made = server ? g.__clScope?.own?.() : undefined
  // What other requests start from, for state one request made: its own copy, so the request changing its value in
  // place (list.get().push(x)) changes nothing another request sees (#1891 review)
  const keep = (v: T) => (g.__clScope?.copy?.(v) ?? v) as T
  const start = made ? keep(initial) : initial // the starting value shared() and persist() take, never one it changed
  let base = start
  const request = () => {
    const sc = server ? g.__clScope : undefined
    return sc?.busy() && !(made && sc.own?.() === made) ? sc : undefined
  }
  // The signal is its own node (#1301 P4: one object a state, not two): a source only, nothing marks or updates it;
  // v is its value, s what reads it
  const s: Signal<T> & Node = {
    s: undefined,
    v: key && sent && Object.hasOwn(sent, key) ? sent[key] as T : initial, // #836 P2: a keyed store starts from the page's value
    initial: start, // what the server renders for a shared store: never a value another request set
    k: key,
    get() {
      read(s, s.v)
      const sc = request()
      return (sc ? sc.get(s, made ? base : s.v) : made && server && !g.__clScope?.busy() ? base : s.v) as T
    },
    set(v) {
      if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && !raw) freeze(v)
      if (request()?.set(s, v)) return
      if (made && server && !g.__clScope?.busy()) base = keep(v) // written outside any request: every request's start
      if (Object.is(v, s.v)) return
      s.v = v
      // Its effects run once the batch (this one, or the one running) ends; one running now that has read it already
      // runs again after (#885 review), and one that read it only last run, not (mark() asks its d, this run's). They're
      // asked to check: written back before they look, it's no change (#885 C8).
      batch(() => s.s?.forEach((x) => x.d.has(s) && mark(x, 1)))
    },
  } as Signal<T> & Node
  if (server && key) {
    // #836 P2: sent, so rendered with the request's value (shared() renders `initial`), and written to the page's data
    // block (server/handler.ts) when the request sets it. Outside a request, the author's.
    Object.defineProperties(s, { key: { value: key }, initial: { get: () => s.get(), configurable: true } })
  } else if (server && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
    // #836: without a key, shared() renders the starting value, never a request's: one the request set is lost on the
    // page until an island changes it. In development, rendering it after the request set it says so, once a store.
    let told = false
    Object.defineProperty(s, 'initial', {
      get: () => {
        const set = request()?.written?.(s)
        if (!told && set && !Object.is(set.v, start)) {
          told = true
          console.warn("[clarusjs] an island renders a store without a key that was set in this request: shared() on the server renders the store's starting value, so the page shows that until an island changes it. To render and send the request's value, give the store a key: state(initial, { key: '…' }) (https://clarusjs.com/guide/stores#sending-a-store-to-the-browser)")
        }
        return start
      },
      configurable: true,
    })
  }
  if (server) Object.defineProperty(s, '__cl_start', { value: start }) // persist()'s, for a keyed store too (#1891)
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
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#effect
 */
export function effect(fn: () => void | (() => void)): () => void {
  let cleanup: unknown
  // What a run creates (effects, scopes, onDispose) is the run's own (#1299): undone, newest first, before the next run
  // and when the effect stops, then the cleanup it returned. Cleared before they're called (untracked): one that
  // throws runs once, and the effect still runs again. Every one runs even if one throws; the first error comes after,
  // the rest are reported (#1311 review), as scope() does.
  let own: (() => void)[] = []
  const clean = () => {
    const o = [...own.reverse(), cleanup]
    let error: [unknown] | undefined
    cleanup = undefined
    own = []
    for (const x of o) if (typeof x == 'function') try { untrack(x as () => void) } catch (y) { error ? report(y) : (error = [y]) }
    if (error) throw error[0]
  }
  const e: Node = {
    d: new Map(),
    f: 0,
    // It forgets what it read before the cleanup runs: a cleanup's write doesn't queue it (#885 review). A throwing
    // cleanup still lets it run; the error comes after.
    // One that stopped itself while it ran (f 3) has the cleanup it returned run now (#885 C20): nothing would after.
    r: () => track(e, () => { try { clean() } finally { cleanup = within(own, fn); if (e.f > 2) clean() } }),
    p: running,
  }
  const stop = () => { drop(e); clean() }
  // Its first run is a batch of its own: what it writes runs after it, not inside it. One that throws is stopped, and
  // what it created released (#1311 review): nothing could reach them after. The run's error is the one thrown.
  try { batch(e.r!) } catch (x) { try { stop() } catch {} throw x }
  // #1894: one a request's render made runs that once (state.md): nothing on the server disposes it after, so it's
  // stopped now, its cleanup run, and no store keeps it as a subscriber for later writes to re-run.
  if (server && g.__clScope?.busy()) return stop(), stop
  onDispose(stop)
  return stop
}

/**
 * A value computed from other signals, kept up to date as they change. Read-only. In an island's script it reads as
 * a plain variable.
 * @example
 * ```tscl
 * <script lang="ts">
 *   let price = state(20)
 *   let quantity = state(3)
 *   const total = derived(() => price * quantity) // 60, then follows both
 * </script>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#derived
 */
export function derived<T>(fn: () => T): ReadSignal<T> {
  if (server && g.__clScope) return { get: fn } // on the server: computed when read, from the request's values
  // Computed now (it reads what its inputs are when made, #883), then lazily: when read, and only if something it read
  // has changed since; a write only marks it (and what reads it).
  let value: T, bad: [unknown] | undefined
  const n: Node = {
    s: new Set(), d: new Map(), f: 0,
    r: () => {
      let v: T
      bad = undefined
      // Read again before it recomputes: the same error (#1896). Its value is then none it can have, so the next one it
      // computes is a change: what read it, and threw, runs again.
      try { v = track(n, fn) } catch (x) { value = (bad = [x]) as T; throw x }
      // Changed: what reads it and was only asked to check must recompute.
      if (!Object.is(v, value)) { value = v; n.s!.forEach((x) => x.f == 1 && (x.f = 2)) }
    },
  }
  // One that throws when made throws where it's read (#885 C26), not where it's declared: dirty, it computes then.
  try { n.r!() } catch { n.f = 2 }
  onDispose(() => drop(n))
  // read before up: if computing throws, the reader still depends on n, so fixing n's input runs it again.
  // #1891: one made before the request handler loaded (a module src/server.ts imports) is read in requests too: there
  // it's computed from the request's values, never a cached value another request's could be.
  return { get: () => { if (server && g.__clScope?.busy()) return fn(); read(n); up(n); if (bad) throw bad[0]; return value } }
}

/**
 * A derived's function that keeps its last value while the new one is equal to it by `equals`, so what reads the
 * derived isn't run again: `derived()` notifies on any `!==` change, and a function that returns a fresh array or object
 * with the same contents would re-run every reader. `equals(last, next)` is called from the second value on.
 * @example
 * ```tscl
 * <script lang="ts">
 *   import { stable } from 'clarusjs/runtime'
 *   let items = state([{ id: 1, done: false }])
 *   const sameIds = (a: { id: number }[], b: { id: number }[]) => a.length == b.length && a.every((x, i) => x.id == b[i].id)
 *   const ids = derived(stable(() => items.map((x) => ({ id: x.id })), sameIds)) // still when only done changes
 * </script>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#stable
 */
export function stable<T>(fn: () => T, equals: (last: T, next: T) => boolean): () => T {
  let has = false
  let last: T
  return () => {
    const next = fn()
    // On the server a derived is computed on each read, and one made by a module serves every request: kept, its value
    // could reach another request. Nothing to spare there, so nothing is kept.
    if (server && g.__clScope) return next
    return has && equals(last, next) ? last : ((has = true), (last = next))
  }
}

/**
 * Use a store (a module-level `state()`) in an island: `let items = shared(todos)` makes `items` read and write the
 * store, so every island using it stays in sync. On the server it renders the store's initial value.
 * @example
 * ```tscl
 * <script lang="ts">
 *   import { todos } from '../stores/todos.ts'
 *   let items = shared(todos)
 *   function add(text: string) { items = [...items, text] } // every island showing todos updates
 * </script>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#shared
 */
export function shared<T>(store: Signal<T>): Signal<T> {
  return store
}

let browserIds = 0
/**
 * An id unique on the page, to link elements: `<label for>` and `<input id>`, `aria-describedby`, `aria-controls`, an
 * SVG `<defs>` reference. Call it at the top level of a script, `const id = useId()`, and derive more from it
 * (`id + '-hint'`). On the server each request counts from 0 after a prefix taken from the page's URL (`cl-1x2y3z-0`):
 * a page renders the same ids while its render order and useId() calls stay the same, and each page has its own prefix
 * (a 53-bit hash of the URL, so a clash is rare, not impossible). Inside a data-cl-persist element the ids come from
 * its key's own space, and inside the data-cl-swap region from the page's region space (#1570), so what a fragment
 * swap keeps never shares an id with the new page. An island keeps the id the server made. Ids made in the browser (a branch or row it renders) are `cl-b0`, `cl-b1`…
 * @example
 * ```ts
 * import { useId } from 'clarusjs/runtime'
 * const id = useId()
 * // <label [for]="id">Name</label> <input [id]="id" />
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#useid
 */
export function useId(): string {
  const scope = server && g.__clScope
  // ponytail: with no request in flight (a direct render() in a test, the playground) the browser counter is used, so
  // ids stay unique but aren't reproducible; render through the handler for reproducible ids.
  if (scope && scope.busy()) return scope.id()
  return 'cl-b' + browserIds++
}
