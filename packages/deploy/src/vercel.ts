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
  const routes: Route[] = [
    // _headers: on every response, static or not. Each rule takes its path's slash form too (parseHeaders), as the
    // slash rewrite below comes after.
    ...readHeaders().map((rule) => ({ src: rule.regex.source, headers: Object.fromEntries(rule.headers), continue: true })),
    // _redirects (`from to status`).
    ...(existsSync(resolve(client, '_redirects')) ? readFileSync(resolve(client, '_redirects'), 'utf8').split('\n') : [])
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts.length >= 2 && parts[0]!.startsWith('/'))
      .map(([from, to, status]) => ({ src: `^${escape(from!.replace(/\/$/, '') || '/')}/?$`, status: Number(status ?? 301), headers: { Location: to } })),
    // One URL per page (SEO): the slash form is a 308 (a write keeps its method and body) to the path without, as the
    // canonical, the sitemap and links write it. The base's root keeps its slash: rewritten to its page.
    // ponytail: Vercel keeps the query on a redirect route; a path outside the base is left to the 404.
    ...(prefix ? [{ src: `^${escape(prefix)}/$`, dest: prefix, continue: true }] : []),
    // Each segment non-empty, no backslash: //evil.example/ would redirect to //evil.example, another host.
    { src: `^${escape(prefix)}((?:/[^/\\\\]+)+)/$`, status: 308, headers: { Location: `${prefix}$1` } },
    { handle: 'filesystem' },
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
