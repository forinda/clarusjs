// #97: a page runs every component loader it uses, in parallel, then renders synchronously with the results.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { loaded } from '../../src/runtime/server.ts'

// Stand-ins for compiled components with loaders: each reads its data as a compiled one does.
const stat = (props: Record<string, unknown> = {}) => { const p = { ...loaded('src/components/stat.tscl'), ...props }; return `<b>${p.label}:${p.value}</b>` }
const feed = () => { const p = loaded('src/components/feed.tscl') as { items?: string[] }; return `<ul>${(p.items ?? []).map((i) => `<li>${i}</li>`).join('')}</ul>` }
const page = { render: () => `<main>${stat()}${stat({ label: 'Mine' })}${feed()}</main>` }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const make = (mode: 'static' | 'server' | 'client', loaders: Record<string, (c: any) => unknown>, dev = true) => createHandler(
  { '/src/pages/index.tscl': async () => page },
  {
    modes: { '/': mode },
    dev,
    componentLoaders: { '/': Object.keys(loaders) },
    componentData: Object.fromEntries(Object.entries(loaders).map(([file, load]) => [file, async () => ({ load: load as never })])),
  },
)

test('every component loader runs, in parallel, and each component renders with its own data', async () => {
  // How many loaders run at once: both, if they run side by side (one after the other: never more than 1).
  let running = 0
  let most = 0
  const track = async <T>(value: T) => { most = Math.max(most, ++running); await wait(50); running--; return value }
  const h = make('server', {
    '/src/components/stat.load.ts': () => track({ label: 'Visits', value: 12 }),
    '/src/components/feed.load.ts': () => track({ items: ['a', 'b'] }),
  })
  const html = await (await h.fetch(new Request('https://x.test/'))).text()
  expect(most).toBe(2)
  expect(html).toContain('<main><b>Visits:12</b><b>Mine:12</b><ul><li>a</li><li>b</li></ul></main>') // the parent's label wins
})

test('loaders get the route context; a static page\'s can\'t read cookies (#94)', async () => {
  const seen: string[] = []
  const server = make('server', { '/src/components/stat.load.ts': ({ cookies, locals, params }) => { seen.push(`${cookies.get('a')}|${JSON.stringify(locals)}|${JSON.stringify(params)}`); return { label: 'x', value: 1 } } })
  await server.fetch(new Request('https://x.test/', { headers: { cookie: 'a=1' } }))
  expect(seen).toEqual(['1|{}|{}'])
  const fixed = make('static', { '/src/components/stat.load.ts': ({ cookies }) => ({ label: cookies.get('a'), value: 1 }) })
  await expect(fixed.fetch(new Request('https://x.test/'))).rejects.toThrow(/reads cookies, but static routes are built once/)
})

test('a failing loader fails the page, naming the loader; it must return an object', async () => {
  const failing = make('server', { '/src/components/stat.load.ts': () => { throw new Error('db down') } })
  await expect(failing.fetch(new Request('https://x.test/'))).rejects.toThrow('src/components/stat.load.ts: load() failed: db down')
  const wrong = make('server', { '/src/components/stat.load.ts': () => 'nope' })
  await expect(wrong.fetch(new Request('https://x.test/'))).rejects.toThrow(/stat\.load\.ts: load\(\) must return an object/)
  expect((await make('server', { '/src/components/stat.load.ts': () => { throw new Error('x') } }, false).fetch(new Request('https://x.test/'))).status).toBe(500)
})

// #2145: a layout's or a component's load() that answers (error(), redirect()) is a 500 that says where to answer
test('#2145: a loader that returns a Response names +guard.ts, a layout\'s as a layout', async () => {
  const component = make('server', { '/src/components/stat.load.ts': () => new Response(null, { status: 404 }) })
  await expect(component.fetch(new Request('https://x.test/'))).rejects.toThrow("src/components/stat.load.ts: a component's load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in the page's folder")
  const layout = make('server', { '/src/pages/members/+layout.load.ts': () => new Response(null, { status: 404 }) })
  await expect(layout.fetch(new Request('https://x.test/'))).rejects.toThrow("src/pages/members/+layout.load.ts: a layout's load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in its folder")
})

test('a client route can\'t use component loaders yet: a clear error', async () => {
  const h = make('client', { '/src/components/stat.load.ts': () => ({}) })
  await expect(h.fetch(new Request('https://x.test/'))).rejects.toThrow(/component loaders don't run in client routes/)
})

// #854·6 and ·7: a server route's data can come from its layouts' and components' loaders, not only its page's own
// load(); clarusjs explain (through the build's manifest) says so, and whether any of them reads cookies.
test('#854: hasLoader and readsCookies see a route\'s layout and component loaders, not only its page\'s', async () => {
  const reads = make('server', { '/src/pages/+layout.load.ts': ({ cookies }) => ({ who: cookies.get('who') }) }, false)
  expect(await reads.hasLoader('/')).toBe(true)
  expect(await reads.readsCookies('/')).toBe(true)
  const quiet = make('server', { '/src/components/stat.load.ts': () => ({ label: 'Visits', value: 1 }) }, false)
  expect(await quiet.hasLoader('/')).toBe(true)
  expect(await quiet.readsCookies('/')).toBe(false)
})

test('#854·7: a comment that mentions cookies isn\'t reading them', async () => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const load = function load() { /* no cookies here */ // nor cookies here
    return { link: 'https://example.test/x' } }
  const h = createHandler({ '/src/pages/index.tscl': async () => page }, { modes: { '/': 'server' }, data: { '/src/pages/index.load.ts': async () => ({ load: load as never }) } })
  expect(await h.hasLoader('/')).toBe(true)
  expect(await h.readsCookies('/')).toBe(false)
})
