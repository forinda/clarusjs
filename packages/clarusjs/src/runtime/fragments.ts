// Fragment navigation: moving between static and server pages swaps their region (data-cl-swap, or the body)
// instead of reloading. Browser only. Each page's fragment is <path>/index.frag.html; elements marked
// data-cl-persist="key" are kept across swaps, and the island loader attaches whatever islands arrive.
import './loader.ts'
import { preload, swapped, takeOver, type Pick } from './navigate.ts'
import { runScripts } from './scripts.ts'

const region = (doc: Document) => doc.querySelector('[data-cl-swap]') ?? doc.body
// The element and its islands; __clUpdate refuses one that isn't an attached island (#903·2)
const islands = (e: Element) => [e, ...e.querySelectorAll('cl-island')]
const build = (doc: Document) => doc.querySelector<HTMLMetaElement>('meta[name=cl-build]')?.content

/** Fetch the page's fragment and swap it in. Throws its status when there is none to swap in (under 500: the caller then loads the page normally, unreported, #904). */
export async function swap(
  url: URL,
  get: (url: string) => Promise<Response>,
  // Awaited right before the swap (where the in-between hooks run): false once a newer navigation has started,
  // then this one must not touch the document.
  isCurrent: () => Promise<boolean> | boolean,
): Promise<void> {
  // '/guide/lists/' → '/guide/lists/index.frag.html', keeping the query. One leading slash: a path starting // would be
  // another host's address (#1992), and fetched without following redirects, the answer is this origin's
  const src = `${url.pathname.replace(/^\/+|\/+$/g, '/').replace(/\/$/, '')}/index.frag.html${url.search}`
  const res = await get(src)
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
  const next = region(doc)
  const old = region(document)
  // Loaded normally (its status, under 500: not reported, #904): no fragment, a redirect (status 0: not followed, the
  // browser follows it on that load, #1543), another deploy's page (its islands would import that build's modules beside
  // this one's, #923), or a body to swap with a marked region (a body only replaces a body). A 5xx, the page threw, is
  // reported (#1512 review). Nor a download or a sandboxed file (an upload named index.frag.html): not a page (#1993): by the disposition's type and
  // the CSP's directive names, not a word in a value (img-src https://sandbox.example, filename="attachment.html").
  if (!res.ok || /^\s*attachment|[;,]\s*sandbox\b/i.test(`${res.headers.get('content-disposition')};${res.headers.get('content-security-policy')}`) || build(doc) != build(document) || (next == doc.body) != (old == document.body)) throw res.status
  preload(doc, url, 1) // its island modules download alongside the stylesheets and the in-between hooks (#903), run below
  // some parsers leave the leading <title> (and <meta>) in the body: its own children only, not an <svg>'s <title> (#1943)
  for (const title of next.querySelectorAll(':scope>title,:scope>meta[name=cl-build]')) title.remove()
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
  // A page's component styles are one sheet (#824, marked data-cl-c), and two repeat a shared component's rules: the ones the
  // new page doesn't list go off as it swaps in, so an earlier page's never reorders its cascade (on again coming back).
  // ponytail: other sheets the new page doesn't list stay on (a layout's own <head> link looks the same as a page's).
  // A link this swap adds is marked (u) until a newer swap reuses it: superseded, the swap takes away those still
  // marked (#868·5), never one a newer swap wants or the page's own.
  let after: HTMLLinkElement & { u?: boolean } | null = null
  const links = [...doc.querySelectorAll<HTMLLinkElement & { u?: boolean }>('link[rel=stylesheet]')].reverse()
  for (const link of links) {
    link.remove()
    after = have.find((l) => sheet(l) == sheet(link)) ?? (loading.push(new Promise((done) => { link.onload = link.onerror = done })), document.head.insertBefore(link, after))
    after.u = after == link
  }
  await Promise.all(loading)
  if (!(await isCurrent())) return links.forEach((l) => l.u && l.remove())
  // Its page data first (#836 P2, the loader's): a sent store's module, run by the preload, starts from this page's value.
  // Only once the swap is still current (#1857 review): a superseded one's data never reaches the page shown.
  ;(globalThis as { __clData?: (doc: Document) => void }).__clData?.(doc)
  preload(doc, url) // the region's islands, and the imports the fragment lists before it (#906): downloaded already
  // Persisted elements move into the new page as they are, with their state and attached islands: each of the new
  // page's spots takes the first live element with its key, if any. By spot, so a key used twice never swaps out
  // the element just moved in (#903). The spot becomes an empty text node (the page's own copy never connects: its
  // iframe would load), and once the new page is in, the live element moves before it without leaving the document:
  // with moveBefore, an iframe isn't reloaded, a modal dialog stays modal and focus stays; elsewhere insertBefore.
  const kept = new Map<Element, Text>()
  const keep = (live: Element, spot: Element) => { const at = new Text(); spot.replaceWith(at), kept.set(live, at) }
  for (const spot of next.querySelectorAll('[data-cl-persist]')) {
    const live = [...document.querySelectorAll(`[data-cl-persist="${CSS.escape(spot.getAttribute('data-cl-persist')!)}"]`)].find((e) => !kept.has(e))
    // Not a spot inside one already taken (#1512 review): its live element moves in with that one.
    if (!live || !doc.contains(spot)) continue
    keep(live, spot)
    // Its islands take the props the new page rendered them with, in place, state kept (#903·2): each new one pairs with
    // the first kept one of its component (#1711 review: a sibling come or gone doesn't shift the pairs)
    const mine = islands(live), id = (e: Element) => e.getAttribute('c') + ' ' + e.getAttribute('src')
    for (const n of islands(spot)) {
      const i = mine.findIndex((e) => id(e) == id(n))
      if (i < 0) continue
      // refused (not attached and not loading: its import failed), it keeps the new props for the loader's retry
      const m = mine.splice(i, 1)[0]!
      ;(globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate?.(m, n) || !n.hasAttribute('p') || m.setAttribute('p', n.getAttribute('p')!)
    }
  }
  // A body swap keeps each top-level part the new page has unchanged (#903·9: a header, a sidebar keep their scroll), as
  // a persisted element is kept. One that differs at all (an active link's class) is new: data-cl-swap or persist it.
  // Nor one with a script or an island (#1872 review): equal markup doesn't say its script ran, nor that its islands
  // belong to the next page (a perPage() store resets for it); persist it to keep it.
  if (next == doc.body) for (const n of [...next.children]) {
    const live = !n.matches('script,cl-island') && !n.querySelector('script,cl-island') && [...old.children].find((e) => !kept.has(e) && e.isEqualNode(n))
    live && keep(live, n)
  }
  // Component sheets the new page doesn't list go off, unless a kept element holds a component the new page doesn't
  // render (#1969: its spot there was empty), whose rules only an old sheet has. ponytail: the old page's sheets all stay
  // on then (scoped to their components' classes, they style nothing else); turning on only the one with that
  // component's rules would need the build to say which components each sheet holds.
  const own = (e: Element) => [...e.querySelectorAll('[class*=cl-c-]'), e].flatMap((n) => [...n.classList].filter((c) => /^cl-c-/.test(c)))
  const missing = [...kept.keys()].some((e) => own(e).some((c) => !doc.querySelector('.' + CSS.escape(c))))
  for (const l of have) if (l.hasAttribute('data-cl-c')) l.disabled = !links.some((n) => sheet(n) == sheet(l)) && (l.disabled || !missing)
  // Its scripts, taken now: a kept element's, which come in with it, already ran (#1711 review)
  const scripts = [...next.querySelectorAll('script')]
  document.title = doc.title
  // Its keyed head tags in place of the old page's (#849 P8): description, canonical, og:*… (the site's viewport stays)
  // and its hreflang alternates, as canonical is (#1945)
  const HEAD = 'meta[name]:not([name=viewport],[name=cl-build]),meta[property],link[rel=canonical],link[rel=alternate][hreflang]'
  document.head.querySelectorAll(HEAD).forEach((e) => e.remove())
  document.head.append(...doc.head.querySelectorAll(HEAD))
  // The new page's <style>s (#1968, its <cl-head>'s): one <head> lacks is added, marked, and one added so (never the
  // first page's own) leaves with the page that brought it. ponytail: added at the end of <head>, after its sheets.
  const styles = [...doc.querySelectorAll('style')].filter((e) => !next.contains(e)), same = (a: Element) => (b: Element) => a.textContent == b.textContent
  document.head.querySelectorAll<HTMLStyleElement & { a?: 1 }>('style').forEach((e) => e.a && !styles.some(same(e)) && e.remove())
  for (const n of styles) [...document.head.querySelectorAll('style')].some(same(n)) || document.head.append(Object.assign(n, { a: 1 }))
  // The new page's language and direction (#904), none if it sets none: no attribute, not lang="" (#1945).
  const h = document.documentElement
  for (const a of ['lang', 'dir']) { const v = doc.documentElement.getAttribute(a); v ? h.setAttribute(a, v) : h.removeAttribute(a) }
  old.before(next)
  kept.forEach((at, live) => {
    const p = at.parentNode as Node & { moveBefore?: Node['insertBefore'] }
    p.moveBefore ? p.moveBefore(live, at) : at.before(live)
    at.remove()
  })
  old.remove()
  // Its scripts, once the old region is gone and the kept elements are in (#904·8): not waited for
  void runScripts(scripts)
  swapped()
  // Attaches the new islands; the loader also releases those that left with the old region.
  // navigated, with the elements kept: an [autofocus] field in one isn't focused, one in a new persisted element is (#1512 review)
  await (globalThis as { __clAttach?: (root: ParentNode, navigated: Map<Element, Text>) => Promise<void> }).__clAttach?.(next, kept)
}

// Every navigation the shared guard takes over. A guard's redirect isn't followed (#1543): followed, one to another
// origin (a sign-in provider) failed as a CORS error, reported, and one on this origin ran the guard twice.
// A file (a feed, a PDF: an extension other than .html) loads as the browser loads it, no fragment asked for first
// (#904·5); here, not in the shared guard, so a client route's dotted param (/users/john.smith) is still taken over
export const pick: Pick = (url) => !/\.(?!html?$)[a-z]\w*$/i.test(url.pathname) && ((url, isCurrent, signal) => swap(url, (src) => fetch(src, { signal, redirect: 'manual' }), isCurrent))
takeOver(pick)
