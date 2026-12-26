// #838 P4: seed(query, params, value) in a page render sends the value as that query's cached answer, in the page
// data block's `c`, with the render time `at`.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { query, seed } from '../../src/fetch/cache.ts'
import { parse } from '../../src/runtime/serialize.ts'

const user = query('seed-srv-user', async (id: number): Promise<{ id: number; name?: string; at?: Date }> => ({ id }))
const block = (html: string) => /<script type="application\/json" id="cl-data">([\s\S]*?)<\/script>/.exec(html)?.[1]

test('#838 P4: seeds go into the page data block with the render time; outside a page render seed() does nothing', async () => {
  seed(user, 1, { id: 1, name: 'nobody' }) // no request: nothing
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => { seed(user, 7, { id: 7, name: 'Ada', at: new Date('2026-01-02') }); return '<main></main>' } }),
    '/src/pages/none.tscl': async () => ({ render: () => '<main></main>' }),
  }, { modes: { '/': 'server', '/none': 'server' } })
  const before = Date.now()
  const [html, none] = await Promise.all(['/', '/none'].map(async (p) => (await h.fetch(new Request(`https://x.test${p}`))).text()))
  const data = JSON.parse(block(html!)!) as { c: unknown; at: number }
  expect(parse(JSON.stringify(data.c))).toEqual([[['seed-srv-user', 7], { id: 7, name: 'Ada', at: new Date('2026-01-02') }]])
  expect(data.at).toBeGreaterThanOrEqual(before)
  expect(block(none!)).toBeUndefined()
})

test('#838 P4: private-looking keys in a seed are warned about, as in island props', async () => {
  const { vi } = await import('vitest')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const account = query('seed-srv-account', async (id: number): Promise<{ id: number; apiKey?: string }> => ({ id }))
    const h = createHandler({ '/src/pages/acct.tscl': async () => ({ render: () => { seed(account, 1, { id: 1, apiKey: 'k' }); return '<main></main>' } }) }, { modes: { '/acct': 'server' } })
    await (await h.fetch(new Request('https://x.test/acct'))).text()
    expect(warn.mock.calls.map((c) => String(c[0])).some((m) => m.includes('apiKey looks private'))).toBe(true)
  } finally { warn.mockRestore() }
})

test("#838 P4, #836 P2: a page's load() and its components' loaders can seed and set sent stores too", async () => {
  const { state } = await import('../../src/runtime/signals.ts')
  const who = state<string | null>(null, { key: 'seed-load-who' })
  const h = createHandler({
    '/src/pages/loaded.tscl': async () => ({ render: () => '<main></main>' }),
  }, {
    modes: { '/loaded': 'server' },
    data: { '/src/pages/loaded.load.ts': async () => ({ load: () => { seed(user, 3, { id: 3 }); who.set('Ada'); return {} } }) },
  } as never)
  const html = await (await h.fetch(new Request('https://x.test/loaded'))).text()
  const data = JSON.parse(block(html)!) as { c: unknown; s: unknown }
  expect(parse(JSON.stringify(data.c))).toEqual([[['seed-srv-user', 3], { id: 3 }]])
  expect(data.s).toEqual({ 'seed-load-who': 'Ada' })
})

test("review: a load()'s in-process fetch is its own request: an endpoint's seed() there doesn't reach the outer page", async () => {
  const other = query('seed-inner', async (id: number) => ({ id }))
  const h = createHandler({ '/src/pages/outer.tscl': async () => ({ render: () => '<main></main>' }) }, {
    modes: { '/outer': 'server' },
    data: { '/src/pages/outer.load.ts': async () => ({ load: (async ({ fetch }: any) => { await (await fetch('/api/inner')).text(); seed(user, 9, { id: 9 }); return {} }) as never }) },
    endpoints: { '/src/pages/api/inner.ts': async () => ({ GET: () => { seed(other, 1, { id: 1 }); return new Response('ok') } }) },
  } as never)
  const html = await (await h.fetch(new Request('https://x.test/outer'))).text()
  expect(parse(JSON.stringify((JSON.parse(block(html)!) as { c: unknown }).c))).toEqual([[['seed-srv-user', 9], { id: 9 }]])
})

test('#837 P1: a seed or a sent store holding data an island was given refers to its one copy in the table', async () => {
  const { island } = await import('../../src/runtime/server.ts')
  const { state } = await import('../../src/runtime/signals.ts')
  const { table } = await import('../../src/runtime/serialize.ts')
  const picked = state<unknown>(null, { key: 'seed-ref-picked' })
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `Shared row ${i}` }))
  const h = createHandler({
    '/src/pages/refs.tscl': async () => ({ render: () => { seed(user, 5, { id: 5, rows } as never); picked.set(rows); return island('list', '/l.js', { rows }, '') } }),
  }, { modes: { '/refs': 'server' } })
  const html = await (await h.fetch(new Request('https://x.test/refs'))).text()
  expect(html.split('Shared row 39').length - 1).toBe(1)
  const data = JSON.parse(block(html)!) as { t: unknown[]; c: unknown; s: unknown }
  table(data.t)
  expect(parse(JSON.stringify(data.c))).toEqual([[['seed-srv-user', 5], { id: 5, rows }]])
  expect(parse(JSON.stringify(data.s))).toEqual({ 'seed-ref-picked': rows })
  table([])
})
