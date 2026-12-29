// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { attachAll } from '../../src/runtime/loader.ts'

test('one failing island does not stop the others, and is logged by name', async () => {
  document.body.innerHTML =
    '<cl-island c="broken" src="/broken.js" p="{}"></cl-island>' +
    '<cl-island c="counter" src="/counter.js" p="{&quot;start&quot;:10}"></cl-island>'
  const attach = vi.fn()
  const load = vi.fn(async (src: string) => {
    if (src === '/broken.js') throw new Error('404')
    return { attach }
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})

  await attachAll(document, load)

  const ok = document.querySelectorAll('cl-island')[1]!
  expect(attach).toHaveBeenCalledWith(ok, { start: 10 }, undefined) // no s attribute: no server state
  expect(ok.hasAttribute('data-cl-ready')).toBe(true)
  expect(String(error.mock.calls[0]?.[0])).toContain('broken')

  await attachAll(document, load)
  expect(attach).toHaveBeenCalledTimes(1)
  error.mockRestore()
})

test('review: islands no longer in the document are released the next time islands attach', async () => {
  const { state, effect } = await import('../../src/runtime/signals.ts')
  const store = state(0)
  const runs: string[] = []
  document.body.innerHTML = '<div id="gone"><cl-island c="a" src="/a.js" p="{}"></cl-island></div><cl-island c="b" src="/b.js" p="{}"></cl-island>'
  const load = async (src: string) => ({ attach: () => { effect(() => { runs.push(`${src}:${store.get()}`) }) } })
  await attachAll(document, load)
  runs.length = 0
  document.getElementById('gone')!.remove() // a navigation swap took it away
  await attachAll(document, load) // what __clAttach does after a swap
  store.set(1)
  expect(runs).toEqual(['/b.js:1']) // the removed island no longer reacts; the other one does
})

test('#1512 review: an island whose cleanup throws as it leaves doesn\'t keep the next one from being released; the error is reported', async () => {
  const { state, effect, onDispose } = await import('../../src/runtime/signals.ts')
  const store = state(0)
  const runs: string[] = []
  document.body.innerHTML = '<div id="gone"><cl-island c="a" src="/a.js" p="{}"></cl-island><cl-island c="b" src="/b.js" p="{}"></cl-island></div>'
  const load = async (src: string) => ({ attach: () => {
    effect(() => { runs.push(`${src}:${store.get()}`) })
    if (src == '/a.js') onDispose(() => { throw new Error('cleanup') })
  } })
  await attachAll(document, load)
  runs.length = 0
  const reported = vi.fn()
  vi.stubGlobal('reportError', reported)
  document.getElementById('gone')!.remove()
  await attachAll(document, load) // resolves: the sweep goes on
  vi.unstubAllGlobals()
  store.set(1)
  expect(runs).toEqual([]) // both released
  expect(reported).toHaveBeenCalledWith(new Error('cleanup'))
})

test('an island module loads only from this origin or the loader own: never another site or a data: URL', async () => {
  document.body.innerHTML =
    '<cl-island c="a" src="https://elsewhere.example/a.js" p="{}"></cl-island>' +
    '<cl-island c="b" src="//elsewhere.example/b.js" p="{}"></cl-island>' +
    '<cl-island c="c" src="data:text/javascript,export const attach=()=>{}" p="{}"></cl-island>' +
    `<cl-island c="d" src="${location.origin}/d.js" p="{}"></cl-island>` +
    '<cl-island c="e" src="/e.js" p="{}"></cl-island>'
  const load = vi.fn(async (_src: string) => ({ attach: () => {} }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  expect(load.mock.calls.map((c) => c[0])).toEqual([`${location.origin}/d.js`, '/e.js'])
  expect(error).toHaveBeenCalledTimes(3)
  error.mockRestore()
})

test('a page with an opaque origin (a sandboxed frame) still refuses a data: island module', async () => {
  vi.stubGlobal('location', { href: 'about:srcdoc', origin: 'null' })
  document.body.innerHTML = '<cl-island c="c" src="data:text/javascript,export const attach=()=>{}" p="{}"></cl-island>'
  const load = vi.fn(async (_src: string) => ({ attach: () => {} }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  expect(load).not.toHaveBeenCalled()
  error.mockRestore()
  vi.unstubAllGlobals()
})

test('the default loader imports src resolved against the page, as the origin check resolved it', async () => {
  // A scheme-relative src resolved against the loader's own URL instead could name another origin than the one approved.
  vi.resetModules()
  const fresh = await import('../../src/runtime/loader.ts') // no loader passed before: the default one
  vi.stubGlobal('location', { href: 'http://page.example/', origin: 'http://page.example' })
  document.body.innerHTML = '<cl-island c="w" src="//page.example/w.js" p="{}"></cl-island>'
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await fresh.attachAll(document)
  // The import tried http://page.example/w.js (Node refuses http: imports); against the loader's file: URL it wouldn't be http:.
  expect(String(error.mock.calls[0]?.[1])).toContain("Received protocol 'http:'")
  error.mockRestore()
  vi.unstubAllGlobals()
})

test('an island holding a parent\'s content that is refused its module fails the parent too (and both retry)', async () => {
  document.body.innerHTML =
    '<cl-island c="a" src="/a.js" p="{}"><cl-island c="b" src="https://elsewhere.example/b.js" p="{}"><!--[s--><b>x</b><!--]s--></cl-island></cl-island>'
  const attach = vi.fn()
  const load = vi.fn(async (_src: string) => ({ attach }))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load)
  expect(attach).not.toHaveBeenCalled()
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-ready')).toBe(false)
  error.mockRestore()
})

test('#834: an island removed while its chunk loads is not attached, and attaches if it is put back', async () => {
  document.body.innerHTML = '<div id="box"><cl-island c="a" src="/a.js" p="{}"><button>a</button></cl-island></div>'
  const island = document.querySelector('cl-island')!
  const attach = vi.fn(() => () => {})
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  const load = vi.fn(async () => { await gate; return { attach } })
  const done = attachAll(document, load)
  island.remove() // a swap, an @if or a row took it out while it loads
  release()
  await done
  expect(attach).not.toHaveBeenCalled()
  expect(island.hasAttribute('data-cl-ready')).toBe(false)
  document.getElementById('box')!.append(island) // put back (a kept node moved in again): it retries
  await attachAll(document, load)
  expect(attach).toHaveBeenCalledTimes(1)
  expect(island.hasAttribute('data-cl-ready')).toBe(true)
})

test('#837 P1: islands read references from the page data block; a block that arrives later (a fragment) replaces the table', async () => {
  const ref = '{&quot;rows&quot;:{&quot;$cl&quot;:&quot;r&quot;,&quot;v&quot;:0}}'
  document.body.innerHTML = `<cl-island c="a" src="/a.js" p="${ref}" s="${ref}"></cl-island><script type="application/json" id="cl-data">{"t":[[1,2,3]]}</script>`
  const attach = vi.fn()
  await attachAll(document, async () => ({ attach }))
  expect(attach).toHaveBeenLastCalledWith(document.querySelector('cl-island'), { rows: [1, 2, 3] }, { rows: [1, 2, 3] })
  // the next page: its region, with its own block
  document.body.innerHTML = `<main><cl-island c="b" src="/b.js" p="${ref}"></cl-island><script type="application/json" id="cl-data">{"t":[["x"]]}</script></main>`
  await attachAll(document, async () => ({ attach }))
  expect(attach).toHaveBeenLastCalledWith(document.querySelector('cl-island'), { rows: ['x'] }, undefined)
})

test('review: only the page data script is read (not another element with its id, nor one that is not JSON), and a page without one has no table', async () => {
  const ref = '{&quot;rows&quot;:{&quot;$cl&quot;:&quot;r&quot;,&quot;v&quot;:0}}'
  const attach = vi.fn()
  const errors: unknown[] = []
  vi.stubGlobal('reportError', (e: unknown) => void errors.push(e))
  try {
    document.body.innerHTML = `<div id="cl-data">{"t":[["clobbered"]]}</div><cl-island c="a" src="/a.js" p="${ref}"></cl-island><script type="application/json" id="cl-data">{"t":[["real"]]}</script>`
    await attachAll(document, async () => ({ attach }))
    expect(attach).toHaveBeenLastCalledWith(document.querySelector('cl-island'), { rows: ['real'] }, undefined)
    document.body.innerHTML = `<cl-island c="b" src="/b.js" p="${ref}"></cl-island><script type="application/json" id="cl-data">{nope</script>`
    await attachAll(document, async () => ({ attach })) // a broken block doesn't stop the others attaching
    expect(errors).toHaveLength(1) // reported
    document.body.innerHTML = `<cl-island c="c" src="/c.js" p="${ref}"></cl-island>`
    await attachAll(document, async () => ({ attach }))
    expect(attach).toHaveBeenLastCalledWith(document.querySelector('cl-island'), { rows: undefined }, undefined) // no block: no table
  } finally { vi.unstubAllGlobals() }
})

test("#836 P2: the page's sent stores are decoded for state() before islands load", async () => {
  document.body.innerHTML = `<cl-island c="a" src="/a.js" p="{}"></cl-island><script type="application/json" id="cl-data">{"t":[],"s":{"cart":["tea"],"at":{"$cl":"d","v":"2026-01-02T00:00:00.000Z"}}}</script>`
  let seen: unknown
  await attachAll(document, async () => { seen = (globalThis as { __clSent?: unknown }).__clSent; return { attach() {} } })
  expect(seen).toEqual({ cart: ['tea'], at: new Date('2026-01-02') })
})

test("#838 P4: the page's cache seeds are decoded for clarusjs/fetch, timed by the browser's clock as they arrive", async () => {
  document.body.innerHTML = `<script type="application/json" id="cl-data">{"t":[],"c":[[["user",7],{"id":7}]]}</script>`
  const before = Date.now()
  await attachAll(document, async () => ({ attach() {} }))
  const s = (globalThis as { __clSeeds?: { at: number; c: unknown } }).__clSeeds!
  expect(s.c).toEqual([[['user', 7], { id: 7 }]])
  expect(s.at).toBeGreaterThanOrEqual(before) // not the server's: clocks differ
})

test('review: a block that parses but is not the right shape, or holds a value that cannot be decoded, is reported; islands attach', async () => {
  const errors: unknown[] = []
  vi.stubGlobal('reportError', (e: unknown) => void errors.push(e))
  const attach = vi.fn()
  try {
    for (const text of ['null', '{"c":{"$cl":"b","v":"not a number"}}']) {
      document.body.innerHTML = `<cl-island c="a" src="/a.js" p="{}"></cl-island><script type="application/json" id="cl-data">${text}</script>`
      await attachAll(document, async () => ({ attach }))
    }
    expect(errors).toHaveLength(2)
    expect(attach).toHaveBeenCalledTimes(2)
    expect((globalThis as { __clSeeds?: unknown }).__clSeeds).toBeUndefined()
  } finally { vi.unstubAllGlobals() }
})

test('review: an island that attaches later reads the table of the page it came with, not one a later block brought', async () => {
  const ref = '{&quot;rows&quot;:{&quot;$cl&quot;:&quot;r&quot;,&quot;v&quot;:0}}'
  document.body.innerHTML = `<aside><cl-island c="late" src="/late.js" a="interaction" p="${ref}"><button>go</button></cl-island></aside><main><script type="application/json" id="cl-data">{"t":[["first page"]]}</script></main>`
  const attach = vi.fn()
  const load = async () => ({ attach })
  await attachAll(document, load)
  // a fragment swap: the region and its block replaced; the aside, with the waiting island, stays
  document.querySelector('main')!.innerHTML = `<script type="application/json" id="cl-data">{"t":[["second page"]]}</script>`
  await attachAll(document, load)
  document.querySelector('button')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  await vi.waitFor(() => expect(attach).toHaveBeenCalled())
  expect(attach.mock.calls[0]![1]).toEqual({ rows: ['first page'] })
})

test("review: __clData(doc) installs a fragment's page data, which the swapped-in page then keeps", async () => {
  const doc = new DOMParser().parseFromString('<main><script type="application/json" id="cl-data">{"t":[],"s":{"who":"Ada"}}</script></main>', 'text/html')
  ;(globalThis as { __clData?: (d: Document) => void }).__clData!(doc)
  expect((globalThis as { __clSent?: unknown }).__clSent).toEqual({ who: 'Ada' })
})

test('#1857 review: a kept island whose import failed retries with the new page\'s props read through the new page\'s table, its own state through its own', async () => {
  const ref = '{&quot;rows&quot;:{&quot;$cl&quot;:&quot;r&quot;,&quot;v&quot;:0}}'
  document.body.innerHTML = `<aside><cl-island c="kept" src="/kept.js" p="${ref}" s="${ref}"></cl-island></aside><main><script type="application/json" id="cl-data">{"t":[["old"]]}</script></main>`
  const attach = vi.fn()
  let online = false
  const load = async () => { if (!online) throw new Error('offline'); return { attach } }
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await attachAll(document, load) // its import fails: neither attached nor loading
  // the next page keeps it, with props referring to its own table
  const doc = new DOMParser().parseFromString(`<main><cl-island c="kept" src="/kept.js" p="${ref}"></cl-island><script type="application/json" id="cl-data">{"t":[["new"]]}</script></main>`, 'text/html')
  const el = document.querySelector('cl-island')!
  const next = doc.querySelector('cl-island')!
  const update = (globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate!
  if (!update(el, next)) el.setAttribute('p', next.getAttribute('p')!) // what fragment navigation does when refused
  online = true
  await attachAll(document, load)
  expect(attach.mock.calls[0]![1]).toEqual({ rows: ['new'] })
  expect(attach.mock.calls[0]![2]).toEqual({ rows: ['old'] }) // fragment navigation keeps its s
  error.mockRestore()
})

test('#1971: attach="idle" asks for idle time with a 2 s cap, so a page that is never idle still attaches it', async () => {
  const calls: unknown[] = []
  vi.stubGlobal('requestIdleCallback', (cb: () => void, o: unknown) => { calls.push(o); cb() })
  try {
    document.body.innerHTML = '<cl-island c="later" src="/later.js" p="{}" a="idle"></cl-island>'
    const attach = vi.fn()
    attachAll(document, async () => ({ attach }))
    await vi.waitFor(() => expect(attach).toHaveBeenCalledOnce())
    expect(calls).toEqual([{ timeout: 2000 }])
  } finally { vi.unstubAllGlobals() }
})
