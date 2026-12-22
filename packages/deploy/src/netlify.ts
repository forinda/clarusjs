// Netlify adapter: server routes run as one Netlify Function (Frameworks API) calling the same fetch handler.
// Static routes stay files; preferStatic makes Netlify serve those first.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import type { AdapterRoute, ClarusPlugin } from 'clarusjs/plugin'

/**
 * Deploy to Netlify: `plugins: [clarusjs(), netlify()]`. Server routes become one Netlify Function next to the static
 * files; each page is also written as `<path>.html`, so Netlify serves `/path` without a redirect.
 * @experimental
 */
export default function netlify(): ClarusPlugin {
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
            if (prefix) writeBaseRewrite(build.client, prefix)
            writeNetlifyFunction(build.root, build.server.entry, build.serverRoutes, build.fragments, build.headersCode(), prefix)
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
function writeNetlifyFunction(root: string, serverEntry: string, serverRoutes: AdapterRoute[], fragments: boolean, headers: string, prefix = ''): void {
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
    'export default async (request) => {',
    '  const url = new URL(request.url)',
    '  const path = url.pathname',
    "  if (base && path.startsWith(base)) url.pathname = path.slice(base.length) || '/'",
    '  return withHeaders(await handler.fetch(base ? new Request(url, request) : request), path)',
    '}',
    '',
    `export const config = ${JSON.stringify({ path: serverRoutes.flatMap((r) => netlifyPaths(r, fragments).flatMap((p) => prefix && p === '/' ? [literal(prefix), `${literal(prefix)}/`] : literal(prefix) + p)), preferStatic: true })}`,
    '',
  ].join('\n'))
}
