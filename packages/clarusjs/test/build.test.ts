// `vite build` on an app using the plugin: client build, server build, then every page prerendered to static HTML.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createBuilder } from 'vite'
import { beforeAll, expect, test, vi } from 'vitest'
import clarusjs from '../src/vite/plugin.ts'
import { routeToFile, writeFlatPages } from '../src/vite/build.ts'
import { unscoped } from './helpers.ts'

const root = resolve(import.meta.dirname, 'fixtures/site')
const client = resolve(root, 'dist/client')

// Built as `vite build` builds for users, with NODE_ENV=production: Vitest sets it to 'test', and Vite then compiles
// import.meta.env.DEV as true, so development-only code (the dev freeze, warnings) would be bundled and measured.
async function production<T>(fn: () => Promise<T>): Promise<T> {
  const was = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try { return await fn() } finally { process.env.NODE_ENV = was }
}

async function build(dir: string) {
  rmSync(resolve(dir, 'dist'), { recursive: true, force: true })
  await production(async () => (await createBuilder({ root: dir, configFile: resolve(dir, 'vite.config.ts'), logLevel: 'silent' })).buildApp())
}

beforeAll(() => build(root), 120_000)

const read = (path: string) => readFileSync(resolve(client, path), 'utf8')

test('writes a static page per route, the server handler and public files', () => {
  expect(existsSync(resolve(client, 'index.html'))).toBe(true)
  expect(existsSync(resolve(client, 'about/team/index.html'))).toBe(true)
  expect(existsSync(resolve(root, 'dist/server/index.mjs'))).toBe(true)
  expect(existsSync(resolve(client, 'site.css'))).toBe(true)
})

test('a page with an island loads the hashed loader, and the island points at its hashed chunk', () => {
  const html = read('index.html')
  const scripts = [...html.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)].map((m) => m[1]!)
  expect(scripts).toHaveLength(1)
  expect(html.match(/<cl-island c="panel"/g)).toHaveLength(1)
  expect(scripts[0]).toMatch(/^\/assets\/.+\.js$/)
  expect(existsSync(resolve(client, scripts[0]!.slice(1)))).toBe(true)
  const src = html.match(/<cl-island c="counter" src="([^"]+)"/)![1]!
  expect(src).toMatch(/^\/assets\/.+\.js$/)
  expect(read(src.slice(1))).toMatch(/attach/)
  expect(unscoped(html)).toContain('<h1>Home</h1>')
  expect(html).toContain('Hello, site!')
})

test('a page without islands has no script at all', () => {
  const html = read('about/team/index.html')
  expect(unscoped(html)).toContain('<h1>Team</h1>')
  expect(unscoped(html)).not.toContain('<script')
})

test('no server code or template source reaches the client assets', () => {
  const files = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  expect(files.length).toBeGreaterThan(0)
  for (const file of files) {
    const js = read(`assets/${file}`)
    expect(js).not.toContain('__cl_escape')
    expect(js).not.toContain('@import')
    expect(js).not.toContain('Hello, ')
  }
})

test('#307: template whitespace is collapsed at build (not in <pre>)', () => {
  const team = read('about/team/index.html')
  expect(team).toMatch(/<section[^>]*id="ws"[^>]*>\n<p>\nIndented text\n<\/p>\n<pre>  kept    as written<\/pre>\n<\/section>/)
})

test('routeToFile maps routes to index.html files', () => {
  expect(routeToFile('/')).toBe('index.html')
  expect(routeToFile('/about/team')).toBe('about/team/index.html')
  // Static hosts look files up by the decoded path: /users/a%20b is served from users/a b/index.html.
  expect(routeToFile('/users/a%20b')).toBe('users/a b/index.html')
  expect(routeToFile('/caf%C3%A9')).toBe('café/index.html')
  expect(routeToFile('/100%')).toBe('100%/index.html') // not an escape: kept as written
})

test('a page that throws while prerendering fails the build, naming the route', async () => {
  // The failing page's file and error (the handler's log), then the route (#196: a failure answers 500).
  await expect(build(resolve(import.meta.dirname, 'fixtures/site-broken'))).rejects.toThrow(/src\/pages\/index\.tscl: render failed: boom[\s\S]*\nprerender \/: status 500/)
}, 120_000)

test('#1525: a page and its loader may log while prerendering: the build succeeds and the logs reach the output', async () => {
  const dir = resolve(import.meta.dirname, 'fixtures/site-logs')
  const out: string[] = []
  const write = (stream: NodeJS.WriteStream) => vi.spyOn(stream, 'write').mockImplementation(((chunk: string | Uint8Array) => { out.push(String(chunk)); return true }) as never)
  const spies = [write(process.stdout), write(process.stderr)]
  try { await build(dir) } finally { for (const s of spies) s.mockRestore() }
  expect(unscoped(readFileSync(resolve(dir, 'dist/client/index.html'), 'utf8'))).toMatch(/<h1[^>]*>Hello (<!--\[0-->)?logs/)
  const text = out.join('')
  expect(text).toContain('kid-effect: rendering logs')
  expect(text).toContain('loader-ran')
  expect(text).toContain('loader-warned')
}, 120_000)

test('#1525: prerender still reports progress and its result while the handler writes to stdout', async () => {
  const { prerender } = await import('../src/vite/build.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-stdout-'))
  const entry = resolve(dir, 'server.mjs')
  writeFileSync(entry, `export default { routes: [], async paths() { console.log('{"not": "the result"}'); return ['/', '/a'] }, async fetch(r) { console.log('rendering', r.url); process.stdout.write('[9, 9, "/x"]\\n'); return new Response('x') } }`)
  const seen: [number, number, string][] = []
  const spy = vi.spyOn(process.stdout, 'write').mockImplementation((() => true) as never)
  try {
    const { routes } = await prerender(entry, resolve(dir, 'out'), resolve(dir, 'm.json'), undefined, (done, total, route) => seen.push([done, total, route]))
    expect(routes).toEqual(['/', '/a'])
  } finally { spy.mockRestore() }
  expect(seen).toEqual([[1, 2, '/'], [2, 2, '/a']])
})

test("#1940: prerender asks at the site's address (site.url), so a load() building absolute URLs from url.origin gets the site's", async () => {
  const { prerender } = await import('../src/vite/build.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-origin-'))
  const entry = resolve(dir, 'server.mjs')
  writeFileSync(entry, `export default { routes: [], site: 'https://example.com/docs/', async paths() { return ['/'] }, async fetch(r) { return new Response(r.url) } }`)
  await prerender(entry, resolve(dir, 'out'), resolve(dir, 'm.json'))
  expect(readFileSync(resolve(dir, 'out/index.html'), 'utf8')).toBe('https://example.com/')
})

// #55
test('the Vite manifest is not published with the site', () => {
  expect(existsSync(resolve(client, '.vite'))).toBe(false)
  expect(existsSync(resolve(root, 'dist/clarusjs-manifest.json'))).toBe(true) // clarusjs's own, outside client/
})

/** GET with the path sent exactly as written (fetch would normalize %2e%2e and the like). */
async function rawGet(port: number, path: string): Promise<{ status: number; body: string }> {
  const { request } = await import('node:http')
  return new Promise((done, fail) => {
    request({ host: 'localhost', port, path }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c)).on('end', () => done({ status: res.statusCode ?? 0, body }))
    }).on('error', fail).end()
  })
}

test("vite preview: a malformed URL is a 400 (no stack); a path can't reach a sibling of the output folder", async () => {
  const { preview } = await import('vite')
  const sibling = resolve(root, 'dist/clientx') // a name that starts with the output folder's
  mkdirSync(sibling, { recursive: true })
  writeFileSync(resolve(sibling, 'index.html'), '<p>outside the site</p>')
  const server = await preview({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', preview: { port: 0 } })
  try {
    const address = server.httpServer.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const bad = await rawGet(port, '/%E0%A4%A')
    expect(bad.status).toBe(400)
    expect(bad.body).not.toMatch(/at .*\.(ts|js):\d+/)
    const escaped = await rawGet(port, '/%2e%2e/clientx/')
    expect(escaped.body).not.toContain('outside the site')
    expect(escaped.status).toBe(404) // not some page of the site the path was mis-sliced into
  } finally {
    await server.close()
    rmSync(sibling, { recursive: true, force: true })
  }
}, 30_000) // starts a preview server: slow on Windows CI

test('vite preview serves the built pages at their routes, with or without a trailing slash', async () => {
  const { preview } = await import('vite')
  const server = await preview({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', preview: { port: 0 } })
  try {
    const address = server.httpServer.address()
    const base = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
    for (const [path, text] of [['/', '<h1>Home</h1>'], ['/about/team', '<h1>Team</h1>'], ['/about/team/', '<h1>Team</h1>']] as const) {
      const res = await fetch(base + path)
      expect(res.status, path).toBe(200)
      expect(res.headers.get('content-type'), path).toContain('text/html')
      expect(unscoped(await res.text()), path).toContain(text)
    }
    expect((await fetch(`${base}/site.css`)).status).toBe(200)
    expect((await fetch(`${base}/missing`)).status).toBe(404)
  } finally {
    await server.close()
  }
}, 30_000) // starts a preview server: slow on Windows CI

test('an island that renders a nested island in the browser points it at the nested chunk\'s real URL', () => {
  const files = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  const panel = files.find((f) => /panel-.+\.js$/.test(f))!
  const counter = files.find((f) => /counter-.+\.js$/.test(f))!
  const code = read(`assets/${panel}`)
  expect(code).toContain(`/assets/${counter.replace(/\\/g, '/')}`)
  expect(code).not.toContain('__CLARUS_CHUNK__')
})

// Size budgets: raising one is a deliberate change (see AGENTS.md), not a side effect.
const KB = 1024
// An entry in the temp folder imports the runtime it leaves out by a path back into the checkout, so a longer checkout
// path measured 6 B more: each such import is written as its src/ path instead
const shortIds = { paths: (id: string) => id.slice(id.lastIndexOf('/src/') + 1) }
const gz = (path: string) => gzipSync(readFileSync(path), { level: 9 }).length

// 5 KB + 896 B (was + 864): batch 14, ownership and P4 with P5 (#1309): 6,008 B.
// 5 KB + 864 B (was + 848): batch 14 (one raise for the batch, approved with test/budgets-batch-14): a state's set of
// readers made on first read (#1301 P4), 5,966 B to 5,980 B.
// 5 KB + 912 B (was + 848): batch 14 (one raise for the batch, approved with test/budgets-batch-14): {{ }} shows an
// object or array as JSON, as Vue does (display.ts: 51 B for JSON, 67 B more for Vue's Map(n) and Set(n) labels), 5,908 B
// to 6,026 B.
// 5 KB + 848 B (was + 656): batch 12 (approved by the maintainer, 2026-12-10): one raise for the held runtime fixes (focus kept when @for moves a row, #844-1; events and model writes a child sends before its parent attaches replayed, #833-5; spread value/checked set as properties and case-changed keys, #830 P6/P7; a located error for a runaway effect and effect errors to reportError, #885) and a child component kept in place across island updates (#844-3), about 185 B together. Main is at 5,758 B.
// 5 KB + 656 B (was + 288): region() (a child component inside an island re-rendered when its props change: the fixture's panel now renders a <badge> with a slot and a prop reading its state) was tree-shaken out of the fixture, so it grew unmeasured (#1115). Measuring code that already ships, not new code; approved by the maintainer. 5,400 B to 5,758 B.
// 5 KB + 288 B (was + 224): $event.currentTarget reads the handler's element, not the island (#832 item 2): 5,334 B
// to 5,383 B.
// 5 KB + 224 B (was + 192): #1017's review fixes (an @if in an SVG <desc> or <title> stays HTML; a handler in a slot
// placed twice registered on each copy) take it from 5,304 B to 5,322 B.
// 5 KB + 192 B (was + 160): @if and @for inside <svg> in an island parse their HTML as SVG (#831 item 1), 5,280 B
// to 5,312 B.
// 5 KB + 160 B: push-pull signals (lazy derived, effects in a batch of their own) take it from 5,158 B to 5,274 B;
// see docs/decisions.md (Reactivity) for what was measured against it. Before that, 5 KB + 48 B: the runtime was at 5,119 B (1 B of room); an effect not running again from inside its own run (#885
// review: a write to what it read last run recursed until the stack overflowed) took it to 5,128 B, and running once
// more after a run in which what it read changed (the second review: a derived left stale) to 5,158 B.
const runtimeFiles = () => (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js') && !f.startsWith('src'))
// 5 KB + 1040 B (was + 896): batch 14, effect ownership and smaller signal nodes (#1307, #1310) on #1304, #1302 and #1309: 6,146 B.
// 5 KB + 1072 B (was + 1040): batch 14 review (#1311): an effect's and a @for's setup undone when it throws, a model write batched, display() fallbacks: 6,181 B.
// 5 KB + 1104 B (was + 1072): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8): 6,218 B.
// 5 KB + 1120 B (was + 1104): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8), with its #1318 review fixes: 6,236 B.
// 5 KB + 1128 B (was + 1120): batch 17 (approved by the maintainer, 2026-12-11): an @if branch scans for islands only
// when its HTML has one, so a filter with an @if per row isn't a scan of every row per row (#843 P1): 6,236 B before, 6,245 B after.
// 5 KB + 1152 B (was + 1128): #1346 review (approved by the maintainer, 2026-12-12): an @if branch whose island leaves
// still calls the loader, which releases it (the scan fix had skipped that): 6,245 B before, 6,270 B after.
// 5 KB + 1184 B (was + 1152): #1346 review, second round (approved by the maintainer, 2026-12-12): the removed-island
// check goes through Element.prototype (a form's field can shadow querySelector): 6,297 B.
// 5 KB + 1328 B (was + 1280): #1512 review fixes held for bytes (a form field shadowing attribute methods in morph, a throwing cleanup in the sweep, arrival autofocus rules), approved by the maintainer, 2026-12-15: 6,443 B.
// 5 KB + 1280 B (was + 1184): batch 22 (stability), approved by the maintainer, 2026-12-15 (+16 B more once the batch measured 6,395 B); the batch measures 6,395 B.
// 5 KB + 1344 B (was + 1328): batch 27, #1559 (an effect updates the effect whose run made it first, so an @if's branch
// never runs with state its condition excludes), raises pre-approved by the maintainer, 2026-12-16: 6,460 B.
// 5 KB + 1360 B (was + 1344): #1590 review, a parent that throws while pulled leaves its child markable: 6,472 B.
// 5 KB + 1368 B (was + 1360): #1590 second review, the child still takes its own update then (pre-approved): 6,484 B.
// 5 KB + 1376 B (was + 1368): batch 33, #1455 (at attach, a nested island of another component is replaced), approved by the maintainer, 2026-12-17: 6,494 B.
// 5 KB + 1568 B (was + 1392): batch 41 (approved by the maintainer, 2026-12-19): .stop on an event that doesn't bubble (#832·8), .passive (#832·10), reload once on a chunk a deploy removed (#923): 6,649 B.
// 5 KB + 1392 B (was + 1376): #1664 review, a nested island is the same component by its source too, approved by the maintainer, 2026-12-17: 6,509 B.
// 5 KB + 1600 B (was + 1568): #1711 review (approved by the maintainer, 2026-12-19): events keep path order across .passive and ordinary handlers, one waiting
// target listener at most, the loader's reload guards (an island that left, recording stopped, once per URL): 6,710 B.
// 5 KB + 1632 B (was + 1600): #1711 review, second round (approved by the maintainer, 2026-12-19): a .passive handler can't cancel next to ordinary ones, the waiting target
// listener goes after dispatch, no reload for a leaving island: 6,740 B.
// 5 KB + 1736 B (was + 1632): batch 53, #909 item 5 (approved by the maintainer, 2026-12-23): an @if branch holding focus
// that goes moves it to the next focusable element instead of <body>: 6,848 B (main 6,748 B).
// 5 KB + 1760 B (was + 1736): batch 53, #909 item 5 again (approved by the maintainer, 2026-12-23): focus moves in a task
// of its own, and only if nothing took it meanwhile (moved during a keydown, it took the key's click): 6,877 B.
const RUNTIME_BUDGET = 5 * KB + 2504 // 7,624 B (was + 2499), batch 99 (the needs-design fixes, #1904–#1951), approved by the maintainer, 2026-12-29: measures 7,624 B (perPage()'s sent value). Before: + 2499, batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measured 7,619 B. Before: 7,152 B (was + 2024), batch 78b (#1857 review, fourth round), approved by the maintainer, 2026-12-26: measures 7,150 B, a kept island's state read through its own page's table. Before: 7,144 B (was + 1952), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 7,135 B, each island keeping its page's table, a fragment's data before its modules, seeds timed on arrival. Before: 7,072 B (was + 1760): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: measures 7,065 B, the loader reading the page data block (table, sent stores, seeds), the ref tag and keyed stores
const runtimeSize = () => runtimeFiles().reduce((n, f) => n + gz(resolve(client, 'assets', f)), 0)
test('size budget: the browser runtime every island shares stays within 5 KB + 2504 B gzip', () => {
  const files = runtimeFiles()
  const total = runtimeSize()
  expect(total, `runtime: ${files.join(', ')} = ${total} B gzip`).toBeLessThanOrEqual(RUNTIME_BUDGET)
})

test('#885: the browser runtime reports an effect error after the first through reportError (the server only logs it)', () => {
  const code = runtimeFiles().map((f) => read(`assets/${f}`)).join('\n')
  expect(code).toMatch(/reportError/)
})

// 8,848 B (8 KB + 656, was + 624): batch 14, ownership and P4 with P5 (#1309): 8,843 B.
// 8,816 B (8 KB + 624, was + 560): batch 14 (one raise for the batch, approved with test/budgets-batch-14): effects
// owning what they create and handlers running in their island's, branch's or row's scope (#1299), 8,752 B to 8,800 B.
// 8,784 B (8 KB + 592, was + 576): batch 14, one event's handlers batched (#1299), with P5: 8,777 B.
// 8,880 B (8 KB + 688, was + 560): batch 14's runtime, as above; 8,752 B to 8,865 B.
// 8,768 B (8 KB + 576, was + 560): batch 14 (one raise for the batch, approved with test/budgets-batch-14): each
// context's markers found in one walk per attach (#1301 P5), 8,752 B to 8,766 B.
// 8,752 B (8 KB + 560, was + 368): the batch 12 runtime fixes, as for the runtime above; main is at 8,544 B.
// 8,560 B (8 KB + 368, was 7.5 KB + 256): region() measured, as for the runtime above (#1115), 7,927 B to 8,543 B.
// 7,936 B (7.5 KB + 256, was + 192): $event.currentTarget, as for the runtime above, 7,863 B to 7,912 B.
// 7,872 B (7.5 KB + 192, was + 160): #1017's review fixes, as for the runtime above, 7,832 B to 7,851 B.
// 7,840 B (7.5 KB + 160, was + 144): SVG blocks in islands (#831 item 1), 7,824 B to 7,840 B.
// 7,824 B (7.5 KB + 144, was + 112): disableremoteplayback and disablepictureinpicture join the boolean attribute names
// (#831 review), 7,792 B to 7,809 B.
// 7,792 B (7.5 KB + 112, was 7.25 KB + 208): a falsy value removing a boolean attribute in spreads and passed attributes
// (#831: the attribute names in attrValue(), shared by server and browser) takes it from 7,628 B to 7,776 B. Before that,
// 7,632 B (7.25 KB + 208, was + 96): push-pull signals take it to 7,626 B. Before that, 7,520 B (7.25 KB + 96, was + 64): the effect fixes (#885 review) take it to 7,512 B. Before that, 7,488 B (7.25 KB + 64, was 7.25 KB): #864, @for rows and @if branches rendered in the browser read the context
// at their place (what islands holding them provide): the runtime's contextAt() was only shipped with regions, and
// now every island that renders a component inside a block needs it. The fixture's panel does (<counter> in an
// @if): 7,472 B of 7,424.
// 7.25 KB (was 7): #647's field fixes (a textarea's value as its text, and fields typed in, restored or autofilled
// before a lazy island attaches keeping their value and reaching state before a replayed submit) take the site to
// 7188 B of 7168. Before that, 7 KB (was 6.5): #465 (islands passing content to islands: owner() and slot ranges,
// context read in the browser, an island waiting for the nested islands holding its content) left it at 6654 B of
// 6656. Before that, 6.5 KB (was 6): #301's @for $count/$first/$last and #241's field fixes.
// 8,992 B (8 KB + 800, was + 656): batch 14, effect ownership and smaller signal nodes (#1307, #1310) on #1304, #1302 and #1309: 8,988 B.
// 9,024 B (8 KB + 832, was + 800): batch 14 review (#1311): an effect's and a @for's setup undone when it throws, a model write batched, display() fallbacks: 9,020 B.
// 9,072 B (8 KB + 880, was + 832): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8): 9,058 B.
// 9,088 B (8 KB + 896, was + 880): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8), with its #1318 review fixes: 9,074 B.
// 9,112 B (8 KB + 920, was + 896): #1346 review (approved by the maintainer, 2026-12-12), the island release above: 9,109 B.
// 9,144 B (8 KB + 952, was + 920): #1346 review, second round (approved by the maintainer, 2026-12-12): 9,137 B.
test('size budget: all the JavaScript the fixture site ships stays within 10,712 B gzip', () => {
  const files = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  const total = files.reduce((n, f) => n + gz(resolve(client, 'assets', f)), 0)
  expect(total, `${total} B gzip`).toBeLessThanOrEqual(8 * KB + 2520) // 10,712 B (was + 2484), batch 104 (the second audit sweep's Vite, server, deploy and devtools fixes, #1992–#2060) with its review fixes (#2073), approved by the maintainer, 2026-12-30: measures 10,712 B. Before: 10,676 B (was + 2478), batch 99 (the needs-design fixes, #1904–#1951), approved by the maintainer, 2026-12-29. Before: 10,670 B (was + 1816), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 10,670 B. Before: 10,008 B (was + 1808), defAttrs() takes every name that isn't a prop (passed()'s all-names case), approved by the maintainer, 2026-12-28: measures 10,003 B. Before that, 10,000 B (was + 1800), batch 78b (#1857 review, fourth round), approved by the maintainer, 2026-12-26: measures 9,997 B. Before: 9,992 B (was + 1728), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 9,982 B. Before: 9,920 B (was + 1528): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: measures 9,909 B. Before: batch 53, #909 item 5 again (approved by the maintainer, 2026-12-23): 9,719 B (was + 1504). Before: batch 53, #909 item 5 (approved by the maintainer, 2026-12-23): the runtime's focus fix, 9,690 B (was + 1408). #1711 review, second round (approved by the maintainer, 2026-12-19): 9,579 B (was + 1378). Before: #1711 review (approved by the maintainer, 2026-12-19), the runtime's review fixes: 9,553 B (was + 1338). batch 41 (approved by the maintainer, 2026-12-19): .stop on an event that doesn't bubble (#832·8), .passive (#832·10), reload once on a chunk a deploy removed (#923): 9,491 B (was + 1168). #1664 review (approved by the maintainer, 2026-12-17): 9,351 B (was + 1152). batch 33, #1455 (approved by the maintainer, 2026-12-17): 9,336 B (was + 1136). #1590 second review, an inner effect's own update when its parent throws: 9,322 B (was + 1128). batch 27, #1559 and its #1590 review fix (approved by the maintainer, 2026-12-17 2026-12-16): 9,313 B (9,306 before the fix); was + 1096, before that + 952: batch 22 (stability), approved by the maintainer, 2026-12-15 (9,235 B); + 48 more for the #1512 review fixes (9,282 B)
})

// 7,792 B (7.5 KB + 112, was + 48): #864, as at '/' above (contextAt() for rows and branches that render
// components): 7,788 B of 7,728.
// 7,728 B (7.5 KB + 48, was + 32): #885, a signal's effects run in the order they first subscribed (an effect stays
// subscribed while it re-runs instead of leaving and rejoining at the end), 11 B; under a base the site was at
// 7,712 B of 7,712.
// 7,712 B (7.5 KB + 32, was 7.5 KB): runtime hardening (a `__proto__` key in a decoded payload never sets the
// prototype; a throwing effect or cleanup no longer stops a signal's other subscribers) costs 22 B in the browser,
// and under a base the site was at 7,677 B of 7,680. The budget at '/' still holds (7,385 B of 7,424).
// #659: under a base, an island that renders children also carries baseUrl() and baseAttrs() (the base on URL
// attributes, each srcset candidate too): 314 B gzip, 7,506 B against 7,192 at '/'. Its own budget, 7.5 KB, rather than
// raising the one at '/', which most sites are; docs/decisions.md has the smaller srcset parser that was set aside.
// 9,160 B (8.5 KB + 456, was + 432): as above; 9,156 B.
// 9,136 B (8.5 KB + 432, was + 416): #1301 P4, 9,114 B to 9,130 B.
// 9,120 B (8.5 KB + 416, was + 360): batch 14's runtime, as above; 9,064 B to 9,114 B.
// 9,096 B (8.5 KB + 392, was + 376): batch 14, as above; 9,091 B.
// 9,184 B (8.5 KB + 480, was + 360): batch 14's runtime, as above; 9,064 B to 9,180 B.
// 9,080 B (8.5 KB + 376, was + 360): batch 14's runtime, as above; 9,064 B to 9,078 B.
// 9,064 B (8.5 KB + 360, was + 168): the batch 12 runtime fixes, as for the runtime above; main is at 8,858 B.
// 8,872 B (8.5 KB + 168, was 7.75 KB + 320): region() measured, as for the runtime above (#1115), 8,243 B to 8,856 B.
// 8,256 B (7.75 KB + 320, was + 256): $event.currentTarget, as for the runtime above, 8,179 B to 8,228 B.
// 8,192 B (7.75 KB + 256, was + 224): #1017's review fixes, as for the runtime above, 8,149 B to 8,167 B.
// 8,160 B (7.75 KB + 224, was + 208): SVG blocks in islands (#831 item 1), 8,140 B to 8,156 B.
// 8,144 B (7.75 KB + 208, was + 176): the two media boolean attribute names (#831 review) take it from 8,112 B or
// less to 8,124 B.
// 8,112 B (7.75 KB + 176): the boolean attribute names (#831) take it from 7,946 B to 8,094 B. Before that, 7,952 B
// (7.5 KB + 272): push-pull signals take it to 7,943 B. Before that, 7,840 B (7.5 KB + 160): the effect fixes (#885 review) take it from 7,792 B (at the limit) to 7,829 B.
// 9,312 B (8.5 KB + 608, was + 456): batch 14, effect ownership and smaller signal nodes (#1307, #1310) on #1304, #1302 and #1309: 9,303 B.
// 9,344 B (8.5 KB + 640, was + 608): batch 14 review (#1311): an effect's and a @for's setup undone when it throws, a model write batched, display() fallbacks: 9,335 B.
// 9,376 B (8.5 KB + 672, was + 640): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8): 9,373 B.
// 9,392 B (8.5 KB + 688, was + 672): batch 15 (one raise for the batch, approved with test/budgets-batch-15): a state written back before its readers look runs nothing (#885 C8), with its #1318 review fixes: 9,388 B.
// 9,400 B (8.5 KB + 696, was + 688): batch 17 (approved by the maintainer, 2026-12-11): the @if island scan (#843 P1, see
// the runtime's budget): 9,388 B before, 9,399 B after.
// 9,424 B (8.5 KB + 720, was + 696): #1346 review (approved by the maintainer, 2026-12-12), the island release: 9,422 B.
// 9,456 B (8.5 KB + 752, was + 720): #1346 review, second round (approved by the maintainer, 2026-12-12): 9,453 B.
test('size budget: the fixture site under a base (/docs/) stays within 11,020 B gzip', async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-site-base-'))
  cpSync(resolve(root, 'src'), resolve(dir, 'src'), { recursive: true })
  cpSync(resolve(root, 'public'), resolve(dir, 'public'), { recursive: true })
  mkdirSync(resolve(dir, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(dir, 'node_modules/clarusjs'), 'junction')
  await production(async () => (await createBuilder({ root: dir, configFile: false, base: '/docs/', logLevel: 'silent', plugins: [clarusjs()] })).buildApp())
  const assets = resolve(dir, 'dist/client/assets')
  const files = (readdirSync(assets, { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  const total = files.reduce((n, f) => n + gz(resolve(assets, f)), 0)
  expect(readFileSync(resolve(dir, 'dist/client/index.html'), 'utf8')).toContain('/docs/assets/') // built under the base
  expect(total, `${total} B gzip under /docs/`).toBeLessThanOrEqual(8.5 * KB + 2316) // 11,020 B (was + 2278), batch 104 (the second audit sweep's Vite, server, deploy and devtools fixes, #1992–#2060) with its review fixes (#2073), approved by the maintainer, 2026-12-30: measures 11,020 B. Before: 10,982 B (was + 2272), batch 99 (the needs-design fixes, #1904–#1951), approved by the maintainer, 2026-12-29. Before: 10,976 B (was + 1624), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 10,976 B. Before: 10,328 B (was + 1616), defAttrs() takes every name that isn't a prop, approved by the maintainer, 2026-12-28: measures 10,323 B. Before that, 10,320 B (was + 1608), batch 78b (#1857 review, fourth round), approved by the maintainer, 2026-12-26: measures 10,317 B. Before: 10,312 B (was + 1536), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 10,302 B. Before: 10,240 B (was + 1336): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: measures 10,231 B. Before: batch 53, #909 item 5 again (approved by the maintainer, 2026-12-23): 10,032 B (was + 1312). Before: batch 53, #909 item 5 (approved by the maintainer, 2026-12-23): 10,005 B (was + 1200). #1711 review, second round (approved by the maintainer, 2026-12-19): 9,892 B (was + 1176). Before: #1711 review (approved by the maintainer, 2026-12-19), the runtime's review fixes: 9,866 B (was + 1136). batch 41 (approved by the maintainer, 2026-12-19): .stop on an event that doesn't bubble (#832·8), .passive (#832·10), reload once on a chunk a deploy removed (#923): 9,806 B (was + 968). #1664 review (approved by the maintainer, 2026-12-17): 9,665 B (was + 952). batch 33, #1455 (approved by the maintainer, 2026-12-17): 9,649 B (was + 936). #1590 second review, an inner effect's own update when its parent throws: 9,636 B (was + 928). batch 27, #1559 and its #1590 review fix (approved by the maintainer, 2026-12-17 2026-12-16): 9,629 B (9,618 before the fix); was + 896, before that + 752: batch 22 (stability), approved by the maintainer, 2026-12-15 (9,548 B); + 48 more for the #1512 review fixes (9,597 B)
}, 120_000)

test('no compiler or command-line code reaches the browser', () => {
  for (const f of (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((x) => x.endsWith('.js'))) {
    const js = read(`assets/${f}`)
    expect(js, f).not.toMatch(/acorn|commander|parseExpressionAt|ClarusError/)
  }
})

// #1648: devtools run only under `vite dev`. Nothing of them reaches a build: not the browser's assets, not the server's.
test('#1648: no devtools code ships, in the browser or the server build', () => {
  const built = (dir: string) => (readdirSync(dir, { recursive: true }) as string[]).filter((x) => /\.m?js$/.test(x)).map((x) => resolve(dir, x))
  const browser = built(resolve(client, 'assets'))
  const server = built(resolve(root, 'dist/server'))
  expect(browser.length && server.length).toBeGreaterThan(0) // both builds read
  const files = [...browser, ...server]
  for (const f of files) {
    expect(readFileSync(f, 'utf8'), f).not.toMatch(/__clarusjs\/devtools|clarusjs:devtools|clarusjs:routes|clarusjs:trace|clarusjsDevtools|x-clarusjs-answered-by|__clTraces|server-timing/i)
  }
})

test('#25: writes dist/clarusjs-manifest.json describing every route', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  const gz = expect.any(Number)
  expect(Object.keys(manifest.routes)).toEqual(['/', '/about/team', '/explain', '/users/ada', '/users/grace%20hopper', '/users/linus'])
  expect(manifest.routes['/about/team']).toEqual({ mode: 'static', html: 'about/team/index.html', loader: null, islands: [], js: { files: [], gzip: 0, initialGzip: 0 }, css: [expect.stringMatching(/base-.+\.css$/), expect.stringMatching(/team-.+\.css$/), expect.stringMatching(/^\/assets\/cl-styles-.+\.css$/)] })
  const home = manifest.routes['/']
  expect(home.islands.map((i: { component: string; attach: string; count: number }) => [i.component, i.attach, i.count])).toEqual([['counter', 'load', 1], ['panel', 'load', 1]])
  expect(home.islands.every((i: { gzip: number; src: string }) => i.gzip > 0 && existsSync(resolve(client, i.src)))).toBe(true)
  // #1654: each says why it is one, at its place in its source
  expect(home.islands.every((i: { why?: { at: string } }) => /^src\/components\/[\w-]+\.tscl:\d+:\d+$/.test(i.why?.at ?? ''))).toBe(true)
  expect(home.js).toEqual({ files: expect.any(Array), gzip: gz, initialGzip: gz })
  expect(home.js.gzip).toBeGreaterThan(home.islands[0].gzip)
  for (const f of home.js.files) expect(existsSync(resolve(client, f)), f).toBe(true)
})

test('#27: a page that reads the manifest is rendered again once it is written', () => {
  expect(unscoped(read('explain/index.html'))).toContain('<p id="home-islands">counter, panel</p>')
})

test('#30: a dynamic route is prerendered once per entry', () => {
  expect(unscoped(read('users/ada/index.html'))).toContain('<h1>User Ada</h1>')
  expect(unscoped(read('users/linus/index.html'))).toContain('<h1>User Linus</h1>')
  // A value with a space is written to the folder a static host will look in.
  expect(unscoped(read('users/grace hopper/index.html'))).toContain('<p>grace hopper</p>')
})

test('#30: a dynamic route without entries() fails the build, naming the file', async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-noentries-'))
  cpSync(root, dir, { recursive: true, filter: (src) => !src.includes('/dist') })
  rmSync(resolve(dir, 'src/pages/users/[id].load.ts'))
  mkdirSync(resolve(dir, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(dir, 'node_modules/clarusjs'), 'junction')
  const plugin = resolve(import.meta.dirname, '../src/vite/plugin.ts')
  // No bare 'vite' import: a temp folder outside the workspace has no node_modules to resolve it from.
  writeFileSync(resolve(dir, 'vite.config.ts'), `import clarusjs from ${JSON.stringify(plugin)}\nexport default { plugins: [clarusjs()] }\n`)
  await expect(build(dir)).rejects.toThrow('/users/[id] is a dynamic route: export entries() from src/pages/users/[id].load.ts')
}, 60_000)

test('#31: load() runs at build for each page, and the manifest says so', () => {
  expect(unscoped(read('users/ada/index.html'))).toContain('<p>ada</p>')
  const manifest = JSON.parse(readFileSync(resolve(root, 'dist/clarusjs-manifest.json'), 'utf8'))
  expect(manifest.routes['/users/ada'].loader).toBe('build')
  expect(manifest.routes['/'].loader).toBeNull()
})

test('security: prerender never writes outside the output folder', async () => {
  const { prerender } = await import('../src/vite/build.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-escape-'))
  const entry = resolve(dir, 'server.mjs')
  // A handler that claims a route escaping the output folder (as a decoded "..%5C.." segment could on Windows).
  writeFileSync(entry, `export default { routes: [], async paths() { return ['/ok', '/a/../../escape'] }, async fetch() { return new Response('x') } }`)
  await expect(prerender(entry, resolve(dir, 'out'), resolve(dir, 'm.json'))).rejects.toThrow(/prerender \/a\/\.\.\/\.\.\/escape: outside the output folder/)
  expect(existsSync(resolve(dir, 'escape'))).toBe(false)
})

test('prerender reports each route as it is written (a long build shows its progress)', async () => {
  const { prerender } = await import('../src/vite/build.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-progress-'))
  const entry = resolve(dir, 'server.mjs')
  writeFileSync(entry, `export default { routes: [], async paths() { return ['/', '/a', '/b/c'] }, async fetch() { return new Response('x') } }`)
  const seen: [number, number, string][] = []
  const { routes } = await prerender(entry, resolve(dir, 'out'), resolve(dir, 'm.json'), undefined, (done, total, route) => seen.push([done, total, route]))
  expect(routes).toEqual(['/', '/a', '/b/c'])
  expect(seen).toEqual([[1, 3, '/'], [2, 3, '/a'], [3, 3, '/b/c']])
  expect(readFileSync(resolve(dir, 'out/b/c/index.html'), 'utf8')).toBe('x')
})

test('#22: the built server exports render(), which renders any view by name', async () => {
  const { pathToFileURL } = await import('node:url')
  const server = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect(await server.render('components/greeting', { name: 'views' })).toContain('Hello, views!')
  // The same registry is reachable through clarusjs/views from the app's own server code.
  const { render } = await import('../src/server/views.ts')
  expect(await render('components/greeting', { name: 'again' })).toContain('Hello, again!')
})

test('#39: component styles are bundled into a stylesheet each page links (#824 P1: pages using the same components share one)', () => {
  const html = read('index.html')
  const href = /<link rel="stylesheet" href="(\/assets\/cl-styles-[^"]+\.css)" data-cl-c>/.exec(html)?.[1]
  expect(href).toBeDefined()
  const css = read(href!.slice(1))
  expect(css).toMatch(/@scope ?\(\.cl-c-greeting-[a-z0-9]+\)/) // minified: spaces may go
  expect(css).toMatch(/rebeccapurple|#639\b/) // minified to its short hex
  // The greeting's top-level element carries the same scope id as the stylesheet.
  const id = /\.cl-c-(greeting-[a-z0-9]+)/.exec(css)![1]
  expect(html).toContain(`<p class="cl-c-${id}">Hello, site!</p>`)
  expect(read('about/team/index.html')).toContain(href!)
})

test('#40: a page links the stylesheets it imports, processed and hashed by Vite, before the component styles', () => {
  const team = read('about/team/index.html')
  const hrefs = [...team.matchAll(/<link rel="stylesheet" href="([^"]+)"( data-cl-c)?>/g)].map((m) => m[1]!)
  expect(hrefs).toHaveLength(3)
  expect(hrefs[0]).toMatch(/^\/assets\/.*base-[\w-]+\.css$/)
  expect(hrefs[1]).toMatch(/^\/assets\/.*team-[\w-]+\.css$/)
  expect(hrefs[2]).toMatch(/^\/assets\/cl-styles-/)
  expect(read(hrefs[0]!.slice(1))).toMatch(/\.team\{color:(rgb\(1,\s?2,\s?3\)|#010203)\}/) // minified by Vite
  // The home page doesn't import them.
  expect(read('index.html')).not.toContain('base-')
})

// 3.5 KB: the final review's fixes (errors with no field, waiting for the newest async check, per-row touched state,
// message elements that belong to one field) took it to 3.1 KB. 3 KB before: core about 2 KB, with steps and submit.
// Loaded only by islands with [engine], so pages without forms pay nothing (checked below).
// 2.5 KB (was 1.5): the keyed result cache (#287: keys, freshness, invalidate, setData, prefetch, dropping unused
// entries) goes into the same entry, which is at 1.49 KB without it.
// 4 KB: #431 (request() for any response type, bodies, timeout, abort(), callbacks and configure()) takes the whole
// module from 2,535 B to 3,190 B, and #429's action() adds ~0.4 KB. An island pays only for what it imports: the
// common resource + json is checked on its own below (2,070 B before #431, 2,689 B with it).
// 5 KB (batch 31, pre-approved, 2026-12-16): events(), ndjson() and upload() (#1612) take the whole module to 5,041 B,
// 945 B past 4 KB. Each is its own export: an island importing one pays 361 B (ndjson), 469 B (events) or 523 B
// (upload) on top of request()'s 771 B, and one importing none pays nothing.
test('size budget: clarusjs/fetch stays within 5 KB + 800 B gzip on its own, and a site without it ships none of it', async () => {
  const { build: viteBuild } = await import('vite')
  const out = (await viteBuild({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry: resolve(import.meta.dirname, '../src/fetch/index.ts'), formats: ['es'], fileName: 'fetch' }, rollupOptions: { external: [/\/runtime\//] } },
  })) as { output: { type: string; code?: string }[] }[]
  const code = out[0]!.output.find((o) => o.type === 'chunk')!.code!
  const size = gzipSync(code, { level: 9 }).length
  expect(size, `clarusjs/fetch: ${size} B gzip`).toBeLessThanOrEqual(5 * KB + 800) // 5,920 B (was + 768): batch 139, #2198 (a cached resource() doesn't read the browser cache while render() runs in a test): 5,889 B; approved by the maintainer 2027-01-02. Before: 5,888 B (was + 748), batch 139 (#2185: a resource() made while HTML renders in the browser, a child an island renders or render() in clarusjs/testing, doesn't fetch), approved by the maintainer, 2027-01-02: measures 5,883 B. Before: 5,868 B (was + 737), batch 102 (#1921: a mutate() during a request wins over its answer, unkeyed too), approved by the maintainer, 2026-12-29: measures 5,868 B. Before: 5,857 B (was + 734), batch 99 review fixes (#1982), approved by the maintainer, 2026-12-29. Before: 5,854 B (was 5,821; action()'s newest answer, #1951), batch 99 (the needs-design fixes, #1904–#1951), approved by the maintainer, 2026-12-29. Before: 5,821 B (was 5,784), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 5,821 B. Before: 5,784 B (was 5,768), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 5,779 B, page seeds applied before invalidate(). Before: 5,768 B (was 5,696): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: applying the page's cache seeds, measures 5,764 B. Before: 5,696 B (was 5,664): batch 77 review (#1855), structural sharing's array length, own keys, cycles and Array subclasses, and the queue's place, measured at 5,695 B. Before: 5,664 B (was 5,600): action() concurrency 'queue' (#838), 5,659 B
  // The fixture site doesn't fetch: none of it is in its assets.
  const assets = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  for (const f of assets) for (const marker of ['batch: no answer for', 'onStart']) expect(readFileSync(resolve(client, 'assets', f), 'utf8'), `${f}: ${marker}`).not.toContain(marker)
}, 60_000)

test('size budget: clarusjs/fetch/cache adds at most 544 B gzip over clarusjs/fetch (#838)', async () => {
  const { build: viteBuild } = await import('vite')
  const out = (await viteBuild({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry: resolve(import.meta.dirname, '../src/fetch/cache.ts'), formats: ['es'], fileName: 'cache' }, rollupOptions: { external: [/\/fetch\/index\.ts$/, /\/runtime\//] } },
  })) as { output: { type: string; code?: string }[] }[]
  const size = gzipSync(out[0]!.output.find((o) => o.type === 'chunk')!.code!, { level: 9 }).length
  expect(size, `clarusjs/fetch/cache: ${size} B gzip`).toBeLessThanOrEqual(544) // 544 B (was 512): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: seed() and key(), measures 541 B. Before: 509 B, query() and setIn() (batch 77)
}, 60_000)

test('size budget: an island importing resource and json from clarusjs/fetch pays at most 3 KB + 400 B gzip for them', async () => {
  const { build: viteBuild } = await import('vite')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-fetch-'))
  const entry = resolve(dir, 'island.js')
  writeFileSync(entry, `export { resource, json } from ${JSON.stringify(resolve(import.meta.dirname, '../src/fetch/index.ts'))}\n`)
  const out = (await viteBuild({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry, formats: ['es'], fileName: 'island' }, rollupOptions: { external: [/\/runtime\//], output: shortIds } },
  })) as { output: { type: string; code?: string }[] }[]
  const code = out[0]!.output.find((o) => o.type === 'chunk')!.code!
  // What's measured doesn't depend on where the checkout is: the runtime's imports stay short, never a path from the
  // temp folder back into the checkout (a longer checkout path measured 6 B more)
  const ids = [...code.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)].map((m) => m[1])
  expect(ids.length).toBeGreaterThan(0)
  for (const id of ids) expect(id).toMatch(/^\.\/src\/runtime\/[\w-]+\.ts$/)
  const size = gzipSync(code, { level: 9 }).length
  expect(size, `resource + json: ${size} B gzip`).toBeLessThanOrEqual(3 * KB + 400) // measures 3,429 B since its imports are short (2026-12-29: 3,472 B to 3,478 B before, by checkout path). 3,472 B (was 3,464), batch 78b (#1856 review fixes), approved by the maintainer, 2026-12-26: measures 3,468 B. Before: 3,464 B (was 3,392): batch 78 (#836 P2, #837 P1, #838 P4), approved by the maintainer, 2026-12-26: the cache seeds, measures 3,458 B. Before: 3,392 B (was 3,360): batch 77 review (#1855), the same sharing fixes, measured at 3,386 B. Before: 3,360 B (was 3,144): structural sharing of cached answers (#838·5), 3,356 B
}, 60_000)

// 2,432 B (was 1,920): @transition for @for (rows entering and leaving, and sliding into place: FLIP) takes
// clarusjs/motion from 1,842 B to 2,332 B on its own. forBlock's hook for it leaves the runtime and the fixture site as
// they were (4,819 and 7,108 B), so only islands using @transition pay.
// Before: 1,920 B for @transition on @if (#641: 1,842 B).
// 2,736 B (was 2,720): batch 14, a transitioned @if's branch made outside its effect's ownership (#1299), 2,723 B.
// 2,720 B (was 2,624): pinning rows that leave together where they were (#912 P3) takes the chunk from 2,604 B to
// 2,706 B.
// 2,624 B: the chunk is at 2,407 B; reading running animations once per batch, the read-then-write move and one reflow
// for leaving rows (#912) take it to 2,573 B.
// A runtime module built on its own, minified, without the modules every island page already loads (dom, signals, the
// loader).
async function moduleSize(file: string): Promise<number> {
  const { build: viteBuild } = await import('vite')
  const out = (await viteBuild({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry: resolve(import.meta.dirname, `../src/runtime/${file}`), formats: ['es'], fileName: 'm' }, rollupOptions: { external: [/\/runtime\/(dom|signals|loader)/] } },
  })) as { output: { type: string; code?: string }[] }[]
  return gzipSync(out[0]!.output.find((o) => o.type === 'chunk')!.code!, { level: 9 }).length
}

test('size budget: clarusjs/persist stays within 1,137 B gzip on its own (#836 P4)', async () => {
  const size = await moduleSize('persist.ts')
  expect(size, `clarusjs/persist: ${size} B gzip`).toBeLessThanOrEqual(1137) // 1,137 B (was 1,000), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 1,137 B. Before: 1,000 B (was 960): batch 77 review (#1855), expiring another version's cookie, another tab's changes and clear() not written back, measured at 997 B
}, 60_000)

// 2,992 B (was 2,976): batch 93 (#912 P8: only a row's latest move takes its -move class off), approved by the maintainer, 2026-12-28: measures 2,992 B. 2,976 B (was 2,960): batch 60 second review (approved by the maintainer, 2026-12-24), an onEnterCancelled that throws is reported and what cancels it still goes (#912): 2,967 B.
// 2,960 B (was 2,896): batch 60 (approved by the maintainer, 2026-12-24), rows a virtual list recycles come and go at once under data-cl-still (#912 P6): 2,948 B.
// 2,896 B (was 2,880): batch 53 (approved by the maintainer, 2026-12-23), focus leaves a leaving branch at once (#909 item 5): 2,886 B.
// 2,880 B (was 2,776): batch 41 (approved by the maintainer, 2026-12-19), a moved row keeps its inline transform (#911·4) and --cl-enter for staggers (#912 P5): 2,846 B.
// 2,776 B (was 2,760; #1590 review, pre-approved 2026-12-16): an out-in branch wired after the leave updates after its
// @transition (#1559): 2,767 B.
// 2,760 B (was 2,736; #1346 review, approved by the maintainer, 2026-12-12): an animated @if swapped at attach
// releases the server branch's child island: 2,754 B.
test('size budget: clarusjs/motion stays within 3,045 B gzip on its own, and a site without @transition ships none of it', async () => {
  const size = await moduleSize('motion.ts')
  expect(size, `clarusjs/motion: ${size} B gzip`).toBeLessThanOrEqual(3045) // 3,045 B (was 2,992), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 3,045 B
  const assets = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  for (const f of assets) expect(read(`assets/${f}`), f).not.toContain('getAnimations')
}, 60_000)

// 320 B: clarusjs/interop's from() (#884) measured 305 B, with env.ts's `browser` inlined (an app shares it with the
// runtime). Its own entry: the runtime and the fixture site don't change.
test('size budget: clarusjs/interop stays within 387 B gzip on its own, and a site without it ships none of it', async () => {
  const size = await moduleSize('interop.ts')
  expect(size, `clarusjs/interop: ${size} B gzip`).toBeLessThanOrEqual(387) // 387 B (was 320), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 387 B
  const assets = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  for (const f of assets) expect(read(`assets/${f}`), f).not.toContain('unsubscribe')
}, 60_000)

// 4 KB: clarusjs/forms is at 3,582 B of 3,584 after #585 (one pass over the fields per change, dirty, shown); its
// review fixes (dirty telling arrays from objects, slot counts kept per refresh for long lists) take it to 3,609 B.
// 4 KB + 64 (4,160 B): per-step remote checks (form()'s steps option: run, abort, land their errors) take it from 3,819 B
// to 4,142 B. Trimming further would cost the code's clarity (passing the AbortController as the context, for one).
// 4,240 B (was 4,160; batch 17, approved by the maintainer, 2026-12-11): errors no field shows get the form's
// [data-cl-message="form"] element, announced and focused on submit (#857 V1): 4,127 B before, 4,234 B after.
// 4,272 B (was 4,240; #1346 review, approved by the maintainer, 2026-12-12): a refresh looks fields up in a path set,
// and submit focuses the form message in the shown step (or opens the step of the only one): 4,268 B.
test('size budget: clarusjs/forms stays within 5,415 B gzip on its own (its steps part 1,725 B), and a site without forms ships none of it', async () => {
  const { build: viteBuild } = await import('vite')
  const out = (await viteBuild({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: { entry: resolve(import.meta.dirname, '../src/forms/index.ts'), formats: ['es'], fileName: 'forms' }, rollupOptions: { external: [/\/runtime\//] } },
  })) as { output: { type: string; code?: string }[] }[]
  const chunks = out[0]!.output.filter((o) => o.type === 'chunk') as unknown as { code: string; isEntry: boolean }[]
  const code = chunks.find((c) => c.isEntry)!.code
  const steps = gzipSync(chunks.find((c) => !c.isEntry)!.code, { level: 9 }).length
  // The steps part, its own chunk (forms split, batch 71): measures 1,647 B; the engine without it went from 5,970 to 5,228 B
  expect(steps, `clarusjs/forms/steps: ${steps} B gzip`).toBeLessThanOrEqual(1725) // 1,725 (was 1,700), batch 128 (the hidden-step guard sheet, #2146); 1,702 B; approved by the maintainer 2027-01-01
  const size = gzipSync(code, { level: 9 }).length
  expect(size, `clarusjs/forms: ${size} B gzip`).toBeLessThanOrEqual(5415) // 5,415 (was 5,373; a rejecting submit's error, #1932), batch 99 (the needs-design fixes, #1904–#1951), approved by the maintainer, 2026-12-29. Before: 5,373 (was 5,300), batch 98 (the probe-sweep fixes, #1887–#1976), approved by the maintainer, 2026-12-29: measures 5,373 B. Before: 5,300 (was 6,000): batch 71, the steps code split out (5,228 B). 6,000 (was 5,900): batch 71, approved by the maintainer, 2026-12-25: measures 5,970 B: a later step opened on load gives way to an earlier invalid one (#1842). 5,900 (was 5,850): batch 66, #1827 (a message written between the {{ }} markers of the message element, so a field attaching after its form finds its hole: 59 B) and #1828 (a new submit drops server errors no field has: 20 B), 5,810 → 5,889 B; 5,850 (was 5,800): Vite 8.4.6's minifier, the same code 5,791 → 5,810 B (8.5.0-beta.0: 5,846); was 5,700: batch 51, #1011 (values computed from the others, checked and submitted, and [data-cl-message="path"] message elements for errors no field shows), +104 B, approved by the maintainer, 2026-12-23; measures 5,800 B. Was 5,600: batch 50, #1107 (a field's rules, checklist(path) for a requirements list, on the server too), +106 B, approved by the maintainer, 2026-12-23; measures 5,696 B. Was 5,440: batch 49, the #1777 review of #1010 (the schema checks the values a native post sends, its issue on a skipped field blocks as the form's, a step check's error there doesn't, a disabled current step hands over and a skipped one never opens), +154 B, approved by the maintainer, 2026-12-23; measures 5,590 B. Was 5,390: batch 49, #1010 (a disabled step is no step, and its fields' errors don't count), +46 B, approved by the maintainer, 2026-12-23; measures 5,436 B. Was 5,370: the #1774 review's fixes (a keystroke re-checks the whole form when its fields changed or share a path, the immediate re-check a task later, every error in the summary, no focus on a summary in a hidden step), +19 B, approved by the maintainer, 2026-12-22; measures 5,387 B. Was 5,360: a field showing an error is checked as it's typed, not 300 ms later, so no click below it is lost as its message leaves (+11 B), approved by the maintainer, 2026-12-22; measures 5,368 B. Was 4,760: batch 48, a keystroke re-checks only its field (#1752, +240 B), blur errors said in a status region (#1755, +141 B), aria-busy and the [data-cl-summary] summary (#1756, +220 B), approved by the maintainer, 2026-12-22; measures 5,357 B. Was 4,640: batch 41 (#1012), typed values (an empty field is undefined for the schema and submit, opt-in), approved by the maintainer, 2026-12-19; measures 4,743 B. Was 4,600: batch 39 (#857·V5), submit gets the schema's output, approved by the maintainer, 2026-12-18; measures 4,626 B. Was 4,520: batch 36 review (#1674), a native reset puts the controls the engine does not bind back to their HTML defaults, approved by the maintainer, 2026-12-18; measures 4,596 B. Was 4,360: batch 36 (1.0 batch A), fields named like Object.prototype members, the native reset button and server errors following their rows (#857, #860), approved by the maintainer, 2026-12-17; the batch measures 4,498 B. Was 4,304: batch 34, issues(path) (#1014), approved by the maintainer, 2026-12-17; the batch measures 4,353 B. Was 4,272: batch 22 (stability), approved by the maintainer, 2026-12-15; the batch measures 4,303 B
  // The fixture site has no [engine]: none of the engine is in its assets.
  const assets = (readdirSync(resolve(client, 'assets'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  // Engine-only text: its message ids, the steps marker, and the schema failure notice.
  for (const f of assets) for (const marker of ['cl-msg-', 'data-cl-steps', 'the form schema failed']) expect(readFileSync(resolve(client, 'assets', f), 'utf8'), `${f}: ${marker}`).not.toContain(marker)
}, 60_000)

// The docs state these sizes (the home page, the performance and animation guides, fragment navigation): a change to a
// size fails here until the docs say the new one, so they never claim less than people download.
test('the docs state the runtime, motion and fragment navigator sizes as measured', async () => {
  const page = (p: string) => readFileSync(resolve(import.meta.dirname, '../../docs/src/pages', p), 'utf8')
  const kb = (bytes: number) => (bytes / KB).toFixed(1)
  const runtime = runtimeSize()
  // in the runtime's own sentence, not anywhere on the page (#1864 review)
  expect(/runtime is about [\d.]+ KB gzip \(([\d,]+) B\)/.exec(page('guide/performance.md'))?.[1]).toBe(runtime.toLocaleString('en-US'))
  expect(page('guide/performance.md')).toContain(`its budget, ${RUNTIME_BUDGET.toLocaleString('en-US')} B`)
  expect(page('index.tscl')).toContain(`${kb(runtime)} KB`)
  expect(page('guide/animations.md')).toContain(`(${kb(await moduleSize('motion.ts'))} KB gzip)`)
  expect(page('guide/fragment-navigation.md')).toContain(`(about ${kb(await moduleSize('fragments.ts'))} KB gzip)`)
}, 60_000)

test('#1026 writeFlatPages: <path>/index.html → <path>.html, except a page named index whose folder is a server route (its copy would answer /path/ for the server)', () => {
  const out = mkdtempSync(resolve(tmpdir(), 'clarus-flat-'))
  const routes = ['/guide/install', '/account/index', '/user/3/index', '/a/index']
  for (const r of routes) { mkdirSync(resolve(out, routeToFile(r), '..'), { recursive: true }); writeFileSync(resolve(out, routeToFile(r)), r) }
  writeFlatPages(out, routes, ['/account', '/user/[id]'])
  expect(readFileSync(resolve(out, 'guide/install.html'), 'utf8')).toBe('/guide/install')
  expect(existsSync(resolve(out, 'account/index.html'))).toBe(false)
  expect(existsSync(resolve(out, 'user/3/index.html'))).toBe(false)
  expect(readFileSync(resolve(out, 'a/index.html'), 'utf8')).toBe('/a/index') // no server route at /a
})

// #917 item 4: GitHub Pages deployed from a branch runs Jekyll, which leaves out files and folders starting with _ (a
// client route's __data.json among them). An empty .nojekyll at the top of dist/client turns that off; other hosts ignore it.
test('#917: the build writes an empty dist/client/.nojekyll', () => {
  expect(readFileSync(resolve(client, '.nojekyll'), 'utf8')).toBe('')
})
