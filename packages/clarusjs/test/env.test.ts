// clarusjs/env (experimental): clarusjs's own validators and env contracts, typed by inference, extendable.
import { afterEach, expect, expectTypeOf, test } from 'vitest'
import { envTable, defineEnv, parseEnv, v, type EnvContract, type Validator } from '../src/env.ts'

const set: string[] = []
const put = (vars: Record<string, string>) => { for (const [k, x] of Object.entries(vars)) { process.env[k] = x; set.push(k) } }
afterEach(() => { for (const k of set.splice(0)) delete process.env[k] })

test('validators parse strings into typed values, with defaults and optionals', () => {
  put({ T_URL: 'https://db.test', T_N: '7', T_B: 'true', T_MODE: 'b' })
  const env = defineEnv({ server: {
    T_URL: v.url(), T_N: v.number(), T_B: v.boolean(), T_MODE: v.oneOf(['a', 'b']),
    T_POOL: v.number().default(5), T_DEBUG: v.boolean().optional(), T_REQ: true,
  }, name: 'app' })
  put({ T_REQ: 'x' })
  expect(env.server).toEqual({ T_URL: 'https://db.test', T_N: 7, T_B: true, T_MODE: 'b', T_POOL: 5, T_DEBUG: undefined, T_REQ: 'x' })
  expectTypeOf(env.server.T_N).toEqualTypeOf<number>()
  expectTypeOf(env.server.T_MODE).toEqualTypeOf<'a' | 'b'>()
  expectTypeOf(env.server.T_DEBUG).toEqualTypeOf<boolean | undefined>()
  expectTypeOf(env.server.T_REQ).toEqualTypeOf<string>()
})

test('a bad or missing value: every problem, each with its variable and owner', () => {
  put({ T_N: 'seven', T_URL: 'not a url' })
  const env = defineEnv({ server: { T_N: v.number(), T_URL: v.url(), T_GONE: v.string() }, name: 'clarusjs-db' })
  expect(() => env.server).toThrow("clarusjs: env: T_N (clarusjs-db): not a number; T_URL (clarusjs-db): not a URL; T_GONE (clarusjs-db): missing")
})

test('custom(): your own validator; throwing rejects it, described by its fixed description', () => {
  put({ T_LIST: 'a,b' })
  const list = v.custom((raw) => { if (!raw.includes(',')) throw new Error(`no comma in ${raw}`); return raw.split(',') }, 'needs a comma')
  expect(defineEnv({ server: { T_LIST: list } }).server.T_LIST).toEqual(['a', 'b'])
  expectTypeOf(defineEnv({ server: { T_LIST: list } }).server.T_LIST).toEqualTypeOf<string[]>()
  put({ T_LIST: 'a' })
  expect(() => parseEnv({ T_LIST: list }, 'p', process.env)).toThrow("T_LIST (p): needs a comma")
})

test('extends: a contract builds on others, types included; one key with two validators names both owners', () => {
  put({ T_DB: 'https://db.test', T_KEY: 'k' })
  const db = defineEnv({ server: { T_DB: v.url() }, name: 'clarusjs-db' })
  const app = defineEnv({ extends: [db], server: { T_KEY: v.string() }, name: 'app' })
  expect(app.server).toEqual({ T_DB: 'https://db.test', T_KEY: 'k' })
  expectTypeOf(app.server.T_DB).toEqualTypeOf<string>()
  expect(() => defineEnv({ extends: [db], server: { T_DB: v.string() }, name: 'app' })).toThrow('clarusjs: env: T_DB is declared by clarusjs-db and app with different validators')
  expect(() => defineEnv({ extends: [db], server: { T_DB: true }, name: 'app' })).not.toThrow() // true agrees with any
})

test('an app redeclaring a key of a contract it extends is still a clash, unnamed contracts included', () => {
  expect(() => defineEnv({ extends: [defineEnv({ server: { T_X: v.number() } })], server: { T_X: v.string() } })).toThrow('different validators')
})

test('two copies of one contract (its module loaded twice: by package name and by path) are one declaration', () => {
  put({ T_DB: 'https://db.test' })
  const copy = () => defineEnv({ server: { T_DB: v.url() }, name: 'clarusjs-db' }) // a validator object per copy
  const table = envTable([['app', defineEnv({ extends: [copy()] })], ['clarusjs-db', copy()]])
  expect(table.owners.server).toEqual({ T_DB: 'clarusjs-db' })
})

test('any Standard Schema works in a contract slot', () => {
  put({ T_S: 'x' })
  const upper = { '~standard': { version: 1 as const, vendor: 'test', validate: (x: unknown) => ({ value: String(x).toUpperCase() }), types: undefined as unknown as { input: unknown; output: string } } }
  expect(defineEnv({ server: { T_S: upper } }).server.T_S).toBe('X')
})

test('browser values: parsed from the given source; a name without the prefix is an error', () => {
  const env = defineEnv({ browser: { VITE_NAME: v.string(), VITE_N: v.number() } })
  expect(parseEnv(env.contract.browser, 'app', { VITE_NAME: 'site', VITE_N: '2' })).toEqual({ VITE_NAME: 'site', VITE_N: 2 })
  expect(() => defineEnv({ browser: { NAME: v.string() }, name: 'app' })).toThrow("clarusjs: env: browser variable NAME (app) doesn't start with VITE_")
})

test("security: a rejected value never appears in the error (a secret in the wrong variable stays out of logs)", () => {
  put({ T_N: 'sk_live_secret', T_B: 'sk_live_secret', T_M: 'sk_live_secret' })
  const env = defineEnv({ server: { T_N: v.number(), T_B: v.boolean(), T_M: v.oneOf(['a', 'b']) } })
  expect(() => env.server).toThrow(/not a number; T_B \(app\): not a boolean \(true, false, 1, 0\); T_M \(app\): not one of a, b$/)
  expect(() => env.server).not.toThrow(/sk_live/)
})

test('review: extends takes a plain array too; a true entry beside a schema types as the schema', () => {
  put({ T_DB: 'https://db.test', T_P: '3' })
  const list: EnvContract<{ T_DB: Validator<string> }, {}>[] = [defineEnv({ server: { T_DB: v.url() } })]
  const app = defineEnv({ extends: list })
  expectTypeOf(app.server.T_DB).toEqualTypeOf<string>()
  const base = defineEnv({ server: { T_P: v.number() } })
  const both = defineEnv({ extends: [base], server: { T_P: true } })
  expect(both.server.T_P).toBe(3)
  expectTypeOf(both.server.T_P).toEqualTypeOf<number>()
})

test("security: another library's issue message isn't shown (it may quote the value)", () => {
  put({ T_S: 'sk_live_secret' })
  const leaky = { '~standard': { version: 1 as const, vendor: 'leaky', validate: (x: unknown) => ({ issues: [{ message: `received "${x}"` }] }) } }
  expect(() => defineEnv({ server: { T_S: leaky } }).server).toThrow('clarusjs: env: T_S (app): invalid (a leaky schema)')
})

test('review: parse problems keep what parsed (dev hands makers those)', () => {
  try { parseEnv({ A: v.number().default(5), B: v.number() }, 'app', { B: 'x' }); expect.unreachable() } catch (e) {
    expect((e as { values?: unknown }).values).toEqual({ A: 5 })
  }
})

test("security: the values that parsed aren't printed with the error (Node prints an error's own enumerable keys)", async () => {
  const { inspect } = await import('node:util')
  try { parseEnv({ A: v.string(), B: v.number() }, 'app', { A: 'sk_live_secret', B: 'x' }); expect.unreachable() } catch (e) {
    expect(inspect(e)).not.toContain('sk_live')
    expect(Object.keys(e as object)).not.toContain('values')
  }
})

test('review: a custom() or third-party error never reaches a message; custom() takes a fixed description', () => {
  const quoting = defineEnv({ server: { A: v.custom((raw) => { throw new Error('not one of ' + raw) }) } })
  const json = defineEnv({ server: { B: v.custom(JSON.parse, 'not JSON') } })
  const throwing = defineEnv({ server: { C: { '~standard': { version: 1, vendor: 'zod', validate: () => { throw new SyntaxError('Unexpected token in sk_live_x') } } } } })
  process.env.A = 'sk_live_a'; process.env.B = 'sk_live_b'; process.env.C = 'sk_live_x'
  try {
    expect(() => quoting.server).toThrow('clarusjs: env: A (app): invalid')
    expect(() => json.server).toThrow('clarusjs: env: B (app): not JSON')
    expect(() => throwing.server).toThrow('clarusjs: env: C (app): invalid (a zod schema)')
    for (const c of [quoting, json, throwing]) { try { void c.server } catch (e) { expect(String((e as Error).message)).not.toContain('sk_live') } }
  } finally { delete process.env.A; delete process.env.B; delete process.env.C }
})

test("review: a server and a browser variable of one name keep their own owners", () => {
  const plugin = defineEnv({ name: 'clarusjs-x', server: { VITE_N: v.number() } })
  const app = defineEnv({ extends: [plugin], browser: { VITE_N: v.string() } })
  process.env.VITE_N = 'many'
  try { expect(() => app.server).toThrow('clarusjs: env: VITE_N (clarusjs-x): not a number') } finally { delete process.env.VITE_N }
})
