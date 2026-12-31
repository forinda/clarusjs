// Which files make up each page: its layouts, the components it uses (transitively, packages too), the stylesheets
// they import, and their loaders. The dev server links and the build bundles from it.
import { existsSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { autoImport, type ComponentNames } from '../compiler/components.ts'
import { compile, rowTemplates, type CompileOptions } from '../compiler/index.ts'
import { parse, slotNames } from '../compiler/parse.ts'
import { resolvePackage } from './build.ts'
import type { IslandWhy, RouteParts } from './manifest.ts'
import { islandReason } from '../compiler/ir.ts'
import { resolveAlias, type Alias } from './aliases.ts'
import { modeFor, routeMatches, type ModeTable } from '../server/modes.ts'
import { guardFiles, isPageFile, routeFromFile } from '../server/handler.ts'
import { iconsFor, real } from './shared.ts'
import { folderLayouts } from './folder-layouts.ts'
import { folderOf, PAGES, type Folder } from '../server/folders.ts'

/** How the plugin finds and reads component files: .tscl, plus the extensions of its page sources. */
export type Files = {
  find(dir: string): string[]
  /** The route folders (#1620), page folders first. */
  folders: Folder[]
  /** The page files in the page folders: not the + files (layouts). */
  pages(root: string): string[]
  /** A page's folder and config layouts (#456), for compile(); undefined for other files. */
  layouts(file: string, root: string): string[] | undefined
  /**
   * The options compile() lowers a file with (#1745): the transform's, and the graph's client compile's (its CSS, the
   * stateful check), so both share one lowering (compile's front cache, #887 P3).
   */
  compileOptions(file: string, root: string): FrontOptions
  /** The automatic component names (#458), for compile(); undefined when off. Worked out once (#887): */
  names(root: string): ComponentNames | undefined
  /** …again after files are added or removed (a dev server's watcher, a `vite build --watch` rebuild). */
  forget?(): void
  /** `onDependency`: each other file a page source's output depends on (addDependency). */
  read(file: string, root: string, onDependency?: (file: string) => void): string
  /** Every component of the app: those under src/, and every .tscl their @imports reach, in packages too. `onRead` hears of each file as it is read (a build's progress), `onDependency` of each file a source included. */
  components(root: string, onRead?: (file: string) => void, onDependency?: (file: string) => void): string[]
}

/** What compile() lowers a file with, past its path: the rest (target, clientUrl, hot…) only its emit reads. */
export type FrontOptions = Partial<Pick<CompileOptions, 'file'>> & Pick<CompileOptions, 'scope' | 'collapseWhitespace' | 'layouts' | 'layoutSlots' | 'layoutFills' | 'parentLayouts' | 'components' | 'base' | 'iconModule'>

// What the plugin learns from each file, kept per source text for the life of the process. Vite's builder resolves the
// config again for each environment (the config hook runs three times in one build), and the page graph, reachable
// components, layouts and the stateful check all read every page: a large page was parsed 32 times in one build.
// ponytail: unbounded, one entry per file (its latest text).
const parses = new Map<string, { text: string; names: ComponentNames | undefined; parsed: ReturnType<typeof parse> }>()
// One client compile per file, source and options, for both its stylesheet (componentCss) and the stateful check: an
// island with a <style> was compiled for each (#887). The scope doesn't change whether it's an island.
const clientCompiles = new Map<string, { text: string; key: string; names: ComponentNames | undefined; out: { stateful: boolean; css: string; cssLines?: [number, number][] } }>()
// One entry per file, however it's named: the disk walk keeps the project's path as given (a symlink, a Windows short
// name, backslashes) while Vite's ids are real forward-slash paths. Also the name compile() gets (compileOptions): the
// two builds and the graph may reach one island by different spellings, and compile's lowering is cached by it (#1742).
export const id = (file: string) => real(file).replace(/\\/g, '/')

/** A file's parse (shared, read only), with automatic imports when `names` is given. */
export function parseFile(file: string, text: string, names: ComponentNames | undefined): ReturnType<typeof parse> {
  // The names are one object per project (files.names, worked out once): compared by identity (#889), not as JSON per call.
  const known = parses.get(id(file))
  if (known?.text === text && known.names === names) return known.parsed
  const parsed = parse(text, file)
  if (names) autoImport(parsed, names, file, text)
  parses.set(id(file), { text, names, parsed })
  return parsed
}

/** A component's client compile (whether it's an island, its CSS), once per source and options (files.compileOptions). */
export function clientCompile(file: string, text: string, options: FrontOptions): { stateful: boolean; css: string; cssLines?: [number, number][] } {
  const key = JSON.stringify({ ...options, components: undefined })
  const known = clientCompiles.get(id(file))
  if (known?.text === text && known.key === key && known.names === options.components) return known.out
  // The path as options names it (asRoot: the transform's spelling), else as given with forward slashes: compile's front
  // cache is keyed by it, so the graph's compile and the transform's share one lowering (#1745, #1742).
  const { stateful, css, cssLines } = compile(text, { file: sep === '\\' ? file.replace(/\\/g, '/') : file, ...options, target: 'client', icon: iconsFor(file) })
  const out = { stateful, css, ...(cssLines && { cssLines }) }
  clientCompiles.set(id(file), { text, key, names: options.components, out })
  return out
}

/** Whether a component is an island, from one client compile per source and options. */
export function isStateful(file: string, text: string, options: FrontOptions): boolean {
  // Without a <script>, only a @model input makes an island (isIsland in compiler/ir.ts; a page's layouts don't change
  // it): the parse says so without a compile. Every Markdown page is one, and compiling them was a tenth of a build.
  const parsed = parseFile(file, text, options.components)
  if (!parsed.script) return parsed.inputs.some((i) => i.model)
  return clientCompile(file, text, options).stateful
}

/**
 * Each page's stylesheets (absolute paths), from its own `@import './x.css'` and its components', transitively.
 * Dependencies come first, so a layout's base CSS is linked before what the page adds.
 */
/** The file an import in `file` names: relative to it, root-relative ('/src/layouts/docs.tscl'), a path alias, or a package's. */
export function importedFile(root: string, file: string, from: string, aliases: Alias[] = []): string | undefined {
  const path = from.replace(/\?.*$/, '')
  if (/^[./]/.test(path)) return path.startsWith('/') ? resolve(root, `.${path}`) : resolve(dirname(file), path)
  // A path alias (~/, tsconfig paths, Vite's resolve.alias), else a package specifier (from this file, then the app).
  const alias = resolveAlias(path, aliases)
  if (alias) return alias
  const found = resolvePackage(root, file, path)
  return found && realpathSync(found)
}

// Walks a file's components (by import and by tag) and stylesheets, each file parsed once per walker.
function walker(root: string, files: Files, aliases: Alias[]) {
  const deps = new Map<string, { css: string[]; components: string[] }>()
  const names = files.names(root)
  const read = (file: string) => {
    if (!deps.has(file)) {
      let parsed
      try {
        // Parsed once per source: the dev server rebuilds this graph after edits (#728), and most files didn't change.
        // Components used by their tag (automatic imports, libraries too) are the page's as well.
        parsed = parseFile(file, files.read(file, root), names)
      } catch { parsed = null } // errors surface on compile
      const target = (from: string) => importedFile(root, file, from, aliases)
      deps.set(file, {
        css: parsed?.cssImports.map((c) => target(c.from)).filter((f): f is string => !!f) ?? [],
        // Components in packages too ('@clarusjs/theme-docs/layout.tscl'): their stylesheets are the page's as well.
        components: parsed?.imports.map((imp) => target(imp.from)).filter((f): f is string => !!f) ?? [],
      })
    }
    return deps.get(file)!
  }
  const collect = (file: string, out: string[], seen: Set<string>) => {
    if (seen.has(file)) return
    seen.add(file)
    const { css, components } = read(file)
    for (const c of components) if (existsSync(c)) collect(c, out, seen)
    for (const sheet of css) if (!out.includes(sheet)) out.push(sheet)
  }
  return collect
}

/**
 * One view's stylesheets and components, itself included (#2120 P2: renderDocument() puts their CSS in its <style>).
 * Walked when its CSS is first asked for, not for every view up front.
 */
export function viewGraph(root: string, files: Files, file: string, aliases: Alias[] = []): { css: string[]; components: string[] } {
  const css: string[] = []
  const seen = new Set<string>()
  const collect = walker(root, files, aliases)
  // A page's folder and config layouts wrap it (#2122 review), as pageGraph() walks them
  for (const layout of pageLayouts(root, file, files)) collect(resolve(root, `.${layout}`), css, seen)
  collect(file, css, seen)
  return { css, components: [...seen] }
}

/**
 * The stylesheets every .tscl view under src/ imports (#2122 review): renderDocument() inlines them, so the client
 * build emits the files they link (fonts, images) even when no page reaches them.
 */
export function viewSheets(root: string, files: Files, aliases: Alias[] = []): string[] {
  const collect = walker(root, files, aliases)
  const css: string[] = []
  const seen = new Set<string>()
  const src = resolve(root, 'src')
  for (const f of files.find(src)) if (f.endsWith('.tscl')) collect(resolve(src, f), css, seen)
  return css
}

export function pageGraph(root: string, files: Files, aliases: Alias[] = []): Map<string, { css: string[]; components: string[] }> {
  const collect = walker(root, files, aliases)
  const pages = new Map<string, { css: string[]; components: string[] }>()
  for (const file of files.pages(root)) {
    const css: string[] = []
    const seen = new Set<string>()
    // Its folder and config layouts (#472) wrap it: their stylesheets, components and loaders are the page's too.
    for (const layout of pageLayouts(root, file, files)) collect(resolve(root, `.${layout}`), css, seen)
    collect(file, css, seen)
    seen.delete(file)
    pages.set(routeFromFile(`/${relative(root, file).split(sep).join('/')}`, files.folders), { css, components: [...seen] })
  }
  return pages
}

/**
 * The components each page may ship as islands (#1649), from the root: the page, its layouts and every component they
 * reach that is stateful. A server route's islands are picked per request; this is the most it can ship. The page graph is
 * worked out on the first call.
 */
export function mayShip(root: string, files: Files, aliases: Alias[] = []): (route: string) => string[] {
  const pages = new Map(files.pages(root).map((f) => [routeFromFile(`/${relative(root, f).split(sep).join('/')}`, files.folders), f]))
  let graph: ReturnType<typeof pageGraph> | undefined
  const island = (file: string) => {
    try { return isStateful(file, files.read(file, root), files.compileOptions(file, root)) } catch { return false } // errors surface on compile
  }
  return (route) => {
    const page = pages.get(route)
    if (!page) return []
    graph ??= pageGraph(root, files, aliases)
    return [page, ...(graph.get(route)?.components ?? [])]
      .filter((f) => existsSync(f) && island(f)) // a page from a source (.md) counts too: files.read converts it
      .map((f) => relative(root, f).split(sep).join('/'))
  }
}

/**
 * Why each component is an island (#1654), by its file from the root: the compiler's first reason, at file:line:col.
 * None for a static component, or one that doesn't compile (compile reports that). A page from a source (.md) is read
 * as the source gives it, so its line and column are in that output.
 */
export function islandWhy(root: string, files: Files): (source: string) => IslandWhy | undefined {
  return (source) => {
    const file = resolve(root, source)
    try {
      const code = files.read(file, root)
      const r = islandReason(parseFile(file, code, files.names(root)), file, code) // the shared parse: it only reads it
      return r && { because: r.because, detail: r.detail, at: `${source}:${r.at.line}:${r.at.col}` }
    } catch {
      return undefined
    }
  }
}

/** A page's folder and config layouts as root paths, outermost first; none with `@layout none`. */
export function pageLayouts(root: string, file: string, files: Files): string[] {
  const layouts = files.layouts(file, root) ?? []
  try {
    return layouts.length && parseFile(file, files.read(file, root), files.names(root)).layout === 'none' ? [] : layouts
  } catch {
    return layouts // compile reports it
  }
}

/**
 * Each of a page's layouts' named slots (#850), in order, for compile(): a top-level fill goes to the innermost layout
 * with its slot. Undefined when one doesn't parse (its own compile reports it).
 * In dev, a layout edit that changes its slots compiles its pages again (hotUpdate in hmr.ts, #1735).
 */
export function layoutSlotsOf(root: string, layouts: string[] | undefined, files: Files): string[][] | undefined {
  if (!layouts?.length) return undefined
  try {
    // Not the slots in a folder layout's own fills (#850 P2): those are its parents' content.
    return layouts.map((l) => slotNames(layoutNodes(root, l, files).filter((n) => n.type !== 'fill')))
  } catch {
    return undefined
  }
}

const layoutNodes = (root: string, layout: string, files: Files) => {
  const file = resolve(root, layout.replace(/^\//, ''))
  return parseFile(file, files.read(file, root), files.names(root)).nodes
}

/**
 * Which of a page's layouts fill slots of the layouts around them (#850 P2), for compile(): the page passes those their
 * fills. Undefined when none does, or one doesn't parse.
 */
export function layoutFillsOf(root: string, layouts: string[] | undefined, files: Files): boolean[] | undefined {
  try {
    const fills = (layouts ?? []).map((l) => /\/\+layout\.tscl$/.test(l) && layoutNodes(root, l, files).some((n) => n.type === 'fill' && n.name !== 'default'))
    return fills.includes(true) ? fills : undefined
  } catch {
    return undefined
  }
}

/**
 * A folder layout's layouts around it (#850 P2), outermost first, as root paths: those before it in its folder's index
 * page's chain. Undefined for a file that isn't a folder layout.
 * ponytail: config layouts as they match the folder's own route; a deeper page whose patterns differ gets the fill only
 * if its chain has that layout too (the page passes fills by the layout's path).
 */
export function parentLayoutsFor(root: string, file: string, config: LayoutConfig[], folders: Folder[] = PAGES): string[] | undefined {
  if (!/(^|[\\/])\+layout\.tscl$/.test(file)) return undefined
  const chain = layoutsFor(root, resolve(dirname(file), 'index.tscl'), config, folders)
  const at = chain?.indexOf(`/${relative(root, file).split(sep).join('/')}`) ?? -1
  return at < 0 ? undefined : chain!.slice(0, at)
}

/** Each page's layouts and guards (#472), for the route manifest: what `clarusjs explain` lists. Paths from the root. */
export function routeParts(root: string, files: Files, endpoints: string[] = []): RouteParts[] {
  const guardsOf = (rel: string) => guardFiles(rel, files.folders).flatMap((names) => names.find((name) => existsSync(resolve(root, name))) ?? [])
  const pages = files.pages(root).map((file) => {
    const rel = relative(root, file).split(sep).join('/')
    return { route: routeFromFile(`/${rel}`, files.folders), layouts: pageLayouts(root, file, files).map((l) => l.replace(/^\//, '')), guards: guardsOf(rel) }
  })
  // Endpoints (#1649), from the root as endpointFiles lists them: the handler runs their folders' guards too. Pages
  // come first, so a page that shares a path keeps its own parts.
  return [...pages, ...endpoints.map((rel) => ({ route: routeFromFile(`/${rel}`, files.folders), layouts: [], guards: guardsOf(rel), endpoint: true as const }))]
}

/**
 * A page's layouts (#456), outermost first, as root paths: the config layouts whose patterns take its route, then each
 * +layout.tscl from src/pages down to its folder. None for a file that isn't a page.
 */
export function layoutsFor(root: string, file: string, config: LayoutConfig[], folders: Folder[] = PAGES): string[] | undefined {
  // Each once (#847): one listed twice, or both in the config and a folder layout, would wrap the page twice.
  const chain = layoutChain(root, file, config, folders)
  return chain && [...new Set(chain)]
}

type LayoutConfig = { layout: string; include?: string[]; exclude?: string[] }

/** layoutsFor's chain as configured, duplicates and all. */
function layoutChain(root: string, file: string, config: LayoutConfig[], folders: Folder[] = PAGES): string[] | undefined {
  const rel = relative(root, file)
  const pageFolders = folders.filter((f) => !f.api)
  if (rel.startsWith('..') || isAbsolute(rel) || !isPageFile(file.split(sep).join('/')) || !folderOf(rel.split(sep).join('/'), pageFolders)) return undefined
  const route = routeFromFile(`/${rel.split(sep).join('/')}`, folders)
  return [
    ...config
      .filter((l) => (l.include ?? ['/*']).some((p) => routeMatches(route, p)) && !(l.exclude ?? []).some((p) => routeMatches(route, p)))
      .map((l) => l.layout.replace(/^\.\//, '/')), // './src/x' is the root path '/src/x' (#1077)
    ...folderLayouts(root, file, pageFolders.map((f) => f.dir)) ?? [],
  ]
}

/**
 * What's likely wrong with the `layouts` option (#847), each said once: a pattern that matches no page, a layout twice
 * in a page's chain (layoutsFor keeps one), two layouts of a page that both render <html> (nested documents), and
 * one that does inside other layouts (#1125: what they render comes before <html>).
 */
export function layoutWarnings(root: string, files: Files, config: LayoutConfig[]): string[] {
  const out: string[] = []
  const pages = files.pages(root).map((file) => ({ file, route: routeFromFile(`/${relative(root, file).split(sep).join('/')}`, files.folders) }))
  if (!pages.length) return out
  config.forEach((l, i) => {
    for (const key of ['include', 'exclude'] as const) for (const p of l[key] ?? []) {
      if (!pages.some(({ route }) => routeMatches(route, p))) out.push(`clarusjs: layouts[${i}].${key} pattern "${p}" matches no page`)
    }
  })
  // Said once per layout (or pair), naming the first page and how many more.
  const twice = new Map<string, string[]>()
  const nested = new Map<string, string[]>()
  const wrapped = new Map<string, string[]>()
  const html = new Map<string, boolean>()
  const rendersHtml = (layout: string) => {
    if (!html.has(layout)) {
      const file = resolve(root, `.${layout}`)
      let found = false
      try {
        const walk = (x: unknown): boolean => Array.isArray(x) ? x.some(walk) : !!x && typeof x === 'object' &&
          (((x as { type?: string; tag?: string }).type === 'element' && (x as { tag?: string }).tag === 'html') || Object.values(x).some(walk))
        // With the names, as every other read of it: a names-less parse would replace the cached one.
        found = walk(parseFile(file, files.read(file, root), files.names(root)).nodes)
      } catch {} // a missing or broken layout is reported when it compiles
      html.set(layout, found)
    }
    return html.get(layout)!
  }
  const add = (map: Map<string, string[]>, key: string, route: string) => { if (!map.has(key)) map.set(key, []); map.get(key)!.push(route) }
  for (const { file, route } of pages) {
    if (!pageLayouts(root, file, files).length) continue // none, or @layout none
    const chain = layoutChain(root, file, config, files.folders) ?? []
    for (const layout of new Set(chain.filter((l, i) => chain.indexOf(l) !== i))) add(twice, layout, route)
    const unique = [...new Set(chain)]
    const documents = unique.filter(rendersHtml)
    if (documents.length > 1) add(nested, documents.join(' and '), route)
    // The one document inside other layouts (#1125): what they render lands before <html>
    else if (documents.length && unique.indexOf(documents[0]!) > 0) add(wrapped, [documents[0], ...unique.slice(0, unique.indexOf(documents[0]!))].join('\n'), route)
  }
  const which = (routes: string[]) => routes.sort()[0] + (routes.length > 1 ? ` (and ${routes.length - 1} more page${routes.length > 2 ? 's' : ''})` : '')
  for (const [layout, routes] of twice) out.push(`clarusjs: ${layout} is in the layouts of ${which(routes)} twice (in the plugin's layouts twice, or there and as a folder layout): it wraps the page once`)
  for (const [key, routes] of wrapped) {
    const [document, ...around] = key.split('\n')
    const them = around.join(' and ')
    out.push(`clarusjs: ${document} renders <html> but ${them} ${around.length > 1 ? 'wrap' : 'wraps'} it, so ${which(routes)} gets content before <html> (unstyled first paint, no view transitions): render ${them} inside its <body> instead, or drop ${around.length > 1 ? 'them' : 'it'} from the layouts option (https://clarusjs.com/guide/layouts#the-document-goes-outermost)`)
  }
  for (const [both, routes] of nested) out.push(`clarusjs: ${both} ${both.split(' and ').length > 2 ? 'all' : 'both'} render <html>, so ${which(routes)} nests one document in another: keep <html> in the outermost layout only`)
  return out
}

/**
 * A component's loader (#97): a .load.ts next to a .tscl outside the page folders (there it's the page's data), or
 * none. A folder layout's is its +layout.load.ts (#472). An API folder holds no pages, so a component there has its own.
 */
export function componentLoaderOf(root: string, file: string, folders: Folder[] = PAGES): string | undefined {
  if (!file.endsWith('.tscl')) return undefined
  if (folders.some((f) => !f.api && real(file).startsWith(real(resolve(root, f.dir)) + sep)) && !file.endsWith(`${sep}+layout.tscl`) && !file.endsWith('/+layout.tscl')) return undefined
  const loader = file.replace(/\.tscl$/, '.load.ts')
  return existsSync(loader) ? loader : undefined
}

/** Client-mode pages: route (as the file names it) → absolute file. */
export function clientPages(appRoot: string, modes: ModeTable, files: Files): Map<string, string> {
  const pages = new Map<string, string>()
  for (const file of files.pages(appRoot)) {
    const route = routeFromFile(`/${relative(appRoot, file).split(sep).join('/')}`, files.folders)
    if (modeFor(route, modes) === 'client') pages.set(route, file)
  }
  return pages
}

/**
 * #1263: the fills (file, number) given to an island's row template (a <slot> in its @for), each a browser module in
 * the build. A fill that takes data, on the tag of a stateful component whose row template has its name.
 */
export function rowFills(root: string, files: Files, aliases: Alias[] = []): [string, number][] {
  const out: [string, number][] = []
  const rows = new Map<string, string[]>()
  const rowSlotsOf = (file: string): string[] => {
    if (!rows.has(file)) {
      let found: string[] = []
      try {
        const text = files.read(file, root), options = files.compileOptions(file, root)
        if (/<slot\b/.test(text) && isStateful(file, text, options)) found = rowTemplates(text, { file, ...options, target: 'client' }).rowSlots
      } catch {} // its compile reports it
      rows.set(file, found)
    }
    return rows.get(file)!
  }
  for (const file of files.components(root)) {
    if (!file.endsWith('.tscl')) continue
    const text = files.read(file, root)
    if (!/@slot\(\s*(['"])[\w-]+\1\s*,/.test(text)) continue // no fill that takes data
    let fills
    try { fills = rowTemplates(text, { file, ...files.compileOptions(file, root), target: 'server' }).fills } catch { continue }
    for (const f of fills) {
      const target = importedFile(root, file, f.from, aliases)
      if (target && existsSync(target) && rowSlotsOf(target).includes(f.name)) out.push([file, f.index])
    }
  }
  return out
}
