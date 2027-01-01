// Response headers (`headers: { '/*': { 'X-Frame-Options': 'DENY' } }`): the build writes them to _headers, which
// Netlify and Cloudflare Pages read as they are, and which `clarusjs serve` and vite preview apply.
// Patterns as those hosts read them: `*` matches anything (slashes too), `:name` one segment.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { posix, resolve } from 'node:path'

/**
 * Response headers by path pattern (`*` anything, `:name` one segment): `{ '/*': { 'X-Frame-Options': 'DENY' } }`.
 * @stability stable
 * @see https://clarusjs.com/guide/deploy#headers
 */
export type HeaderRules = Record<string, Record<string, string>>

/** Sent unless `headers: false`: safe for any site. A CSP depends on the site, so there's none by default. */
export const defaultHeaders = (assetsDir: string): HeaderRules => ({
  '/*': { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' },
  // Vite's hashed files: a new build gives them new names, so they never change.
  [`/${assetsDir}/*`]: { 'Cache-Control': 'public, max-age=31536000, immutable' },
  // A page's fragment (fragment navigation) and its data (client routes) hold the page's content at another URL:
  // never indexed apart from the page (not blocked in robots.txt, so a crawler still renders the page's links)
  '/*index.frag.html': { 'X-Robots-Tag': 'noindex' },
  '/*__data.json': { 'X-Robots-Tag': 'noindex' },
})

export function checkHeaders(headers: HeaderRules): void {
  for (const [pattern, set] of Object.entries(headers)) {
    if (!pattern.startsWith('/')) throw new Error(`clarusjs: headers['${pattern}']: patterns start with /`)
    for (const [name, value] of Object.entries(set)) {
      if (/[\r\n]/.test(pattern + name + value) || !name.trim()) throw new Error(`clarusjs: headers['${pattern}']['${name}']: names and values are one line`)
    }
  }
}

/**
 * Cache-Control set by two patterns that match the same path (#869): hosts join them ('immutable, no-cache'), a
 * contradiction each cache reads its own way. One message per pair, naming a path and what it gets. @internal
 * ponytail: patterns meet when one's sample path (`*`, `:name` → x) matches the other; two that only cross
 * ('/:lang/docs/*' and '/en/*') go unsaid.
 */
export function headerConflicts(headers: HeaderRules, assetsDir: string): string[] {
  const rules = [...Object.entries(defaultHeaders(assetsDir)).map((r) => [...r, true] as const), ...Object.entries(headers).map((r) => [...r, false] as const)]
  const parsed = rules.map(([pattern, set]) => parseHeaders(`${pattern}\n${Object.entries(set).map(([k, v]) => `  ${k}: ${v}\n`).join('')}`)[0]!)
  const sample = (pattern: string) => pattern.replace(/\*|:\w+/g, 'x')
  const out: string[] = []
  rules.forEach(([a, , built], i) => rules.forEach(([b, , both], j) => {
    const at = [sample(b), sample(a)].find((p, k) => parsed[k ? j : i]!.regex.test(p))
    const joined = j > i && !(built && both) && at ? headersFor(parsed, at).get('cache-control') : ''
    if (joined?.includes(', ') && headersFor([parsed[i]!], at!).get('cache-control') && headersFor([parsed[j]!], at!).get('cache-control')) {
      out.push(`clarusjs: headers: Cache-Control from '${a}'${built ? ' (built in)' : ''} and '${b}' both apply to ${at}, which gets '${joined}': ${built ? `scope the rule to paths that aren't /${assetsDir}/` : "give each path one Cache-Control (patterns that don't overlap)"}`)
    }
  }))
  return out
}

/**
 * The default headers, then the site's, as _headers lines under the base prefix ('' or '/docs'), after the _headers
 * already in `out` (public's, or another plugin's: the build removes the last build's first).
 */
export function writeHeaders(out: string, headers: HeaderRules, prefix: string, assetsDir: string): void {
  checkHeaders(headers)
  const own = existsSync(resolve(out, '_headers')) ? readFileSync(resolve(out, '_headers'), 'utf8').replace(/\n?$/, '\n') : ''
  const text = (rules: HeaderRules) => Object.entries(rules).map(([pattern, set]) => `${prefix}${pattern}\n${Object.entries(set).map(([k, v]) => `  ${k}: ${v}\n`).join('')}`).join('')
  const site = text(headers)
  writeFileSync(resolve(out, '_headers'), own + text(defaultHeaders(assetsDir)) + site + copyRules(own + site))
}

/**
 * Every build writes a page's <path>.html copy, which a static host may serve as it is: a rule for a page's exact path,
 * one ending in a literal segment ('/admin', '/admin/', '/docs/v1.2', a page '/report.html'), covers its copy too, from
 * the headers option and public/_headers alike (#1857 review). A rule ending in a wildcard ('/admin/*') or a
 * placeholder ('/blog/:slug', a whole segment: 'hello.html' too) covers the copies already. One for a file
 * ('/feed.xml.html') matches nothing: harmless. @internal
 */
export function copyRules(text: string): string {
  let out = '', copying = false
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (/^\s/.test(line)) { if (copying) out += `${line}\n`; continue }
    const pattern = line.trim().replace(/(.)\/$/, '$1')
    copying = /\/[^/*:][^/*]*$/.test(pattern)
    if (copying) out += `${pattern}.html\n`
  }
  return out
}

export type ParsedRule = { regex: RegExp; headers: [string, string][] }

/** _headers text → rules: a pattern line, then indented `Name: value` lines. Comments (#) and blank lines skipped. */
export function parseHeaders(text: string): ParsedRule[] {
  const rules: ParsedRule[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      const source = line.trim().split('/').map((seg) => seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/^:\w+$/, '[^/]+')).join('/')
      // A path and its slash form are the same page (or route): /admin's headers on /admin/ too.
      // Case ignored: a case-insensitive file system serves /ADMIN/x as admin/x, so it gets /admin/*'s headers too.
      rules.push({ regex: new RegExp(`^${source}${source.endsWith('/') ? '' : '/?'}$`, 'i'), headers: [] })
    } else {
      const at = line.indexOf(':')
      if (at > 0 && rules.length) rules.at(-1)!.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()])
    }
  }
  return rules
}

/**
 * '/a//b/../c/' → '/a/c/': the path a file lookup resolves to (backslashes too, as Windows reads them). Match rules
 * against this, so a path written another way gets the headers of the file it serves.
 */
export const canonical = (path: string): string => posix.normalize(`/${path}`.replace(/\\/g, '/'))

/** Every matching rule's headers, in order; a name set by several is joined with ', ', as Netlify and Cloudflare do. */
export function headersFor(rules: ParsedRule[], pathname: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const rule of rules) {
    if (!rule.regex.test(pathname)) continue
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase()
      out.set(key, out.has(key) ? `${out.get(key)}, ${value}` : value)
    }
  }
  return out
}

/**
 * The cache headers a _headers rule may not add to a personal answer, one that sets a cookie or says private or
 * no-store (#1995): a CDN obeying them would keep one visitor's answer, its cookie too, and give it to others.
 * (The handler drops an answer's own; a rule's come after.) The generated withHeaders writes the same test out.
 */
export const CACHE_RULE = /^((\w+-)?cdn-cache-control|surrogate-control|cache-control)$/i
/** True for an answer a _headers cache rule must leave alone (see CACHE_RULE). */
export const personal = (cookie: boolean, cacheControl: string | null | undefined): boolean => cookie || /private|no-store/i.test(cacheControl ?? '')

/**
 * Takes the cache rules set on `res` back off when `answer` is personal (see CACHE_RULE): for `vite preview`, which
 * applies _headers before it knows the answer. The answer's own headers are written after this.
 * @internal
 */
export function dropCacheRules(res: { getHeaderNames(): string[]; getHeader(name: string): unknown; removeHeader(name: string): void }, answer: Response, ruled: Map<string, string>): void {
  // a cookie set on the Node response itself (a middleware in front, the platform's res) counts too
  if (!personal(answer.headers.has('set-cookie') || res.getHeaderNames().includes('set-cookie'), answer.headers.get('cache-control'))) return
  // Only what the rules set, still as they set it: a cache header the endpoint or a middleware wrote on res stays
  // (Cache-Control: private, no-store) (#1995 review)
  for (const [name, value] of ruled) if (CACHE_RULE.test(name) && String(res.getHeader(name)) === value) res.removeHeader(name)
}

/** dist/client/_headers, parsed; none when it doesn't exist. */
export function readHeaders(dir: string): ParsedRule[] {
  const file = resolve(dir, '_headers')
  return existsSync(file) ? parseHeaders(readFileSync(file, 'utf8')) : []
}

/**
 * JavaScript for a generated function or worker: `withHeaders(response, path)` adds the _headers rules matching `path`
 * (as written, or decoded) to a response that doesn't set them itself. For hosts that apply _headers to static files
 * only (Netlify, Cloudflare Pages).
 */
export function headersCode(dir: string): string {
  const rules = readHeaders(dir).map((rule) => [rule.regex.source, rule.headers])
  return [
    `const rules = ${JSON.stringify(rules)}.map(([src, headers]) => [new RegExp(src, 'i'), headers])`,
    'function withHeaders(response, path) {',
    '  let decoded = path',
    '  try { decoded = decodeURIComponent(path) } catch {}',
    // A personal answer gets no cache rules (#1995)
    `  const personal = response.headers.has('set-cookie') || /private|no-store/i.test(response.headers.get('cache-control') || '')`,
    `  const cache = ${CACHE_RULE}`,
    '  const add = []',
    '  for (const [regex, set] of rules) if (regex.test(decoded) || regex.test(path)) for (const [name, value] of set) if (!response.headers.has(name) && !(personal && cache.test(name))) add.push([name, value])',
    // A WebSocket upgrade (#2162) keeps its socket only as itself: its headers are set in place, when they can change
    '  const upgrade = response.status === 101 || response.webSocket != null',
    '  const headers = upgrade ? response.headers : new Headers(response.headers)',
    // An upgrade's headers may not change (Cloudflare's): it goes as it is. Any other answer's failure is a bad rule's
    '  try { for (const [name, value] of add) headers.set(name, headers.has(name) ? `${headers.get(name)}, ${value}` : value) } catch (err) { if (!upgrade) throw err }',
    '  return upgrade ? response : new Response(response.body, { status: response.status, statusText: response.statusText, headers })',
    '}',
  ].join('\n')
}
