// Dev soft reload, dev only: never part of a build (only the dev server's middleware writes its <script>, first in
// <head>). After an edit only the server sees, the page is rendered again and morphed in place: typed text, open
// <details>, focus, scroll, island state and what scripts added all stay. Anything that doesn't line up reloads.
// localStorage['clarusjs:full-reload'] = '1' turns it off: the tab doesn't register, so the server reloads it.
import { latest, pathOf, queue, render, replaceIsland, served } from './hot.ts'

type Data = { t: number; islands: string[] }
type Attach = ((root: ParentNode, navigated?: 1 | Map<Element, unknown>) => Promise<void>) & { w?: 1 }
type Field = HTMLInputElement

const attrs = (el: Element) => new Map([...el.attributes].map((a) => [a.name, a.value]))
const isIsland = (n: Node) => n.nodeName === 'CL-ISLAND'
const runs = (n: Node) => n.nodeName === 'SCRIPT' && /^(module|(text|application)\/(java|ecma)script)?$/i.test((n as Element).getAttribute('type') ?? '')
const fail = (why: string): never => { throw new Error(why) }

// Record `n` and what's under it as the server sent it; with `all` false, not the nodes recorded already.
export function record(n: Node, all = true): void {
  if (!all && served.has(n)) return
  if (isIsland(n)) return void served.set(n, (n as Element).outerHTML)
  if (n.nodeType === 1) served.set(n, attrs(n as Element))
  else if (n.nodeType === 3 || n.nodeType === 8) served.set(n, (n as CharacterData).data)
  n.childNodes.forEach((c) => record(c, all))
}

// Three-way: an attribute the new render changed is written; one it didn't stays as the page has it (<details open>, a
// theme script's <html data-theme>). Nodes no render sent (a script's) are never matched, moved or removed.
function setAttrs(el: Element, next: Element) {
  const was = served.get(el) as Map<string, string> | undefined
  const now = attrs(next)
  for (const [k, v] of now) if (was ? was.get(k) !== v : el.getAttribute(k) !== v) el.setAttribute(k, v)
  if (was) for (const k of was.keys()) if (!now.has(k)) el.removeAttribute(k)
  served.set(el, now)
}

// A node the new render has and the page doesn't. A module script by src runs (the loader, on a page's first island);
// any other script can't be run (or un-run) here.
function add(n: Node): Node {
  if (runs(n)) {
    const e = n as Element
    if (e.getAttribute('type') !== 'module' || !e.hasAttribute('src')) fail('a script was added')
    const s = document.createElement('script')
    for (const [k, v] of attrs(e)) s.setAttribute(k, v)
    served.set(s, attrs(e))
    return s
  }
  const m = document.importNode(n, true)
  if (m.nodeType === 1) {
    if ([...(m as Element).querySelectorAll('script')].some(runs)) fail('a script was added')
    record(m)
    // An island of a component swapped since takes its newest module: the plain URL is the old one.
    for (const i of [m as Element, ...(m as Element).querySelectorAll('cl-island')]) if (isIsland(i) && latest.has(pathOf(i))) i.setAttribute('src', latest.get(pathOf(i))!)
  } else record(m)
  return m
}

const key = (n: Node) => (n.nodeType === 1 && ((n as Element).id || (n as Element).getAttribute('data-cl-persist'))) || ''
const kind = (n: Node) => {
  if (n.nodeType !== 1) return n.nodeName
  const e = n as Element
  return e.namespaceURI + e.nodeName + (isIsland(e) ? e.getAttribute('c') + pathOf(e) : /^(INPUT|SELECT|BUTTON)$/.test(e.nodeName) ? `${e.getAttribute('type')} ${e.getAttribute('name')}` : '')
}

let swapping: string[] = []

// `live` takes `next`'s content; returns the node now in its place (an island may be replaced).
function morph(live: Node, next: Node): Node {
  if (live.nodeType !== 1) {
    const d = (next as CharacterData).data
    if (served.get(live) !== d) (live as CharacterData).data = d
    served.set(live, d)
    return live
  }
  const el = live as Element
  const nx = next as Element
  if (isIsland(el)) {
    // Its swap is on its way, or it didn't change (same element, attached, state and focus kept); else it's replaced,
    // its state carried.
    const path = pathOf(nx)
    return swapping.includes(path) || served.get(el) === nx.outerHTML ? el : replaceIsland(el, nx, latest.get(path) ?? nx.getAttribute('src')!)
  }
  if (runs(el) && (el.textContent !== nx.textContent || el.getAttribute('src') !== nx.getAttribute('src'))) fail('a script changed')
  setAttrs(el, nx)
  if (el.nodeName === 'TEMPLATE') { if (el.innerHTML !== nx.innerHTML) el.innerHTML = nx.innerHTML }
  else children(el, nx)
  return el
}

// Each of next's children gets a page child: by id or data-cl-persist, else the next one of its kind (8 ahead at most).
// A node moves only when out of place (moving blurs it, and reloads an <iframe>). Form fields get attributes only: the
// browser's dirty flags keep what the visitor typed, and an untouched field shows the new value.
function children(live: Node, next: Node) {
  const pool = [...live.childNodes].filter((n) => served.has(n))
  const keyed = new Map(pool.filter(key).map((n) => [key(n), n]))
  const used = new Set<Node>()
  let at = 0
  let prev: Node | null = null
  for (const n of [...next.childNodes]) {
    const k = key(n)
    let m: Node | undefined = k ? keyed.get(k) : undefined
    if (m && (used.has(m) || kind(m) !== kind(n))) m = undefined
    if (!k) for (let i = at; i < pool.length && i < at + 8; i++) if (!used.has(pool[i]!) && !key(pool[i]!) && kind(pool[i]!) === kind(n)) { m = pool[i]; at = i + 1; break }
    let place: Node | null = prev ? prev.nextSibling : live.firstChild
    while (place && !served.has(place)) place = place.nextSibling
    if (m) {
      used.add(m)
      if (m !== place) live.insertBefore(m, place)
      m = morph(m, n)
    } else live.insertBefore((m = add(n)), place)
    prev = m
  }
  for (const n of pool) if (!used.has(n)) n.remove()
}

// <head>, by key: a stylesheet by its URL without Vite's ?t= (a relinked sheet isn't doubled), <meta> by name, <link>
// by rel; anything else by its markup. New stylesheets load before the body changes. Returns: remove the ones gone.
const href = (l: Element) => { const u = new URL(l.getAttribute('href') ?? '', location.href); u.searchParams.delete('t'); return u.href }
const sheet = (e: Element) => e.nodeName === 'LINK' && e.getAttribute('rel') === 'stylesheet'
const headKey = (e: Element) => {
  const a = (x: string) => e.getAttribute(x)
  return sheet(e) ? href(e)
    : e.nodeName === 'META' ? `meta ${a('name') ?? a('property') ?? a('http-equiv') ?? e.outerHTML}`
      : e.nodeName === 'LINK' ? `link ${a('rel')} ${a('hreflang')} ${a('rel') === 'canonical' ? '' : a('href')}`
        : /^(TITLE|STYLE)$/.test(e.nodeName) ? e.nodeName : e.outerHTML
}
const keys = (els: Iterable<Element>) => {
  const n = new Map<string, number>()
  return [...els].filter((e) => !e.hasAttribute('data-vite-dev-id')).map((e) => {
    const k = headKey(e)
    n.set(k, (n.get(k) ?? 0) + 1)
    return [`${k} ${n.get(k)}`, e] as const
  })
}
async function head(next: HTMLHeadElement) {
  const live = new Map(keys(document.head.children))
  const kept = new Set<Element>()
  const loading: Promise<unknown>[] = []
  let prev: Element | undefined
  for (const [k, n] of keys(next.children)) {
    let m = live.get(k)
    if (m) {
      kept.add(m)
      if (!sheet(n)) morph(m, n)
    } else {
      m = add(n) as Element
      if (sheet(m)) loading.push(new Promise((done) => { (m as HTMLLinkElement).onload = (m as HTMLLinkElement).onerror = done }))
      if (prev) prev.after(m)
      else document.head.prepend(m)
    }
    prev = m
  }
  await Promise.all(loading)
  return () => { for (const m of live.values()) if (!kept.has(m) && served.has(m) && m.nodeName !== 'SCRIPT') m.remove() }
}

// The status the page came with (a 404 page morphs into the 404 page; creating the page reloads). Safari: undefined.
const status = (performance.getEntriesByType?.('navigation')[0] as { responseStatus?: number } | undefined)?.responseStatus || 200
let shown: string | undefined

async function soft(d: Data, again?: boolean): Promise<void> {
  try {
    if (document.getElementById('cl-routes')) fail('a client-route page') // its HTML is the shell, not the page
    const at = location.href
    const res = await render(d.t, at)
    if (!/^text\/html/.test(res.type) || res.redirected || res.status !== status) fail(`the page answered ${res.status}${res.redirected ? ' (redirected)' : ''} ${res.type}`)
    if (res.html === shown) return // an edit to another page
    const doc = new DOMParser().parseFromString(res.html, 'text/html')
    const gone = await head(doc.head)
    // A navigation ran meanwhile: render the page it's on now, once.
    if (location.href !== at || document.documentElement.hasAttribute('data-cl-navigating')) {
      if (again) fail('the page kept changing')
      while (document.documentElement.hasAttribute('data-cl-navigating')) await new Promise((r) => setTimeout(r, 50))
      return soft(d, true)
    }
    swapping = d.islands
    const focused = document.activeElement as Field | null
    const up: Element[] = []
    const index: number[] = []
    for (let e = focused as Element | null; e?.parentElement; e = e.parentElement) {
      up.push(e)
      index.push([...e.parentElement.children].indexOf(e))
    }
    let selection: [number, number, 'forward' | 'backward' | 'none'] | undefined
    try { selection = focused && focused.selectionStart != null ? [focused.selectionStart, focused.selectionEnd!, focused.selectionDirection!] : undefined } catch {}
    const [x, y] = [scrollX, scrollY]
    const failed = new Set(document.querySelectorAll('cl-island[data-cl-error]'))
    setAttrs(document.documentElement, doc.documentElement)
    morph(document.body, doc.body)
    gone()
    // The loader attaches new and replaced islands, and disposes the ones gone. No navigated flag: nothing announced.
    await (globalThis as { __clAttach?: Attach }).__clAttach?.(document)
    if ([...document.querySelectorAll('cl-island[data-cl-error]')].some((e) => !failed.has(e))) fail('an island failed to attach')
    // Focus left with a replaced node: its counterpart takes it, by id, else by its place under the nearest node kept.
    if (focused && !focused.isConnected) {
      let i = up.findIndex((e) => e.isConnected)
      let e: Element | null | undefined = (focused.id && document.getElementById(focused.id)) || up[i]
      if (e === up[i]) while (e && i-- > 0) e = e.children[index[i]!]
      if (e?.nodeName === focused.nodeName) {
        (e as Field).focus({ preventScroll: true })
        try { if (selection) (e as Field).setSelectionRange(...selection) } catch {}
      }
    }
    if (scrollX !== x || scrollY !== y) scrollTo(x, y)
    document.querySelector('vite-error-overlay')?.remove()
    shown = res.html
    console.debug('[clarusjs] updated in place')
  } catch (err) {
    console.warn('[clarusjs] reloading: the page could not be updated in place', err)
    location.reload()
  }
}

// One soft reload at a time, after any island swap before it; a newer edit's takes the place of one still waiting.
let waiting: Data | undefined
let run: Promise<unknown> | undefined
export function update(d: Data): Promise<unknown> {
  if (waiting) return (waiting = { t: d.t, islands: [...waiting.islands, ...d.islands] }), run!
  waiting = d
  return (run = queue(() => { const w = waiting!; waiting = undefined; return soft(w) }))
}

// A navigation (fragments, router) swaps content in, then calls the loader with navigated = 1: what it swapped in is
// the server's for the new page. The loader (and clarusjs/navigation) set the hook later: each is wrapped as it's set.
const g = globalThis as { __clAttach?: Attach }
const wrap = (f?: Attach) => f && !f.w ? Object.assign((root: ParentNode, nav?: 1) => { if (nav) record(root, false); return f(root, nav) }, { w: 1 as const }) : f
let attach = wrap(g.__clAttach)
Object.defineProperty(g, '__clAttach', { configurable: true, get: () => attach, set: (f?: Attach) => { attach = wrap(f) } })

// @ts-ignore: Vite's import.meta.hot (vite/client's types aren't this package's)
const hot: { on(e: string, f: (d: Data) => void): void; send(e: string): void } | undefined = import.meta.hot
let off: string | null = null
try { off = localStorage.getItem('clarusjs:full-reload') } catch {}
if (hot && !off) {
  record(document)
  hot.on('clarusjs:reload', (d) => void update(d))
  hot.send('clarusjs:soft')
}
