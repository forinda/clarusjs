// A page's load() and its component and layout loaders start together; load()'s Response or failure still wins.
import { expect, test, vi } from 'vitest'
import { createHandler, redirect } from '../../src/server/handler.ts'
import { loaded } from '../../src/runtime/server.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const page = { render: (p: { title?: string }) => { const s = loaded('src/components/stat.tscl') as { n?: number }; return `<main>${p.title}:${s.n}</main>` } }

const make = (load: () => unknown, stat: () => unknown, dev = true) => createHandler(
  { '/src/pages/index.tscl': async () => page },
  {
    modes: { '/': 'server' },
    dev,
    data: { '/src/pages/index.load.ts': async () => ({ load: load as never }) },
    componentLoaders: { '/': ['/src/components/stat.load.ts'] },
    componentData: { '/src/components/stat.load.ts': async () => ({ load: stat as never }) },
  },
)

test('the page load() and a component loader run side by side', async () => {
  const h = make(async () => { await wait(100); return { title: 'T' } }, async () => { await wait(100); return { n: 1 } })
  const start = performance.now()
  const html = await (await h.fetch(new Request('https://x.test/'))).text()
  expect(performance.now() - start).toBeLessThan(180) // one after the other: 200 ms or more
  expect(html).toContain('<main>T:1</main>')
})

test("load()'s redirect is the answer: the loaders' results, and their failures, are dropped", async () => {
  let ran = false
  const h = make(() => redirect('/login'), async () => { ran = true; await wait(10); throw new Error('db down') })
  const res = await h.fetch(new Request('https://x.test/'))
  expect(res.status).toBe(302)
  expect(res.headers.get('location')).toBe('/login')
  expect(ran).toBe(true)
  await wait(20) // the loader's failure, after the answer, is no unhandled rejection
})

test('load() failing fails the page as before, whatever the loaders do', async () => {
  await expect(make(() => { throw new Error('page down') }, () => { throw new Error('db down') }).fetch(new Request('https://x.test/'))).rejects.toThrow('page down')
  expect((await make(() => { throw new Error('page down') }, () => ({ n: 1 }), false).fetch(new Request('https://x.test/'))).status).toBe(500)
})

test('a component loader failing with load() fine fails the page as before', async () => {
  await expect(make(() => ({ title: 'T' }), () => { throw new Error('db down') }).fetch(new Request('https://x.test/'))).rejects.toThrow('src/components/stat.load.ts: load() failed: db down')
  expect((await make(() => ({ title: 'T' }), () => { throw new Error('db down') }, false).fetch(new Request('https://x.test/'))).status).toBe(500)
})

test("a loader's cookies reach the response only once load() has returned data", async () => {
  const stat = ({ cookies }: any) => { cookies.set('seen', '1'); return { n: cookies.get('seen') } }
  const gated = createHandler(
    { '/src/pages/index.tscl': async () => page },
    { modes: { '/': 'server' }, dev: false, data: { '/src/pages/index.load.ts': async () => ({ load: (() => redirect('/login')) as never }) }, componentLoaders: { '/': ['/src/components/stat.load.ts'] }, componentData: { '/src/components/stat.load.ts': async () => ({ load: stat as never }) } },
  )
  const rejected = await gated.fetch(new Request('https://x.test/'))
  expect(rejected.status).toBe(302)
  expect(rejected.headers.get('set-cookie')).toBeNull()
  const open = make(async () => { await wait(10); return { title: 'T' } }, stat as never, false)
  const res = await open.fetch(new Request('https://x.test/'))
  expect(res.headers.get('set-cookie')).toMatch(/^seen=1; Path=\//)
  expect(await res.text()).toContain('<main>T:1</main>') // the loader reads what it set
})

test('load() answering on a route with loaders warns in dev, once per route; not in production', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const h = make(() => redirect('/login'), () => ({ n: 1 }))
    await h.fetch(new Request('https://x.test/'))
    await h.fetch(new Request('https://x.test/'))
    const said = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('+guard.ts'))
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/src\/pages\/index\.load\.ts.*already ran/)
    warn.mockClear()
    await make(() => redirect('/login'), () => ({ n: 1 }), false).fetch(new Request('https://x.test/'))
    await make(() => { throw new Error('x') }, () => ({ n: 1 }), false).fetch(new Request('https://x.test/'))
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('+guard.ts'))).toHaveLength(0)
    await expect(make(() => { throw new Error('x') }, () => ({ n: 1 })).fetch(new Request('https://x.test/'))).rejects.toThrow('x')
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('+guard.ts'))).toHaveLength(1)
  } finally {
    warn.mockRestore()
  }
})
