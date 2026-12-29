// Island props and state go from server HTML to the browser as JSON, with tags for what JSON can't hold.
// Shared by the server (stringify) and the browser (parse).

const TAG = '$cl'
// Warned once (development, server): Vite replaces import.meta.env.SSR and .DEV, so a browser build drops the warning.
let warned = false
type Env = { env?: { DEV?: boolean; SSR?: boolean } }
type Tagged = { [TAG]: string; v?: unknown }
/** #837·2: the path of the last object encode() entered (server only), for toBrowser()'s too-deep error. @internal */
export let deepest = ''

/**
 * JSON plus Date, Map, Set, undefined, NaN, ±Infinity, -0 and BigInt. Objects that themselves have a `$cl` key are
 * wrapped so data is never mistaken for a tag. Functions, symbols, class instances and cycles are rejected with the
 * path to the bad value.
 */
export function stringify(value: unknown): string {
  return JSON.stringify(encode(value, '', new Set()))
}

let refOf: ((value: object) => number | undefined) | undefined
/**
 * #837 P1: stringify(), with a reference, `{"$cl":"r","v":N}`, wherever `ref` names an entry of the page table for a
 * value (the server's page data, server/page-data.ts). @internal
 */
export function encodeWith(value: unknown, ref: (value: object) => number | undefined, path = ''): string {
  // a callback may encode again (refIn's check): the outer one comes back after it
  const outer = refOf
  refOf = ref
  try { return JSON.stringify(encode(value, path, new Set())) } finally { refOf = outer }
}

function encode(value: unknown, path: string, seen: Set<object>): unknown {
  const at = (key: string | number) => (path ? `${path}.${key}` : String(key))
  const fail = (what: string): never => {
    throw new TypeError(`[clarusjs] cannot send ${path || 'the value'} to the browser: ${what}`)
  }
  switch (typeof value) {
    case 'undefined':
      return { [TAG]: 'u' }
    case 'number':
      if (Number.isFinite(value) && !Object.is(value, -0)) return value
      return { [TAG]: 'n', v: Object.is(value, -0) ? '-0' : String(value) }
    case 'bigint':
      return { [TAG]: 'b', v: value.toString() }
    case 'function':
    case 'symbol':
      return fail(`it is a ${typeof value}`)
    case 'object': {
      if (value === null) return null
      // server only (page data): a browser build drops it
      const r = (import.meta as Env).env?.SSR === false ? undefined : refOf?.(value)
      if (r !== undefined) return { [TAG]: 'r', v: r }
      // Server only (#837·2; outside Vite too, where env is undefined): a browser build (SSR false) drops both, so
      // toBrowser() needs no walk of its own. h() output is HTML for server-rendered pages, not data.
      if ((import.meta as Env).env?.SSR !== false) {
        deepest = path
        if ((value as { [k: symbol]: unknown })[Symbol.for('clarusjs.html')] === true) fail("it is h() output (HTML for server-rendered pages); an island's props and a client route's data can only be data")
      }
      if (seen.has(value)) return fail('circular reference')
      seen.add(value)
      try {
        if (Array.isArray(value)) {
          const out: unknown[] = []
          for (let i = 0; i < value.length; i++) out.push(encode(value[i], at(i), seen))
          return out
        }
        if (value instanceof Date) return { [TAG]: 'd', v: Number.isNaN(value.getTime()) ? null : value.toISOString() }
        if (value instanceof Map) return { [TAG]: 'm', v: [...value].map(([k, v], i) => [encode(k, at(`key${i}`), seen), encode(v, at(i), seen)]) }
        if (value instanceof Set) return { [TAG]: 's', v: [...value].map((v, i) => encode(v, at(i), seen)) }
        const proto = Object.getPrototypeOf(value)
        if (proto !== Object.prototype && proto !== null) {
          return fail(`it is a ${proto?.constructor?.name ?? 'class instance'}; only plain objects, arrays, Date, Map and Set can be sent`)
        }
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(value)) {
          // An own __proto__ key (JSON.parse makes them) never reaches the browser, whose parse() drops one too. In a
          // browser build (SSR false, so this goes) assigning it sets out's prototype, which JSON leaves out as well.
          if ((import.meta as Env).env?.SSR && k === '__proto__') {
            if ((import.meta as Env).env?.DEV && !warned) console.warn(`[clarusjs] dropped the __proto__ key of ${path || 'the value'} sent to the browser`)
            warned = true
            continue
          }
          out[k] = encode(v, at(k), seen)
        }
        return TAG in out ? { [TAG]: 'o', v: out } : out
      } finally {
        seen.delete(value)
      }
    }
    default:
      return value // string, boolean
  }
}

let entries: unknown[] = []
/** #837 P1: the page table references read (the page data block's `t`, as JSON: decoded on each use). @internal */
export const table = (t: unknown[]): void => void (entries = t)

/** The inverse of stringify(). @internal */
export function parse(text: string): unknown {
  return decode(JSON.parse(text))
}

/** @internal */
export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode)
  if (value === null || typeof value !== 'object') return value
  if (TAG in value) {
    const { [TAG]: tag, v } = value as Tagged
    switch (tag) {
      case 'u': return undefined
      case 'n': return v === '-0' ? -0 : Number(v)
      case 'b': return BigInt(v as string)
      case 'd': return new Date(v === null ? NaN : (v as string))
      case 'm': return new Map((v as [unknown, unknown][]).map(([k, x]) => [decode(k), decode(x)]))
      case 's': return new Set((v as unknown[]).map(decode))
      case 'o': return decodeObject(v as Record<string, unknown>)
      case 'r': return Number.isInteger(v) ? decode(entries[v as number]) : undefined // a fresh copy for each use; an index only (#1890)
    }
  }
  return decodeObject(value as Record<string, unknown>)
}

function decodeObject(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  // __proto__ is dropped, as stringify() drops it: assigning it would set the object's prototype.
  for (const [k, v] of Object.entries(value)) if (k !== '__proto__') out[k] = decode(v)
  return out
}
