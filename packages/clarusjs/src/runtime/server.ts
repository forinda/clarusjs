// Server-side helpers used by compiled render() functions. Runs at build time or per request, never in the browser.
import { attrHtml, escape, HTML } from './html.ts'
import { deepest, encodeWith, stringify } from './serialize.ts'

export { escape, json, blockHtml, forHtml, regionHtml, spreadHtml, passedHtml } from './html.ts'
export { classValue, styleValue, styleWithout, passed, shipAttrs, baseUrl, baseAttrs, same } from './attrs.ts'
export { at } from './paths.ts'
import { at } from './paths.ts'

/**
 * @internal A defModel() with options on the server (#1789), kept as the browser's model is: it holds set(v) and is
 * read through get. The compiled script reads and writes it as the browser's does.
 */
export function model<T>(v: T, o: { get?: (v: T) => T; set?: (v: T) => T }): { get(): T; set(next: T): void } {
  return { get: () => (o.get ? o.get(v) : v), set: (next) => { v = o.set ? o.set(next) : next } }
}

/** @internal The browser's write() for a server model: copied along `keys`, `f` run on the copy, set on it. */
export function write<T>(s: { get(): T; set(v: T): void }, keys: unknown[], f: (o: any) => unknown): unknown {
  const [v, r] = at(s.get(), keys, f)
  s.set(v as T)
  return r
}

const BIG = 32 * 1024
const big = new Set<string>() // components warned about (#837·2)

/**
 * Wrap a stateful component's HTML in its island boundary: name, client chunk URL, props (`p`) and, when the
 * component has state, the state values it rendered with (`s`), so the browser starts from the same values.
 * @internal Compiled components call this; apps don't.
 */
export function island(name: string, src: string, props: Record<string, unknown>, html: string, state?: Record<string, unknown>, attach?: string, paths?: Record<string, unknown>, persist?: unknown, fills?: Record<string, string>): string
export function island(name: string, src: string, props: Record<string, unknown>, html: string | Promise<string>, state?: Record<string, unknown>, attach?: string, paths?: Record<string, unknown>, persist?: unknown, fills?: Record<string, string>): string | Promise<string>
export function island(name: string, src: string, props: Record<string, unknown>, html: string | Promise<string>, state?: Record<string, unknown>, attach?: string, paths?: Record<string, unknown>, persist?: unknown, fills?: Record<string, string>): string | Promise<string> {
  // Slot content that awaits (#430) makes the island's HTML a promise: wrap it once it's there.
  if (html instanceof Promise) return html.then((h) => island(name, src, props, h, state, attach, paths, persist, fills))
  const s = state === undefined ? '' : ` s="${escape(send(state))}"`
  const a = attach && attach !== 'load' ? ` a="${escape(attach)}"` : '' // when to attach: see runtime/loader.ts
  // A component bound two ways carries each binding's path for the forms engine (clarusjs/forms), given by its parent.
  const d = Object.entries(paths ?? {}).map(([model, path]) => ` data-cl-path-${escape(model)}="${escape(String(path))}"`).join('')
  // data-cl-persist written on the component's tag (#783): fragment navigation keeps this island across swaps.
  const k = persist == null || persist === false ? '' : ` data-cl-persist="${escape(String(persist))}"`
  // #1263: the fills of its row templates, by slot name: their browser modules render the rows it adds
  const f = fills ? ` f="${escape(toBrowser(fills))}"` : ''
  const out = `<cl-island c="${escape(name)}" src="${escape(src)}" p="${escape(send(props))}"${s}${a}${f}${d}${k}>${html}</cl-island>`
  // #837·2, development only: a page carries props and state as HTML, parsed before the island attaches. Measured as
  // the island's tags (p, s and a few attributes), so a production build's output stays as it was.
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && out.length - html.length > BIG && !big.has(name)) {
    big.add(name)
    console.warn(`[clarusjs] <${name}>'s island props and state are ${Math.round((out.length - html.length) / 1024)} KB in the page's HTML, parsed before it attaches: pass only what the browser needs, or load the rest there (https://clarusjs.com/guide/islands)`)
  }
  return out
}

/** #837 P1: a page render's table (server/handler.ts): its entries' JSON, and the values they hold. @internal */
export type Table = { t: string[]; refs: Map<object, number>; c: [unknown[], unknown][] }
const LARGE = 1024
/**
 * #837 P1, #1856 review: the table entry for `o`, while its JSON is still the entry's (one changed since, by a render or
 * a load(), is no longer that entry: what an island was given before stays as it was). Checked once per call of the
 * function it returns. @internal
 */
export function refIn(t: Table): (o: object) => number | undefined {
  const checked = new Map<object, number | undefined>()
  const ref = (o: object): number | undefined => {
    if (checked.has(o)) return checked.get(o)
    const i = t.refs.get(o)
    checked.set(o, undefined) // while encoding it: no entry for itself
    const r = i !== undefined && toBrowser(o, '', undefined, ref) === t.t[i] ? i : undefined
    checked.set(o, r)
    return r
  }
  return ref
}
/**
 * An island's props or state for the browser (#837 P1). In a page render with a table, a prop's or state's value whose
 * JSON is over 1 KB goes into the table once, and every value already there, anywhere in the data, is a reference
 * to it: two islands, an outer and an inner one, a prop and the state made from it, share one copy.
 * ponytail: only whole prop and state values become entries; a part of one (rows[3]) given to another island is a copy.
 */
function send(value: Record<string, unknown>): string {
  // a browser render (a client route, a re-rendered child) has no table: the rest is dropped from browser builds
  if ((import.meta as { env?: { SSR?: boolean } }).env?.SSR === false) return toBrowser(value)
  const t = (globalThis as { __clScope?: { data?(): Table | undefined } }).__clScope?.data?.()
  if (!t) return toBrowser(value)
  let ref = refIn(t)
  for (const [k, v] of Object.entries(value)) if (v && typeof v === 'object' && ref(v) === undefined) {
    const text = toBrowser(v, k, undefined, (o) => (o === v ? undefined : ref(o)))
    // a new entry (an object changed since its last is this one now), and a new check for what refers to it
    if (text.length > LARGE) t.refs.set(v, t.t.push(text) - 1), ref = refIn(t)
  }
  return toBrowser(value, '', undefined, ref)
}
type Spaces = { space?<T>(key: string | null, html: () => T): T }
/** #1570: `html` with useId() ids from a data-cl-persist element's own space, by its key (see server/handler.ts). @internal */
export function persistIds<T>(key: unknown, html: () => T): T {
  // not persisted: island() writes no data-cl-persist
  return key == null || key === false ? html() : ((globalThis as { __clScope?: Spaces }).__clScope?.space?.(String(key), html) ?? html())
}
/** #1570: `html` with useId() ids from the page's data-cl-swap region space. @internal */
export function regionIds<T>(html: () => T): T {
  return (globalThis as { __clScope?: Spaces }).__clScope?.space?.(null, html) ?? html()
}

const DEPTH = 256
/**
 * A component's depth in the render, from its parent's (`opts.d`). Past the limit, an error naming the component: data
 * nested that deep, or containing itself, would otherwise overflow the stack (or make a page of many megabytes). @internal
 */
export function depth(opts: { d?: number } | undefined, name: string): number {
  const d = (opts?.d ?? 0) + 1
  if (d > DEPTH) throw new Error(`[clarusjs] <${name}> is rendered ${DEPTH} components deep: data nested this deep, or containing itself (a node that is its own child), can't render. Cap the depth you show, or flatten the tree (https://clarusjs.com/guide/lists)`)
  return d
}

const LOCATED = Symbol.for('clarusjs.located')
const ARRAY_ITERATOR = Array.prototype[Symbol.iterator]

/**
 * A @for list's items, for the server (#842 P7): none for null or undefined (@empty renders), else what it iterates,
 * and for anything that can't be iterated an error that names the @for (`where`: file:line:col: @for (r of list)).
 * @internal
 */
export function forRows(list: unknown, where: string): unknown[] {
  if (list == null) return []
  // read once, as a spread does: a getter may give it only the first time
  const iterate = (list as { [Symbol.iterator]?: unknown })[Symbol.iterator]
  if (typeof iterate !== 'function') {
    const kind = typeof list === 'object' ? 'an object' : `a${/^[aeiou]/.test(typeof list) ? 'n' : ''} ${typeof list}`
    throw new TypeError(`${where} needs a list (an array or another iterable), not ${kind}`)
  }
  // #2150: an array with the built-in iterator spread as it is (the engine's fast path; a hole is an undefined row, as
  // before); anything else through the iterator it gave, through an iterable of its own
  if (Array.isArray(list) && iterate === ARRAY_ITERATOR) return [...list]
  return [...{ [Symbol.iterator]: () => (iterate as () => Iterator<unknown>).call(list) }]
}

/**
 * A @for row's render, for the server (#842 P7): an error in it says which @for and which row (the first error's
 * place only, so a list inside a row says its own), the error kept as its cause. A promise (a row that awaits) too.
 * @internal
 */
export function forRow<A extends unknown[], R>(where: string, render: (item: unknown, i: number, ...rest: A) => R): (item: unknown, i: number, ...rest: A) => R {
  const located = (err: unknown, i: number) => {
    if ((err as { [LOCATED]?: true } | null)?.[LOCATED]) return err
    let text: string
    try { text = err instanceof Error ? err.message : String(err) } catch { text = 'a value that has no text' } // Object.create(null)
    return Object.assign(new Error(`${where}, row ${i + 1}: ${text}`, { cause: err }), { [LOCATED]: true })
  }
  return (item, i, ...rest) => {
    let out: R
    try { out = render(item, i, ...rest) } catch (err) { throw located(err, i) }
    return out instanceof Promise ? (out.catch((err: unknown) => { throw located(err, i) }) as R) : out
  }
}

/**
 * The parts of a template level that calls components or places slots (#430): joined into a string, or into a
 * promise of one when a part is a promise (a component that awaits in its <script server>). @internal
 */
export function join(parts: unknown[]): string | Promise<string> {
  return parts.some((p) => p instanceof Promise) ? Promise.all(parts).then((all) => all.join('')) : parts.join('')
}

/**
 * An @await outside islands (#430): the server waits for the promise and renders @then with the value or @catch
 * with the error; without @catch, a rejection fails the render. @internal
 */
export async function awaitHtml(promise: unknown, then: ((v: unknown) => string | Promise<string>) | null, caught: ((e: unknown) => string | Promise<string>) | null): Promise<string> {
  let value: unknown
  try {
    value = await promise
  } catch (err) {
    if (!caught) throw err
    return caught(err)
  }
  return then ? then(value) : ''
}

/**
 * A slot's HTML (#455): its fill, a function called with what the slot passes and the context at the slot (#465), or
 * the fallback when nothing fills it. A string fill (hand-built slots) is used as is. @internal
 */
export function slot(fill: unknown, data: object | undefined, fallback: () => string | Promise<string>, cx?: object): string | Promise<string> {
  if (fill === undefined || fill === null) return fallback()
  return typeof fill === 'function' ? fill(data ?? {}, cx) : (fill as string | Promise<string>)
}

/** A child component's HTML inside an island: a promise (it awaits) is an error naming both. @internal */
export function sync(html: string | Promise<string>, child: string, island: string): string {
  if (typeof html === 'string') return html
  html.catch(() => {}) // its own rejection isn't the error to report
  throw new Error(`[clarusjs] <${child}> awaits in its <script server>, so it can't be inside the island <${island}>: an island re-renders its children in the browser, where it can't wait. Render <${child}> outside the island, or load its data in a parent and pass it in as props`)
}

/** ` name="value"`, ` name` (true) or '' (false/null/undefined), escaped and URL-checked. @internal */
export const attr = attrHtml

/**
 * Serialize data for the browser (an island's props and state, a client route's data), refusing h() output: it's HTML
 * for server-rendered pages, and serialized it would only be a confusing "it is a function" error. On the server
 * (#837·2) that is stringify()'s one walk, and data nested deep enough to overflow the stack is a RangeError naming where.
 * @internal clarusjs's own server code calls this; apps don't.
 */
export function toBrowser(value: unknown, path = '', seen = new Set<object>(), ref?: (value: object) => number | undefined): string {
  // A browser build (SSR false: an island re-rendering a child, the docs playground, DOM tests) walks for h() output
  // itself, as before #837·2, and the rest goes; stringify() refuses it on the server.
  if ((import.meta as { env?: { SSR?: boolean } }).env?.SSR === false) {
    if (value && typeof value === 'object' && !seen.has(value)) {
      if ((value as { [HTML]?: unknown })[HTML] === true) throw new TypeError(`[clarusjs] cannot send ${path || 'the value'} to the browser: it is h() output (HTML for server-rendered pages); an island's props and a client route's data can only be data`)
      seen.add(value)
      for (const [key, item] of Object.entries(value)) toBrowser(item, path ? `${path}.${key}` : key, seen)
    }
    return path ? '' : stringify(value)
  }
  try {
    return ref ? encodeWith(value, ref, path) : stringify(value)
  } catch (err) {
    if (!(err instanceof RangeError)) throw err
    const at = deepest.length > 100 ? `${deepest.slice(0, 100)}...` : deepest || 'the value'
    throw new RangeError(`[clarusjs] cannot send ${at} to the browser: it is nested too deep; flatten the data, or cap its depth`, { cause: err })
  }
}

/**
 * The data a component's loader returned for the page being rendered (#97), or nothing outside such a render. Read by
 * compiled components that have a loader. @internal
 */
export function loaded(key: string): object {
  // The server handler keeps each render's data in an AsyncLocalStorage (#430: a render may pause at an await);
  // this module stays free of Node APIs (it also runs in the docs playground), so it only reads it.
  const scope = globalThis as { __clLoaded?: Map<string, object>; __clLoadedStore?: { getStore(): Map<string, object> | undefined } }
  return (scope.__clLoadedStore?.getStore() ?? scope.__clLoaded)?.get(key) ?? {}
}

/**
 * Render with component loaders' results available to `loaded()`. Rendering is synchronous, so one render's data never
 * reaches another's; the previous data is restored afterwards, even when the render throws. @internal
 */
export function withLoaded<T>(data: Map<string, object>, render: () => T): T {
  const scope = globalThis as { __clLoaded?: Map<string, object> }
  const outer = scope.__clLoaded
  scope.__clLoaded = data
  try {
    return render()
  } finally {
    scope.__clLoaded = outer
  }
}

/**
 * #1717: the copy `shared(x)` renders from on the server (x.initial), so a render can't change what the next request
 * sees: objects, arrays, Maps and Sets rebuilt, functions kept, other values structuredClone'd; shared memory or a value
 * it refuses throws. @internal ponytail: two views of one buffer become two buffers.
 */
export function snapshot<T>(v: T, seen = new Map<object, unknown>()): T {
  if (typeof v != 'object' || v === null) return v
  if (seen.has(v)) return seen.get(v) as T
  const proto = Object.getPrototypeOf(v)
  if (v instanceof Map) {
    const out = new Map()
    seen.set(v, out)
    for (const [k, x] of v) out.set(snapshot(k, seen), snapshot(x, seen))
    return out as T
  }
  if (v instanceof Set) {
    const out = new Set()
    seen.set(v, out)
    for (const x of v) out.add(snapshot(x, seen))
    return out as T
  }
  if (!Array.isArray(v) && proto !== Object.prototype && proto !== null) {
    const memory = ArrayBuffer.isView(v) ? v.buffer : v
    const name = typeof SharedArrayBuffer == 'function' && memory instanceof SharedArrayBuffer ? 'SharedArrayBuffer' : undefined
    let out: unknown
    try { if (name) throw 0; out = structuredClone(v) } catch {
      throw new Error(`[clarusjs] shared(): a ${name ?? (proto?.constructor?.name || 'value')} in the store's starting value can't be copied for a server render (plain objects, arrays, Maps, Sets, functions and what structuredClone copies can)`)
    }
    seen.set(v, out)
    return out as T
  }
  const out: Record<string, unknown> = Array.isArray(v) ? (new Array(v.length) as never) : Object.create(proto)
  seen.set(v, out)
  // defined: an own __proto__ key stays a key
  for (const k of Object.keys(v)) Object.defineProperty(out, k, { value: snapshot((v as Record<string, unknown>)[k], seen), enumerable: true, writable: true, configurable: true })
  return out as T
}

let merger: ((own: string, passed: string) => string) | undefined

/**
 * #825 P6: the app's class merger (`classMerge` in the Vite plugin's options), for the class a parent passes to a
 * component's top-level elements: `(own, passed) => string`, such as tailwind-merge's. The server entry registers it.
 * @internal
 */
export function setClassMerge(fn: ((own: string, passed: string) => string) | undefined): void {
  merger = fn
}

/**
 * A top-level element's class, `full` its own then the passed one: through the merger when there is one and a class
 * was passed, else as written.
 * @internal
 */
export function mergeClass(full: string, passed: string | undefined): string {
  if (!merger || !passed || !full.endsWith(` ${passed}`)) return full
  return merger(full.slice(0, -passed.length - 1), passed)
}

/** #1263: a fill (a function of what its slot passes) with the URL of its browser module. @internal */
export const fillAt = <F>(fn: F, url: string): F => (typeof fn === 'function' ? Object.assign(fn, { u: url }) : fn) // a forwarding fill may be none

/**
 * #1263: the URLs of an island's row templates' fills, by slot name; undefined for none. `held`: rendered in the
 * browser (a client route's ?render module), where the fill has no module to name: the fill itself is held for this
 * page under a `cl-fill:N` name, which the loader takes it back from (runtime/row-fills.ts).
 * @internal
 */
export function rowFills(slots: Record<string, unknown> | undefined, names: string[], held?: 1): Record<string, string> | undefined {
  const out = names.flatMap((n) => {
    const fill = slots?.[n] as { u?: unknown } | undefined, u = fill?.u
    if (typeof u === 'string') return [[n, u]]
    if (held && typeof fill === 'function') {
      // fills held by this page for the islands it rendered in the browser, until each island loads them: shared with
      // the loader through globalThis (a browser module never imports this file), made here so a module without row
      // templates carries none of it
      const h = ((globalThis as { __clFills?: Map<string, unknown> & { n: number } }).__clFills ??= Object.assign(new Map(), { n: 0 }))
      const k = `cl-fill:${h.n++}`
      h.set(k, fill)
      return [[n, k]]
    }
    return []
  })
  return out.length ? Object.fromEntries(out) : undefined
}
