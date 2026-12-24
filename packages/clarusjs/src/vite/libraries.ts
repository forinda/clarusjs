// Component libraries: auto-imports from installed packages. The app lists them (`components.libraries`), each describes
// itself in its package.json (`"clarusjs": { "components": "./src", "prefix": "ui" }`). The plugin and `clarusjs check`
// resolve the names and write them to .clarusjs/components.json, which the editor reads (it doesn't run the Vite config).
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { COMPONENT_DIRS, componentIndex, libraryNames, withLibraries, type ComponentNames, type Library } from '../compiler/components.ts'
import { findClarusFiles, packageOf } from './build.ts'

/**
 * A library the app uses: its package name, or the name with the tag prefix the app wants instead of the library's.
 * @since 0.16.0
 * @stability stable
 * @see https://clarusjs.com/guide/components#components-from-libraries
 */
export type LibraryOption = string | {
  /** The library's package name: `'@clarusjs/ui-primitives'`. */
  from: string
  /** The tag prefix to use instead of the library's own: `'x'` gives `<x-dialog>`. */
  prefix?: string
}

const posix = (path: string) => path.split(sep).join('/')
// `path` is `dir` or below it (a relative path that climbs out, or one on another drive, isn't).
const inside = (dir: string, path: string) => { const r = relative(dir, path); return !r.startsWith('..') && !isAbsolute(r) }
// An npm package name, scoped or not: no path separators but the scope's, no `..`, no backslash.
const NPM_NAME = /^(?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*$/i

/** The installed package's folder, found as Node does: node_modules in the root and each folder above it. */
function packageDir(root: string, name: string): string | undefined {
  for (let dir = resolve(root); ; dir = dirname(dir)) {
    const candidate = resolve(dir, 'node_modules', name)
    if (existsSync(resolve(candidate, 'package.json'))) return candidate
    if (dirname(dir) === dir) return undefined
  }
}

/** Each listed library, resolved: its components folder's `.tscl` files and its prefix. */
export function resolveLibraries(root: string, list: LibraryOption[]): Library[] {
  return list.map((option) => {
    const name = typeof option === 'string' ? option : option.from
    const dir = packageDir(root, name)
    if (!dir) throw new Error(`[clarusjs] the component library "${name}" isn't installed: add it to your dependencies, or remove it from components.libraries`)
    const meta = (JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { clarusjs?: { components?: string; prefix?: string } }).clarusjs
    if (typeof meta?.components !== 'string') {
      throw new Error(`[clarusjs] "${name}" doesn't describe its components: its package.json needs "clarusjs": { "components": "./src", "prefix": "ui" }`)
    }
    const base = resolve(dir, meta.components)
    const files = findClarusFiles(base, ['.tscl']).map((f) => posix(relative(base, f))).sort()
    const prefix = typeof option === 'object' && option.prefix !== undefined ? option.prefix : (meta.prefix ?? '')
    if (prefix && !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(prefix)) throw new Error(`[clarusjs] the prefix "${prefix}" of "${name}" isn't kebab-case (lowercase letters, digits and hyphens): its tags couldn't be named`)
    // Each is imported as <package>/<file>: the package's exports must map that to the file found here. The build,
    // the dev server and check follow it with Node's resolver (its "require", "node" and "default" conditions), so
    // this checks it the same way: an "import"-only target isn't followed.
    const require = createRequire(resolve(root, 'package.json'))
    for (const file of files) {
      const spec = `${name}/${file}`
      let found: string | undefined
      try { found = realpathSync(require.resolve(spec)) } catch {}
      if (found !== realpathSync(resolve(base, file))) {
        throw new Error(`[clarusjs] "${spec}" doesn't resolve to ${posix(relative(root, resolve(base, file)))}: the library's package.json exports must map its components with a plain path or a "default" condition, not "import" alone, for example "exports": { "./*": "${meta.components.replace(/\/?$/, '/')}*" }`)
      }
    }
    return { name, prefix, files }
  })
}

/**
 * @internal The libraries among the app's dependencies (and devDependencies), as each describes itself in its
 * package.json: for the editor before the plugin or `clarusjs check` has written .clarusjs/components.json (#879·5).
 * One that doesn't resolve is left out, not an error: the build says what's wrong with it.
 * ponytail: every dependency that describes components, not only those `components.libraries` lists, and with their
 * own prefixes (the Vite config isn't read). Upgrade path: the config's list, once the editor loads it.
 */
export function installedLibraryNames(root: string): ComponentNames {
  let meta: Record<string, Record<string, string> | undefined>
  try { meta = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as typeof meta } catch { return {} }
  // Read in an editor before the workspace is trusted, from a cloned repo: only package names (no path, no \\host
  // share a lookup would reach out to), and a components folder inside the package, both checked before any read.
  const libraries = Object.keys({ ...meta.dependencies, ...meta.devDependencies }).filter((name) => NPM_NAME.test(name)).flatMap((name) => {
    const dir = packageDir(root, name)
    if (!dir) return []
    try {
      const components = (JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { clarusjs?: { components?: unknown } }).clarusjs?.components
      if (typeof components !== 'string' || !/^[\w./-]+$/.test(components) || components.startsWith('/') || !inside(dir, resolve(dir, components))) return []
      // And where it really is (#879·5 review): a components folder or a .tscl file that links out of the package
      // isn't read. The package's own folder may be a link (pnpm's, a workspace's): compared once both are resolved.
      const real = realpathSync(dir)
      if (!inside(real, realpathSync(resolve(dir, components)))) return []
      return resolveLibraries(root, [name]).map((lib) => ({ ...lib, files: lib.files.filter((f) => inside(real, realpathSync(resolve(dir, components, f)))) }))
    } catch {
      return []
    }
  })
  return libraryNames(libraries)
}

/**
 * Every component name the app's templates may use without an @import: its own (`dirs`), then its libraries'. The
 * folders and the libraries' names, none shadowed, go to .clarusjs/components.json for the editor, which lays the
 * app's own (read live) over them; none when automatic imports are off. Undefined then.
 */
export function componentNames(root: string, options: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] } = {}): ComponentNames | undefined {
  const dirs = options.auto === false ? [] : (options.dirs ?? COMPONENT_DIRS)
  const own = componentIndex(findClarusFiles(resolve(root, 'src'), ['.tscl']).map((f) => posix(relative(root, f))), dirs).names
  const libraries = options.auto === false ? {} : libraryNames(resolveLibraries(root, options.libraries ?? []))
  const file = resolve(root, '.clarusjs/components.json')
  const text = `${JSON.stringify({ dirs, names: libraries }, null, 2)}\n`
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    mkdirSync(dirname(file), { recursive: true })
    // Whole or not at all: the editor may read it while this writes.
    const temp = `${file}.${process.pid}.tmp`
    writeFileSync(temp, text)
    renameSync(temp, file)
  }
  return options.auto === false ? undefined : withLibraries(own, libraries)
}

/**
 * The folders and libraries' names the plugin or `clarusjs check` last wrote for this app, if either has run. Written by a tool,
 * but it may be stale or hand-edited: an entry that isn't a path (or several) is dropped, the rest kept.
 */
export function readComponents(root: string): { dirs?: string[]; names: ComponentNames } | undefined {
  let written: { dirs?: unknown; names?: unknown }
  try { written = JSON.parse(readFileSync(resolve(root, '.clarusjs/components.json'), 'utf8')) as typeof written } catch { return undefined }
  if (!written?.names || typeof written.names !== 'object') return undefined
  const path = (v: unknown) => typeof v === 'string' || (Array.isArray(v) && v.length > 0 && v.every((p) => typeof p === 'string'))
  const names = Object.fromEntries(Object.entries(written.names).filter(([, v]) => path(v))) as ComponentNames
  const dirs = Array.isArray(written.dirs) && written.dirs.every((d) => typeof d === 'string') ? (written.dirs as string[]) : undefined
  return dirs ? { dirs, names } : { names }
}

/** The libraries' names the plugin or `clarusjs check` last wrote for this app, if either has run. */
export function readComponentNames(root: string): ComponentNames | undefined {
  return readComponents(root)?.names
}

/** A package's .tscl files, outside its node_modules and dot folders. */
function packageFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) out.push(...packageFiles(path))
    else if (entry.name.endsWith('.tscl')) out.push(path)
  }
  return out
}

/**
 * The installed packages that ship components (#889): the app's dependencies with .tscl files, and
 * the dependencies of those, as `[package, file]` for each file (real paths). Found without reading a page, for the
 * dev server; a build reads every page instead. A linked package (a workspace one, outside node_modules) is skipped,
 * as the page walk's packageOf skips it: Vite already bundles linked packages.
 * ponytail: declared dependencies only; a component reached through a package the app doesn't declare (hoisted)
 * isn't found here, nor a package's page-source file (only .tscl).
 */
export function shippingPackages(root: string): [name: string, file: string][] {
  const out: [string, string][] = []
  const seen = new Set<string>()
  const deps = (dir: string, peers: boolean): string[] => {
    let meta: Record<string, Record<string, string> | undefined>
    try { meta = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as typeof meta } catch { return [] }
    return Object.keys({ ...meta.dependencies, ...meta.optionalDependencies, ...(peers ? meta.peerDependencies : meta.devDependencies) })
  }
  const queue = deps(root, false).map((name) => [root, name] as const)
  while (queue.length) {
    const [from, name] = queue.shift()!
    const found = packageDir(from, name)
    if (!found) continue
    const dir = realpathSync(found)
    if (seen.has(dir)) continue
    seen.add(dir)
    // named as installed (an aliased dependency by its real name), as the page walk names it
    const installed = packageOf(resolve(dir, 'package.json'))
    if (!installed) continue
    const shipped = packageFiles(dir)
    if (!shipped.length) continue
    for (const file of shipped) out.push([installed, file])
    for (const dep of deps(dir, true)) queue.push([dir, dep])
  }
  return out
}
