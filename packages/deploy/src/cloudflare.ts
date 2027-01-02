// Cloudflare adapter (#604): a worker in dist/client/_worker.js/ (Pages' advanced mode) calling the same fetch handler
// for server routes, and _routes.json so Pages sends only those to it: static files (with _headers, _redirects and
// 404.html, which Pages reads itself) are served first. .assetsignore keeps the worker out of a Worker's static
// assets, so the same folder deploys as a Worker too. The server build is bundled (the plugin sets ssr.noExternal).
// @see https://developers.cloudflare.com/pages/functions/advanced-mode/
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AdapterRoute, ClarusPlugin } from 'clarusjs/plugin'

/** @stability stable @see https://clarusjs.com/guide/deploy#cloudflare */
export type CloudflareOptions = {
  /**
   * A module of the app's (a path from the project root) whose exports join the generated worker's (#2162): its
   * default export's handlers beside the adapter's `fetch` (`scheduled()`, `queue()`), and its other exports, such as
   * Durable Object classes. Built with the server, so it imports the app's own modules. They run on a Worker deploy
   * (Pages runs a worker's `fetch` only). It exports no `fetch`: the adapter's answers the site. Its default export is
   * an object, not a class, and its handlers are in it, not exported by name: the build refuses either.
   * @example
   * cloudflare({ worker: 'src/worker.ts' })
   */
  worker?: string
}

// The worker module's entry: dist/server/cloudflare-worker.mjs, beside the page server
const OWN = 'cloudflare-worker'

/**
 * Deploy to Cloudflare: `plugins: [clarusjs(), cloudflare()]`. A worker in dist/client/_worker.js/ and _routes.json
 * (Pages, or a Worker with static assets), with every dependency bundled into it.
 * @stability stable
 */
export default function cloudflare(options: CloudflareOptions = {}): ClarusPlugin {
  const own = options.worker
  if (own !== undefined && (typeof own !== 'string' || !own)) throw new Error('@clarusjs/deploy/cloudflare: worker: a module, a path from the project root (src/worker.ts)')
  return {
    name: '@clarusjs/deploy/cloudflare',
    // The Workers runtime's own modules (cloudflare:workers, cloudflare:email…): there at run time, never bundled
    resolveId: (id) => (id.startsWith('cloudflare:') ? { id, external: true } : null),
    clarusjs: {
      setup(ctx) {
        if (own) ctx.extend({ entries: { [OWN]: own } })
        ctx.adapter({
          id: '@clarusjs/deploy/cloudflare',
          ssrNoExternal: true,
          // Host files the package step writes in dist/client: Cloudflare reads them; visitors don't get them
          // (.assetsignore keeps the worker out of the assets). _redirects gains the fragment rules.
          hostFiles: ['_worker.js/', '_routes.json', '.assetsignore', '_redirects'],
          pages: (build) => build.writeFlatPages(),
          package: (build) => writeCloudflareWorker(build.client, build.server.dir, build.serverRoutes, build.base, build.fragments, build.root, build.headersCode(), own),
        })
      },
    },
  }
}

const WORKER = '_worker.js'

/** @internal '/account/[id]' → ['/account/*']; '/api/hello' → ['/api/hello', '/api/hello/'] (Pages routes: * only). */
export function cloudflareRoutes(route: AdapterRoute, prefix: string, fragments = false): string[] {
  const segments = route.segments.map((seg) => seg.text)
  const at = route.segments.findIndex((seg) => seg.param)
  // ponytail: a [param] becomes * for everything after it (Pages has no one-segment wildcard); the handler 404s the
  // rest. Pages allows 100 include rules: a site with more server routes should group them under a folder.
  // A [[...rest]] answers its folder too (/docs/* doesn't match /docs).
  const folder = segments.slice(0, at).join('/')
  if (at !== -1) return [...(route.segments[at]!.param!.rest === 2 && folder ? [`${prefix}${folder}`] : []), `${prefix}${folder}/*`]
  const path = route.path === '/' ? '' : route.path
  return [...(path ? [`${prefix}${path}`] : []), `${prefix}${path}/`, ...(fragments ? [`${prefix}${path}/index.frag.html`] : [])]
}

// Cloudflare's static assets answer /x/name.html with a 307 to /x/name (Pages always; Workers by default, html_handling
// 'auto-trailing-slash'), and a fragment request doesn't follow it (redirect: 'manual', #1543): every fragment
// navigation would become a full load. A 200 rule in _redirects serves the file instead: after the site's exact
// redirects (Cloudflare counts every rule after the first wildcard against its 100 dynamic ones), before its other
// rules, so a catch-all can't answer for it.
// ponytail: html_handling 'force-trailing-slash' redirects fragments with or without the rules; 'none' (read from the
// project's wrangler config) serves them as they are, and the rewrite's target wouldn't exist, so no rules then.
const FRAGMENT_RULES = ['/index.frag.html /index.frag 200', '/*/index.frag.html /:splat/index.frag 200']
function serveFragments(client: string, root?: string): void {
  const config = root && ['wrangler.json', 'wrangler.jsonc', 'wrangler.toml'].map((f) => resolve(root, f)).find(existsSync)
  // Comments out first (JSONC's // and /* */, TOML's #), so a commented-out setting isn't read as one.
  // ponytail: a // or # after a space inside a string value is taken for a comment; a real parser if that matters.
  const text = config && readFileSync(config, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)(\/\/|#).*$/gm, '$1')
  if (text && /html_handling["']?\s*[:=]\s*["']none["']/.test(text)) return
  const file = resolve(client, '_redirects')
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((l) => !FRAGMENT_RULES.includes(l.trim())) : []
  const exact = (l: string) => /^\s*\/\S*/.test(l) && !/[*:]/.test(l.trim().split(/\s+/)[0]!)
  writeFileSync(file, [...lines.filter(exact), ...FRAGMENT_RULES, ...lines.filter((l) => !exact(l))].join('\n').replace(/\n*$/, '\n'))
}

/** @internal */
const HANDLERS = ['scheduled', 'queue', 'fetch', 'email', 'tail', 'trace']
const classMessage = (own: string) => `@clarusjs/deploy/cloudflare: ${own}'s default export is a class: the generated worker copies an object's handlers (scheduled(), queue()) beside its fetch. Export an object: export default { async scheduled() {} }`
// #2223: what the generated worker can't take from the app's module, read from its source at build: a class default
// export ({ ...own.default } copies no methods) and handlers exported by name (the runtime calls the default's)
function ownShape(own: string, root: string): void {
  const file = resolve(root, own)
  if (!existsSync(file)) return
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  if (/\bexport\s+default\s+(abstract\s+)?class\b/.test(code)) throw new Error(classMessage(own))
  for (const name of HANDLERS) {
    if (new RegExp(`\\bexport\\s+(async\\s+)?function\\s*\\*?\\s*${name}\\b|\\bexport\\s+(const|let|var)\\s+${name}\\b`).test(code)) {
      throw new Error(`@clarusjs/deploy/cloudflare: ${own} exports ${name}() by name: the runtime calls the default export's. Move it into export default { ${name}() {} }`)
    }
  }
}

export function writeCloudflareWorker(client: string, server: string, serverRoutes: AdapterRoute[], base: string, fragments = false, root?: string, headers = '', own?: string): void {
  const worker = resolve(client, WORKER)
  const routesFile = resolve(client, '_routes.json')
  rmSync(worker, { recursive: true, force: true })
  rmSync(routesFile, { force: true })
  rmSync(resolve(client, '.assetsignore'), { force: true })
  const prefix = base.replace(/\/$/, '')
  if (fragments) serveFragments(client, root)
  // No server routes: static files only, which Pages serves itself, unless they sit under a base (the worker maps it).
  if (!serverRoutes.length && !prefix && !own) return
  if (own && root) ownShape(own, root)
  // ponytail: Pages sends every path to the worker then (page views too, served from ASSETS by it), as _routes.json
  // can't name "what no file answers"; up to 100 exclude rules could list the static pages. A Worker with static
  // assets serves files first anyway.
  const notFound = serverRoutes.some((r) => r.path === '/404')
  cpSync(server, resolve(worker, 'server'), { recursive: true })
  writeFileSync(resolve(worker, 'index.js'), [
    "// Generated by clarusjs: server routes on Cloudflare (Pages' _worker.js, or a Worker with static assets).",
    "import handler from './server/index.mjs'",
    // The app's worker module (#2162): its Durable Object classes and other exports as they are, its handlers beside fetch
    ...(own ? [
      `import * as own from './server/${OWN}.mjs'`,
      `export * from './server/${OWN}.mjs'`,
      // the shapes the scan at build refuses (#2223), for a module it can't read (a re-export)
      `if (typeof own.default === 'function') throw new Error(${JSON.stringify(classMessage(own))})`,
      `for (const name of ['scheduled', 'queue', 'fetch', 'email', 'tail', 'trace']) if (typeof own[name] === 'function') throw new Error(${JSON.stringify(`@clarusjs/deploy/cloudflare: ${own} exports `)} + name + ${JSON.stringify("() by name: the runtime calls the default export's. Move it into export default { ")} + name + '() {} }')`,
      `if (own.default?.fetch) throw new Error(${JSON.stringify(`@clarusjs/deploy/cloudflare: ${own} exports a fetch(): the adapter's answers the site (its server routes and files); take it out, and keep scheduled(), queue() and the rest`)})`,
    ] : []),
    `const base = ${JSON.stringify(prefix)}`,
    `const notFound = ${notFound}`,
    // Pages applies _headers to static files only: the worker applies them to what it answers.
    headers,
    // A static file, under the base: the assets' redirects (a page without its trailing slash) are root-relative, so
    // they get the base back, and a missing file gets the site's 404.html rather than an empty 404 (#917).
    'async function files(env, url, request) {',
    '  let response = await env.ASSETS.fetch(new Request(url, request))',
    "  const to = response.headers.get('location')",
    "  // Only the assets' own trailing-slash redirect of this path: a _redirects rule's target is written as it goes (#917 review).",
    "  const at = to && new URL(to, url).pathname",
    "  if (base && to?.startsWith('/') && !to.startsWith('//') && (at === url.pathname + '/' || at + '/' === url.pathname)) {",
    '    response = new Response(response.body, response)',
    "    response.headers.set('location', base + to)",
    '  }',
    '  if (response.status === 404) {',
    "    const page = await env.ASSETS.fetch(new Request(new URL('/404.html', url)))",
    '    if (page.ok) response = new Response(page.body, { status: 404, headers: page.headers })',
    '  }',
    '  return response',
    '}',
    `export default {${own ? ' ...own.default,' : ''}`,
    '  async fetch(request, env, ctx) {',
    '    const url = new URL(request.url)',
    "    // One path: runs of / collapsed, and a 400 for what decoding would turn into another path (dot segments, \\).",
    "    const path = url.pathname.replace(/\\/{2,}/g, '/')",
    '    let decoded',
    "    try { decoded = decodeURIComponent(path) } catch { return new Response('Bad Request: malformed URL', { status: 400 }) }",
    "    if (/\\\\|(^|\\/)\\.\\.?(\\/|$)/.test(decoded)) return new Response('Bad Request: malformed URL', { status: 400 })",
    "    const inBase = !base ? path : path === base ? '/' : path.startsWith(base + '/') ? path.slice(base.length) : undefined",
    '    if (inBase === undefined) return env.ASSETS.fetch(request)',
    '    url.pathname = inBase',
    '    // Not a server route: a static file, which sits at the folder\'s root, so without the base (a Worker without',
    '    // run_worker_first, a site under a base, or more server routes than _routes.json can list).',
    "    // _headers applied here by the path asked: Cloudflare would match them (written with the base) against the path",
    "    // without it, and may not apply them to what a worker returns. Only headers the file lacks are added.",
    '    if (!handler.isServerPath(inBase)) {',
    '      const file = await files(env, url, request)',
    "      // A server-rendered 404 page (#1821): what no file answers, the handler renders",
    '      if (file.status !== 404 || !notFound) return withHeaders(file, path)',
    "      // The 404 page itself, matching no route: a static route's entries() and load() never run at request time",
    "      return withHeaders(await handler.fetch(new Request(url, request), { env, ctx, [Symbol.for('clarusjs.not-found')]: true }), path)",
    '    }',
    '    const response = await handler.fetch(new Request(url, request), { env, ctx })',
    '    return withHeaders(response, path)',
    '  },',
    '}',
    '',
  ].join('\n'))
  writeFileSync(resolve(client, '.assetsignore'), `${WORKER}\n_routes.json\n`)
  // Only the worker module's handlers (no server route, no base): nothing for Pages to route, which needs one rule
  if (!serverRoutes.length && !prefix) return
  // Pages serves the folder at the site's root: under a base, the worker takes the base's requests and serves its
  // static files from the root. Pages allows 100 rules of 100 characters at most: past that, it takes every request.
  // A server-rendered 404 page: every path reaches the worker, so the hashed assets (most requests) are excluded.
  const listed = serverRoutes.flatMap((r) => cloudflareRoutes(r, prefix, fragments))
  const wanted = prefix ? [prefix, `${prefix}/*`] : notFound ? ['/*'] : listed
  // Checked on the final list: a long base makes a long rule too.
  const include = wanted.length > 100 || wanted.some((r) => r.length > 100) ? ['/*'] : wanted
  // Pages puts exclude before include: a server route under /assets keeps /assets reaching the worker (#1836 review)
  const exclude = notFound && !prefix && existsSync(resolve(client, 'assets')) && !serverRoutes.some((r) => /^\/assets(\/|$)/.test(r.path)) ? ['/assets/*'] : []
  writeFileSync(routesFile, JSON.stringify({ version: 1, include, exclude }))
}
