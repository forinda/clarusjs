// #258: on the server a resource never fetches: it renders its loading state, or its initial value.
import { expect, test, vi } from 'vitest'

vi.mock('../../src/runtime/env.ts', () => ({ browser: false }))

test('on the server nothing is fetched', async () => {
  const { resource } = await import('../../src/fetch/index.ts')
  const fetcher = vi.fn(() => Promise.resolve(1))
  expect(resource(fetcher)).toMatchObject({ value: undefined, loading: true })
  expect(resource(fetcher, { initial: 7 })).toMatchObject({ value: 7, loading: false })
  expect(fetcher).not.toHaveBeenCalled()
})

test('review: mutate() is a no-op on the server (a module-level resource must not carry one request\'s value into another)', async () => {
  const { resource } = await import('../../src/fetch/index.ts')
  const r = resource(() => Promise.resolve(1), { initial: 0 })
  r.mutate(5)
  expect(r.value).toBe(0)
})

test('on the server, key and the cache functions do nothing', async () => {
  const { resource, invalidate, setData, prefetch } = await import('../../src/fetch/index.ts')
  const f = vi.fn(() => Promise.resolve(1))
  expect(resource(f, { key: () => ['s'], initial: 2 }).value).toBe(2)
  setData(['s'], 3)
  invalidate(['s'])
  await prefetch(['s'], f)
  expect(f).not.toHaveBeenCalled()
})

test('ready() on the server resolves with initial (nothing is fetched)', async () => {
  const { resource } = await import('../../src/fetch/index.ts')
  expect(await resource(() => Promise.resolve(1), { initial: 3 }).ready()).toBe(3)
})

// #838: a seed (seed(query, params, value) in load(), a loader or <script server>) is in the page the browser starts
// from; the server's HTML shows it too, not the loading state, so the first byte and the attached island agree.
test('#838: on the server, a resource on a key this render seeded shows the seed, not its loading state', async () => {
  const { resource } = await import('../../src/fetch/index.ts')
  const { query, seed } = await import('../../src/fetch/cache.ts')
  const { createHandler } = await import('../../src/server/handler.ts')
  const f = vi.fn(async (id: number) => ({ id, from: 'fetch' }))
  const user = query('server-seed-user', f)
  const show = (r: { value: unknown; loading: boolean }) => `<b>${JSON.stringify(r.value ?? null)} ${r.loading}</b>`
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => { seed(user, 7, { id: 7, from: 'page' }); return `<main>${show(user.resource(() => 7))}${show(user.resource(() => 8))}${show(resource(async () => ({ id: 0, from: 'fetch' }), { key: () => ['server-seed-user', 7] }))}</main>` } }),
    '/src/pages/other.tscl': async () => ({ render: () => `<main>${show(user.resource(() => 7))}</main>` }),
  }, { modes: { '/': 'server', '/other': 'server' } })
  const html = await h.fetch(new Request('https://x.test/')).then((r) => r.text())
  // the seeded key, by query or by the same key written out; another key still loads
  expect(html).toContain('<main><b>{"id":7,"from":"page"} false</b><b>null true</b><b>{"id":7,"from":"page"} false</b></main>')
  // another request seeded nothing: its own render loads
  expect(await h.fetch(new Request('https://x.test/other')).then((r) => r.text())).toContain('<b>null true</b>')
  expect(f).not.toHaveBeenCalled()
})

// #838 review: the seed is the request's own. A resource made while answering one request (a module first imported
// then) lives on: the next request shows its own seed, or none, never the first one's.
test('#838 review: a resource made during one request shows the next request its own seed, never the first one\'s', async () => {
  const { query, seed } = await import('../../src/fetch/cache.ts')
  const { createHandler } = await import('../../src/server/handler.ts')
  const profile = query('server-seed-profile', async (id: number) => ({ id, name: 'fetched' }))
  let kept: { value: unknown; loading: boolean; ready(): Promise<unknown> } | undefined
  const show = async () => `<b>${JSON.stringify(kept!.value ?? null)} ${kept!.loading} ${JSON.stringify((await kept!.ready()) ?? null)}</b>`
  const h = createHandler({
    '/src/pages/ada.tscl': async () => ({ render: async () => { seed(profile, 1, { id: 1, name: 'Ada' }); kept ??= profile.resource(() => 1); return `<main>${await show()}</main>` } }),
    '/src/pages/bo.tscl': async () => ({ render: async () => { seed(profile, 1, { id: 1, name: 'Bo' }); return `<main>${await show()}</main>` } }),
    '/src/pages/none.tscl': async () => ({ render: async () => `<main>${await show()}</main>` }),
  }, { modes: { '/ada': 'server', '/bo': 'server', '/none': 'server' } })
  const page = (path: string) => h.fetch(new Request(`https://x.test${path}`)).then((r) => r.text())
  expect(await page('/ada')).toContain('<b>{"id":1,"name":"Ada"} false {"id":1,"name":"Ada"}</b>')
  expect(await page('/none')).toContain('<b>null true null</b>')
  expect(await page('/bo')).toContain('<b>{"id":1,"name":"Bo"} false {"id":1,"name":"Bo"}</b>')
})

// #1878 review: a seed is an answer whatever it holds (null and undefined too), the first seed of a key is the one both
// the server and the browser use, and many seeded keys are each found without hashing every seed again.
test('#1878 review: null and undefined seeds are answers; the first of a repeated key wins; many keys stay fast', async () => {
  const { query, seed } = await import('../../src/fetch/cache.ts')
  const { createHandler } = await import('../../src/server/handler.ts')
  const q = query('server-seed-kinds', async (id: number) => `fetched ${id}`)
  const show = async (r: { value: unknown; loading: boolean; ready(): Promise<unknown> }) => `<b>${String(r.value)} ${r.loading} ${String(await r.ready())}</b>`
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({
      render: async () => {
        seed(q, 1, null as never); seed(q, 2, undefined as never); seed(q, 3, 'first'); seed(q, 3, 'last')
        return `<main>${await show(q.resource(() => 1))}${await show(q.resource(() => 2))}${await show(q.resource(() => 3))}</main>`
      },
    }),
    '/src/pages/many.tscl': async () => ({
      render: () => {
        for (let i = 0; i < 2000; i++) seed(q, 1000 + i, `v${i}`)
        const t = performance.now()
        let found = 0
        for (let i = 0; i < 2000; i++) { const r = q.resource(() => 1000 + i); if (!r.loading && r.value === `v${i}`) found++ }
        return `<main>${found} ${performance.now() - t < 2000}</main>` // a hang-sized bound: a scan of every seed per read took seconds
      },
    }),
  }, { modes: { '/': 'server', '/many': 'server' } })
  expect(await h.fetch(new Request('https://x.test/')).then((r) => r.text())).toContain('<main><b>null false null</b><b>undefined false undefined</b><b>first false first</b></main>')
  expect(await h.fetch(new Request('https://x.test/many')).then((r) => r.text())).toContain('<main>2000 true</main>')
})
