// Fragment navigation: moving between static and server pages swaps their region (data-cl-swap, or the body)
// instead of reloading. Browser only. Each page's fragment is <path>/index.frag.html; elements marked
// data-cl-persist="key" are kept across swaps, and the island loader attaches whatever islands arrive.
import './loader.ts'
import { preload, swapped, takeOver } from './navigate.ts'

const region = (doc: Document) => doc.querySelector('[data-cl-swap]') ?? doc.body
const build = (doc: Document) => doc.querySelector<HTMLMetaElement>('meta[name=cl-build]')?.content
// The page's script nonce, if its policy uses one: a swapped-in script runs only with it (#904·8). Browsers hide the
// attribute's value, not the property.
const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce ?? ''

/** Fetch the page's fragment and swap it in. Throws its status when there is none to swap in (under 500: the caller then loads the page normally, unreported, #904). */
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
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
  const next = region(doc)
  const old = region(document)
  // Loaded normally (its status, under 500: not reported, #904): no fragment, a redirect (status 0: not followed, the
  // browser follows it on that load, #1543), another deploy's page (its islands would import that build's modules beside
  // this one's, #923), or a body to swap with a marked region (a body only replaces a body). A 5xx, the page threw, is
  // reported (#1512 review).
  if (!res.ok || build(doc) != build(document) || (next == doc.body) != (old == document.body)) throw res.status
  preload(next, url)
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
    link.remove()
    after = have.find((l) => sheet(l) == sheet(link)) ?? (loading.push(new Promise((done) => { link.onload = link.onerror = done })), document.head.insertBefore(link, after))
  }
  await Promise.all(loading)
  if (!(await isCurrent())) return
  // Persisted elements move into the new page as they are, with their state and attached islands: each of the new
  // page's spots takes the first live element with its key, if any. By spot, so a key used twice never swaps out
  // the element just moved in (#903). The spot becomes an empty text node (the page's own copy never connects: its
  // iframe would load), and once the new page is in, the live element moves before it without leaving the document:
  // with moveBefore, an iframe isn't reloaded, a modal dialog stays modal and focus stays; elsewhere insertBefore.
  const kept = new Map<Element, Text>()
  for (const spot of next.querySelectorAll('[data-cl-persist]')) {
    const at = new Text()
    const live = [...document.querySelectorAll(`[data-cl-persist="${CSS.escape(spot.getAttribute('data-cl-persist')!)}"]`)].find((e) => !kept.has(e))
    // Not a spot inside one already taken (#1512 review): its live element moves in with that one.
    if (live && doc.contains(spot)) spot.replaceWith(at), kept.set(live, at)
  }
  document.title = doc.title
  // The new page's language and direction (#904), none if it sets none.
  const h = document.documentElement
  h.lang = doc.documentElement.lang
  h.dir = doc.documentElement.dir
  old.before(next)
  // Its scripts run as on a load (#904·8): one parsed into the fragment's document never does, so once the region is in
  // the page each is parsed again here, attributes and all (type, nonce); a data one (JSON) stays data. Not one inside
  // a <noscript> (the fragment's document parses those as markup; a load wouldn't run it), nor, on a page with a nonce,
  // one without that nonce (a strict-dynamic policy would let any inserted script run).
  for (const o of next.querySelectorAll<HTMLScriptElement>('script:not(noscript *)'))
    if (o.nonce == nonce) o.replaceWith(document.createRange().createContextualFragment(o.outerHTML))
  kept.forEach((at, live) => {
    const p = at.parentNode as Node & { moveBefore?: Node['insertBefore'] }
    p.moveBefore ? p.moveBefore(live, at) : at.before(live)
    at.remove()
  })
  old.remove()
  swapped()
  // Attaches the new islands; the loader also releases those that left with the old region.
  // navigated, with the elements kept: an [autofocus] field in one isn't focused, one in a new persisted element is (#1512 review)
  await (globalThis as { __clAttach?: (root: ParentNode, navigated: Map<Element, Text>) => Promise<void> }).__clAttach?.(next, kept)
}

// Every navigation the shared guard takes over. A guard's redirect isn't followed (#1543): followed, one to another
// origin (a sign-in provider) failed as a CORS error, reported, and one on this origin ran the guard twice.
takeOver(() => (url, isCurrent, signal) => swap(url, (src) => fetch(src, { signal, redirect: 'manual' }), isCurrent))
