// Netlify adapter: server routes run as one Netlify Function (Frameworks API) calling the same fetch handler.
// Static routes stay files; preferStatic makes Netlify serve those first.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import type { AdapterRoute, ClarusPlugin } from 'clarusjs/plugin'

/** @stability stable */
export interface NetlifyOptions {
  /**
   * Write the `redirects` option's lines as `301!`. The build writes a forwarding page at each old path for hosts that
   * don't read `_redirects`, and Netlify serves a file before a plain `301` line; forced, the redirect wins, so
   * visitors and crawlers get one real 301. Lines in the site's own `public/_redirects` stay as written.
   */
  forceRedirects?: boolean
}

/**
 * Deploy to Netlify: `plugins: [clarusjs(), netlify()]`. Server routes become one Netlify Function next to the static
 * files; each page is also written as `<path>.html`, so Netlify serves `/path` without a redirect.
 * @stability stable
 */
export default function netlify(options: NetlifyOptions = {}): ClarusPlugin {
  return {
    name: '@clarusjs/deploy/netlify',
    clarusjs: {
      setup(ctx) {
        ctx.adapter({
          id: '@clarusjs/deploy/netlify',
          // Site files: checked, hashed into the CSP and precompressed with the rest.
          pages: (build) => build.writeFlatPages(),
          // Under a base: the rewrite that maps it onto dist/client, after the site's redirects (written after pages),
          // and _headers rules for the base-free paths that rewrite leaves reachable.
          hostFiles: ['_redirects', '_headers'],
          // The function (outside dist/client) applies the final _headers.
          package: (build) => {
            const prefix = build.base.replace(/\/$/, '')
            if (options.forceRedirects) forceRedirects(build.client, prefix)
            // The site's own rules, read before the base rewrite joins them: a catch-all function would shadow them
            const rules = siteRedirects(build.client)
            if (prefix) writeBaseRewrite(build.client, prefix)
            writeNetlifyFunction(build.root, build.server.entry, build.serverRoutes, build.fragments, build.headersCode(), prefix, rules)
            if (prefix) writeBaseFreeHeaders(build.client, prefix)
          },
        })
      },
    },
  }
}

const FUNCTION = '.netlify/v1/functions/clarusjs-server.mjs'

/**
 * Netlify publishes dist/client at the site's root, and its files are base-free: the base's paths are rewritten onto
 * them, last in _redirects so the site's own redirects (written with the base) match first. Functions come before
 * redirects in Netlify's request chain, so the server routes still reach the function.
 */
function writeBaseRewrite(client: string, prefix: string): void {
  const file = resolve(client, '_redirects')
  const lead = existsSync(file) && !readFileSync(file, 'utf8').endsWith('\n') && readFileSync(file, 'utf8') ? '\n' : ''
  appendFileSync(file, `${lead}${prefix} / 200\n${prefix}/* /:splat 200\n`)
}

/**
 * A plain 301 line whose old path has the build's forwarding page (the `redirects` option's) becomes `301!`.
 * ponytail: knows that page by its opening markup (clarusjs/src/vite/redirects.ts); the forceRedirects test breaks if it
 * changes. Upgrade: the adapter build lists the redirects.
 */
function forceRedirects(client: string, prefix: string): void {
  const file = resolve(client, '_redirects')
  if (!existsSync(file)) return
  const forwards = (from: string) => {
    if (prefix && from !== prefix && !from.startsWith(`${prefix}/`)) return false
    const path = from.slice(prefix.length).replace(/^\/+|\/+$/g, '').split('/').map((seg) => { try { return decodeURIComponent(seg) } catch { return seg } }).join('/')
    const page = resolve(client, path, 'index.html')
    return page.startsWith(resolve(client) + sep) && existsSync(page) && /^<!doctype html><html(?: lang="en")?><head><meta charset="utf-8"><title>Moved<\/title>/.test(readFileSync(page, 'utf8')) // with lang="en" (newer clarusjs) or without
  }
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^(\S+) (\S+) 301$/gm, (line, from) => (forwards(from) ? `${line}!` : line)))
}

/**
 * Under a base, each file answers at /docs/x and (dist/client being the site's root) at /x, and Netlify doesn't say
 * whether it matches _headers against the path asked or the rewrite's target: so each rule written with the base
 * also covers the path without it. A rule starting `/docs/*` becomes `/*`, which covers both, so no path gets a
 * header twice; any other (`/docs/spacing`) gets a base-free copy (`/spacing`). Rules not under the base stay.
 */
function writeBaseFreeHeaders(client: string, prefix: string): void {
  const file = resolve(client, '_headers')
  if (!existsSync(file)) return
  const out: string[] = []
  let rule: string[] = []
  const flush = () => {
    const [path, ...lines] = rule
    if (path?.startsWith(`${prefix}/`)) {
      const free = path.slice(prefix.length)
      out.push(...(free.startsWith('/*') ? [] : rule), free, ...lines)
    } else out.push(...rule)
    rule = []
  }
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim() && !line.trim().startsWith('#') && !/^\s/.test(line)) flush()
    rule.push(line)
  }
  flush()
  writeFileSync(file, out.join('\n'))
}

// Literal text in a URLPattern path, not pattern syntax.
const literal = (text: string) => text.replace(/[:*?+(){}\\]/g, '\\$&')

/**
 * '/account/[id]' → ['/account/:id', '/account/:id/'] (Netlify paths use URLPattern syntax); a catch-all [...rest] is
 * :rest+ (one or more segments), [[...rest]] :rest* (zero or more: the folder too).
 * @internal
 */
export function netlifyPaths(route: AdapterRoute, fragments = false): string[] {
  const { segments } = route
  const keyOf = (seg: AdapterRoute['segments'][number]) => seg.param?.key
  const valid = (key: string) => /^[A-Za-z_]\w*$/.test(key)
  // Names already valid in URLPattern are kept; others get p0, p1, … that aren't taken (URLPattern rejects duplicates).
  const taken = new Set(segments.map(keyOf).filter((k): k is string => k !== undefined && valid(k)))
  let n = 0
  const fresh = () => {
    while (taken.has(`p${n}`)) n++
    taken.add(`p${n}`)
    return `p${n}`
  }
  const path = segments.map((seg) => {
    const key = keyOf(seg)
    if (key !== undefined) return `:${valid(key) ? key : fresh()}${['', '+', '*'][seg.param!.rest]}`
    return literal(seg.text)
  }).join('/')
  // A guarded client route's data (#1545) is a file name: no folder, no fragment.
  if (route.path.endsWith('/__data.json')) return [path]
  const paths = path === '/' || path === '' ? ['/'] : [path, `${path}/`]
  // The page's fragment, for fragment navigation, comes from the same function.
  if (fragments) paths.push(path === '/' || path === '' ? '/index.frag.html' : `${path}/index.frag.html`)
  return paths
}

/**
 * Write (or, without server routes, remove) the function in `<root>/.netlify/v1/functions`. `headers`: the code applying
 * the site's _headers (Netlify applies them to static files only).
 */
/** The paths _redirects' rules answer (their first field), as Netlify paths. */
function siteRedirects(client: string): string[] {
  const file = resolve(client, '_redirects')
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').map((l) => l.trim().split(/\s+/)[0]!).filter((from) => from?.startsWith('/')) : []
}

function writeNetlifyFunction(root: string, serverEntry: string, serverRoutes: AdapterRoute[], fragments: boolean, headers: string, prefix = '', redirects: string[] = []): void {
  const file = resolve(root, FUNCTION)
  if (!serverRoutes.length) {
    rmSync(file, { force: true })
    return
  }
  const entry = relative(dirname(file), serverEntry).split(sep).join('/')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, [
    '// Generated by clarusjs: server routes on Netlify Functions. Static routes are files.',
    `import handler from ${JSON.stringify(entry.startsWith('.') ? entry : `./${entry}`)}`,
    headers,
    '',
    // The handler's routes are base-free; _headers are written with the base, so they match the path asked.
    `const base = ${JSON.stringify(prefix)}`,
    // Netlify's context is the platform (#2162): waitUntil() reaches context.waitUntil(), and app code its site, geo…
    'export default async (request, context) => {',
    '  const url = new URL(request.url)',
    '  const path = url.pathname',
    "  if (base && path.startsWith(base)) url.pathname = path.slice(base.length) || '/'",
    "  // Not a server route's path (the 404 catch-all): the 404 page itself, so a static route's entries() never run",
    "  const owned = handler.isServerPath(url.pathname)",
    "  return withHeaders(await handler.fetch(base ? new Request(url, request) : request, owned ? { context } : { context, [Symbol.for('clarusjs.not-found')]: true }), path)",
    '}',
    '',
    `export const config = ${JSON.stringify(netlifyConfig(serverRoutes, fragments, prefix, redirects))}`,
    '',
  ].join('\n'))
}

/**
 * The function's paths: its server routes, and with a server-rendered 404 page every path (#1821), for what no file
 * answers (preferStatic: a file at the path wins). Functions run before _redirects, so the site's rules are excluded.
 * ponytail: under a base, the rewrite mapping it onto the files is a _redirects rule a catch-all would shadow, so no
 * catch-all there: unknown paths under a base still get Netlify's 404. Upgrade: map the base in the function.
 */
/**
 * Whether a _redirects path (`/old`, `/blog/:id`, `/docs/*`: a pattern) can match a path the route serves: compared
 * segment by segment, a placeholder or a route's param matches any one segment, a splat or a catch-all any rest. A
 * fragment's index.frag.html is a segment past the page's.
 */
function overlaps(from: string, route: AdapterRoute): boolean {
  const r = from.split('/').filter(Boolean)
  const s = route.segments.filter((seg) => seg.text !== '')
  const match = (i: number, j: number): boolean => {
    if (r[i] === '*' || (j < s.length && s[j]!.param?.rest)) return true
    if (i === r.length || j === s.length) return i === r.length ? j === s.length : j === s.length && i === r.length - 1 && r[i] === 'index.frag.html'
    return (r[i]!.startsWith(':') || !!s[j]!.param || r[i] === s[j]!.text) && match(i + 1, j + 1)
  }
  return match(0, 0)
}

function netlifyConfig(serverRoutes: AdapterRoute[], fragments: boolean, prefix: string, redirects: string[]): { path: string[]; excludedPath?: string[]; preferStatic: true } {
  const path = serverRoutes.flatMap((r) => netlifyPaths(r, fragments).flatMap((p) => prefix && p === '/' ? [literal(prefix), `${literal(prefix)}/`] : literal(prefix) + p))
  if (prefix || !serverRoutes.some((r) => r.path === '/404')) return { path, preferStatic: true }
  // A redirect's path is left out of the function, so its _redirects rule answers, unless a server route serves it:
  // the function always ran first there, and a conditional rule (Country=us) only covers some of its requests.
  const excluded = redirects.filter((from) => !serverRoutes.some((r) => overlaps(from, r)))
  // As URLPatterns: a :name segment and * stay patterns, the rest is literal (/c++, /wiki/Foo_(bar)) (#2055)
  const patterns = excluded.map((from) => from.split('/').map((seg) => seg === '*' || /^:\w+$/.test(seg) ? seg : literal(seg)).join('/'))
  return { path: [...path, '/*'], ...(patterns.length ? { excludedPath: patterns } : {}), preferStatic: true }
}
