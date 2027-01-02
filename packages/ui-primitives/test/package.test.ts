// The package: each behaviour its own small module (an island ships only what it imports), no dependencies.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import { expect, test } from 'vitest'

const KB = 1024
// drag-drop.js (#684): 1.5 KB. Pointer and keyboard dragging between zones, with its spoken announcements and a default
// status region for them, measured at 1438 B; under 1 KB only by leaving announcements to each app (docs/decisions.md).
// Outside the index (imported as '@clarusjs/ui-primitives/drag-drop.js'), so the 3 KB for all of them is unchanged.
// virtual-grid.js (#688, #689): 1.25 KB. Two axes, WAI-ARIA's grid keys and right to left, measured at 1058 B; under 1 KB
// only without its optional PageUp/PageDown and its range dedupe (docs/decisions.md). Outside the index too.
// roving-focus.js: 1.1 KB (was 1 KB). Batch 51, active-descendant mode (#1261): focus stays on a list or a combobox's
// input while the arrows move aria-activedescendant and data-highlighted, measured at 1,069 B; approved by the
// maintainer, 2026-12-23.
// drag-drop.js 1.5 KB + 64 (was 1.5 KB): batch 106, a keyboard pick-up cancelled when focus leaves the held item and
// cleaned up when stopped mid-drag (#2042), approved by the maintainer, 2026-12-30; measured at 1,565 B.
// roving-focus.js 1.1 KB + 32 (was 1.1 KB): batch 106, hidden items skipped while a hidden group keeps its current
// item (#2039 and its review), approved by the maintainer, 2026-12-30; measured at 1,147 B.
// menu-keys.js 2.5 KB + 128 (#2250, a budget it didn't have): the menus' shared keyboard (arrows, typeahead, submenus,
// Escape), shipped by every menu part and public through ./*.js; set at its size then, measured at 2,602 B.
const BUDGET: Record<string, number> = { 'drag-drop': 1.5 * KB + 64, 'virtual-grid': 1.25 * KB, 'roving-focus': 1.1 * KB + 32, 'virtual-list': 1.1 * KB, 'menu-keys': 2.5 * KB + 128 }
// virtual-list 1.1 KB (was 1 KB): batch 60 review, data-cl-still kept until a batch's effects ran, an app's own kept, cleared when onRange throws (#912), approved by the maintainer, 2026-12-24; measures 1,054 B.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const modules = ['roving-focus', 'typeahead', 'dismiss', 'transition', 'focus-return', 'position', 'toast', 'sidebar', 'resize-column', 'date-segments', 'drag-drop', 'swipe', 'virtual-list', 'virtual-grid', 'virtual-keyboard', 'calendar-grid', 'tooltip-trigger', 'tree', 'menu-keys']

/** A module as a browser bundle gets it: minified, gzipped. clarusjs's runtime is every island's already: not counted. */
async function size(entry: string): Promise<number> {
  const out = await build({
    logLevel: 'silent', configFile: false,
    build: { write: false, minify: true, lib: { entry: new URL(entry, import.meta.url).pathname, formats: ['es'], fileName: 'x' }, rollupOptions: { external: [/^clarusjs/] } },
  }) as { output: { code?: string }[] }[]
  return gzipSync([out].flat()[0]!.output[0]!.code!, { level: 9 }).length
}

test('no dependencies: clarusjs is a peer, and nothing else is needed at runtime', () => {
  expect(pkg.dependencies ?? {}).toEqual({})
  expect(Object.keys(pkg.peerDependencies)).toEqual(['clarusjs'])
})

test('size budget: each behaviour ≤ 1 KB gzip (drag-drop 1.5 KB + 64, virtual-grid 1.25 KB), all of them ≤ 3.5 KB + 384', async () => {
  const each = Object.fromEntries(await Promise.all(modules.map(async (m) => [m, await size(`../src/${m}.ts`)])))
  for (const [m, bytes] of Object.entries(each)) expect(bytes, `${m}: ${bytes} B gzip`).toBeLessThanOrEqual(BUDGET[m] ?? KB)
  const all = await size('../src/index.ts')
  // 3 KB + 64 (was 3 KB): batch 36, rovingFocus settling again when a @for changes its items (#844), approved by the
  // maintainer, 2026-12-17; the batch measures 3,108 B.
  // 3 KB + 160 (was 3 KB + 64): batch 50, position()'s boundary and padding (#1258), approved by the maintainer,
  // 2026-12-23; measured at 3,211 B.
  // 3.5 KB (was 3 KB + 160): batch 50, toasts that load and change in place, toast.promise and named toasters (#1257),
  // approved by the maintainer, 2026-12-23; measured at 3,483 B.
  // 3.5 KB + 128 (was 3.5 KB): batch 51, rovingFocus's active-descendant mode and typeahead's current (#1261), approved
  // by the maintainer, 2026-12-23; measured at 3,679 B.
  // 3.5 KB + 320 (was 3.5 KB + 128): batch 106, hidden items skipped (#2039), a handled Escape respected (#2041),
  // position() following size changes (#2044), typeahead leaving fields alone (#2045) and a toast's own duration kept
  // (#2046), approved by the maintainer, 2026-12-30; measured at 3,854 B.
  // 3.5 KB + 384 (was 3.5 KB + 320): batch 106 review, a hidden group keeping its current item (#2039) and a toast's
  // given duration recorded (#2046), approved by the maintainer, 2026-12-30; measured at 3,931 B.
  expect(all, `all: ${all} B gzip`).toBeLessThanOrEqual(3.5 * KB + 384)
  console.log('ui-primitives sizes (B gzip):', JSON.stringify({ ...each, all }))
  // The guide and the README state how many the index holds and their size together: measured here, so they stay true.
  const index = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8').match(/^export /gm)!.length
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
  const claim = `all ${words[index]}: about ${(all / KB).toFixed(1)} KB gzip`
  for (const doc of ['../README.md', '../../docs/src/pages/guide/ui-primitives.md']) expect(readFileSync(new URL(doc, import.meta.url), 'utf8'), doc).toContain(claim)
}, 60_000)

test('#1202: the README names every part, every behaviour module and every export of the index', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const src = readdirSync(new URL('../src/', import.meta.url))
  // The parts' own helpers (their contexts, the date and time fields' segment arithmetic) aren't behaviours to list.
  const helpers = ['index.ts', 'checkbox-group-key.ts', 'nav-menu-key.ts', 'date-segments.ts', 'menu-keys.ts', 'slot-copy.ts', 'compose-rows.ts']
  const parts = src.filter((f) => f.endsWith('.tscl')).map((f) => '`' + f.slice(0, -'.tscl'.length) + '`')
  const behaviours = src.filter((f) => f.endsWith('.ts') && !helpers.includes(f)).map((f) => '`' + f.slice(0, -'.ts'.length) + '.js`')
  for (const name of [...parts, ...behaviours]) expect(readme, name).toContain(name)
  const index = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  for (const name of [...index.matchAll(/^export \{([^}]+)\}/gm)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()))) {
    expect(readme, name).toMatch(new RegExp('`' + name + '[`(]'))
  }
})

test('#724: TypeScript source, and the documented .js paths still resolve to it (exports)', () => {
  const at = (spec: string) => import.meta.resolve(spec).replace(/^file:\/\//, '')
  expect(at('@clarusjs/ui-primitives')).toMatch(/\/src\/index\.ts$/)
  expect(at('@clarusjs/ui-primitives/resize-column.js')).toMatch(/\/src\/resize-column\.ts$/)
  expect(at('@clarusjs/ui-primitives/drag-drop.js')).toMatch(/\/src\/drag-drop\.ts$/)
  expect(at('@clarusjs/ui-primitives/dialog.tscl')).toMatch(/\/src\/dialog\.tscl$/) // parts by their own name, as before
  // No generated declarations to ship or to drift: the source is the types
  expect(pkg.scripts.prepack).toBeUndefined()
})

// #2196: only the documented modules are exports: the root, every part (x.tscl) and the behaviours the docs import by
// path. A helper the parts share (menu-keys, compose-rows, slot-copy…) is free to change, so it doesn't resolve.
test('#2196: internal modules are not exports', () => {
  // The behaviour modules the README names (`x.js`), every one an export (#2255 review: the narrowed map left out five)
  const documented = [...new Set([...readFileSync(new URL('../README.md', import.meta.url), 'utf8').matchAll(/\(`([a-z-]+)\.js`\)/g)].map((m) => m[1]!))].sort()
  expect(documented).toContain('toast')
  for (const name of documented) expect(import.meta.resolve(`@clarusjs/ui-primitives/${name}.js`)).toMatch(new RegExp(`/src/${name}\\.ts$`))
  for (const name of ['menu-keys.js', 'compose-rows.js', 'slot-copy.js', 'index.ts', 'menu-keys.ts'])
    expect(() => import.meta.resolve(`@clarusjs/ui-primitives/${name}`), name).toThrow()
  expect(Object.keys(pkg.exports).slice(2).sort()).toEqual(documented.map((n) => `./${n}.js`))
  expect(Object.keys(pkg.exports).slice(0, 2)).toEqual(['.', './*.tscl'])
})
