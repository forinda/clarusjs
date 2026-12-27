// @vitest-environment happy-dom
// #121: after a fragment swap or client render, focus moves to the new content and the title is announced.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import '../../src/runtime/loader.ts'

const navigated = (root: ParentNode) => (globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => void }).__clAttach!(root, 1)
// Fake timers throughout: a navigation announces the title 50 ms later, and a real timer could fire after the test
// environment is gone (#311). Each test's timers run while its DOM is still here, and none are left over.
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.runOnlyPendingTimers()
  expect(vi.getTimerCount()).toBe(0)
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
  vi.useRealTimers()
})

test('focus goes to the page heading, which can take focus without becoming a tab stop', () => {
  document.body.innerHTML = '<header><a href="/">x</a></header><main id="content"><h1>New page</h1><p>…</p></main>'
  navigated(document.body)
  const h1 = document.querySelector('h1')!
  expect(document.activeElement).toBe(h1)
  expect(h1.getAttribute('tabindex')).toBe('-1')
})

test('without a heading, focus goes to <main>; with a #hash, to its target', () => {
  document.body.innerHTML = '<main><p>no heading</p></main>'
  navigated(document.body)
  expect(document.activeElement).toBe(document.querySelector('main'))
  history.replaceState(null, '', '/page#install')
  document.body.innerHTML = '<main><h1>T</h1><h2 id="install">Install</h2></main>'
  navigated(document.body)
  expect(document.activeElement).toBe(document.getElementById('install'))
})

test('the new title is announced in one polite live region, kept across navigations', async () => {
  vi.useFakeTimers()
  document.title = 'First · Site'
  document.body.innerHTML = '<main><h1>First</h1></main>'
  navigated(document.body)
  const live = document.querySelector('[aria-live="polite"]')!
  vi.runAllTimers()
  expect(live.textContent).toBe('First · Site')
  document.title = 'Second · Site'
  navigated(document.body)
  vi.runAllTimers()
  expect(document.querySelectorAll('[aria-live]')).toHaveLength(1)
  expect(live.textContent).toBe('Second · Site')
})

test('a plain attach (initial load, an @if branch) moves nothing and announces nothing', () => {
  document.body.innerHTML = '<main><h1>Page</h1></main>'
  ;(globalThis as { __clAttach?: (root: ParentNode) => void }).__clAttach!(document.body)
  expect(document.activeElement).not.toBe(document.querySelector('h1'))
  expect(document.querySelector('[aria-live]')).toBeNull()
})

test('review: the new page heading in <main> wins over a heading kept in the shell', () => {
  document.body.innerHTML = '<header><h1>Brand</h1></header><main><h1>Page</h1></main>'
  navigated(document.body)
  expect(document.activeElement).toBe(document.querySelector('main h1'))
})

test('review: a #hash target that reports tabIndex 0 but cannot take focus (<a> without href) still gets focus', () => {
  history.replaceState(null, '', '/page#install')
  document.body.innerHTML = '<main><h1>T</h1><a id="install">Install</a></main>'
  navigated(document.body)
  expect(document.activeElement).toBe(document.getElementById('install'))
  expect(document.getElementById('install')!.getAttribute('tabindex')).toBe('-1') // what makes it focusable in browsers
})

test('review: a natively focusable target keeps its tab order (no tabindex added)', () => {
  history.replaceState(null, '', '/page#go')
  document.body.innerHTML = '<main><h1>T</h1><a id="go" href="/x">Go</a></main>'
  navigated(document.body)
  expect(document.activeElement).toBe(document.getElementById('go'))
  expect(document.getElementById('go')!.hasAttribute('tabindex')).toBe(false)
})

test('#802: setSearch() (and navigate with focus: false) leaves focus where it is and announces nothing', async () => {
  vi.stubGlobal('location', new URL('http://x/search'))
  // A navigation swaps the results (the field is data-cl-persist: kept) and attaches, as fragment navigation does.
  vi.stubGlobal('navigation', { addEventListener() {}, navigate: () => ({ finished: Promise.resolve().then(() => { document.querySelector('ul')!.innerHTML = '<li>a</li>'; navigated(document.body) }) }) })
  vi.resetModules() // navigation.ts reads the Navigation API when it loads: this test's fake
  const { navigate, setSearch } = await import('../../src/runtime/navigation.ts')
  document.body.innerHTML = '<main><h1>Search</h1><input data-cl-persist="q"><ul></ul></main>'
  const input = document.querySelector('input')!
  input.focus()
  await setSearch({ q: 'a' })
  vi.runAllTimers()
  expect(document.activeElement).toBe(input)
  expect(document.querySelector('[aria-live]')?.textContent ?? '').toBe('')
  await navigate('/search?q=b', { focus: false })
  expect(document.activeElement).toBe(input)
  // A page change still moves focus to the heading; so does setSearch() when asked to
  await navigate('/other')
  expect(document.activeElement).toBe(document.querySelector('h1'))
  input.focus()
  await setSearch({ q: 'c' }, { focus: true })
  expect(document.activeElement).toBe(document.querySelector('h1'))
  // A navigation the page didn't start (a link click) after one of these: the flag is gone
  input.focus()
  navigated(document.body)
  expect(document.activeElement).toBe(document.querySelector('h1'))
  vi.unstubAllGlobals()
})

test('#802 review: overlapping setSearch() calls, and the browser\'s focus reset after one, leave focus in the field', async () => {
  vi.stubGlobal('location', new URL('http://x/search'))
  const swap = () => { document.querySelector('ul')!.innerHTML = '<li>a</li>'; navigated(document.body) }
  let abortPrevious: (() => void) | undefined
  vi.stubGlobal('navigation', {
    addEventListener() {},
    navigate: () => {
      abortPrevious?.() // a newer navigation replaces the one in progress
      let abort!: () => void
      const finished = new Promise<void>((done, fail) => {
        abort = () => fail(Object.assign(new Error('replaced'), { name: 'AbortError' }))
        setTimeout(() => {
          swap()
          ;(document.activeElement as HTMLElement | null)?.blur() // the browser's focus reset ('after-transition')
          done()
        }, 10)
      })
      abortPrevious = abort
      return { finished }
    },
  })
  vi.resetModules() // navigation.ts reads the Navigation API when it loads: this test's fake
  const { setSearch } = await import('../../src/runtime/navigation.ts')
  document.body.innerHTML = '<main><h1>Search</h1><input data-cl-persist="q"><ul></ul></main>'
  const input = document.querySelector('input')!
  input.focus()
  const first = setSearch({ q: 'a' })
  const second = setSearch({ q: 'ab' }) // typed on: the first is replaced
  await vi.advanceTimersByTimeAsync(20)
  await Promise.all([first, second])
  expect(document.activeElement).toBe(input)
  vi.unstubAllGlobals()
})

test('#802 review: the title announced is the one of the navigation that scheduled it', () => {
  document.title = 'Page · Site'
  document.body.innerHTML = '<main><h1>Page</h1></main>'
  navigated(document.body)
  document.title = 'Page (2 results) · Site' // changed within the 50 ms (a later setSearch)
  vi.runAllTimers()
  expect(document.querySelector('[aria-live]')!.textContent).toBe('Page · Site')
})

test('#802 review: a field the swap replaced (the page re-rendered, not persisted) is focused again in the new page, caret kept', async () => {
  vi.stubGlobal('location', new URL('http://x/search'))
  const page = (q: string) => `<main><h1>Search</h1><form><input name="other"><input name="q" value="${q}"></form><ul></ul></main>`
  vi.stubGlobal('navigation', {
    addEventListener() {},
    navigate: () => ({ finished: Promise.resolve().then(() => {
      document.body.innerHTML = page('ab') // the whole page swapped: new elements
      navigated(document.body)
    }) }),
  })
  vi.resetModules() // navigation.ts reads the Navigation API when it loads: this test's fake
  const { setSearch } = await import('../../src/runtime/navigation.ts')
  document.body.innerHTML = page('ab')
  const old = document.querySelector<HTMLInputElement>('input[name="q"]')!
  old.focus()
  old.setSelectionRange(1, 1)
  await setSearch({ q: 'ab' })
  const now = document.querySelector<HTMLInputElement>('input[name="q"]')!
  expect(now).not.toBe(old)
  expect(document.activeElement).toBe(now)
  expect([now.selectionStart, now.selectionEnd]).toEqual([1, 1])
  vi.unstubAllGlobals()
})

test('#802 review: a field that survived the swap keeps the caret where the visitor left it, typing on meanwhile', async () => {
  vi.stubGlobal('location', new URL('http://x/search'))
  let input!: HTMLInputElement
  vi.stubGlobal('navigation', {
    addEventListener() {},
    navigate: () => ({ finished: Promise.resolve().then(() => {
      input.value = 'ab' // typed on while the navigation ran
      input.setSelectionRange(2, 2)
      document.querySelector('ul')!.innerHTML = '<li>a</li>'
      navigated(document.body)
      input.blur() // the browser's focus reset
    }) }),
  })
  vi.resetModules() // navigation.ts reads the Navigation API when it loads: this test's fake
  const { setSearch } = await import('../../src/runtime/navigation.ts')
  document.body.innerHTML = '<main><h1>Search</h1><input name="q" value="a"><ul></ul></main>'
  input = document.querySelector('input')!
  input.focus()
  input.setSelectionRange(1, 1)
  await setSearch({ q: 'a' })
  expect(document.activeElement).toBe(input)
  expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2])
  vi.unstubAllGlobals()
})

test('#905: focus moves without scrolling: the browser restores the scroll position (Back, Forward) or goes to the top', () => {
  document.body.innerHTML = '<main><h1>New page</h1></main>'
  const focus = vi.spyOn(HTMLElement.prototype, 'focus')
  navigated(document.body)
  expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  focus.mockRestore()
})

test('#905: an [autofocus] field in the swapped-in content takes focus before the heading; the #hash target still wins', () => {
  document.body.innerHTML = '<main><h1>Search</h1><form><input name="q" autofocus></form></main>'
  navigated(document.querySelector('main')!)
  expect(document.activeElement).toBe(document.querySelector('input'))
  history.replaceState(null, '', '/search#results')
  document.body.innerHTML = '<main><h1>Search</h1><input autofocus><h2 id="results">Results</h2></main>'
  navigated(document.querySelector('main')!)
  expect(document.activeElement).toBe(document.getElementById('results'))
})

test('#905: an [autofocus] field outside the swapped region, or in an element kept across the swap, is not focused', () => {
  document.body.innerHTML = '<header><input autofocus></header><div id="swap"><header data-cl-persist="h"><input id="kept" autofocus></header><main><h1>New</h1></main></div>'
  // the navigator passes the elements it kept (fragments: a Map of them)
  ;(globalThis as { __clAttach?: (root: ParentNode, kept: Map<Element, unknown>) => void }).__clAttach!(document.getElementById('swap')!, new Map([[document.querySelector('[data-cl-persist]')!, 0]]))
  expect(document.activeElement).toBe(document.querySelector('h1'))
})

// #1872 review: a body swap keeps an unchanged top-level part without data-cl-persist: its field isn't focused either
test('#1872 review: an [autofocus] field in a part the body swap kept is not focused', () => {
  document.body.innerHTML = '<header><input id="kept" autofocus></header><main><h1>New</h1></main>'
  ;(globalThis as { __clAttach?: (root: ParentNode, kept: Map<Element, unknown>) => void }).__clAttach!(document.body, new Map([[document.querySelector('header')!, 0]]))
  expect(document.activeElement).toBe(document.querySelector('h1'))
})

test('#1512 review: an [autofocus] field in a data-cl-persist element that arrived new (nothing kept: the router, or no live match) takes focus', () => {
  document.body.innerHTML = '<div id="swap"><header data-cl-persist="h"><input id="fresh" autofocus></header><main><h1>New</h1></main></div>'
  navigated(document.getElementById('swap')!)
  expect(document.activeElement).toBe(document.getElementById('fresh'))
  document.body.innerHTML = '<div id="swap"><header data-cl-persist="h"><input id="fresh2" autofocus></header><main><h1>New</h1></main></div>'
  ;(globalThis as { __clAttach?: (root: ParentNode, kept: Map<Element, unknown>) => void }).__clAttach!(document.getElementById('swap')!, new Map())
  expect(document.activeElement).toBe(document.getElementById('fresh2'))
})

test('#1512 review: the swapped region itself marked autofocus takes focus', () => {
  document.body.innerHTML = '<main data-cl-swap autofocus tabindex="-1"><h1>Page</h1></main>'
  navigated(document.querySelector('main')!)
  expect(document.activeElement).toBe(document.querySelector('main'))
})

test('#1512 review: a disabled [autofocus] field can\'t take focus: the heading does', () => {
  document.body.innerHTML = '<main><h1>Search</h1><input autofocus disabled></main>'
  navigated(document.querySelector('main')!)
  expect(document.activeElement).toBe(document.querySelector('h1'))
})
