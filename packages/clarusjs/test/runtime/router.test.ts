// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableCSSFileLoading":true,"handleDisabledFileLoadingAsSuccess":true}}
// (a <link> fires load there, as in a browser: the router waits for new sheets, #1678 review)
// #33: the client router renders client routes in the browser.
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest'
// happy-dom has no HTMLElement#nonce, which every browser has (the router reads it, scripts.ts)
if (!('nonce' in HTMLElement.prototype)) Object.defineProperty(HTMLElement.prototype, 'nonce', { get() { return (this as Element).getAttribute('nonce') ?? '' }, set(v: string) { (this as Element).setAttribute('nonce', v) } })
import { matchRoute, show, swapIn } from '../../src/runtime/router.ts'
import { stringify } from '../../src/runtime/serialize.ts'
import { onNavigate } from '../../src/runtime/navigate.ts'

// The shell's route table element: the server always sets data-title (the title template, '%s' without one).
// Added after the router module loads, so the router doesn't start on its own here.
const shell = Object.assign(document.createElement('script'), { id: 'cl-routes' })
shell.dataset.title = '%s'
document.head.append(shell)

// swapIn() takes the parsed page
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const now = () => true // isCurrent: no newer navigation
const table = [{ p: '/app', r: '/render/app.js' }, { p: '/app/[id]', r: '/render/app-id.js' }]
// show()'s URL and its match in the route table (the router matches before it shows)
const at = (href: string, routes = table) => [new URL(href), matchRoute(routes, new URL(href).pathname)!] as const
// The data file: [build id, props], null with no build (dev)
const data = (props: object) => `[null,${stringify(props)}]`
beforeEach(() => { vi.stubGlobal('fetch', async () => new Response(data({}))) })
afterEach(() => { vi.unstubAllGlobals(); document.head.innerHTML = ''; document.head.append(shell); document.body.innerHTML = ''; delete (globalThis as { __clAttach?: unknown }).__clAttach })

test('matchRoute: same grammar as the server; trailing slash and %-escapes handled', () => {
  expect(matchRoute(table, '/app')).toEqual({ r: '/render/app.js', params: {} })
  expect(matchRoute(table, '/app/a%20b/')).toEqual({ r: '/render/app-id.js', params: { id: 'a b' } })
  expect(matchRoute(table, '/app/1/2')).toBeUndefined()
  expect(matchRoute(table, '/other')).toBeUndefined()
  expect(matchRoute(table, '/app/%E0%A4%A')).toBeUndefined()
})

// #1530: catch-all client routes, matched as the server matches them. The table comes in the server's order.
const rest = [
  { p: '/', r: 'home' },
  { p: '/docs/intro', r: 'intro' },
  { p: '/docs/[page]', r: 'param' },
  { p: '/docs/guide/[...slug]', r: 'guide' },
  { p: '/docs/[...slug]', r: 'rest' },
  { p: '/docs/[[...slug]]', r: 'optional' },
  { p: '/[[...all]]', r: 'all' },
]
test('#1530: matchRoute: a last [...k] takes the rest of the path, decoded and joined with /', () => {
  const table = [{ p: '/docs/[...slug]', r: 'rest' }]
  expect(matchRoute(table, '/docs/a')).toEqual({ r: 'rest', params: { slug: 'a' } })
  expect(matchRoute(table, '/docs/a/b/c/')).toEqual({ r: 'rest', params: { slug: 'a/b/c' } })
  expect(matchRoute(table, '/docs/a%20b/c/d')).toEqual({ r: 'rest', params: { slug: 'a b/c/d' } })
  expect(matchRoute(table, '/docs/a%20b/c%2Fd')).toBeUndefined() // an escaped slash names no route, as on the server (#896·9)
  for (const no of ['/docs', '/docs/', '/docs/a//b', '/docs/%E0%A4%A/b', '/other/a']) expect(matchRoute(table, no), no).toBeUndefined()
})
test('#1530: matchRoute: [[...k]] also matches its folder, with ""', () => {
  const table = [{ p: '/docs/[[...slug]]', r: 'optional' }, { p: '/[[...all]]', r: 'all' }]
  expect(matchRoute(table, '/docs')).toEqual({ r: 'optional', params: { slug: '' } })
  expect(matchRoute(table, '/docs/')).toEqual({ r: 'optional', params: { slug: '' } })
  expect(matchRoute(table, '/docs/a/b')).toEqual({ r: 'optional', params: { slug: 'a/b' } })
  expect(matchRoute(table, '/')).toEqual({ r: 'all', params: { all: '' } })
  expect(matchRoute(table, '/x/y')).toEqual({ r: 'all', params: { all: 'x/y' } })
})
test('#1530: matchRoute: a literal beats [param], which beats [...k], which beats [[...k]]', () => {
  const r = (path: string) => matchRoute(rest, path)?.r
  expect(['/', '/docs/intro', '/docs/x', '/docs/guide/a', '/docs/x/y', '/docs', '/elsewhere/a'].map(r)).toEqual(['home', 'intro', 'param', 'guide', 'rest', 'optional', 'all'])
  expect(matchRoute(rest, '/docs/guide')).toEqual({ r: 'param', params: { page: 'guide' } })
})

test('show() loads the render module and the data, swaps the document, and attaches islands', async () => {
  const attach = vi.fn()
  ;(globalThis as { __clAttach?: unknown }).__clAttach = attach
  const load = vi.fn(async () => ({ render: (p: { id: string; when: Date }) => `<!doctype html><html><head><title>Item ${p.id}</title></head><body><h1>${p.id} ${p.when.getUTCFullYear()}</h1><cl-island c="x"></cl-island></body></html>` }))
  const get = vi.fn(async () => new Response(data({ id: '7', when: new Date(0) })))
  vi.stubGlobal('fetch', get)
  expect(await show(...at('http://x/app/7/'), now, undefined, load)).toBe(true)
  expect(load).toHaveBeenCalledWith('/render/app-id.js')
  expect(get).toHaveBeenCalledWith('/app/7/__data.json', { signal: undefined, redirect: 'manual' })
  expect(document.title).toBe('Item 7')
  expect(document.body.querySelector('h1')!.textContent).toBe('7 1970')
  expect(attach).toHaveBeenCalledWith(document.body, 0) // the first render: not a navigation (see #905 below)
})

// #1043: a built site's data is [build id, props]. The first render takes it whatever the id (a cached shell with
// newer data would otherwise reload forever); see "from another build" below for navigations.
test('the first render takes [build, props] data, whatever its build', async () => {
  shell.dataset.build = 'A'
  onTestFinished(() => { delete shell.dataset.build })
  vi.stubGlobal('fetch', async () => new Response(`["B",${stringify({ n: 1, when: new Date(0) })}]`))
  const load = async () => ({ render: (p: { n: number; when: Date }) => `<html><body><h1>${p.n} ${p.when.getUTCFullYear()}</h1></body></html>` })
  expect(await show(...at('http://x/app'), now, undefined, load)).toBe(true)
  expect(document.body.querySelector('h1')!.textContent).toBe('1 1970')
})

test('#1893: the router renders a page as the server does, as a page (l: 1), so its props are never attributes', async () => {
  const opts: unknown[] = []
  const load = async () => ({ render: (_p: object, _s: undefined, o: unknown) => (opts.push(o), '<html><body><p>x</p></body></html>') })
  await show(...at('http://x/app'), now, undefined, load)
  expect(opts).toEqual([expect.objectContaining({ l: 1 })])
})

test('#1966: the layouts get the path as the server gives it: without the base or a trailing slash', async () => {
  const opts: { route: { path: string } }[] = []
  const load = async () => ({ render: (_p: object, _s: undefined, o: { route: { path: string } }) => (opts.push(o), '<html><body><p>x</p></body></html>') })
  shell.dataset.base = '/docs/'
  try {
    const under = [{ p: '/docs/app', r: '/render/app.js' }]
    await show(...at('http://x/docs/app/', under), now, undefined, load as never)
    await show(...at('http://x/docs/app', under), now, undefined, load as never)
  } finally { delete shell.dataset.base }
  expect(opts.map((o) => o.route.path)).toEqual(['/app', '/app'])
})

test('#838: show() awaits an async render (a page with @await outside islands)', async () => {
  const load = async () => ({ render: async () => '<html><head><title>t</title></head><body><p>done</p></body></html>' })
  expect(await show(...at('http://x/app'), now, undefined, load)).toBe(true)
  expect(document.body.innerHTML).toBe('<p>done</p>')
})

// #1493: a data request the server answered with an error rejects with its status: under 500 (a missing page) the
// navigator loads the page normally and reports nothing (as fragments, #904); a 500 (the page threw) is reported as
// well (#1512 review).
test('show() leaves other routes alone, and a failed data request rejects with its status', async () => {
  expect(matchRoute(table, '/elsewhere')).toBeUndefined() // not taken over
  const get = async () => new Response('nope', { status: 500 })
  vi.stubGlobal('fetch', get)
  await expect(show(...at('http://x/app'), now, undefined, async () => ({ render: () => '' }))).rejects.toBe(500)
})

test('review: the rendered <html> attributes replace the old ones (lang, dir)', async () => {
  document.documentElement.setAttribute('data-old', 'x')
  const load = async () => ({ render: () => '<html lang="ar" dir="rtl"><head><title>t</title></head><body><p>x</p></body></html>' })
  await show(...at('http://x/app'), now, undefined, load)
  expect(document.documentElement.getAttribute('lang')).toBe('ar')
  expect(document.documentElement.getAttribute('dir')).toBe('rtl')
  expect(document.documentElement.hasAttribute('data-old')).toBe(false)
  await show(...at('http://x/app'), now, undefined, async () => ({ render: () => '<html lang="en"><body></body></html>' }))
  expect(document.documentElement.getAttribute('lang')).toBe('en')
  expect(document.documentElement.hasAttribute('dir')).toBe(false)
})

test('review: a navigation that is no longer current never touches the document', async () => {
  let current = 'second'
  const slow = show(...at('http://x/app/1'), () => current === 'first', undefined, async () => {
    await new Promise((r) => setTimeout(r, 20))
    return { render: () => '<p>first</p>' }
  })
  await show(...at('http://x/app/2'), () => current === 'second', undefined, async () => ({ render: () => '<p>second</p>' }))
  expect(await slow).toBe(false)
  expect(document.body.textContent).toBe('second')
})

test('#1493: a missing page (404 data) loads normally (rejects with 404)', async () => {
  const get = async () => new Response('Not Found', { status: 404 })
  vi.stubGlobal('fetch', get)
  await expect(show(...at('http://x/app/9'), now, undefined, async () => ({ render: () => '' }))).rejects.toBe(404)
})

// #1496: a guard that redirects the data request: the target's data isn't this route's, so the page loads normally
// (the redirect isn't followed, #1543: rejects with the opaque redirect's status, 0: under 500, nothing reported) and
// the browser follows the redirect.
test('#1496: a redirected data request loads normally and renders nothing', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 0, type: 'opaqueredirect', text: async () => stringify({ other: 1 }) }))
  const render = vi.fn(() => '<p>wrong</p>')
  await expect(show(...at('http://x/app'), now, undefined, async () => ({ render }))).rejects.toBe(0)
  expect(render).not.toHaveBeenCalled()
})

// #1493: the first render still tells a missing page (the site's 404 page) from a failure (its 500 page).
for (const [status, page] of [[404, '404'], [500, '500']] as const) {
  test(`#1493: a first render whose data is a ${status} shows the site's ${page} page`, async () => {
    vi.resetModules()
    history.replaceState(null, '', '/app/9')
    const routes = Object.assign(document.createElement('script'), { id: 'cl-routes', textContent: JSON.stringify(table) })
    routes.dataset.title = '%s'
    routes.dataset.base = '/'
    shell.remove()
    document.head.append(routes)
    const got: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      got.push(url)
      return url.endsWith('__data.json') ? new Response('', { status }) : new Response(`<html><body><h1>page ${url}</h1></body></html>`)
    })
    try {
      await import('../../src/runtime/router.ts?first=' + status)
      await vi.waitFor(() => expect(document.body.textContent).toBe(`page /${page}`))
      expect(got).toEqual(['/app/9/__data.json', `/${page}`])
    } finally {
      routes.remove()
      history.replaceState(null, '', '/')
    }
  })
}

// #1949: a guard's 403 or 410 shows the site's page for it when there is one, else its 500 page.
for (const [status, has, shown] of [[403, true, ['403']], [410, false, ['410', '500']]] as const) {
  test(`#1949: a first render whose data is a ${status} shows ${has ? 'its own' : 'the 500'} page`, async () => {
    vi.resetModules()
    history.replaceState(null, '', '/app/9')
    const routes = Object.assign(document.createElement('script'), { id: 'cl-routes', textContent: JSON.stringify(table) })
    routes.dataset.title = '%s'
    routes.dataset.base = '/'
    shell.remove()
    document.head.append(routes)
    const got: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      got.push(url)
      if (url.endsWith('__data.json')) return new Response('', { status })
      return url === `/${status}` && !has ? new Response('', { status: 404 }) : new Response(`<html><body><h1>page ${url}</h1></body></html>`)
    })
    try {
      await import('../../src/runtime/router.ts?first=' + status)
      await vi.waitFor(() => expect(document.body.textContent).toBe(`page /${shown.at(-1)}`))
      expect(got).toEqual(['/app/9/__data.json', ...shown.map((p) => `/${p}`)])
    } finally {
      routes.remove()
      history.replaceState(null, '', '/')
    }
  })
}

// #1545: a guarded client route's data redirects a visitor who may not see it (a guard's sign-in page). The router
// doesn't follow it as data (#1543); on the first render, it opens the data's address, so the browser follows the
// redirect itself: to any origin (an external sign-in page needs no CORS), as a full load would (#1587 review).
test('#1545: a first render whose data redirects opens it, for the browser to follow', async () => {
  vi.resetModules()
  history.replaceState(null, '', '/app/9')
  const routes = Object.assign(document.createElement('script'), { id: 'cl-routes', textContent: JSON.stringify(table) })
  routes.dataset.title = '%s'
  routes.dataset.base = '/'
  shell.remove()
  document.head.append(routes)
  const got: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    got.push(`${url} ${init?.redirect ?? 'follow'}`)
    return init?.redirect === 'manual' ? { ok: false, status: 0, type: 'opaqueredirect' } : { ok: true, status: 200, url: 'https://x.test/login?next=%2Fapp%2F9' }
  })
  const replace = vi.spyOn(location, 'replace').mockImplementation(() => {})
  try {
    await import('../../src/runtime/router.ts?first=' + 'redirect')
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/app/9/__data.json'))
    expect(got).toEqual(['/app/9/__data.json manual']) // no fetch of the target: it may be another origin's
  } finally {
    replace.mockRestore()
    routes.remove()
    history.replaceState(null, '', '/')
  }
})

// #1587 review: a navigation taken over while the first render's data is fetched wins; its redirect is dropped.
test('#1545: a first-render redirect found after a newer navigation started is dropped', async () => {
  vi.resetModules()
  let current = 0
  const real = await import('../../src/runtime/navigate.ts')
  vi.doMock('../../src/runtime/navigate.ts', () => ({ ...real, get latest() { return current } }))
  history.replaceState(null, '', '/app/9')
  const routes = Object.assign(document.createElement('script'), { id: 'cl-routes', textContent: JSON.stringify(table) })
  routes.dataset.title = '%s'
  routes.dataset.base = '/'
  shell.remove()
  document.head.append(routes)
  let followed!: () => void
  vi.stubGlobal('fetch', async () => {
    await new Promise<void>((done) => (followed = done))
    return { ok: false, status: 0, type: 'opaqueredirect' }
  })
  const replace = vi.spyOn(location, 'replace').mockImplementation(() => {})
  try {
    await import('../../src/runtime/router.ts?first=' + 'stale')
    await vi.waitFor(() => expect(followed).toBeTypeOf('function'))
    current = 1 // the visitor clicked a link meanwhile
    followed()
    await new Promise((r) => setTimeout(r, 20))
    expect(replace).not.toHaveBeenCalled()
  } finally {
    vi.doUnmock('../../src/runtime/navigate.ts')
    replace.mockRestore()
    routes.remove()
    history.replaceState(null, '', '/')
  }
})

test('review: under a base, the route table holds browser paths and data stays under the base', async () => {
  const based = [{ p: '/docs/app/[id]', r: '/docs/r.js' }]
  const get = vi.fn(async () => new Response(data({})))
  vi.stubGlobal('fetch', get)
  expect(await show(...at('http://x/docs/app/7', based), now, undefined, async () => ({ render: () => '<p>ok</p>' }))).toBe(true)
  expect(get).toHaveBeenCalledWith('/docs/app/7/__data.json', { signal: undefined, redirect: 'manual' })
})

test('#40: the router keeps the head (its stylesheets stay); it updates the title and runs the inline head scripts once', async () => {
  document.head.innerHTML = '<link rel="stylesheet" href="/site.css"><title>Old</title>'
  document.head.append(shell)
  const render = () => '<html><head><title>New</title><script>window.__ran = 1</script></head><body><p>x</p></body></html>'
  await show(...at('http://x/app'), now, undefined, async () => ({ render }))
  expect(document.title).toBe('New')
  expect(document.head.querySelector('link[href="/site.css"]')).not.toBeNull()
  expect(document.head.querySelectorAll('script:not(#cl-routes)')).toHaveLength(0) // run once, then removed (Playwright checks they run)
})

test('show() applies the title template the shell carries on #cl-routes', async () => {
  shell.dataset.title = '%s · Site'
  await show(...at('http://x/app'), now, undefined, async () => ({ render: () => '<html><head><title>Page</title></head><body></body></html>' }))
  expect(document.title).toBe('Page · Site')
  shell.dataset.title = '%s'
})

test('#192: a redirected __data.json request (the server sent the page) is an error: the page then loads normally', async () => {
  const html = async () => new Response('<!doctype html><html><body><p>moved</p></body></html>', { headers: { 'content-type': 'text/html' } })
  vi.stubGlobal('fetch', html)
  await expect(show(...at('http://x/app'), now, undefined, async () => ({ render: () => '<p>x</p>' }))).rejects.toThrow()
})

test('#196: swapIn() puts a whole page in: body, <html> attributes, title, islands (inline scripts: e2e)', async () => {
  const attach = vi.fn()
  ;(globalThis as { __clAttach?: unknown }).__clAttach = attach
  await swapIn(doc('<html lang="en"><head><title>Page not found · Site</title></head><body><h1>Gone</h1></body></html>'))
  expect(document.title).toBe('Page not found · Site') // as written; show() passes the title template
  expect(document.documentElement.lang).toBe('en')
  expect(document.body.innerHTML).toBe('<h1>Gone</h1>')
  expect(attach).toHaveBeenCalledWith(document.body, 0)
})

// #905: the first render is the page's load: the loader doesn't move focus or announce the title (navigated: 0), and
// the #hash the browser looked for before the page was in is gone to now. Once a navigation is taken over, each swap is
// one (navigated: 1) and the navigation does its own scroll.
test('#905: the first render is no navigation and goes to its #hash; later swaps are navigations', async () => {
  const attach = vi.fn()
  ;(globalThis as { __clAttach?: unknown }).__clAttach = attach
  const replace = vi.fn()
  vi.stubGlobal('location', { href: 'http://x/app#part', hash: '#part', replace })
  const page = () => doc('<html><head><title>App</title></head><body><h1 id="part">App</h1></body></html>')
  await swapIn(page())
  expect(attach).toHaveBeenLastCalledWith(document.body, 0)
  expect(replace).toHaveBeenCalledWith('#part')
  vi.stubGlobal('location', { href: 'http://x/app', hash: '', replace })
  await swapIn(page())
  expect(replace).toHaveBeenCalledTimes(1) // no #hash, nothing to go to
  // A navigation taken over (a link to /app#part): its swap is one, and its scroll the navigation's own.
  vi.stubGlobal('location', { href: 'http://x/app#part', hash: '#part', replace })
  let handler!: () => Promise<void>
  const e = {
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
    destination: { url: 'http://x/app#part', sameDocument: false }, signal: new AbortController().signal,
    scroll: () => {}, intercept: (options: { handler(): Promise<void> }) => { handler = options.handler },
  }
  onNavigate(e as never, () => () => swapIn(page()))
  await handler()
  expect(attach).toHaveBeenLastCalledWith(document.body, new Map()) // navigated, nothing kept (#903·10)
  expect(replace).toHaveBeenCalledTimes(1)
})

// #1063 review: the viewport followed the first page across client navigation. The shell has the site's viewport, then
// the page's own if it sets one (server/head.ts); a swap sets the page's own from the next page, else the site's.
test("swapIn() puts in the next page's viewport, or the site's for a page without one", async () => {
  const meta = (content: string) => Object.assign(document.createElement('meta'), { name: 'viewport', content })
  document.head.prepend(meta('width=device-width'), meta('width=500'))
  const viewport = () => [...document.head.querySelectorAll('meta[name=viewport]')].map((m) => m.getAttribute('content'))
  expect(viewport()).toEqual(['width=device-width', 'width=500'])
  // the first swap is the shell's own page, which sets the viewport the shell copied
  await swapIn(doc('<html><head><title>A</title><meta name="viewport" content="width=500"></head><body><h1>A</h1></body></html>'))
  expect(viewport()).toEqual(['width=device-width', 'width=500'])
  await swapIn(doc('<html><head><title>B</title></head><body><h1>B</h1></body></html>'))
  expect(viewport().at(-1)).toBe('width=device-width')
  await swapIn(doc('<html><head><title>C</title></head><body><cl-head><meta name="viewport" content="width=600"></cl-head><h1>C</h1></body></html>'))
  expect(viewport().at(-1)).toBe('width=600')
  await swapIn(doc('<html><head><title>D</title><meta name="viewport" content="width=700"></head><body><h1>D</h1></body></html>'))
  expect(viewport()).toEqual(['width=device-width', 'width=700'])
  // a shell whose first page had none: the page's own is added after the site's
  document.head.querySelectorAll('meta[name=viewport]')[1]!.remove()
  await swapIn(doc('<html><head><title>D2</title></head><body><h1>D2</h1></body></html>'))
  expect(viewport()).toEqual(['width=device-width'])
  await swapIn(doc('<html><head><title>E</title></head><body><cl-head><meta name="viewport" content="width=800"></cl-head></body></html>'))
  expect(viewport()).toEqual(['width=device-width', 'width=800'])
})

// #1074: a client route's <cl-head> stayed in the body, and <head> kept the first page's description, canonical and
// social tags. Its tags go into <head> as on a full load (server/head.ts), replacing the same keyed tags; the next
// navigation takes them out again. What they replaced isn't put back (the shell's tags are the first page's own).
test('#1074: a client navigation moves the page\'s <cl-head> tags into <head>, replacing keyed tags', async () => {
  document.head.insertAdjacentHTML('beforeend', '<meta name="description" content="Site"><meta property="og:site_name" content="Site"><link rel="icon" href="/site.ico">')
  const page = (name: string, extra = '') => ({ render: () => `<html><head><title>${name}</title></head><body><cl-head><meta name="description" content="${name} page"><link rel="canonical" href="https://x/${name}">${extra}</cl-head><h1>${name}</h1></body></html>` })
  const head = () => [...document.head.querySelectorAll('meta, link')].map((e) => e.outerHTML).sort() // order aside
  await show(...at('http://x/app'), now, undefined, async () => page('A', '<meta property="og:title" content="A"><link rel="icon" href="/a.ico">'))
  expect(document.querySelector('cl-head')).toBeNull()
  expect(document.body.innerHTML).toBe('<h1>A</h1>')
  expect(head()).toEqual(['<link rel="canonical" href="https://x/A">', '<link rel="icon" href="/a.ico">', '<link rel="icon" href="/site.ico">', '<meta name="description" content="A page">', '<meta property="og:site_name" content="Site">', '<meta property="og:title" content="A">'])
  await show(...at('http://x/app'), now, undefined, async () => page('B'))
  expect(document.querySelector('cl-head')).toBeNull()
  expect(head()).toEqual(['<link rel="canonical" href="https://x/B">', '<link rel="icon" href="/site.ico">', '<meta name="description" content="B page">', '<meta property="og:site_name" content="Site">'])
  // a layout's description in the page's own <head> counts too (the shell took it from there)
  await swapIn(doc('<html><head><title>C</title><meta name="description" content="C layout"></head><body><h1>C</h1></body></html>'))
  expect(head()).toEqual(['<link rel="icon" href="/site.ico">', '<meta name="description" content="C layout">', '<meta property="og:site_name" content="Site">'])
  await swapIn(doc('<html><head><title>D</title></head><body><h1>D</h1></body></html>'))
  expect(head()).toEqual(['<link rel="icon" href="/site.ico">', '<meta property="og:site_name" content="Site">'])
})

// #1188 follow-up: a meta was keyed by its name only, so a page's light and dark theme-color collapsed into one after a
// client navigation. As on the server (server/head.ts), a meta's media is part of its key.
test('swapIn: a light and a dark theme-color are two tags, each replaced by the next page\'s own', async () => {
  const tc = (media: string, content: string) => `<meta name="theme-color" media="(prefers-color-scheme: ${media})" content="${content}">`
  const colors = () => [...document.head.querySelectorAll('meta[name=theme-color]')].map((m) => `${m.getAttribute('media')} ${m.getAttribute('content')}`)
  await swapIn(doc(`<html><head><title>A</title>${tc('light', '#fff')}${tc('dark', '#000')}</head><body><h1>A</h1></body></html>`))
  expect(colors()).toEqual(['(prefers-color-scheme: light) #fff', '(prefers-color-scheme: dark) #000'])
  await swapIn(doc(`<html><head><title>B</title></head><body><cl-head>${tc('light', '#eee')}${tc('dark', '#111')}</cl-head><h1>B</h1></body></html>`))
  expect(colors()).toEqual(['(prefers-color-scheme: light) #eee', '(prefers-color-scheme: dark) #111'])
  // a plain theme-color (no media) is its own key too
  await swapIn(doc(`<html><head><title>C</title><meta name="theme-color" content="red"></head><body><cl-head>${tc('dark', '#222')}</cl-head><h1>C</h1></body></html>`))
  expect(colors()).toEqual(['null red', '(prefers-color-scheme: dark) #222'])
  await swapIn(doc('<html><head><title>D</title></head><body><h1>D</h1></body></html>'))
  expect(colors()).toEqual([])
})

// review: a layout's description in the page's <head> and the page's own in <cl-head> were both put in, the layout's
// first. As on a full load (server/head.ts), the <cl-head> tag wins; unkeyed tags stay distinct.
test('swapIn: a <cl-head> tag wins over the page head\'s tag with the same key', async () => {
  await swapIn(doc('<html><head><title>A</title><meta name="description" content="layout"><meta charset="utf-8"></head><body><cl-head><meta name="description" content="page"><meta charset="utf-8"></cl-head><h1>A</h1></body></html>'))
  expect([...document.head.querySelectorAll('meta[name=description]')].map((m) => m.getAttribute('content'))).toEqual(['page'])
  expect(document.head.querySelectorAll('meta[charset]')).toHaveLength(1) // the same tag twice is put in once (#1678)
})

test('review (#186): show() resolves once the new page\'s islands that attach right away are attached', async () => {
  let attached = false
  ;(globalThis as { __clAttach?: unknown }).__clAttach = () => new Promise<void>((r) => setTimeout(() => { attached = true; r() }, 10))
  await show(...at('http://x/app'), now, undefined, async () => ({ render: () => '<p>x</p>' }))
  expect(attached).toBe(true)
})

test('swapIn runs a page\'s inline head scripts in order; data ones (JSON-LD, JSON) are made again as data, as a load leaves them', async () => {
  // happy-dom doesn't run scripts: what the router appends to run them is checked (Playwright checks they run, and that
  // a data script never does: its type isn't JavaScript)
  const appended: [string, string][] = []
  const append = vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
    for (const n of nodes) if (n instanceof HTMLScriptElement) appended.push([n.type, n.textContent ?? ''])
  })
  await swapIn(doc('<html><head><title>T</title>'
    + '<script>run("plain")</script>'
    + '<script type="module">run("module")</script>'
    + '<script type="application/ld+json">{"@context":"https://schema.org","name":"x"}</script>'
    + '<script type="application/json" id="data">{"a":1}</script>'
    + '</head><body><p>x</p></body></html>'))
  await new Promise((done) => setTimeout(done)) // run one at a time, not waited for by swapIn()
  append.mockRestore()
  expect(appended).toEqual([['', 'run("plain")'], ['module', 'run("module")'], ['application/ld+json', '{"@context":"https://schema.org","name":"x"}'], ['application/json', '{"a":1}']])
})

test('a client route scrolls into place as it is swapped in, before its islands load', async () => {
  document.body.innerHTML = '<h1>Old</h1>'
  const seen: string[] = []
  let loaded!: () => void
  ;(globalThis as { __clAttach?: unknown }).__clAttach = () => { seen.push('attach'); return new Promise<void>((r) => (loaded = r)) }
  let handler!: () => Promise<void>
  const e = {
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
    destination: { url: 'http://x/app', sameDocument: false }, signal: new AbortController().signal,
    scroll: () => { seen.push(`scroll ${document.querySelector('h1')?.textContent}`) },
    intercept: (options: { handler(): Promise<void> }) => { handler = options.handler },
  }
  const load = async () => ({ render: () => '<html><head><title>App</title></head><body><h1>App</h1></body></html>' })
  onNavigate(e as never, () => (url, gate, signal) => show(...at(url.href), gate, signal, load))
  const done = handler()
  await vi.waitFor(() => expect(seen).toContain('attach'))
  expect(seen).toEqual(['scroll App', 'attach']) // the island's chunk is still loading
  loaded()
  await done
  expect(seen).toEqual(['scroll App', 'attach'])
})

// #1043: a navigation whose data comes from another build (a deploy since this page loaded: its render modules are
// this build's) throws 200, so the navigator loads the page normally, as for a fragment from another build. The same
// build's data, or a site with no build id (dev: null), is swapped in.
test('a navigation to a client route whose data is from another build loads normally', async () => {
  document.body.innerHTML = '<h1>Old</h1>'
  shell.dataset.build = 'A'
  onTestFinished(() => { delete shell.dataset.build })
  const assign = vi.fn()
  vi.stubGlobal('location', { href: 'http://x/old', reload: vi.fn(), assign })
  const load = async () => ({ render: (p: { n: number }) => `<html><body><h1>${p.n}</h1></body></html>` })
  // A navigation, as the Navigation API starts one (so this test doesn't depend on others having navigated).
  const go = async (url: string, body: string) => {
    vi.stubGlobal('fetch', async () => new Response(body))
    let handler!: () => Promise<void>
    const e = {
      canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
      destination: { url, sameDocument: false }, signal: new AbortController().signal, scroll: () => {},
      intercept: (options: { handler(): Promise<void> }) => { handler = options.handler },
    }
    onNavigate(e as never, () => (url, gate, signal) => show(...at(url.href), gate, signal, load))
    await handler().catch(() => {})
  }
  await go('http://x/app/1', `["B",${stringify({ n: 1 })}]`)
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('http://x/app/1')) // loaded normally
  expect(document.body.querySelector('h1')!.textContent).toBe('Old')
  await go('http://x/app/2', `["A",${stringify({ n: 2 })}]`)
  expect(document.body.querySelector('h1')!.textContent).toBe('2')
  delete shell.dataset.build
  await go('http://x/app/3', `[null,${stringify({ n: 3 })}]`)
  expect(document.body.querySelector('h1')!.textContent).toBe('3')
  expect(assign).toHaveBeenCalledTimes(1)
})

// See fragments.test.ts: only from the page's own origin (happy-dom's: http://localhost:3000).
const loads: string[] = []
// The in-between hooks take a while (a beforeSwap animation): the chunks load meanwhile, the old page still on screen.
const gate = () => new Promise<boolean>((r) => setTimeout(r, 50, true))
vi.mock('http://localhost:3000/assets/r-a.js', () => { loads.push(`a ${document.querySelector('h1')!.textContent}`); return {} })
vi.mock('http://localhost:3000/assets/r-b.js', () => { loads.push('b (deferred)'); return {} })
vi.mock('http://localhost:3000/assets/r-slow.js', () => new Promise(() => {}))
vi.mock('http://localhost:3000/assets/r-broken.js', () => { throw new Error('offline') })

test('show() imports the new page\'s eager islands before the swap; never deferred or foreign ones, never waiting for them', async () => {
  document.body.innerHTML = '<h1>Old</h1>'
  const html = '<html><head><title>t</title></head><body><h1>New</h1><cl-island c="a" src="/assets/r-a.js"></cl-island><cl-island c="b" src="/assets/r-b.js" a="idle"></cl-island><cl-island c="d" src="//evil.example/d.js"></cl-island><cl-island c="slow" src="/assets/r-slow.js"></cl-island><cl-island c="broken" src="/assets/r-broken.js"></cl-island></body></html>'
  expect(await show(new URL('/app', location.href), matchRoute(table, '/app')!, gate, undefined, async () => ({ render: () => html }))).toBe(true)
  expect(document.querySelector('h1')!.textContent).toBe('New')
  await new Promise((r) => setTimeout(r, 50))
  expect(loads).toEqual(['a Old'])
})

test('#850·5: on a client navigation the page\'s <cl-head> wins over its layout\'s, whatever the order; its title follows template as on the server', async () => {
  const desc = () => document.head.querySelector('meta[name=description]')?.getAttribute('content')
  // The layout's <cl-head> comes after the page's (it sits after the <slot />): the page's still wins
  await swapIn(doc('<html><head><title>L</title></head><body><main><cl-head data-cl-page><meta name="description" content="page"><title>Page</title></cl-head></main><cl-head><meta name="description" content="layout"></cl-head></body></html>'), '%s · Site')
  expect(desc()).toBe('page')
  expect(document.title).toBe('Page · Site') // a page's own title gets the template (since 0.38)
  await swapIn(doc('<html><head><title>L</title></head><body><cl-head data-cl-page><title template>Page</title></cl-head></body></html>'), '%s · Site')
  expect(document.title).toBe('Page · Site')
  await swapIn(doc('<html><head><title>L</title></head><body><cl-head data-cl-page><title template="false">Home</title></cl-head></body></html>'), '%s · Site')
  expect(document.title).toBe('Home')
  await swapIn(doc('<html><head><title>L</title></head><body><h1>x</h1></body></html>'), '%s · Site')
  expect(document.title).toBe('L · Site')
})

test('#1678: a client navigation swaps the layouts\' head stylesheets: the new one\'s go in, the old one\'s leave, one already there stays', async () => {
  const sheets = () => [...document.head.querySelectorAll('link[rel=stylesheet], style')].map((e) => e.getAttribute('href') ?? e.textContent)
  for (const e of document.head.querySelectorAll('link, style')) e.remove()
  // The shell as the server wrote it: the first page's layout sheets in its head
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/docs.css"><style>.a{}</style>')
  const kept = document.head.querySelector('link')
  const page = (sheet: string) => doc(`<html><head><title>T</title>${sheet}</head><body><h1>x</h1></body></html>`)
  await swapIn(page('<link rel="stylesheet" href="/docs.css"><style>.a{}</style>')) // the first render: nothing doubled
  expect(sheets()).toEqual(['/docs.css', '.a{}'])
  expect(document.head.querySelector('link')).toBe(kept) // the same node: no flash of an unstyled page
  await swapIn(page('<link rel="stylesheet" href="/app.css">')) // another layout
  expect(sheets()).toEqual(['/app.css'])
  await swapIn(page('<link rel="stylesheet" href="/docs.css"><style>.a{}</style>'))
  expect(sheets()).toEqual(['/docs.css', '.a{}'])
})

// #1711 review: a sheet another navigation put in and is still loading is waited for too, not taken as loaded.
test('#1711 review: a navigation that reuses a still-loading sheet waits for it before its page goes in', async () => {
  const page = (h: string) => doc(`<html><head><link rel="stylesheet" href="/shared.css"></head><body><h1>${h}</h1></body></html>`)
  const seen: string[] = []
  const loaded = (e: Event) => (e.target as Element).matches?.('link') && seen.push('loaded')
  document.addEventListener('load', loaded, true) // load doesn't bubble: caught on the way down
  const a = swapIn(page('A'))
  const b = swapIn(page('B'))
  await b
  seen.push(document.body.textContent!)
  await a
  document.removeEventListener('load', loaded, true)
  expect(seen).toEqual(['loaded', 'B'])
})

// #1711 review: a navigation overtaken while its sheets load doesn't put its page in afterwards.
test('#1711 review: a navigation overtaken while its new sheets load leaves the page alone', async () => {
  document.body.innerHTML = '<h1>Now</h1>'
  await swapIn(doc('<html><head><link rel="stylesheet" href="/slow.css"></head><body><h1>Late</h1></body></html>'), '%s', () => false)
  expect(document.body.textContent).toBe('Now')
})

// #896·9: the router matches as the server does: a param with an escaped slash, backslash or NUL names no route
test('#896·9: matchRoute: an escaped slash, backslash or NUL in a param matches no route', () => {
  for (const bad of ['/app/a%2Fb', '/app/a%5cb', '/app/a%00b', '/app/x%2F41']) expect(matchRoute(table, bad)).toBeUndefined() // %2F41: not read as %41
  expect(matchRoute(table, '/app/a%20b')).toEqual({ r: '/render/app-id.js', params: { id: 'a b' } })
})

// #1711 review: show()'s gate runs the beforeSwap hooks and starts the view transition: once per navigation. The check
// after the sheets load is its own, without side effects.
test('#1711 review: show() calls its gate once, and its page still goes in', async () => {
  const gate = vi.fn(() => true)
  const load = async () => ({ render: () => '<html><head><link rel="stylesheet" href="/s.css"></head><body><h1>In</h1></body></html>' })
  expect(await show(...at('http://x/app/'), gate, undefined, load)).toBe(true)
  expect(gate).toHaveBeenCalledTimes(1)
  expect(document.body.textContent).toBe('In')
})

// #1711 review: overtaken while its sheets load, a navigation changes nothing else either: title, <html> attributes and
// the head's keyed tags stay the page's
test('#1711 review: an overtaken navigation leaves the title, <html> attributes and head tags alone', async () => {
  document.title = 'Now'
  document.documentElement.setAttribute('lang', 'en')
  document.head.insertAdjacentHTML('beforeend', '<meta name="description" content="now">')
  await swapIn(doc('<html lang="fr"><head><title>Late</title><meta name="description" content="late"><link rel="stylesheet" href="/slow2.css"></head><body><h1>Late</h1></body></html>'), '%s', () => false)
  expect([document.title, document.documentElement.lang, document.head.querySelector('meta[name=description]')!.getAttribute('content')]).toEqual(['Now', 'en', 'now'])
})

// #1711 review: a new sheet goes in before the kept one that follows it in the destination, so the cascade is the
// page's: A has blue; B has red, then that blue: red goes before blue, and blue (kept, not moved) wins as on a load.
// <cl-head> styles too.
test('#1711 review: a client navigation puts new sheets in the destination\'s order around kept ones', async () => {
  const sheets = () => [...document.head.querySelectorAll('link[rel=stylesheet], style')].map((e) => e.getAttribute('href') ?? e.textContent)
  for (const e of document.head.querySelectorAll('link, style')) e.remove()
  await swapIn(doc('<html><head><style>.x{color:blue}</style><link rel="stylesheet" href="/k.css"></head><body></body></html>'))
  const blue = document.head.querySelector('style')
  await swapIn(doc('<html><head><style>.x{color:red}</style><style>.x{color:blue}</style><link rel="stylesheet" href="/n.css"><link rel="stylesheet" href="/k.css"></head><body><cl-head data-cl-page><style>.y{}</style></cl-head></body></html>'))
  expect(sheets()).toEqual(['.x{color:red}', '.x{color:blue}', '/n.css', '/k.css', '.y{}'])
  expect(document.head.querySelector('style:nth-of-type(2)')).toBe(blue) // kept in place, not moved
})

// #1711 review: a navigation overtaken while its sheets load, with no other swap left to commit, takes the sheets it
// put in back out; the page's own stay. One another swap still waits on stays for it.
test('#1711 review: a cancelled swap takes its provisional sheets out when no other swap is pending', async () => {
  const sheets = () => [...document.head.querySelectorAll('link[rel=stylesheet]')].map((e) => e.getAttribute('href'))
  for (const e of document.head.querySelectorAll('link, style')) e.remove()
  await swapIn(doc('<html><head><link rel="stylesheet" href="/now.css"></head><body><h1>Now</h1></body></html>'))
  await swapIn(doc('<html><head><link rel="stylesheet" href="/now.css"><link rel="stylesheet" href="/late.css"></head><body><h1>Late</h1></body></html>'), '%s', () => false)
  expect(sheets()).toEqual(['/now.css'])
  // two pending: the first cancelled leaves the shared sheet for the second, which commits with it
  const a = swapIn(doc('<html><head><link rel="stylesheet" href="/shared2.css"></head><body><h1>A</h1></body></html>'), '%s', () => false)
  const b = swapIn(doc('<html><head><link rel="stylesheet" href="/shared2.css"></head><body><h1>B</h1></body></html>'))
  await Promise.all([a, b])
  expect([sheets(), document.body.textContent]).toEqual([['/shared2.css'], 'B'])
})

// #1713 review: a swap stays counted while it checks whether it's still current, so a cancelled one that resumes first
// doesn't take out the sheet the current one waited on (and the current one then put a new copy in, unwaited)
test('#1713 review: a cancelled swap keeps the shared sheet while the current swap is still checking', async () => {
  for (const e of document.head.querySelectorAll('link, style')) e.remove()
  const later = (ms: number, v: boolean) => () => new Promise<boolean>((done) => setTimeout(() => done(v), ms))
  const a = swapIn(doc('<html><head><link rel="stylesheet" href="/shared3.css"></head><body><h1>A</h1></body></html>'), '%s', later(0, false))
  const b = swapIn(doc('<html><head><link rel="stylesheet" href="/shared3.css"></head><body><h1>B</h1></body></html>'), '%s', later(20, true))
  const waited = document.head.querySelector('link[href="/shared3.css"]')!
  await Promise.all([a, b])
  expect([waited.isConnected, document.head.querySelectorAll('link[href="/shared3.css"]').length, document.body.textContent]).toEqual([true, 1, 'B'])
})

test('#1791 review: an empty title template is none, as on the server: the page keeps its own title', async () => {
  await swapIn(doc('<html><head><title>L</title></head><body><cl-head data-cl-page><title>Pricing</title></cl-head></body></html>'), '')
  expect(document.title).toBe('Pricing')
})

// #903·10: a client route keeps data-cl-persist elements as fragments do: the same element, never out of the document
// (moveBefore where there is one), its value and islands kept; the navigator's attach gets them as kept.
// #1872 review: navigated through onNavigate (so the test runs alone), moveBefore taken where there is one, and the kept
// element's scripts, which already ran, not run again.
test('#903·10: client routes keep data-cl-persist elements across a swap', async () => {
  document.body.innerHTML = '<header><div id="q" data-cl-persist="q"><input value="typed"><script>window.__kept = (window.__kept ?? 0) + 1</script></div></header><h1>A</h1>'
  const q = document.getElementById('q')!, ran = q.querySelector('script')
  const moved: Node[] = []
  const proto = Node.prototype as Node & { moveBefore?: (n: Node, at: Node | null) => void }
  proto.moveBefore = function (n, at) { moved.push(n); this.insertBefore(n, at) }
  let navigated: unknown
  ;(globalThis as { __clAttach?: unknown }).__clAttach = async (_root: unknown, n: unknown) => { navigated = n }
  let handler!: () => Promise<void>
  const e = {
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
    destination: { url: 'http://x/b', sameDocument: false }, signal: new AbortController().signal,
    scroll: () => {}, intercept: (options: { handler(): Promise<void> }) => { handler = options.handler },
  }
  onNavigate(e as never, () => () => swapIn(doc('<html><body><main><h1>B</h1><div data-cl-persist="q"><input><script>window.__kept = 100</script></div></main></body></html>')))
  await handler()
  delete proto.moveBefore
  expect(moved).toEqual([q])
  expect(document.body.querySelector('main')!.firstElementChild!.nextElementSibling).toBe(q)
  expect(q.querySelector('input')!.value).toBe('typed')
  expect(q.querySelector('script')).toBe(ran) // not made again (runScripts replaces each script it runs)
  expect(document.querySelectorAll('body')).toHaveLength(1)
  expect(navigated).toBeInstanceOf(Map)
  expect([...(navigated as Map<Element, Text>).keys()]).toEqual([q])
})

// #1875 review: the fills a page held for its islands (#1263, rowFills) are released once that page is swapped out
// without its islands loading them; the new page's are kept, and those of a kept (data-cl-persist) island too
test('#1875 review: a swap releases the fills held for islands no longer on the page', async () => {
  const held = ((globalThis as { __clFills?: Map<string, unknown> & { n: number } }).__clFills ??= Object.assign(new Map(), { n: 0 }))
  const k = (i: number) => `cl-fill:${i}`
  const fill = () => ''
  // the page shown before: two islands that never loaded their fills, one of them kept across the swap
  const a = held.n++, b = held.n++
  held.set(k(a), fill), held.set(k(b), fill)
  document.body.innerHTML = `<cl-island c="x" src="/x.js" f='{"r":"${k(a)}"}'></cl-island><div data-cl-persist="kept"><cl-island c="y" src="/y.js" f='{"r":"${k(b)}"}'></cl-island></div>`
  // the next page holds its own while it renders
  const load = async () => ({ render: () => { const c = held.n++; held.set(k(c), fill); return `<cl-island c="z" src="/z.js" f='{"r":"${k(c)}"}'></cl-island><div data-cl-persist="kept"></div>` } })
  expect(await show(...at('http://x/app'), now, undefined, load)).toBe(true)
  expect([...held.keys()]).toEqual([k(b), k(b + 1)])
})

test('#1935: the data request keeps the query, for a guarded route whose load() reads it', async () => {
  ;(globalThis as { __clAttach?: unknown }).__clAttach = vi.fn()
  const load = vi.fn(async () => ({ render: () => `<!doctype html><html><head><title>S</title></head><body></body></html>` }))
  const get = vi.fn(async () => new Response(data({})))
  vi.stubGlobal('fetch', get)
  await show(...at('http://x/app/7?q=shoes&page=2'), now, undefined, load)
  expect(get).toHaveBeenCalledWith('/app/7/__data.json?q=shoes&page=2', { signal: undefined, redirect: 'manual' })
})

test('#1938: matchRoute: a literal segment with non-ASCII characters or a space matches its encoded form', () => {
  const routes = [{ p: '/café', r: 'cafe' }, { p: '/a b/[id]', r: 'ab' }]
  expect(matchRoute(routes, '/caf%C3%A9')?.r).toBe('cafe')
  expect(matchRoute(routes, '/caf%c3%a9')?.r).toBe('cafe')
  expect(matchRoute(routes, '/a%20b/7')).toEqual({ r: 'ab', params: { id: '7' } })
  expect(matchRoute(routes, '/cafe')).toBeUndefined()
})

test('#1938: matchRoute: an escape the URL parser would not write (%40 for @) names no page, as on the server', () => {
  const routes = [{ p: '/@ada', r: 'ada' }]
  expect(matchRoute(routes, '/@ada')?.r).toBe('ada')
  expect(matchRoute(routes, '/%40ada')).toBeUndefined()
})

test('#1944: swapIn: repeated article:tag metas stay, each one; a single og:title is still replaced', async () => {
  const tag = (t: string) => `<meta property="article:tag" content="${t}">`
  const tags = () => [...document.head.querySelectorAll('meta[property="article:tag"]')].map((m) => m.getAttribute('content'))
  await swapIn(doc(`<html><head><title>A</title></head><body><cl-head data-cl-page>${tag('a')}${tag('b')}${tag('c')}<meta property="og:title" content="A"></cl-head><h1>A</h1></body></html>`))
  expect(tags()).toEqual(['a', 'b', 'c'])
  await swapIn(doc(`<html><head><title>B</title></head><body><cl-head data-cl-page>${tag('x')}<meta property="og:title" content="B"></cl-head><h1>B</h1></body></html>`))
  expect(tags()).toEqual(['x'])
  expect([...document.head.querySelectorAll('meta[property="og:title"]')].map((m) => m.getAttribute('content'))).toEqual(['B'])
})

test("#1945: swapIn keeps <html data-cl-navigating> (the navigation's phase lasts until it ends); the page's own attributes replace the rest", async () => {
  const root = document.documentElement
  root.setAttribute('data-cl-navigating', 'swapping')
  root.setAttribute('class', 'old')
  try {
    await swapIn(doc('<html lang="fr"><head><title>F</title></head><body><h1>F</h1></body></html>'))
    expect([root.getAttribute('data-cl-navigating'), root.getAttribute('lang'), root.hasAttribute('class')]).toEqual(['swapping', 'fr', false])
  } finally { root.removeAttribute('data-cl-navigating'); root.removeAttribute('lang') }
})
