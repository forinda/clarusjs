// Component styles: each component's compiled CSS (cached by its source), served on its own in dev (note.tscl.css,
// #728) and gathered for a build into one stylesheet per set of components that pages use (#824 P1).
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { routeFromFile } from '../server/handler.ts'
import { clientCompile, type pageGraph, type Files } from './graph.ts'
import { normalizePath } from 'vite'
import { real, STYLES_ENTRY, STYLES_DIR } from './shared.ts'

/** A component's compiled CSS ('' without a top-level <style>), from the cache while its source is unchanged. */
export function componentCss(root: string, files: Files, file: string, text = files.read(file, root)): string {
  // Only a top-level <style> gives a component CSS: most files (every Markdown page) have none, so skip compiling.
  if (!/<style[\s>]/i.test(text)) return ''
  // The scope comes from the path relative to the app root: one file in two apps (a workspace) has two.
  // Cached by its source (clientCompile): a change recompiles only the file that changed (a site with hundreds of
  // styled components otherwise compiles all of them on every edit).
  return clientCompile(file, text, files.compileOptions(file, root)).css
}

/**
 * A component's stylesheet in dev (#728): its own CSS module, served by Vite and linked by the pages that use it, at
 * the component's path plus .css (note.tscl.css). A path, not a query: Vite's client relinks an updated stylesheet as
 * its path plus ?t=…, dropping any other query.
 */
export const STYLE_SUFFIX = '.css'

/**
 * The order components' styles come in, the same in dev (a link each) and in a build (one stylesheet), so rules of equal
 * specificity resolve alike: src/ files in the order src/ lists them, then the rest (packages) by path.
 */
export function styleOrder(root: string, files: Pick<Files, 'find'>): (a: string, b: string) => number {
  const key = (f: string) => normalizePath(real(f))
  const order = new Map(files.find(resolve(root, 'src')).map((f, i) => [key(f), i]))
  return (a, b) => {
    const [x, y] = [order.get(key(a)) ?? Infinity, order.get(key(b)) ?? Infinity]
    if (x !== y) return x < y ? -1 : 1
    return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0
  }
}

/**
 * #824 P1: each page's component stylesheet in a build, by entry name, and what each holds: the styled components the
 * page uses (its own file, its layouts and everything they reach), as dev links them, in styleOrder; plus those no page
 * reaches (views for render(name)), which every page keeps, as before. Pages with the same set share one, named by a
 * hash of it, so the plugin's config hook and the server entry agree. `client`: the client routes, whose shell links
 * every one's styles (and the 404 and 500 pages'): they share one sheet, their sets together, so each component's
 * rules are in it once and in order (two sheets repeating a shared one's rules would reorder the cascade).
 * ponytail: one sheet per set, so a component on most pages is in many sheets (cached once per set, not once per
 * site); a shared sheet would need the cascade order kept across two files. Dev doesn't link the unreached ones.
 */
export function styleGroups(root: string, files: Files, graph: ReturnType<typeof pageGraph>, client: Iterable<string> = []): { byRoute: Map<string, string>; sheets: Map<string, string[]> } {
  const key = (f: string) => normalizePath(real(f))
  const known = new Map<string, boolean>()
  const styled = (f: string) => {
    const k = key(f)
    if (!known.has(k)) { let has = false; try { has = componentCss(root, files, f) !== '' } catch {} known.set(k, has) }
    return known.get(k)!
  }
  const posix = (f: string) => relative(root, f).split(sep).join('/')
  const pageOf = new Map(files.pages(root).map((p) => [routeFromFile(`/${posix(p)}`, files.folders), p]))
  const reached = new Set<string>()
  const sets = new Map<string, string[]>()
  for (const [route, { components }] of graph) {
    const mine = new Map([...components, pageOf.get(route) ?? ''].filter((f) => f && styled(f)).map((f) => [key(f), f]))
    for (const k of mine.keys()) reached.add(k)
    sets.set(route, [...mine.values()])
  }
  const shell = new Set(client)
  if (shell.size) {
    for (const r of ['/404', '/500']) shell.add(r)
    const together = [...new Map([...shell].flatMap((r) => sets.get(r) ?? []).map((f) => [key(f), f])).values()]
    for (const r of shell) if (sets.has(r)) sets.set(r, together)
  }
  const unreached = files.components(root).filter((f) => !reached.has(key(f)) && styled(f))
  const order = styleOrder(root, files)
  const byRoute = new Map<string, string>()
  const sheets = new Map<string, string[]>()
  for (const [route, list] of sets) {
    const all = [...list, ...unreached].sort(order)
    if (!all.length) continue
    const name = `${STYLES_ENTRY}-${createHash('sha256').update(all.map(posix).join('\n')).digest('hex').slice(0, 8)}`
    byRoute.set(route, name)
    sheets.set(name, all)
  }
  return { byRoute, sheets }
}

/**
 * Write each sheet (styleGroups()) to .clarusjs/styles/NAME.css, taking away the ones no page links any more: the
 * written files, by entry name.
 */
export function writeStyles(root: string, files: Files, sheets: Map<string, string[]>): Map<string, string> {
  const dir = resolve(root, STYLES_DIR)
  const out = new Map<string, string>()
  for (const [name, list] of sheets) out.set(name, writeSheet(root, files, list, resolve(dir, `${name}.css`)))
  let have: string[] = []
  try { have = readdirSync(dir) } catch {}
  for (const f of have) if (f.endsWith('.css') && !sheets.has(f.slice(0, -4))) rmSync(resolve(dir, f), { force: true })
  return out
}

/**
 * Standard selectors (CSS Overflow 5's scroll buttons and markers) the minifier, lightningcss, doesn't know yet: it keeps
 * their rules but warns on every build. These warnings are left out; any other unknown pseudo-class (a typo) still warns.
 * ponytail: a fixed list; take a name out once lightningcss parses it.
 */
const NEW_SELECTORS = /^(?:\S*\s)?\[lightningcss minify\] '(?:(?:target-current|target-before|target-after)' is not recognized as a valid pseudo-class|(?:scroll-button|scroll-marker|scroll-marker-group|column)' is not recognized as a valid pseudo-element)/
const QUIET = Symbol('clarusjs.quiet')

/**
 * The logger Vite should use: `logger` with the minifier's warnings about NEW_SELECTORS left out. A new object that
 * delegates to it, so the app's own logger (frozen, or shared with another build) is never changed.
 */
export function quietLogger<L extends { warn(msg: string, options?: never): void }>(logger: L): L {
  if ((logger as { [QUIET]?: true })[QUIET]) return logger
  const warn = (msg: string, options?: never) => { if (!NEW_SELECTORS.test(msg.replace(/\x1b\[[0-9;]*m/g, ''))) logger.warn(msg, options) }
  return Object.create(logger, { warn: { value: warn }, [QUIET]: { value: true } }) as L
}

/** A component's leading @reference and @import statements, which a sheet gathers at its top. */
const STATEMENTS = /^(?:[ \t]*@(?:reference|import)\b[^;{]*;[ \t]*\n?)+/

/**
 * #824 P5: a CSS error the build reports in a gathered sheet (lightningcss's, while minifying), as an error at the
 * component's own file, line and column: the sheet's `/* src/x.tscl *\/` banner names the component, its compile's
 * cssLines map the line, and the column is counted back from the line's end (scoping rewrites a selector's start, not
 * its end). Undefined for any other error.
 * ponytail: the column is the line's start when the error is inside what scoping rewrote; a column map per selector
 * would place it there too.
 */
export function locateCssError(root: string, files: Files, err: unknown): Error | undefined {
  const count = (text: string) => text.split('\n').length - 1
  for (const e of [err, ...((err as { errors?: unknown[] } | undefined)?.errors ?? [])]) {
    const c = ((e as { cause?: unknown } | undefined)?.cause ?? e) as { loc?: { line: number; column: number }; source?: unknown; message?: unknown }
    if (!c?.loc || typeof c.source !== 'string' || typeof c.message !== 'string') continue
    const sheet = c.source.split('\n')
    for (let i = c.loc.line - 2; i >= 0; i--) {
      const banner = /^\/\* (.+) \*\/$/.exec(sheet[i]!)?.[1]
      if (!banner) continue
      const file = resolve(root, banner)
      let text: string, compiled: ReturnType<typeof clientCompile>
      try { text = files.read(file, root); compiled = clientCompile(file, text, files.compileOptions(file, root)) } catch { continue }
      if (!compiled.css || !compiled.cssLines) continue
      const cssLine = c.loc.line - (i + 1) + count(STATEMENTS.exec(compiled.css)?.[0] ?? '')
      const [from, to] = compiled.cssLines.filter(([l]) => l <= cssLine).at(-1) ?? [1, 1]
      const line = to + cssLine - from
      // The source line up to its </style> (a one-line block), as the CSS line ends there
      const ours = compiled.css.split('\n')[cssLine - 1] ?? '', theirs = (text.split('\n')[line - 1] ?? '').replace(/<\/style[\s>].*$/i, '')
      const back = ours.length - c.loc.column
      const column = back >= 0 && back < theirs.length && ours.slice(c.loc.column - 1) === theirs.slice(theirs.length - back - 1) ? theirs.length - back : 1
      const reason = c.message.split('\n')[0]!.replace(/^\[[^\]]*\]\s*/, '')
      return new Error(`${banner}:${line}:${column} ${reason}`, { cause: err })
    }
  }
  return undefined
}

/** One sheet: the components' CSS in the order given, their @reference and @import statements at the top. */
function writeSheet(root: string, files: Files, list: string[], target: string): string {
  let css = ''
  // @reference and @import statements (the compiler puts them first) gather at the top of the file, once each, with
  // relative paths rewritten from the component's folder to .clarusjs/ ("tailwindcss" and URLs stay as written).
  const head = new Set<string>()
  const outDir = resolve(target, '..')
  for (const file of list) {
    try {
      let out = componentCss(root, files, file)
      if (!out) continue
      out = out.replace(STATEMENTS, (statements) => {
        for (const statement of statements.split(';').map((x) => x.trim()).filter(Boolean)) {
          head.add(statement.replace(/(["'])(\.{1,2}\/[^"']*)\1/, (_, q: string, spec: string) => {
            const target = relative(outDir, resolve(file, '..', spec)).split(sep).join('/')
            return q + (target.startsWith('.') ? target : `./${target}`) + q
          }) + ';')
        }
        return ''
      })
      // On a line of its own, after CSS that may not end its line: locateCssError() finds components by it
      if (out) css += `${css && !css.endsWith('\n') ? '\n' : ''}/* ${relative(root, file).split(sep).join('/')} */\n${out}`
    } catch {} // compile errors are reported when the component itself is compiled
  }
  css = [...head].map((x) => `${x}\n`).join('') + css
  // Written only when it changed (#1051): the config hook runs per environment, and a rewrite wakes file watchers.
  let old: string | undefined
  try { old = readFileSync(target, 'utf8') } catch {}
  if (old !== css) {
    mkdirSync(outDir, { recursive: true })
    writeFileSync(target, css)
  }
  return target
}
