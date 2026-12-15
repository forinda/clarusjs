// Fragment navigation: moving between static and server pages swaps their region (data-cl-swap, or the body)
// instead of reloading. Browser only. Each page's fragment is <path>/index.frag.html; elements marked
// data-cl-persist="key" are kept across swaps, and the island loader attaches whatever islands arrive.
import './loader.ts'
import { preload, swapped, takeOver } from './navigate.ts'

const region = (doc: Document) => doc.querySelector('[data-cl-swap]') ?? doc.body
const build = (doc: Document) => doc.querySelector<HTMLMetaElement>('meta[name=cl-build]')?.content

/** Fetch the page's fragment and swap it in. Throws when there is none (the caller then loads the page normally). */
export async function swap(
  url: URL,
  get: (url: string) => Promise<Response>,
  // Awaited right before the swap (where the in-between hooks run): false once a newer navigation has started,
  // then this one must not touch the document.
  isCurrent: () => Promise<boolean> | boolean,
): Promise<void> {
  // '/guide/lists/' → '/guide/lists/index.frag.html', keeping the query.
  const src = `${url.pathname.replace(/\/+$/, '')}/index.frag.html${url.search}`
  const res = await get(src)
  // Redirected: the page moved, and the address bar would keep the old URL. Failing loads the page normally.
  if (!res.ok || res.redirected) throw new Error(`${res.status}: ${src}`)
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
  // Another deploy's page: its islands would import that build's modules beside this one's (#923). Loaded normally.
  if (build(doc) != build(document)) throw new Error('another build')
  const next = region(doc)
  preload(next, url)
  const old = region(document)
  // A body can only replace a body, and a marked region a marked region: otherwise load the page normally.
  if ((next === doc.body) !== (old === document.body)) throw new Error('different swap regions')
  for (const title of next.querySelectorAll('title,meta[name=cl-build]')) title.remove() // some parsers leave the leading <title> (and <meta>) in the body
  // The page's stylesheets: add the ones not loaded yet to <head>, and wait for them, so nothing shows unstyled.
  // A sheet is known by its URL without the dev server's cache-buster: a hot update relinks it as href?t=…, and a
  // second, stale copy added after it would win the cascade on every later update.
  // Compared as resolved URLs (.href): Vite writes a relinked sheet's as an absolute URL, the page's own are relative.
  const sheet = (link: HTMLLinkElement) => link.href.replace(/[?&]t=\d+$/, '')
  const loading: Promise<unknown>[] = []
  // Only <head>'s: a link in the outgoing region leaves with it.
  const have = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')]
  // Each of the new page's is <head>'s link for it, or its own link moved in before the next sheet the page lists
  // (#824), so the cascade keeps the page's order (the last one goes last). From the end, so that next one is known.
  // ponytail: sheets the new page doesn't list stay on (the navigator's budget has no room to turn them off, #824).
  let after: HTMLLinkElement | null = null
  for (const link of [...doc.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].reverse()) {
    const key = sheet(link)
    link.remove()
    after = have.find((l) => sheet(l) === key) ?? (loading.push(new Promise((done) => { link.onload = link.onerror = done })), document.head.insertBefore(link, after))
  }
  await Promise.all(loading)
  if (!(await isCurrent())) return
  // Persisted elements move into the new page as they are, with their state and attached islands: each of the new
  // page's spots takes the first live element with its key, if any. By spot, so a key used twice never swaps out
  // the element just moved in (#903). The spot becomes an empty text node (the page's own copy never connects: its
  // iframe would load), and once the new page is in, the live element moves before it without leaving the document:
  // with moveBefore, an iframe isn't reloaded, a modal dialog stays modal and focus stays; elsewhere insertBefore.
  // ponytail: the empty text node stays (renders nothing, leaves with its page); removing it costs 3 B the budget lacks.
  const kept = new Map<Element, Text>()
  for (const spot of next.querySelectorAll('[data-cl-persist]')) {
    const at = new Text()
    const live = [...document.querySelectorAll(`[data-cl-persist="${CSS.escape(spot.getAttribute('data-cl-persist')!)}"]`)].find((e) => !kept.has(e))
    if (live) spot.replaceWith(at), kept.set(live, at)
  }
  document.title = doc.title
  old.before(next)
  kept.forEach((at, live) => {
    const p = at.parentNode as Node & { moveBefore?: Node['insertBefore'] }
    p.moveBefore ? p.moveBefore(live, at) : at.before(live)
  })
  old.remove()
  swapped()
  // Attaches the new islands; the loader also releases those that left with the old region.
  await (globalThis as { __clAttach?: (root: ParentNode, navigated: 1) => Promise<void> }).__clAttach?.(next, 1) // 1: navigated (bytes)
}

// Every navigation the shared guard takes over.
takeOver(() => (url, isCurrent, signal) => swap(url, (src) => fetch(src, { signal }), isCurrent))
