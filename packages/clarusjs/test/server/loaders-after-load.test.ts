// A page's load() is a gate: its component and layout loaders start only once it returns data, so an access check
// in load() (a redirect, a failure) keeps them from running at all. Batch 46 tried starting them together and
// reverted it: that let a signed-out request run them.
import { expect, test } from 'vitest'
import { createHandler, redirect } from '../../src/server/handler.ts'
import { loaded } from '../../src/runtime/server.ts'

const page = { render: (p: { title?: string }) => { const s = loaded('src/components/stat.tscl') as { n?: number }; return `<main>${p.title}:${s.n}</main>` } }
const make = (load: () => unknown, stat: () => unknown) => createHandler(
  { '/src/pages/index.tscl': async () => page },
  {
    modes: { '/': 'server' },
    data: { '/src/pages/index.load.ts': async () => ({ load: load as never }) },
    componentLoaders: { '/': ['/src/components/stat.load.ts'] },
    componentData: { '/src/components/stat.load.ts': async () => ({ load: stat as never }) },
  },
)

test("load()'s redirect or failure answers before any component loader runs", async () => {
  let ran = 0
  const stat = () => { ran++; return { n: 1 } }
  const res = await make(() => redirect('/login'), stat).fetch(new Request('https://x.test/'))
  expect([res.status, res.headers.get('location')]).toEqual([302, '/login'])
  expect((await make(() => { throw new Error('denied') }, stat).fetch(new Request('https://x.test/'))).status).toBe(500)
  expect(ran).toBe(0)
})

test('with load() returning data, the component loaders run and render', async () => {
  const html = await (await make(() => ({ title: 'T' }), () => ({ n: 1 })).fetch(new Request('https://x.test/'))).text()
  expect(html).toContain('<main>T:1</main>')
})
