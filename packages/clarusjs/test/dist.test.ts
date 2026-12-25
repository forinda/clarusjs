// The published package is the built dist/, not src/. Build it once and check it works on its own.
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { servedSuite } from './installed/served.ts'

const pkgDir = resolve(import.meta.dirname, '..')
const dist = resolve(pkgDir, 'dist')

beforeAll(() => {
  execSync('pnpm build', { cwd: pkgDir, stdio: 'pipe' })
}, 120_000)

test('every published export points at a built file with types', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  const exports = pkg.publishConfig.exports as Record<string, { types: string; default: string }>
  expect(Object.keys(exports).sort()).toEqual(Object.keys(pkg.exports).sort())
  for (const entry of Object.values(exports)) {
    expect(existsSync(`${pkgDir}/${entry.default}`)).toBe(true)
    expect(existsSync(`${pkgDir}/${entry.types}`)).toBe(true)
  }
})

test('the published declarations type-check on their own, from every export (none missing)', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  const entries = Object.values(pkg.publishConfig.exports as Record<string, { types: string }>).map((e) => e.types)
  execSync(`pnpm exec tsc --ignoreConfig --noEmit --skipLibCheck false --strict --module nodenext --target esnext --types node ${entries.join(' ')}`, { cwd: pkgDir, stdio: 'pipe' })
}, 30_000)

test('#1472: ships only the declarations an export reaches (the rest no import can name; package size)', () => {
  for (const file of ['compiler/script.d.ts', 'cli/check.d.ts', 'check/generate.d.ts', 'vite/graph.d.ts', 'runtime/loader.d.ts']) {
    expect(existsSync(`${dist}/${file}`), file).toBe(false)
  }
  expect(existsSync(`${dist}/compiler/script.js`)).toBe(true)
})

test('a top-level types field, for registries that look only there (TypeScript reads exports)', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  expect(pkg.publishConfig.types).toBe(pkg.publishConfig.exports['./vite'].types)
  expect(existsSync(`${pkgDir}/${pkg.publishConfig.types}`)).toBe(true)
})

test('built JS carries no comments (size); the declarations keep their docs (editor hovers)', () => {
  expect(readFileSync(`${dist}/server/head.js`, 'utf8')).not.toMatch(/\/\*\*|^\s*\/\/ /m)
  expect(readFileSync(`${dist}/server/head.d.ts`, 'utf8')).toContain('/** The site\'s public address')
})

const IGNORE = '/* @vite-ignore */'
const count = (text: string, part: string) => text.split(part).length - 1
const files = (dir: string, ext: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith(ext)).map((f) => f.replaceAll('\\', '/'))

test('the browser runtime ships without comments too, but for /* @vite-ignore */ on each dynamic import its source marks', () => {
  for (const file of files(`${dist}/runtime`, '.js')) {
    const code = readFileSync(`${dist}/runtime/${file}`, 'utf8')
    expect(code.replaceAll(IGNORE, ''), file).not.toMatch(/\/\*|^\s*\/\//m)
  }
  // Counted from the source, so a new ignored import is covered; each one inside its import( call.
  let marked = 0
  for (const file of files(`${pkgDir}/src/runtime`, '.ts')) {
    const expected = count(readFileSync(`${pkgDir}/src/runtime/${file}`, 'utf8'), `import(${IGNORE}`)
    const built = readFileSync(`${dist}/runtime/${file.replace(/\.ts$/, '.js')}`, 'utf8')
    expect(count(built, IGNORE), file).toBe(expected)
    expect(built.match(/\bimport\([^)\n]*\/\* @vite-ignore \*\//g)?.length ?? 0, file).toBe(expected)
    marked += expected
  }
  expect(marked).toBeGreaterThanOrEqual(3) // loader, router, navigate
})

// #919·7: tsc's helper for import() under rewriteRelativeImportExtensions (about 400 B gzip) rewrote only a relative
// ./x.ts, and the runtime's dynamic imports are all absolute URLs: in the browser runtime it is the identity.
test('the browser runtime ships no copy of tsc\'s import-rewrite helper', () => {
  for (const file of files(`${dist}/runtime`, '.js')) {
    const code = readFileSync(`${dist}/runtime/${file}`, 'utf8')
    expect(code, file).not.toContain('preserveJsx')
  }
})

test('Vite serves the built runtime without "dynamic import cannot be analyzed" warnings', async () => {
  const { createServer } = await import('vite')
  const warnings: string[] = []
  const customLogger = { info() {}, warn: (m: string) => void warnings.push(m), warnOnce: (m: string) => void warnings.push(m), error: (m: string) => void warnings.push(m), clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const server = await createServer({ root: dist, configFile: false, logLevel: 'warn', customLogger, server: { middlewareMode: true, hmr: false, ws: false } })
  try {
    for (const file of ['loader', 'router', 'navigate']) await server.transformRequest(`/runtime/${file}.js`)
  } finally {
    await server.close()
  }
  expect(warnings.join('\n')).not.toContain('cannot be analyzed')
}, 30_000)

test('built JS has no .ts import specifiers', () => {
  const plugin = readFileSync(`${dist}/vite/plugin.js`, 'utf8')
  const compiler = readFileSync(`${dist}/compiler/index.js`, 'utf8')
  expect(plugin + compiler).not.toMatch(/from ['"][^'"]+\.ts['"]/)
})

test('built compiler compiles a component', async () => {
  const { compile } = await import(`${dist}/compiler/index.js`)
  const out = compile('<script>let n = state(0)</script>\n<b (click)="n++">{{ n }}</b>', { file: 'c.tscl', target: 'client' })
  expect(out.code).toContain('export function attach')
})

test('built compiler exports parse, declared in the .d.ts', async () => {
  const { parse } = await import(`${dist}/compiler/index.js`)
  expect(parse('<b>hi</b>', 'c.tscl').nodes.length).toBeGreaterThan(0)
  expect(readFileSync(`${dist}/compiler/index.d.ts`, 'utf8')).toMatch(/\bparse\b/)
})

test('built Vite plugin points at built runtime files that exist', async () => {
  const { default: clarusjs } = await import(`${dist}/vite/plugin.js`)
  const plugin = clarusjs()
  const aliases = (await plugin.config({}, { command: 'serve', mode: 'development' })).resolve.alias as { find: string | RegExp; replacement: string }[]
  // The runtime's own entries (the project's path aliases, like ~/, point into the project).
  for (const a of aliases.filter((x) => typeof x.find === 'string' && x.find.startsWith('clarusjs/'))) {
    expect(a.replacement.startsWith(dist)).toBe(true)
    expect(existsSync(a.replacement)).toBe(true)
  }
  const loader = plugin.resolveId.handler('/cl-loader.js')
  expect(loader).toBe(join(dist, 'runtime/loader.js'))
  expect(existsSync(loader)).toBe(true)
  // #179: the built router gets its own copy of the built navigation guard.
  const guard = plugin.resolveId.handler('./navigate.js', join(dist, 'runtime/router.js')) as string
  expect(guard).toBe(`${join(dist, 'runtime/navigate.js')}?cl-copy=router`)
  expect(existsSync(guard.replace(/\?.*/, ''))).toBe(true)
  const entry = plugin.load.handler('\0virtual:clarusjs/server-entry') as string
  expect(entry).toContain(JSON.stringify(join(dist, 'server/handler.js')).slice(1, -1)) // as written into the entry (a JSON string)
})

test('every path in "files" exists, including README and LICENSE (npm shows the package README)', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  expect(pkg.files).toEqual(expect.arrayContaining(['dist', 'LICENSE', 'README.md']))
  for (const f of pkg.files as string[]) expect(existsSync(`${pkgDir}/${f}`), f).toBe(true)
})

test('the clarusjs command is built, with a shebang', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  const bin = resolve(pkgDir, pkg.bin.clarusjs)
  expect(bin.startsWith(dist)).toBe(true)
  expect(readFileSync(bin, 'utf8').startsWith('#!/usr/bin/env node')).toBe(true)
})

// 130 / 470 KB: class and style forms and spread (#402: classValue, styleValue, spreadAttrs and the browser's spread,
// with their docs) take the unpacked package from 453,740 to 461,453 B, past 450 KB; the sitemap stories add more.
// 130 / 450 KB: richer sitemaps (#394: a page's own lastmod, images, include, an index, hreflang) on top of main at
// 127,227 / 446,892 B, within 800 B of the old 125 KB tarball; the third story alone went over.
// 125 / 450 KB: built-in icons (clarusjs/icons reads installed Iconify sets, ~6 KB unpacked with its typed docs, and
// <icon> in the compiler) on top of main at 123,616 / 434,441 B, within 6 KB of the old 430 KB.
// 125 / 430 KB: the server and build features of #93–#95, #54 and #98 (cookies, handle(), endpoints and their CSRF
// check, watch mode, precompression) left main at 116,980 / 408,481 B, and component loaders (#97) add ~1.2 KB.
// 115 / 400 KB: main sat within ~100 B of 110 KB, so the next feature (#307, collapsing template
// whitespace at build: 16 lines) went over; 5 KB of headroom for the lint (#304) and formatting work.
// 110 / 400 KB unpacked: #301 (h() with its docs, @for names, radio and checkbox groups, the attribute fixes).
// 110 / 380 KB: clarusjs/fetch (#258: resource, batch, json; #287: the keyed cache) with its typed docs takes the
// package to 100.2 / 346 KB once main's other changes are in (#289).
// 100 / 350 KB before: the forms engine (#250: clarusjs/forms, steps, submit) takes the package past 90 / 320 KB, which
// the editor epic (#45: the content mapper, tolerant parsing) had nearly filled (88 / 304 KB).
// 90 / 320 KB before: the TypeScript epic (#211); 80 / 290 KB: the navigation epic (#169); 70 / 250 KB before that.
// 135 KB tarball: main is at 129,399 B; the attributes epic (#402: class and style forms, spread onto elements and
// components, with their checker types and docs) takes it to 133,568 B. Unpacked stays 470 KB (469,786 B with it).
// 150 / 540 KB: from main's 133,568 / 469,786 B, clarusjs/fetch's request(), callbacks and action() (#431, #429) add
// 3,788 / 15,104 B, and <script server> with @await (#430) 4,741 / 20,588 B: about 142,100 / 505,500 B together.
// 160 / 580 KB: main is at 153,549 / 549,113 B (51 B and 3.8 KB of room) after the islands-in-islands and context work
// (#465); the next framework changes (attributes on an @if root for ui.clarusjs.com's Button) no longer fit.
// 170 KB tarball: main is at 163,501 B (339 B of room); event modifiers and $values (#444) add ~1.8 KB, and the layout
// follow-ups (#472) more. Unpacked stays 580 KB (583,235 B on main).
// 600 KB unpacked: main is at 593,843 B (77 B of room) after the #472 layouts and #444 modifiers; the forms engine's
// nested-sections fixes and touched/dirty/shown (#443) no longer fit. The tarball stays 170 KB (166,570 B on main).
// 180 / 640 KB: main is at 171,886 / 613,490 B (2.2 KB and 910 B of room); clarusjs/navigation's query, history state
// and scroll (searchParams, setSearch, navigationState, scroll: false) with their docs add ~1.5 / ~5 KB.
// 190 / 670 KB: the deploy epic (#599: clarusjs serve and clarusjs/node, _headers, .env loading and the env option,
// the Vercel and Cloudflare adapters) leaves the package at 183,071 / 648,744 B (1.2 KB and 6.6 KB of room), and
// clarusjs/seo's typed JSON-LD builders (#606) add 2,005 / 7,407 B: 185,076 / 656,151 B, past both.
// 200 / 700 KB: main is at 192,067 / 682,196 B (2.4 KB and 3.8 KB of room); @transition around @for (forBlock's hook,
// transitionFor with FLIP, its check and lint support, with their docs) adds 1,621 / 8,234 B, past the unpacked limit.
// 720 KB unpacked: <script lang="ts"> (strip-types.ts, the parser's script handling, the checker's lang="ts" path) and
// documented directives with JSDoc types in scripts (#670) take it to 723,793 B (7 KB past 700 KB, tarball still inside).
// 210 KB tarball, 740 KB unpacked: props()/model()/events()/context() in the script (factories.ts, the props object in
// each output, island context, typed keys, lint and check support) take it to 206,439 B (1.6 KB past 200 KB) and
// 738,487 B (1.2 KB past 720 KB).
// 220 KB tarball, 780 KB unpacked: clarusjs migrate (the codemod and its command, as source and built) takes it to
// 215,800 B (0.7 KB past 210 KB) and 770,264 B (12 KB past 740 KB).
// 230 KB tarball, 820 KB unpacked: main is at 224,884 / 796,031 B (396 B and 2.7 KB of room); effect() cleanups and the
// signal and context-key interfaces (#731, #732) take it to 225,227 / 797,141 B, and the forms engine's native submit
// and step focus (#722) to 225,404 / 797,796 B, past the tarball limit.
// 240 KB tarball: main is at 235,016 B (504 B of room); scoped selectors that match the root, scoped keyframes and one
// root element per component (#809, #810: scoped-css.ts, one-root.ts, migrate's wrap) take it to 236,012 B, 492 B past.
// 840 KB unpacked: main is at 839,669 B (11 B of room) after the hardening stack (#928-#931: checks on island sources,
// tag case, server-only modules, secrets in the output, guards); request-scoped stores take it to 840,948 B.
// 860 KB unpacked: the csp option (#898: hashes of the built pages' inline scripts and styles into _headers) takes the
// stack to 871,803 B, 1,403 B past 850 KB; it ships as source, built JS and types.
// 850 KB unpacked: the hardening stack (#928) at 840 KB and main's #809 (scoped roots, one root per component) and #944
// (defProps()/defEvents()/defModel()/defContext(), the old names deprecated with docs) each fit alone; merged, they take
// it to 862,512 B (2.3 KB past 840 KB, tarball still inside).
// 245 KB tarball: the stack through #952 is at 245,691 B (69 B of room); creating @for rows in linear time (#908:
// insertHtml's row mode, forBlock under keepSlots, one island scan per update) takes it to 245,816 B, 56 B past.
// 250 KB tarball: the stack through #986 is at 250,855 B (25 B of room); keeping real paths between dev edits (#889:
// a template edit on a 200-page app went from ~95 to ~70 ms) needs ~60 B. Unpacked stays 860 KB.
// 880 KB unpacked: the review fixes on #970 (resumed state, cancellation after every await, rows' place, forms,
// caches per build) take it from 879,088 B to 882,085 B. The tarball stays inside 250 KB.
// 255 KB tarball, 890 KB unpacked: property bindings (#831 item 3: propertyOf(), prop(), check types), SVG blocks
// and the select's server render (#831 items 1, 4) take it from 255,713 / 898,032 B to 257,086 / 903,407 B; each
// client route's own shell head (#852 defect 1) adds about 0.6 / 2 KB more.
// 900 KB unpacked: #1017's second review round (HTML's numeric references for option text, fetch comparing Map, Set
// and BigInt data, a slot placed twice binding every copy) takes it from 910,652 to 911,940 B, past 890 KB.
// 265 KB tarball, 920 KB unpacked (batch 5): main is at 260,777 / 915,106 B (343 B of tarball room); the window:/
// document: event warning and the misspelled event check (#832 item 9: lint's DOM event names and edit distance) take
// it to 262,033 / 919,026 B, and Netlify's and Cloudflare's flat pages, Open Graph array tags and the font-preload
// warning (their own commits in this batch) add more.
// 960 KB unpacked (batch 8): main is at 266,218 / 934,580 B; batch 8 (template expressions that accept `!`, `as` and
// `satisfies` and the type stripping behind them, check reporting errors without a file and its lock, endpoint and load
// import failures answering 500, the build's config memo) takes the unpacked size to 945,929 B. The tarball (269,143 B)
// stays inside 265 KB. No browser asset changes.
// 280 KB tarball (approved by the maintainer, 2026-12-09): batch 9 adds the attribute-name lint rule and the ARIA and
// attribute tables check uses (+3,137 B), [style.x] property updates (+471 B), config layout paths (+108 B), the def*
// hovers and attach reconcile (+834 B), the router's <cl-head> (+282 B) and clarusjs/interop's from() (+958 B): 5,790 B
// over 271,616 B, past the 276,480 B limit. None of it reaches a browser bundle (the browser budgets above stand).
// 270 KB tarball (#1063 review): the batch 8 review fixes leave the tarball within a few hundred bytes of 265 KB, and
// documenting state(), derived(), shared() and effect() for hovers in a script (four one-line JSDoc comments in the
// generated declarations) takes it to 271,592 B, 232 B over. Unpacked stays inside 960 KB. No browser asset changes.
// 980 KB unpacked (approved by the maintainer, 2026-12-09): main is at 978,870 B; batch 10's compile checks (stray
// @else/@empty, track that doesn't read the row, blocks in raw text, rows straight in <table>, writes in template
// expressions, the non-reactive-update lint rule), shipped as source, built JS and types, take it to 988,031 B.
// 990 KB unpacked (approved by the maintainer, 2026-12-10): main is at 1,003,506 B (14 B of room); the batch 10
// follow-ups (#1137 non-reactive-update skipping writes in blocks that bind the name, #1138 the island messages naming
// @model, #1165 emit with no declared events) take it to 1,003,916 B. The tarball (286,455 B) stays inside 280 KB.
// No browser asset changes.
// 284 KB tarball (approved by the maintainer, 2026-12-10): main is at 286,455 B (265 B of room); batch 11's fixes
// (#1226 and #883 signal rewrites and checks, #862 slot forwarding, #874 check reporting compiler warnings, #864/#1134/
// #1224 attach fixes, #1170/#1133 dev fixes, #1188 meta media keys, #1125 the content-before-<html> warning), each
// trimmed to fit alone, take it to 287,511 B together. The extra room also covers the planned dev-only soft-reload
// script (~3 KB). Unpacked stays inside 990 KB (1,007,527 B). No browser asset changes.
// 1000 KB unpacked (approved by the maintainer, 2026-12-10): with batch 11 merged the package is at 1,007,527 B; the
// dev-only soft reload (runtime/dev.ts and the hot.ts update queue, shipped as source and built JS without comments,
// minifying measured and rejected in docs/decisions.md) adds 11,578 B, 5,345 B past 990 KB. The tarball stays inside
// 284 KB. Neither file reaches a browser bundle in a build.
// 288 KB tarball, 1016 KB unpacked (approved by the maintainer, 2026-12-10): main is at 290,782 / 1,019,317 B (34 B
// and 4.7 KB of room); batch 12's compiler and check fixes (generated semicolons, destructured props, var hoisting,
// row writes, folder layouts in check, located fill and island-input errors, per-row bindings) are estimated at
// 2-4 KB tarball and 8-15 KB unpacked, shipped as source, built JS and types. No browser asset changes from this raise.
// 292 KB tarball, 1032 KB unpacked (approved by the maintainer, 2026-12-10): batch 12's branches, merged and built
// together, measure 296,205 / 1,038,964 B: 1,293 B past 288 KB, 1.4 KB inside 1016 KB. Shipping the compiler's built
// files without comments would stop these raises; not measured yet.
// 276 KB tarball, 1,000 KB unpacked (batch 16, approved by the maintainer, 2026-12-11): its branches merged and built together
// measure 1,018,401 B unpacked, 2.5 KB past 992 KB (the plugin's package-deps and SSR handling, row(), tick(), the
// offline traverse fix, the @if attach warning). The tarball is unchanged and within 276 KB.
// 276 KB tarball, 992 KB unpacked (lowered, approved by the maintainer, 2026-12-10): the browser runtime now ships
// without comments like the rest of dist/ (the build puts /* @vite-ignore */ back on its dynamic imports, see
// docs/decisions.md), taking main from 296,230 / 1,039,126 B to 267,906 / 966,758 B.
// 278 KB tarball, 1,008 KB unpacked (were 276 and 1,000; batch 17, approved by the maintainer, 2026-12-12): the
// batch's branches built together (forms' form message, the header and layout warnings, the swap-region check and its
// review fixes): 283,999 B and 1,025,772 B.
// 282 KB tarball, 1,028 KB unpacked (were 278 and 1,008; batch 28, pre-approved by the maintainer, 2026-12-16):
// defineHandler() (#1593), the generated endpoint types and api() (#1594), the endpoint manifest and dev OpenAPI (#1595) and
// the openapi build option (#1596) take main to 285,326 / 1,044,771 B, 654 B and 12.3 KB past. No browser asset grows
// unless a page calls api(). Its review fixes (#1597: api() types, export forms, OpenAPI $defs and collisions) take
// unpacked to 1,049,258 B, 682 B past 1,024 KB: 1,028 KB. Its follow-ups (the OpenAPI write checked at the end of the
// build, safe error text) take the tarball to 286,853 B, 133 B past 280 KB: 282 KB. Batch 29's follow-ups and the
// `api` plugin option (2026-12-16, pre-approved) take unpacked to 1,052,828 B, 156 B past 1,028 KB: 1,032 KB.
// 284 KB tarball, 1,040 KB unpacked (batch 30, pre-approved, 2026-12-16): api.bodyLimit (#1619), route body limits
// (#1609), platform (#1613) and eventStream() (#1611), with their docs, take it to 290,210 / 1,062,100 B, 1,442 B and
// 5,332 B past. No browser asset grows: all of it is server code.
// 288 KB tarball, 1,056 KB unpacked (batch 31, pre-approved, 2026-12-16): route folders (pages, api.dirs, #1620) and
// +config.ts (#1621), read by the server, build, dev server, check and explain, take it to 293,623 / 1,074,856 B, 2,807 B
// and 9,896 B past. Server and build code only: no browser asset grows.
// 292 KB tarball, 1,064 KB unpacked (batch 31, pre-approved): events(), ndjson() and upload() in clarusjs/fetch (#1612),
// with their docs, take it to 295,508 / 1,081,614 B, 596 B and 270 B past. In the browser only in islands importing them.
// 292 KB tarball, 1,072 KB unpacked (devtools phase 3, pre-approved): islandReason() in the compiler, islands[].why in
// the manifest and explain (#1654), and api.devtools' suggest(), why() and diagnostics() (#1653): 1,093,014 B unpacked.
// 296 KB tarball, 1,072 KB unpacked (devtools phase 4, pre-approved): the dev request trace (#1655), server/trace.ts
// and api.devtools' traces() and endpoints(): 299,433 B tarball.
test('size budget: the published package stays small (tarball 361 KB, unpacked 1,332 KB)', () => {
  const [info] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  expect(info.size, `tarball ${info.size} B`).toBeLessThanOrEqual(361 * 1024) // 361 KB (was 360), batch 70, approved by the maintainer, 2026-12-25: measures 368,931 B: fragments list their islands' imports as modulepreload links, written at build (#906). 360 KB (was 356), batch 60, approved by the maintainer, 2026-12-24: measures 365,469 B: per-page component CSS (#824), head tags in fragments (#849) and the mapper's input locals (#878). 356 KB (was 352), batch 56, approved by the maintainer, 2026-12-24: measures 360,765 B: the compiler's scope resolver (free-names.ts, #1788 review) for defModel() options and server-only globals. 352 KB (was 348), batch 55, approved by the maintainer, 2026-12-23: measures 356,455 B: the @for row selector (#1301 P6), .exact and mouse-button modifiers (#832) and [(value.trim/.number/.lazy)] (#833), with room for lazy row wiring (#1301 P9). 348 KB (was 344), batch 52, approved by the maintainer, 2026-12-23: measures 354,395 B: handleTrace() (#1113), defineHandler's streaming `files` with its multipart parser and caps (#1610), and their typed docs. 344 KB (was 340), batch 50, approved by the maintainer, 2026-12-23: measures 348,234 B: route folders' generated ./$types (#1725) and destructured imported defProps types (#1716), with room for form.checklist (#1107). 340 KB (was 336), batch 48, approved by the maintainer, 2026-12-22: measures 344,628 B: clarusjs/forms/testing's mountForm() (#1759) and check's form() messages keys (#1758). 336 KB (was 332), batch 46, approved 2026-12-22: measures 341,163 B; layout fills reaching parent layouts, the context-provider check, the shared compile front, dev headers, concurrent loaders. 332 KB (was 328), batch 45: the scoped-CSS context warning, content ETags in serve, one-walk island encoding and the dev data-size warning, approved by the maintainer, 2026-12-22; measures 336,054 B. 328 KB (was 324), batch 43: #1717's server copy for shared() and #1715's factory type arguments on top of batch 42's migrate rewrite, approved by the maintainer, 2026-12-22; measures 332,060 B. 324 KB (was 320), batch 40: the runtime API epic #1623 (toRequest/sendResponse in clarusjs/node, the middleware, platform), approved by the maintainer, 2026-12-19; measured 326,517 B at #1624. 320 KB (was 316), plugin check reports and devtools panels (approved by the maintainer, 2026-12-18): check applying ctx.extend() and reporting clashes, ctx.devtools.panel(): 325,132 B. 316 KB (was 312), plugin stack review fixes (approved by the maintainer, 2026-12-18): value-safe env messages, per-side owners, checkPlugin() on all of dist/, deferred flat pages: 319,764 B. 312 KB (was 308), env contracts (approved by the maintainer, 2026-12-18): clarusjs/env, ctx.env and the server-start check: 317,733 B. 308 KB (was 304), plugin provide points (approved by the maintainer, 2026-12-18): app, useLocals() and ctx.provide: 312,926 B. 304 KB (was 302), plugin options (approved by the maintainer, 2026-12-18): ctx.extend() and mergeOptions(): 310,998 B. 302 KB (was 300), plugin generator (approved by the maintainer, 2026-12-18, up to 2 KB): clarusjs/plugin/testing's checkPlugin(): 308,716 B. 300 KB (was 298), batch 36 (approved by the maintainer, 2026-12-18): #905's client-route layout CSS, the forms fixes and the endpoint manifest's date/bigint mapping: 306,218 B
  expect(info.unpackedSize, `unpacked ${info.unpackedSize} B`).toBeLessThanOrEqual(1332 * 1024) // 1,332 KB (was 1,328), batch 70, approved by the maintainer, 2026-12-25: measures 1,361,357 B (#906, as above). 1,328 KB (was 1,312), batch 59, approved by the maintainer, 2026-12-24: measures 1,344,644 B: #1793 review fixes (foreign-store's scope-aware storeRead(), real-path checks for library components, which side ended a response). 1,312 KB (was 1,296), batch 56, approved by the maintainer, 2026-12-24: measures 1,329,527 B: the same as the tarball. 1,296 KB (was 1,280), batch 55, approved by the maintainer, 2026-12-23: measures 1,312,184 B: the same as the tarball. 1,280 KB (was 1,264), batch 52, approved by the maintainer, 2026-12-23: measures 1,304,367 B: the same as the tarball. 1,264 KB (was 1,256), batch 51, approved by the maintainer, 2026-12-23: measures 1,292,537 B: $slots (#1779), computed form values (#1011), page POST and fail() (#1754) and optimistic actions (#1106), each with its typed docs. 1,256 KB (was 1,248), batch 50, approved by the maintainer, 2026-12-23: measures 1,280,704 B: the same as the tarball. 1,248 KB (was 1,244), batch 49, approved by the maintainer, 2026-12-23: measures 1,275,541 B: field names from paths and nested form bodies (#1754), stable() (#1109), keyed row markers (#1753) and real-path scopes (#1742). 1,244 KB (was 1,236), batch 48, approved by the maintainer, 2026-12-22: measures 1,266,638 B: clarusjs/forms/testing's mountForm() (#1759) and check's form() messages keys (#1758). 1,236 KB (was 1,228), batch 47, approved by the maintainer, 2026-12-22: measures 1,258,454 B (main 1,253,045 B): check following typed context keys (#1749), the shared compile options (#1745), the dev quick-save re-read (#1743), the imported defProps type message (#1716) and f.submitted's typed docs (#1757). 1,228 KB (was 1,208), batch 46, approved 2026-12-22: measures 1,253,255 B, same cause as the tarball. 1,208 KB (was 1,192), for batch 44: main measures 1,220,598 B after batch 43 (10 B of room), approved by the maintainer, 2026-12-22. 1,192 KB (was 1,184), batch 42: #1689's clarusjs migrate for vite.config (cli/migrate-config.js, 4,188 B), approved by the maintainer, 2026-12-19; measures 1,215,110 B. 1,184 KB (was 1,168), batch 40: the runtime API epic #1623, approved by the maintainer, 2026-12-19; measured 1,199,696 B at #1624. 1,168 KB (was 1,160), batch 39: check's route-group and passed-attr warnings, csrf.trustedOrigins, head merge and forms' parsed output (approved by the maintainer, 2026-12-18; measures 1,193,729 B). 1,160 KB (was 1,152), plugin check reports and devtools panels (approved by the maintainer, 2026-12-18): check applying ctx.extend() and reporting clashes, ctx.devtools.panel(): 1,183,057 B. 1,152 KB (was 1,148), plugin types in apps (approved by the maintainer, 2026-12-18): .clarusjs/plugins.d.ts, check running plugin setup, the same-owner env rule: 1,177,447 B. 1,148 KB (was 1,144), devtools Plugins tab (approved by the maintainer, 2026-12-18): api.devtools.plugins() and its review fixes: 1,172,475 B. 1,144 KB (was 1,128), env contracts (approved by the maintainer, 2026-12-18): clarusjs/env, ctx.env and the server-start check: 1,167,773 B. 1,128 KB (was 1,120), plugin provide points (approved by the maintainer, 2026-12-18): app, useLocals() and ctx.provide: 1,150,648 B. 1,120 KB (was 1,112), plugin options (approved by the maintainer, 2026-12-18): ctx.extend() and mergeOptions(): 1,144,240 B. 1,112 KB (was 1,104), plugin generator (approved by the maintainer, 2026-12-18): clarusjs/plugin/testing's checkPlugin(): 1,135,354 B. 1,104 KB (was 1,096), batch 36 (approved by the maintainer, 2026-12-18): #905's client-route layout CSS, the forms fixes and the endpoint manifest's date/bigint mapping: 1,126,216 B, element-aware lint hints, check's declaration refresh and .well-known guards: 1,121,189 B. 1,092 KB (was 1,088), batch 35 (approved by the maintainer, 2026-12-17): #777's <icon [map]> (compiler, check and lint) and #1104's typed keys: 1,117,961 B. 1,088 KB (was 1,080), batch 34 (approved by the maintainer, 2026-12-17): #1111's @stability tags: 1,110,875 B. 1,080 KB (was 1,072), batch 33 (approved by the maintainer, 2026-12-17): #1642's document check: 1,100,983 B
}, 120_000) // npm pack takes over 5 s when every package's tests run at once, and 40 s on a loaded Windows runner

test('#197: sideEffects lists only the browser scripts that start work when loaded (bundlers drop the rest when unused)', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  const scripts = ['loader', 'router', 'fragments', 'navigation']
  expect(pkg.sideEffects).toEqual([...scripts.map((s) => `./src/runtime/${s}.ts`), ...scripts.map((s) => `./dist/runtime/${s}.js`)])
})

// @sveltejs/acorn-typescript: <script lang="ts"> (the acorn plugin Svelte parses TypeScript scripts with; compiler only).
test('dependencies are exactly acorn and @sveltejs/acorn-typescript (compiler) and commander (CLI): adding one is a deliberate change', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  expect(Object.keys(pkg.dependencies).sort()).toEqual(['@sveltejs/acorn-typescript', 'acorn', 'commander'])
})

test('the built package has clarusjs/forms, with its types', async () => {
  const forms = await import(`${dist}/forms/index.js`)
  expect(typeof forms.form).toBe('function')
  expect(typeof forms.connect).toBe('function')
  expect(readFileSync(`${dist}/forms/index.d.ts`, 'utf8')).toContain('export declare function form')
  expect(readFileSync(`${dist}/forms/testing.d.ts`, 'utf8')).toContain('export declare function mountForm') // tests only (#1759)
})

test('the built package has clarusjs/fetch, with its types, in its published exports', async () => {
  const fetchEntry = await import(`${dist}/fetch/index.js`)
  for (const name of ['resource', 'batch', 'json']) expect(typeof fetchEntry[name], name).toBe('function')
  expect(readFileSync(`${dist}/fetch/index.d.ts`, 'utf8')).toContain('export declare function resource')
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  expect(pkg.exports['./fetch']).toBe('./src/fetch/index.ts')
  expect(pkg.publishConfig.exports['./fetch']).toEqual({ types: './dist/fetch/index.d.ts', default: './dist/fetch/index.js' })
})

test('#1801: a production install leaves vite out: it is an optional peer, and what a built site runs never imports it', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  expect(pkg.peerDependenciesMeta?.vite?.optional).toBe(true)
  // clarusjs/node (cPanel's dist/app.cjs, clarusjs serve) and every file it imports: no vite, no compiler, no CLI
  const seen = new Set<string>()
  const banned: string[] = []
  const walk = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return
    seen.add(file)
    for (const m of readFileSync(file, 'utf8').matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
      const spec = m[1]!
      if (/^(vite|rolldown|lightningcss|acorn|@sveltejs\/acorn-typescript|commander)(\/|$)/.test(spec)) banned.push(`${file.slice(pkgDir.length + 1)} imports ${spec}`)
      if (spec.startsWith('.')) walk(resolve(dirname(file), spec))
    }
  }
  walk(resolve(pkgDir, pkg.publishConfig.exports['./node'].default))
  expect(seen.size).toBeGreaterThan(1)
  expect(banned).toEqual([])
})

test('#1801: `clarusjs serve` starts without vite: the CLI loads build-time commands only when they run', () => {
  const pkg = JSON.parse(readFileSync(`${pkgDir}/package.json`, 'utf8'))
  // what the CLI's entry loads at startup (static imports, followed): never vite, rolldown or lightningcss
  const seen = new Set<string>()
  const banned: string[] = []
  const walk = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return
    seen.add(file)
    for (const m of readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\b[^'"()]*?['"]([^'"]+)['"]/gm)) {
      const spec = m[1]!
      if (/^(vite|rolldown|lightningcss)(\/|$)/.test(spec)) banned.push(`${file.slice(pkgDir.length + 1)} imports ${spec}`)
      if (spec.startsWith('.')) walk(resolve(dirname(file), spec))
    }
  }
  walk(resolve(pkgDir, pkg.bin.clarusjs))
  expect(seen.size).toBeGreaterThan(0) // the entry was built
  expect(banned).toEqual([])
})

servedSuite()
