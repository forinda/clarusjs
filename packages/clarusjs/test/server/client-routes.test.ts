// #33: client routes. The server sends a shell; the browser renders the page from its render module and its data.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { checkModes } from '../../src/server/modes.ts'
import { parse } from '../../src/runtime/serialize.ts'
import { routeToFile } from '../../src/vite/build.ts'

const page = async () => ({ render: (p: Record<string, unknown> = {}) => `<p>${JSON.stringify(p)}</p>` })
const handler = () => createHandler(
  { '/src/pages/index.tscl': page, '/src/pages/app/[id].tscl': page, '/src/pages/app/index.tscl': page },
  {
    modes: { '/app/*': 'client' },
    loaderUrl: '/l.js',
    routerUrl: '/r.js',
    client: { '/app': '/render/app.js', '/app/[id]': '/render/app-id.js' },
    data: {
      '/src/pages/app/[id].load.ts': async () => ({
        entries: () => [{ id: '1' }],
        load: ({ params }: { params: Record<string, string> }) => ({ when: new Date(0), tag: `</script>${params.id}` }),
      }),
    },
  },
)

test("'client' is a known mode now", () => {
  expect(() => checkModes({ '/app/*': 'client' })).not.toThrow()
})

test('a client route answers with a shell: the loader, the router and the client route table, nothing rendered', async () => {
  const res = await handler().fetch(new Request('http://x/app/1'))
  expect(res.status).toBe(200)
  const html = await res.text()
  expect(html).toContain('<script type="module" src="/l.js"></script><script type="module" src="/r.js"></script>')
  expect(html).not.toContain('<p>')
  const table = JSON.parse(/<script type="application\/json" id="cl-routes"[^>]*>(.*?)<\/script>/.exec(html)![1]!)
  expect(table).toEqual([{ p: '/app', r: '/render/app.js' }, { p: '/app/[id]', r: '/render/app-id.js' }])
})

test('its data is served as <path>/__data.json: params plus load(), JSON with tags, safe to embed', async () => {
  const res = await handler().fetch(new Request('http://x/app/1/__data.json'))
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8')
  const text = await res.text()
  expect(text).not.toContain('</script>')
  expect(parse(text)).toEqual([null, { id: '1', when: new Date(0), tag: '</script>1' }]) // [build id, props]: no build here (#1043)
  expect((await (await handler().fetch(new Request('http://x/app/__data.json'))).text())).toBe('[null,{}]')
  expect((await handler().fetch(new Request('http://x/index/__data.json'))).status).toBe(404) // only client routes
})

test('prerendering writes each client page shell and its data file', async () => {
  expect(await handler().paths()).toEqual(['/', '/app', '/app/1', '/app/1/__data.json', '/app/__data.json'])
  expect(routeToFile('/app/1/__data.json')).toBe('app/1/__data.json')
  expect(routeToFile('/__data.json')).toBe('__data.json')
})

test('review: <path>/__data.json is only a data request for a client route; reserved as an entries() value', async () => {
  const echo = async () => ({ render: (p: Record<string, unknown> = {}) => `<p>${JSON.stringify(p)}</p>` })
  const h = createHandler({ '/src/pages/account/[id].tscl': echo }, { modes: { '/account/*': 'server' } })
  const res = await h.fetch(new Request('http://x/account/__data.json'))
  expect(res.status).toBe(200)
  expect(await res.text()).toContain('{"id":"__data.json"}')
  const bad = createHandler({ '/src/pages/app/[id].tscl': echo }, { modes: { '/app/*': 'client' }, data: { '/src/pages/app/[id].load.ts': async () => ({ entries: () => [{ id: '__data.json' }] }) } })
  await expect(bad.paths()).rejects.toThrow(/entries\(\) gave "__data.json" for "id"/)
})

test('review: a prerendered dynamic route only answers for the pages its entries() lists, as on a static host', async () => {
  const h = handler()
  expect((await h.fetch(new Request('http://x/app/1'))).status).toBe(200)
  expect((await h.fetch(new Request('http://x/app/9'))).status).toBe(404)
  expect((await h.fetch(new Request('http://x/app/9/__data.json'))).status).toBe(404)
})

test('review: with a base, the shell lists client routes at their browser paths', async () => {
  const echo = async () => ({ render: () => '<p>x</p>' })
  const h = createHandler({ '/src/pages/index.tscl': echo, '/src/pages/app/[id].tscl': echo }, {
    base: '/docs/', modes: { '/*': 'client' }, client: { '/': '/docs/r/i.js', '/app/[id]': '/docs/r/a.js' },
  })
  const html = await (await h.fetch(new Request('http://x/app/1'))).text()
  const table = JSON.parse(/id="cl-routes"[^>]*>(.*?)<\/script>/.exec(html)![1]!)
  expect(table).toEqual([{ p: '/docs', r: '/docs/r/i.js' }, { p: '/docs/app/[id]', r: '/docs/r/a.js' }])
})

test('review: entries() is asked once, and prerendering and requests use the same answer', async () => {
  let calls = 0
  const echo = async () => ({ render: () => '<p>x</p>' })
  const h = createHandler({ '/src/pages/app/[id].tscl': echo }, {
    modes: { '/app/*': 'client' }, client: { '/app/[id]': '/r.js' },
    data: { '/src/pages/app/[id].load.ts': async () => ({ entries: () => [{ id: String(++calls) }] }) },
  })
  expect(await h.paths()).toEqual(['/app/1', '/app/1/__data.json'])
  expect((await h.fetch(new Request('http://x/app/1'))).status).toBe(200)
  expect(calls).toBe(1)
})

test('#196: the shell tells the router the base and links the error pages\' stylesheets, for a failed first render', async () => {
  const page = async () => ({ render: () => '<p>x</p>' })
  const h = createHandler(
    { '/src/pages/app/[id].tscl': page, '/src/pages/404.tscl': page, '/src/pages/500.tscl': page },
    { modes: { '/app/*': 'client' }, client: { '/app/[id]': '/r.js' }, base: '/docs/', css: { '/app/[id]': ['/app.css'], '/404': ['/err.css'], '/500': ['/err.css', '/five.css'] } },
  )
  const shell = await (await h.fetch(new Request('http://x/app/1'))).text()
  expect(shell).toContain('data-base="/docs/"')
  for (const href of ['/app.css', '/err.css', '/five.css']) expect(shell.split(`href="${href}"`)).toHaveLength(2) // each once
})

test("#852: a client route's shell carries its page's own title, description, social card and <html> attributes", async () => {
  const tour = async () => ({
    render: (p: Record<string, unknown>) => `<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Step ${p.step}</title>` +
      `<meta name="description" content="Step ${p.step} of ${p.total}"></head><body><h1>Step ${p.step}</h1></body></html>`,
  })
  const h = createHandler({ '/src/pages/tour/[step].tscl': tour }, {
    modes: { '/tour/*': 'client' }, client: { '/tour/[step]': '/r/tour.js' },
    head: { titleTemplate: '%s · Site', transform: (h) => `${h}<meta name="generator" content="clarusjs">` }, site: { url: 'https://example.com', name: 'Site' },
    data: { '/src/pages/tour/[step].load.ts': async () => ({ entries: () => [{ step: '1' }, { step: '2' }], load: () => ({ total: 2 }) }) },
  })
  const html = await (await h.fetch(new Request('http://x/tour/2'))).text()
  expect(html).toMatch(/^<!doctype html><html lang="en"><head>/)
  expect(html).toContain('<title>Step 2 · Site</title>')
  expect(html).toContain('<meta name="description" content="Step 2 of 2">')
  expect(html).toContain('<meta property="og:title" content="Step 2">')
  expect(html).toContain('<meta property="og:description" content="Step 2 of 2">')
  expect(html).toContain('<link rel="canonical" href="https://example.com/tour/2">')
  expect(html.match(/<meta charset/g)).toHaveLength(1)
  // the default, then the page's own (last: it wins), which the router changes from page to page (#1063)
  expect(html.match(/<meta name="viewport"[^>]*>/g)).toEqual(['<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width">'])
  expect(html.match(/name="generator"/g)).toHaveLength(1) // the transform's tag, on the page and the shell: once
  expect(html.match(/og:title/g)).toHaveLength(1)
  expect(html).not.toContain('<h1>') // still nothing rendered: the router renders the page
  expect(html).toContain('id="cl-routes" data-title="%s · Site"') // the router's own title template, as before
})

test("review: a client page's shell and its __data.json share one load() when prerendered; a server or dev loads on each request", async () => {
  for (const prerender of [true, false]) {
    const g = globalThis as { __clPrerender?: boolean }
    g.__clPrerender = prerender || undefined
    try {
      let calls = 0
      const h = createHandler({ '/src/pages/app/index.tscl': page }, {
        modes: { '/app/*': 'client' }, client: { '/app': '/r/app.js' },
        data: { '/src/pages/app/index.load.ts': async () => ({ load: () => ({ n: ++calls }) }) },
      })
      await h.fetch(new Request('http://x/app'))
      expect(parse(await (await h.fetch(new Request('http://x/app/__data.json'))).text())).toEqual([null, { n: prerender ? 1 : 2 }])
      // The next data request loads again.
      expect(parse(await (await h.fetch(new Request('http://x/app/__data.json'))).text())).toEqual([null, { n: prerender ? 2 : 3 }])
    } finally {
      delete g.__clPrerender
    }
  }
})

test("review: the data request that takes a shared load() records the manifest read the shell's load() made", async () => {
  const g = globalThis as { __clPrerender?: boolean; __clManifestRead?: boolean }
  g.__clPrerender = true
  try {
    const h = createHandler({ '/src/pages/app/index.tscl': page }, {
      modes: { '/app/*': 'client' }, client: { '/app': '/r/app.js' },
      data: { '/src/pages/app/index.load.ts': async () => ({ load: () => { g.__clManifestRead = true; return { js: 0 } } }) },
    })
    g.__clManifestRead = false
    await h.fetch(new Request('http://x/app'))
    expect(g.__clManifestRead).toBe(true)
    g.__clManifestRead = false // prerender resets it per route
    await h.fetch(new Request('http://x/app/__data.json'))
    expect(g.__clManifestRead).toBe(true) // so the second pass writes __data.json again
  } finally {
    delete g.__clPrerender
    delete g.__clManifestRead
  }
})

test("review: the shell keeps every <html> attribute, even after a quoted '>'", async () => {
  const doc = async () => ({ render: () => '<html data-rule="width > 800" lang="fr"><head><title>t</title></head><body></body></html>' })
  const h = createHandler({ '/src/pages/app/index.tscl': doc }, { modes: { '/app/*': 'client' }, client: { '/app': '/r/app.js' } })
  expect(await (await h.fetch(new Request('http://x/app'))).text()).toMatch(/^<!doctype html><html data-rule="width > 800" lang="fr"><head>/)
})

// A guarded client route: its data is loaded per request (perData), so load() may set a status.
const guarded = (load: (ctx: any) => unknown) => createHandler(
  { '/src/pages/app/[id].tscl': page },
  {
    modes: { '/app/*': 'client' },
    loaderUrl: '/l.js',
    routerUrl: '/r.js',
    client: { '/app/[id]': '/render/app-id.js' },
    guards: { '/src/pages/app/+guard.ts': async () => ({ guard: () => {} }) },
    data: { '/src/pages/app/[id].load.ts': async () => ({ load }) },
  } as never,
)

test("#1936: data the browser can't take is a 500 with no detail, reported, not a rejected fetch()", async () => {
  const reported: unknown[] = []
  const site = createHandler(
    { '/src/pages/app/[id].tscl': page },
    { modes: { '/app/*': 'client' }, loaderUrl: '/l.js', routerUrl: '/r.js', client: { '/app/[id]': '/render/app-id.js' },
      guards: { '/src/pages/app/+guard.ts': async () => ({ guard: () => {} }) },
      data: { '/src/pages/app/[id].load.ts': async () => ({ load: () => ({ fn: () => 1 }) }) },
      hooks: { handleError: ({ error }: { error: unknown }) => void reported.push(error) } } as never,
  )
  const res = await site.fetch(new Request('http://x/app/1/__data.json'))
  expect(res.status).toBe(500)
  expect(await res.text()).not.toContain('fn')
  expect(reported.length).toBe(1)
})

test('#1937: status() in a guarded client route\'s load() is the status of its __data.json', async () => {
  const res = await guarded(({ status }) => { status(404); return { id: 'gone' } }).fetch(new Request('http://x/app/1/__data.json'))
  expect(res.status).toBe(404)
  const ok = await guarded(() => ({ id: '1' })).fetch(new Request('http://x/app/1/__data.json'))
  expect(ok.status).toBe(200)
})
