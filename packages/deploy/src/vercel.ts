// Vercel adapter (#603): the Build Output API (.vercel/output). dist/client becomes static/, server routes run as one
// Node function calling the same fetch handler, and config.json routes carry _headers, _redirects, clean URLs and
// the 404 page. The server build is bundled with its dependencies (the plugin sets ssr.noExternal), so the function
// needs nothing installed.
// @see https://vercel.com/docs/build-output-api/v3
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AdapterRoute, ClarusPlugin, SiteBuild } from 'clarusjs/plugin'

/**
 * Deploy to Vercel: `plugins: [clarusjs(), vercel()]`. Writes the Build Output API (.vercel/output): the static files,
 * one Node function for the server routes (with every dependency bundled into it) and the routes.
 * @stability stable
 */
export default function vercel(): ClarusPlugin {
  return {
    name: '@clarusjs/deploy/vercel',
    clarusjs: {
      setup(ctx) {
        // Package step: it copies dist/client as checked (no precompressed copies) into .vercel/output.
        ctx.adapter({ id: '@clarusjs/deploy/vercel', ssrNoExternal: true, package: writeVercelOutput })
      },
    },
  }
}

const FUNCTION = 'clarusjs-server'
type Route = Record<string, unknown>
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * @internal
 * '/account/[id]' under '/docs' → '^/docs/account/[^/]+/?$' (and its fragment, with fragments on); a catch-all takes
 * one or more segments ([...rest]) or that or none ([[...rest]]).
 */
export function vercelSource(route: AdapterRoute, prefix: string, fragments = false): string {
  const path = route.path === '/' ? '' : route.segments.slice(1).map(({ text, param }) => {
    return param ? ['/[^/]+', '/[^/]+(?:/[^/]+)*', '(?:/[^/]+(?:/[^/]+)*)?'][param.rest] : `/${escape(text)}`
  }).join('')
  return `^${escape(prefix)}${path}/?${fragments ? '(?:index\\.frag\\.html)?' : ''}$`
}

/**
 * @internal
 * _redirects lines (`from to [status][!]`, Netlify's syntax) as Vercel routes (#2054): `:name` takes one segment and a
 * trailing `*` the rest, given to the target as `:name` and `:splat`; a 200 is a rewrite (dest), any other status a
 * redirect (Location) or, 404 and the like, a page answered with that status. A 200 without `!` gives way to a file
 * at its path (after: placed after the files); redirects come before them, forced or not, as they always have.
 * A line with more (query or country conditions) is left out, as on cPanel.
 */
export function redirectRoutes(text: string, page: (path: string) => string | undefined = (p) => p): { route: Route; after: boolean }[] {
  const out: { route: Route; after: boolean }[] = []
  for (const line of text.split('\n')) {
    // A comment is a field that starts with #: a # inside a target (/new#section) is the target's (#2054 review)
    const parts = line.trim().split(/\s+/)
    const comment = parts.findIndex((p) => p.startsWith('#'))
    if (comment !== -1) parts.length = comment
    const [from, to, given = '301'] = parts
    const code = /^(\d{3})(!?)$/.exec(given)
    if (!from?.startsWith('/') || !to || parts.length > 3 || !code) continue
    const names: string[] = []
    const src = from.replace(/\/$/, '').split('/').slice(1).map((seg, i, all) => {
      if (seg === '*' && i === all.length - 1) return names.push('splat'), '(?:/(.*))?'
      if (seg.startsWith(':')) return names.push(seg.slice(1)), '/([^/]+)'
      return `/${escape(seg)}`
    }).join('')
    // :name in the target, longest first (:id before :i), by its capture's number
    const target = to.replace(new RegExp(names.length ? `:(${[...names].sort((a, b) => b.length - a.length).join('|')})` : '(?!)', 'g'), (_, name: string) => `$${names.indexOf(name) + 1}`)
    const status = Number(code[1])
    const route: Route = { src: `^${src || '/'}/?$` }
    if (status === 200) {
      // A rewrite serves a file: a page's at the path Vercel gives it (overrides: /index.html is /); none for a page the
      // function renders, which would see the alias' path (ponytail: those lines are left out; a rewrite through the
      // function, with the target's path passed on, if a site needs one) (#2054 review)
      const dest = /^https?:/.test(target) ? target : page(target)
      if (dest === undefined) continue
      route.dest = dest
    }
    else if (status >= 300 && status < 400) Object.assign(route, { status, headers: { Location: target } })
    else Object.assign(route, { status, dest: target })
    out.push({ route, after: status === 200 && code[2] !== '!' })
  }
  return out
}

function writeVercelOutput({ root, client, server: { dir: server }, serverRoutes, base, fragments, readHeaders }: SiteBuild): void {
  const prefix = base.replace(/\/$/, '')
  const output = resolve(root, '.vercel/output')
  rmSync(output, { recursive: true, force: true })
  // Static files, under the base. Not the host files (they become routes) or precompressed copies (Vercel compresses).
  const hostFiles = new Set(['_headers', '_redirects'])
  // Nor a page's <path>.html copy (for hosts without clean URLs): overrides serve each page at its path, and the copy,
  // answered at /path.html, would miss that path's header rules.
  // (404.html and 500.html at the root are the build's own error pages: a page's copy never replaces a file.)
  // Only the build's copy, the same bytes as its page: a public <path>.html of its own is the site's, and so is a
  // folder named like one (#1857 review).
  const copy = (src: string, page = `${src.slice(0, -5)}/index.html`) => src.endsWith('.html') && !['404.html', '500.html'].includes(src.slice(client.length + 1)) && statSync(src).isFile() && existsSync(page) && readFileSync(src).equals(readFileSync(page))
  cpSync(client, resolve(output, 'static', `.${prefix}`), { recursive: true, filter: (src) => !hostFiles.has(src.slice(client.length + 1)) && !/\.(br|gz)$/.test(src) && !copy(src) })
  // Clean URLs: a page's index.html answers at its path without the slash (the slash form is rewritten to it).
  const overrides: Record<string, { path: string }> = {}
  for (const file of readdirSync(client, { recursive: true }).map(String).map((f) => f.split('\\').join('/'))) {
    if (file !== 'index.html' && !file.endsWith('/index.html')) continue
    overrides[`${prefix.slice(1)}${prefix ? '/' : ''}${file}`] = { path: `${prefix.slice(1)}${prefix && file !== 'index.html' ? '/' : ''}${file.replace(/\/?index\.html$/, '')}` }
  }
  // A rewrite's target: a page file's served path (its override), or none when a server route answers it
  const servedAt = (target: string) => {
    const path = target.split(/[?#]/)[0]!
    if (serverRoutes.some((r) => new RegExp(vercelSource(r, '', fragments)).test(path))) return undefined
    const own = overrides[path.slice(1)]
    return own ? `/${own.path}${target.slice(path.length)}` : target
  }
  const redirects = redirectRoutes(existsSync(resolve(client, '_redirects')) ? readFileSync(resolve(client, '_redirects'), 'utf8') : '', servedAt)
  const routes: Route[] = [
    // _headers: on every response, static or not. Each rule takes its path's slash form too (parseHeaders), as the
    // slash rewrite below comes after.
    ...readHeaders().map((rule) => ({ src: rule.regex.source, headers: Object.fromEntries(rule.headers), continue: true })),
    // _redirects: before the files, as they always were; a 200 rewrite without ! after them (below), so a file wins
    ...redirects.filter((r) => !r.after).map((r) => r.route),
    // One URL per page (SEO): the slash form is a 308 (a write keeps its method and body) to the path without, as the
    // canonical, the sitemap and links write it. The base's root keeps its slash: rewritten to its page.
    // ponytail: Vercel keeps the query on a redirect route; a path outside the base is left to the 404.
    ...(prefix ? [{ src: `^${escape(prefix)}/$`, dest: prefix, continue: true }] : []),
    // Each segment non-empty, no backslash: //evil.example/ would redirect to //evil.example, another host.
    { src: `^${escape(prefix)}((?:/[^/\\\\]+)+)/$`, status: 308, headers: { Location: `${prefix}$1` } },
    { handle: 'filesystem' },
    ...redirects.filter((r) => r.after).map((r) => r.route),
    ...serverRoutes.map((route) => ({ src: vercelSource(route, prefix, fragments), dest: `/${FUNCTION}` })),
    // A server-rendered 404 page: what no file or server route answers goes to the function, which renders it.
    ...(serverRoutes.some((r) => r.path === '/404') ? [{ src: `^${escape(prefix)}(/.*)?$`, dest: `/${FUNCTION}` }] : []),
    ...(existsSync(resolve(client, '404.html')) ? [{ handle: 'error' }, { src: '.*', status: 404, dest: `${prefix}/404.html` }] : []),
  ]
  writeFileSync(resolve(output, 'config.json'), JSON.stringify({ version: 3, routes, overrides }, null, 2))
  if (!serverRoutes.length) return
  const func = resolve(output, `functions/${FUNCTION}.func`)
  cpSync(server, resolve(func, 'server'), { recursive: true })
  writeFileSync(resolve(func, 'index.mjs'), [
    '// Generated by clarusjs: server routes on Vercel. The handler\'s routes are base-free.',
    "import handler from './server/index.mjs'",
    `const base = ${JSON.stringify(prefix)}`,
    'export default {',
    '  fetch(request) {',
    '    const url = new URL(request.url)',
    "    if (base && url.pathname.startsWith(base)) url.pathname = url.pathname.slice(base.length) || '/'",
    "    // Not a server route's path (the 404 catch-all): the 404 page itself, so a static route's entries() never run",
    "    const owned = handler.isServerPath(url.pathname)",
    "    return handler.fetch(base ? new Request(url, request) : request, owned ? undefined : { [Symbol.for('clarusjs.not-found')]: true })",
    '  },',
    '}',
    '',
  ].join('\n'))
  writeFileSync(resolve(func, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', supportsResponseStreaming: true }, null, 2))
  writeFileSync(resolve(func, 'package.json'), JSON.stringify({ type: 'module' }))
}
