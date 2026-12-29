// #836 P4: a store persisted in a cookie renders, on the server, the value in that request's cookie: no flash of the
// initial value before the browser restores it. Each request its own; a cookie persist() didn't write is ignored.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { persist } from '../../src/runtime/persist.ts'
import { state } from '../../src/runtime/signals.ts'

const theme = persist(state('light'), 'theme', { storage: 'cookie', version: 2 })
const local = persist(state('light'), 'local-theme') // localStorage: the server can't see it
const site = createHandler({
  '/src/pages/index.tscl': async () => ({ render: () => `<i>${theme.get()} ${local.get()}</i>` }),
}, { modes: { '/': 'server' } })
const page = async (cookie?: string) =>
  (await site.fetch(new Request('https://x.test/', { headers: cookie ? { cookie } : {} }))).text()
const c = (v: unknown, version = 2) => `theme=${encodeURIComponent(JSON.stringify([version, v]))}`

test("the request's cookie is the value rendered, request by request", async () => {
  const [dark, none, sepia] = await Promise.all([page(`a=1; ${c('dark')}; b=2`), page(), page(c('sepia'))])
  expect(dark).toContain('<i>dark light</i>')
  expect(none).toContain('<i>light light</i>')
  expect(sepia).toContain('<i>sepia light</i>')
})

test('a cookie of another version, not JSON, or not what persist() writes, renders the initial value', async () => {
  expect(await page(c('dark', 1))).toContain('<i>light light</i>')
  expect(await page('theme=%7Bnope')).toContain('<i>light light</i>')
  expect(await page('theme=%E0%A4%A')).toContain('<i>light light</i>')
  expect(await page(`theme=${encodeURIComponent('"dark"')}`)).toContain('<i>light light</i>')
})

test('a cookie value is data: a __proto__ key stays a key', async () => {
  const obj = persist(state<Record<string, unknown>>({}), 'obj', { storage: 'cookie' })
  const s = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => `<i>${String((obj.get() as { polluted?: unknown }).polluted)} ${Object.getPrototypeOf(obj.get()) === Object.prototype}</i>` }) }, { modes: { '/': 'server' } })
  const r = await s.fetch(new Request('https://x.test/', { headers: { cookie: `obj=${encodeURIComponent('[0,{"__proto__":{"polluted":1}}]')}` } }))
  expect(await r.text()).toContain('<i>undefined true</i>')
})

test('shared(store) in an island renders the cookie value too: the browser restores the same before it attaches', async () => {
  const s = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => `<i>${theme.initial}</i>` }) }, { modes: { '/': 'server' } })
  const r = (cookie?: string) => s.fetch(new Request('https://x.test/', { headers: cookie ? { cookie } : {} })).then((x) => x.text())
  expect(await r(c('dark'))).toContain('<i>dark</i>')
  expect(await r()).toContain('<i>light</i>')
  expect(theme.initial).toBe('light') // outside a request: the store's own
})

test("#1903: persist(from(store, { get, set })) in a cookie renders the request's cookie value", async () => {
  const { from } = await import('../../src/runtime/interop.ts')
  let v = 'light'
  const store = { subscribe: () => () => {} }
  const mode = persist(from(store, { get: () => v, set: (x: string) => { v = x } }), 'mode', { storage: 'cookie' })
  const s = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => `<i>${mode.get()}</i>` }) }, { modes: { '/': 'server' } })
  const r = await s.fetch(new Request('https://x.test/', { headers: { cookie: `mode=${encodeURIComponent('[0,"dark"]')}` } }))
  expect(await r.text()).toContain('<i>dark</i>')
})
