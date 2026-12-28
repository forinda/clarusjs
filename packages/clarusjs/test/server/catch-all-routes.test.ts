// #1347: catch-all routes. [...name] as the last segment takes one or more segments, [[...name]] zero or more;
// params.name is the decoded rest joined with '/' ('' for the folder itself).
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const echo = (name: string) => async () => ({ render: (p: Record<string, string> = {}) => `<p>${name} ${JSON.stringify(p)}</p>` })
const text = async (h: ReturnType<typeof createHandler>, path: string, init?: RequestInit) => {
  const res = await h.fetch(new Request(`http://x${path}`, init))
  return res.status === 200 ? (await res.text()).replace(/^.*<body>|<\/body>.*$/g, '') : res.status
}
const modes = { modes: { '/*': 'server' as const } }

test('[...rest] takes one or more segments, decoded and joined with /', async () => {
  const h = createHandler({ '/src/pages/docs/[...slug].tscl': echo('doc') }, modes)
  expect(await text(h, '/docs/a')).toBe('<p>doc {"slug":"a"}</p>')
  expect(await text(h, '/docs/a/b/c')).toBe('<p>doc {"slug":"a/b/c"}</p>')
  expect(await text(h, '/docs/a%20b/c/')).toBe('<p>doc {"slug":"a b/c"}</p>')
  expect(await text(h, '/docs')).toBe(404)
  expect(await text(h, '/docs/')).toBe(404)
  expect(await text(h, '/docs/a//b')).toBe(404) // an empty segment is no part of a path
  expect(await text(h, '/docs/%E0%A4%A/b')).toBe(404)
})

test('[[...rest]] also matches its folder, with the param ""', async () => {
  const h = createHandler({ '/src/pages/docs/[[...slug]].tscl': echo('doc'), '/src/pages/[[...all]].tscl': echo('any') }, modes)
  expect(await text(h, '/docs')).toBe('<p>doc {"slug":""}</p>')
  expect(await text(h, '/docs/a/b')).toBe('<p>doc {"slug":"a/b"}</p>')
  expect(await text(h, '/')).toBe('<p>any {"all":""}</p>')
  expect(await text(h, '/x/y')).toBe('<p>any {"all":"x/y"}</p>')
})

test('a literal beats [param], which beats [...rest], which beats [[...rest]]; deeper catch-alls first', async () => {
  const h = createHandler({
    '/src/pages/docs/[[...slug]].tscl': echo('optional'),
    '/src/pages/docs/guide/[...slug].tscl': echo('guide-rest'),
    '/src/pages/docs/[...slug].tscl': echo('rest'),
    '/src/pages/docs/[page].tscl': echo('param'),
    '/src/pages/docs/index.tscl': echo('index'),
    '/src/pages/docs/intro.tscl': echo('intro'),
    '/src/pages/[...all].tscl': echo('all'),
  }, modes)
  expect(await text(h, '/docs')).toBe('<p>index {}</p>')
  expect(await text(h, '/docs/intro')).toBe('<p>intro {}</p>')
  expect(await text(h, '/docs/x')).toBe('<p>param {"page":"x"}</p>')
  expect(await text(h, '/docs/x/y')).toBe('<p>rest {"slug":"x/y"}</p>')
  expect(await text(h, '/docs/guide/x')).toBe('<p>guide-rest {"slug":"x"}</p>')
  expect(await text(h, '/elsewhere/x')).toBe('<p>all {"all":"elsewhere/x"}</p>')
  const opt = createHandler({ '/src/pages/docs/[[...slug]].tscl': echo('optional'), '/src/pages/[...all].tscl': echo('all') }, modes)
  expect(await text(opt, '/docs/x/y')).toBe('<p>optional {"slug":"x/y"}</p>')
})

test('an endpoint can be a catch-all (Auth.js-style), after every page', async () => {
  const h = createHandler({ '/src/pages/api/auth/session.tscl': echo('page') }, {
    ...modes,
    endpoints: { '/src/pages/api/auth/[...auth].ts': async () => ({ GET: ({ params }) => Response.json(params), POST: ({ params }) => Response.json(params) }) },
  })
  const res = await h.fetch(new Request('http://x/api/auth/callback/github', { method: 'POST' }))
  expect(await res.json()).toEqual({ auth: 'callback/github' })
  expect(await text(h, '/api/auth/session')).toBe('<p>page {}</p>')
  expect(h.isServerPath('/api/auth/signin')).toBe(true)
  expect(h.isServerPath('/api/auth')).toBe(false)
})

test('paths() expands catch-alls from entries(): "a/b" is two segments, "" the folder of [[...x]]', async () => {
  const h = createHandler(
    { '/src/pages/docs/[...slug].tscl': echo('doc'), '/src/pages/blog/[[...path]].tscl': echo('blog') },
    {
      data: {
        '/src/pages/docs/[...slug].load.ts': async () => ({ entries: () => [{ slug: 'a' }, { slug: 'guide/a b' }] }),
        '/src/pages/blog/[[...path]].load.ts': async () => ({ entries: () => [{ path: '' }, { path: '2026/x' }] }),
      },
    },
  )
  expect(await h.paths()).toEqual(['/blog', '/blog/2026/x', '/docs/a', '/docs/guide/a%20b'])
  // a prerendered catch-all only has the pages its entries() lists
  expect(await text(h, '/docs/guide/a%20b')).toBe('<p>doc {"slug":"guide/a b"}</p>')
  expect(await text(h, '/docs/guide')).toBe(404)
})

test('a catch-all value with an empty, ".", "..", data or fragment segment is an error naming the file', async () => {
  for (const bad of ['', 'a//b', '/a', 'a/', 'a/../b', './a', 'a/__data.json', 'a/index.frag.html', 'a\\b', 'a\0b']) {
    const h = createHandler({ '/src/pages/docs/[...slug].tscl': echo('doc') }, { data: { '/src/pages/docs/[...slug].load.ts': async () => ({ entries: () => [{ slug: bad }] }) } })
    await expect(h.paths(), JSON.stringify(bad)).rejects.toThrow(/^src\/pages\/docs\/\[\.\.\.slug\]\.load\.ts: entries\(\) gave .* for "slug"/)
  }
  const optional = createHandler({ '/src/pages/docs/[[...slug]].tscl': echo('doc') }, { data: { '/src/pages/docs/[[...slug]].load.ts': async () => ({ entries: () => [{ slug: 'a//b' }] }) } })
  await expect(optional.paths()).rejects.toThrow(/entries\(\) gave "a\/\/b" for "slug"/)
})

test('a catch-all page answers its fragment at <path>/index.frag.html, not as part of the rest', async () => {
  const h = createHandler(
    { '/src/pages/docs/[...slug].tscl': echo('doc') },
    { modes: { '/docs/*': 'server' }, fragments: true },
  )
  const res = await h.fetch(new Request('http://x/docs/a/b/index.frag.html'))
  expect(res.status).toBe(200)
  expect(await res.text()).toContain('{"slug":"a/b"}')
})

test('a catch-all that is not the last segment stops the handler, naming the file', () => {
  expect(() => createHandler({ '/src/pages/[...slug]/edit.tscl': echo('x') })).toThrow(
    'clarusjs: src/pages/[...slug]/edit.tscl: [...slug] must be the last segment of /[...slug]/edit (a catch-all takes the rest of the path)',
  )
  expect(() => createHandler({}, { endpoints: { '/src/pages/api/[...a]/[...b].ts': async () => ({}) } })).toThrow(/src\/pages\/api\/\[\.\.\.a\]\/\[\.\.\.b\]\.ts: \[\.\.\.a\] must be the last segment/)
})

test('#1530: a client catch-all is allowed; the route table lists it after the routes without one (the server\'s order)', async () => {
  const h = createHandler(
    { '/src/pages/app/[...view].tscl': echo('x'), '/src/pages/app/[id].tscl': echo('y'), '/src/pages/app/[[...all]].tscl': echo('z') },
    { modes: { '/app/*': 'client' }, client: { '/app/[...view]': '/v.js', '/app/[id]': '/i.js', '/app/[[...all]]': '/a.js' } },
  )
  const html = await (await h.fetch(new Request('http://x/app/a/b'))).text()
  expect(JSON.parse(/id="cl-routes"[^>]*>(.*?)<\/script>/.exec(html)![1]!)).toEqual([{ p: '/app/[id]', r: '/i.js' }, { p: '/app/[...view]', r: '/v.js' }, { p: '/app/[[...all]]', r: '/a.js' }])
  // its data: <path>/__data.json, with the rest as its param
  expect(await (await h.fetch(new Request('http://x/app/a/b/__data.json'))).text()).toBe('[null,{"view":"a/b"}]')
})
