// clarusjs/env: environment variables as a typed contract. clarusjs's own validators (so a plugin never
// brings a schema library into the app), any Standard Schema beside them, and contracts that extend others: the types
// come from inference, the checks run at build, in dev and at server start (the plugin wires those).

type Issues = { issues: readonly { message: string }[]; value?: undefined }
type Result<O> = { value: O; issues?: undefined } | Issues

/**
 * A Standard Schema (https://standardschema.dev): clarusjs's validators are, and zod, Valibot or ArkType ones work
 * in a contract too, if they validate synchronously.
 * @stability stable
 * @see https://clarusjs.com/reference/env
 */
export type EnvSchema<O = unknown> = { readonly '~standard': { readonly version: 1; readonly vendor: string; readonly validate: (value: unknown) => Result<O> | Promise<Result<O>>; readonly types?: { readonly input: unknown; readonly output: O } | undefined } }
/**
 * A contract's entry: a schema, or `true` for a required string.
 * @stability stable
 * @see https://clarusjs.com/reference/env
 */
export type EnvEntry = EnvSchema | true
type Out<E> = E extends EnvSchema<infer O> ? O : E extends true ? string : never
/**
 * The parsed values of a contract's entries.
 * @stability stable
 * @see https://clarusjs.com/reference/env
 */
export type EnvValues<T> = { readonly [K in keyof T]: Out<T[K]> }

/**
 * One of clarusjs's validators: a Standard Schema that parses a variable's string, with `.optional()` and
 * `.default()`.
 * @stability stable
 * @see https://clarusjs.com/reference/env#validators
 */
export interface Validator<O> extends EnvSchema<O> {
  /** Unset (or empty) is fine: the value is `undefined`. */
  optional(): Validator<O | undefined>
  /** Unset (or empty): this value. */
  default(value: O): Validator<O>
}

// Only messages clarusjs wrote are shown: a thrown error's own message (JSON.parse's, a custom() one) may quote the
// value, a secret in the wrong variable. A validator's rejection is `fail()`'s, or its fixed description.
class Shown extends Error {}
const fail = (message: string): never => { throw new Shown(message) }

function validator<O>(parse: (raw: string) => O, described = 'invalid', fallback?: { value: unknown }): Validator<O> {
  return {
    '~standard': { version: 1, vendor: 'clarusjs', validate(raw: unknown): Result<O> {
      if (raw === undefined || raw === '') return fallback ? { value: fallback.value as O } : { issues: [{ message: 'missing' }] }
      try { return { value: parse(String(raw)) } } catch (e) { return { issues: [{ message: e instanceof Shown ? e.message : described }] } }
    } },
    optional: () => validator(parse, described, { value: undefined }) as Validator<O | undefined>,
    default: (value) => validator(parse, described, { value }),
  }
}

/**
 * clarusjs's validators, each parsing a variable's string. `custom()` is the extension point: parse the string,
 * throw to reject it; the error reads `invalid`, or the fixed description you pass (what the value should be). A
 * thrown error's own message is never shown: it may quote the value, a secret in the wrong place.
 * @stability stable
 * @see https://clarusjs.com/reference/env#validators
 * @example
 * defineEnv({ server: { DATABASE_URL: v.url(), POOL_SIZE: v.number().default(5), FLAGS: v.custom(JSON.parse, 'not JSON') } })
 */
export const v = {
  string: (): Validator<string> => validator((raw) => raw),
  number: (): Validator<number> => validator((raw) => { const n = Number(raw); return raw.trim() && Number.isFinite(n) ? n : fail('not a number') }),
  boolean: (): Validator<boolean> => validator((raw) => (/^(true|1)$/i.test(raw) ? true : /^(false|0)$/i.test(raw) ? false : fail('not a boolean (true, false, 1, 0)'))),
  url: (): Validator<string> => validator((raw) => (URL.canParse(raw) ? raw : fail('not a URL'))),
  oneOf: <const T extends readonly string[]>(list: T): Validator<T[number]> => validator((raw) => (list.includes(raw) ? raw : fail(`not one of ${list.join(', ')}`))),
  custom: <O>(parse: (raw: string) => O, description?: string): Validator<O> => validator(parse, description),
}

/**
 * A contract made by `defineEnv()`: its parsed values (`server` on first read; `browser`), and what it declares.
 * @stability stable
 * @see https://clarusjs.com/reference/env#defineenv
 */
export interface EnvContract<S = {}, B = {}> {
  /** Parsed server variables, on first read (then kept). Reading them in the browser is an error. */
  readonly server: EnvValues<S>
  /** Parsed browser variables (the build's `import.meta.env`). */
  readonly browser: EnvValues<B>
  /** What it declares, extended contracts included, and who declared each. @internal */
  readonly contract: { server: Record<string, EnvEntry>; browser: Record<string, EnvEntry>; owners: { server: Record<string, string>; browser: Record<string, string> } }
}
type Side<C, P extends 'S' | 'B'> = C extends EnvContract<infer S, infer B> ? (P extends 'S' ? S : B) : {}
type Merge<L extends readonly EnvContract<any, any>[], P extends 'S' | 'B'> = L extends readonly [infer H, ...infer R extends readonly EnvContract<any, any>[]]
  ? Side<H, P> & Merge<R, P> : L extends readonly (infer C)[] ? ([C] extends [never] ? {} : Side<C, P>) : {}

const PREFIX = 'VITE_'

/** @internal Every entry parsed from `source`; all problems in one error, each with its variable and owner. */
export function parseEnv(entries: Record<string, EnvEntry>, owners: string | Record<string, string>, source: Record<string, string | undefined>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const problems: string[] = []
  for (const [key, entry] of Object.entries(entries)) {
    const owner = typeof owners === 'string' ? owners : owners[key] ?? 'app'
    const schema = entry === true ? v.string() : entry
    let r: ReturnType<EnvSchema<unknown>['~standard']['validate']>
    try { r = schema['~standard'].validate(source[key]) } catch { r = { issues: [{ message: '' }] } } // a throw: shown as invalid below
    if (r instanceof Promise) { problems.push(`${key} (${owner}): its validator is async; env needs a synchronous one`); continue }
    // Another library's message may quote the value (a secret in the wrong variable): only clarusjs's are shown.
    if (r.issues) problems.push(`${key} (${owner}): ${schema['~standard'].vendor === 'clarusjs' && r.issues.every((i) => i.message) ? r.issues.map((i) => i.message).join(', ') : `invalid (a ${schema['~standard'].vendor} schema)`}`)
    else out[key] = r.value
  }
  // What parsed rides along for dev (handler.ts), not enumerable: Node prints an error's own enumerable keys, secrets included.
  if (problems.length) throw Object.defineProperty(new Error(`clarusjs: env: ${problems.join('; ')}`), 'values', { value: out })
  return out
}

/**
 * An env contract: the variables `server` and `browser` code needs, each a validator (`v`), any Standard Schema or
 * `true` (a required string); `extends` takes other contracts (a plugin's) in, types included. Its `server` and
 * `browser` are the parsed values, typed. Register it with `clarusjs({ env: './src/env.ts' })` (a plugin:
 * `ctx.env(module)`) to have it checked at build, in dev and when the server starts.
 * @stability stable
 * @see https://clarusjs.com/reference/env#defineenv
 * @example
 * import db from 'clarusjs-db/env'
 * export const env = defineEnv({ extends: [db], server: { STRIPE_KEY: v.string() }, browser: { VITE_SITE: v.string() } })
 * env.server.POOL_SIZE // number, from the plugin's contract
 */
export function defineEnv<const S extends Record<string, EnvEntry> = {}, const B extends Record<string, EnvEntry> = {}, const L extends readonly EnvContract<any, any>[] = []>(
  definition: { name?: string; extends?: L; server?: S; browser?: B },
): EnvContract<Merge<L, 'S'> & S, Merge<L, 'B'> & B> {
  return build(definition, false) as never
}

// copies: the registered contracts (envTable), where one owner's key met twice is one module loaded twice (by package
// name and by path), not a clash. ponytail: two versions of one plugin meet the same way and the first wins; compare
// validators by source when that bites.
function build(definition: { name?: string; extends?: readonly EnvContract<any, any>[]; server?: Record<string, EnvEntry>; browser?: Record<string, EnvEntry> }, copies: boolean): EnvContract<any, any> {
  const name = definition.name ?? 'app'
  const contract: EnvContract['contract'] = { server: {}, browser: {}, owners: { server: {}, browser: {} } }
  const add = (side: 'server' | 'browser', entries: Record<string, EnvEntry> = {}, owners: string | Record<string, string>) => {
    for (const [key, entry] of Object.entries(entries)) {
      const owner = typeof owners === 'string' ? owners : owners[key]!
      if (side === 'browser' && !key.startsWith(PREFIX)) throw new Error(`clarusjs: env: browser variable ${key} (${owner}) doesn't start with ${PREFIX}`)
      const had = contract[side][key]
      if (had !== undefined && had !== entry && had !== true && entry !== true && !(copies && contract.owners[side][key] === owner)) throw new Error(`clarusjs: env: ${key} is declared by ${contract.owners[side][key]} and ${owner} with different validators`)
      if (had === undefined || had === true) { contract[side][key] = entry; contract.owners[side][key] = owner }
    }
  }
  for (const c of definition.extends ?? []) { add('server', c.contract.server, c.contract.owners.server); add('browser', c.contract.browser, c.contract.owners.browser) }
  add('server', definition.server, name)
  add('browser', definition.browser, name)
  let server: Record<string, unknown> | undefined
  let seen: string | undefined // the raw values server was parsed from
  const g = globalThis as { window?: unknown; process?: { env: Record<string, string | undefined> } }
  return {
    contract,
    get server() {
      if (g.window !== undefined && typeof document !== 'undefined' && !g.process) throw new Error('clarusjs: env.server is server-only: read it in load(), an endpoint or server code')
      // Parsed again when a variable it names changed (#2201: vi.stubEnv() in a later test); else the same object
      const source = g.process?.env ?? {}
      const now = JSON.stringify(Object.keys(contract.server).map((k) => source[k] ?? null))
      if (now !== seen) { server = parseEnv(contract.server, contract.owners.server, source); seen = now }
      return server as never
    },
    get browser() {
      return parseEnv(contract.browser, contract.owners.browser, (import.meta as { env?: Record<string, string> }).env ?? g.process?.env ?? {}) as never
    },
  }
}

/** @internal Registered contracts (the app's, then each plugin's) as one table; entries owned by 'app' in a plugin's contract are the plugin's. */
export function envTable(list: [owner: string, contract: EnvContract<any, any>][]): EnvContract['contract'] {
  const mine = (owner: string, o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x === 'app' ? owner : x]))
  return build({ extends: list.map(([owner, c]) => ({ contract: { ...c.contract, owners: { server: mine(owner, c.contract.owners.server), browser: mine(owner, c.contract.owners.browser) } } }) as EnvContract<any, any>) }, true).contract
}
/**
 * @internal The names the contracts declare, each side, and whether each is required (#2172): what .clarusjs/env.d.ts
 * types. Required when unset fails it: `true`, or a schema that rejects `undefined`; one with `.optional()` or
 * `.default()` may be unset in process.env (a default is the parsed value's, never written back). Undefined when the
 * contracts clash (the checks report that).
 */
export function envDeclared(list: [owner: string, contract: EnvContract<any, any>][]): { server: Record<string, boolean>; browser: Record<string, boolean> } | undefined {
  let table: EnvContract['contract']
  try { table = envTable(list) } catch { return undefined }
  // A schema may throw on undefined, or (async) reject: either is required, and a rejection is consumed (#2173 review)
  const required = (entry: EnvEntry) => {
    if (entry === true) return true
    try {
      const r = entry['~standard'].validate(undefined)
      if (r instanceof Promise) { r.catch(() => {}); return true }
      return !!(r as { issues?: unknown }).issues
    } catch { return true }
  }
  const side = (entries: Record<string, EnvEntry>) => Object.fromEntries(Object.entries(entries).map(([k, e]) => [k, required(e)]))
  return { server: side(table.server), browser: side(table.browser) }
}

/** @internal A module's contract: its default export, or `env`. */
export function contractOf(owner: string, module: string, exports: { default?: unknown; env?: unknown }): EnvContract<any, any> {
  const c = (exports.default ?? exports.env) as EnvContract<any, any> | undefined
  if (!c?.contract) throw new Error(`clarusjs: ${owner}: ${module} exports no defineEnv() contract (as its default export or env)`)
  return c
}
