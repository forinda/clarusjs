// @vitest-environment happy-dom
// #179: one place decides which navigations clarusjs takes over, for the fragment navigator and the client router.
import { afterEach, expect, test, vi } from 'vitest'
import { onNavigate, type Render } from '../../src/runtime/navigate.ts'

type Fake = Parameters<typeof onNavigate>[0] & { handler?: () => Promise<void>; precommit?: () => Promise<void> }
const event = (url: string, over: Partial<Fake> = {}): Fake => {
  const e: Fake = {
    canIntercept: true, hashChange: false, downloadRequest: null, formData: null, navigationType: 'push',
    destination: { url, sameDocument: false }, signal: new AbortController().signal, scroll: () => {},
    intercept: (options) => { e.handler = options.handler; e.precommit = options.precommitHandler },
    ...over,
  }
  return e
}

const rendered: string[] = []
let failing = false
const render: Render = async (url) => { if (failing) throw new Error('500'); rendered.push(url.pathname) }
// Like the router: only its own routes.
const pick = (url: URL) => !url.pathname.startsWith('/static') && render
const nav = (e: Fake) => onNavigate(e, pick)
const reload = vi.fn()
const assign = vi.fn()
vi.stubGlobal('location', { href: 'http://x/', reload, assign })
afterEach(() => { rendered.length = 0; failing = false; reload.mockClear(); assign.mockClear() })

test('a #hash, downloads, forms, cross-origin and the page’s own pushState/replaceState are left alone', () => {
  const left = [
    event('http://x/a#b', { hashChange: true }),
    event('http://x/file.zip', { downloadRequest: '' }),
    event('http://x/form', { formData: new FormData() }),
    event('http://y/a', { canIntercept: false }),
    event('http://x/a?tab=2', { destination: { url: 'http://x/a?tab=2', sameDocument: true } }),
    event('http://x/a?tab=3', { navigationType: 'replace', destination: { url: 'http://x/a?tab=3', sameDocument: true } }),
  ]
  for (const e of left) nav(e)
  expect(left.filter((e) => e.handler)).toEqual([])
})

test('back/forward between same-document entries is taken over; URLs the picker declines are left alone', async () => {
  const back = event('http://x/guide', { navigationType: 'traverse', destination: { url: 'http://x/guide', sameDocument: true } })
  nav(back)
  await back.handler!()
  const app = event('http://x/app/7')
  nav(app)
  await app.handler!()
  const declined = event('http://x/static/page')
  nav(declined)
  expect(declined.handler).toBeUndefined()
  expect(rendered).toEqual(['/guide', '/app/7'])
})

test('a failed render reloads the page once and is reported; that URL is then left to the browser', async () => {
  failing = true
  const e = event('http://x/app/broken')
  nav(e)
  location.href = 'http://x/app/broken' // committed (the browser changes the URL before running handler)
  await expect(e.handler!()).rejects.toThrow('500') // rejected, so the Navigation API reports it (navigateerror)
  await new Promise((r) => setTimeout(r))
  expect(reload).toHaveBeenCalledOnce()
  const again = event('http://x/app/broken')
  nav(again)
  expect(again.handler).toBeUndefined()
})

test('a replaceState while a render is in flight is taken over (it aborts that render); a newer navigation makes the older stale', async () => {
  const currents: (() => Promise<boolean> | boolean)[] = []
  const finishes: (() => void)[] = []
  const slowPick = () => (_: URL, isCurrent: () => Promise<boolean> | boolean) => { currents.push(isCurrent); return new Promise<void>((done) => finishes.push(done)) }
  const slow = event('http://x/slow')
  onNavigate(slow, slowPick)
  const first = slow.handler!()
  await new Promise((r) => setTimeout(r)) // past its guarding step (#1544): rendering
  const replace = event('http://x/slow#top', { navigationType: 'replace', destination: { url: 'http://x/slow#top', sameDocument: true } })
  onNavigate(replace, slowPick)
  expect(replace.handler).toBeDefined()
  const second = replace.handler!()
  await new Promise((r) => setTimeout(r))
  expect(await currents[0]!()).toBe(false)
  expect(await currents[1]!()).toBe(true)
  for (const done of finishes) done()
  await Promise.all([first, second])
  // Once nothing is in flight, the page's own replaceState is left alone again.
  const later = event('http://x/a?x=1', { navigationType: 'replace', destination: { url: 'http://x/a?x=1', sameDocument: true } })
  nav(later)
  expect(later.handler).toBeUndefined()
})

// #182: transition steps, reported to clarusjs/navigation through globalThis.__clNav (when an island loaded it).
type T = { from: URL; to: URL; type: string; phase: string; signal: AbortSignal }
const g = globalThis as { __clNav?: (step: string | undefined, t: T) => unknown }
const attr = () => document.documentElement.dataset.clNavigating
afterEach(() => { delete g.__clNav })

test('steps: guarding while beforeNavigate hooks run (#1544), loading while fetching, swapping before the DOM change (awaited), swapped after, then idle', async () => {
  const seen: string[] = []
  g.__clNav = async (step, t) => {
    seen.push(`${step} ${attr()} ${t.phase} ${t.from.pathname}>${t.to.pathname} ${t.type}`)
    if (step == 'swapping') { await new Promise((r) => setTimeout(r, 5)); seen.push('waited') }
  }
  const pick = () => async (_: URL, gate: () => Promise<boolean> | boolean) => {
    seen.push(`render ${attr()}`)
    if (await gate()) seen.push(`swap ${attr()}`)
  }
  vi.stubGlobal('location', { href: 'http://x/from', reload })
  const e = event('http://x/to')
  onNavigate(e, pick)
  await e.handler!()
  expect(seen).toEqual([
    'guarding guarding guarding /from>/to push', 'loading loading loading /from>/to push', 'render loading', 'swapping swapping swapping /from>/to push', 'waited',
    'swap swapping', 'swapped swapping swapping /from>/to push', 'undefined undefined swapping /from>/to push',
  ])
  expect(attr()).toBeUndefined()
})

// #1544: the guarding step (the hub awaits async beforeNavigate hooks there) comes before any request; a navigation
// cancelled or superseded meanwhile never fetches, and leaves no phase.
test('#1544: the navigator waits for the guarding step before it renders; one aborted meanwhile never renders', async () => {
  let pass = () => {}
  g.__clNav = (step) => (step == 'guarding' ? new Promise<void>((r) => (pass = r)) : undefined)
  const renders: string[] = []
  const pick = () => async (url: URL) => { renders.push(url.pathname) }
  const e = event('http://x/guarded')
  onNavigate(e, pick)
  const done = e.handler!()
  await new Promise((r) => setTimeout(r))
  expect(attr()).toBe('guarding')
  expect(renders).toEqual([])
  pass()
  await done
  expect(renders).toEqual(['/guarded'])
  const cancel = new AbortController()
  const stopped = event('http://x/stopped', { signal: cancel.signal })
  onNavigate(stopped, pick)
  const run = stopped.handler!()
  await new Promise((r) => setTimeout(r))
  cancel.abort() // a hook returned false: stop()
  pass()
  await run
  expect(renders).toEqual(['/guarded'])
  expect(attr()).toBeUndefined()
})

test('without clarusjs/navigation, the phase is still on <html> for CSS', async () => {
  const phases: (string | undefined)[] = []
  const e = event('http://x/css')
  onNavigate(e, () => async (_, gate) => { phases.push(attr()); await gate(); phases.push(attr()) })
  await e.handler!()
  expect(phases).toEqual(['loading', 'swapping'])
  expect(attr()).toBeUndefined()
})

test('a step that throws (an in-between hook) falls back to a page load, reported as an error', async () => {
  g.__clNav = (step) => { if (step == 'swapping') throw new Error('hook') }
  const e = event('http://x/to2')
  onNavigate(e, () => async (_, gate) => { await gate() })
  location.href = 'http://x/to2' // committed
  await expect(e.handler!()).rejects.toThrow('hook')
  await new Promise((r) => setTimeout(r))
  expect(reload).toHaveBeenCalledOnce()
  expect(attr()).toBeUndefined()
})

test('a newer navigation aborts the older one’s signal; the older never swaps', async () => {
  const signals: AbortSignal[] = []
  let release = () => {}
  g.__clNav = (step, t) => {
    if (step != 'swapping') return
    signals.push(t.signal)
    if (signals.length === 1) return new Promise<void>((r) => { release = r })
  }
  const swapped: string[] = []
  const pick = () => async (url: URL, gate: () => Promise<boolean> | boolean) => { if (await gate()) swapped.push(url.pathname) }
  const old = new AbortController()
  const first = event('http://x/one', { signal: old.signal })
  onNavigate(first, pick)
  const one = first.handler!()
  await new Promise((r) => setTimeout(r))
  const second = event('http://x/two')
  onNavigate(second, pick)
  old.abort() // what the browser does to the older navigation
  const two = second.handler!()
  release()
  await Promise.all([one, two])
  expect(signals[0]!.aborted).toBe(true)
  expect(swapped).toEqual(['/two'])
  expect(attr()).toBeUndefined()
})

// #193: where the browser can hold the URL (precommit handlers), it changes only once the page is ready to swap in,
// so aborting before that leaves page and URL as they were. Requests get the navigation's signal.
const precommit = () => {}
afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('location', { href: 'http://x/', reload, assign }) })

test('the URL is held while the page loads: committed at the swap step, before the swap; requests get the signal', async () => {
  precommit()
  const seen: string[] = []
  let signal: AbortSignal | undefined
  const e = event('http://x/held')
  onNavigate(e, () => async (_, gate, s) => { signal = s; seen.push('loading'); if (await gate()) seen.push('swap') })
  expect(e.precommit).toBeDefined()
  await e.precommit!() // resolves once the page reached the swap step
  seen.push('commit')
  await e.handler!()
  expect(seen).toEqual(['loading', 'commit', 'swap'])
  expect(signal).toBe(e.signal)
})

test('aborted while loading: the precommit settles, nothing reloads, the phase clears (the URL never changed)', async () => {
  precommit()
  const abort = new AbortController()
  const e = event('http://x/slow', { signal: abort.signal })
  onNavigate(e, () => async (_, __, s) => { await new Promise((_, fail) => s!.addEventListener('abort', () => fail(new DOMException('', 'AbortError')))) })
  const held = e.precommit!()
  abort.abort()
  await held.catch(() => {})
  expect(reload).not.toHaveBeenCalled()
  expect(assign).not.toHaveBeenCalled()
  expect(document.documentElement.dataset.clNavigating).toBeUndefined()
})

test('a failure before the URL changed loads the new page normally (not a reload of the old one)', async () => {
  precommit()
  const e = event('http://x/broken')
  onNavigate(e, () => async () => { throw new Error('500') })
  // Review (#186): the precommit promise rejects with the error itself (reported as navigateerror); the normal load
  // starts after that, so it doesn't turn the failure into a cancellation.
  await expect(e.precommit!()).rejects.toThrow('500')
  expect(assign).not.toHaveBeenCalled()
  await new Promise((r) => setTimeout(r))
  expect(assign).toHaveBeenCalledWith('http://x/broken')
  expect(reload).not.toHaveBeenCalled()
})

test('#904 item 4: a page to load normally (its render throws 0) isn\'t reported: the URL is let in, then the page reloads', async () => {
  precommit()
  // offline too: the server answered, so the page is there to load
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const e = event('http://x/no-fragment')
  onNavigate(e, () => async () => { throw 0 })
  await expect(e.precommit!()).resolves.toBeUndefined() // not navigateerror: the browser commits the URL
  location.href = 'http://x/no-fragment'
  await expect(e.handler!()).resolves.toBeUndefined()
  expect(reload).not.toHaveBeenCalled() // only once the navigation has ended (starting a load before would cancel it)
  await new Promise((r) => setTimeout(r))
  expect(reload).toHaveBeenCalledOnce()
  expect(assign).not.toHaveBeenCalled()
  const again = event('http://x/no-fragment')
  onNavigate(again, () => render)
  expect(again.handler).toBeUndefined() // its reload is left to the browser
  online.mockRestore()
})

test('#1512 review: a render that throws a status under 500 loads the page unreported; a 5xx (the page threw) is reported, then the page loads', async () => {
  precommit()
  const quiet = event('http://x/missing')
  onNavigate(quiet, () => async () => { throw 404 })
  await expect(quiet.precommit!()).resolves.toBeUndefined()
  const threw = event('http://x/boom')
  onNavigate(threw, () => async () => { throw 500 })
  await expect(threw.precommit!()).rejects.toBe(500) // navigateerror
  await new Promise((r) => setTimeout(r))
  expect(assign).toHaveBeenCalledWith('http://x/boom')
})

test('#904: offline, a failed page change stays on the page (and its URL), reported; back online, the link works', async () => {
  precommit()
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const e = event('http://x/away')
  onNavigate(e, () => async () => { throw new TypeError('Failed to fetch') })
  await expect(e.precommit!()).rejects.toThrow('Failed to fetch') // reported as navigateerror
  await new Promise((r) => setTimeout(r))
  expect(assign).not.toHaveBeenCalled() // not the browser's error page: what the visitor typed is still there
  expect(reload).not.toHaveBeenCalled()
  online.mockReturnValue(true)
  const again = event('http://x/away')
  onNavigate(again, () => render)
  expect(again.precommit).toBeDefined() // still taken over: offline didn't mark it as a page to load normally
  online.mockRestore()
})

test('back/forward change the URL at once; a browser without precommit handlers only runs handler', async () => {
  const e = event('http://x/traverse', { navigationType: 'traverse' })
  onNavigate(e, () => render)
  expect(e.precommit).toBeUndefined()
  await e.handler!()
  const old = event('http://x/old-browser')
  onNavigate(old, () => render)
  await old.handler!() // precommitHandler ignored: the URL changed at once, and the page still renders
  expect(rendered).toEqual(['/traverse', '/old-browser'])
})

test('a reload is a real reload: location.reload() (the dev server\'s too) runs the page\'s scripts again', () => {
  const e = event('http://x/page', { navigationType: 'reload' })
  const pick = vi.fn(() => render)
  onNavigate(e, pick)
  expect(e.handler).toBeUndefined() // not intercepted
  expect(pick).not.toHaveBeenCalled()
})

test('the page’s own replaceState while a held URL loads is left alone, and the navigation goes on to its page', async () => {
  const navigate = vi.fn()
  vi.stubGlobal('navigation', { navigate })
  const e = event('http://x/target')
  onNavigate(e, () => async (_, gate) => { await gate() })
  const held = e.precommit!()
  const own = event('http://x/#top', { navigationType: 'replace', destination: { url: 'http://x/#top', sameDocument: true } })
  onNavigate(own, () => render)
  expect(own.handler).toBeUndefined() // not taken over: the URL never left this page
  await new Promise((r) => setTimeout(r))
  expect(navigate).toHaveBeenCalledWith('http://x/target') // the clicked page still comes
  void held
})

test('review (#186): a navigation cancelled before its handlers run (beforeNavigate) leaves no phase and no held URL', async () => {
  const navigate = vi.fn()
  vi.stubGlobal('navigation', { navigate })
  const cancel = new AbortController()
  const e = event('http://x/cancelled', { signal: cancel.signal })
  onNavigate(e, () => render)
  cancel.abort() // the browser aborts it; neither precommitHandler nor handler ever runs
  await new Promise((r) => setTimeout(r))
  expect(document.documentElement.dataset.clNavigating).toBeUndefined()
  const own = event('http://x/?tab=2', { navigationType: 'push', destination: { url: 'http://x/?tab=2', sameDocument: true } })
  onNavigate(own, () => render)
  await new Promise((r) => setTimeout(r))
  expect(navigate).not.toHaveBeenCalled() // not sent to the cancelled URL
})

test('scroll: the browser handles it (restores on back/forward, top on a new page) unless navigate() asked to keep it', () => {
  const seen: string[] = []
  const withScroll = (info?: unknown) => {
    const e = event('http://x/a', { info } as Partial<Fake>)
    e.intercept = (options: { scroll?: string }) => { seen.push(options.scroll ?? 'unset') }
    onNavigate(e, () => render)
  }
  withScroll()
  withScroll({ scroll: false })
  expect(seen).toEqual(['unset', 'manual']) // unset: the browser's own, 'after-transition'
})

test('scroll: false puts the position back after the swap, even if swapping the content moved it', async () => {
  vi.stubGlobal('scrollX', 0)
  vi.stubGlobal('scrollY', 900)
  const to: [number, number][] = []
  vi.stubGlobal('scrollTo', (x: number, y: number) => { to.push([x, y]) })
  const e = event('http://x/list?q=a', { info: { scroll: false } } as Partial<Fake>)
  onNavigate(e, () => async () => { vi.stubGlobal('scrollY', 0) }) // the swap left the page at the top
  await e.handler!()
  expect(to.at(-1)).toEqual([0, 900])
})

test('#1017 review: the page\'s own inline scroll-behavior comes back after a navigation, untouched by a cancelled one, and across overlapping ones', async () => {
  // A fresh module: earlier tests leave navigations that never end.
  vi.resetModules()
  const { onNavigate: take } = await import('../../src/runtime/navigate.ts')
  const nav = (e: Fake) => take(e, pick)
  const { style } = document.documentElement
  const later = () => new Promise((r) => setTimeout(r, 350))
  style.scrollBehavior = 'smooth'
  // Committed: instant during the navigation, the page's own value back after it.
  const e = event('http://x/a')
  nav(e)
  const done = e.handler!()
  expect(style.scrollBehavior).toBe('auto')
  await done
  await later()
  expect(style.scrollBehavior).toBe('smooth')
  // Cancelled before its commit: never overridden, so nothing to put back.
  const cancel = new AbortController()
  nav(event('http://x/b', { signal: cancel.signal }))
  cancel.abort()
  style.scrollBehavior = 'auto' // the page's own change meanwhile stays
  await later()
  expect(style.scrollBehavior).toBe('auto')
  // A committed navigation, then a newer one cancelled before its commit: the page's value still comes back.
  style.scrollBehavior = 'smooth'
  const old = new AbortController()
  const first = event('http://x/c', { signal: old.signal })
  nav(first)
  void first.handler!()
  const cancelled = new AbortController()
  nav(event('http://x/d', { signal: cancelled.signal }))
  old.abort()
  cancelled.abort()
  await later()
  expect(style.scrollBehavior).toBe('smooth')
  style.scrollBehavior = ''
})

test('#1017 review: a client route installing the next page\'s <html> keeps scrolling instant, then puts back that page\'s own scroll-behavior', async () => {
  vi.resetModules()
  const { onNavigate: take } = await import('../../src/runtime/navigate.ts')
  const { swapIn } = await import('../../src/runtime/router.ts')
  const { style } = document.documentElement
  const page = (own: string) => `<html${own ? ` style="scroll-behavior: ${own}"` : ''}><head><title>T</title></head><body></body></html>`
  const go = async (url: string, own: string) => {
    const e = event(url)
    take(e, () => async (_url, gate) => { if (await gate()) await swapIn(new DOMParser().parseFromString(page(own), 'text/html')) })
    await e.handler!()
    return e
  }
  style.scrollBehavior = 'smooth'
  // The next page has none: its root attributes replace these, and scrolling stays instant until the navigation ends.
  await go('http://x/one', '')
  expect(style.scrollBehavior).toBe('auto')
  await new Promise((r) => setTimeout(r, 350))
  expect(style.scrollBehavior).toBe('') // that page's own, not the one before's smooth
  // The next page's own auto comes back, not the outgoing page's smooth.
  style.scrollBehavior = 'smooth'
  await go('http://x/two', 'auto')
  await new Promise((r) => setTimeout(r, 350))
  expect(style.scrollBehavior).toBe('auto')
  // And its smooth.
  style.scrollBehavior = ''
  await go('http://x/three', 'smooth')
  expect(style.scrollBehavior).toBe('auto')
  await new Promise((r) => setTimeout(r, 350))
  expect(style.scrollBehavior).toBe('smooth')
  document.documentElement.removeAttribute('style')
})

test('#1054: offline, a Back that fails goes back to the entry still shown, which loads nothing', async () => {
  const traverseTo = vi.fn()
  vi.stubGlobal('navigation', { currentEntry: { key: 'shown' }, traverseTo })
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    failing = true
    const back = event('http://x/app/earlier', { navigationType: 'traverse', destination: { url: 'http://x/app/earlier', sameDocument: false, key: 'earlier' } })
    nav(back)
    await expect(back.handler!()).rejects.toThrow('500')
    await new Promise((r) => setTimeout(r))
    expect(traverseTo).toHaveBeenCalledWith('shown')
    expect(reload).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    // That traversal: its URL only, no render
    failing = false
    const restore = event('http://x/app/now', { navigationType: 'traverse', destination: { url: 'http://x/app/now', sameDocument: false, key: 'shown' } })
    let intercepted = false
    restore.intercept = () => { intercepted = true }
    nav(restore)
    expect(intercepted).toBe(true)
    expect(rendered).toEqual([])
  } finally {
    online.mockRestore()
    vi.unstubAllGlobals()
    vi.stubGlobal('location', { href: 'http://x/', reload, assign })
  }
})

test('#1331 review: offline, a Back whose page swapped in and then failed (an afterSwap hook) keeps its URL', async () => {
  const traverseTo = vi.fn()
  vi.stubGlobal('navigation', { currentEntry: { key: 'shown' }, traverseTo })
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    // The page swaps in (its gate let it), then something after the swap fails
    const late: Render = async (_url, gate) => { if (await gate()) throw new Error('afterSwap') }
    const back = event('http://x/app/earlier', { navigationType: 'traverse', destination: { url: 'http://x/app/earlier', sameDocument: false, key: 'earlier' } })
    onNavigate(back, () => late)
    await expect(back.handler!()).rejects.toThrow('afterSwap')
    await new Promise((r) => setTimeout(r))
    expect(traverseTo).not.toHaveBeenCalled() // the page shown is the new URL's
  } finally {
    online.mockRestore()
    vi.unstubAllGlobals()
    vi.stubGlobal('location', { href: 'http://x/', reload, assign })
  }
})

test('#1331 review: offline, a failed Back doesn\'t traverse back over a navigation started after it (onNavigateError)', async () => {
  const traverseTo = vi.fn()
  vi.stubGlobal('navigation', { currentEntry: { key: 'shown' }, traverseTo })
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    failing = true
    const back = event('http://x/app/earlier', { navigationType: 'traverse', destination: { url: 'http://x/app/earlier', sameDocument: false, key: 'earlier' } })
    nav(back)
    await expect(back.handler!()).rejects.toThrow('500')
    failing = false
    nav(event('http://x/app/offline')) // the page's own reaction to the error, before the timer
    await new Promise((r) => setTimeout(r))
    expect(traverseTo).not.toHaveBeenCalled()
    // and nothing waits to swallow a later traversal to that entry
    const later = event('http://x/app/now', { navigationType: 'traverse', destination: { url: 'http://x/app/now', sameDocument: false, key: 'shown' } })
    nav(later)
    await later.handler!()
    expect(rendered).toContain('/app/now')
  } finally {
    online.mockRestore()
    vi.unstubAllGlobals()
    vi.stubGlobal('location', { href: 'http://x/', reload, assign })
  }
})

test('#1331 review: offline, a Back that supersedes a Back still loading restores the page shown, not the one never rendered', async () => {
  const traverseTo = vi.fn()
  const nav0 = { currentEntry: { key: 'C' }, traverseTo }
  vi.stubGlobal('navigation', nav0)
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    const toC = event('http://x/app/c', { navigationType: 'traverse', destination: { url: 'http://x/app/c', sameDocument: false, key: 'C' } })
    onNavigate(toC, () => async (_url, gate) => void (await gate()))
    await toC.handler!() // C is shown
    let release!: () => void
    const slow: Render = (_url, gate, signal) => new Promise((ok, no) => { release = () => ok(gate()); signal?.addEventListener('abort', () => no(new Error('aborted'))) })
    const ctrl = new AbortController()
    const toB = event('http://x/app/b', { navigationType: 'traverse', destination: { url: 'http://x/app/b', sameDocument: false, key: 'B' }, signal: ctrl.signal })
    onNavigate(toB, () => slow)
    nav0.currentEntry = { key: 'B' } // a traverse commits its URL at once
    toB.handler!().catch(() => {})
    ctrl.abort() // the second Back takes over
    failing = true
    const toA = event('http://x/app/a', { navigationType: 'traverse', destination: { url: 'http://x/app/a', sameDocument: false, key: 'A' } })
    nav(toA)
    await expect(toA.handler!()).rejects.toThrow('500')
    await new Promise((r) => setTimeout(r))
    expect(traverseTo).toHaveBeenCalledWith('C') // page C is still the one shown
  } finally {
    online.mockRestore()
    vi.unstubAllGlobals()
    vi.stubGlobal('location', { href: 'http://x/', reload, assign })
  }
})

// #1946: an island's own pushState makes an entry of the page shown: Back to the entry before it stays on the page (its
// popstate is the island's), with no refetch and no swap wiping island state. Back across a swapped page is taken over.
test('#1946: Back between entries of the page shown is left to the page; across a swap it is taken over', async () => {
  vi.resetModules()
  const nav = Object.assign(new EventTarget(), { currentEntry: { key: 'k0' } })
  vi.stubGlobal('navigation', nav)
  try {
    const { takeOver, onNavigate: fresh } = await import('../../src/runtime/navigate.ts')
    const swaps: string[] = []
    const render: Render = async (url, gate) => { if (await gate()) swaps.push(url.pathname) }
    takeOver(() => render)
    const go = (key: string) => { nav.currentEntry = { key }; nav.dispatchEvent(new Event('currententrychange')) }
    const back = (key: string, url: string) => event(url, { navigationType: 'traverse', destination: { url, sameDocument: true, key } as never })
    go('k1') // the island's history.pushState('/app?tab=2')
    const toTab1 = back('k0', 'http://x/app')
    fresh(toTab1, () => render)
    expect(toTab1.handler).toBeUndefined() // the page's own entry: left alone
    const link = event('http://x/other')
    fresh(link, () => render)
    go('k2') // the browser commits the link's URL
    await link.precommit?.()
    await link.handler!()
    expect(swaps).toEqual(['/other'])
    const across = back('k1', 'http://x/app?tab=2')
    fresh(across, () => render)
    expect(across.handler).toBeDefined() // another page: taken over, fetched and swapped in
  } finally { vi.unstubAllGlobals(); vi.stubGlobal('location', { href: 'http://x/', reload, assign }) }
})

// #1946 review: an entry a taken-over navigation commits isn't the shown page's: cancelled before its swap, Back or
// Forward to it is taken over (fetched), not left to the page
test('#1946 review: a committed but cancelled navigation\'s entry belongs to no page: going back to it is taken over', async () => {
  vi.resetModules()
  const nav = Object.assign(new EventTarget(), { currentEntry: { key: 'k0' } })
  vi.stubGlobal('navigation', nav)
  try {
    const { takeOver, onNavigate: fresh } = await import('../../src/runtime/navigate.ts')
    const render: Render = async () => {}
    takeOver(() => render)
    const go = (key: string) => { nav.currentEntry = { key }; nav.dispatchEvent(new Event('currententrychange')) }
    const ac = new AbortController()
    const link = event('http://x/other', { signal: ac.signal })
    fresh(link, () => render)
    go('k1') // committed, then cancelled before its swap
    ac.abort()
    go('k0')
    await new Promise((r) => setTimeout(r))
    const forward = event('http://x/other', { navigationType: 'traverse', destination: { url: 'http://x/other', sameDocument: true, key: 'k1' } as never })
    fresh(forward, () => render)
    expect(forward.handler).toBeDefined()
  } finally { vi.unstubAllGlobals(); vi.stubGlobal('location', { href: 'http://x/', reload, assign }) }
})
