// clarusjs/icons: icons from the Iconify sets a project installs (@iconify-json/<set>), for <icon> and the editor.
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { iconModule, iconNames, iconSets, iconSvg, resolveIcon } from '../src/icons.ts'

/** A project with the given sets installed; returns a page file inside it. */
function project(sets: Record<string, object>): { root: string; file: string } {
  const root = mkdtempSync(join(tmpdir(), 'cl-icons-'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ devDependencies: Object.fromEntries(Object.keys(sets).map((s) => [`@iconify-json/${s}`, '*'])) }))
  for (const [prefix, data] of Object.entries(sets)) install(root, prefix, data)
  mkdirSync(join(root, 'src/pages'), { recursive: true })
  return { root, file: join(root, 'src/pages/index.tscl') }
}
function install(root: string, prefix: string, data: object): void {
  const dir = join(root, 'node_modules/@iconify-json', prefix)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `@iconify-json/${prefix}`, version: '1.0.0', exports: { './icons.json': './icons.json', './package.json': './package.json' } }))
  writeFileSync(join(dir, 'icons.json'), JSON.stringify({ prefix, ...data }))
}
const TEST = {
  info: { name: 'Test', total: 3 },
  width: 24,
  height: 24,
  icons: { rocket: { body: '<path d="M1 1"/>' }, wide: { body: '<path/>', width: 48 } },
  aliases: { ship: { parent: 'rocket' }, flipped: { parent: 'rocket', hFlip: true } },
}

test('an icon by set:name, with the set defaults, its own size, and aliases', () => {
  const { file } = project({ test: TEST })
  expect(resolveIcon('test:rocket', file)).toEqual({ data: { body: '<path d="M1 1"/>', width: 24, height: 24, left: 0, top: 0 } })
  expect(resolveIcon('test:wide', file)).toEqual({ data: { body: '<path/>', width: 48, height: 24, left: 0, top: 0 } })
  expect(resolveIcon('test:ship', file)).toEqual(resolveIcon('test:rocket', file))
})

test('a set without sizes uses 16×16, as Iconify does', () => {
  const { file } = project({ small: { icons: { dot: { body: '<circle/>' } } } })
  expect(resolveIcon('small:dot', file)).toEqual({ data: { body: '<circle/>', width: 16, height: 16, left: 0, top: 0 } })
})

test('a missing icon suggests the closest names; a missing set says so', () => {
  const { file } = project({ test: TEST })
  expect(resolveIcon('test:rockt', file)).toEqual({ missing: 'icon', set: 'test', suggestions: ['rocket'] })
  expect(resolveIcon('nope:x', file)).toEqual({ missing: 'set', set: 'nope' })
})

test('a set installed after a miss is found (misses are not cached)', () => {
  const { root, file } = project({ test: TEST })
  expect(resolveIcon('late:x', file)).toEqual({ missing: 'set', set: 'late' })
  install(root, 'late', { icons: { x: { body: '<g/>' } } })
  expect(resolveIcon('late:x', file)).toMatchObject({ data: { body: '<g/>' } })
})

test('sets are found from the nearest package.json above the file', () => {
  const outer = project({})
  const inner = join(outer.root, 'packages/site')
  mkdirSync(join(inner, 'src/pages'), { recursive: true })
  writeFileSync(join(inner, 'package.json'), '{}')
  install(inner, 'test', TEST)
  expect(resolveIcon('test:rocket', join(inner, 'src/pages/a.tscl'))).toMatchObject({ data: { width: 24 } })
  expect(resolveIcon('test:rocket', outer.file)).toEqual({ missing: 'set', set: 'test' })
})

test('installed sets and their icon names, for the editor', () => {
  const { file } = project({ test: TEST })
  expect(iconSets(file)).toEqual([{ prefix: 'test', name: 'Test', total: 3 }])
  expect(iconNames('test', file)).toEqual(['flipped', 'rocket', 'ship', 'wide'])
  expect(iconNames('nope', file)).toEqual([])
})

// #2137: flipped and rotated aliases, drawn as Iconify's own renderers draw them: the body in a <g transform>, the
// view box moved to 0 0 by a flip and turned by an odd quarter turn
test('flipped and rotated aliases, as Iconify draws them', () => {
  const at = (body: string, width = 24, height = 24, left = 0, top = 0) => ({ data: { body, width, height, left, top } })
  const path = '<path d="M1 1"/>'
  const { file } = project({
    test: {
      width: 24,
      height: 24,
      icons: { rocket: { body: path }, wide: { body: '<path/>', width: 48 }, off: { body: '<path/>', left: 2, top: 3, width: 20, height: 18 } },
      aliases: {
        h: { parent: 'rocket', hFlip: true },
        v: { parent: 'rocket', vFlip: true },
        hv: { parent: 'rocket', hFlip: true, vFlip: true },
        r1: { parent: 'rocket', rotate: 1 },
        r2: { parent: 'rocket', rotate: 2 },
        r3: { parent: 'rocket', rotate: 3 },
        'wide-r1': { parent: 'wide', rotate: 1 },
        'wide-r3': { parent: 'wide', rotate: 3 },
        'off-h': { parent: 'off', hFlip: true },
        'off-v': { parent: 'off', vFlip: true },
        'h-again': { parent: 'h', hFlip: true },
        'r1-r3': { parent: 'r1', rotate: 3 },
        'h-r1': { parent: 'h', rotate: 1 },
      },
    },
  })
  expect(resolveIcon('test:h', file)).toEqual(at(`<g transform="translate(24 0) scale(-1 1)">${path}</g>`))
  expect(resolveIcon('test:v', file)).toEqual(at(`<g transform="translate(0 24) scale(1 -1)">${path}</g>`))
  expect(resolveIcon('test:hv', file)).toEqual(at(`<g transform="rotate(180 12 12)">${path}</g>`))
  expect(resolveIcon('test:r1', file)).toEqual(at(`<g transform="rotate(90 12 12)">${path}</g>`))
  expect(resolveIcon('test:r2', file)).toEqual(at(`<g transform="rotate(180 12 12)">${path}</g>`))
  expect(resolveIcon('test:r3', file)).toEqual(at(`<g transform="rotate(-90 12 12)">${path}</g>`))
  // a quarter turn swaps the box's sides
  expect(resolveIcon('test:wide-r1', file)).toEqual(at('<g transform="rotate(90 12 12)"><path/></g>', 24, 48))
  expect(resolveIcon('test:wide-r3', file)).toEqual(at('<g transform="rotate(-90 24 24)"><path/></g>', 24, 48))
  // a flip takes the box's offset into the transform
  expect(resolveIcon('test:off-h', file)).toEqual(at('<g transform="translate(22 -3) scale(-1 1)"><path/></g>', 20, 18))
  expect(resolveIcon('test:off-v', file)).toEqual(at('<g transform="translate(-2 21) scale(1 -1)"><path/></g>', 20, 18))
  // along a chain, flips cancel out and turns add up
  expect(resolveIcon('test:h-again', file)).toEqual(at(path))
  expect(resolveIcon('test:r1-r3', file)).toEqual(at(path))
  expect(resolveIcon('test:h-r1', file)).toEqual(at(`<g transform="rotate(90 12 12) translate(24 0) scale(-1 1)">${path}</g>`))
})

test('a flipped icon keeps its <defs> outside the transform, as Iconify does', () => {
  const body = '<defs><linearGradient id="a"/></defs><path fill="url(#a)"/>'
  const { file } = project({ test: { width: 24, height: 24, icons: { g: { body } }, aliases: { 'g-h': { parent: 'g', hFlip: true } } } })
  expect(resolveIcon('test:g-h', file)).toMatchObject({ data: { body: '<defs><linearGradient id="a"/></defs><g transform="translate(24 0) scale(-1 1)"><path fill="url(#a)"/></g>' } })
})

test('iconSvg: a standalone <svg> for an icon (the editor previews it)', () => {
  const data = { body: '<path/>', width: 48, height: 24, left: 2, top: 3 }
  expect(iconSvg(data, 'width="48"')).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 3 48 24" width="48"><path/></svg>')
})

test("names of built-in object properties aren't icons (constructor, toString, __proto__)", () => {
  const { file } = project({ test: TEST })
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(resolveIcon(`test:${name}`, file), name).toMatchObject({ missing: 'icon' })
  expect(iconNames('test', file)).not.toContain('constructor')
})

test('a set that changes on disk is read again (a long dev session, a pnpm update)', () => {
  const { root, file } = project({ test: TEST })
  expect(resolveIcon('test:rocket', file)).toMatchObject({ data: { body: '<path d="M1 1"/>' } })
  install(root, 'test', { ...TEST, icons: { ...TEST.icons, rocket: { body: '<rect/>' } } })
  const path = join(root, 'node_modules/@iconify-json/test/icons.json')
  const later = new Date(Date.now() + 5000)
  utimesSync(path, later, later)
  expect(resolveIcon('test:rocket', file)).toMatchObject({ data: { body: '<rect/>' } })
})

test('#2135 iconModule: the text of the module an <icon [map]> imports, resolved as the app resolves it', () => {
  const { root, file } = project({})
  const w = (path: string, text: string) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text) }
  w('src/pages/icons.ts', 'export const A = {}')
  w('src/lib/nav-icons.ts', 'export const B = {}')
  w('src/lib/group/index.ts', 'export const C = {}')
  w('node_modules/some-theme/package.json', JSON.stringify({ name: 'some-theme', exports: { './icons.ts': './icons.ts' } }))
  w('node_modules/some-theme/icons.ts', 'export const D = {}')
  const aliases = [{ find: '~/', replacement: join(root, 'src') + '/' }]
  expect(iconModule('./icons.ts', file)).toBe('export const A = {}')
  expect(iconModule('./icons', file)).toBe('export const A = {}') // extensionless
  expect(iconModule('./icons.js', file)).toBe('export const A = {}') // .js for its .ts, as TypeScript writes it
  expect(iconModule('~/lib/nav-icons', file, aliases)).toBe('export const B = {}')
  expect(iconModule('../lib/group', file)).toBe('export const C = {}') // a folder's index
  expect(iconModule('some-theme/icons.ts', file)).toBe('export const D = {}')
  expect(iconModule('./nowhere', file)).toBeUndefined()
  // #2138 review: /src/… from the project root, as Vite reads it; an alias to a package; a package's import condition
  expect(iconModule('/src/lib/nav-icons.ts', file)).toBe('export const B = {}')
  w('node_modules/map-pkg/package.json', JSON.stringify({ name: 'map-pkg', exports: { './plain': { types: './plain.d.ts', require: './plain.cjs', import: './plain.mjs' }, './only': { import: './only.mjs' }, './sub/*': './sub/*.ts' } }))
  w('node_modules/map-pkg/plain.mjs', 'export const E = {}')
  w('node_modules/map-pkg/plain.cjs', 'exports.E = {}')
  w('node_modules/map-pkg/only.mjs', 'export const F = {}')
  w('node_modules/map-pkg/sub/g.ts', 'export const G = {}')
  w('node_modules/@scope/maps/package.json', JSON.stringify({ name: '@scope/maps', module: './esm.js', main: './cjs.js' }))
  w('node_modules/@scope/maps/esm.js', 'export const H = {}')
  expect(iconModule('map-pkg/plain', file)).toBe('export const E = {}')
  expect(iconModule('map-pkg/only', file)).toBe('export const F = {}')
  expect(iconModule('map-pkg/sub/g', file)).toBe('export const G = {}')
  expect(iconModule('@scope/maps', file)).toBe('export const H = {}')
  expect(iconModule('alias/plain', file, [{ find: 'alias', replacement: 'map-pkg' }])).toBe('export const E = {}')
  expect(iconModule('map-pkg/missing', file)).toBeUndefined()
  expect(iconModule('~/lib/nav-icons', file)).toBeUndefined() // no alias given: not a path
})
