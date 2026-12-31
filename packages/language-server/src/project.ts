// The project index: every .tscl file under a workspace folder, and Markdown pages' @import lines; how each import
// resolves (as the build does: relative paths, ~/, tsconfig paths, package specifiers); who imports what; and each
// component's interface from the compiler's parser (the last good parse, while a file is being typed).
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { componentIndex, type ComponentNames, type ParsedFile } from 'clarusjs/compiler'
import { iconModuleFile } from 'clarusjs/icons'
import { projectAliases, resolveAlias, type Alias } from '../../clarusjs/src/vite/aliases.ts' // the build's own rules, bundled
import { installedLibraryNames } from '../../clarusjs/src/vite/libraries.ts' // likewise
import { blankFences, blankOut, scan } from './blank.ts'
import { kebabOf } from './tag-names.ts'
import type { Compiler } from './compiler.ts'
import type { Formatter } from './format.ts'

/** An @import, or a script's default import of a .tscl file (#1765): its name (nameStart..nameStart+name.length) and specifier (start..end, without quotes). */
export type Import = { name: string; nameStart: number; specifier: string; target?: string; start: number; end: number }

const IGNORED = new Set(['node_modules', 'dist', '.clarusjs', '.git'])
// `@import name from 'spec'` at the start of a line (indented too); start/end are the specifier's, without quotes.
const IMPORT = /^[ \t]*@import[ \t]+([A-Za-z_$][\w$-]*)[ \t]+from[ \t]+(['"])([^'"\n]+)\2/dgm
// #1765: `import Card from './card.tscl'` in a <script> body, a component as `@import` is (named, namespace and ?raw
// imports aren't). Lexical, not the compiler's parse: the buffer being typed rarely parses, and the parse gives the
// statement's offset only, not the name's and the specifier's.
const SCRIPT_IMPORT = /^[ \t]*import[ \t]+([A-Za-z_$][\w$]*)[ \t]+from[ \t]+(['"])([^'"\n]+\.tscl)\2/dgm

/** A tsconfig.json's object, with // and /* comments and trailing commas allowed. */
function readJsonc(path: string): any {
  try {
    const text = readFileSync(path, 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str ?? '').replace(/,(\s*[}\]])/g, '$1')
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export class Project {
  private texts = new Map<string, string>()
  private imports = new Map<string, Import[]>()
  private parsed = new Map<string, ParsedFile>()
  /** @internal The last lint run per file (plugin/diagnostics.ts, #877), dropped with the file. */
  readonly linted = new Map<string, { text: string; lint: unknown; found: unknown[] }>()
  private aliases: Alias[] | undefined
  private mapperCache = new Map<string, boolean>()
  // componentNames(), until a .tscl file is added or removed or the config changes (#1453)
  private names: ComponentNames | undefined

  /** Format Document: the project's Prettier with the plugin (trusted, and both installed), else none. */
  format: Formatter | undefined

  /** `apps`: folders under the root that are projects of their own (appRoots()), left to them. */
  constructor(readonly root: string, readonly compiler: Compiler, private readonly apps: readonly string[] = []) {}

  /** Index every .tscl file under the root, and Markdown files under a src/pages folder. */
  async load(): Promise<void> {
    const walk = (dir: string): string[] => {
      let entries: import('node:fs').Dirent[] = []
      try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return [] }
      return entries.flatMap((e) => {
        const path = join(dir, e.name)
        if (e.isDirectory()) return IGNORED.has(e.name) || this.apps.includes(path) ? [] : walk(path)
        if (e.name.endsWith('.tscl')) return [path]
        if (e.name.endsWith('.md') && path.includes(`${sep}src${sep}pages${sep}`)) return [path]
        return []
      })
    }
    for (const path of walk(this.root)) {
      try { this.update(path, readFileSync(path, 'utf8')) } catch {} // unreadable (a dangling symlink): skipped
    }
  }

  files(): string[] {
    return [...this.texts.keys()]
  }

  /** A file's current text (an open buffer, or what was read). */
  textOf(path: string): string | undefined {
    return this.texts.get(path)
  }

  update(path: string, text: string): void {
    if (this.texts.get(path) === text) return // unchanged: nothing to parse again
    if (!this.texts.has(path)) this.names = undefined
    this.texts.set(path, text)
    // Only real @import lines, blanked (same length) elsewhere: Markdown code samples; a template's {{-- --}}
    // comments and <script>/<style> bodies.
    const { scripts, styles } = path.endsWith('.md') ? { scripts: [], styles: [] } : scan(text)
    const source = path.endsWith('.md') ? blankFences(text) : blankOut(text, [
      ...[...text.matchAll(/\{\{--[\s\S]*?(--\}\}|$)/g)].map((m): [number, number] => [m.index!, m.index! + m[0].length]),
      ...scripts,
      ...styles,
    ])
    const entry = (m: RegExpExecArray, at = 0): Import => {
      const [start, end] = m.indices![3]!
      return { name: m[1]!, nameStart: at + m.indices![1]![0], specifier: m[3]!, target: this.resolve(m[3]!, path), start: at + start, end: at + end }
    }
    this.imports.set(path, [
      ...[...source.matchAll(IMPORT)].map((m) => entry(m)),
      ...scripts.flatMap(([a, b]) => [...text.slice(a, b).matchAll(SCRIPT_IMPORT)].map((m) => entry(m, a))),
    ])
    if (path.endsWith('.tscl')) {
      try { this.parsed.set(path, this.compiler.parse(text, path)) } catch {} // a file being typed: keep the last good parse
    }
  }

  /** Back to the file on disk (an edited buffer closed without saving), or out of the index if it's gone. */
  restore(path: string): void {
    if (existsSync(path)) this.update(path, readFileSync(path, 'utf8'))
    else this.remove(path)
  }

  /**
   * A tsconfig.json, jsconfig.json or .clarusjs/components.json changed: forget cached answers and resolve the
   * indexed imports again.
   */
  forgetConfig(): void {
    this.mapperCache.clear()
    this.names = undefined
    this.aliases = undefined
    for (const [path, list] of this.imports) for (const i of list) i.target = this.resolve(i.specifier, path)
  }

  remove(path: string): void {
    if (this.texts.delete(path)) this.names = undefined
    this.imports.delete(path)
    this.parsed.delete(path)
    this.linted.delete(path)
  }

  /** Explicit @imports, then the components a template can use by name (#458) that the file doesn't import itself. */
  importsOf(path: string): Import[] {
    const own = this.imports.get(path) ?? []
    if (!path.endsWith('.tscl')) return own
    // An explicit import takes its kebab-case tag too (InfoBox → <info-box>), before by-name components, as in the compiler
    const named = new Set(own.flatMap((i) => [i.name, kebabOf(i.name)]))
    const auto = Object.entries(this.componentNames())
      .filter((e): e is [string, string] => typeof e[1] === 'string' && !named.has(e[0]))
      .map(([name, specifier]): Import => ({ name, nameStart: -1, specifier, target: specifier.startsWith('/') ? resolve(this.root, specifier.slice(1)) : this.resolve(specifier, path), start: -1, end: -1 }))
    return [...own, ...auto]
  }

  /**
   * The automatic component names (#458), as the build names them: kebab-case files under the config's
   * `components.dirs` (src/components and src/layouts by default).
   */
  componentNames(): ComponentNames {
    return (this.names ??= this.readComponentNames())
  }

  private readComponentNames(): ComponentNames {
    // From .clarusjs/components.json, which the plugin and `clarusjs check` write (the editor doesn't run the Vite
    // config): the folders, and the libraries' names. The app's own come from its files, so they're never stale.
    let written: { dirs?: unknown; names?: unknown } | undefined
    try { written = JSON.parse(readFileSync(resolve(this.root, '.clarusjs/components.json'), 'utf8')) as typeof written } catch {}
    const dirs = Array.isArray(written?.dirs) && written.dirs.every((d) => typeof d === 'string') ? (written.dirs as string[]) : ['src/components', 'src/layouts']
    const files = [...this.texts.keys()].filter((p) => p.endsWith('.tscl')).map((p) => relative(this.root, p).split(sep).join('/'))
    const own = componentIndex(files, dirs).names
    // A tool writes it, but it may be stale or hand-edited: only names to package paths (one, or several) count.
    const pkg = (v: unknown) => typeof v === 'string' && !v.startsWith('/')
    const entries = written?.names && typeof written.names === 'object' ? Object.entries(written.names) : []
    // None written yet (a fresh clone, #879·5): the dependencies that describe their components.
    const libraries: ComponentNames = written === undefined ? installedLibraryNames(this.root) : Object.fromEntries(entries.filter(([, v]) => pkg(v) || (Array.isArray(v) && v.length > 0 && v.every(pkg))))
    return { ...libraries, ...own }
  }

  /** A component's interface (its last good parse), read from disk when it isn't indexed (a package's). */
  componentAt(path: string): ParsedFile | undefined {
    if (!this.parsed.has(path) && !this.texts.has(path) && existsSync(path)) this.update(path, readFileSync(path, 'utf8'))
    return this.parsed.get(path)
  }

  importersOf(target: string): string[] {
    return [...this.imports].filter(([, list]) => list.some((i) => i.target === target)).map(([path]) => path)
  }

  /**
   * Where `specifier`, imported by `from`, leads, as the build reads it: relative, /-rooted, the aliases (~/ and
   * tsconfig/jsconfig paths with baseUrl, the most specific first), then a package.
   * ponytail: Vite's own resolve.alias entries aren't read (that needs the Vite config loaded).
   */
  resolve(specifier: string, from: string): string | undefined {
    if (specifier.startsWith('./') || specifier.startsWith('../')) return resolve(dirname(from), specifier)
    if (specifier.startsWith('/')) return resolve(this.root, specifier.slice(1))
    const aliased = resolveAlias(specifier, (this.aliases ??= projectAliases(this.root)))
    if (aliased) return resolve(aliased)
    try { return createRequire(from).resolve(specifier) } catch { return undefined }
  }

  /**
   * The text of the module an `<icon [map]>` in `from` imports its map from (#2135), resolved as the build resolves it.
   * ponytail: as saved on disk: the client sends only .tscl buffers, so an unsaved edit of the .ts module isn't seen
   * (upgrade path: sync the modules a component reads its maps from). Vite's own resolve.alias entries aren't read,
   * as for resolve().
   */
  iconModule(specifier: string, from: string): string | undefined {
    const file = iconModuleFile(specifier, from, (this.aliases ??= projectAliases(this.root)))
    return file === undefined ? undefined : (this.textOf(file) ?? readFileSync(file, 'utf8'))
  }

  /** Does the nearest tsconfig.json (up to the root) run the clarusjs content mapper? */
  /**
   * Whether the editor runs TypeScript 7 with the content mapper on .tscl files (the client says so, #879·3): then a
   * syntax error is the mapper's to report. Off by default, so another editor, VS Code's own TypeScript or an
   * untrusted folder still shows it.
   */
  mapperServing = false

  mapperConfigured(path: string): boolean {
    const start = dirname(path)
    const cached = this.mapperCache.get(start)
    if (cached !== undefined) return cached
    let answer = false
    for (let dir = start; ; dir = dirname(dir)) {
      const config = join(dir, 'tsconfig.json')
      if (existsSync(config)) { answer = (readJsonc(config)?.contentMappers ?? []).some((m: { package?: string }) => m.package === 'clarusjs'); break }
      if (dir === this.root || dir === dirname(dir) || relative(this.root, dir).startsWith('..')) break
    }
    this.mapperCache.set(start, answer)
    return answer
  }
}

/**
 * The apps inside a workspace folder (#879·2): each folder below it with a package.json and a src folder, as the build
 * and the content mapper see an app (its components, its .clarusjs/components.json, its clarusjs). A monorepo opened at
 * its root gets one project per app, so names resolve as they do in that app.
 */
export function appRoots(root: string): string[] {
  const found: string[] = []
  const walk = (dir: string): void => {
    let entries: import('node:fs').Dirent[] = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    if (dir !== root && entries.some((e) => e.isFile() && e.name === 'package.json') && entries.some((e) => e.isDirectory() && e.name === 'src')) found.push(dir)
    for (const e of entries) if (e.isDirectory() && !IGNORED.has(e.name)) walk(join(dir, e.name))
  }
  walk(root)
  return found
}

/**
 * A workspace folder's projects (#879·2): the folder, then each app in it, each leaving the apps below it to theirs
 * (an app inside an app too, #879·2 review).
 */
export function projectRoots(root: string): { dir: string; apps: string[] }[] {
  const apps = appRoots(root)
  return [root, ...apps].map((dir) => ({ dir, apps: apps.filter((a) => a.startsWith(dir + sep)) }))
}

/** The project a file belongs to: the deepest project root holding it (an app in a folder, the folder), else the loose one. */
export function pickProject(projects: Project[], path: string, loose: Project, outside?: Map<string, Project>): Project {
  let best: Project | undefined
  for (const p of projects) if ((path === p.root || path.startsWith(p.root + sep)) && (!best || p.root.length > best.root.length)) best = p
  return best ?? (outside ? outsideProject(path, loose, outside) : loose)
}

/**
 * A file outside every workspace folder (VS Code opened on one file): the project of its own app, the nearest folder
 * up with a package.json, indexed once and kept in `cache` (#2064). Its by-name components, aliases and layouts are
 * that app's, not the server's working folder's. `loose` when it's in no app.
 */
export function outsideProject(path: string, loose: Project, cache: Map<string, Project>): Project {
  let app: string | undefined
  for (let dir = dirname(path); dir !== dirname(dir); dir = dirname(dir)) if (existsSync(join(dir, 'package.json'))) { app = dir; break }
  if (!app) return loose
  let project = cache.get(app)
  if (!project) {
    project = new Project(app, loose.compiler)
    project.mapperServing = loose.mapperServing
    void project.load() // reads synchronously: indexed when this returns
    cache.set(app, project)
  }
  return project
}
