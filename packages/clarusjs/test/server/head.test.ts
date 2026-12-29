// #115: titles, descriptions and <head> tags per page and site-wide.
import { expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import type { HeadTag } from '../../src/server/head.ts'

const doc = (head: string, body = '') => `<html><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`
const get = async (h: ReturnType<typeof createHandler>, path = '/') => (await h.fetch(new Request(`http://x${path}`))).text()
const headOf = (html: string) => /<head>([\s\S]*)<\/head>/.exec(html)![1]!

test('titleTemplate wraps the page title; site tags are added to every page', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Guide &amp; more</title>') }) }, {
    head: { titleTemplate: '%s · Site', tags: [['meta', { name: 'theme-color', content: '#fff' }], ['link', { rel: 'icon', href: '/i.svg' }]] },
  })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><title>Guide &amp; more · Site</title><meta name="theme-color" content="#fff"><link rel="icon" href="/i.svg">')
})

test('<cl-head> moves into <head>: its title is used as written, and page tags win over site tags', async () => {
  const page = doc('<title>Layout</title><meta name="description" content="layout">', '<cl-head><title>Exact</title><meta name="description" content="page"><meta property="og:type" content="article"></cl-head><p>body</p>')
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => page }) }, {
    head: { titleTemplate: '%s · Site', tags: [['meta', { name: 'description', content: 'site' }], ['meta', { name: 'robots', content: 'index' }]] },
  })
  const html = await get(h)
  expect(headOf(html)).toBe('<meta charset="utf-8"><title>Exact</title><meta name="description" content="page"><meta property="og:type" content="article"><meta name="robots" content="index">')
  expect(html).toContain('<body><p>body</p></body>')
})

test('a page without its own document gets the same treatment', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<cl-head><meta name="description" content="d"></cl-head><h1>x</h1>' }) }, { head: { titleTemplate: '%s · Site' } })
  expect(await get(h)).toBe('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>clarusjs · Site</title><meta name="description" content="d"></head><body><h1>x</h1></body></html>')
})

test('transformHead gets the head and the page, and returns the new head', async () => {
  const h = createHandler({ '/src/pages/about.tscl': async () => ({ render: () => doc('<title>About</title>') }) }, {
    head: { transform: (head, page) => `${head}<meta name="route" content="${page.route}">` },
  })
  expect(headOf(await get(h, '/about'))).toBe('<meta charset="utf-8"><title>About</title><meta name="route" content="/about">')
})

test('site tag values are escaped; fragments carry the final title', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>', '<cl-head><title>Exact "x"</title></cl-head><main>m</main>') }) }, {
    fragments: true, head: { tags: [['meta', { name: 'x', content: '"><script>' }]] },
  })
  expect(headOf(await get(h))).toContain('<meta name="x" content="&quot;&gt;&lt;script&gt;">')
  expect(await get(h, '/index.frag.html')).toMatch(/^<title>Exact "x"<\/title>/)
})

test('a client route shell carries the title template for the router, and gets site tags', async () => {
  const h = createHandler({ '/src/pages/app.tscl': async () => ({ render: () => '<h1>a</h1>' }) }, {
    modes: { '/app': 'client' }, client: { '/app': '/app.js' },
    head: { titleTemplate: '%s · "Site"', tags: [['meta', { name: 'theme-color', content: '#fff' }]] },
  })
  const html = await get(h, '/app')
  expect(html).toContain('<script type="application/json" id="cl-routes" data-title="%s · &quot;Site&quot;" data-base="/">')
  expect(html).toContain('<meta name="theme-color" content="#fff">')
})

test('site scripts such as gtag: external with boolean attributes, inline content as written, on every page', async () => {
  const gtag: HeadTag[] = [
    ['script', { async: true, src: 'https://www.googletagmanager.com/gtag/js?id=G-X1' }, ''],
    ['script', {}, "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-X1')"],
  ]
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => doc('<title>a</title>') }),
    '/src/pages/app.tscl': async () => ({ render: () => '<p>b</p>' }),
  }, { modes: { '/app': 'client' }, client: { '/app': '/app.js' }, head: { tags: gtag } })
  for (const path of ['/', '/app']) {
    const html = await get(h, path)
    expect(html).toContain('<script async src="https://www.googletagmanager.com/gtag/js?id=G-X1"></script>')
    expect(html).toContain("<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-X1')</script>")
  }
})

test('site-wide JSON-LD: one script per object, as safe JSON', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>a</title>') }) }, {
    head: { jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'x</script>' } },
  })
  expect(headOf(await get(h))).toContain('<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"x\\u003c/script\\u003e"}</script>')
})

test('$ in titles and page tags is kept as written', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Save $& more</title><meta name="d" content="a">', '<cl-head><meta name="d" content="$1 off"></cl-head>') }) }, { head: { titleTemplate: '%s · $$' } })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><title>Save $& more · $$</title><meta name="d" content="$1 off">')
})

test('a <cl-head> title marked data-cl-template gets the site template, like the document\'s own title', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<cl-head><title data-cl-template>Pricing</title></cl-head><h1>x</h1>' }) }, { head: { titleTemplate: '%s · Site' } })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pricing · Site</title>')
})

test('under a base, site head tags with root-relative URLs get it (an icon, a stylesheet), full URLs not', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>T</title>') }) }, {
    base: '/docs/',
    head: { tags: [['link', { rel: 'icon', href: '/i.svg' }], ['link', { rel: 'preconnect', href: 'https://fonts.example' }], ['script', { src: '/a.js' }, '']] },
  })
  const head = headOf(await get(h, '/'))
  expect(head).toContain('<link rel="icon" href="/docs/i.svg">')
  expect(head).toContain('<link rel="preconnect" href="https://fonts.example">')
  expect(head).toContain('<script src="/docs/a.js"></script>')
})

test('#1025: Open Graph array properties repeat (article:tag); exact duplicates and single-valued ones merge', async () => {
  const tags = ['kickjs', 'nodejs', 'cron'].map((t) => `<meta property="article:tag" content="${t}">`).join('')
  const page = doc('<meta property="article:tag" content="cron"><meta property="og:title" content="layout">',
    `<cl-head>${tags}<meta property="og:locale:alternate" content="fr_FR"><meta property="og:locale:alternate" content="de_DE"><meta property="og:title" content="page"></cl-head>`)
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => page }) }, {
    head: { tags: [['meta', { property: 'article:author', content: 'Site' }], ['meta', { property: 'og:title', content: 'site' }]] },
  })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><meta property="article:tag" content="cron"><meta property="og:title" content="page">'
    + '<meta property="article:tag" content="kickjs"><meta property="article:tag" content="nodejs">'
    + '<meta property="og:locale:alternate" content="fr_FR"><meta property="og:locale:alternate" content="de_DE"><meta property="article:author" content="Site">')
})

test('a page without its own document keeps one viewport: its own over the default (#1047)', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<cl-head><meta name="viewport" content="width=500"></cl-head><h1>x</h1>' }) })
  const html = await get(h)
  expect(html.match(/name="viewport"/g)).toHaveLength(1)
  expect(html).toContain('<meta name="viewport" content="width=500">')
})

test("a site's viewport tag replaces the default one of a page without its own document, and the page's still wins", async () => {
  const tags: HeadTag[] = [['meta', { name: 'viewport', content: 'width=device-width, viewport-fit=cover' }]]
  const plain = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<h1>x</h1>' }) }, { head: { tags } })
  const html = await get(plain)
  expect(html.match(/name="viewport"/g)).toHaveLength(1)
  expect(html).toContain('<meta charset="utf-8"><meta name="viewport" content="width=device-width, viewport-fit=cover">')
  const own = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<cl-head><meta name="viewport" content="width=500"></cl-head><h1>x</h1>' }) }, { head: { tags } })
  expect((await get(own)).match(/<meta name="viewport"[^>]*>/g)).toEqual(['<meta name="viewport" content="width=500">'])
})

// #1063 review: a client route's shell has its page's own viewport, after the site's (or the default): the router falls
// back to that first one when it swaps in a page without its own.
test("a client route's shell has its page's own viewport after the site's", async () => {
  const tags: HeadTag[] = [['meta', { name: 'viewport', content: 'width=device-width, viewport-fit=cover' }]]
  const shell = async (render: string) => {
    const h = createHandler({ '/src/pages/app.tscl': async () => ({ render: () => render }) }, { modes: { '/app': 'client' }, client: { '/app': '/r.js' }, head: { tags } })
    return ((await (await h.fetch(new Request('http://x/app'))).text()).match(/<meta name="viewport"[^>]*>/g))
  }
  expect(await shell('<h1>x</h1>')).toEqual(['<meta name="viewport" content="width=device-width, viewport-fit=cover">'])
  expect(await shell('<cl-head><meta name="viewport" content="width=500"></cl-head><h1>x</h1>')).toEqual(['<meta name="viewport" content="width=device-width, viewport-fit=cover">', '<meta name="viewport" content="width=500">'])
})

test('#1188: meta tags with the same name and a different media are kept apart (light and dark theme-color)', async () => {
  const light: HeadTag = ['meta', { name: 'theme-color', content: '#fff', media: '(prefers-color-scheme: light)' }]
  const dark: HeadTag = ['meta', { name: 'theme-color', content: '#000', media: '(prefers-color-scheme: dark)' }]
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('') }) }, { head: { tags: [light, dark] } })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)">')
})

test('#1188: a page tag replaces the one with the same name and media; one without media replaces only the one without', async () => {
  const page = doc('<meta name="theme-color" content="#eee"><meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)">',
    '<cl-head><meta name="theme-color" content="#111" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="red"></cl-head>')
  const site: HeadTag[] = [['meta', { name: 'theme-color', content: 'blue', media: '(prefers-color-scheme: light)' }], ['meta', { name: 'theme-color', content: 'green', media: 'print' }]]
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => page }) }, { head: { tags: site } })
  expect(headOf(await get(h))).toBe('<meta charset="utf-8"><meta name="theme-color" content="red"><meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#111" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="green" media="print">')
})

// #1070: site.lang is the default document's language (and so the client-route shell's, which copies its <html>)
test('#1070: a page without its own document gets site.lang, else en; a page\'s own <html lang> wins', async () => {
  const page = (html: string) => ({ '/src/pages/index.tscl': async () => ({ render: () => html }) })
  const get = async (h: ReturnType<typeof createHandler>) => (await h.fetch(new Request('http://x.test/'))).text()
  expect(await get(createHandler(page('<h1>x</h1>'), { site: { url: 'https://x.test', lang: 'sw' } }))).toMatch(/^<!doctype html><html lang="sw"><head>/)
  expect(await get(createHandler(page('<h1>x</h1>'), {}))).toMatch(/^<!doctype html><html lang="en"><head>/)
  expect(await get(createHandler(page('<h1>x</h1>'), { site: { url: 'https://x.test', lang: '"><script>' } }))).toMatch(/^<!doctype html><html lang="&quot;&gt;&lt;script&gt;"><head>/)
  expect(await get(createHandler(page('<html lang="fr"><head><title>t</title></head><body>x</body></html>'), { site: { url: 'https://x.test', lang: 'sw' } }))).toContain('<html lang="fr">')
})

test("#850·5: a page's <cl-head> tags win over its layout's, whichever comes first in the document", async () => {
  // The layout's <cl-head> after its <slot /> (the page's content): document order would let the layout win.
  const page = doc('', '<main><cl-head data-cl-page><title>Page</title><meta name="description" content="page"></cl-head><p>body</p></main><cl-head><title>Layout</title><meta name="description" content="layout"><meta name="author" content="org"></cl-head>')
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => page }) }, {})
  const html = await get(h)
  expect(headOf(html)).toBe('<meta charset="utf-8"><title>Page</title><meta name="description" content="page"><meta name="author" content="org">')
  expect(html).not.toContain('data-cl-page')
})

test('#850·5: <title template> wraps a page title in the site template now; template="false" keeps it as written', async () => {
  const of = async (title: string) => headOf(await get(createHandler({ '/src/pages/index.tscl': async () => ({ render: () => `<cl-head data-cl-page>${title}</cl-head><h1>x</h1>` }) }, { head: { titleTemplate: '%s · Site' } })))
  expect(await of('<title template>Pricing</title>')).toContain('<title>Pricing · Site</title>')
  expect(await of('<title template="false">Pricing</title>')).toContain('<title>Pricing</title>')
})

test('#850·5 (0.38): the site template wraps a page\'s own <title> by default, with no dev warning; a layout\'s stays as written', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const page = async (head: string) => headOf(await get(createHandler({ '/src/pages/index.tscl': async () => ({ render: () => head }) }, { dev: true, head: { titleTemplate: '%s · Site' } })))
    expect(await page('<cl-head data-cl-page><title>Pricing</title></cl-head><h1>x</h1>')).toContain('<title>Pricing · Site</title>')
    expect(await page('<cl-head><title>Layout</title></cl-head><h1>x</h1>')).toContain('<title>Layout</title>')
    expect(warn.mock.calls.filter(([m]) => /title/.test(String(m)))).toHaveLength(0)
  } finally { warn.mockRestore() }
})

test("#1956: an inline script holding '<!--' before a <cl-head> doesn't hide it: the head block still moves into <head>", async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => "<html><head><title>A</title></head><body><script>const s = '<!--'</script><cl-head><meta name=\"description\" content=\"moved\"></cl-head><p><!--[0-->x<!--]--></p></body></html>" }) })
  const html = await (await h.fetch(new Request('http://x/'))).text()
  expect(html).toMatch(/<head>[\s\S]*<meta name="description" content="moved">[\s\S]*<\/head>/)
  expect(html).not.toContain('<cl-head>')
})
