// Icons from the Iconify sets a project installs (`pnpm add -D @iconify-json/lucide`), for `<icon name="set:name" />`.
// Node only: the build, `clarusjs check`, the editor and the MCP server pass `resolveIcon` to the compiler, which stays
// pure. Nothing here reaches a browser.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { resolveAlias } from './vite/aliases.ts'

/**
 * An icon as the compiler draws it: its SVG body and its box (`viewBox="left top width height"`).
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export type IconData = { body: string; width: number; height: number; left: number; top: number }

/**
 * What a lookup found: the icon, or what's missing (the set, or the icon in it, with the closest names).
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export type IconLookup = { data: IconData } | { missing: 'set'; set: string } | { missing: 'icon'; set: string; suggestions: string[] }

type IconJson = { body?: string; width?: number; height?: number; left?: number; top?: number; parent?: string; hFlip?: boolean; vFlip?: boolean; rotate?: number }
type SetJson = { prefix: string; info?: { name?: string; total?: number }; icons: Record<string, IconJson>; aliases?: Record<string, IconJson>; width?: number; height?: number; left?: number; top?: number }

// By icons.json path, with its modification time: a set changed on disk (an update while dev runs) is read again.
// Misses aren't kept, so a set installed later is found.
const sets = new Map<string, { mtime: number; data: SetJson }>()

/** The folder of the nearest package.json above `file`: where its icon sets are installed. */
function packageDir(file: string): string {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) return dir
    if (dirname(dir) === dir) return dirname(file)
  }
}

function loadSet(set: string, fromFile: string): SetJson | undefined {
  const dir = packageDir(fromFile)
  let path: string
  try {
    path = createRequire(join(dir, 'package.json')).resolve(`@iconify-json/${set}/icons.json`)
  } catch {
    return undefined
  }
  const mtime = statSync(path).mtimeMs
  const cached = sets.get(path)
  if (cached?.mtime === mtime) return cached.data
  const data = JSON.parse(readFileSync(path, 'utf8')) as SetJson
  sets.set(path, { mtime, data })
  return data
}

/** Edit distance, for "did you mean". */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}

/**
 * The icon `set:name` (Iconify naming), from the sets installed for the package `fromFile` is in. An alias that flips
 * or rotates its icon has the transform in its body, as Iconify draws it.
 * @example
 * resolveIcon('lucide:rocket', '/app/src/pages/index.tscl') // { data: { body: '<path …/>', width: 24, … } }
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export function resolveIcon(name: string, fromFile: string): IconLookup {
  const colon = name.indexOf(':')
  const set = colon === -1 ? name : name.slice(0, colon)
  const icon = colon === -1 ? '' : name.slice(colon + 1)
  const data = loadSet(set, fromFile)
  if (!data) return { missing: 'set', set }
  // Own keys only: a name like constructor or __proto__ isn't an icon.
  const all: Record<string, IconJson> = Object.assign(Object.create(null), data.aliases, data.icons)
  const own = (n: string): IconJson | undefined => (Object.hasOwn(all, n) ? all[n] : undefined)
  const first = own(icon)
  if (!first) {
    const suggestions = Object.keys(all)
      .map((n) => [n, distance(icon, n)] as const)
      .filter(([n, d]) => d <= Math.max(2, Math.floor(n.length / 3)))
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([n]) => n)
    return { missing: 'icon', set, suggestions }
  }
  // An alias takes its parent's body and fills in what it doesn't set itself (chains included). Flips and turns add up
  // along the chain instead (#2137), as Iconify merges them: a flip twice is none, turns are quarter turns.
  let found: IconJson = first
  let merged: IconJson = { ...found }
  let hFlip = !!found.hFlip
  let vFlip = !!found.vFlip
  let rotate = found.rotate ?? 0
  for (let depth = 0; found.parent && depth < 10; depth++) {
    const parent = own(found.parent)
    if (!parent) break
    merged = { ...parent, ...merged, parent: parent.parent }
    found = parent
    hFlip = hFlip !== !!parent.hFlip
    vFlip = vFlip !== !!parent.vFlip
    rotate += parent.rotate ?? 0
  }
  return {
    data: transformed(merged.body ?? '', {
      width: merged.width ?? data.width ?? 16,
      height: merged.height ?? data.height ?? 16,
      left: merged.left ?? data.left ?? 0,
      top: merged.top ?? data.top ?? 0,
    }, hFlip, vFlip, rotate),
  }
}

/**
 * An icon's body and box with its flips and turns applied, as Iconify's iconToSVG() does (#2137): the body in a
 * `<g transform>`, its `<defs>` kept outside it; a flip moves the box to 0 0, an odd quarter turn swaps its sides.
 */
function transformed(body: string, box: { width: number; height: number; left: number; top: number }, hFlip: boolean, vFlip: boolean, rotate: number): IconData {
  const out: string[] = []
  if (hFlip && vFlip) rotate += 2
  else if (hFlip || vFlip) {
    out.push(hFlip ? `translate(${box.width + box.left} ${-box.top}) scale(-1 1)` : `translate(${-box.left} ${box.height + box.top}) scale(1 -1)`)
    box = { ...box, left: 0, top: 0 }
  }
  rotate = ((rotate % 4) + 4) % 4
  const { width: w, height: h, left: l, top: t } = box
  if (rotate === 1) out.unshift(`rotate(90 ${h / 2 + t} ${h / 2 + t})`)
  if (rotate === 2) out.unshift(`rotate(180 ${w / 2 + l} ${h / 2 + t})`)
  if (rotate === 3) out.unshift(`rotate(-90 ${w / 2 + l} ${w / 2 + l})`)
  if (rotate % 2) box = { width: h, height: w, left: t, top: l }
  if (out.length) {
    let defs = ''
    const rest = body.replace(/<defs\b[^>]*>([\s\S]*?)<\/defs\s*>/g, (_, inner: string) => ((defs += inner.trim()), ''))
    body = (defs ? `<defs>${defs}</defs>` : '') + `<g transform="${out.join(' ')}">${rest}</g>`
  }
  return { body, ...box }
}

/**
 * The icon sets installed for the package `fromFile` is in (its `@iconify-json/*` dependencies, and those in its
 * node_modules), for the editor's completion.
 * @example
 * iconSets('/app/src/pages/index.tscl') // [{ prefix: 'lucide', name: 'Lucide', total: 1600 }]
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export function iconSets(fromFile: string): { prefix: string; name: string; total: number }[] {
  const dir = packageDir(fromFile)
  const names = new Set<string>()
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>
    for (const deps of [pkg.dependencies, pkg.devDependencies]) for (const d of Object.keys(deps ?? {})) if (d.startsWith('@iconify-json/')) names.add(d.slice(14))
  } catch {}
  try {
    for (const d of readdirSync(join(dir, 'node_modules/@iconify-json'))) names.add(d)
  } catch {}
  const out: { prefix: string; name: string; total: number }[] = []
  for (const prefix of [...names].sort()) {
    const data = loadSet(prefix, fromFile)
    if (data) out.push({ prefix, name: data.info?.name ?? prefix, total: data.info?.total ?? Object.keys(data.icons).length })
  }
  return out
}

/**
 * The names in an installed set (icons and aliases, sorted); none when it isn't installed.
 * @example
 * iconNames('lucide', '/app/src/pages/index.tscl') // ['a-arrow-down', …, 'rocket', …]
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export function iconNames(set: string, fromFile: string): string[] {
  const data = loadSet(set, fromFile)
  return data ? Object.keys({ ...data.icons, ...data.aliases }).sort() : []
}

/**
 * A standalone `<svg>` for an icon, with extra attributes (`'width="48"'`); the editor's hover preview uses it.
 * @example
 * iconSvg(data, 'width="48" height="48"') // '<svg xmlns="…" viewBox="0 0 24 24" width="48" height="48">…</svg>'
 * @stability stable
 * @see https://clarusjs.com/guide/icons
 */
export function iconSvg(data: IconData, attrs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${data.left} ${data.top} ${data.width} ${data.height}"${attrs ? ' ' + attrs : ''}>${data.body}</svg>`
}

/**
 * The file iconModule() reads (#2135), resolved as the app's imports are (relative, aliases, /src/…, packages).
 * @internal the Vite plugin watches it
 */
export function iconModuleFile(specifier: string, fromFile: string, aliases: { find: string; replacement: string; exact?: boolean }[] = []): string | undefined {
  const file = (path: string) => { try { return statSync(path).isFile() } catch { return false } }
  const find = (base: string) => [base, base.replace(/\.(m?)js$/, '.$1ts'), ...['.ts', '.mts', '.js', '.mjs', '/index.ts', '/index.js'].map((ext) => base + ext)].find(file)
  // an alias's target: a path, or a package name, resolved as that package (#2138 review)
  const spec = resolveAlias(specifier, aliases) ?? specifier
  if (spec.startsWith('.')) return find(resolve(dirname(fromFile), spec))
  // /src/… from the project root, as Vite reads it
  if (isAbsolute(spec)) return find(spec) ?? (spec[0] === '/' ? find(packageDir(fromFile) + spec) : undefined)
  return packageFile(spec, packageDir(fromFile), file)
}

// A package's file for an import of `spec`: exports by import/module/node/default, else module or main (#2138 review).
// ponytail: no `imports` field or app conditions; upgrade path: Vite's resolver (async: a compile can't call it).
function packageFile(spec: string, from: string, file: (path: string) => boolean): string | undefined {
  const [, name = '', sub = ''] = /^((?:@[^/]+\/)?[^/]+)(\/.*)?$/.exec(spec.replace(/\\/g, '/')) ?? [] // an alias's, on Windows: \
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, 'node_modules', name)
    if (file(join(at, 'package.json'))) {
      const { exports: e, module, main } = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'))
      // a target by its conditions, in their order (an array's items too: keys 0, 1…), * filled
      const pick = (t: unknown, star: string): string | undefined => typeof t === 'string' ? t.replace('*', star)
        : t && typeof t === 'object' ? Object.entries(t).flatMap(([k, v]) => (/^(\d+|import|module|node|default)$/.test(k) ? [pick(v, star)] : [])).find(Boolean) : undefined
      const map = Object.keys(e ?? {}).some((k) => k[0] === '.') ? e : { '.': e }
      const key = '.' + sub
      const hit = e === undefined ? [sub ? key : module ?? main ?? './index.js'] : key in map ? [pick(map[key], '')]
        : Object.entries(map).flatMap(([k, v]) => { const [a = '', b] = k.split('*'); return b !== undefined && key.startsWith(a) && key.endsWith(b) && key.length >= a.length + b.length ? [pick(v, key.slice(a.length, key.length - b.length))] : [] })
      const path = hit[0] && join(at, hit[0])
      return path && file(path) ? path : undefined
    }
    if (dirname(dir) === dir) return undefined
  }
}

/**
 * The text of the module an `<icon [map]>` imports its map from (#2135), for the compiler's `iconModule` option; the
 * compiler reads the map's object literal from it and never runs the module. Undefined when there's no such module.
 * @example
 * iconModule('./icons.ts', '/app/src/nav.tscl')
 * @stability stable
 * @see https://clarusjs.com/guide/icons#picking-from-a-map
 */
export function iconModule(specifier: string, fromFile: string, aliases?: { find: string; replacement: string; exact?: boolean }[]): string | undefined {
  const path = iconModuleFile(specifier, fromFile, aliases)
  return path === undefined ? undefined : readFileSync(path, 'utf8')
}
