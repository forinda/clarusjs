// Client router: renders client-mode routes in the browser. Browser only. The server sends a shell with the client
// route table; the router loads the page's render module and its <path>/__data.json, swaps the document, and lets
// the island loader attach. Later navigations between client routes are intercepted with the Navigation API;
// browsers without it simply load pages normally.
import { parse } from './serialize.ts'
import { latest, newRoot, takeOver } from './navigate.ts'

export type Entry = { p: string; r: string }
type Page = { render(props: object, slots?: undefined, opts?: { route: { path: string; params: Record<string, string> } }): string | Promise<string> }

/** The route a path belongs to, with its decoded params. Same grammar as the server: whole [param] segments. */
export function matchRoute(table: Entry[], pathname: string): { r: string; params: Record<string, string> } | undefined {
  const got = pathname.replace(/(.)\/+$/, '$1').split('/')
  try {
    for (const { p, r } of table) {
      const want = p.split('/')
      const params: Record<string, string> = {}
      // Segment by segment: a [param] takes any one non-empty segment, anything else must be equal.
      const hit = want.length == got.length && want.every((w, i) => {
        const key = /^\[([A-Za-z_$][\w$]*)\]$/.exec(w)?.[1]
        if (key == undefined) return w == got[i]
        params[key] = decodeURIComponent(got[i]!)
        return got[i] != ''
      })
      if (hit) return { r, params }
    }
  } catch {} // a malformed %-escape names no page
}

/** Render the client route at `url` into the document. False when `url` is not a client route. */
export async function show(
  url: URL,
  table: Entry[],
  // Awaited right before the swap (where the in-between hooks run): false once a newer navigation has started,
  // then this one must not touch the document.
  isCurrent: () => Promise<boolean> | boolean,
  // Aborts the page's requests (with its navigation).
  signal?: AbortSignal,
  load: (src: string) => Promise<Page> = (src) => import(/* @vite-ignore */ src),
): Promise<boolean> {
  const found = matchRoute(table, url.pathname)
  if (!found) return false
  const data = `${url.pathname.replace(/\/+$/, '')}/__data.json`
  const [page, props] = await Promise.all([
    load(found.r),
    fetch(data, { signal }).then((res) => {
      if (!res.ok) throw new Error(`${res.status} ${data}`)
      return res.text()
    }),
  ])
  // Awaited: a page with @await outside islands renders asynchronously (#838)
  const html = await page.render(parse(props) as object, undefined, { route: { path: url.pathname, params: found.params } })
  if (!(await isCurrent())) return false
  // The head stays (its stylesheets are every client page's, linked by the shell); the title gets the site's
  // titleTemplate, from the shell (always set: '%s' without one).
  await swapIn(html, (title) => document.getElementById('cl-routes')!.dataset.title!.replace('%s', () => title))
  return true
}

/**
 * Puts a whole page in: its body, its own <html> attributes (lang, dir, …), its title (through `title`, else as
 * written) and its inline head scripts (such as setting the theme before paint, run once as on a normal load); then
 * attaches its islands (the loader also releases the old page's). The head stays. Resolves once the islands that
 * attach right away are attached.
 */
export async function swapIn(html: string, title: (title: string) => string = (t) => t): Promise<void> {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const root = document.documentElement
  for (const { name } of [...root.attributes]) root.removeAttribute(name)
  for (const { name, value } of [...doc.documentElement.attributes]) root.setAttribute(name, value)
  newRoot(root)
  document.title = title(doc.title) // before islands attach: the loader announces it
  // The shell has the site's viewport, then the page's own (#1063): set to the next page's last (<cl-head> or head),
  // else the site's. After the body, so it wins.
  const q = 'meta[name=viewport]'
  const [site, own] = document.head.querySelectorAll<HTMLMetaElement>(q)
  const next = [...doc.querySelectorAll<HTMLMetaElement>(q)].pop() ?? site
  document.body.replaceWith(doc.body)
  if (own) own.content = next!.content
  else if (next) document.head.append(next)
  for (const old of doc.head.querySelectorAll<HTMLScriptElement>('script:not([src])')) {
    // scripts only: data (JSON-LD, JSON) isn't run, and a module stays one
    if (!/^(module|(text|application)\/javascript)?$/i.test(old.type)) continue
    const script = document.createElement('script')
    script.type = old.type
    script.textContent = old.textContent
    document.head.append(script)
    script.remove()
  }
  await (globalThis as { __clAttach?: (root: ParentNode, navigated: 1) => Promise<void> }).__clAttach?.(document.body, 1) // 1: navigated (bytes)
}

const routes = globalThis.document?.getElementById('cl-routes')
if (routes) {
  const table = JSON.parse(routes.textContent!) as Entry[]
  // The first render is current until a navigation is taken over.
  show(new URL(location.href), table, () => !latest).catch((err: Error) => {
    if (latest) return
    // The site's 404 or 500 page, at this same URL (its title as written); plain text when the site has none.
    fetch(routes.dataset.base! + (/^404/.test(err.message) ? 404 : 500))
      .then((res) => (res.ok ? res.text() : Promise.reject()))
      .then(swapIn, () => { document.body.textContent = 'Could not load page.' })
  })
  // Later navigations to client routes.
  takeOver((url) => matchRoute(table, url.pathname) && ((url, isCurrent, signal) => show(url, table, isCurrent, signal)))
}
