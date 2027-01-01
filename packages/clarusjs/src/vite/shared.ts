// Paths, names and small helpers the plugin's modules share: where its runtime files are, the dev URL of a component,
// entry and output names, scope ids.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { scopeId } from '../compiler/index.ts'
import { iconModuleFile, resolveIcon } from '../icons.ts'

/** <icon> names, found in the sets installed for the package `file` is in (clarusjs/icons). */
export const iconsFor = (file: string) => (name: string) => resolveIcon(name, file)

/** The modules <icon [map]>s import their maps from (#2135), resolved through the app's aliases; `seen` hears each file. */
export const iconModulesFor = (file: string, aliases: () => { find: string; replacement: string; exact?: boolean }[], seen?: (path: string) => void) => (spec: string) => {
  const path = iconModuleFile(spec, file, aliases())
  if (path === undefined) return undefined
  seen?.(path)
  return readFileSync(path, 'utf8')
}

// From src/ (workspace, tests) our siblings are .ts files; from the published dist/ they are .js.
export const ext = import.meta.url.endsWith('.ts') ? '.ts' : '.js'
export const here = (path: string) => fileURLToPath(new URL(path + ext, import.meta.url))
export const ENTRY = 'virtual:clarusjs/server-entry'
// Every view registered (#2153): imported by the page server and by each of the entries option's files, first.
export const VIEWS_ENTRY = 'virtual:clarusjs/views'
// An entries option's file (#2153), as the server build's input: the views, then the file.
export const OWN_ENTRY = 'virtual:clarusjs/entry:'

/**
 * Dev URL of a component's client module: root-relative, or Vite's /@fs/ form for files outside the root. Always with
 * forward slashes (`/@fs/C:/libs/c.tscl` on Windows). `path`: the platform's (a parameter for tests). @internal
 */
export function clientUrlFor(root: string, file: string, path: Pick<typeof import('node:path'), 'relative' | 'isAbsolute' | 'sep'> = { relative, isAbsolute, sep }): string {
  const rel = path.relative(root, file)
  const slashes = (p: string) => p.split(path.sep).join('/')
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    const abs = slashes(file)
    return `/@fs${abs.startsWith('/') ? '' : '/'}${abs}?import`
  }
  return `/${slashes(rel)}?import`
}

const reals = new Map<string, string>()
/** A path as the file system names it (symlinks and Windows short names resolved), or as given if it doesn't exist. */
export const real = (path: string) => {
  let r = reals.get(path)
  if (!r) { try { r = realpathSync.native(path) } catch { r = path } reals.set(path, r) }
  return r
}
export const forgetReal = () => reals.clear()

export const LOADER_ENTRY = 'cl-loader'
export const ROUTER_ENTRY = 'cl-router'
export const NAV_ENTRY = 'cl-nav'
export const STYLES_ENTRY = 'cl-styles'
/** Where a build's component stylesheets are written, one per set of components pages use (#824 P1). */
export const STYLES_DIR = '.clarusjs/styles'
/**
 * Scope ids come from the path relative to the app root, so server, client and stylesheet always agree: both real
 * paths, as the builds and the page graph may reach a root or a file by different spellings (a Windows 8.3 short name, a
 * symlink or junction), which gave one island two scope classes (#1742).
 */
export const scopeFor = (root: string, file: string) => scopeId(relative(real(root), real(file)).split(sep).join('/'))

// Client entry name of a client-mode page's browser render module.
export const renderEntry = (name: string) => `render/${name}`
/** #1263: the build entry of a file's numbered fill, for an island's row template. */
export const fillEntry = (name: string, index: number) => `fill/${name}.${index}`
/** The build's output folders (#2079): client/ and server/ under build.outDir, dist by default (relative to the root,
 * or absolute). */
export const clientOut = (out = 'dist') => join(out, 'client')
// Placeholder for a nested island's chunk URL in the client build, replaced once the bundle's file names are known.
export const CHUNK_TOKEN = '__CLARUS_CHUNK__'
export const serverOut = (out = 'dist') => join(out, 'server')
/**
 * A client entry's name, from its path: `src/components/counter.tscl` → `src/components/counter`. A file from an
 * installed package is named from the package (`_pkg/acme-theme/src/counter`), not from pnpm's `node_modules/.pnpm/…`:
 * a folder starting with a dot is hidden, and GitHub Pages' upload skips hidden folders, so a theme's stylesheet and
 * islands went missing. Any other dot folder becomes `_…` too. Two files that end up with one name stop the build (add()).
 * A file outside the root (a workspace: or link: package) is named after its package (`_/acme-theme/src/counter`), or
 * by a hash of its folder without one, never by the folders between the root and it: built URLs would show them.
 */
export const sourceName = (root: string, file: string) => {
  let path = relative(root, file).split(sep).join('/')
  const pkg = path.lastIndexOf('node_modules/')
  if (pkg !== -1) path = '_pkg/' + path.slice(pkg + 'node_modules/'.length)
  else if (path.startsWith('../') || isAbsolute(path)) path = '_/' + outsideName(root, file)
  return path.replace(/(^|\/)\./g, '$1_')
}

// The nearest package.json's name plus the path inside that package; without one, a hash of the folder plus the file's
// name: the folder as seen from the root (../shared), so every checkout builds the same URL (#2016). Another drive
// (Windows), with no path from the root, keeps the absolute one.
function outsideName(root: string, file: string): string {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    let name: unknown
    try { name = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name } catch { continue }
    if (typeof name === 'string' && /^(@[\w.-]+\/)?[\w.-]+$/.test(name)) return name + '/' + relative(dir, file).split(sep).join('/')
    break
  }
  const from = relative(root, dirname(file)).split(sep).join('/')
  return createHash('sha256').update(isAbsolute(from) ? dirname(file) : from).digest('hex').slice(0, 8) + '/' + basename(file)
}
export const entryName = (root: string, file: string) => sourceName(root, file).replace(/\.[^./]+$/, '')

/** Vite's plugins option, flattened: nested arrays followed, falsy entries and promises (not resolved yet) left out. */
export function pluginsOf(list: unknown): Plugin[] {
  if (Array.isArray(list)) return list.flatMap(pluginsOf)
  return list && typeof list === 'object' && !(list instanceof Promise) ? [list as Plugin] : []
}
