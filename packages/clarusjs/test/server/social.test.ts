// #116: canonical URLs and social cards from site.url.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const doc = (head: string, body = '') => `<html><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`
const headOf = async (h: ReturnType<typeof createHandler>, path = '/') => /<head>([\s\S]*)<\/head>/.exec(await (await h.fetch(new Request(`http://x${path}`))).text())![1]!

test('with site.url every page gets a canonical URL and social tags, from its title (without the template) and description', async () => {
  const h = createHandler({ '/src/pages/guide/intro.tscl': async () => ({ render: () => doc('<title>Intro &amp; "more"</title><meta name="description" content="About it">') }) }, {
    base: '/docs/', head: { titleTemplate: '%s · Site' }, site: { url: 'https://example.com', name: 'Site', image: '/og.png' },
  })
  const head = await headOf(h, '/guide/intro')
  expect(head).toContain('<title>Intro &amp; "more" · Site</title>')
  expect(head).toContain('<link rel="canonical" href="https://example.com/docs/guide/intro">')
  expect(head).toContain('<meta property="og:title" content="Intro &amp; &quot;more&quot;">')
  expect(head).toContain('<meta property="og:description" content="About it">')
  expect(head).toContain('<meta property="og:url" content="https://example.com/docs/guide/intro">')
  expect(head).toContain('<meta property="og:type" content="website">')
  expect(head).toContain('<meta property="og:site_name" content="Site">')
  expect(head).toContain('<meta property="og:image" content="https://example.com/docs/og.png">')
  expect(head).toContain('<meta name="twitter:card" content="summary_large_image">')
})

test('page tags win; a relative page image is made absolute; no image means a summary card', async () => {
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>', '<cl-head><meta property="og:type" content="article"><meta property="og:image" content="img/a.png"></cl-head>') }),
    '/src/pages/plain.tscl': async () => ({ render: () => doc('<title>Plain</title>') }),
  }, { site: { url: 'https://example.com/' } })
  const home = await headOf(h)
  expect(home).toContain('<meta property="og:type" content="article">')
  expect(home).not.toContain('content="website"')
  expect(home).toContain('<meta property="og:image" content="https://example.com/img/a.png">')
  expect(home).toContain('<link rel="canonical" href="https://example.com/">')
  expect(await headOf(h, '/plain')).toContain('<meta name="twitter:card" content="summary">')
})

test('without site.url nothing is added, but a relative og:image is an error instead of a broken card', async () => {
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>') }),
    '/src/pages/card.tscl': async () => ({ render: () => doc('<title>Card</title>', '<cl-head><meta property="og:image" content="/a.png"></cl-head>') }),
  })
  expect(await headOf(h)).not.toContain('canonical')
  const res = await h.fetch(new Request('http://x/card'))
  expect(res.status).toBe(500)
})

test('the canonical URL is the same with or without a trailing slash', async () => {
  const h = createHandler({ '/src/pages/a.tscl': async () => ({ render: () => doc('<title>A</title>') }) }, { site: { url: 'https://example.com' } })
  expect(await headOf(h, '/a/')).toContain('<link rel="canonical" href="https://example.com/a">')
})

test('a request path that looks like a URL stays a path on the site (no canonical poisoning)', async () => {
  const h = createHandler({ '/src/pages/[a]/[b].tscl': async () => ({ render: () => doc('<title>T</title>') }) }, {
    modes: { '/[a]/[b]': 'server' }, site: { url: 'https://example.com' },
  })
  const head = await headOf(h, '/https:/evil.com')
  expect(head).toContain('<link rel="canonical" href="https://example.com/https:/evil.com">')
  expect(head).not.toContain('https://evil.com')
})

test('review: an og:image already under the base (as a template writes it now) gets it once, not twice', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>', '<cl-head><meta property="og:image" content="/docs/og.png"></cl-head>') }) }, {
    base: '/docs/', site: { url: 'https://example.com', name: 'Site' },
  })
  expect(await headOf(h, '/')).toContain('<meta property="og:image" content="https://example.com/docs/og.png">')
})

test('#852: the 404 and 500 pages are noindex with no canonical or og:url, whatever URL shows them', async () => {
  const h = createHandler({
    '/src/pages/404.tscl': async () => ({ render: () => doc('<title>Not found</title>') }),
    '/src/pages/500.tscl': async () => ({ render: () => doc('<title>Error</title>') }),
    '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>') }),
  }, { site: { url: 'https://example.com' } })
  for (const path of ['/404', '/500', '/missing/page']) {
    const head = await headOf(h, path)
    expect(head, path).toContain('<meta name="robots" content="noindex">')
    expect(head, path).not.toContain('rel="canonical"')
    expect(head, path).not.toContain('og:url')
  }
  expect(await headOf(h)).not.toContain('noindex')
  // without site.url too; a page's own robots tag wins
  const bare = createHandler({ '/src/pages/404.tscl': async () => ({ render: () => doc('<title>Not found</title>', '<cl-head><meta name="robots" content="noindex, nofollow"></cl-head>') }) })
  expect(await headOf(bare, '/404')).toContain('<meta name="robots" content="noindex, nofollow">')
  expect(await headOf(bare, '/404')).not.toContain('content="noindex">')
})

test('#852: a page without a title gets no empty og:title (a card with a blank title)', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => doc('<meta name="description" content="About">') }) }, { site: { url: 'https://example.com' } })
  const head = await headOf(h)
  expect(head).not.toContain('og:title')
  expect(head).toContain('<meta property="og:description" content="About">')
})

// #852·4: the site's card image with its size and alt (site.image's object form, or a local file's size the build read),
// so Facebook can show it on the first share and the card's picture has a text alternative. A page's own og:image
// carries none of the site's: its size and alt are its own to set.
test('#852·4: site.image as { url, width, height, alt } writes og:image:width, height, alt and twitter:image:alt', async () => {
  const h = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => doc('<title>Home</title>') }),
    '/src/pages/own.tscl': async () => ({ render: () => doc('<title>Own</title>', '<cl-head><meta property="og:image" content="/own.png"></cl-head>') }),
  }, { site: { url: 'https://example.com', image: { url: '/og.png', width: 1200, height: 630, alt: 'The "logo" & name' } } })
  const home = await headOf(h)
  expect(home).toContain('<meta property="og:image" content="https://example.com/og.png">')
  expect(home).toContain('<meta property="og:image:width" content="1200">')
  expect(home).toContain('<meta property="og:image:height" content="630">')
  expect(home).toContain('<meta property="og:image:alt" content="The &quot;logo&quot; &amp; name">')
  expect(home).toContain('<meta name="twitter:image:alt" content="The &quot;logo&quot; &amp; name">')
  const own = await headOf(h, '/own')
  expect(own).toContain('<meta property="og:image" content="https://example.com/own.png">')
  expect(own).not.toContain('og:image:width')
  expect(own).not.toContain('image:alt')
})

test('#1942: a page answering with an error status (status(404) in its load()) is noindex with no canonical or og:url', async () => {
  const site = (code: number) => createHandler({ '/src/pages/item/[id].tscl': async () => ({ render: () => doc('<title>Item</title>') }) }, {
    modes: { '/item/*': 'server' },
    site: { url: 'https://example.com' },
    data: { '/src/pages/item/[id].load.ts': async () => ({ load: ({ status }: { status: (n: number) => void }) => { if (code !== 200) status(code); return {} } }) },
  } as never)
  const gone = await headOf(site(404), '/item/9')
  expect(gone).toContain('<meta name="robots" content="noindex">')
  expect(gone).not.toContain('rel="canonical"')
  expect(gone).not.toContain('og:url')
  const ok = await headOf(site(200), '/item/9')
  expect(ok).not.toContain('noindex')
  expect(ok).toContain('<link rel="canonical" href="https://example.com/item/9">')
})

test("#1952: og:title follows the winning title: the page's <cl-head> title over its layout's", async () => {
  const h = createHandler({ '/src/pages/a.tscl': async () => ({ render: () => doc('', '<cl-head><title>Layout</title></cl-head><cl-head data-cl-page><title>Page</title></cl-head><h1>A</h1>') }) }, {
    site: { url: 'https://example.com' },
  })
  const head = await headOf(h, '/a')
  expect(head).toContain('<title>Page</title>')
  expect(head).toContain('<meta property="og:title" content="Page">')
})

test('#1953: keys come from real attributes only; rel="Canonical" is keyed; a relative og:image resolves against the page URL', async () => {
  const h = createHandler({
    '/src/pages/guide/intro.tscl': async () => ({ render: () => doc('<title>Intro</title><meta name="description" content="site"><link rel="Canonical" href="https://example.com/old">', '<cl-head><meta property="og:image" content="img/a.png"><meta property="og:see_also" content="a name=description b"><link rel="canonical" href="https://example.com/new"></cl-head>') }),
  }, { site: { url: 'https://example.com' } })
  const head = await headOf(h, '/guide/intro')
  expect(head).toContain('<meta property="og:image" content="https://example.com/guide/img/a.png">')
  expect(head).toContain('<meta name="description" content="site">') // not replaced by the og:see_also meta
  expect(head).toContain('<meta property="og:see_also" content="a name=description b">')
  expect(head.match(/rel="canonical"/gi)).toHaveLength(1)
  expect(head).toContain('<link rel="canonical" href="https://example.com/new">')
})

test('#1954: any status page (/403, /410) is noindex with no canonical, as /404 and /500 are', async () => {
  const h = createHandler({
    '/src/pages/403.tscl': async () => ({ render: () => doc('<title>Forbidden</title>') }),
    '/src/pages/4040.tscl': async () => ({ render: () => doc('<title>Not a status</title>') }),
  }, { site: { url: 'https://example.com' } })
  const forbidden = await headOf(h, '/403')
  expect(forbidden).toContain('<meta name="robots" content="noindex">')
  expect(forbidden).not.toContain('rel="canonical"')
  expect(await headOf(h, '/4040')).not.toContain('noindex')
})
