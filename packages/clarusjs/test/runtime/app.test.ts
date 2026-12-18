// The browser app (experimental): values plugins provide to the browser, each made on first read and kept.
import { expect, expectTypeOf, test } from 'vitest'
import { fillApp, type BrowserMakers } from '../../src/runtime/app.ts'

test('fillApp: each value is made on first read, once, with the env', () => {
  const app: Record<string, unknown> = {}
  let made = 0
  fillApp(app, [['clarusjs-fb', { fb: ({ env }) => ({ key: env.VITE_FB, n: ++made }) }]], { VITE_FB: 'k' })
  expect(made).toBe(0)
  expect(app.fb).toEqual({ key: 'k', n: 1 })
  expect(app.fb).toBe(app.fb)
  expect(made).toBe(1)
})

test('fillApp: two plugins providing one key is an error naming both', () => {
  expect(() => fillApp({}, [['clarusjs-a', { x: () => 1 }], ['clarusjs-b', { x: () => 2 }]], {}))
    .toThrow('clarusjs: clarusjs-a and clarusjs-b both provide app.x')
})

test('review: a browser maker that throws names its plugin and key, and is made again on the next read', () => {
  const app: Record<string, unknown> = {}
  let tries = 0
  fillApp(app, [['clarusjs-fb', { fb: () => { if (++tries === 1) throw new Error('offline'); return 'ok' } }]], {})
  expect(() => app.fb).toThrow('clarusjs-fb: app.fb: offline')
  expect(app.fb).toBe('ok')
})

test("review: a key named like an Object.prototype member isn't a false clash", () => {
  const app: Record<string, unknown> = {}
  fillApp(app, [['clarusjs-a', { constructor: () => 1 }]], {})
  expect(app.constructor).toBe(1)
})

test('review: a maker whose promise rejects names its plugin and key, and is made again on the next read', async () => {
  const target: Record<string, unknown> = {}
  let calls = 0
  fillApp(target, [['clarusjs-x', { client: () => (++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve('ok')) }]], {})
  await expect(target.client).rejects.toThrow('clarusjs-x: app.client: offline')
  await expect(target.client).resolves.toBe('ok')
  expect(target.client).toBe(target.client) // a fulfilled promise is kept
  expect(calls).toBe(2)
})

test("BrowserMakers: Vite's built-ins are typed as Vite has them (DEV, PROD and SSR are booleans)", () => {
  const makers = { mode: ({ env }) => ({ dev: env.DEV === true, mode: env.MODE, key: env.VITE_KEY }) } satisfies BrowserMakers
  expectTypeOf(makers.mode).returns.toEqualTypeOf<{ dev: boolean; mode: string; key: string | boolean }>()
})
