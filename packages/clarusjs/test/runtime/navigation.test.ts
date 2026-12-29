// @vitest-environment happy-dom
// #180: clarusjs/navigation moves between pages from islands, through whatever navigator the page has.
import { afterEach, expect, test, vi } from 'vitest'

class FakeNavigation extends EventTarget {
  calls: [string, object][] = []
  navigate(url: string, options: object) {
    this.calls.push([url, options])
    return { finished: Promise.resolve() }
  }
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); delete (globalThis as { __clNav?: unknown }).__clNav })

test('navigate() goes through the Navigation API (so fragments or the router take over), push or replace, with state', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { navigate } = await import('../../src/runtime/navigation.ts')
  await navigate('/guide/lists')
  await navigate(new URL('http://localhost:3000/guide/holes'), { replace: true, state: { from: 'search' } })
  expect(navigation.calls).toEqual([
    ['/guide/lists', { history: 'auto', state: undefined, info: { scroll: true } }],
    ['http://localhost:3000/guide/holes', { history: 'replace', state: { from: 'search' }, info: { scroll: true } }],
  ])
})

test('a navigation superseded by a newer one resolves; a failed one rejects', async () => {
  const navigation = new FakeNavigation()
  navigation.navigate = (url) => ({ finished: Promise.reject(url === '/old' ? new DOMException('', 'AbortError') : new Error('500')) })
  vi.stubGlobal('navigation', navigation)
  const { navigate } = await import('../../src/runtime/navigation.ts')
  await expect(navigate('/old')).resolves.toBeUndefined()
  await expect(navigate('/broken')).rejects.toThrow('500')
})

test('without the Navigation API, navigate() is a normal page load', async () => {
  const assign = vi.fn()
  const replace = vi.fn()
  vi.stubGlobal('location', { href: 'http://localhost:3000/', assign, replace })
  const { navigate } = await import('../../src/runtime/navigation.ts')
  await navigate('/a')
  await navigate('/b', { replace: true })
  expect(assign).toHaveBeenCalledWith('/a')
  expect(replace).toHaveBeenCalledWith('/b')
})

// #904·9: a page load can't carry history state, so a state passed without the Navigation API would be dropped
// silently: development says so (Vite drops it from a production build).
test('without the Navigation API, a state passed to navigate() is reported in development, once', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('location', { href: 'http://localhost:3000/', assign: vi.fn(), replace: vi.fn() })
  const { navigate } = await import('../../src/runtime/navigation.ts')
  await navigate('/a')
  expect(warn).not.toHaveBeenCalled()
  await navigate('/b', { state: { from: 'search' } })
  await navigate('/c', { state: 1 })
  expect(warn).toHaveBeenCalledTimes(1)
  expect(String(warn.mock.calls[0]![0])).toMatch(/^\[clarusjs\] navigate\(\): no Navigation API here, so the page loads without its state/)
  warn.mockRestore()
})

test('currentUrl follows the current entry', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  history.replaceState(null, '', '/start')
  const { currentUrl } = await import('../../src/runtime/navigation.ts')
  expect(currentUrl.get()?.pathname).toBe('/start')
  history.replaceState(null, '', '/next?x=1')
  navigation.dispatchEvent(new Event('currententrychange'))
  expect(currentUrl.get()?.href).toBe(`${location.origin}/next?x=1`)
})

// #1227: without the Navigation API, popstate and hashchange don't fire for the page's own pushState/replaceState, so
// currentUrl (and searchParams) went stale. The two history methods are wrapped then, and only then.
test('without the Navigation API, currentUrl follows the page\'s own pushState and replaceState', async () => {
  const { pushState, replaceState } = history
  try {
    history.replaceState(null, '', '/start')
    const { currentUrl, searchParams } = await import('../../src/runtime/navigation.ts')
    history.pushState({ a: 1 }, '', '/pushed?q=x')
    expect(currentUrl.get()?.pathname).toBe('/pushed')
    expect(searchParams.get()?.get('q')).toBe('x')
    expect(history.state).toEqual({ a: 1 })
    history.replaceState(null, '', '#kind')
    expect(currentUrl.get()?.href).toBe(`${location.origin}/pushed?q=x#kind`)
  } finally {
    Object.assign(history, { pushState, replaceState })
  }
})

test('with the Navigation API, the history methods are left alone', async () => {
  const { pushState, replaceState } = history
  vi.stubGlobal('navigation', new FakeNavigation())
  await import('../../src/runtime/navigation.ts')
  expect(history.pushState).toBe(pushState)
  expect(history.replaceState).toBe(replaceState)
})

test('back() goes back one entry', async () => {
  const back = vi.spyOn(history, 'back').mockImplementation(() => {})
  const { back: goBack } = await import('../../src/runtime/navigation.ts')
  goBack()
  expect(back).toHaveBeenCalledOnce()
})

// #181: hooks, released with the island that registered them.
class Navigate extends Event {
  navigationType = 'push'
  destination: { url: string }
  constructor(url: string, cancelable = true) { super('navigate', { cancelable }); this.destination = { url } }
}

test('beforeNavigate sees where a navigation goes and can cancel it', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { beforeNavigate } = await import('../../src/runtime/navigation.ts')
  const seen: string[] = []
  beforeNavigate((to, nav) => { seen.push(`${nav.type} ${to.pathname}`); if (to.pathname === '/stay') nav.cancel() })
  const go = new Navigate('http://localhost:3000/go')
  const stay = new Navigate('http://localhost:3000/stay')
  navigation.dispatchEvent(go)
  navigation.dispatchEvent(stay)
  expect(seen).toEqual(['push /go', 'push /stay'])
  expect([go.defaultPrevented, stay.defaultPrevented]).toEqual([false, true])
})

// #1544: a hook's return value. false cancels and a URL (string or URL) redirects, at once when returned as it is (for
// any navigation, a full page load too); a promise of either is awaited at the navigator's guarding step (navigations
// clarusjs takes over). Nothing goes on.
test('#1544: beforeNavigate returning false cancels; a URL redirects, as a push (a replace stays one); nothing goes on', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { beforeNavigate } = await import('../../src/runtime/navigation.ts')
  beforeNavigate((to) => (to.pathname == '/stay' ? false : to.pathname == '/account' ? '/sign-in' : to.pathname == '/old' ? new URL('http://localhost:3000/new') : undefined))
  const [go, stay, account, old] = ['/go', '/stay', '/account', '/old'].map((p) => new Navigate(`http://localhost:3000${p}`))
  old!.navigationType = 'replace'
  for (const e of [go, stay, account, old]) navigation.dispatchEvent(e!)
  expect([go, stay, account, old].map((e) => e!.defaultPrevented)).toEqual([false, true, true, true])
  await new Promise((r) => setTimeout(r))
  expect(navigation.calls.map(([url, o]) => [url, (o as { history: string }).history])).toEqual([['/sign-in', 'auto'], ['http://localhost:3000/new', 'replace']])
})

test('#1544: an async beforeNavigate is awaited at the guarding step: false stops, a URL supersedes, nothing goes on', async () => {
  const navigation = new FakeNavigation()
  const stop = vi.fn()
  vi.stubGlobal('navigation', navigation)
  vi.stubGlobal('stop', stop)
  const { beforeNavigate, navigating } = await import('../../src/runtime/navigation.ts')
  let answer: (r: unknown) => void = () => {}
  beforeNavigate(() => new Promise<unknown>((r) => (answer = r)) as Promise<false>)
  const t = (to: string) => ({ from: new URL(location.href), to: new URL(to), type: 'push', phase: 'guarding', signal: new AbortController().signal })
  for (const [r, stopped, calls] of [[undefined, 0, 0], [false, 1, 0], ['/sign-in', 2, 1]] as const) {
    navigation.dispatchEvent(new Navigate('http://localhost:3000/account'))
    let done = false
    const guarding = step()('guarding', t('http://localhost:3000/account')).then(() => (done = true))
    await new Promise((r) => setTimeout(r))
    expect(done).toBe(false) // waits for the hook
    expect(navigating.get()).toMatchObject({ phase: 'guarding' })
    answer(r)
    await guarding
    await new Promise((r) => setTimeout(r))
    expect([stop.mock.calls.length, navigation.calls.length]).toEqual([stopped, calls])
  }
  expect(navigation.calls[0]).toEqual(['/sign-in', { history: 'auto', state: undefined, info: { scroll: true } }])
})

// #1946: a guard that throws let the navigation go on, and one that rejects loaded the destination (the navigator's
// failure path): both cancel now (fail closed), with the error reported.
test('#1946: a beforeNavigate that throws cancels at once; one that rejects stops at the guarding step; both reported', async () => {
  const navigation = new FakeNavigation()
  const stop = vi.fn()
  const errors: unknown[] = []
  vi.stubGlobal('navigation', navigation)
  vi.stubGlobal('stop', stop)
  vi.stubGlobal('reportError', (e: unknown) => void errors.push(e))
  const { beforeNavigate } = await import('../../src/runtime/navigation.ts')
  beforeNavigate((to) => { if (to.pathname == '/sync') throw new Error('sync'); if (to.pathname == '/async') return Promise.reject(new Error('async')) })
  const sync = new Navigate('http://localhost:3000/sync')
  navigation.dispatchEvent(sync)
  expect(sync.defaultPrevented).toBe(true)
  navigation.dispatchEvent(new Navigate('http://localhost:3000/async'))
  const t = { from: new URL(location.href), to: new URL('http://localhost:3000/async'), type: 'push', phase: 'guarding', signal: new AbortController().signal }
  await step()('guarding', t) // resolves: the navigator doesn't take the failure path
  await new Promise((r) => setTimeout(r))
  expect(stop).toHaveBeenCalledOnce()
  expect(errors.map((e) => (e as Error).message)).toEqual(['sync', 'async'])
})

test('#1544: an async hook answering after its navigation was superseded does nothing', async () => {
  const navigation = new FakeNavigation()
  const stop = vi.fn()
  vi.stubGlobal('navigation', navigation)
  vi.stubGlobal('stop', stop)
  const { beforeNavigate } = await import('../../src/runtime/navigation.ts')
  beforeNavigate(async () => false)
  navigation.dispatchEvent(new Navigate('http://localhost:3000/a'))
  const aborted = new AbortController()
  aborted.abort()
  await step()('guarding', { from: new URL(location.href), to: new URL('http://localhost:3000/a'), type: 'push', phase: 'guarding', signal: aborted.signal })
  expect(stop).not.toHaveBeenCalled()
})

test('afterNavigate runs once the new page is in; onNavigateError gets the error', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { afterNavigate, onNavigateError } = await import('../../src/runtime/navigation.ts')
  const after: string[] = []
  const errors: string[] = []
  afterNavigate((to) => after.push(to.pathname))
  onNavigateError((to, error) => errors.push(`${to.pathname} ${(error as Error).message}`))
  history.replaceState(null, '', '/arrived')
  navigation.dispatchEvent(new Event('navigatesuccess'))
  navigation.dispatchEvent(Object.assign(new Event('navigateerror'), { error: new Error('500') }))
  expect(after).toEqual(['/arrived'])
  expect(errors).toEqual(['/arrived 500'])
})

// #1493: a navigation cancelled by a newer one (a second click while the first loads) or by stop() is no failure.
test('#1493: onNavigateError skips a cancelled navigation (AbortError)', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { onNavigateError } = await import('../../src/runtime/navigation.ts')
  const errors: string[] = []
  onNavigateError((_, error) => errors.push((error as Error).name))
  navigation.dispatchEvent(Object.assign(new Event('navigateerror'), { error: new DOMException('', 'AbortError') }))
  navigation.dispatchEvent(Object.assign(new Event('navigateerror'), { error: new TypeError('Failed to fetch') }))
  expect(errors).toEqual(['TypeError'])
})

test('hooks registered in an island are released with it', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { afterNavigate } = await import('../../src/runtime/navigation.ts')
  const { scope } = await import('../../src/runtime/signals.ts')
  let runs = 0
  const release = scope(() => afterNavigate(() => runs++))
  navigation.dispatchEvent(new Event('navigatesuccess'))
  release()
  navigation.dispatchEvent(new Event('navigatesuccess'))
  expect(runs).toBe(1)
})

// #182: the navigator reports each step to globalThis.__clNav; the module runs the hooks and updates the store.
type Step = (step: string | undefined, t: object) => Promise<void>
const step = () => (globalThis as { __clNav?: Step }).__clNav!

test('navigating follows the steps, as a new value each time, and is null when idle', async () => {
  const { navigating } = await import('../../src/runtime/navigation.ts')
  expect(navigating.get()).toBeNull()
  const t = { phase: 'loading', to: new URL('http://x/a') }
  await step()('loading', t)
  const first = navigating.get()
  expect(first).toMatchObject({ phase: 'loading' })
  t.phase = 'swapping'
  await step()('swapping', t)
  expect(navigating.get()).not.toBe(first)
  expect(navigating.get()).toMatchObject({ phase: 'swapping' })
  await step()(undefined, t)
  expect(navigating.get()).toBeNull()
})

test('beforeSwap and afterSwap run at their step, in order, awaited, and are released with their island', async () => {
  const { beforeSwap, afterSwap } = await import('../../src/runtime/navigation.ts')
  const { scope } = await import('../../src/runtime/signals.ts')
  const seen: string[] = []
  const release = scope(() => {
    beforeSwap(async () => { await new Promise((r) => setTimeout(r, 5)); seen.push('before 1') })
    beforeSwap(() => { seen.push('before 2') })
    afterSwap(() => { seen.push('after') })
  })
  const t = { phase: 'loading' }
  await step()('loading', t)
  await step()('swapping', t)
  await step()('swapped', t)
  expect(seen).toEqual(['before 1', 'before 2', 'after'])
  release()
  await step()('swapping', t)
  await step()('swapped', t)
  expect(seen).toHaveLength(3)
})

// #193
test('abort() stops the navigation in progress, as the browser’s stop button does', async () => {
  const stop = vi.fn()
  vi.stubGlobal('stop', stop)
  const { abort } = await import('../../src/runtime/navigation.ts')
  abort()
  expect(stop).toHaveBeenCalledOnce()
})

test('review (#186): onNavigateError reports the page it was going to, also when its URL never changed', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { onNavigateError } = await import('../../src/runtime/navigation.ts')
  const errors: string[] = []
  onNavigateError((to) => errors.push(to.pathname))
  history.replaceState(null, '', '/start')
  navigation.dispatchEvent(new Navigate('http://localhost:3000/broken'))
  navigation.dispatchEvent(Object.assign(new Event('navigateerror'), { error: new Error('500') }))
  expect(errors).toEqual(['/broken'])
})

test('review (#186): a hook whose island is released while an earlier hook runs is skipped', async () => {
  const { beforeSwap } = await import('../../src/runtime/navigation.ts')
  const { scope } = await import('../../src/runtime/signals.ts')
  const seen: string[] = []
  let releaseSecond = () => {}
  scope(() => beforeSwap(async () => { seen.push('first'); releaseSecond() }))
  releaseSecond = scope(() => beforeSwap(() => { seen.push('second') }))
  await step()('swapping', { phase: 'swapping' })
  expect(seen).toEqual(['first'])
})

// #183: view transitions, from the navigator's steps: no bytes in the navigation scripts.
test('viewTransitions(): the swap runs inside document.startViewTransition, after beforeSwap; it ends at swapped', async () => {
  const seen: string[] = []
  let finished: Promise<unknown> | undefined
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: unknown) => {
    const update = (typeof arg === 'function' ? arg : (arg as { update: unknown }).update) as () => Promise<unknown> // the object form since Chromium 125 (#903·7)
    seen.push('snapshot')
    finished = Promise.resolve().then(update)
    return { finished, ready: Promise.resolve() }
  }
  const { viewTransitions, beforeSwap } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  beforeSwap(() => { seen.push('beforeSwap') })
  const t = { phase: 'loading' }
  await step()('loading', t)
  await step()('swapping', t)
  seen.push('swap') // the navigator swaps once the swapping step resolves
  let ended = false
  void finished!.then(() => (ended = true))
  await new Promise((r) => setTimeout(r))
  expect(ended).toBe(false) // the transition waits for the new page
  await step()('swapped', t)
  await step()(undefined, t)
  await new Promise((r) => setTimeout(r))
  expect(ended).toBe(true)
  expect(seen).toEqual(['beforeSwap', 'snapshot', 'swap'])
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

// A newer page change (Back before this one swapped) skips the transition: ready rejects, and nobody is told.
test('viewTransitions(): a skipped transition is no unhandled rejection', async () => {
  const unhandled: unknown[] = []
  const onUnhandled = (e: unknown) => unhandled.push(e)
  process.on('unhandledRejection', onUnhandled)
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: unknown) => {
    const update = (typeof arg === 'function' ? arg : (arg as { update: unknown }).update) as () => Promise<unknown> // the object form since Chromium 125 (#903·7)
    const finished = Promise.resolve().then(update)
    return { finished, ready: Promise.reject(new DOMException('Transition was skipped. New ViewTransition started', 'AbortError')) }
  }
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  const t = { phase: 'loading' }
  await step()('swapping', t)
  await step()(undefined, t)
  await new Promise((r) => setTimeout(r, 10))
  process.off('unhandledRejection', onUnhandled)
  expect(unhandled).toEqual([])
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

// A swipe back on iOS or Android already animated the page change (NavigateEvent.hasUAVisualTransition): a view
// transition on top would play a second one, from a snapshot of the page the swipe left.
test('viewTransitions(): no view transition when the browser already animated the navigation; as before otherwise', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const start = vi.fn((arg: { update: () => Promise<unknown> }) => { const finished = Promise.resolve().then(arg.update); return { finished, ready: finished } })
  ;(document as { startViewTransition?: unknown }).startViewTransition = start
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  const go = async (animated: boolean) => {
    navigation.dispatchEvent(Object.assign(new Event('navigate'), { hasUAVisualTransition: animated }))
    const t = { phase: 'loading' }
    await step()('loading', t)
    const swapping = step()('swapping', t)
    await step()('swapped', t)
    await swapping
    await step()(undefined, t)
  }
  await go(true)
  expect(start).not.toHaveBeenCalled()
  await go(false)
  expect(start).toHaveBeenCalledTimes(1)
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

test('without viewTransitions(), or without the browser API, swaps are instant as before', async () => {
  const start = vi.fn()
  ;(document as { startViewTransition?: unknown }).startViewTransition = start
  await import('../../src/runtime/navigation.ts')
  await step()('swapping', { phase: 'swapping' })
  expect(start).not.toHaveBeenCalled()
  delete (document as { startViewTransition?: unknown }).startViewTransition
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  await expect(step()('swapping', { phase: 'swapping' })).resolves.toBeUndefined()
})

class EntryNavigation extends FakeNavigation {
  currentEntry = { getState: () => ({ from: 'search' }) as unknown }
}

test('searchParams: the current query, as a store; it follows the URL', async () => {
  vi.stubGlobal('location', new URL('http://localhost:3000/search?q=lists&page=2'))
  vi.stubGlobal('navigation', new FakeNavigation())
  const { searchParams, currentUrl } = await import('../../src/runtime/navigation.ts')
  expect(searchParams.get()?.get('q')).toBe('lists')
  currentUrl.set(new URL('http://localhost:3000/search?q=forms'))
  expect(searchParams.get()?.get('q')).toBe('forms')
})

test('setSearch: sets and removes query params on the current URL; replaces the entry unless told otherwise', async () => {
  vi.stubGlobal('location', new URL('http://localhost:3000/search?q=lists&page=2&tag=a#top'))
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { setSearch } = await import('../../src/runtime/navigation.ts')
  await setSearch({ q: 'forms', page: null, tag: ['a', 'b'], n: 3 })
  await setSearch({ q: 'x' }, { replace: false, state: { k: 1 } })
  expect(navigation.calls).toEqual([
    ['http://localhost:3000/search?q=forms&tag=a&tag=b&n=3#top', { history: 'replace', state: undefined, info: { scroll: false } }],
    ['http://localhost:3000/search?q=x&page=2&tag=a#top', { history: 'auto', state: { k: 1 }, info: { scroll: false } }],
  ])
  // A filter keeps the visitor where they are; scroll: true goes to the top as a new page would.
  await setSearch({ q: 'y' }, { scroll: true })
  expect(navigation.calls.at(-1)![1]).toMatchObject({ info: { scroll: true } })
})

test('#1972: setSearch keeps the pairs it does not change as written: their encoding, empty values and order', async () => {
  vi.stubGlobal('location', new URL('http://localhost:3000/search?ids=a,b&q=two%20words&flag&page=2'))
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { setSearch } = await import('../../src/runtime/navigation.ts')
  await setSearch({ page: 3, sort: 'new' })
  expect(navigation.calls[0]![0]).toBe('http://localhost:3000/search?ids=a,b&q=two%20words&flag&page=3&sort=new')
})

test('navigationState: what navigate(url, { state }) stored, for this entry', async () => {
  vi.stubGlobal('navigation', new EntryNavigation())
  const { navigationState } = await import('../../src/runtime/navigation.ts')
  expect(navigationState()).toEqual({ from: 'search' })
})

// #903: the update ended at `swapped`, after the new page's islands loaded: a slow chunk froze the old page (4 s, then
// the browser aborts the transition) and clicks meanwhile were lost.
test('viewTransitions(): the transition animates once the new page is in, without waiting for its islands', async () => {
  let finished: Promise<unknown> | undefined
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: unknown) => {
    const update = (typeof arg === 'function' ? arg : (arg as { update: unknown }).update) as () => Promise<unknown> // the object form since Chromium 125 (#903·7)
    finished = Promise.resolve().then(update)
    return { finished, ready: Promise.resolve() }
  }
  const g = globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => Promise<void> }
  let release!: () => void
  const islands = new Promise<void>((r) => (release = r)) // an island chunk that hasn't loaded yet
  g.__clAttach = () => islands
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  const t = { phase: 'loading' }
  await step()('swapping', t)
  let ended = false
  void finished!.then(() => (ended = true))
  // The navigator swaps, then attaches the new page's islands.
  const attached = g.__clAttach(document.body, 1)
  await new Promise((r) => setTimeout(r))
  expect(ended).toBe(true)
  release()
  await attached
  delete g.__clAttach
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

test('#903 review: an attach that isn\'t the navigation\'s (a list row, a leaving island) doesn\'t end the transition', async () => {
  let finished: Promise<unknown> | undefined
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: unknown) => {
    const update = (typeof arg === 'function' ? arg : (arg as { update: unknown }).update) as () => Promise<unknown> // the object form since Chromium 125 (#903·7)
    finished = Promise.resolve().then(update)
    return { finished, ready: Promise.resolve() }
  }
  const g = globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => unknown }
  g.__clAttach = () => {}
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  await step()('swapping', { phase: 'loading' })
  let ended = false
  void finished!.then(() => (ended = true))
  g.__clAttach(document.body) // the old page's own attach, before the swap
  await new Promise((r) => setTimeout(r))
  expect(ended).toBe(false)
  g.__clAttach(document.body, 1) // the navigator's, right after the swap
  await new Promise((r) => setTimeout(r))
  expect(ended).toBe(true)
  delete g.__clAttach
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

// #1228: a #hash in the page scrolls as its URL changes, and no navigator sees it (never a page load). The scroll is
// made a jump (a smooth one can't be cancelled) and put back right away; the page's own scroll-behavior returns.
test('navigate(…, { scroll: false }) puts the position back as soon as the URL changed, with or without the Navigation API', async () => {
  for (const api of [true, false]) {
    vi.resetModules()
    const at: unknown[] = []
    const jump = () => { at.push(document.documentElement.style.scrollBehavior) }
    if (api) {
      const navigation = new FakeNavigation()
      navigation.navigate = () => (jump(), { finished: Promise.resolve() })
      vi.stubGlobal('navigation', navigation)
    } else {
      vi.stubGlobal('navigation', undefined)
      vi.stubGlobal('location', { href: 'http://localhost:3000/', assign: jump, replace: jump })
    }
    vi.stubGlobal('scrollY', 120)
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    document.documentElement.style.scrollBehavior = 'smooth'
    const { navigate } = await import('../../src/runtime/navigation.ts')
    await navigate('#later', { scroll: false })
    expect(at).toEqual(['auto'])
    expect(scrollTo).toHaveBeenCalledWith(0, 120)
    expect(document.documentElement.style.scrollBehavior).toBe('smooth')
    scrollTo.mockClear()
    await navigate('#later')
    expect(scrollTo).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  }
})

// #1228: setHash() writes the #hash in place: the entry replaced, the scroll kept
test('setHash(value) replaces the entry with #value and keeps the scroll; options say otherwise', async () => {
  vi.resetModules()
  const calls: { url: string; history: string | undefined }[] = []
  const navigation = new FakeNavigation()
  navigation.navigate = (url: string, o: { history?: string }) => (calls.push({ url: String(url), history: o?.history }), { finished: Promise.resolve() })
  vi.stubGlobal('navigation', navigation)
  vi.stubGlobal('scrollY', 80)
  const scrollTo = vi.fn()
  vi.stubGlobal('scrollTo', scrollTo)
  const { setHash } = await import('../../src/runtime/navigation.ts')
  await setHash('slider')
  expect(calls[0]).toMatchObject({ history: 'replace' })
  expect(calls[0]!.url).toMatch(/#slider$/)
  expect(scrollTo).toHaveBeenCalledWith(0, 80)
  scrollTo.mockClear()
  await setHash('#table', { replace: false, scroll: true })
  expect(calls[1]!.url).toMatch(/#table$/)
  expect(calls[1]!.history).not.toBe('replace')
  expect(scrollTo).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

test('#1228 review: setHash(\'\') removes the hash in the history entry, with no navigation', async () => {
  vi.resetModules()
  const navigation = new FakeNavigation()
  const navigate = vi.fn(() => ({ finished: Promise.resolve() }))
  navigation.navigate = navigate
  vi.stubGlobal('navigation', navigation)
  history.replaceState(null, '', '/components#slider')
  const { setHash } = await import('../../src/runtime/navigation.ts')
  const length = history.length
  await setHash('')
  expect(navigate).not.toHaveBeenCalled()
  expect(location.href).toMatch(/\/components$/)
  expect(history.length).toBe(length)
  await setHash('', { replace: false })
  expect(history.length).toBe(length + 1)
  vi.unstubAllGlobals()
})

// #836 P5: a page-scoped store starts again on each page: reset after the old page goes, before the new one's islands
// attach (so neither page shows the other's value). An attach that isn't the navigation's doesn't reset it.
test('perPage(store): reset to its initial value when the navigator attaches the next page, not before', async () => {
  const g = globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => unknown }
  const seen: [string, unknown][] = []
  const { perPage } = await import('../../src/runtime/navigation.ts')
  const { state, effect } = await import('../../src/runtime/signals.ts')
  const filter = perPage(state('all'))
  g.__clAttach = (root) => seen.push([root instanceof DocumentFragment ? 'sweep' : 'attach', filter.get()])
  filter.set('done')
  await step()('swapping', { phase: 'loading' })
  expect(filter.get()).toBe('done') // the old page is still showing
  g.__clAttach(document.body) // a row's or a leaving island's attach
  expect(seen).toEqual([['attach', 'done']])
  g.__clAttach(document.body, 1) // the navigator's, the new page in: the old islands are swept first, then the reset
  expect(seen).toEqual([['attach', 'done'], ['sweep', 'done'], ['attach', 'all']])
  filter.set('open')
  g.__clAttach(document.body, 1) // no navigation: nothing resets
  expect(filter.get()).toBe('open')
  // review: a subscriber that throws on the reset is reported; the new page still attaches
  const errors: unknown[] = []
  vi.stubGlobal('reportError', (e: unknown) => void errors.push(e))
  const stop = effect(() => { if (filter.get() === 'all') throw new Error('old element gone') })
  try {
    await step()('swapping', { phase: 'loading' })
    g.__clAttach(document.body, 1)
    expect(seen.at(-1)).toEqual(['attach', 'all'])
    expect(errors).toHaveLength(1)
  } finally { stop(); delete g.__clAttach }
})

// #1904: a keyed perPage() store the next page sends starts from that page's value (its HTML was rendered with it), not
// the code's: no flip when its islands attach. One the page doesn't send resets to its initial value.
test('#1904: perPage(state(x, { key })) resets to the incoming page\'s sent value for its key', async () => {
  const g = globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => unknown; __clSent?: Record<string, unknown> }
  const { perPage } = await import('../../src/runtime/navigation.ts')
  const { state } = await import('../../src/runtime/signals.ts')
  const tab = perPage(state('a', { key: 'tab' })), other = perPage(state('x', { key: 'other' }))
  tab.set('c'), other.set('y')
  g.__clAttach = (root) => { if (root instanceof DocumentFragment) g.__clSent = { tab: 'b' } } // the loader reads the new page's data first
  try {
    await step()('swapping', { phase: 'loading' })
    g.__clAttach(document.body, 1)
    expect([tab.get(), other.get()]).toEqual(['b', 'x'])
  } finally { delete g.__clAttach; delete g.__clSent }
})

// #903·7 and ·8: a view transition says its navigation's type and direction (CSS picks animations with
// :active-view-transition-type(back)), skips under reduced motion unless asked, and names kept elements so they animate
// as themselves.
type Start = (arg: unknown) => { finished: Promise<unknown>; ready: Promise<void> }
function fakeTransitions(objectForm = true) {
  const calls: unknown[] = []
  const start: Start = (arg) => {
    if (typeof arg !== 'function' && !objectForm) throw new TypeError('not a function')
    calls.push(arg)
    const update = (typeof arg === 'function' ? arg : (arg as { update: unknown }).update) as () => Promise<unknown>
    const finished = Promise.resolve().then(update)
    return { finished, ready: Promise.resolve() }
  }
  ;(document as { startViewTransition?: unknown }).startViewTransition = start
  return calls
}
const reduced = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), media: q }))
async function swap(t: object) {
  const g = globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => unknown }
  g.__clAttach = () => {}
  const p = step()('swapping', t)
  await new Promise((r) => setTimeout(r))
  g.__clAttach(document.body, 1)
  await p
  await new Promise((r) => setTimeout(r))
  delete g.__clAttach
}

test('#903·7: the transition carries the navigation\'s type and direction; a browser without types gets the plain form', async () => {
  reduced(false)
  const navigation = new FakeNavigation() as FakeNavigation & { currentEntry: { index: number } }
  navigation.currentEntry = { index: 3 }
  vi.stubGlobal('navigation', navigation)
  const calls = fakeTransitions()
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  const go = async (type: string, index: number) => {
    navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType: type, destination: { index } }))
    await swap({ phase: 'loading', type })
  }
  await go('traverse', 2)
  await go('traverse', 4)
  await go('push', -1)
  expect(calls.map((c) => (c as { types: string[] }).types)).toEqual([['traverse', 'back'], ['traverse', 'forward'], ['push', 'forward']])
  // Chromium 111 to 124 take only a function
  vi.resetModules()
  const plain = fakeTransitions(false)
  const again = await import('../../src/runtime/navigation.ts')
  again.viewTransitions()
  await swap({ phase: 'loading', type: 'push' })
  expect(plain.map((c) => typeof c)).toEqual(['function'])
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

test('#903·7: under reduced motion the page changes at once, unless viewTransitions({ reducedMotion: true })', async () => {
  reduced(true)
  const calls = fakeTransitions()
  const first = await import('../../src/runtime/navigation.ts')
  first.viewTransitions()
  await swap({ phase: 'loading', type: 'push' })
  expect(calls).toHaveLength(0)
  vi.resetModules()
  const kept = await import('../../src/runtime/navigation.ts')
  kept.viewTransitions({ reducedMotion: true })
  await swap({ phase: 'loading', type: 'push' })
  expect(calls).toHaveLength(1)
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

// #1872 review: a name from a stylesheet counts as the element's own
test('#1872 review: a kept element named by a stylesheet keeps that name', async () => {
  reduced(false)
  document.head.insertAdjacentHTML('beforeend', '<style id="vt">.p { view-transition-name: player }</style>')
  document.body.innerHTML = '<aside class="p" data-cl-persist="player"></aside>'
  const player = document.querySelector<HTMLElement>('aside')!
  const seen: string[] = []
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: { update: () => Promise<unknown> }) => {
    seen.push(player.style.viewTransitionName)
    return { finished: Promise.resolve().then(arg.update), ready: Promise.resolve() }
  }
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  await swap({ phase: 'loading', type: 'push' })
  expect(seen).toEqual([''])
  document.getElementById('vt')!.remove()
  delete (document as { startViewTransition?: unknown }).startViewTransition
})

test('#903·8: kept elements are named match-element while the transition runs, unless they have a name; then it\'s put back', async () => {
  reduced(false)
  document.body.innerHTML = '<aside data-cl-persist="player"></aside><nav data-cl-persist="menu" style="view-transition-name: menu"></nav>'
  const [player, menu] = [...document.querySelectorAll<HTMLElement>('[data-cl-persist]')]
  const seen: string[] = []
  ;(document as { startViewTransition?: unknown }).startViewTransition = (arg: { update: () => Promise<unknown> }) => {
    seen.push(player!.style.viewTransitionName, menu!.style.viewTransitionName)
    const finished = Promise.resolve().then(arg.update)
    return { finished, ready: Promise.resolve() }
  }
  const { viewTransitions } = await import('../../src/runtime/navigation.ts')
  viewTransitions()
  await swap({ phase: 'loading', type: 'push' })
  expect(seen).toEqual(['match-element', 'menu'])
  expect(player!.style.viewTransitionName).toBe('')
  expect(menu!.style.viewTransitionName).toBe('menu')
  delete (document as { startViewTransition?: unknown }).startViewTransition
  document.body.innerHTML = ''
})

// #1887: an address from a query parameter or a guard can't run script or load data in the page.
test('navigate() goes only to http and https addresses, with the Navigation API and without it', async () => {
  const navigation = new FakeNavigation()
  vi.stubGlobal('navigation', navigation)
  const { navigate } = await import('../../src/runtime/navigation.ts')
  const refused = ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', '\u0001javascript:x', 'data:text/html,<b>x</b>', 'vbscript:x', new URL('javascript:x')]
  for (const to of refused) await expect(navigate(to), String(to)).rejects.toThrow(/only http and https/)
  await navigate('/ok')
  await navigate('https://other.test/x')
  await navigate('?q=1')
  expect(navigation.calls.map(([url]) => url)).toEqual(['/ok', 'https://other.test/x', '?q=1'])
  vi.unstubAllGlobals()
  vi.resetModules()
  const assign = vi.fn()
  vi.stubGlobal('location', { href: 'http://localhost:3000/', assign, replace: assign })
  const plain = await import('../../src/runtime/navigation.ts')
  await expect(plain.navigate('javascript:alert(1)')).rejects.toThrow(/only http and https/)
  expect(assign).not.toHaveBeenCalled()
})
