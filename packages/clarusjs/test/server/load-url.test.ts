// #782: load() gets url, the page's URL (as guards do): without /index.frag.html or /__data.json, with the query.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const doc = (body: string) => `<!doctype html><html><head><title>T</title></head><body>${body}</body></html>`

function app(mode: 'server' | 'client' | 'static', seen: string[]) {
  return createHandler(
    { '/src/pages/stores/[slug].tscl': async () => ({ render: () => doc('<h1>Store</h1>') }) },
    {
      fragments: true,
      modes: { '/*': mode },
      data: { '/src/pages/stores/[slug].load.ts': async () => ({ load: ({ url }: { url: URL }) => { seen.push(url.pathname + (mode === 'server' ? url.search : '')); return {} } }) },
    },
  )
}

test('#782: load() gets the page URL, for the page, its fragment and its data', async () => {
  const seen: string[] = []
  await app('server', seen).fetch(new Request('http://x/stores/acme?tab=2'))
  await app('server', seen).fetch(new Request('http://x/stores/acme/index.frag.html?tab=3'))
  await app('client', seen).fetch(new Request('http://x/stores/acme/__data.json?tab=4'))
  // A client route's data is built once too (prerendered): its path, without the query
  expect(seen).toEqual(['/stores/acme?tab=2', '/stores/acme?tab=3', '/stores/acme'])
})

test('#782: a client route\'s data request reaches load() with the page\'s request too (as fragments do, #774)', async () => {
  let path = ''
  const h = createHandler(
    { '/src/pages/stores/[slug].tscl': async () => ({ render: () => doc('<h1>Store</h1>') }) },
    { modes: { '/*': 'client' }, data: { '/src/pages/stores/[slug].load.ts': async () => ({ load: ({ request }: { request: Request }) => { path = new URL(request.url).pathname; return {} } }) } },
  )
  await h.fetch(new Request('http://x/stores/acme/__data.json'))
  expect(path).toBe('/stores/acme')
})

test('#782: a route built once can read its path, but not the query (it is built without one, for everyone)', async () => {
  const seen: string[] = []
  const errors: string[] = []
  const h = createHandler(
    { '/src/pages/stores/[slug].tscl': async () => ({ render: () => doc('<h1>Store</h1>') }) },
    { modes: { '/*': 'static' }, data: { '/src/pages/stores/[slug].load.ts': async () => ({ load: ({ url }: { url: URL }) => { seen.push(url.pathname); url.searchParams.get('tab'); return {} } }) } },
  )
  const log = console.error
  console.error = (m: string) => { errors.push(String(m)) }
  try {
    const res = await h.fetch(new Request('http://x/stores/acme?tab=1'))
    expect(res.status).toBe(500)
  } finally {
    console.error = log
  }
  expect(seen).toEqual(['/stores/acme'])
  expect(errors.join('\n')).toMatch(/\/stores\/\[slug\] reads the query.*'server'/)
})

test('#782: component loaders get url too', async () => {
  let got = ''
  const h = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => doc('<p>x</p>') }) },
    { modes: { '/*': 'server' }, componentLoaders: { '/': ['/src/components/nav.load.ts'] }, componentData: { '/src/components/nav.load.ts': async () => ({ load: ({ url }: { url: URL }) => { got = url.pathname + url.search; return {} } }) } },
  )
  await h.fetch(new Request('http://x/?q=1'))
  expect(got).toBe('/?q=1')
})

test("#1940: a built-once load() sees no query through request.url either, and request.clone() is as guarded", async () => {
  const seen: unknown[] = []
  const h = createHandler(
    { '/src/pages/p.tscl': async () => ({ render: () => doc('<h1>P</h1>') }) },
    {
      dev: true,
      modes: { '/*': 'static' },
      data: { '/src/pages/p.load.ts': async () => ({ load: ({ request }: { request: Request }) => {
        seen.push(new URL(request.url).search)
        try { request.clone().headers.get('cookie'); seen.push('read') } catch (err) { seen.push((err as Error).message.includes("the request's headers")) }
        return {}
      } }) },
    },
  )
  expect((await h.fetch(new Request('http://x/p?tab=2', { headers: { cookie: 'a=1' } }))).status).toBe(200)
  expect(seen).toEqual(['', true])
})
