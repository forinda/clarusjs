// Client router: renders client-mode routes in the browser. Browser only. The server sends a shell with the client
// route table; the router loads the page's render module and its <path>/__data.json, swaps the document, and lets
// the island loader attach. Later navigations between client routes are intercepted with the Navigation API;
// browsers without it simply load pages normally.
import { parse } from './serialize.ts'
import { latest, newRoot, preload, swapped, takeOver } from './navigate.ts'
import { runScripts } from './scripts.ts'

export type Entry = { p: string; r: string }
type Page = { render(props: object, slots?: undefined, opts?: { route: { path: string; params: Record<string, string> }; l?: 1 }): string | Promise<string> }

/**
 * The route a path belongs to, with its decoded params. Same grammar as the server: whole [param] segments, and a last
 * [...k] (the rest of the path, '/'-joined) or [[...k]] (that or nothing: ''). The table is in the server's order.
 */
export function matchRoute(table: Entry[], pathname: string): { r: string; params: Record<string, string> } | undefined {
  const got = pathname.replace(/\/+$/, '').split('/') // without trailing slashes: '/' is [''], as is the root route's p
  try {
    for (const { p, r } of table) {
      const want = p.replace(/\/+$/, '').split('/')
      const params: Record<string, string> = {}
      let n = want.length // the segments the path has: all of them after a catch-all
      // Segment by segment: a [param] takes any one non-empty segment; a catch-all (always the last) the rest, decoded
      // and '/'-joined: one or more non-empty segments, or none for [[...k]] (''); anything else must be equal.
      const hit = want.every((w, i) => {
        const [, all, rest, key = all] = /^\[(?:\[\.{3}([A-Za-z_$][\w$]*)]|(\.{3})?([A-Za-z_$][\w$]*))]$/.exec(w) ?? []
        // café as /caf%C3%A9 (#1938): as the URL parser writes it, escapes in either case; an escape it doesn't write
        // (%40 for @) names no page, as on the server
        if (!key) return w == got[i] || new URL('http://x/' + w).pathname.slice(1) == got[i]?.replace(/%[\da-f]{2}/gi, (m) => m.toUpperCase())
        const tail = got.slice(i, all ?? rest ? (n = got.length) : i + 1)
        // as the server: an escaped slash, backslash or NUL names no route (#896·9): '%%' never decodes, so it throws
        params[key] = decodeURIComponent(tail.join('/').replace(/%(2f|5c|00)/i, '%%'))
        return (all ?? tail[0]) && tail.every(Boolean)
      })
      if (hit && n == got.length) return { r, params }
    }
  } catch {} // a malformed %-escape names no page
}

/**
 * Render the client route at `url` (`found`: its match in the route table) into the document. False when a newer
 * navigation won. Rejects with the status when the server answers its data with an error (#1493) or a redirect (a guard's,
 * #1496: not followed, #1543, status 0): under 500 the page loads normally.
 */
// #1263: the fills held for islands rendered here (rowFills, runtime/server.ts), and where the latest render's start:
// at a swap, those before it whose island isn't on the page are released. A newer render's (later numbers) stay.
const fills = () => (globalThis as { __clFills?: Map<string, unknown> & { n: number } }).__clFills
let from = 0

export async function show(
  url: URL,
  found: { r: string; params: Record<string, string> },
  // Awaited right before the swap (where the in-between hooks run): false once a newer navigation has started,
  // then this one must not touch the document.
  isCurrent: () => Promise<boolean> | boolean,
  signal?: AbortSignal,
  load: (src: string) => Promise<Page> = (src) => import(/* @vite-ignore */ src),
): Promise<boolean> {
  const id = latest
  from = fills()?.n ?? 0
  const [page, props] = await Promise.all([
    load(found.r),
    // <path>/ and <path> both ask for <path>/__data.json. A redirect isn't followed (#1543): it's another page's data.
    // The query goes with it (#1935): a guarded route's load() reads it (a prerendered file ignores it). One leading /:
    // a path starting // would be another host's address (#1992)
    fetch(url.pathname.replace(/^[/]+/, '/').replace(/[/]*$/, '/__data.json') + url.search, { signal, redirect: 'manual' }).then((res) => (res.ok ? res.text() : Promise.reject(res.status))),
  ])
  // Awaited: a page with @await outside islands renders asynchronously (#838)
  // The data is [build id, props] (#1043; null in dev). A navigation to data from another deploy (this page's render
  // modules are its own build's) loads the page normally, as a fragment from another build does; the first render
  // takes it as it is (a cached shell with newer data would otherwise reload forever).
  const [b, data] = parse(props) as [string, object]
  const shell = document.getElementById('cl-routes')!.dataset
  if (id && b != shell.build) throw 200
  // The layouts' path as the server gives it (#1966): without the base or a trailing slash
  const base = /^https?:/i.test(shell.base ??= '/') ? '' : shell.base.replace(/\/$/, '')
  const path = (url.pathname == base || url.pathname.startsWith(base + '/') ? url.pathname.slice(base.length) : url.pathname).replace(/(.)\/+$/, '$1') || '/'
  const doc = new DOMParser().parseFromString(await page.render(data, undefined, { route: { path, params: found.params }, l: 1 }), 'text/html')
  preload(doc, url)
  if (!(await isCurrent())) return false
  // The head stays (its stylesheets are every client page's, linked by the shell); the title gets the site's
  // titleTemplate, from the shell (always set: '%s' without one).
  // After its sheets load, a check without the gate's side effects (#1711 review: the gate runs beforeSwap once)
  await swapIn(doc, shell.title, () => latest == id && !signal?.aborted)
  return true
}

/**
 * Puts a whole page in: its body, its own <html> attributes (lang, dir, …), its title (through the title `template`, else as
 * written) and its inline head scripts (such as setting the theme before paint, run once as on a normal load); then
 * attaches its islands (the loader also releases the old page's). The head stays. Resolves once the islands that
 * attach right away are attached.
 */
// added: what swaps put in, committed or not; cur: the committed page's; busy: swaps waiting on their sheets
let added: Element[] = [], cur: Element[] = [], busy = 0
// A head tag's key (server/head.ts): two tags with the same one are the same tag. False: never replaced. A meta's media
// is part of its key: a light and a dark theme-color are two tags (#1188); a property a page may repeat (article:tag,
// og:locale:alternate: head.ts's MANY) has its content in it, so three tags stay three (#1944).
const key = (e: Element, p = e.getAttribute('property')) => ((e as HTMLMetaElement).name && (e as HTMLMetaElement).name + e.getAttribute('media')) || (p && (/:(tag|author|alternate|actor|director|writer|song|album|musician)$/.test(p) ? p + e.getAttribute('content') : p)) || (e as HTMLLinkElement).rel == 'canonical'

export async function swapIn(doc: Document, template = '%s', isCurrent: () => Promise<boolean> | boolean = () => true): Promise<void> {
  // The page's own tags (data-cl-page) last, so they win over its layouts' whatever the order, as on the server (#850·5)
  const own = 'cl-head[data-cl-page]>'
  const tags = [...doc.querySelectorAll('head>:is(meta,style,link[rel=stylesheet]),cl-head:not([data-cl-page])>:not(title)'), ...doc.querySelectorAll(own + ':not(title)')]
  // Its layouts' head stylesheets (#1678) go in first and load before anything else changes: no moment unstyled. One
  // already in the head (the shell's, the last page's, one another navigation put in, still loading) is waited for as
  // it is. What goes in counts as added, so the navigation that overtakes this one takes it out; overtaken, this one
  // changes nothing else (#1711 review): not the title, <html>'s attributes or the head's other tags.
  // A new one goes in before the kept one that follows it in the page (#1711 review), so the cascade is the page's;
  // a kept one isn't moved (moving a <link> re-creates its sheet).
  // ponytail: kept sheets in another order among themselves stay in the last page's; moveBefore() once it's everywhere.
  const sheets = tags.filter((t) => t.matches('style,link[rel=stylesheet]')), kept = sheets.map((t) => [...document.head.children].find((e) => e.isEqualNode(t)))
  busy++
  await Promise.all(sheets.map((t, i) => {
    let l = kept[i] as (Element & { l?: Promise<unknown> }) | undefined
    // listening before it goes in: a cached sheet can load as it's added
    if (!l) (l = t.cloneNode(true) as Element), t.localName == 'link' && (l.l = new Promise((done) => ['load', 'error'].map((e) => l!.addEventListener(e, done)))), document.head.insertBefore(l, kept.find((e, j) => j > i && e) ?? null), added.push(l)
    return l.l
  }))
  // Overtaken, and no other swap left to commit (#1711 review): the sheets put in since the page's go again. Counted
  // until its check returns (#1713 review): one still checking may be the current one, waiting on the same sheets.
  const now = await isCurrent()
  busy--
  if (!now) return void (busy || (added.map((e) => cur.includes(e) || e.remove()), (added = [...cur])))
  const root = document.documentElement
  // the navigation's phase stays on until it ends (#1945): islands still attach after this
  for (const { name } of [...root.attributes]) name != 'data-cl-navigating' && root.removeAttribute(name)
  for (const { name, value } of [...doc.documentElement.attributes]) root.setAttribute(name, value)
  newRoot(root)
  // its own <title> gets the template (since 0.38, #850·5), but for template="false"; else the document's title does. An empty template is none, as on the server
  const t = doc.querySelector<HTMLTitleElement>(own + 'title')
  document.title = t?.matches('[template=false]') ? t.text : (template || '%s').replace('%s', () => (t ? t.text : doc.title)) // before islands attach: the loader announces it
  // The page's <cl-head> tags and its own head's <meta>s (a layout's description, its viewport) go into the head, as on
  // a full load (server/head.ts), in place of the head's tags with the same key (description, canonical, og:*…; the
  // site's viewport, the shell's first, stays: a page without one gets it); the next swap takes them out again. (Its
  // charset comes along too: unkeyed, it changes nothing.)
  // ponytail: what they replaced isn't put back (it was the shell's: the first page's own, or a site default), so a
  // page that doesn't set a key has none after a navigation, never another page's; keep the replaced tags to restore site defaults.
  const site = document.head.querySelector('meta[name=viewport]')
  const next: Element[] = []
  // one at a time, so a <cl-head> tag (after the page head's) replaces the one put in just before it with the same key
  for (const t of tags) {
    let same: Element | undefined
    for (const e of document.head.querySelectorAll('*')) e.isEqualNode(t) ? (same = e) : e != site && key(t) && key(t) == key(e) && e.remove()
    // the site's viewport is never the page's to take out
    same !== site && next.push(same ?? (document.head.append(t), t))
  }
  for (const e of added) next.includes(e) || e.remove()
  added = [...(cur = next)]
  for (const e of doc.querySelectorAll('cl-head')) e.remove()
  // Persisted elements are kept as fragments keep them (#903·10): each of the new page's spots takes the first live
  // element with its key, which moves in once the new body is, never leaving the document (moveBefore where there is one).
  // ponytail: a kept island keeps its old props (fragments give it the new page's, #903·2); the same __clUpdate here if asked.
  const stay = new Map<Element, Text>(), old = document.body
  for (const spot of doc.body.querySelectorAll('[data-cl-persist]')) {
    const live = [...old.querySelectorAll(`[data-cl-persist="${CSS.escape(spot.getAttribute('data-cl-persist')!)}"]`)].find((e) => !stay.has(e))
    if (live && doc.contains(spot)) { const at = new Text(); spot.replaceWith(at), stay.set(live, at) }
  }
  // Its scripts, taken now: a kept element's, which come in with it, already ran (#1872 review)
  const scripts = [...doc.head.querySelectorAll<HTMLScriptElement>('script:not([src])'), ...doc.body.querySelectorAll('script')]
  old.before(doc.body)
  stay.forEach((at, live) => {
    const p = at.parentNode as Node & { moveBefore?: Node['insertBefore'] }
    p.moveBefore ? p.moveBefore(live, at) : at.before(live)
    at.remove()
  })
  old.remove()
  // Fills held for islands before this render that are no longer on the page (never loaded, then swapped out) are
  // released (#1875 review). A newer render's (later numbers), and a kept island's, stay.
  fills()?.forEach((_, k, m) => +k.slice(8) < from && !document.querySelector(`[f*='"${k}"']`) && m.delete(k))
  // Its scripts run as on a server-rendered page (#904·8): parsed into another document they never would, so each
  // is made again (scripts.ts): the head's inline ones first, then the body's, as a load runs them; not waited for.
  swapped()
  void runScripts(scripts)
  // The first render (no navigation taken over yet) is the page's load, not a navigation (#905): the loader doesn't
  // move focus or announce the title, and the #hash, missing when the browser looked for it, is gone to now (a
  // same-document navigation: scroll and :target as the browser does them).
  // ponytail: a reload's position isn't restored (the browser gave up before the page was in); keep it in
  // sessionStorage on pagehide if that matters.
  if (!latest && location.hash) location.replace(location.hash)
  // navigated, with the elements kept (as fragments pass them); 0 on the first render
  await (globalThis as { __clAttach?: (root: ParentNode, navigated: unknown) => Promise<void> }).__clAttach?.(document.body, latest && stay)
}

const routes = globalThis.document?.getElementById('cl-routes')
if (routes) {
  const table = JSON.parse(routes.textContent!) as Entry[]
  // The first render is current until a navigation is taken over.
  show(new URL(location.href), matchRoute(table, location.pathname)!, () => !latest).catch((status) => {
    if (latest) return
    // A redirect (a guard's, #1545): the data's address, opened, so the browser follows it where a full load of the
    // page would go, to any origin (fetching the target would need CORS from it).
    // ponytail: signed in between the two requests, the visitor sees the data itself; rare, and a reload shows the page.
    if (!status) return location.replace(location.pathname.replace(/[/]*$/, '/__data.json') + location.search)
    // The site's page for the status (404, a guard's 403 or 410: #1949), else its 500 page, at this same URL (its title
    // as written); plain text when the site has neither.
    const page = (code: number): Promise<string> => fetch(routes.dataset.base! + code).then((res) => (res.ok ? res.text() : code != 500 ? page(500) : Promise.reject()))
    page(status > 399 && status < 600 ? status : 500)
      .then((html) => swapIn(new DOMParser().parseFromString(html, 'text/html')), () => { document.body.textContent = 'Could not load page.' })
  })
  // Later navigations to client routes.
  takeOver((url) => {
    const found = matchRoute(table, url.pathname)
    return found && ((url, isCurrent, signal) => show(url, found, isCurrent, signal))
  })
}
