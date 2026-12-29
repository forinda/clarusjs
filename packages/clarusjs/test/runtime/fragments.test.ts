// @vitest-environment happy-dom
// #36: fragment navigation swaps the page's region, keeps persisted elements, and lets islands attach.
import { afterEach, expect, test, vi } from 'vitest'
import { pick as fragmentsPick, swap as swapIn } from '../../src/runtime/fragments.ts'
import { onNavigate } from '../../src/runtime/navigate.ts'

// Current unless a test says otherwise (the navigator always passes both)
const swap = (url: URL, get: (url: string) => Promise<Response>, isCurrent: () => Promise<boolean> | boolean = () => true) => swapIn(url, get, isCurrent)

afterEach(() => { document.head.innerHTML = ''; document.body.innerHTML = ''; delete (globalThis as { __clAttach?: unknown }).__clAttach })

test('a fragment is <path>/index.frag.html, keeping the query', async () => {
  const get = vi.fn(async () => new Response('<title>F</title><body></body>'))
  for (const url of ['http://x/', 'http://x/guide/lists/', 'http://x/playground?name=a']) await swap(new URL(url), get)
  expect(get.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['/index.frag.html', '/guide/lists/index.frag.html', '/playground/index.frag.html?name=a'])
})

test('swap() replaces the region, updates the title, keeps persisted elements, and attaches islands', async () => {
  document.body.innerHTML = '<header><span data-cl-persist="theme"><button id="t">dark</button></span></header><main data-cl-swap><h1>Old</h1></main><footer>f</footer>'
  const kept = document.getElementById('t')
  const attach = vi.fn()
  ;(globalThis as { __clAttach?: unknown }).__clAttach = attach
  const get = vi.fn(async () => new Response('<title>New page</title><main data-cl-swap><h1>New</h1><span data-cl-persist="theme"><button id="t">system</button></span></main>'))
  await swap(new URL('http://x/next'), get)
  expect(get).toHaveBeenCalledWith('/next/index.frag.html')
  expect(document.title).toBe('New page')
  expect(document.querySelector('main h1')!.textContent).toBe('New')
  expect(document.querySelector('footer')!.textContent).toBe('f') // outside the region: untouched
  expect(document.getElementById('t')).toBe(kept) // the very same element, moved in
  expect(kept!.textContent).toBe('dark')
  expect(attach).toHaveBeenCalledWith(document.querySelector('main'), new Map([[kept!.parentElement, expect.anything()]])) // navigated, with the elements kept: focus and announce (loader)
})

test('without a marked region the body is swapped', async () => {
  document.body.innerHTML = '<h1>Old</h1>'
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><body class="b"><h1>B</h1></body>'))
  expect(document.body.innerHTML).toBe('<h1>B</h1>')
  expect(document.body.className).toBe('b')
})

test('a missing fragment throws its status, under 500 (the caller loads the page normally, unreported); stale swaps do nothing', async () => {
  await expect(swap(new URL('http://x/nope'), async () => new Response('', { status: 404 }))).rejects.toBe(404)
  document.body.innerHTML = '<h1>Current</h1>'
  await swap(new URL('http://x/old'), async () => new Response('<title>Old</title><body><h1>Old</h1></body>'), () => false)
  expect(document.body.innerHTML).toBe('<h1>Current</h1>')
})

test('review: when one page swaps its body and the other a marked region, swap() refuses (a normal load follows)', async () => {
  document.body.innerHTML = '<h1>Body page</h1>'
  await expect(swap(new URL('http://x/m'), async () => new Response('<title>M</title><main data-cl-swap>M</main>'))).rejects.toBe(200)
  expect(document.body.innerHTML).toBe('<h1>Body page</h1>')
})

test('#40: stylesheets the new page needs are added once to <head> before the swap; links never stay in the region', async () => {
  document.head.innerHTML = '<link rel="stylesheet" href="/base.css">'
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  const swapping = swap(new URL('http://x/n'), async () => new Response('<title>N</title><link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/page.css"><main data-cl-swap>new</main>'))
  // The new stylesheet must load before the swap: fire its load event.
  await new Promise((r) => setTimeout(r, 0))
  const added = document.head.querySelector('link[href="/page.css"]')
  expect(added).not.toBeNull()
  added!.dispatchEvent(new Event('load'))
  await swapping
  expect([...document.head.querySelectorAll('link')].map((l) => l.getAttribute('href'))).toEqual(['/base.css', '/page.css'])
  expect(document.querySelector('main')!.textContent).toBe('new')
  expect(document.querySelector('main link')).toBeNull()
})

const hrefs = () => [...document.head.querySelectorAll('link')].map((l) => l.getAttribute('href'))
const loadAdded = async (swapping: Promise<void>) => {
  await new Promise((r) => setTimeout(r, 0))
  for (const l of document.head.querySelectorAll('link')) l.dispatchEvent(new Event('load'))
  await swapping
}

test('#824-P3: a new stylesheet goes in the cascade where the new page lists it, before the next sheet it lists, not last', async () => {
  document.head.innerHTML = '<link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/comp.css">'
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  await loadAdded(swap(new URL('http://x/n'), async () => new Response('<title>N</title><link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css" media="print"><link rel="stylesheet" href="/comp.css"><main data-cl-swap>new</main>')))
  expect(hrefs()).toEqual(['/base.css', '/a.css', '/b.css', '/comp.css'])
  expect(document.head.querySelector('link[href="/b.css"]')!.getAttribute('media')).toBe('print') // the page's own link, as written
})

test('#824 review: the component-style sheets (data-cl-c) the new page doesn\'t list are turned off as it swaps in, and on again coming back, with no new link; other sheets stay', async () => {
  // Each page's components' styles are one cl-styles sheet, and two repeat a shared component's rules: kept on, an
  // earlier page's would reorder the cascade. The layout's own <head> link (site.css), which no fragment lists, stays.
  document.head.innerHTML = '<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/cl-styles-brand.css"><link rel="stylesheet" href="/assets/aa1.css" data-cl-c>'
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  const page = (title: string, ...css: string[]) => async () => new Response(`<title>${title}</title>${css.map((c) => `<link rel="stylesheet" href="${c}" data-cl-c>`).join('')}<main data-cl-swap>${title}</main>`)
  const on = () => [...document.head.querySelectorAll('link')].map((l) => `${l.getAttribute('href')}${(l as HTMLLinkElement).disabled ? ' off' : ''}`)
  let before: string[] = []
  await loadAdded(swap(new URL('http://x/b'), page('B', '/assets/bb2.css'), () => { before = on(); return true }))
  expect(before).toEqual(['/site.css', '/cl-styles-brand.css', '/assets/aa1.css', '/assets/bb2.css']) // the old page keeps its styles until it leaves
  // a layout's own sheet stays, whatever it's called; marked ones the new page doesn't list go off
  expect(on()).toEqual(['/site.css', '/cl-styles-brand.css', '/assets/aa1.css off', '/assets/bb2.css'])
  await swap(new URL('http://x/a'), page('A', '/assets/aa1.css'))
  expect(on()).toEqual(['/site.css', '/cl-styles-brand.css', '/assets/aa1.css', '/assets/bb2.css off'])
})

test('#1969: a kept element holding a component the new page doesn\'t render keeps the old page\'s component sheet on', async () => {
  document.head.innerHTML = '<link rel="stylesheet" href="/assets/aa1.css" data-cl-c>'
  document.body.innerHTML = '<main data-cl-swap><div data-cl-persist="player"><div class="cl-c-pl">playing</div></div>old</main>'
  const on = () => [...document.head.querySelectorAll('link')].map((l) => `${l.getAttribute('href')}${(l as HTMLLinkElement).disabled ? ' off' : ''}`)
  // B's spot is empty: the player's component is nowhere else on B, so only A's sheet styles it
  await loadAdded(swap(new URL('http://x/b'), async () => new Response('<title>B</title><link rel="stylesheet" href="/assets/bb2.css" data-cl-c><main data-cl-swap><div data-cl-persist="player"></div>new</main>')))
  expect(document.querySelector('.cl-c-pl')?.textContent).toBe('playing')
  expect(on()).toEqual(['/assets/aa1.css', '/assets/bb2.css'])
  // C renders the player's component itself (its sheet styles it): A's goes off
  await loadAdded(swap(new URL('http://x/c'), async () => new Response('<title>C</title><link rel="stylesheet" href="/assets/cc3.css" data-cl-c><main data-cl-swap><div data-cl-persist="player"></div><p class="cl-c-pl">also</p></main>')))
  expect(on()).toEqual(['/assets/aa1.css off', '/assets/bb2.css off', '/assets/cc3.css'])
})

test('#1968: a fragment\'s <style>s join <head> once, and leave with the page that brought them; the first page\'s own stay', async () => {
  document.head.innerHTML = '<style>.site{}</style>'
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  const page = (title: string, css: string) => async () => new Response(`<title>${title}</title><style>.site{}</style>${css}<main data-cl-swap>${title}</main>`)
  const styles = () => [...document.head.querySelectorAll('style')].map((e) => e.textContent)
  await swap(new URL('http://x/b'), page('B', '<style>.b{}</style>'))
  expect(styles()).toEqual(['.site{}', '.b{}'])
  await swap(new URL('http://x/c'), page('C', ''))
  expect(styles()).toEqual(['.site{}'])
})

test('#1017 review: a stylesheet linked only inside the outgoing region is added to <head>: it leaves with the region', async () => {
  document.body.innerHTML = '<main data-cl-swap><link rel="stylesheet" href="/page.css">old</main>'
  const swapping = swap(new URL('http://x/n'), async () => new Response('<title>N</title><link rel="stylesheet" href="/page.css"><main data-cl-swap>new</main>'))
  await new Promise((r) => setTimeout(r, 0))
  document.head.querySelector('link[href="/page.css"]')?.dispatchEvent(new Event('load'))
  await swapping
  expect([...document.querySelectorAll('link')].map((l) => l.getAttribute('href'))).toEqual(['/page.css'])
  expect(document.head.querySelector('link[href="/page.css"]')).not.toBeNull()
})

test('dev: a stylesheet Vite has hot-updated (href?t=…) counts as loaded: no stale copy is added after it', async () => {
  // A second link to the same sheet, later in <head>, would win the cascade with the old CSS on every later update
  // Vite writes the relinked sheet's href as an absolute URL; the page's own links are relative
  document.head.innerHTML = `<link rel="stylesheet" href="${new URL('/.clarusjs/styles.css?t=1796152012885', location.href).href}"><link rel="stylesheet" href="/src/app.css?direct&t=17">`
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  await swap(new URL('http://x/n'), async () => new Response('<title>N</title><link rel="stylesheet" href="/.clarusjs/styles.css"><link rel="stylesheet" href="/src/app.css?direct"><main data-cl-swap>new</main>'))
  expect(document.head.querySelectorAll('link')).toHaveLength(2)
  expect(document.querySelector('main')!.textContent).toBe('new')
})

// The navigator doesn't follow it (#1543): an opaque redirect, status 0.
test('#192: a redirected fragment request is an error: the page then loads normally, so the redirect lands on its URL', async () => {
  document.body.innerHTML = '<p>old</p>'
  const redirected = { ok: false, status: 0, type: 'opaqueredirect', text: async () => '' } as unknown as Response
  await expect(swap(new URL('http://x/old'), async () => redirected)).rejects.toBe(0)
  expect(document.body.innerHTML).toBe('<p>old</p>')
})

test('review (#186): swap() resolves once the arriving islands that attach right away are attached', async () => {
  document.body.innerHTML = '<p>old</p>'
  let attached = false
  ;(globalThis as { __clAttach?: unknown }).__clAttach = () => new Promise<void>((r) => setTimeout(() => { attached = true; r() }, 10))
  await swap(new URL('http://x/next'), async () => new Response('<title>Next</title><p>new</p>'))
  expect(attached).toBe(true)
})

// #923: a tab opened before a deploy, swapping in a page from after it, would import the new build's modules next to
// the old ones (two copies of a shared store, two runtimes).
test('a fragment from another build is refused (the page then loads normally); the same build swaps', async () => {
  document.head.innerHTML = '<meta name="cl-build" content="v1">'
  document.body.innerHTML = '<h1>Old</h1>'
  await expect(swap(new URL('http://x/b'), async () => new Response('<title>B</title><meta name="cl-build" content="v2"><body><h1>B</h1></body>'))).rejects.toBe(200)
  expect(document.body.innerHTML).toBe('<h1>Old</h1>')
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><meta name="cl-build" content="v1"><body><h1>B</h1></body>'))
  expect(document.body.innerHTML).toBe('<h1>B</h1>')
})

test('#903: two persisted elements with one key: the first is kept, not swapped out by the second', async () => {
  // This page has the key twice (a layout's search box and a page's); the next page has it once.
  document.body.innerHTML = '<main data-cl-swap><input id="search" data-cl-persist="search" value="kept"><input id="search2" data-cl-persist="search"></main>'
  const kept = document.getElementById('search')
  await swap(new URL('http://x/two'), async () => new Response('<title>Two</title><main data-cl-swap><h1>Two</h1><input data-cl-persist="search"></main>'))
  expect(document.querySelectorAll('[data-cl-persist="search"]')).toHaveLength(1)
  expect(document.querySelector('[data-cl-persist="search"]')).toBe(kept)
  // Arriving on a page with the key twice: the live one fills the first, the second stays the page's own.
  await swap(new URL('http://x/dup'), async () => new Response('<title>Dup</title><main data-cl-swap><input data-cl-persist="search"><input id="fresh" data-cl-persist="search"></main>'))
  expect([...document.querySelectorAll('[data-cl-persist="search"]')].map((e) => e.id)).toEqual(['search', 'fresh'])
})

test('#903: a persisted element never leaves the document: moveBefore puts it in the new page once that page is in, and the new page\'s own copy never connects', async () => {
  document.body.innerHTML = '<main data-cl-swap><iframe id="f" data-cl-persist="frame"></iframe><dialog id="d" data-cl-persist="dlg"></dialog></main>'
  const frame = document.getElementById('f')!, dlg = document.getElementById('d')!
  const moves: [string, boolean, boolean][] = []
  const proto = Node.prototype as Node & { moveBefore?: unknown }
  // happy-dom has no moveBefore: one that notes each move (the element still connected, its new spot already in the page)
  proto.moveBefore = function (this: Node, node: Element, ref: Node | null) {
    moves.push([node.id, node.isConnected, this.isConnected])
    return this.insertBefore(node, ref)
  }
  // the new page's copies: an element connecting announces itself (an iframe would load, an input autofocus)
  const connected: string[] = []
  customElements.define('x-spot', class extends HTMLElement { connectedCallback() { connected.push(this.id) } })
  try {
    await swap(new URL('http://x/p'), async () => new Response('<title>P</title><main data-cl-swap><h1>P</h1><x-spot id="new-f" data-cl-persist="frame"></x-spot><p><x-spot id="new-d" data-cl-persist="dlg"></x-spot></p></main>'))
  } finally { delete proto.moveBefore }
  expect(moves).toEqual([['f', true, true], ['d', true, true]])
  expect(connected).toEqual([])
  expect(document.querySelector('main')!.innerHTML).toBe('<h1>P</h1><iframe id="f" data-cl-persist="frame"></iframe><p><dialog id="d" data-cl-persist="dlg"></dialog></p>')
  expect(document.getElementById('f')).toBe(frame)
  expect(document.getElementById('d')).toBe(dlg)
  // the spots' stand-ins are gone too
  expect([...document.querySelectorAll('main, main p')].map((e) => e.childNodes.length)).toEqual([3, 1])
  expect(document.querySelectorAll('main')).toHaveLength(1)
})

test('#903: without moveBefore, a persisted element is moved with insertBefore; a swapped body keeps its kept elements too', async () => {
  document.body.innerHTML = '<input id="q" data-cl-persist="q" value="typed"><h1>Old</h1>'
  const q = document.getElementById('q')
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><body><h1>B</h1><div><input data-cl-persist="q"></div></body>'))
  expect(document.body.innerHTML).toBe('<h1>B</h1><div><input id="q" data-cl-persist="q" value="typed"></div>')
  expect(document.getElementById('q')).toBe(q)
  expect(document.querySelectorAll('body')).toHaveLength(1)
})

// #903·9: a body swap keeps each top-level part the new page has unchanged (a header, a sidebar): the same element,
// its scroll kept; one that differs is replaced, and a part used once is kept once.
test('#903·9: a body swap keeps the top-level parts that are unchanged; changed ones are replaced', async () => {
  document.body.innerHTML = '<header><a href="/">Home</a></header><nav>side</nav><main><h1>A</h1></main><nav>side</nav>'
  const [header, nav, main, nav2] = [...document.body.children]
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><body><header><a href="/">Home</a></header><nav>side</nav><main><h1>B</h1></main><footer>f</footer></body>'))
  expect(document.body.innerHTML).toBe('<header><a href="/">Home</a></header><nav>side</nav><main><h1>B</h1></main><footer>f</footer>')
  expect(document.body.children[0]).toBe(header)
  expect(document.body.children[1]).toBe(nav)
  expect(document.body.children[2]).not.toBe(main)
  expect(nav2!.isConnected).toBe(false)
})

// #1872 review: a part holding a script isn't kept by its markup alone: its script may not have run yet (the outgoing
// page's runner still waiting on an earlier one), and the new page's copy runs, as before
test('#1872 review: a body swap replaces a top-level part with a script, even unchanged', async () => {
  document.body.innerHTML = '<div class="w"><script type="module">1</script></div><nav>side</nav><main><h1>A</h1></main>'
  const [w, nav] = [...document.body.children]
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><body><div class="w"><script type="module">1</script></div><nav>side</nav><main><h1>B</h1></main></body>'))
  expect(document.body.children[0]).not.toBe(w)
  expect(document.body.children[1]).toBe(nav)
})

test('#1512 review: a persisted element inside another moves in with it, not out of it', async () => {
  document.body.innerHTML = '<main data-cl-swap><div id="outer" data-cl-persist="outer"><input id="inner" data-cl-persist="inner" value="typed"></div></main>'
  const outer = document.getElementById('outer')
  const inner = document.getElementById('inner')
  await swap(new URL('http://x/b'), async () => new Response('<title>B</title><main data-cl-swap><h1>B</h1><div data-cl-persist="outer"><input data-cl-persist="inner"></div></main>'))
  expect(document.querySelector('main > div')!.outerHTML).toBe('<div id="outer" data-cl-persist="outer"><input id="inner" data-cl-persist="inner" value="typed"></div>')
  expect(outer!.isConnected && inner!.parentNode).toBe(outer)
})

// A navigation taken over the way the browser does it: handler() runs it; scroll() is the navigation's own scroll (to
// the top, a #hash or the restored position), noted with the heading on screen when it runs.
const navigateEvent = (url: string, seen: string[], info?: unknown) => {
  const e = {
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push', info,
    destination: { url, sameDocument: false }, signal: new AbortController().signal,
    scroll: () => { seen.push(`scroll ${document.querySelector('h1')?.textContent}`) },
    intercept: (options: { handler(): Promise<void> }) => { handler = options.handler },
  }
  let handler!: () => Promise<void>
  return { e, run: () => handler() }
}

test('the new page scrolls into place as it is swapped in, before its islands load; scroll: false keeps the position', async () => {
  for (const keep of [false, true]) {
    document.body.innerHTML = '<h1>Old</h1>'
    const seen: string[] = []
    let loaded!: () => void
    ;(globalThis as { __clAttach?: unknown }).__clAttach = () => { seen.push('attach'); return new Promise<void>((r) => (loaded = r)) }
    const { e, run } = navigateEvent('http://x/next', seen, keep ? { scroll: false } : undefined)
    onNavigate(e as never, () => (url, gate) => swap(url, async () => new Response('<title>N</title><body><h1>New</h1></body>'), gate))
    const done = run()
    await vi.waitFor(() => expect(seen).toContain('attach'))
    expect(seen).toEqual(keep ? ['attach'] : ['scroll New', 'attach']) // the island's chunk is still loading
    loaded()
    await done
    expect(seen).toEqual(keep ? ['attach'] : ['scroll New', 'attach']) // once
  }
})

// #904 item 4: a page with no fragment to swap in (a file, a missing page, a client route, a guard's redirect, another
// build, another kind of region) loads normally, and that's no failure: the navigation isn't reported as one
// (navigateerror, onNavigateError). Back/forward (the URL already changed): a reload.
test('#904: a page that loads normally instead of swapping isn\'t reported as a failed navigation', async () => {
  const reload = vi.fn()
  const responses: [string, () => Response][] = [
    ['/file.txt (no fragment)', () => new Response('', { status: 404 })],
    ['a missing page', () => new Response('<h1>Page not found</h1>', { status: 404 })],
    ['a guard redirect', () => ({ ok: false, status: 0, type: 'opaqueredirect', text: async () => '' }) as unknown as Response], // not followed (#1543)
    ['another build', () => new Response('<title>B</title><meta name="cl-build" content="v2"><body></body>')],
    ['another kind of region', () => new Response('<title>M</title><main data-cl-swap>M</main>')],
  ]
  for (const [name, res] of responses) {
    document.body.innerHTML = '<h1>Old</h1>'
    const { e, run } = navigateEvent(`http://x/${encodeURIComponent(name)}`, [], undefined)
    vi.stubGlobal('location', { href: e.destination.url, reload, assign: vi.fn() }) // committed: a traverse, or a held push let in
    onNavigate(e as never, () => (url, gate) => swap(url, async () => res(), gate))
    await expect(run(), name).resolves.toBeUndefined()
    await new Promise((r) => setTimeout(r))
    expect(reload, name).toHaveBeenCalledOnce()
    reload.mockClear()
    vi.unstubAllGlobals()
  }
  expect(document.body.innerHTML).toBe('<h1>Old</h1>') // until that load
})

test('#904: a real failure (the request failed, the page threw) is still reported', async () => {
  // #1512 review: a page whose render threw answers its fragment with a 500: reported, not the quiet 0.
  for (const fail of [() => Promise.reject(new TypeError('Failed to fetch')), () => Promise.resolve({ ok: true, text: () => Promise.reject(new Error('cut off')) } as unknown as Response), async () => new Response('Internal Server Error', { status: 500 })]) {
    const { e, run } = navigateEvent(`http://x/fail${Math.random()}`, [], undefined)
    vi.stubGlobal('location', { href: e.destination.url, reload: vi.fn(), assign: vi.fn() })
    onNavigate(e as never, () => (url, gate) => swap(url, fail, gate))
    await expect(run()).rejects.toThrow()
    vi.unstubAllGlobals()
  }
})

// The new page's islands that attach right away start downloading as soon as its HTML is parsed, alongside the
// stylesheet wait and the in-between hooks, never awaited: a slow chunk must not hold the old page (#903). Only from
// the page's own origin (happy-dom's: http://localhost:3000), within what the loader allows.
const loads: string[] = []
// The in-between hooks take a while (a beforeSwap animation): the chunks load meanwhile, the old page still on screen.
const gate = () => new Promise<boolean>((r) => setTimeout(r, 50, true))
const heading = () => document.querySelector('h1')!.textContent
vi.mock('http://localhost:3000/assets/a.js', () => { loads.push(`a ${heading()}`); return {} })
vi.mock('http://localhost:3000/guide/next/assets/c.js', () => { loads.push(`c ${heading()}`); return {} })
vi.mock('http://localhost:3000/assets/b.js', () => { loads.push(`b (deferred) ${heading()}`); return {} })
vi.mock('http://localhost:3000/assets/slow.js', () => new Promise(() => {})) // never arrives
vi.mock('http://localhost:3000/assets/broken.js', () => { throw new Error('offline') })
const page = '<title>N</title><main data-cl-swap><h1>New</h1><cl-island c="a" src="/assets/a.js"></cl-island><cl-island c="b" src="/assets/b.js" a="visible"></cl-island><cl-island c="c" src="assets/c.js"></cl-island><cl-island c="d" src="https://evil.example/d.js"></cl-island><cl-island c="e" src="data:text/javascript,1"></cl-island><cl-island c="slow" src="/assets/slow.js"></cl-island><cl-island c="broken" src="/assets/broken.js"></cl-island></main>'

test('swap() downloads the new page\'s eager islands during the hooks and imports them as it swaps, as the loader resolves them; never deferred or foreign ones, never waiting for them', async () => {
  document.body.innerHTML = '<main data-cl-swap><h1>Old</h1></main>'
  const early: string[] = []
  const hooks = () => { early.push(...[...document.head.querySelectorAll('link[rel=modulepreload]')].map((l) => `${l.getAttribute('href')} ${heading()}`)); return gate() }
  await swap(new URL('/guide/next/', location.href), async () => new Response(page), hooks)
  expect(heading()).toBe('New') // not held by slow.js, nor stopped by broken.js
  // downloading while the hooks run, the old page still on screen (#1857 review: run only after them)
  expect(early.sort()).toEqual(['http://localhost:3000/assets/a.js Old', 'http://localhost:3000/assets/broken.js Old', 'http://localhost:3000/assets/slow.js Old', 'http://localhost:3000/guide/next/assets/c.js Old'])
  await new Promise((r) => setTimeout(r, 50))
  expect(loads.sort()).toEqual(['a New', 'c New'])
})

// #904 item 7 (#905 item 4): a swap takes the new page's language and direction; a page that sets none clears them.
test('#904: swap() sets <html lang> and dir from the new page, and clears them when it sets none', async () => {
  const root = document.documentElement
  root.setAttribute('lang', 'en')
  try {
    document.body.innerHTML = '<h1>Old</h1>'
    await swap(new URL('http://x/fr'), async () => new Response('<title>F</title><html lang="ar" dir="rtl"><body><h1>F</h1></body>'))
    expect([root.lang, root.dir]).toEqual(['ar', 'rtl'])
    await swap(new URL('http://x/en'), async () => new Response('<title>E</title><html lang="en"><body><h1>E</h1></body>'))
    expect([root.lang, root.dir]).toEqual(['en', ''])
    await swap(new URL('http://x/none'), async () => new Response('<title>N</title><body><h1>N</h1></body>'))
    expect(root.lang).toBe('')
  } finally { root.removeAttribute('lang'); root.removeAttribute('dir') }
})

// #904·5: a link marked data-cl-reload or rel="external", and a URL to a file (a feed, a text file, a PDF), load as the
// browser loads them: no fragment request first. A page's URL (no extension, or .html) is taken over.
test('#904·5: data-cl-reload, rel="external" and file URLs are not taken over', () => {
  const link = (attrs: string) => {
    document.body.innerHTML = `<a href="/next/" ${attrs}><span>go</span></a>`
    return document.querySelector('span')!
  }
  const taken = (url: string, source?: Element, by: Parameters<typeof onNavigate>[1] = fragmentsPick) => {
    const { e } = navigateEvent(url, [])
    let intercepted = false
    e.intercept = () => { intercepted = true }
    ;(e as { sourceElement?: Element }).sourceElement = source
    onNavigate(e as never, by)
    return intercepted
  }
  expect(taken('http://x/next/', link(''))).toBe(true)
  expect(taken('http://x/next.html')).toBe(true)
  expect(taken('http://x/v1.2')).toBe(true) // a dot and digits: a version, not a file
  expect(taken('http://x/next/', link('data-cl-reload'))).toBe(false)
  expect(taken('http://x/next/', link('rel="noopener external"'))).toBe(false)
  for (const file of ['http://x/feed.xml', 'http://x/notes/file.txt?x=1', 'http://x/a.pdf']) expect([file, taken(file)]).toEqual([file, false])
  // A client route's dotted param is the router's to take (#1711 review): only the fragment navigator skips files
  expect(taken('http://x/users/john.smith', undefined, () => () => Promise.resolve())).toBe(true)
  expect(taken('http://x/users/john.smith', link('data-cl-reload'), () => () => Promise.resolve())).toBe(false)
})

// #903·2: a kept island, and each island in a kept element, gets the props the new page rendered it with, in place
// (the loader's __clUpdate: state and DOM stay), so a layout's <badge data-cl-persist [label]="title"> follows the page.
test('#903·2: kept islands take the new page\'s props in place', async () => {
  const updates: [string, string][] = []
  const g = globalThis as { __clUpdate?: unknown }
  const before = g.__clUpdate
  g.__clUpdate = (el: Element, next: Element) => el.localName == 'cl-island' && (updates.push([el.id, next.getAttribute('p')!]), true) // as the loader's: only an island takes props
  try {
    document.body.innerHTML = '<main data-cl-swap><cl-island id="b" c="badge" p="{&quot;label&quot;:&quot;One&quot;}" data-cl-persist="badge"></cl-island><div data-cl-persist="side"><cl-island id="s" c="nav" p="{}"></cl-island></div></main>'
    await swap(new URL('http://x/two'), async () => new Response('<title>Two</title><main data-cl-swap><cl-island c="badge" p="{&quot;label&quot;:&quot;Two&quot;}" data-cl-persist="badge"></cl-island><div data-cl-persist="side"><cl-island c="nav" p="{&quot;at&quot;:2}"></cl-island></div></main>'))
    expect(updates).toEqual([['b', '{"label":"Two"}'], ['s', '{"at":2}']])
    expect(document.querySelector('#b')).not.toBeNull() // the same element, kept
  } finally {
    g.__clUpdate = before
  }
})

// #1711 review: islands in a kept element pair with the new page's by component, not by place: [A, B] kept, the new
// page rendering only B, B gets B's props
test('#1711 review: a kept element\'s islands pair by component when a sibling is gone', async () => {
  const updates: [string, string][] = []
  const g = globalThis as { __clUpdate?: unknown }
  const before = g.__clUpdate
  g.__clUpdate = (el: Element, next: Element) => el.localName == 'cl-island' && el.getAttribute('c') == next.getAttribute('c') && (updates.push([el.id, next.getAttribute('p')!]), true)
  try {
    document.body.innerHTML = '<main data-cl-swap><div data-cl-persist="side"><cl-island id="a" c="a" p="{}"></cl-island><cl-island id="b" c="b" p="{}"></cl-island></div></main>'
    await swap(new URL('http://x/two'), async () => new Response('<title>Two</title><main data-cl-swap><div data-cl-persist="side"><cl-island c="b" p="{&quot;at&quot;:2}"></cl-island></div></main>'))
    expect(updates).toEqual([['b', '{"at":2}']])
  } finally {
    g.__clUpdate = before
  }
})

// #1711 review: a kept island the loader refuses new props for (its import failed: neither attached nor loading) keeps
// them in its p, so the loader's retry attaches it with the new page's props, not the old
test('#1711 review: a refused update leaves the new props on the kept island', async () => {
  const g = globalThis as { __clUpdate?: unknown }
  const before = g.__clUpdate
  g.__clUpdate = () => false
  try {
    document.body.innerHTML = '<main data-cl-swap><div id="w" data-cl-persist="side"><cl-island id="a" c="a" p="{}"></cl-island></div></main>'
    await swap(new URL('http://x/two'), async () => new Response('<title>Two</title><main data-cl-swap><div data-cl-persist="side"><cl-island c="a" p="{&quot;at&quot;:2}"></cl-island></div></main>'))
    expect([document.querySelector('#a')!.getAttribute('p'), document.querySelector('#w')!.hasAttribute('p')]).toEqual(['{"at":2}', false])
  } finally {
    g.__clUpdate = before
  }
})

test('#868·5: a superseded swap takes away the stylesheets it added, unless a newer swap uses them; the page\'s own stay', async () => {
  document.head.innerHTML = '<link rel="stylesheet" href="/base.css">'
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  const page = (...css: string[]) => async () => new Response(`<title>N</title>${css.map((c) => `<link rel="stylesheet" href="${c}">`).join('')}<main data-cl-swap>new</main>`)
  await loadAdded(swap(new URL('http://x/a'), page('/base.css', '/a.css'), () => false))
  expect(hrefs()).toEqual(['/base.css'])
  expect(document.querySelector('main')!.textContent).toBe('old')
  // a newer swap reuses the link the stale one added: it stays
  let current = true
  const stale = swap(new URL('http://x/a'), page('/a.css', '/b.css'), () => !current)
  await new Promise((r) => setTimeout(r, 0))
  const newer = swap(new URL('http://x/c'), page('/a.css'), () => current)
  await loadAdded(Promise.all([stale, newer]) as unknown as Promise<void>)
  expect(hrefs()).toEqual(['/base.css', '/a.css'])
  expect(document.querySelector('main')!.textContent).toBe('new')
})

// A browser parses the fragment's leading tags into its <head> (happy-dom doesn't: written out here; the docs e2e runs the real one)
test('#849 P8: the new page\'s keyed head tags replace the old page\'s; one it doesn\'t set goes; the viewport and other tags stay', async () => {
  document.head.innerHTML = '<meta name="viewport" content="width=device-width"><meta name="description" content="page a/one"><meta property="og:image" content="/a.png"><link rel="canonical" href="/a/one/"><link rel="icon" href="/i.png">'
  document.body.innerHTML = '<h1>A</h1>'
  await swap(new URL('http://x/b/one/'), async () => new Response('<head><title>B</title><meta name="description" content="page b/one"><link rel="canonical" href="/b/one/"></head><body><h1>B</h1></body>'))
  document.head.querySelector('title')?.remove() // document.title's own
  expect(document.head.innerHTML).toBe('<meta name="viewport" content="width=device-width"><link rel="icon" href="/i.png"><meta name="description" content="page b/one"><link rel="canonical" href="/b/one/">')
})

test("review: the next page's data is handed over before its island modules start loading (a sent store's module reads it)", async () => {
  document.body.innerHTML = '<main data-cl-swap><h1>Old</h1></main>'
  const order: string[] = []
  const g = globalThis as { __clData?: (doc: Document) => void }
  g.__clData = (doc) => void order.push(`data ${doc.querySelector('script#cl-data')?.textContent}`)
  const get = async () => new Response('<title>N</title><main data-cl-swap><cl-island c="x" src="http://x/x.js" p="{}"></cl-island><script type="application/json" id="cl-data">{"t":[]}</script></main>')
  try {
    await swap(new URL('http://x/n'), get)
    expect(order).toEqual(['data {"t":[]}'])
  } finally { delete g.__clData }
})

test('#1857 review: a swap superseded while its stylesheets load or its hooks run hands over none of its page data, and runs none of its modules', async () => {
  document.body.innerHTML = '<main data-cl-swap><h1>Old</h1></main>'
  const handed: string[] = []
  const g = globalThis as { __clData?: (doc: Document) => void }
  g.__clData = (doc) => void handed.push(doc.querySelector('script#cl-data')!.textContent!)
  const get = async () => new Response('<title>N</title><main data-cl-swap><cl-island c="x" src="/assets/x1857.js"></cl-island><script type="application/json" id="cl-data">{"t":[]}</script></main>')
  try {
    await swap(new URL('http://localhost:3000/n'), get, () => false)
    expect(handed).toEqual([])
    expect(document.querySelector('main h1')!.textContent).toBe('Old')
    // downloaded only: a modulepreload link runs nothing
    expect(document.head.querySelector('link[rel=modulepreload]')?.getAttribute('href')).toBe('http://localhost:3000/assets/x1857.js')
  } finally { delete g.__clData }
})

test("#1943: an <svg>'s <title> in the swapped region is kept (the icon's accessible name); the fragment's own title is not", async () => {
  document.body.innerHTML = '<main data-cl-swap>old</main>'
  const icon = '<svg viewBox="0 0 1 1"><title>Close</title><path d="M0 0"/></svg>'
  await swap(new URL('http://x/n'), async () => new Response(`<title>N</title><main data-cl-swap><button>${icon}</button></main>`))
  expect(document.title).toBe('N')
  expect(document.querySelector('main svg title')?.textContent).toBe('Close')
  document.body.innerHTML = '<p>old</p>'
  await swap(new URL('http://x/m'), async () => new Response(`<title>M</title><p>${icon}</p>`))
  expect([...document.body.querySelectorAll('title')].map((t) => t.textContent)).toEqual(['Close']) // the svg's only
})

test('#1945: a page with no lang or dir leaves none on <html>, not lang=""; hreflang alternates follow the page', async () => {
  const root = document.documentElement
  root.setAttribute('lang', 'en')
  root.setAttribute('dir', 'ltr')
  document.head.innerHTML = '<link rel="alternate" hreflang="fr" href="/fr/a"><link rel="icon" href="/i.png">'
  try {
    document.body.innerHTML = '<h1>Old</h1>'
    await swap(new URL('http://x/b'), async () => new Response('<head><title>B</title><link rel="alternate" hreflang="de" href="/de/b"></head><body><h1>B</h1></body>'))
    expect([root.hasAttribute('lang'), root.hasAttribute('dir')]).toEqual([false, false])
    expect([...document.head.querySelectorAll('link[hreflang]')].map((l) => l.getAttribute('hreflang'))).toEqual(['de'])
    expect(document.head.querySelector('link[rel=icon]')).not.toBeNull()
  } finally { root.removeAttribute('lang'); root.removeAttribute('dir'); document.head.innerHTML = '' }
})
