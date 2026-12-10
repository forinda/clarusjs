// @vitest-environment happy-dom
// Dev soft reload: after an edit only the server sees, the page is rendered again and morphed in place, keeping what
// the visitor did (typed text, open <details>, focus, scroll, island state) and what scripts added.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { attachAll } from '../../src/runtime/loader.ts'
import { swap } from '../../src/runtime/hot.ts'
import { record, update } from '../../src/runtime/dev.ts'

type Call = { src: string; state: unknown; p: string | null }
let calls: Call[]
let reload: ReturnType<typeof vi.fn>
let warn: ReturnType<typeof vi.spyOn>

const load = async (src: string) => ({
  attach(root: Element, _props: Record<string, unknown>, state?: Record<string, unknown>) {
    if (src.includes('broken')) throw new Error('bad')
    calls.push({ src, state, p: root.getAttribute('p') })
    let count = (state?.count as number) ?? 0
    root.addEventListener('click', () => count++)
    ;(root as Element & { __cl_hot?: () => object }).__cl_hot = () => ({ count })
  },
})

const counter = (inner = '<button>0</button>', p = '{}') => `<cl-island c="counter" src="/src/counter.tscl?import" p="${p.replaceAll('"', '&quot;')}" s="{}">${inner}</cl-island>`
const page = (body: string, head = '', html = '') => `<!doctype html><html${html}><head><title>T</title>${head}</head><body>${body}</body></html>`
type Answer = { html: string; status?: number; redirected?: boolean; type?: string }
let answers: (Answer | ((url: string) => Answer))[]
const serve = (...a: (Answer | string | ((url: string) => Answer))[]) => { answers = a.map((x) => (typeof x === 'string' ? { html: x } : x)) }
let edit = 0
const soft = (islands: string[] = []) => update({ t: ++edit, islands })

// The page as the browser got it: parsed, recorded as served by the dev script, then its islands attached.
async function open(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const { name } of [...document.documentElement.attributes]) document.documentElement.removeAttribute(name)
  for (const { name, value } of [...doc.documentElement.attributes]) document.documentElement.setAttribute(name, value)
  document.head.replaceChildren(...[...doc.head.childNodes].map((n) => document.importNode(n, true)))
  document.body.replaceChildren(...[...doc.body.childNodes].map((n) => document.importNode(n, true)))
  record(document)
  await attachAll(document, load)
  calls = []
}

beforeEach(() => {
  calls = []
  reload = vi.fn()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.stubGlobal('location', { href: 'http://localhost/', origin: 'http://localhost', reload })
  answers = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const a = answers.length > 1 ? answers.shift()! : answers[0]!
    const { html, status = 200, redirected = false, type = 'text/html' } = typeof a === 'function' ? a(url) : a
    return { status, redirected, headers: new Headers({ 'content-type': type }), text: async () => html }
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const island = () => document.querySelector('cl-island[c="counter"]') as HTMLElement

test('an island whose markup is unchanged stays: the same element, attached, with its state; nothing attaches again', async () => {
  await open(page(`<p>a</p>${counter()}`))
  const el = island()
  el.click()
  serve(page(`<p>b</p>${counter()}`))
  await soft()
  expect(document.querySelector('p')!.textContent).toBe('b')
  expect(island()).toBe(el)
  expect(el.hasAttribute('data-cl-ready')).toBe(true)
  expect(calls).toEqual([])
  expect(reload).not.toHaveBeenCalled()
})

test('an island whose markup or props changed is replaced once, its state carried, with the newest module swapped in', async () => {
  await open(page(counter()))
  island().click()
  island().click()
  serve(page(counter('<button>changed</button>')))
  await soft()
  expect(calls).toEqual([{ src: '/src/counter.tscl?import', state: { count: 2 }, p: '{}' }])
  expect(island().innerHTML).toBe('<button>changed</button>')
  calls = []
  // A swap of its module since: a replaced island takes that module, not the plain URL (the old one in the browser).
  serve(page(counter('<button>changed</button>', '{"start":3}')))
  await swap('http://localhost/src/counter.tscl?import&t=50')
  calls = []
  island().click()
  serve(page(counter('<button>changed</button>', '{"start":4}')))
  await soft()
  expect(calls).toEqual([{ src: '/src/counter.tscl?import&t=50', state: { count: 3 }, p: '{"start":4}' }])
  expect(reload).not.toHaveBeenCalled()
})

test("an island the edit's own swap replaces is left to it; the swap reuses the soft reload's render", async () => {
  await open(page(counter()))
  const el = island()
  serve(page(counter('<button>new</button>')))
  const t = ++edit
  await update({ t, islands: ['/src/counter.tscl'] })
  expect(island()).toBe(el)
  expect(calls).toEqual([])
  await swap(`http://localhost/src/counter.tscl?import&t=${t}`)
  expect(island().innerHTML).toBe('<button>new</button>')
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
})

test("typed text stays when the server's value didn't change; an untouched field takes a changed value (a token)", async () => {
  await open(page('<form><input name="q" value="a"><textarea name="t">x</textarea><input type="hidden" name="csrf" value="1"><input name="r" value="old"></form>'))
  const [q, , r] = [...document.querySelectorAll('input')]
  q!.value = 'typed'
  const t = document.querySelector('textarea')!
  t.value = 'typed too'
  serve(page('<form><input name="q" value="a"><textarea name="t">x</textarea><input type="hidden" name="csrf" value="2"><input name="r" value="new"></form><p>more</p>'))
  await soft()
  expect(q!.value).toBe('typed')
  expect(t.value).toBe('typed too')
  expect((document.querySelector('[name=csrf]') as HTMLInputElement).value).toBe('2')
  expect(r!.value).toBe('new')
  expect(document.querySelector('p')!.textContent).toBe('more')
})

test('three-way attributes: what the visitor or a script changed stays, what the edit changed applies', async () => {
  await open(page('<details id="a"><summary>A</summary></details><details id="b"><summary>B</summary></details>', '', ' lang="en"'))
  document.querySelector('details')!.setAttribute('open', '')
  document.documentElement.setAttribute('data-theme', 'dark')
  serve(page('<details id="a" class="x"><summary>A</summary></details><details id="b" open><summary>B</summary></details>', '', ' lang="fr"'))
  await soft()
  const [a, b] = [...document.querySelectorAll('details')]
  expect(a!.hasAttribute('open')).toBe(true)
  expect(a!.className).toBe('x')
  expect(b!.hasAttribute('open')).toBe(true)
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  expect(document.documentElement.lang).toBe('fr')
})

test('nodes keep their identity: reordered by id, and a node inserted before the focused field keeps its focus and selection', async () => {
  await open(page('<ul><li id="one">1</li><li id="two">2</li></ul><label>x <input id="f" value="hello"></label>'))
  const [one, two] = [...document.querySelectorAll('li')]
  const f = document.getElementById('f') as HTMLInputElement
  f.focus()
  f.setSelectionRange(1, 3)
  serve(page('<ul><li id="two">2</li><li id="one">1!</li></ul><p>new</p><label>x <input id="f" value="hello"></label>'))
  await soft()
  const lis = [...document.querySelectorAll('li')]
  expect(lis).toEqual([two, one])
  expect(one!.textContent).toBe('1!')
  expect(document.activeElement).toBe(f)
  expect([f.selectionStart, f.selectionEnd]).toEqual([1, 3])
})

test("what a script added stays (#cl-live); Vite's error overlay goes", async () => {
  await open(page('<main><h1>a</h1></main>'))
  const live = document.createElement('p')
  live.id = 'cl-live'
  document.body.append(live)
  document.body.append(document.createElement('vite-error-overlay'))
  serve(page('<main><h1>b</h1></main>'))
  await soft()
  expect(document.getElementById('cl-live')).toBe(live)
  expect(document.querySelector('vite-error-overlay')).toBe(null)
  expect(document.querySelector('h1')!.textContent).toBe('b')
})

test('a data-cl-persist element keeps its identity and gets its changed markup', async () => {
  await open(page('<header data-cl-persist="top"><b>old</b></header><main>m</main>'))
  const header = document.querySelector('header')
  serve(page('<p>before</p><header data-cl-persist="top"><b>new</b></header><main>m</main>'))
  await soft()
  expect(document.querySelector('header')).toBe(header)
  expect(header!.innerHTML).toBe('<b>new</b>')
})

test('the head: title, meta and inline styles update; a stylesheet is added and loaded before the body changes; one gone is removed', async () => {
  await open(page('<p>a</p>', '<meta name="description" content="one"><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/gone.css"><style>p{}</style>'))
  // Vite relinked a.css after a stylesheet update (?t=): not served, and not doubled.
  const relinked = document.createElement('link')
  relinked.rel = 'stylesheet'
  relinked.href = 'http://localhost/a.css?t=9'
  document.querySelector('link[href="/a.css"]')!.replaceWith(relinked)
  serve(page('<p>b</p>', '<title>T2</title><meta name="description" content="two"><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/new.css"><style>p{color:red}</style>').replace('<title>T</title>', ''))
  // The stylesheet's load (happy-dom answers at once, with an error: no CSS loading) is held until the test lets it go.
  const held: (() => void)[] = []
  let released = false
  const importNode = document.importNode.bind(document)
  vi.spyOn(document, 'importNode').mockImplementation((n: Node, deep?: boolean | ImportNodeOptions) => {
    const m = importNode(n, deep as boolean)
    if (m.nodeName === 'LINK') {
      const dispatch = m.dispatchEvent.bind(m)
      m.dispatchEvent = (e: Event) => (released ? dispatch(e) : (held.push(() => dispatch(e)), true))
    }
    return m
  })
  const done = soft()
  await vi.waitFor(() => expect(held.length).toBeGreaterThan(0))
  expect(document.querySelector('link[href="/new.css"]')).not.toBe(null)
  expect(document.querySelector('p')!.textContent).toBe('a') // not yet: the new sheet is loading
  released = true
  for (const go of held.splice(0)) go()
  await done
  expect(document.querySelector('p')!.textContent).toBe('b')
  expect(document.title).toBe('T2')
  expect(document.querySelector('meta[name=description]')!.getAttribute('content')).toBe('two')
  expect(document.querySelectorAll('meta[name=description]')).toHaveLength(1)
  expect([...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.getAttribute('href'))).toEqual(['http://localhost/a.css?t=9', '/new.css'])
  expect(document.querySelector('style')!.textContent).toBe('p{color:red}')
  expect(reload).not.toHaveBeenCalled()
})

test('the head: a new module script is added (the loader, for a first island); a changed inline script reloads', async () => {
  await open(page('<p>a</p>', '<script>window.x = 1</script>'))
  serve(page(`<p>b</p>${counter()}`, '<script>window.x = 1</script><script type="module" src="/cl-loader.js"></script>'))
  await soft()
  const added = document.querySelector('script[src="/cl-loader.js"]') as HTMLScriptElement
  expect(added).not.toBe(null)
  expect(added.type).toBe('module')
  expect(reload).not.toHaveBeenCalled()
  serve(page('<p>c</p>', '<script>window.x = 2</script><script type="module" src="/cl-loader.js"></script>'))
  await soft()
  expect(reload).toHaveBeenCalledTimes(1)
  expect(document.querySelector('p')!.textContent).toBe('b')
})

test('a changed body script reloads; a changed JSON one is data and updates', async () => {
  await open(page('<script type="application/ld+json">{"a":1}</script><script>go()</script>'))
  serve(page('<script type="application/ld+json">{"a":2}</script><script>go()</script>'))
  await soft()
  expect(reload).not.toHaveBeenCalled()
  expect(document.querySelector('script')!.textContent).toBe('{"a":2}')
  serve(page('<script type="application/ld+json">{"a":2}</script><script>go(2)</script>'))
  await soft()
  expect(reload).toHaveBeenCalledTimes(1)
})

test.each([
  ['the status changed', { html: page('<p>gone</p>'), status: 404 }],
  ['a redirect', { html: page('<p>login</p>'), redirected: true }],
  ['not HTML', { html: '{}', type: 'application/json' }],
])('a full reload when %s', async (_, answer) => {
  await open(page('<p>a</p>'))
  serve(answer)
  await soft()
  expect(reload).toHaveBeenCalledTimes(1)
  expect(warn).toHaveBeenCalled()
  expect(document.querySelector('p')!.textContent).toBe('a')
})

test('a full reload on a client-route shell, when a new island fails to attach, and when the morph throws', async () => {
  await open(page('<script type="application/json" id="cl-routes">[]</script><p>a</p>'))
  serve(page('<script type="application/json" id="cl-routes">[]</script><p>b</p>'))
  await soft()
  expect(reload).toHaveBeenCalledTimes(1)
  expect(vi.mocked(fetch)).not.toHaveBeenCalled()

  await open(page('<p>a</p>'))
  serve(page(`<p>a</p><cl-island c="broken" src="/src/broken.tscl?import"><i>x</i></cl-island>`))
  await soft()
  expect(reload).toHaveBeenCalledTimes(2)

  await open(page('<p>a</p>'))
  serve(page('<p>a</p><i>new</i>'))
  vi.spyOn(document, 'importNode').mockImplementation(() => { throw new Error('boom') })
  await soft()
  expect(reload).toHaveBeenCalledTimes(3)
})

test('the address changed while the page rendered (a navigation): it renders again for the new one', async () => {
  await open(page('<p>a</p>'))
  serve((url) => {
    if (url === 'http://localhost/') { location.href = 'http://localhost/b'; return { html: page('<p>old page</p>') } }
    return { html: page('<p>page b</p>') }
  })
  await soft()
  expect(vi.mocked(fetch).mock.calls.map((c) => c[0])).toEqual(['http://localhost/', 'http://localhost/b'])
  expect(document.querySelector('p')!.textContent).toBe('page b')
  expect(reload).not.toHaveBeenCalled()
})

test('two edits in quick succession: one morph, with the latest render', async () => {
  await open(page('<p>a</p>'))
  serve(page('<p>c</p>'))
  const first = soft()
  const second = soft()
  await Promise.all([first, second])
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
  expect(document.querySelector('p')!.textContent).toBe('c')
})

test('focus inside a replaced island moves to its counterpart, with the selection; the scroll position is restored', async () => {
  await open(page(`<div style="height:5000px">${counter('<input value="hello">')}</div>`))
  const input = island().querySelector('input')!
  input.focus()
  input.setSelectionRange(2, 4)
  window.scrollTo(0, 300)
  const y = window.scrollY
  serve(page(`<div style="height:5000px">${counter('<input value="hello"><b>new</b>')}</div>`))
  await soft()
  const now = island().querySelector('input')!
  expect(now).not.toBe(input)
  expect(document.activeElement).toBe(now)
  expect([now.selectionStart, now.selectionEnd]).toEqual([2, 4])
  expect(window.scrollY).toBe(y)
})

test('the same HTML again changes nothing in the document', async () => {
  const html = page(`<main><h1 class="x">a</h1><!-- c --><p>text <b>bold</b></p>${counter()}</main>`, '<meta name="description" content="d"><link rel="stylesheet" href="/a.css">')
  await open(html)
  serve(html)
  const seen: MutationRecord[] = []
  const observer = new MutationObserver((m) => seen.push(...m))
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  await soft()
  await new Promise((r) => setTimeout(r, 0))
  observer.disconnect()
  expect(seen).toEqual([])
  expect(reload).not.toHaveBeenCalled()
})

test('after a fragment navigation the new content counts as served: an edit morphs it, nothing doubled', async () => {
  await open(page('<header data-cl-persist="h">H</header><main><p>one</p></main>'))
  // What fragments.ts does: the region replaced by the next page's, then the loader called with navigated = 1.
  const next = new DOMParser().parseFromString('<main><p>two</p><p>more</p></main>', 'text/html').body.firstElementChild!
  document.querySelector('main')!.replaceWith(next)
  location.href = 'http://localhost/two'
  await (globalThis as { __clAttach?: (root: ParentNode, navigated?: 1) => Promise<void> }).__clAttach!(next, 1)
  serve(page('<header data-cl-persist="h">H</header><main><p>two!</p><p>more</p></main>'))
  await soft()
  expect(document.querySelector('main')).toBe(next)
  expect([...document.querySelectorAll('main p')].map((p) => p.textContent)).toEqual(['two!', 'more'])
})
