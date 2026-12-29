// A store (a module-level state()) read or written while the server answers a request holds that request's value:
// one visitor's data never renders in another's page, even when requests interleave.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { derived, state } from '../../src/runtime/signals.ts'
import { persist } from '../../src/runtime/persist.ts'

const user = state<string | null>(null)
const cart = state<string[]>([])
const count = derived(() => cart.get().length)
const tick = () => new Promise((r) => setTimeout(r, 5))

const quiet = async <T>(run: () => Promise<T>) => {
  const log = console.error
  console.error = () => {}
  try { return await run() } finally { console.error = log }
}
const site = createHandler({
  '/src/pages/[who].tscl': async () => ({
    render: async (p: any) => {
      user.set(p.who)
      if (p.who === 'alice') cart.set(['alice-secret'])
      if (p.who === 'mallory') cart.get().push('pushed-secret')
      await tick() // renders pause (#430): another request runs meanwhile
      return `<b>${user.get()} ${cart.get().join(',')} ${count.get()}</b>`
    },
  }),
  '/src/pages/theme.tscl': async () => {
    const { theme } = await import('../fixtures/stores/init-store.ts')
    return { render: () => `<i>${theme.get()}</i>` }
  },
}, { modes: { '/[who]': 'server', '/theme': 'server' } })
const page = async (path: string) => (await site.fetch(new Request(`https://x.test${path}`))).text()

test('a store written while answering one request is not what the next request reads', async () => {
  expect(await page('/alice')).toContain('<b>alice alice-secret 1</b>')
  expect(await page('/bob')).toContain('<b>bob  0</b>')
})

test('requests that interleave each read their own values', async () => {
  const [a, b] = await Promise.all([page('/alice'), page('/bob')])
  expect(a).toContain('<b>alice alice-secret 1</b>')
  expect(b).toContain('<b>bob  0</b>')
})

test('a store value changed in place during a request does not reach the next one', async () => {
  await quiet(() => page('/mallory'))
  expect(await page('/bob')).not.toContain('pushed-secret')
  expect(cart.get()).toEqual([])
})

test('a store module that sets itself when it loads sets it for everyone', async () => {
  expect(await page('/theme')).toContain('<i>dark</i>')
  expect(await page('/theme')).toContain('<i>dark</i>')
})

test('outside a request (module set-up, a timer) a store keeps one value, as in the browser', () => {
  user.set('boot')
  expect(user.get()).toBe('boot')
  user.set(null)
})

// Review: a value frozen at its top keeps nested parts mutable, and a Map or Set can't be frozen: neither leaks.
const settings = state(Object.freeze({ tags: [] as string[] }))
const seen = state(new Map<string, string>())
const ids = state(new Set<string>())
const change = createHandler({
  '/src/pages/[who].tscl': async () => ({
    render: (p: any) => {
      if (p.who === 'eve') { settings.get().tags.push('eve-tag'); seen.get().set('eve', 'secret'); ids.get().add('eve-id') }
      return `<b>${settings.get().tags.join()} ${[...seen.get().values()].join()} ${[...ids.get()].join()}</b>`
    },
  }),
}, { modes: { '/[who]': 'server' } })

test('nested parts of a frozen value, and a Map or Set store, changed in place stay in that request', async () => {
  await quiet(() => change.fetch(new Request('https://x.test/eve')))
  const bob = await (await change.fetch(new Request('https://x.test/bob'))).text()
  expect(bob).not.toMatch(/eve/)
})

// Review: a value holding a class instance beside a Map: the Map is still copied per request.
class Client { name = 'db' }
const mixed = state({ client: new Client(), hits: new Map<string, number>() })
const mixedSite = createHandler({
  '/src/pages/[who].tscl': async () => ({
    render: (p: any) => {
      if (p.who === 'eve') mixed.get().hits.set('eve', 1)
      return `<b>${[...mixed.get().hits.keys()].join()} ${mixed.get().client instanceof Client}</b>`
    },
  }),
}, { modes: { '/[who]': 'server' } })

test('a value holding a class instance still gets its Map, Set and plain parts copied per request', async () => {
  expect(await (await mixedSite.fetch(new Request('https://x.test/eve'))).text()).toContain('<b>eve true</b>')
  expect(await (await mixedSite.fetch(new Request('https://x.test/bob'))).text()).toContain('<b> true</b>')
})

// Review: an own __proto__ key (JSON.parse makes one) is copied as a key, not as the copy's prototype.
const parsed = state(JSON.parse('{"__proto__": {"admin": true}, "name": "x"}'))
const parsedSite = createHandler({
  '/src/pages/[who].tscl': async () => ({ render: () => { const v = parsed.get(); return `<b>${v.admin} ${Object.getPrototypeOf(v) === Object.prototype} ${Object.hasOwn(v, '__proto__')}</b>` } }),
}, { modes: { '/[who]': 'server' } })

test('an own __proto__ key stays a key in the request\'s copy', async () => {
  expect(await (await parsedSite.fetch(new Request('https://x.test/eve'))).text()).toContain('<b>undefined true true</b>')
})

test('state made while answering a request is that request\'s own: read back as the same object, not a copy', async () => {
  const local = createHandler({
    '/src/pages/same.tscl': async () => ({
      render: () => {
        const stats = { visits: 12400 }
        const live = state(stats) // a component's state (a resource's initial value), made during the render
        return `<b>${live.get() === stats ? 'same' : 'copy'}</b>`
      },
    }),
  }, { modes: { '/same': 'server' } })
  expect(await (await local.fetch(new Request('https://x.test/same'))).text()).toContain('<b>same</b>')
})

// #1891: a store made before the request handler loaded (a module src/server.ts imports) is scoped as well.
test('a store made before the request handler set up its scope is kept per request, and a derived over it', () => {
  const g = globalThis as { __clScope?: object; __clStores?: { run<T>(m: Map<object, unknown>, f: () => T): T } }
  const scope = g.__clScope
  g.__clScope = undefined
  let early, upper
  try { early = state('nobody'); upper = derived(() => early!.get().toUpperCase()) } finally { g.__clScope = scope }
  expect(g.__clStores!.run(new Map(), () => (early!.set('alice'), upper!.get()))).toBe('ALICE')
  expect(g.__clStores!.run(new Map(), () => [early!.get(), upper!.get()])).toEqual(['nobody', 'NOBODY'])
})

// #1891 review: a store first made in one request that changes its value in place (a Map's set() even in development,
// where values are frozen) leaves the starting value shared() renders, and persist()'s, to every other request.
test('a store made inside a request and changed there in place keeps its starting value for shared() and persist()', () => {
  const runs = (globalThis as { __clStores?: { run<T>(m: Map<object, unknown>, f: () => T): T } }).__clStores!
  const [plain, kept] = runs.run(new Map(), () => {
    const plain = state(new Map<string, string>())
    const kept = persist(state(new Map<string, string>(), { key: 'prefs' }), 'prefs', { storage: 'cookie' })
    plain.get().set('who', 'first-request-secret')
    kept.get().set('who', 'first-request-secret')
    return [plain, kept]
  })
  runs.run(new Map(), () => {
    expect([...plain.initial]).toEqual([])
    expect([...plain.get()]).toEqual([])
    expect([...kept.initial]).toEqual([])
    expect([...kept.get()]).toEqual([])
  })
})
