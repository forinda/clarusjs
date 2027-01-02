// `clarusjs check`: type-check every .tscl file in a project (and the .ts it uses) with the project's TypeScript,
// reporting each error at file.tscl:line:col.
import { componentNames, type LibraryOption } from '../vite/libraries.ts'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { ClarusError } from '../compiler/errors.ts'
import { compile } from '../compiler/index.ts'
import { applyFixes, lint, lintParsed, type LintConfig, type LintRuleDef } from '../compiler/lint.ts'
import { checkIcons } from '../compiler/icon.ts'
import { isIsland } from '../compiler/ir.ts'
import { parse } from '../compiler/parse.ts'
import { iconModule, resolveIcon } from '../icons.ts'
import { writeRouteTypes } from '../check/route-types.ts'
import { missingContexts } from '../check/contexts.ts'
import { slotPlacedTwice } from '../check/slot-twice.ts'
import { generateTs, islandInputMessage, toSourceOffset, unknownEventMessage, unknownSlotMessage, viewsDeclaration, type Fill, type Mapping } from '../check/generate.ts'
import { documentIn, documentIslandMessage, findClarusFiles, importedComponents, importFile, reachableComponents, unresolvedImport, unresolvedMessage } from '../vite/build.ts'
import { componentLoaderOf, layoutsFor, parentLayoutsFor, parseFile } from '../vite/graph.ts'
import { projectAliases, resolveAlias } from '../vite/aliases.ts'
import { isPageFile, routeFromFile } from '../server/handler.ts'
import { folderOf, PAGES, type Folder } from '../server/folders.ts'
import { routeEndpointFiles, routeProblems, segmentWarnings } from '../vite/server-entry.ts'
import { appRoutes, componentDirWarnings, engineWarnings, entryProblems, exportProblems, folderLayoutWarnings, optionWarnings, publicPaths, sharedPathWarnings } from '../vite/option-checks.ts'
import { modeFor, type ModeTable } from '../server/modes.ts'

/** A type error, a template error, or a lint finding (#304: `code` is the rule, usually a warning). */
export type Diagnostic = {
  file: string; line: number; column: number; severity: 'error' | 'warning'; code: string; message: string
  /** The error's code (#2076), `CL` and four digits, explained by `clarusjs explain <id>`; `code` stays its kind. */
  id?: string
  /** Where the code is explained (#2076). */
  url?: string
  /** Other places the error is about (#2076), such as where a name was first declared. */
  related?: { file: string; line: number; column: number; label: string }[]
  /** Edits to the file that certainly fix it (#2076), offsets into its text: what --fix applies. */
  fix?: { start: number; end: number; text: string }[]
}
export type CheckResult = { diagnostics: Diagnostic[]; exitCode: 0 | 1; text: string; json: string; /** With fix: the files it rewrote. */ fixed?: string[] }

const VIRTUAL = '.clarusjs/virtual'
// TypeScript's implicit-any errors, by code (#2092 review: not the other TS7xxx, such as 7027 unreachable code or 7036 a
// dynamic import's specifier)
const IMPLICIT_ANY = new Set('7005 7006 7008 7009 7010 7011 7013 7014 7015 7016 7017 7018 7019 7020 7022 7023 7024 7025 7026 7031 7032 7033 7034 7035 7039 7040 7041 7043 7044 7045 7046 7047 7048 7049 7050 7051 7052 7053 7055 7057'.split(' ').map((n) => `TS${n}`))
// A top-level `declare global | module | namespace`, outside comments, strings and braces (#2086). ponytail: a scan
// (TypeScript 7 has no JS parser API); a backtick inside a template's ${…} ends the literal early.
function declaresAmbient(text: string): boolean {
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '/' && text[i + 1] === '/') i = text.indexOf('\n', i) === -1 ? text.length : text.indexOf('\n', i)
    else if (c === '/' && text[i + 1] === '*') i = text.indexOf('*/', i + 2) === -1 ? text.length : text.indexOf('*/', i + 2) + 1
    else if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++
    } else if (c === '{') depth++
    else if (c === '}') depth--
    else if (depth === 0 && c === 'd' && !/[\w$]/.test(text[i - 1] ?? '') && /^declare\s+(?:global\b|module\s|namespace\s)/.test(text.slice(i, i + 20))) return true
  }
  return false
}

const ERRORS_URL = 'https://clarusjs.com/errors/'
/** The source line with a caret under the column, and where the code is explained, as rustc prints it (#2076). */
function frame(text: string, line: number, column: number, code: string, related: NonNullable<Diagnostic['related']> = []): string[] {
  const gutter = String(line).length + 4
  const pad = text.slice(0, column - 1).replace(/[^\t]/g, ' ') // a tab stays a tab, so the caret lines up
  const notes = related.map((r) => `${' '.repeat(gutter)}= note: ${r.label}, ${r.file}:${r.line}:${r.column}`)
  return [`${String(line).padStart(gutter - 1)} | ${text}`, `${' '.repeat(gutter)}| ${pad}^`, ...notes, `${' '.repeat(gutter)}= see clarusjs explain ${code}, or ${ERRORS_URL}${code}`]
}
const posix = (path: string) => path.split(sep).join('/')

/** The package a component outside the app belongs to: its name and folder (from the nearest package.json). */
function packageInfo(file: string): { name: string; dir: string } {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    const json = resolve(dir, 'package.json')
    if (existsSync(json)) return { name: JSON.parse(readFileSync(json, 'utf8')).name ?? basename(dir), dir }
  }
  return { name: '_', dir: dirname(file) }
}

/** Line and column (1-based) of an offset in `text`. */
function position(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset)
  return { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') }
}

/**
 * Where an offset in a page source's generated .tscl text is in the source file itself. Component tags and their
 * expressions pass through a page source (such as Markdown) as written, so the element tag around the offset, or its
 * line, is found in the source; it must occur there once. Null when it can't be placed.
 */
function inSource(original: string, converted: string, offset: number): number | null {
  const tag = [converted.lastIndexOf('<', offset), converted.indexOf('>', offset) + 1]
  const line = [converted.lastIndexOf('\n', offset - 1) + 1, converted.indexOf('\n', offset) === -1 ? converted.length : converted.indexOf('\n', offset)]
  for (const [a, b] of [tag, line] as [number, number][]) {
    if (a < 0 || b <= offset || b - a < 3) continue
    const snippet = converted.slice(a, b)
    const at = original.indexOf(snippet)
    if (at !== -1 && original.indexOf(snippet, at + 1) === -1) return at + (offset - a)
  }
  return null
}

/** A page's .load.ts that exports load(), as an import specifier: what it returns is checked against the inputs. */
export function loaderOf(path: string): string | undefined {
  const loaderPath = path.replace(/\.[^./]+$/, '.load.ts')
  return loadAt(loaderPath) !== undefined ? `./${basename(loaderPath)}` : undefined
}

const OWN_LOAD = /export\s+(async\s+)?function\s+load\b|export\s+(const|let)\s+load\b/
const NAMED_LOAD = /export\s*\{([^}]*)\}/g
const WILDCARD = /export\s*\*\s*from\s*(['"])([^'"]+)\1/g // `export * as ns from` doesn't match: no `from` after `*`

/**
 * The code with its comments blanked, same length and lines (#2164 review): a commented-out export isn't one, and
 * offsets still point into the file. Strings are skipped, not blanked (an `export * from` keeps its specifier).
 * ponytail: a regex literal holding a quote or `//` can throw the scan off; tokenize with TypeScript if one bites.
 */
function uncommented(code: string): string {
  let out = ''
  for (let i = 0; i < code.length; ) {
    const c = code[i]!
    if (c === '/' && (code[i + 1] === '/' || code[i + 1] === '*')) {
      const end = code[i + 1] === '/' ? code.indexOf('\n', i) : code.indexOf('*/', i + 2) + 2
      const stop = end <= 1 || end === -1 ? code.length : end
      out += code.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1
      while (j < code.length && code[j] !== c) j += code[j] === '\\' ? 2 : 1
      out += code.slice(i, j + 1)
      i = j + 1
    } else {
      out += c
      i++
    }
  }
  return out
}

/**
 * Where a module's load() comes from, as an offset into it: its own, a named re-export, or the `export * from` that
 * brings it in (#2155), followed through relative modules; undefined when it exports none. ponytail: a package's
 * `export *` (a bare specifier) isn't followed; read its resolved file through TypeScript if a loader ever comes from one.
 */
function loadAt(file: string, seen = new Set<string>()): number | undefined {
  if (seen.has(file) || !existsSync(file)) return undefined
  seen.add(file)
  const code = uncommented(readFileSync(file, 'utf8'))
  const own = OWN_LOAD.exec(code)
  if (own) return own.index
  const named = [...code.matchAll(NAMED_LOAD)].find((m) => m[1]!.split(',').some((s) => /^(?:[\w$]+\s+as\s+)?load$/.test(s.trim())))
  if (named) return named.index
  return [...code.matchAll(WILDCARD)].find(([, , from]) => {
    if (!from!.startsWith('.')) return false
    const base = resolve(dirname(file), from!)
    const found = [base, base.replace(/\.(m?)js$/, '.$1ts'), `${base}.ts`, resolve(base, 'index.ts')].find((c) => /\.m?ts$/.test(c) && existsSync(c))
    return !!found && loadAt(found, seen) !== undefined
  })?.index
}

/** #2145: the error for a layout's or a component's load() that may return a Response, where its load is exported. */
function answerAt(root: string, path: string): Diagnostic {
  const file = path.replace(/\.[^./]+$/, '.load.ts')
  const code = readFileSync(file, 'utf8')
  // its own load, a named re-export, else the export * that brings it in (#2155, #2164 review)
  const at = loadAt(file) ?? 0
  const before = code.slice(0, at).split('\n')
  const layout = /[\\/]\+layout\.tscl$/.test(path)
  return {
    file: posix(relative(root, file)), line: before.length, column: before.at(-1)!.length + 1, severity: 'error', code: 'clarus',
    message: `${layout ? "a layout's" : "a component's"} load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in ${layout ? 'its' : "the page's"} folder`,
  }
}

/** Where the project's TypeScript lives (overridable for tests and monorepos); undefined when it isn't installed. */
function typescriptDir(root: string, override?: string): string | undefined {
  if (override) return override
  try {
    return dirname(createRequire(resolve(root, 'package.json')).resolve('typescript/package.json'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined
    throw e
  }
}

/**
 * The TypeScript package's compiler command: `tsc`, or the one other `tsc…` it declares (TypeScript 6 installed as
 * `typescript6` names it `tsc6`, #768).
 */
function tscOf(tsDir: string): string {
  const bin: string | Record<string, string> | undefined = JSON.parse(readFileSync(resolve(tsDir, 'package.json'), 'utf8')).bin
  const path = typeof bin === 'string' ? bin : bin?.tsc ?? Object.entries(bin ?? {}).find(([name]) => /^tsc\d*$/.test(name))?.[1]
  if (!path) throw new Error(`clarusjs check: the TypeScript package at ${tsDir} has no tsc command (its package.json bin: ${JSON.stringify(bin)})`)
  return resolve(tsDir, path)
}

/** A page source, as the Vite plugin's `sources` option takes it (Markdown from @clarusjs/content, …). */
export type CheckSource = { extension: string; toTscl(code: string, file: string, context: { route: string; root: string; addDependency(file: string): void }): string }

/** Is a process with this pid running (on this machine)? EPERM: it is, as another user's. */
const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' } }

/** A lock not refreshed for this long is taken over whatever its pid says: the pid may be reused, or another user's. */
const LOCK_DEADLINE = 10 * 60_000

/**
 * Hold .clarusjs/check.lock for one run (#1052): runs share .clarusjs/virtual and the build info, so a second run on
 * the project waits for the first. The lock holds the pid and a token; the run refreshes its time as it goes (touch:
 * per file, and around tsc, which is stopped before LOCK_DEADLINE), so a live run is never taken over.
 * A waiter takes it over when its process has ended, or when it hasn't been refreshed for LOCK_DEADLINE.
 * ponytail: a pid check, so it holds on one machine (a project on a shared disk checked from two isn't locked), and
 * two waiters taking over one dead lock in the same instant can both run; an OS file lock would close both.
 */
function lock(root: string, every = 30_000): { release(): void; touch(): void } {
  const file = resolve(root, '.clarusjs/check.lock')
  mkdirSync(dirname(file), { recursive: true })
  const mine = `${process.pid} ${randomUUID()}`
  const ours = () => { try { return readFileSync(file, 'utf8') === mine } catch { return false } }
  const sleep = new Int32Array(new SharedArrayBuffer(4))
  const started = Date.now()
  let said = false
  for (;;) {
    try {
      writeFileSync(file, mine, { flag: 'wx' })
      let touched = Date.now()
      return {
        // Only our own lock: one taken over meanwhile is the next run's.
        release: () => { if (ours()) rmSync(file, { force: true }) },
        // Called per file: it writes at most once per `every`.
        touch: () => {
          if (Date.now() - touched < every || !ours()) return
          touched = Date.now()
          try { const now = new Date(); utimesSync(file, now, now) } catch {}
        },
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    let pid = NaN
    let age = 0
    try { pid = Number(readFileSync(file, 'utf8').split(' ')[0] || NaN); age = Date.now() - statSync(file).mtimeMs } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue // released meanwhile
      throw new Error(`clarusjs check: can't read the lock ${file} (${(e as NodeJS.ErrnoException).code}): remove it if no check is running`)
    }
    // A lock without a pid is one being written: live, unless its writer died there (it's seconds old).
    const stale = age > LOCK_DEADLINE || (Number.isInteger(pid) && pid > 0 ? !alive(pid) : age > 5000)
    if (stale) { rmSync(file, { force: true }); continue }
    if (!said && Date.now() - started > 1000) {
      said = true
      process.stderr.write(`clarusjs check: waiting for another clarusjs check of this project to finish (${Number.isInteger(pid) ? `pid ${pid}, ` : ''}${file}; taken over if it isn't refreshed for ${LOCK_DEADLINE / 60_000} minutes)\n`)
    }
    Atomics.wait(sleep, 0, 0, 100)
  }
}

/** `lint`: the plugin's rule levels; `lintRules`: the project's own rules; `strict`: warnings fail too; `fix`: lint fixes are written to the .tscl files first. */
export function check(options: Parameters<typeof checkLocked>[0]): CheckResult {
  const held = lock(resolve(options.root), options.touchEvery)
  try { return checkLocked(options, held.touch) } finally { held.release() }
}

function checkLocked(options: { root: string; noEffect?: { configFile: string; headers?: Record<string, unknown> | false; publicDir?: string; assetsDir?: string; siteUrl?: string }; typescript?: string; sources?: CheckSource[]; /** #2120: the template engines' extensions, whose files under src/ are views */ engineExtensions?: string[]; entries?: Record<string, string>; viteAliases?: unknown; lint?: LintConfig; lintRules?: LintRuleDef[]; strict?: boolean; fix?: boolean; components?: { dirs?: string[]; auto?: boolean; libraries?: LibraryOption[] }; envPrefix?: string | string[]; routes?: ModeTable; /** The route folders (#1620), resolved from the plugin's `pages` and `api.dirs`; default src/pages. */ folders?: Folder[]; /** The plugin's `layouts` option: config layouts wrap the pages they match, as folder layouts do (#847). */ layouts?: { layout: string; include?: string[]; exclude?: string[] }[]; /** What a build would fail on in the plugins (clashes), each on the Vite config. */ problems?: { file: string; message: string }[]; /** @internal tests: how long tsc may run */ tscTimeout?: number; /** @internal tests: how often the lock is refreshed */ touchEvery?: number }, touch: () => void = () => {}): CheckResult {
  const root = resolve(options.root)
  // Automatic component imports (#458), named as the plugin names them.
  const names = componentNames(root, options.components)
  const virtualRoot = resolve(root, VIRTUAL)
  // Kept between runs with TypeScript's build info (#887: a cold tsc was ~1 s of a docs check): a file is written only
  // when its text changed, and the files of components gone since the last run are removed before tsc runs.
  const renders = new Set<string>() // the typed x.tscl?render files (#894·2)
  const put = (path: string, code: string) => {
    if (existsSync(path) && readFileSync(path, 'utf8') === code) return
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, code)
  }
  const diagnostics: Diagnostic[] = []
  const frames = new Map<Diagnostic, string[]>() // #2076: a coded error's source line and caret
  const compilerOnly: Diagnostic[] = []
  // `source`: the .tscl text checked; `original`: the file's own text, when a page source converted it.
  // A component outside src/ is typed from its own generated file (below, under _pkg/): a relative import of one from
  // this project's files is pointed there, where its relative specifier wouldn't reach (#2022)
  const srcRoot = resolve(realpathSync(root), 'src') + sep
  const outsideVirtual = (path: string) => { const pkg = packageInfo(path); return resolve(virtualRoot, '_pkg', pkg.name, `${relative(pkg.dir, path)}.ts`) }
  const outsideImport = (importer: string, from: string): string | undefined => {
    if (!/^\.{1,2}\//.test(from) || !from.endsWith('.tscl')) return undefined
    let target: string
    try { target = realpathSync(resolve(dirname(realpathSync(importer)), from)) } catch { return undefined }
    // A file this check types itself (one in a page folder outside src/) keeps its own virtual file (#2022 review)
    return target.startsWith(srcRoot) || checked.has(target) ? undefined : posix(outsideVirtual(target))
  }
  // A root path the generator writes ('/src/components/x.tscl': a component used by its tag, a folder layout), as a
  // path relative to the generated file, so plain tsc resolves it with no "/*" mapping in the app's tsconfig (#2188)
  const rootImport = (vpath: string, from: string): string | undefined => {
    if (!from.startsWith('/') || from.startsWith('//') || !from.endsWith('.tscl')) return undefined
    const rel = posix(relative(dirname(vpath), resolve(virtualRoot, `.${from}.ts`)))
    return rel.startsWith('.') ? rel : `./${rel}`
  }
  const generated = new Map<string, { file: string; source: string; original?: string; code: string; mappings: Mapping[]; loaderSpan?: [number, number]; answerSpan?: [number, number]; answers?: Diagnostic; fills?: Fill[]; events?: Fill[]; fromPackage?: boolean }>()
  const sources = options.sources ?? []
  const aliases = projectAliases(root, options.viteAliases)
  // The route folders (#1620): a page is a file in a page folder.
  const folders = options.folders ?? PAGES
  const pageFolders = folders.filter((f) => !f.api)
  const inPages = (path: string) => !!folderOf(posix(relative(root, path)), pageFolders)
  // Every .tscl file, and the page sources' files in the page folders (elsewhere they are plain files, as in the build).
  const exts = ['.tscl', ...sources.map((x) => x.extension)]
  const pageFiles = [...new Set([resolve(root, 'src'), ...pageFolders.map((f) => resolve(root, f.dir))].flatMap((dir) => findClarusFiles(dir, exts)))]
    .filter((f) => f.endsWith('.tscl') || inPages(f))
  const checked = new Set(pageFiles.map((f) => { try { return realpathSync(f) } catch { return f } }))
  // Engines' templates (#2120): views too, so an app of endpoints and templates alone is checked (#2122 review)
  const templates = options.engineExtensions?.length ? findClarusFiles(resolve(root, 'src'), options.engineExtensions).map((f) => posix(relative(root, f))) : []
  // Nothing to check (#873): a wrong folder fails, rather than passing as "No errors."
  if (!pageFiles.length && !templates.length) {
    // The last page went (#1669 review): the previous run's declarations and generated files go too, or an editor
    // keeps checking against them.
    if (existsSync(resolve(root, '.clarusjs'))) {
      writeFileSync(resolve(root, '.clarusjs/views.d.ts'), viewsDeclaration([]))
      writeRouteTypes(root, folders)
      rmSync(virtualRoot, { recursive: true, force: true })
    }
    // Plugin problems found on the config still count (and --json lists them).
    const plugin: Diagnostic[] = [
      ...(options.problems ?? []).map((p) => ({ file: p.file, line: 1, column: 1, severity: 'error' as const, code: 'plugin', message: p.message })),
      // The entries option (#2153 review) names files of its own: its problems hold with no page too.
      ...(options.noEffect ? entryProblems(root, options.noEffect.configFile, options.entries, folders.map((f) => f.dir)) : []).map((p) => ({ file: p.file, line: 1, column: 1, severity: p.severity, code: 'no-effect', message: p.message })),
    ]
    const empty = `no .tscl files or pages under ${root}`
    return { diagnostics: plugin, exitCode: 1, text: [empty, ...plugin.map((d) => `${d.file}:${d.line}:${d.column} ${d.severity} ${d.code}: ${d.message}`)].join('\n'), json: JSON.stringify(plugin, null, 2) }
  }
  const views: { file: string; source: string }[] = []
  const fixed: string[] = []
  // fix: every .tscl file's fixes, written before anything is read (.tscl only: a page source's text is generated), so
  // the component graph below sees the fixed files (#2076 P4 review: a fix can make an island parse). A template error's
  // certain fix first (a repeated import, a factory's old name), one at a time as each is found, then lint's; an error's
  // fix is applied with its lint rule off too. An error without one is reported below.
  if (options.fix) for (const path of pageFiles.filter((p) => p.endsWith('.tscl'))) {
    const file = posix(relative(root, path))
    const original = readFileSync(path, 'utf8')
    const errorFix = (text: string) => {
      try { compile(text, { file, target: 'server', components: names }) } catch (err) { if (err instanceof ClarusError && err.fix) return err.fix }
      return undefined
    }
    let next = original
    for (let round = 0; round < 20; round++) {
      try { next = applyFixes(next, lint(next, file, options.lint, options.lintRules, { envPrefix: options.envPrefix })) } catch (err) {
        if (!(err instanceof ClarusError) || !err.fix) break
        next = applyFixes(next, err.fix.map((fix) => ({ fix })))
        continue
      }
      const fix = errorFix(next)
      if (!fix) break
      next = applyFixes(next, fix.map((f) => ({ fix: f })))
    }
    if (next !== original) {
      try {
        writeFileSync(path, next)
        fixed.push(file)
      } catch (err) {
        diagnostics.push({ file, line: 1, column: 1, severity: 'error', code: 'fix', message: `--fix could not write ${file}: ${(err as Error).message}` })
      }
    }
  }
  // Children of islands render in the browser too: the build compiles them as render modules (?render), which can't
  // hold a <script server>. They are what an island reaches, the island itself aside. An island as the compiler decides
  // it (isIsland): a script that only declares (imports, types, defProps()) is not one, and ships nothing (#767).
  const readRaw = (p: string) => readFileSync(p, 'utf8')
  // #887 P4: one parse per file and text for check's own reads, the build's shared one (read only); undefined on an
  // error, which the caller's own parse then reports as before. Lint reads it too (#1747); compile() parses for itself.
  const parsedOf = (p: string, source: string) => { try { return parseFile(p, source, names) } catch { return undefined } }
  const islands = pageFiles.filter((p) => {
    if (!p.endsWith('.tscl')) return false
    try { const source = readRaw(p); return isIsland(parsedOf(p, source) ?? parse(source, p), p, source) } catch { return false }
  })
  // One walk (#887 P9): what an island imports, and each client route's page (the plugin's routes table renders the page
  // and everything it uses in the browser), and all they reach.
  const browser: string[] = []
  for (const island of islands) {
    touch()
    browser.push(...importedComponents(root, realpathSync(island), readRaw, ['.tscl'], aliases, names))
  }
  // #864 P4: a context read below a page or layout that nothing around it provides
  // Each layout under every distinct chain above it: config layouts differ per route (missingContexts says each once)
  const contextRoots = new Map<string, { file: string; around: string[] }>()
  const addRoot = (file: string, around: string[]) => contextRoots.set([file, ...around].join('\0'), { file, around })
  for (const page of pageFiles) {
    if (!page.endsWith('.tscl') || !inPages(page) || !isPageFile(posix(page))) continue
    const chain = (layoutsFor(root, page, options.layouts ?? [], folders) ?? []).flatMap((l) => { try { return [realpathSync(resolve(root, l.slice(1)))] } catch { return [] } })
    if (parsedOf(page, readRaw(page))?.layout === 'none') chain.length = 0
    addRoot(realpathSync(page), chain)
    chain.forEach((l, k) => addRoot(l, chain.slice(0, k)))
  }
  for (const m of missingContexts(root, [...contextRoots.values()], (f) => { try { return parsedOf(f, readRaw(f)) } catch { return undefined } }, aliases)) {
    diagnostics.push({ file: posix(relative(root, m.file)), ...position(readRaw(m.file), m.start), severity: 'warning', code: 'context-provider', message: m.message })
  }
  // #1642: an island page that renders the document never attaches
  for (const page of islands) {
    // A client route renders whole in the browser (the router), not as an island the server wraps
    if (!inPages(page) || !isPageFile(posix(page)) || modeFor(routeFromFile(`/${posix(relative(root, page))}`, folders), options.routes ?? {}) === 'client') continue
    const found = documentIn(root, realpathSync(page), readRaw, aliases, names)
    if (found) diagnostics.push({ file: posix(relative(root, page)), ...position(readRaw(page), found.start), severity: 'warning', code: 'clarus', message: documentIslandMessage(found.via, root) })
  }
  for (const page of pageFiles) {
    if (page.endsWith('.tscl') && inPages(page) && modeFor(routeFromFile(`/${posix(relative(root, page))}`, folders), options.routes ?? {}) === 'client') browser.push(page)
  }
  const inIslands = new Set(reachableComponents(root, browser, readRaw, ['.tscl'], aliases, names))
  // Routes the build refuses (#1347): a catch-all that isn't last, two files of one route; on the file named.
  for (const p of options.problems ?? []) diagnostics.push({ file: p.file, line: 1, column: 1, severity: 'error', code: 'plugin', message: p.message })
  for (const p of routeProblems(pageFiles.filter((f) => inPages(f) && isPageFile(posix(f))).map((f) => posix(relative(root, f))), folders)) {
    diagnostics.push({ file: p.file, line: 1, column: 1, severity: 'error', code: 'clarus', message: p.message })
  }
  // #1819: an option or export that has no effect where it's written, on the file it's written in
  const noEffect = [
    ...(options.noEffect ? componentDirWarnings(options.noEffect.configFile, options.components?.dirs) : []),
    ...(options.noEffect && options.engineExtensions?.length ? engineWarnings(root, options.noEffect.configFile, options.engineExtensions, pageFolders.map((f) => f.dir)) : []),
    ...(options.noEffect ? entryProblems(root, options.noEffect.configFile, options.entries, folders.map((f) => f.dir)) : []),
    ...(options.noEffect ? optionWarnings({ file: options.noEffect.configFile, routes: options.routes, headers: options.noEffect.headers, routeList: appRoutes(pageFiles.filter((f) => inPages(f) && isPageFile(posix(f))).map((f) => posix(relative(root, f))), routeEndpointFiles(root, folders), folders), publicFiles: options.noEffect.publicDir ? publicPaths(options.noEffect.publicDir) : [], assetsDir: options.noEffect.assetsDir, siteUrl: options.noEffect.siteUrl }) : []),
    ...exportProblems(root, folders),
    ...folderLayoutWarnings(root, folders, options.layouts ?? [], exts),
    ...sharedPathWarnings(pageFiles.filter((f) => inPages(f) && isPageFile(posix(f))).map((f) => posix(relative(root, f))), routeEndpointFiles(root, folders), folders),
  ]
  for (const p of noEffect) diagnostics.push({ file: p.file, line: 1, column: 1, severity: p.severity, code: 'no-effect', message: p.message })
  // #1724: a page or endpoint name mixing a [param] with other text is one literal segment
  for (const w of segmentWarnings([...pageFiles.filter((f) => inPages(f) && isPageFile(posix(f))).map((f) => posix(relative(root, f))), ...routeEndpointFiles(root, folders)], folders)) {
    diagnostics.push({ file: w.file, line: 1, column: 1, severity: 'warning', code: 'route-segment', message: w.message })
  }
  for (const path of pageFiles) {
    touch()
    const file = posix(relative(root, path))
    const original = readFileSync(path, 'utf8')
    const src = sources.find((x) => path.endsWith(x.extension))
    let source = original
    try {
      if (src) source = src.toTscl(original, path, { route: routeFromFile(`/${file}`, folders), root, addDependency: () => {} })
    } catch (err) {
      // Where the source says it is (an error with line and column, as @clarusjs/content's frontmatter errors), else 1:1
      const at = err as { line?: unknown; column?: unknown }
      const line = Number.isInteger(at.line) && (at.line as number) > 0 ? at.line as number : 1
      const column = Number.isInteger(at.column) && (at.column as number) > 0 ? at.column as number : 1
      diagnostics.push({ file, line, column, severity: 'error', code: 'clarus', message: (err as Error).message })
      continue
    }
    const parsed = parsedOf(path, source)
    views.push({ file, source, ...(parsed ? { parsed } : {}) })
    // Lint (#304): .tscl files only, a page source's generated text isn't what its author wrote. A syntax error is
    // reported once, below.
    if (!src) {
      try {
        for (const m of parsed ? lintParsed(parsed, source, file, options.lint, options.lintRules, { envPrefix: options.envPrefix }) : lint(source, file, options.lint, options.lintRules, { envPrefix: options.envPrefix })) {
          const d: Diagnostic = { file, line: m.line, column: m.column, severity: m.severity, code: m.rule, message: m.message }
          // A built-in rule's code (#2076): as a coded error's, its id, url and frame
          if (m.code) {
            Object.assign(d, { id: m.code, url: ERRORS_URL + m.code })
            frames.set(d, frame(source.split('\n')[d.line - 1] ?? '', d.line, d.column, m.code))
          }
          diagnostics.push(d)
        }
      } catch {}
    }
    // A compile error where its author wrote it: a page source's is placed in the source file when its text is found.
    const located = (err: ClarusError, severity: Diagnostic['severity'] = 'error'): void => {
      const message = err.message.slice(`${err.file}:${err.line}:${err.column} `.length)
      const lines = source.split('\n')
      const at = src ? inSource(original, source, lines.slice(0, err.line - 1).reduce((n, l) => n + l.length + 1, 0) + err.column - 1) : null
      const d: Diagnostic = { file, ...(src ? (at === null ? { line: 1, column: 1 } : position(original, at)) : { line: err.line, column: err.column }), severity, code: 'clarus', message }
      // Its other places and fix (#2076 P4): a .tscl's only, a page source's are in the text it generates
      if (!src && err.related) d.related = err.related.map((r) => ({ ...r, file }))
      if (!src && err.fix) d.fix = err.fix
      if (err.code) {
        Object.assign(d, { id: err.code, url: ERRORS_URL + err.code })
        frames.set(d, frame((src ? original : source).split('\n')[d.line - 1] ?? '', d.line, d.column, err.code, d.related))
      }
      diagnostics.push(d)
    }
    // #2097: an @import that points nowhere fails the build; it fails check too, where it's written.
    if (!src && parsed) {
      for (const imp of [...parsed.imports, ...parsed.dataImports, ...parsed.cssImports]) {
        if (unresolvedImport(root, path, imp.from, aliases, options.viteAliases)) located(new ClarusError(unresolvedMessage(imp.from), file, source, imp.start))
      }
    }
    // Its folder and config layouts wrap a page (#847): its top-level @slot fills are theirs, as in the build.
    const layouts = layoutsFor(root, path, options.layouts ?? [], folders)
    // A folder layout's own fills are the layouts' around it (#850 P2), typed by their slots.
    const parentLayouts = layouts ? undefined : parentLayoutsFor(root, path, options.layouts ?? [], folders)
    let generatedOk = true
    const lintSaid = (w: Diagnostic): boolean => diagnostics.some((d) => d.file === w.file && d.line === w.line && d.column === w.column && d.message === w.message)
    try {
      const loader = loaderOf(path)
      const componentLoader = !!loader && !!componentLoaderOf(root, path, folders)
      const { code, mappings, loaderSpan, answerSpan, fills, events } = generateTs(source, file, { ...(loader ? { loader, componentLoader } : {}), components: names, layouts: layouts ?? parentLayouts, ...(parsed ? { parsed } : {}), importOf: (from) => outsideImport(path, from) ?? rootImport(resolve(virtualRoot, `${file}.ts`), from) })
      const vpath = resolve(virtualRoot, `${file}.ts`)
      put(vpath, code)
      // x.tscl?render (#894·2): the component's own render, typed by its props, where a file name may hold a "?"
      // (TypeScript looks for x.tscl?render.ts before the untyped declaration in render.d.ts; Windows keeps that one)
      if (process.platform !== 'win32') {
        const rpath = resolve(virtualRoot, `${file}?render.ts`)
        // the virtual file itself, extension and all (NodeNext doesn't add one), its name escaped (#1873 review)
        put(rpath, `export { render } from ${JSON.stringify(`./${basename(file)}.ts`)}\n`)
        renders.add(rpath)
      }
      generated.set(vpath, { file, source, code, mappings, loaderSpan, fills, events, ...(src ? { original } : {}), ...(answerSpan ? { answerSpan, answers: answerAt(root, path) } : {}) })
    } catch (err) {
      if (!(err instanceof ClarusError)) throw err
      located(err)
      generatedOk = false
    }
    // The compiler's own rules too (what an island may hold, and the like), so check fails where the build would.
    // Kept below only where nothing else is reported on that line (TypeScript often says the same thing first).
    // Its warnings too (#874: @for without track, a state changed in place…), as the build prints them; one lint
    // reports at the same place (one-root, an error since 0.38) is lint's, as in the editor.
    if (generatedOk) try {
      const { warnings, stateful } = compile(source, { file, target: 'client', components: names, icon: (name) => resolveIcon(name, path), iconModule: (spec) => iconModule(spec, path, aliases), renderImports: inIslands.has(realpathSync(path)), layouts, parentLayouts })
      // #1962: an island's content for a slot its component places twice, when it holds a block
      if (stateful && parsed) warnings.push(...slotPlacedTwice(parsed, file, source, (from) => {
        const found = from.replace(/\?.*$/, '').endsWith('.tscl') ? importFile(root, path, from, aliases) : undefined
        try { return found ? parsedOf(found, readRaw(found)) : undefined } catch { return undefined }
      }))
      const before = diagnostics.length
      for (const w of warnings) located(w, 'warning')
      compilerOnly.push(...diagnostics.splice(before).filter((w) => !lintSaid(w)))
    } catch (err) {
      if (!(err instanceof ClarusError)) throw err
      const before = diagnostics.length
      located(err)
      compilerOnly.push(...diagnostics.splice(before).filter((e) => !lintSaid(e)))
    }
    // <icon> names, against the sets installed for this package (a template error was reported above).
    try {
      for (const err of checkIcons(parsed ?? parse(source, file), file, source, (name) => resolveIcon(name, path), (spec) => iconModule(spec, path, aliases))) located(err)
    } catch {}
  }

  // Components from packages: a virtual file each (mirroring the package's folders, so their imports of each other
  // resolve), with their other relative imports made absolute, so they reach the real files. Their own errors are
  // the package's; what's checked is how the app uses them (paths below map each package specifier to its file).
  const appRoot = realpathSync(root)
  const paths: Record<string, string[]> = {}
  const virtualOf = new Map<string, string>()
  // The text each file is checked as, by real path (a symlinked root gives real paths here): a page source's
  // generated .tscl, with the imports its conversion adds.
  const converted = new Map(views.map((v) => [realpathSync(resolve(root, v.file)), v.source]))
  const textOf = (p: string) => converted.get(realpathSync(p)) ?? readFileSync(p, 'utf8')
  const components = reachableComponents(root, pageFiles, textOf, ['.tscl'], aliases, names)
  for (const path of components.filter((p) => !p.startsWith(resolve(appRoot, 'src') + sep))) {
    touch()
    const vpath = outsideVirtual(path)
    virtualOf.set(path, vpath)
    const source = readFileSync(path, 'utf8').replace(/^(@import\b.*?\bfrom\s+)(['"])(\.{1,2}\/[^'"]*)\2/gm, (all, head: string, q: string, spec: string) =>
      spec.endsWith('.tscl') ? all : `${head}${q}${posix(resolve(dirname(path), spec))}${q}`)
    try {
      const { code, mappings } = generateTs(source, posix(relative(root, path)))
      put(vpath, code)
      generated.set(vpath, { file: posix(relative(root, path)), source, code, mappings, fromPackage: true })
    } catch (err) {
      if (!(err instanceof ClarusError)) throw err // a package's own template errors are its own
    }
  }
  const require = createRequire(resolve(root, 'package.json'))
  const mapSpecifier = (spec: string) => {
    try {
      // An alias (~/, tsconfig paths, resolve.alias) first, as the build resolves it; then a package.
      const file = realpathSync(resolveAlias(spec, aliases) ?? require.resolve(spec))
      // A package's (or an outside folder's) component, or one of this project's own .tscl files.
      const target = virtualOf.get(file) ?? (file.startsWith(appRoot + sep) ? resolve(virtualRoot, `${relative(appRoot, file)}.ts`) : undefined)
      if (target) paths[`${spec}.ts`] = [`./${posix(relative(resolve(root, '.clarusjs'), target))}`]
    } catch {} // an unresolvable import is reported where it's written (#2097, unresolvedImport)
  }
  for (const path of components) {
    touch()
    for (const m of textOf(path).matchAll(/^@import\s+[A-Za-z_$][\w-]*\s+from\s+(['"])([^'"./][^'"]*\.tscl)\1/gm)) mapSpecifier(m[2]!)
  }
  // Library components used by name (no @import line): their package paths too.
  for (const spec of Object.values(names ?? {}).flat()) if (!spec.startsWith('/') && spec.endsWith('.tscl')) mapSpecifier(spec)

  // Path aliases (~/, tsconfig/jsconfig paths), as the build resolves them: each to the real folder, then to its
  // mirror of generated template files (a component import resolves to its .tscl.ts there). They replace the
  // project's own paths, which `paths` here would hide (TypeScript doesn't merge them).
  const fromCheck = (path: string) => { const rel = posix(relative(resolve(root, '.clarusjs'), path)); return rel.startsWith('.') ? rel : `./${rel}` }
  // Root paths ('/src/layouts/docs.tscl'), which Vite resolves from the project root.
  paths['/*'] = ['../*', './virtual/*']
  for (const alias of aliases) {
    const mirror = resolve(virtualRoot, relative(root, alias.replacement))
    const targets = (tail: string) => [fromCheck(alias.replacement) + tail, fromCheck(mirror) + tail].map((p) => p.replace(/\/\/\*$/, '/*'))
    // A prefix ('~/'), an exact key, or (a Vite alias) the key itself and anything under it.
    if (alias.find.endsWith('/')) paths[`${alias.find}*`] = targets('/*')
    else {
      paths[alias.find] = targets('')
      if (!alias.exact) paths[`${alias.find}/*`] = targets('/*')
    }
  }

  // The view registry: every view's name → its inputs, so render(name, props) is checked. Declarations only, so apps
  // can add .clarusjs/views.d.ts to their own tsconfig's include and get the same types in their editor.
  mkdirSync(resolve(root, '.clarusjs'), { recursive: true })
  // #2120: the engines' templates under src/, named as the server entry registers them
  writeFileSync(resolve(root, '.clarusjs/views.d.ts'), viewsDeclaration(views, {
    templates,
    builtinTilde: aliases.some((a) => a.builtin),
    alias: (spec) => {
      const to = resolveAlias(spec, aliases)
      if (!to || !isAbsolute(to)) return undefined // an alias to a package name stays as written
      const path = relative(resolve(root, '.clarusjs'), to).replace(/\\/g, '/')
      return path.startsWith('.') ? path : `./${path}`
    },
  }))
  // The routes: every page → its params, so href() from clarusjs/navigation only takes real routes. Also for apps'
  // own tsconfig (add .clarusjs/routes.d.ts to include).
  // The endpoints too: each route → its handlers, so api() from clarusjs/fetch only takes real endpoints (#1594).
  writeRouteTypes(root, folders)

  // A component's server side as a DOM-environment test imports it (x.tscl?render, #894). A script file (no import or
  // export), so apps can include it in their own tsconfig too.
  // Typed per component beside its virtual file where a file name may hold a "?" (#894·2); this one is the fallback.
  writeFileSync(resolve(root, '.clarusjs/render.d.ts'), [
    '// Generated by clarusjs check: what x.tscl?render gives a test, the component\'s server render. Declarations only.',
    "declare module '*.tscl?render' {",
    '  export function render(props?: object, slots?: { [name: string]: string | ((data: any, cx?: any) => string) }, options?: { class?: string }): string | Promise<string>',
    '}',
    '',
  ].join('\n'))

  // The project's own settings, plus what checking templates needs. rootDirs lets virtual files and real sources import
  // each other. noImplicitAny stays the project's (#2091): turned off, it changes inference (an evolving array, a rest
  // parameter's tuple), so tsc's own run would differ; a component's script may be JavaScript, so its implicit anys are
  // left out below instead. With no tsconfig it's off, as it always was.
  // A JavaScript project's jsconfig.json counts like a tsconfig.json.
  const own = ['tsconfig.json', 'jsconfig.json'].find((name) => existsSync(resolve(root, name)))
  const hasConfig = own !== undefined
  // The project's declaration files outside src/, as tsc resolves its include (#2078): through its extends, comments
  // and trailing commas, read by tsc --showConfig's expanded file list. An extends never passes include on once this
  // config sets its own, so ambient types (types/**/*.d.ts) were lost. Only declarations: other sources it includes
  // (tests, fixtures) stay unchecked, as they always were.
  const tsDir = typescriptDir(root, options.typescript)
  const declarations = (): string[] => {
    if (!hasConfig || !tsDir) return []
    const shown = spawnSync(process.execPath, [tscOf(tsDir), '--showConfig', '-p', own], { cwd: root, encoding: 'utf8', timeout: 60_000 })
    let resolved: { files?: string[] }
    try { resolved = JSON.parse(shown.stdout) } catch { return [] } // an invalid tsconfig: tsc itself reports it below
    // Each relative to the project's folder; from .clarusjs/ one level down
    // A .d.ts, or a .ts declaring ambient types (#2086: a generator's `declare global`). One unreadable is kept: tsc reports it.
    const ambient = (f: string) => {
      if (/\.d\.[cm]?ts$/.test(f)) return true
      if (!/\.[cm]?ts$/.test(f)) return false
      try { return declaresAmbient(readFileSync(resolve(root, f), 'utf8')) } catch { return true }
    }
    return (resolved.files ?? []).filter((f) => !/^(?:\.\/)?src\//.test(f) && ambient(f)).map((f) => (isAbsolute(f) ? f : '../' + f.replace(/^\.\//, '')))
  }
  const ambient = declarations()
  const config = {
    ...(hasConfig ? { extends: `../${own}` } : {}),
    compilerOptions: {
      ...(hasConfig ? {} : { strict: true, target: 'ES2023', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2023', 'DOM', 'DOM.Iterable'] }),
      noEmit: true,
      // Where output would go doesn't apply: it emits nothing, and an inherited outDir (or rootDir) roots the program at
      // .clarusjs/, which puts every source outside it (TS6059, #2077). null clears the project's value.
      outDir: null,
      declarationDir: null,
      rootDir: null,
      composite: false,
      allowImportingTsExtensions: true,
      ...(hasConfig ? {} : { noImplicitAny: false }),
      skipLibCheck: true,
      // Whole types in messages (#1590 review): a component's events are read from one, and a long union is shortened.
      noErrorTruncation: true,
      rootDirs: ['..', './virtual', './types'], // ./types: each route's ./$types (#1725)
      paths,
    },
    // env.d.ts: the env option's types (#602), written on every run (#2125). A missing file here is simply not matched.
    // TypeScript 7.1's content mappers (an app's tsconfig may name clarusjs's): this check reads its own generated
    // files, and without --runExternalCode a mapper is TS18068.
    contentMappers: [],
    ...(ambient.length ? { files: ambient } : {}),
    include: ['../src', './virtual', './views.d.ts', './routes.d.ts', './endpoints.d.ts', './render.d.ts', './env.d.ts', './plugins.d.ts'],
  }
  const configPath = resolve(root, '.clarusjs/tsconfig.check.json')
  mkdirSync(dirname(configPath), { recursive: true })
  writeFileSync(configPath, JSON.stringify(config, null, 2))

  // Generated files of components deleted (or no longer generating) since the last run.
  const stale = (dir: string): void => {
    for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
      const path = resolve(dir, e.name)
      if (e.isDirectory()) stale(path)
      else if (!generated.has(path) && !renders.has(path)) rmSync(path)
    }
  }
  stale(virtualRoot)

  // #850: no TypeScript in the project: said once, and the template's own errors are still reported.
  if (!tsDir) diagnostics.push({ file: 'package.json', line: 1, column: 1, severity: 'error', code: 'tsc', message: 'clarusjs check needs TypeScript, and this project has none: install it (pnpm add -D typescript, or npm install -D typescript)' })
  let run: { stdout: string; stderr: string; status: number | null; signal?: NodeJS.Signals | null; error?: Error } = { stdout: '', stderr: '', status: 0 }
  let timedOut = false
  if (tsDir) {
    const tsc = tscOf(tsDir)
    const buildInfo = resolve(root, '.clarusjs/check.tsbuildinfo')
    // tsc writes the build info in place: through a copy renamed over it, a run killed mid-write leaves the last good one.
    const temp = `${buildInfo}.${process.pid}.tmp`
    if (existsSync(buildInfo)) copyFileSync(buildInfo, temp)
    touch() // tsc is the long part, stopped before the deadline (below): the lock is at most `every` old as it starts
    // This thread is blocked while tsc runs, so it can't refresh the lock: tsc stops a minute before a waiter could take
    // the lock over, and never outlives the run that started it for longer.
    const tscTimeout = options.tscTimeout ?? LOCK_DEADLINE - 60_000
    try {
      run = spawnSync(process.execPath, [tsc, '-p', configPath, '--pretty', 'false', '--incremental', '--tsBuildInfoFile', temp], { cwd: root, encoding: 'utf8', timeout: tscTimeout })
      timedOut = (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT'
      if (timedOut) {
        diagnostics.push({ file: posix(relative(root, configPath)), line: 1, column: 1, severity: 'error', code: 'tsc', message: `TypeScript didn't finish in ${tscTimeout / 1000} s and was stopped (a longer run would outlive the check's lock)` })
      } else if (existsSync(temp)) renameSync(temp, buildInfo)
    } finally {
      rmSync(temp, { force: true })
    }
    touch()
  }

  const configFile = posix(relative(root, configPath))
  let seen = 0 // tsc's error lines, reported or not (a package's own are left out)
  for (const line of `${run.stdout}\n${run.stderr}`.split('\n')) {
    // An error without a file (a missing types entry, an option TypeScript refuses): the check's config, at 1:1
    const global = /^error (TS\d+): (.*)$/.exec(line.trim())
    if (global) { seen++; diagnostics.push({ file: configFile, line: 1, column: 1, severity: 'error', code: global[1]!, message: global[2]! }); continue }
    const m = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line.trim())
    if (!m) continue
    seen++
    const path = resolve(root, m[1]!)
    const g = generated.get(path)
    // Errors inside a package (its components or its .ts files) are the package's, not the app's.
    if (g?.fromPackage || (!g && (!resolve(path).startsWith(resolve(root) + sep) || path.includes(`${sep}node_modules${sep}`)))) continue
    // An implicit any in a component's script (#2091): plain JavaScript there has untyped parameters
    if (g && IMPLICIT_ANY.has(m[4]!)) continue
    if (!g) {
      diagnostics.push({ file: posix(relative(root, path)), line: Number(m[2]), column: Number(m[3]), severity: 'error', code: m[4]!, message: m[5]! })
      continue
    }
    const lines = g.code.split('\n')
    const offset = lines.slice(0, Number(m[2]) - 1).reduce((n, l) => n + l.length + 1, 0) + Number(m[3]) - 1
    let source = toSourceOffset(g.mappings, offset)
    // A page source: from its generated .tscl text back to the file's own text.
    if (source !== null && g.original !== undefined) source = inSource(g.original, g.source, source)
    const at = source === null ? { line: 1, column: 1 } : position(g.original ?? g.source, source)
    const fromLoader = g.loaderSpan && offset >= g.loaderSpan[0] && offset < g.loaderSpan[1]
    // #2145: reported in the .load.ts, at its load(), once
    if (g.answers && offset >= g.answerSpan![0] && offset < g.answerSpan![1]) { diagnostics.push(g.answers); continue }
    // A fill's name that isn't one of the component's slots (#862): the template's error, saying which slots there are.
    const fill = m[4] === 'TS2345' ? g.fills?.find((f) => f.at === offset) : undefined
    if (fill) { diagnostics.push({ file: g.file, ...at, severity: 'error', code: 'clarus', message: unknownSlotMessage(fill, m[5]!) }); continue }
    // An event the tag's component doesn't send (#833): named, with the events it does.
    const event = m[4] === 'TS2322' || m[4] === 'TS2820' ? g.events?.find((e) => e.at === offset) : undefined
    if (event) { diagnostics.push({ file: g.file, ...at, severity: 'error', code: 'clarus', message: unknownEventMessage(event, m[5]!) }); continue }
    // A function passed to an island (#833): the template's error too.
    const toIsland = islandInputMessage(m[5]!)
    if (toIsland) { diagnostics.push({ file: g.file, ...at, severity: 'error', code: 'clarus', message: toIsland }); continue }
    const message = fromLoader ? `load() returns a value that doesn't fit this page's inputs: ${m[5]}` : source === null ? `${m[5]} (in generated code)` : m[5]!
    diagnostics.push({ file: g.file, ...at, severity: 'error', code: m[4]!, message })
  }

  // tsc failed and said nothing this reads (it crashed, or its output changed): never "No errors."
  if (run.status !== 0 && !seen && !timedOut) diagnostics.push({ file: configFile, line: 1, column: 1, severity: 'error', code: 'tsc', message: `TypeScript exited with ${run.status ?? run.signal ?? run.error?.message}: ${`${run.stderr}\n${run.stdout}`.trim().split('\n')[0] || 'no output'}` })
  const errorLines = new Set(diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line}`))
  diagnostics.push(...compilerOnly.filter((d) => !errorLines.has(`${d.file}:${d.line}`)))
  // #2097: an @import reported as unresolved where it's written isn't reported again by TypeScript, as the generated
  // module it can't find (`'./menu.tscl.ts'`, at 1:1 of generated code).
  const unresolvedAt = new Map<string, Set<string>>()
  for (const d of diagnostics) {
    const m = /^cannot resolve '([^']+)'/.exec(d.message)
    if (d.code === 'clarus' && m) (unresolvedAt.get(d.file) ?? unresolvedAt.set(d.file, new Set()).get(d.file)!).add(m[1]!.replace(/\?.*$/, ''))
  }
  if (unresolvedAt.size) {
    const again = (d: Diagnostic) => {
      const m = d.code === 'TS2307' ? /^Cannot find module '([^']+)'/.exec(d.message) : null
      const specs = m && unresolvedAt.get(d.file)
      return !!specs && [...specs].some((spec) => m![1] === spec || m![1] === `${spec}.ts` || m![1]!.replace(/\.ts$/, '') === spec.replace(/\.ts$/, ''))
    }
    for (let i = diagnostics.length - 1; i >= 0; i--) if (again(diagnostics[i]!)) diagnostics.splice(i, 1)
  }
  diagnostics.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column)
  return {
    diagnostics,
    exitCode: diagnostics.some((d) => d.severity === 'error' || options.strict) ? 1 : 0,
    // A coded error's line as before, then its frame and where its code is explained (#2076): indented, so the first
    // line of each still reads as one diagnostic
    text: diagnostics.flatMap((d) => [`${d.file}:${d.line}:${d.column} ${d.severity} ${d.code}: ${d.message}`, ...(frames.get(d) ?? [])]).join('\n'),
    json: JSON.stringify(diagnostics, null, 2),
    ...(options.fix ? { fixed } : {}),
  }
}
