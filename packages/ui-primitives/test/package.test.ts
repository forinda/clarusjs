// The package: each behaviour its own small module (an island ships only what it imports), no dependencies.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import { expect, test } from 'vitest'

const KB = 1024
// drag-drop.js (#684): 1.5 KB. Pointer and keyboard dragging between zones, with its spoken announcements and a default
// status region for them, measured at 1438 B; under 1 KB only by leaving announcements to each app (docs/decisions.md).
// Outside the index (imported as '@clarusjs/ui-primitives/drag-drop.js'), so the 3 KB for all of them is unchanged.
// virtual-grid.js (#688, #689): 1.25 KB. Two axes, WAI-ARIA's grid keys and right to left, measured at 1058 B; under 1 KB
// only without its optional PageUp/PageDown and its range dedupe (docs/decisions.md). Outside the index too.
const BUDGET: Record<string, number> = { 'drag-drop': 1.5 * KB, 'virtual-grid': 1.25 * KB }
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const modules = ['roving-focus', 'typeahead', 'dismiss', 'transition', 'focus-return', 'position', 'toast', 'sidebar', 'resize-column', 'date-segments', 'drag-drop', 'swipe', 'virtual-list', 'virtual-grid', 'virtual-keyboard']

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

test('size budget: each behaviour ≤ 1 KB gzip (drag-drop 1.5 KB, virtual-grid 1.25 KB), all of them ≤ 3 KB', async () => {
  const each = Object.fromEntries(await Promise.all(modules.map(async (m) => [m, await size(`../src/${m}.ts`)])))
  for (const [m, bytes] of Object.entries(each)) expect(bytes, `${m}: ${bytes} B gzip`).toBeLessThanOrEqual(BUDGET[m] ?? KB)
  const all = await size('../src/index.ts')
  expect(all, `all: ${all} B gzip`).toBeLessThanOrEqual(3 * KB)
  console.log('ui-primitives sizes (B gzip):', JSON.stringify({ ...each, all }))
  // The guide and the README state how many the index holds and their size together: measured here, so they stay true.
  const index = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8').match(/^export /gm)!.length
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
  const claim = `all ${words[index]}: about ${(all / KB).toFixed(1)} KB gzip`
  for (const doc of ['../README.md', '../../docs/src/pages/guide/ui-primitives.md']) expect(readFileSync(new URL(doc, import.meta.url), 'utf8'), doc).toContain(claim)
}, 60_000)

test('#724: TypeScript source, and the documented .js paths still resolve to it (exports)', () => {
  const at = (spec: string) => import.meta.resolve(spec).replace(/^file:\/\//, '')
  expect(at('@clarusjs/ui-primitives')).toMatch(/\/src\/index\.ts$/)
  expect(at('@clarusjs/ui-primitives/resize-column.js')).toMatch(/\/src\/resize-column\.ts$/)
  expect(at('@clarusjs/ui-primitives/drag-drop.js')).toMatch(/\/src\/drag-drop\.ts$/)
  expect(at('@clarusjs/ui-primitives/dialog.tscl')).toMatch(/\/src\/dialog\.tscl$/) // parts by their own name, as before
  // No generated declarations to ship or to drift: the source is the types
  expect(pkg.scripts.prepack).toBeUndefined()
})
