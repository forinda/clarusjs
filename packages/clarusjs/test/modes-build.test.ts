// #29: a build with server routes: static routes are files, server routes render per request from dist/server.
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { request } from 'node:http'
import { posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder, preview } from 'vite'
import { acceptsEncoding } from '../src/vite/node.ts'
import { beforeAll, expect, test } from 'vitest'
import { unscoped } from './helpers.ts'

const root = resolve(import.meta.dirname, 'fixtures/site-modes')
beforeAll(async () => {
  rmSync(resolve(root, 'dist'), { recursive: true, force: true })
  await (await createBuilder({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent' })).buildApp()
}, 120_000)

test('static routes are prerendered; server routes are not', () => {
  expect(existsSync(resolve(root, 'dist/client/index.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/client/account'))).toBe(false)
})

test('the built handler renders a server route per request, with load() reading the request', async () => {
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  const res = await handler.fetch(new Request('http://x/account/7', { headers: { 'user-agent': 'probe/1' } }))
  expect(res.status).toBe(200)
  const html = await res.text()
  expect(unscoped(html)).toContain('<h1>Account 7</h1>')
  expect(unscoped(html)).toContain('<p>probe/1</p>')
})

test('the manifest records each route\'s mode', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(manifest.routes['/'].mode).toBe('static')
  expect(manifest.routes['/account/[id]']).toEqual({ mode: 'server', html: null, loader: 'request', cookies: true, islands: [], mayShip: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [] })
})

// #1545: a guarded client route's shell is a file; its data isn't, and the built handler answers it per request.
test('a guarded client route: shell written, data answered per request, marked in the manifest and for the host', async () => {
  expect(existsSync(resolve(root, 'dist/client/app/vault/index.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/client/app/vault/__data.json'))).toBe(false)
  expect(existsSync(resolve(root, 'dist/client/app/one/__data.json'))).toBe(true) // unguarded: a file as before
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect((await handler.fetch(new Request('http://x/app/vault/__data.json'))).status).toBe(303)
  const res = await handler.fetch(new Request('http://x/app/vault/__data.json', { headers: { cookie: 'user=ada' } }))
  expect([await res.json(), res.headers.get('cache-control')]).toEqual([[expect.any(String), { who: 'ada' }], 'private, no-store'])
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(manifest.routes['/app/vault']).toMatchObject({ mode: 'client', guards: ['src/pages/app/vault/+guard.ts'] })
  expect(manifest.routes['/app/vault/__data.json']).toMatchObject({ mode: 'server', loader: 'request', cookies: true })
})

test('vite preview serves server routes through the built handler', async () => {
  const server = await preview({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', preview: { port: 0 } })
  try {
    const { port } = server.httpServer.address() as { port: number }
    const res = await fetch(`http://localhost:${port}/account/9`, { headers: { 'user-agent': 'preview/1' } })
    expect(res.status).toBe(200)
    expect(unscoped(await res.text())).toContain('<p>preview/1</p>')
    expect(unscoped(await (await fetch(`http://localhost:${port}/`)).text())).toContain('<h1>Home</h1>')
    expect((await fetch(`http://localhost:${port}/nope`)).status).toBe(404)
    // A static dynamic route only has the pages its entries() listed, as on a static host.
    expect(unscoped(await (await fetch(`http://localhost:${port}/blog/hello`)).text())).toContain('<h1>Post hello</h1>')
    expect((await fetch(`http://localhost:${port}/blog/other`)).status).toBe(404)
    expect((await fetch(`http://localhost:${port}/account/%E0%A4%A`)).status).toBe(400) // malformed escape: a 400, not a crash (#55)
    const missing = await fetch(`http://localhost:${port}/api/hello?missing`) // an endpoint's own 404 (#872)
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ error: 'no such greeting' })
  } finally {
    await server.close()
  }
})

test('#33: client routes are prerendered as shells, with their data files and render modules', async () => {
  const shell = readFileSync(resolve(root, 'dist/client/app/one/index.html'), 'utf8')
  expect(unscoped(shell)).not.toContain('<h1>')
  const table = JSON.parse(/<script type="application\/json" id="cl-routes"[^>]*>(.*?)<\/script>/.exec(shell)![1]!) as { p: string; r: string }[]
  expect(table.map((t) => t.p)).toEqual(['/app/vault', '/app', '/app/[id]'])
  const router = /<script type="module" src="([^"]+)"><\/script><\/head>/.exec(shell)![1]!
  expect(existsSync(resolve(root, 'dist/client', router.slice(1)))).toBe(true)
  // The render module renders the page in the browser from the data file.
  const { parse } = await import('../src/runtime/serialize.ts')
  // [build id, props] (#1043): the router compares the id with its shell's, so data from a later deploy loads the page.
  const [build, props] = parse(readFileSync(resolve(root, 'dist/client/app/one/__data.json'), 'utf8')) as [string, object]
  expect(props).toEqual({ id: 'one', label: 'Item one' })
  expect(build).toMatch(/^[\w-]{12}$/)
  expect(shell).toContain(`data-build="${build}"`)
  const mod = await import(pathToFileURL(resolve(root, 'dist/client', table[2]!.r.slice(1))).href)
  expect(unscoped(mod.render(props))).toContain('<h1>Item one</h1>')
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/app/__data.json'), 'utf8'))).toEqual([build, {}])
})

test('#33: the manifest marks client routes and leaves data files out', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(Object.keys(manifest.routes).filter((r) => r.includes('__data'))).toEqual(['/app/vault/__data.json']) // a guarded one's: a server route (#1545)
  expect(manifest.routes['/app/one']).toMatchObject({ mode: 'client', html: 'app/one/index.html', loader: 'build' })
  expect(manifest.routes['/app/one'].js.files.some((f: string) => f.includes('render/'))).toBe(true)
})

// 1,912 B (was 1,904; batch 16 review, approved by the maintainer, 2026-12-11): offline, a failed Back that took over
// from a Back still loading goes back to the page shown, not to the entry that never rendered: 1,900 B before, 1,907 B
// after.
// 1,904 B (was 1,840; batch 16, approved by the maintainer, 2026-12-11): offline, a failed Back or Forward traverses back to
// the entry still shown, so the URL and the page agree (#1054): 1,836 B before, 1,896 B after.
// 1,840 B (was 1,760): the new page's islands that attach right away start loading as soon as its HTML is rendered,
// before the swap, instead of once it is in: 1,755 B before, 1,840 B after (approved by the maintainer).
// 1,760 B (was 1,740): the navigation's scroll (top, #hash, Back's position) right after the swap instead of once the
// new page's islands have loaded, which on a first visit showed the page at the old position: 1,730 B before, 1,755 B
// after (approved by the maintainer).
// 1,740 B (was 1,670): a client navigation moves the page's <cl-head> tags into <head> in place of the same keyed tags,
// with the page's viewport folded into that (#1074): 1,666 B before, 1,730 B after (approved by the maintainer).
// 1,670 B (was 1,638): keeping scroll instant past a client route's <html> swap and putting back the next page's own
// scroll-behavior (#1017 review) takes it from 1,638 B to 1,662 B.
// 1.6 KB: a swap runs only real scripts from the new page's head, not data (JSON-LD, JSON), and keeps a module a module
// (~49 B: an allowlist of script types fails closed; a shorter json-only filter still came out over 1.5 KB).
// 1.5 KB: keeping the scroll position when asked (navigate(…, { scroll: false }), setSearch() by default) adds ~45 B;
// main left ~5 B. 1.45 KB: review fixes on #186 (cleanup when a navigation is cancelled, failures reported before the fallback load,
// islands attached before afterSwap). 1.4 KB until then: a client route that fails its first render shows the site's
// 404 or 500 page (#196). 1.35 KB before, for
// aborting a navigation (#193); 1.2 KB for the transitions of #182; 1.1 KB before; 1 KB before #167.
// 2,000 B (was 1,984): async beforeNavigate (#1544): the navigator waits for a guarding step before it fetches,
// 2,016 B (was 2,000): on a first load, a guarded client route's data redirect goes to its target (#1545): 1,986 B before,
// 2,008 B after, approved by the maintainer, 2026-12-16.
// 1,976 → 1,986 B, approved by the maintainer, 2026-12-15 (cap 2,000 B).
test('size budget: the client router stays within 2,975 B gzip', async () => {
  const { gzipSync } = await import('node:zlib')
  const shell = readFileSync(resolve(root, 'dist/client/app/index.html'), 'utf8')
  const router = /<script type="module" src="([^"]+)"><\/script><\/head>/.exec(shell)![1]!
  const size = gzipSync(readFileSync(resolve(root, 'dist/client', router.slice(1))), { level: 9 }).length
  expect(size, `${size} B gzip`).toBeLessThanOrEqual(2975) // 2,975 (was 2,963), batch 104 (the second audit sweep's Vite, server, deploy and devtools fixes, #1992–#2060), approved by the maintainer, 2026-12-30: measures 2,975 B (#1992: a route's data fetched on the page's own origin). Before: 2,963 (was 2,956), batch 99 review fixes (#1982), approved by the maintainer, 2026-12-29. Before: 2,956 (was 2,861), batch 99 (#1946: Back within the page shown stays on it), approved by the maintainer, 2026-12-29: measures 2,956 B. Before: 2,861 (was 2,624), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 2,861 B. Before: 2,624 (was 2,592), batch 95 (#1043: a client route's data from another deploy loads the page normally), approved by the maintainer, 2026-12-28: measures 2,617
})

test('review: an island with a bracketed file name inside a client page points at its real chunk', async () => {
  const shell = readFileSync(resolve(root, 'dist/client/app/index.html'), 'utf8')
  const table = JSON.parse(/<script type="application\/json" id="cl-routes"[^>]*>(.*?)<\/script>/.exec(shell)![1]!) as { p: string; r: string }[]
  const mod = await import(pathToFileURL(resolve(root, 'dist/client', table.find((t) => t.p === '/app')!.r.slice(1))).href)
  const src = /<cl-island c="\[tag\]" src="([^"]+)"/.exec(mod.render({}))![1]!
  expect(src).not.toContain('__CLARUS_CHUNK__')
  expect(existsSync(resolve(root, 'dist/client', src.slice(1)))).toBe(true)
})

test('review: client routes under a base list their browser paths', async () => {
  const { cpSync, mkdirSync, mkdtempSync, symlinkSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { default: clarusjs } = await import('../src/vite/plugin.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-client-base-'))
  cpSync(resolve(root, 'src'), resolve(dir, 'src'), { recursive: true })
  mkdirSync(resolve(dir, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(dir, 'node_modules/clarusjs'), 'junction')
  const config = { root: dir, configFile: false as const, base: '/docs/', logLevel: 'silent' as const, plugins: [clarusjs({ routes: { '/account/*': 'server', '/app/*': 'client' } })] }
  await (await createBuilder(config)).buildApp()
  const shell = readFileSync(resolve(dir, 'dist/client/app/one/index.html'), 'utf8')
  const table = JSON.parse(/id="cl-routes"[^>]*>(.*?)<\/script>/.exec(shell)![1]!) as { p: string; r: string }[]
  expect(table.map((t) => t.p)).toEqual(['/docs/app/vault', '/docs/app', '/docs/app/[id]'])
  expect(table.every((t) => t.r.startsWith('/docs/assets/'))).toBe(true)
  expect(existsSync(resolve(dir, 'dist/client/app/one/__data.json'))).toBe(true)
}, 120_000)

test('#35: with fragments on, static pages get index.frag.html; the manifest leaves fragments out', async () => {
  expect(unscoped(readFileSync(resolve(root, 'dist/client/index.frag.html'), 'utf8')).replace(/<meta name="cl-build" content="[\w-]+">/, '')).toBe('<title>clarusjs</title><html lang="en"><body><h1>Home</h1></body>') // #904: the page's lang travels with it
  expect(unscoped(readFileSync(resolve(root, 'dist/client/blog/hello/index.frag.html'), 'utf8'))).toContain('<h1>Post hello</h1>')
  expect(existsSync(resolve(root, 'dist/client/app/one/index.frag.html'))).toBe(false) // client routes render in the browser
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(Object.keys(manifest.routes).filter((r) => r.includes('frag'))).toEqual([])
  // A server route's fragment comes from the handler.
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect(unscoped(await (await handler.fetch(new Request('http://x/account/7/index.frag.html'))).text())).toContain('<h1>Account 7</h1>')
})

test('#179: the router and the fragment navigator each carry the navigation guard, never a shared chunk', async () => {
  const { readdirSync } = await import('node:fs')
  const assets = readdirSync(resolve(root, 'dist/client/assets')).filter((f) => f.endsWith('.js'))
  expect(assets.filter((f) => f.startsWith('navigate'))).toEqual([]) // a page loads one of them: a shared chunk is only a cost
  for (const name of ['cl-router', 'cl-nav']) {
    const code = readFileSync(resolve(root, 'dist/client/assets', assets.find((f) => f.startsWith(name))!), 'utf8')
    expect(code, name).toContain('canIntercept')
  }
})

test('#180: clarusjs/navigation ships only with islands that import it', async () => {
  const { readdirSync } = await import('node:fs')
  const dir = resolve(root, 'dist/client/assets')
  const js = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(dir, f), 'utf8'))
  // navigatesuccess: afterNavigate()'s, in clarusjs/navigation only (the navigators listen for currententrychange too, #1946)
  expect(js.some((code) => code.includes('navigatesuccess'))).toBe(false) // this site never imports it
})

// 1,528 B (was 1,520; batch 16 review, approved by the maintainer, 2026-12-11): the superseded Back fix (see the router's
// budget): 1,519 B before, 1,528 B after.
// 1,520 B (was 1,464; batch 16, approved by the maintainer, 2026-12-11): the failed offline Back or Forward fix (#1054),
// shared with the router: 1,459 B before, 1,514 B after.
// 1,464 B (was 1,376): the new page's islands that attach right away start loading as soon as its fragment is parsed,
// before the swap, instead of once it is in: 1,373 B before, 1,459 B after (approved by the maintainer).
// 1,376 B (was 1,344): instant scroll under scroll-behavior: smooth (#905 item 3) takes it to 1,344 B with no room
// left; a loader with a different hashed name moved it by a byte.
// 1,344 B: refusing a fragment from another deploy (#923: a build id in pages and fragments, compared before the swap)
// takes it from 1,277 B to 1,321 B. 1.25 KB: keeping the scroll position when asked (see the router's budget). 1.2 KB: review fixes on #186 (see the router's budget). 1.15 KB before: aborting a navigation (#193) stops its fragment request and can hold the URL until the page is ready (1 KB
// until then).
// 1,608 B (was 1,584): batch 27, #904 (a swap sets <html lang> and dir): 1,601 B, raise pre-approved by the maintainer, 2026-12-16.
// 1,584 B (was 1,568): async beforeNavigate (#1544), shared with the router: 1,567 → 1,575 B, approved by the
// maintainer, 2026-12-15 (cap 1,584 B).
// TODO(#906): prefetching needs navigation-script bytes this budget doesn't have: raise it, or a smaller design.
test('#36: with fragments on, static pages load the navigation script, which stays within 2,465 B gzip', async () => {
  const { gzipSync } = await import('node:zlib')
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  const nav = /<script type="module" src="(\/assets\/cl-nav-[^"]+)"><\/script>/.exec(html)?.[1]
  expect(nav).toBeDefined()
  expect(gzipSync(readFileSync(resolve(root, 'dist/client', nav!.slice(1))), { level: 9 }).length).toBeLessThanOrEqual(2465) // 2,465 (was 2,382), batch 104 (the second audit sweep's Vite, server, deploy and devtools fixes, #1992–#2060) with its review fixes (#2073), approved by the maintainer, 2026-12-30: measures 2,465 B (#1992: fetched on the page's own origin; #1993: a download or sandboxed answer refused, read by the headers' syntax). Before: 2,382 (was 2,372), batch 99 review fixes (#1982), approved by the maintainer, 2026-12-29. Before: 2,372 (was 2,277), batch 99 (#1946: Back within the page shown stays on it), approved by the maintainer, 2026-12-29: measures 2,372 B. Before: 2,277 (was 2,092), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 2,277 B. Before: 2,092 (was 2,072), batch 85 (#1872 review: a body swap keeps no part with a script or an island; a stylesheet's view-transition-name stays), approved by the maintainer, 2026-12-27: measures 2,087 B. 2,072 (was 2,016), batch 85 (#903: a body swap keeps the top-level parts the new page has unchanged), approved by the maintainer, 2026-12-27: measures 2,067 B. 2,016 (was 1,960), batch 78b (#1857 review): a superseded swap hands over none of its page data (island modules downloaded by modulepreload links during the hooks, run once the swap is current), approved by the maintainer, 2026-12-26: measures 2,009 B. Before: 1,960 (was 1,952), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 1,954 B, handing a fragment's page data to the loader before its modules load. Before: 1,952 (was 1,920), batch 60 review: a swap turns off the component stylesheet (cl-styles-*) of the page it leaves (#824), approved by the maintainer, 2026-12-24; measures 1,948 B. 1,920 (was 1,856), batch 60: #849 P8 a swap puts the new page's description, canonical and og:* tags in the head, approved by the maintainer, 2026-12-24; measures 1,915 B. 1,856 (was 1,848), batch 46: #868·5 a superseded swap removes its stylesheets, approved by the maintainer, 2026-12-22; measures 1,852 B. 1,848 was 1,824: #1711 review, second round (approved by the maintainer, 2026-12-19), refused props kept for the retry, the scripts.ts fixes: 1,831 B. Was 1,784: #1711 review (approved by the maintainer, 2026-12-19), kept islands pair by component, the file-link check is the navigator's (a client route's dotted param isn't a file): 1,810 B. Was 1,688: batch 41 (approved by the maintainer, 2026-12-19), the link opt-out (#904·5) and kept islands' props (#903·2): 1,756 B. Was 1,656: batch 40, #904·8 hardening (no <noscript> scripts; on a nonced page, only scripts with its nonce), approved by the maintainer, 2026-12-19; measures 1,679 B. Was 1,608: batch 40, #904·8 (a swap runs the region's inline scripts), approved, 2026-12-19; measured 1,646 B. Was 1,584 before #904, 1,568 before #1544; 1,528: batch 22 (stability), approved by the maintainer, 2026-12-15; lowered from 1,592 to the measured 1,563 B
})

// #906 proposal 1: a fragment lists what its islands import, so the navigator fetches the whole graph at once instead of
// one level per round trip (its preload() imports each island's chunk; a chunk's imports are only found once it loads).
test('#906: a fragment with islands lists their chunks\' imports as modulepreload links, after its build id', () => {
  const frag = readFileSync(resolve(root, 'dist/client/tally/index.frag.html'), 'utf8')
  const src = /<cl-island [^>]*src="\/([^"]+)"/.exec(frag)![1]!
  const links = [...frag.matchAll(/<link rel="modulepreload" href="\/([^"]+)">/g)].map((m) => m[1]!)
  // every chunk the island's chunk imports, and theirs (the route's JavaScript in the manifest), once each, not itself
  const imports = (f: string) => [...readFileSync(resolve(root, 'dist/client', f), 'utf8').matchAll(/(?:^|[;\n])\s*import\s*(?:[^'"]*?from\s*)?["']([^"']+)["']/g)].map((m) => posix.join(posix.dirname(f), m[1]!))
  for (const d of imports(src)) expect(links).toContain(d)
  for (const l of links) for (const d of imports(l)) expect(links).toContain(d)
  expect(links.length).toBeGreaterThan(0)
  expect(new Set(links).size).toBe(links.length)
  expect(links).not.toContain(src)
  const files = (JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8')) as { routes: Record<string, { js: { files: string[] } }> }).routes['/tally']!.js.files
  for (const l of links) expect(files).toContain(l)
  expect(frag.indexOf('rel="modulepreload"')).toBeGreaterThan(frag.indexOf('name="cl-build"'))
})

// #834 P2: a page's islands are found by the loader at run time (import() of a URL in the HTML), so the browser can't
// see them while it parses: without links, each level (navigation script, loader, runtime, island, its imports) waits
// for the one above. The page lists them all in its head, so they download together.
test('#834 P2: a page lists, in its head, the loader, its islands that attach at once and everything they import', () => {
  const html = readFileSync(resolve(root, 'dist/client/tally/index.html'), 'utf8')
  const head = html.slice(0, html.indexOf('</head>'))
  const src = /<cl-island [^>]*src="\/([^"]+)"/.exec(html)![1]!
  const nav = /<script type="module" src="\/([^"]+)"><\/script>/.exec(html)![1]!
  const links = [...head.matchAll(/<link rel="modulepreload" href="\/([^"]+)">/g)].map((m) => m[1]!)
  const imports = (f: string) => [...readFileSync(resolve(root, 'dist/client', f), 'utf8').matchAll(/(?:^|[;\n])\s*import\s*(?:[^'"]*?from\s*)?["']([^"']+)["']/g)].map((m) => posix.join(posix.dirname(f), m[1]!))
  expect(links).toContain(src) // the island's own chunk: only the loader's import() names it
  expect(links.some((l) => /cl-loader-/.test(l))).toBe(true)
  for (const f of [src, nav, ...links]) for (const d of imports(f)) expect([nav, ...links]).toContain(d)
  expect(new Set(links).size).toBe(links.length)
  expect(links).not.toContain(nav) // the script tag loads it already
  // a page without islands lists only what its navigation script imports
  const plain = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  expect(plain.match(/<cl-island /)).toBeNull()
  expect([...plain.matchAll(/<link rel="modulepreload" href="\/([^"]+)">/g)].map((m) => m[1]!).some((l) => /\/src\/components\//.test(l))).toBe(false)
})

// #906: a server route's fragment, rendered per request, lists the same imports: the built handler has each island
// chunk's imports from the client build.
test('#906: a server route\'s fragment lists its islands\' imports as the prerendered ones do', async () => {
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  const served = await (await handler.fetch(new Request('http://x/account/tally/index.frag.html'))).text()
  const links = (html: string) => [...html.matchAll(/<link rel="modulepreload" href="[^"]+">/g)].map((m) => m[0])
  const built = links(readFileSync(resolve(root, 'dist/client/tally/index.frag.html'), 'utf8'))
  expect(built.length).toBeGreaterThan(0)
  expect(links(served)).toEqual(built)
  expect(served.indexOf('rel="modulepreload"')).toBeGreaterThan(served.indexOf('name="cl-build"'))
  // a server route's full page lists them too, as a prerendered page does (#834 P2)
  expect(await (await handler.fetch(new Request('http://x/account/tally'))).text()).toContain('modulepreload')
})

// #1315: a child imported with ?lazy is its own chunk, import()ed by the island's: never in the island's chunk.
test('#1315: a ?lazy child is a chunk of its own, loaded by import() from its island\'s', async () => {
  const html = readFileSync(resolve(root, 'dist/client/lazy/index.html'), 'utf8')
  const src = /<cl-island c="lazy-pick" src="\/([^"]+)"/.exec(html)![1]!
  const island = readFileSync(resolve(root, 'dist/client', src), 'utf8')
  expect(island).not.toContain('LAZYMARK')
  const { readdirSync } = await import('node:fs')
  const own = (readdirSync(resolve(root, 'dist/client/assets'), { recursive: true }) as string[])
    .filter((f) => f.endsWith('.js') && readFileSync(resolve(root, 'dist/client/assets', f), 'utf8').includes('LAZYMARK'))
  expect(own).toHaveLength(1)
  expect(island).toContain(posix.basename(own[0]!)) // named by the island's chunk, loaded when the branch needs it
  expect(island).toMatch(/import\(/)
  expect(html).not.toContain('wait') // the server renders the branch it picks, never the placeholder
})

test('#307: collapseWhitespace: false keeps template text as written at build', () => {
  const html = readFileSync(resolve(root, 'dist/client/spacing/index.html'), 'utf8')
  expect(html).toContain('<p>\n        Indented    text\n    </p>')
})

test('#98: compress writes .br and .gz next to the text files of dist/client, each the same content', async () => {
  const { brotliDecompressSync, gunzipSync } = await import('node:zlib')
  const { readdirSync } = await import('node:fs')
  const client = resolve(root, 'dist/client')
  const html = readFileSync(resolve(client, 'index.html'))
  expect(gunzipSync(readFileSync(resolve(client, 'index.html.gz'))).equals(html)).toBe(true)
  expect(brotliDecompressSync(readFileSync(resolve(client, 'index.html.br'))).equals(html)).toBe(true)
  const files = readdirSync(client, { recursive: true }) as string[]
  const js = files.find((f) => f.endsWith('.js'))!
  expect(files).toContain(js + '.br')
  // Only text files, and only when compressing makes them smaller; never a compressed file of a compressed file.
  expect(files.some((f) => /\.(br|gz)\.(br|gz)$/.test(f))).toBe(false)
  for (const f of files.filter((f) => /\.(br|gz)$/.test(f))) {
    expect(f).toMatch(/\.(html|js|css|svg|json|xml)\.(br|gz)$/)
    expect(statSync(resolve(client, f)).size).toBeLessThan(statSync(resolve(client, f.replace(/\.(br|gz)$/, ''))).size)
  }
})

test('#421: vite preview sends the precompressed file the browser accepts, as nginx gzip_static would', async () => {
  const { brotliDecompressSync, gunzipSync } = await import('node:zlib')
  const { readdirSync } = await import('node:fs')
  const client = resolve(root, 'dist/client')
  const js = '/' + (readdirSync(client, { recursive: true }) as string[]).find((f) => f.endsWith('.js') && existsSync(resolve(client, f + '.br')))!.replace(/\\/g, '/')
  const server = await preview({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', preview: { port: 0 } })
  try {
    const { port } = server.httpServer.address() as { port: number }
    const get = (path: string, headers: Record<string, string>) => {
      // node:http, not fetch: fetch would decode the body and hide what was sent.
      return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((done, fail) => {
        request({ port, path, headers }, (res) => {
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) }))
        }).on('error', fail).end()
      })
    }
    const page = readFileSync(resolve(client, 'index.html'))
    const br = await get('/', { 'accept-encoding': 'gzip, deflate, br' })
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers['content-type']).toMatch(/^text\/html/)
    expect(br.headers.vary).toMatch(/accept-encoding/i)
    expect(brotliDecompressSync(br.body).equals(page)).toBe(true)
    const gz = await get(js, { 'accept-encoding': 'gzip' })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(gz.headers['content-type']).toMatch(/javascript/)
    expect(gunzipSync(gz.body).equals(readFileSync(resolve(client, js.slice(1))))).toBe(true)
    // Nothing accepted, or a byte range of the file as stored: the original. (Vite's own on-the-fly gzip, which
    // ignores q=0, would answer a gzip request without a copy; acceptsEncoding's q=0 is tested on its own.)
    for (const headers of [{}, { 'accept-encoding': 'br', range: 'bytes=0-9' }] as Record<string, string>[]) {
      const plain = await get(js, headers)
      expect(plain.headers['content-encoding'], JSON.stringify(headers)).toBeUndefined()
    }
  } finally {
    await server.close()
  }
})

test('#93: src/server.ts handle() resolves the session for every load(); Set-Cookie reaches the answer', async () => {
  const { default: app } = await import(pathToFileURL(resolve(root, 'dist/server/index.mjs')).href + '?t=' + Date.now())
  const signedIn = await app.fetch(new Request('https://x.test/account/1', { headers: { cookie: 'session=42' } }))
  expect(unscoped(await signedIn.text())).toContain('<p id="user">user 42</p>')
  expect(signedIn.headers.get('set-cookie')).toBe('last-account=seen; Path=/; HttpOnly; SameSite=Lax; Secure')
  const anonymous = await app.fetch(new Request('https://x.test/account/1'))
  expect(unscoped(await anonymous.text())).toContain('<p id="user">nobody</p>')
})

test('#94: the manifest and clarusjs explain say which server routes read cookies', async () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(manifest.routes['/account/[id]'].cookies).toBe(true)
  const { explain } = await import('../src/cli/explain.ts')
  expect(explain({ root, route: '/account/[id]' }).text).toContain('load() runs on every request, and reads cookies')
})

test('#95: an endpoint is served by the built handler (CSRF-checked) and listed as a server route', async () => {
  const { default: app } = await import(pathToFileURL(resolve(root, 'dist/server/index.mjs')).href + '?e=' + Date.now())
  const get = await app.fetch(new Request('https://x.test/api/hello', { headers: { cookie: 'session=5' } }))
  expect(await get.json()).toEqual({ hello: 'user 5' })
  const post = await app.fetch(new Request('https://x.test/api/hello', { method: 'POST', headers: { origin: 'https://x.test', 'content-type': 'application/json' }, body: '{"a":1}' }))
  expect(post.status).toBe(201)
  expect((await app.fetch(new Request('https://x.test/api/hello', { method: 'POST', headers: { origin: 'https://evil.test' }, body: '{}' }))).status).toBe(403)
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(manifest.routes['/api/hello'].mode).toBe('server')
  expect(existsSync(resolve(root, 'dist/client/api/hello/index.html'))).toBe(false) // not prerendered
})

test('#421: acceptsEncoding reads Accept-Encoding as RFC 9110 says: named or *, never q=0', () => {
  expect(acceptsEncoding('gzip, deflate, br', 'br')).toBe(true)
  expect(acceptsEncoding('gzip', 'br')).toBe(false)
  expect(acceptsEncoding('br;q=0, gzip', 'br')).toBe(false)
  expect(acceptsEncoding('BR; q=0.5', 'br')).toBe(true)
  expect(acceptsEncoding('*', 'gzip')).toBe(true)
  expect(acceptsEncoding('*, gzip;q=0', 'gzip')).toBe(false)
  expect(acceptsEncoding('', 'gzip')).toBe(false)
})

test('#923: a built page and its fragment carry the same build id, a hash of the client entries', () => {
  const id = (file: string) => /<meta name="cl-build" content="([\w-]+)">/.exec(readFileSync(resolve(root, 'dist/client', file), 'utf8'))?.[1]
  expect(id('index.html')).toMatch(/^[\w-]{10,}$/)
  expect(id('index.frag.html')).toBe(id('index.html'))
})
