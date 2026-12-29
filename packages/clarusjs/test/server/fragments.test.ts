// #35: fragment responses. <path>/index.frag.html is the page's title plus its swap region (data-cl-swap, else body).
import { expect, test } from 'vitest'
import { createHandler, toFragment } from '../../src/server/handler.ts'
import { routeToFile } from '../../src/vite/build.ts'

const doc = (body: string, title = 'T') => `<html><head><title>${title}</title><link rel="stylesheet" href="/a.css"></head><body>${body}</body></html>`

test('toFragment: the title plus the data-cl-swap element, or the body', () => {
  expect(toFragment(doc('<header>h</header><main data-cl-swap><main>inner</main><p>x</p></main><footer>f</footer>'))).toBe('<title>T</title><main data-cl-swap><main>inner</main><p>x</p></main>')
  expect(toFragment(doc('<h1>Hi</h1>'))).toBe('<title>T</title><body><h1>Hi</h1></body>')
  expect(toFragment('<h1>Bare</h1>')).toBe('<title>clarusjs</title><body><h1>Bare</h1></body>')
  // A marker inside a comment is not the region.
  expect(toFragment(doc('<!-- <div data-cl-swap> --><div data-cl-swap>real</div>'))).toBe('<title>T</title><div data-cl-swap>real</div>')
})

const page = (html: string) => async () => ({ render: () => html })
const handler = (fragments = true) => createHandler(
  { '/src/pages/index.tscl': page(doc('<h1>Home</h1>', 'Home')), '/src/pages/account/[id].tscl': page(doc('<h1>Acct</h1>')), '/src/pages/app.tscl': page('x') },
  { fragments, modes: { '/account/*': 'server', '/app': 'client' }, client: { '/app': '/r.js' } },
)

test('with fragments on, <path>/index.frag.html answers with the fragment, for static and server routes', async () => {
  const res = await handler().fetch(new Request('http://x/index.frag.html'))
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
  expect(await res.text()).toBe('<title>Home</title><link rel="stylesheet" href="/a.css"><body><h1>Home</h1></body>')
  expect(await (await handler().fetch(new Request('http://x/account/7/index.frag.html'))).text()).toBe('<title>T</title><link rel="stylesheet" href="/a.css"><body><h1>Acct</h1></body>')
  expect(handler().isServerPath('/account/7/index.frag.html')).toBe(true)
  expect((await handler().fetch(new Request('http://x/app/index.frag.html'))).status).toBe(404) // client routes render in the browser
  expect((await handler(false).fetch(new Request('http://x/index.frag.html'))).status).toBe(404) // off by default
})

test('prerendering writes each static page fragment next to it', async () => {
  expect(await handler().paths()).toEqual(['/', '/app', '/app/__data.json', '/index.frag.html'])
  expect(routeToFile('/index.frag.html')).toBe('index.frag.html')
  expect(routeToFile('/guide/x/index.frag.html')).toBe('guide/x/index.frag.html')
})

test('#36: with fragments on, every static and server page loads the navigation script and the island style', async () => {
  const h = createHandler({ '/src/pages/index.tscl': page(doc('<h1>Home</h1>')) }, { fragments: true, navUrl: '/nav.js' })
  const html = await (await h.fetch(new Request('http://x/'))).text()
  expect(html).toContain('<script type="module" src="/nav.js"></script>')
  expect(html).toContain('<style>cl-island{display:contents}</style>')
  const off = await (await createHandler({ '/src/pages/index.tscl': page(doc('<h1>Home</h1>')) }).fetch(new Request('http://x/'))).text()
  expect(off).not.toContain('<script')
})

test('review: data-cl-swap is found as an attribute, not inside another attribute value or raw text', () => {
  expect(toFragment(doc('<aside title=" data-cl-swap ">X</aside><main data-cl-swap>Y</main>'))).toBe('<title>T</title><main data-cl-swap>Y</main>')
  expect(toFragment(doc('<main data-cl-swap="page"><script type="application/json">["</main>"]</script><p>Keep</p></main><footer>f</footer>')))
    .toBe('<title>T</title><main data-cl-swap="page"><script type="application/json">["</main>"]</script><p>Keep</p></main>')
})

test('review: index.frag.html is a page path when no page owns it as a fragment; reserved in entries()', async () => {
  const echo = async () => ({ render: () => '<p>file</p>' })
  const h = createHandler({ '/src/pages/files/[id].tscl': echo }, { fragments: true, modes: { '/files/*': 'server' } })
  expect(h.isServerPath('/files/index.frag.html')).toBe(true) // the [id] page, there is no /files page
  expect(await (await h.fetch(new Request('http://x/files/index.frag.html'))).text()).toContain('<p>file</p>')
  const bad = createHandler({ '/src/pages/blog/[slug].tscl': echo }, { data: { '/src/pages/blog/[slug].load.ts': async () => ({ entries: () => [{ slug: 'index.frag.html' }] }) } })
  await expect(bad.paths()).rejects.toThrow(/entries\(\) gave "index.frag.html" for "slug"/)
})

test('#774: a fragment request reaches load(), guards and the render with the page\'s path, not index.frag.html', async () => {
  const seen: Record<string, string> = {}
  const h = createHandler(
    {
      '/src/pages/vendor/index.tscl': async () => ({
        render: (_props: unknown, _slots: unknown, opts?: { route: { path: string } }) => { seen.render = opts!.route.path; return doc('<h1>Vendor</h1>') },
      }),
      '/src/pages/index.tscl': async () => ({ render: (_p: unknown, _s: unknown, opts?: { route: { path: string } }) => { seen.home = opts!.route.path; return doc('<h1>Home</h1>') } }),
    },
    {
      fragments: true,
      modes: { '/*': 'server' },
      data: { '/src/pages/vendor/index.load.ts': async () => ({ load: ({ request }: any) => { seen.load = new URL(request.url).pathname + new URL(request.url).search; return {} } }) },
      guards: { '/src/pages/+guard.ts': async () => ({ guard: ({ url, request }: any) => { seen.guard = url.pathname; seen.cookie = request.headers.get('cookie') } }) },
    },
  )
  const res = await h.fetch(new Request('http://x/vendor/index.frag.html?tab=2', { headers: { cookie: 'user=ada' } }))
  expect(await res.text()).toBe('<title>T</title><link rel="stylesheet" href="/a.css"><body><h1>Vendor</h1></body>')
  expect(seen).toEqual({ guard: '/vendor', cookie: 'user=ada', load: '/vendor?tab=2', render: '/vendor' })
  await h.fetch(new Request('http://x/index.frag.html'))
  expect(seen.home).toBe('/')
  // The page itself: the same path.
  await h.fetch(new Request('http://x/vendor'))
  expect(seen.render).toBe('/vendor')
})

test('#923: with a build id, pages and fragments carry it as <meta name="cl-build">; without one, neither does', async () => {
  const built = createHandler({ '/src/pages/index.tscl': page(doc('<h1>Home</h1>', 'Home')) }, { fragments: true, build: 'abc123' })
  const html = await (await built.fetch(new Request('http://x/'))).text()
  expect(html).toContain('<meta name="cl-build" content="abc123">')
  expect(html.indexOf('cl-build')).toBeLessThan(html.indexOf('</head>'))
  expect(await (await built.fetch(new Request('http://x/index.frag.html'))).text()).toBe('<title>Home</title><meta name="cl-build" content="abc123"><link rel="stylesheet" href="/a.css"><body><h1>Home</h1></body>')
  expect(await (await handler().fetch(new Request('http://x/'))).text()).not.toContain('cl-build')
})

// #1346 review: the swap region as the check sees it, with tag-shaped text in attribute values
import { toFragment as frag } from '../../src/server/handler.ts'
test('toFragment: a </main> in a title or a <textarea> in an attribute doesn\'t move the region', () => {
  expect(frag('<html><body><main data-cl-swap title="</main>"><a>A</a></main></body></html>')).toContain('<a>A</a></main>')
  expect(frag('<html><body><div title="<textarea>">n</div><main data-cl-swap>x</main><textarea></textarea></body></html>')).toBe('<title>clarusjs</title><main data-cl-swap>x</main>')
})

// #904 item 7 (#905 item 4): a page's <html lang> and dir travel with its fragment, after the title (the parser puts a
// later <html> start tag's attributes on the root element), and only those two: a page without them adds nothing.
test('#904: toFragment carries the page\'s <html lang> and dir, and nothing else of that tag', () => {
  const html = (attrs: string) => `<!doctype html><html${attrs}><head><title>T</title></head><body><h1>Hi</h1></body></html>`
  expect(toFragment(html(' lang="fr" dir=rtl class="dark" data-theme="x"'))).toBe('<title>T</title><html lang="fr" dir="rtl"><body><h1>Hi</h1></body>')
  expect(toFragment(html(" LANG='en-GB'"))).toBe('<title>T</title><html lang="en-GB"><body><h1>Hi</h1></body>')
  expect(toFragment(html(' data-lang="de"'))).toBe('<title>T</title><body><h1>Hi</h1></body>')
  expect(toFragment(html(''))).toBe('<title>T</title><body><h1>Hi</h1></body>')
  // An <html lang> written in a comment or a script is not the page's.
  expect(toFragment(`<!-- <html lang="xx"> --><html lang="sw"><head><title>T</title><script>"<html lang=yy>"</script></head><body>b</body></html>`)).toBe('<title>T</title><html lang="sw"><body>b</body>')
  // An attribute value is escaped as an attribute (a quote can't end it).
  expect(toFragment(html(` lang='a"b'`))).toBe('<title>T</title><html lang="a&quot;b"><body><h1>Hi</h1></body>')
  // #1590 review: a > in another attribute's value doesn't end the tag, and lang= or dir= written inside one isn't
  // the page's.
  expect(toFragment(html(' data-note="a > b" lang="fr" dir="rtl"'))).toBe('<title>T</title><html lang="fr" dir="rtl"><body><h1>Hi</h1></body>')
  expect(toFragment(html(` data-note="a dir=rtl " title='x lang=yy' lang="fr"`))).toBe('<title>T</title><html lang="fr"><body><h1>Hi</h1></body>')
})

test('#849 P8: a fragment carries the page\'s keyed head tags (meta by name or property, the canonical link), not its viewport or charset', async () => {
  const html = '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>A</title><meta name="description" content="page a/two"><meta property="og:title" content="A two"><link rel="canonical" href="https://x.dev/a/two/"><script>1</script></head><body><h1>A</h1></body></html>'
  const h = createHandler({ '/src/pages/index.tscl': page(html) }, { fragments: true })
  const text = await (await h.fetch(new Request('http://x/index.frag.html'))).text()
  expect(text).toContain('<meta name="description" content="page a/two"><meta property="og:title" content="A two"><link rel="canonical" href="https://x.dev/a/two/">')
  expect(text.indexOf('og:title')).toBeLessThan(text.indexOf('<body'))
  expect(text).not.toMatch(/viewport|charset|<script>1/)
})

test('#1968: a fragment carries the page\'s own stylesheets and <style>s, in order, before its region', async () => {
  const html = '<html><head><title>A</title><link rel="stylesheet" href="/vendor.css"><style>.a{color:red}</style></head><body><h1>A</h1></body></html>'
  const h = createHandler({ '/src/pages/index.tscl': page(html) }, { fragments: true })
  const text = await (await h.fetch(new Request('http://x/index.frag.html'))).text()
  expect(text).toContain('<link rel="stylesheet" href="/vendor.css"><style>.a{color:red}</style>')
  expect(text.indexOf('.a{color:red}')).toBeLessThan(text.indexOf('<h1>'))
})

test('#849 P8 review: a `>` inside a quoted value stays inside its tag, and only the exact viewport and cl-build names are left out', async () => {
  const html = '<html><head><meta name="viewport" content="width=device-width"><meta name="viewport-extra" content="x"><meta name="cl-build-info" content="y"><meta name="description" content="A > B"><title>A</title></head><body><h1>A</h1></body></html>'
  const h = createHandler({ '/src/pages/index.tscl': page(html) }, { fragments: true })
  const text = await (await h.fetch(new Request('http://x/index.frag.html'))).text()
  expect(text).toContain('<meta name="viewport-extra" content="x"><meta name="cl-build-info" content="y"><meta name="description" content="A > B">')
  expect(text).not.toContain('width=device-width')
  expect(text).toContain('<h1>A</h1>')
})

test('#849 P8 review: a description whose text says charset is carried (only a charset attribute is the charset tag)', async () => {
  const html = '<html><head><meta charset="utf-8"><meta name="description" content="A charset guide"><title>A</title></head><body><h1>A</h1></body></html>'
  const h = createHandler({ '/src/pages/index.tscl': page(html) }, { fragments: true })
  const text = await (await h.fetch(new Request('http://x/index.frag.html'))).text()
  expect(text).toContain('<meta name="description" content="A charset guide">')
  expect(text).not.toContain('utf-8')
})

test("#1945: a fragment carries the page's hreflang alternates, not its other links", async () => {
  const html = '<html><head><title>A</title><link rel="alternate" hreflang="fr" href="/fr/a"><link rel="alternate" type="application/rss+xml" href="/feed.xml"><link rel="icon" href="/i.png"></head><body><h1>A</h1></body></html>'
  const h = createHandler({ '/src/pages/index.tscl': page(html) }, { fragments: true })
  const text = await (await h.fetch(new Request('http://x/index.frag.html'))).text()
  expect(text).toContain('<link rel="alternate" hreflang="fr" href="/fr/a">')
  expect(text).not.toMatch(/feed\.xml|i\.png/)
})
