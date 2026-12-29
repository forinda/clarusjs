// Build-time link checking: once every page is built, links between pages and to #anchors are checked against
// what was actually written. Reads dist/client only; reporting and failing are up to the caller.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { routeToFile } from './build.ts'
import { routeRegex } from '../server/handler.ts'
import { routeMatches } from '../server/modes.ts'

export type LinkIssue = { kind: 'pages' | 'anchors' | 'outside'; page: string; href: string; message: string }

type Options = {
  outDir: string
  /** Every built route (static pages and client shells), as URLs without the base. */
  routes: string[]
  /** Server routes as their files name them ('/account/[id]'): rendered per request, so any match counts. */
  serverRoutes: string[]
  /** Client routes render in the browser: their pages exist, but their anchors can't be checked at build. */
  clientRoutes: string[]
  base: string
  /** site.url: absolute links to the site itself are checked like internal ones. */
  site?: string
  /** Path prefixes another build serves ('/v1/'), without the base: links into them, as resolved, go unchecked. */
  ignore?: string[]
  /** Route patterns ('/composer', '/gallery/*') whose #hash is the page's own (state, a tab), not an anchor (#1558). */
  clientHash?: string[]
}

// A stray % is kept as written, as routeToFile does, instead of failing the build with a URIError.
const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
const isFile = (path: string) => { try { return statSync(path).isFile() } catch { return false } }
const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

/** Edit distance, for "did you mean". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const next = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = row[j]!
      row[j] = next
    }
  }
  return row[b.length]!
}

/** The closest candidate, if it is close enough to be a likely typo. */
function closest(target: string, candidates: Iterable<string>): string | undefined {
  let best: string | undefined
  let score = Infinity
  for (const c of candidates) {
    const d = distance(target, c)
    if (d < score) { best = c; score = d }
  }
  return best !== undefined && score <= Math.max(2, Math.floor(target.length / 3)) ? best : undefined
}

// The markup only (#1976): comments, and script and style bodies, which may hold "<a href=…>" in a string, left out
const markup = (html: string) => html.replace(/<!--[\s\S]*?-->|(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, '$1$3')
// An attribute's value as the browser reads it: the entities attr() writes decoded
const entities = (v: string) => v.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[e]!)
// Anchor targets: any element's id; a name only on <a> (a <meta name> or <input name> is no anchor)
const ids = (html: string) => new Set([...markup(html).matchAll(/<(\w[\w-]*)\b[^>]*?\s(id|name)="([^"]+)"/g)].filter((m) => m[2] === 'id' || m[1]!.toLowerCase() === 'a').map((m) => entities(m[3]!)))
const hrefs = (html: string) => [...markup(html).matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map((m) => entities(m[1]!))

export function checkLinks(options: Options): LinkIssue[] {
  const { outDir } = options
  // A full-URL (CDN) base serves assets only: pages, and so their links, stay at the site root (as sitePrefix() has it).
  const base = /^https?:\/\//i.test(options.base) ? '/' : options.base
  const siteRoot = options.site ? new URL(base, options.site.replace(/\/?$/, '/')) : undefined
  const routes = new Set(options.routes.map(trim))
  const client = new Set(options.clientRoutes.map(trim))
  // A link's path is compared decoded; a dynamic page's route comes encoded (/p/caf%C3%A9, an entries() value with a
  // space or a letter beyond ASCII): each route by its decoded path, to read its file by (#2013)
  const byPath = new Map([...routes].map((r) => [trim(decode(r)), r]))
  const clientPaths = new Set([...client].map((r) => trim(decode(r))))
  const serverPatterns = options.serverRoutes.map(routeRegex)
  const html = new Map<string, string>()
  const read = (route: string) => {
    if (!html.has(route)) {
      const file = resolve(outDir, routeToFile(route))
      html.set(route, existsSync(file) ? readFileSync(file, 'utf8') : '')
    }
    return html.get(route)!
  }
  // A page's ids, found once however many links point into it (#917: a section's pages all link to each other).
  const idsOf = new Map<string, Set<string>>()
  const targetsOf = (route: string) => idsOf.get(route) ?? idsOf.set(route, ids(read(route))).get(route)!
  const issues: LinkIssue[] = []
  for (const page of [...routes].filter((r) => !client.has(r))) {
    for (let href of hrefs(read(page))) {
      // Absolute links to the site itself (compared parsed: host case, the base with or without its slash).
      if (siteRoot && /^(https?:)?\/\//i.test(href)) {
        const u = new URL(href, siteRoot) // //host/… (a network path) takes the site's scheme
        if (u.origin === siteRoot.origin && (u.pathname.startsWith(siteRoot.pathname) || `${u.pathname}/` === siteRoot.pathname)) {
          href = base + u.pathname.slice(Math.min(u.pathname.length, siteRoot.pathname.length)) + u.search + u.hash
        } else if (u.origin === siteRoot.origin && base !== '/') {
          issues.push({ kind: 'outside', page, href, message: `${href} is outside the base ${base} (fine for another site on this origin)` })
          continue
        }
      }
      if (/^[a-z][\w+.-]*:|^\/\//i.test(href) || href === '') continue // external, mailto:, tel:, …
      const url = new URL(href, `http://site${base}${page === '/' ? '' : page.slice(1) + '/'}`)
      if (!url.pathname.startsWith(base) && `${url.pathname}/` !== base) {
        // a root-relative link outside the base: written around it (templates get the base by themselves)
        if (base !== '/' && href.startsWith('/')) issues.push({ kind: 'outside', page, href, message: `${href} is outside the base ${base} (fine for another site on this origin)` })
        continue
      }
      let path = trim(decode(url.pathname.slice(base.length - 1)) || '/')
      if (path.endsWith('/index.html')) path = trim(path.slice(0, -'index.html'.length))
      if (options.ignore?.some((p) => path.startsWith(p) || `${path}/` === p)) continue
      const anchor = decode(url.hash.slice(1))
      const isPage = byPath.has(path)
      const exists = isPage || serverPatterns.some((re) => re.test(path)) || isFile(resolve(outDir, `.${path}`)) // a directory without a page is a 404
      if (!exists) {
        const guess = closest(path, new Set(byPath.keys()))
        issues.push({ kind: 'pages', page, href, message: `no page at ${path}${guess ? ` (did you mean ${guess}?)` : ''}` })
        continue
      }
      if (!anchor || !isPage || clientPaths.has(path) || options.clientHash?.some((p) => routeMatches(path, p))) continue
      const targets = targetsOf(byPath.get(path)!)
      if (targets.has(anchor)) continue
      const guess = closest(anchor, targets)
      issues.push({ kind: 'anchors', page, href, message: `no #${anchor} on ${path}${guess ? ` (did you mean #${guess}?)` : ''}` })
    }
  }
  return issues
}
