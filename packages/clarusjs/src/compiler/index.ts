// Public compiler entry. Pure: string in, string out.
import type { Code } from './codes.ts'
import { emitClient } from './emit-client.ts'
import { ClarusError } from './errors.ts'
import { emitServer } from './emit-server.ts'
import { emitFill } from './emit-fill.ts'
import { scriptSegments, sourceMap, templateMarks, type SourceMap } from './source-map.ts'
import { walk } from './html-expr.ts'
import { isIsland, lower, SPREAD_REFUSED, type ComponentIR } from './ir.ts'
import { autoImport, type ComponentNames } from './components.ts'
import { ELEMENT_ATTRS, knownElement } from './element-attrs.ts'
import { deprecatedFactory, OLD, plainName } from './factories.ts'
import { scriptDeclarations } from './script.ts'
import { closest } from './events.ts'
import { stripTemplate } from './strip-types.ts'
import { awaitLists, fragmentRoot, ifBranches, parse, rootNodes, type Attr, type TemplateNode } from './parse.ts'

export { ClarusError } from './errors.ts'
export { parse } from './parse.ts'
export { componentIndex, COMPONENT_DIRS, libraryNames, withLibraries, type ComponentNames, type Library } from './components.ts'
import { foldClass, PASSED_STYLE } from './class-style.ts'
import { scopeCss } from './scoped-css.ts'
import { oneRoot, oneRootMessage, roots } from './one-root.ts'
export { checkIcons, type IconModuleReader, type IconResolver } from './icon.ts'
import type { IconModuleReader, IconResolver } from './icon.ts'
export { applyFixes, lint, lintRules, type LintFix, type LintRule, type LintLevel, type LintConfig, type LintMessage, type LintRuleDef, type LintContext, type LintElement } from './lint.ts'
export type { ParsedFile, InputDecl, EventDecl, ImportDecl, TemplateNode, Attr } from './parse.ts'
/** @internal The language server's attribute knowledge: HTML names, ARIA values and roles, bindings set as properties. */
export type { SourceMap } from './source-map.ts'
export { ARIA, HTML_ATTRS, propertyOf, ROLES } from './element-attrs.ts'
/** @internal attrValue()'s boolean and enumerated attributes, for the language server's binding completions. */
export { BOOLEAN_ATTRS, ENUMERATED } from '../runtime/attrs.ts'
import { PASSED } from '../runtime/attrs.ts'
import { extendedAttrs } from './element-attrs.ts'

/**
 * `renderImports`: import child components' render functions with `?render`, for a render module that runs in the
 * browser (a client route's page, or a component re-rendered inside an island).
 */
/**
 * `compile()`'s options: the file (for errors and the style scope), the target (`'server'` renders HTML, `'client'`
 * attaches an island), and for the server target the island's client URL.
 * `scope`: the id that scopes this component's styles (default: from the file name).
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#compile
 */
export type CompileOptions = {
  /**
   * The page's layouts (#456), outermost first, as import specifiers: its folder and config layouts, which the plugin
   * finds. The page's template is wrapped in them (each gets the route's `path` and `params`); `@layout none` skips them.
   */
  layouts?: string[]
  /**
   * Each layout's named slots, in `layouts`' order (#850): a page's top-level `@slot('x')` goes to the innermost layout
   * with a slot x. Without it, all go to the innermost. Used by the Vite plugin; may change without notice. @internal
   */
  layoutSlots?: string[][]
  /**
   * Which of `layouts` fill slots of the layouts around them (#850 P2): their `fills` export goes to those. Used by the
   * Vite plugin; may change without notice. @internal
   */
  layoutFills?: boolean[]
  /**
   * For a folder layout (+layout.tscl), the layouts around it, outermost first (#850 P2), with their slots in
   * `layoutSlots`: its own top-level @slot('x') fills go to the innermost one with a slot x. Used by the Vite plugin;
   * may change without notice. @internal
   */
  parentLayouts?: string[]
  /**
   * Automatic imports (#458): tag names → component paths, from `componentIndex()`. A tag the template uses that's
   * here and not imported by the file is imported; other hyphenated tags stay HTML.
   */
  components?: ComponentNames
  file: string
  target: 'server' | 'client'
  clientUrl?: string
  /**
   * #825 P6: the server render passes each top-level element's class through the app's `classMerge` (registered with
   * `setClassMerge()` from `clarusjs/runtime/server`), with the class a parent passed. Server target only.
   */
  classMerge?: boolean
  /**
   * #1263, server target: the URL of a numbered fill's browser module (a fill that takes data, numbered in template
   * order), so an island's row template renders the rows it adds with it. Undefined: none.
   */
  fillUrl?: (index: number) => string | undefined
  /**
   * #1263: compile the file's numbered fill on its own, as a browser module: `render(data)`, the fill's HTML for what
   * its slot passes. With `target: 'server'` and `renderImports`.
   */
  fill?: number
  renderImports?: boolean
  scope?: string
  collapseWhitespace?: boolean
  /**
   * The id of the component's data loader (#97): its loaded data fills the props. Used by the Vite plugin; may change
   * without notice. @internal
   */
  loader?: string
  /** In dev, the module that swaps a changed island in place (#53). Used by the Vite plugin; may change without notice. @internal */
  hot?: string
  /**
   * Vite's base path (`/docs/`): root-relative URL attributes (href, src, srcset, action…) get it, static ones written
   * in, dynamic ones through `baseUrl()`. `'/'` or none: nothing changes. The Vite plugin passes it.
   */
  base?: string
  /** Finds `<icon name="set:name">` icons: `(name) => resolveIcon(name, file)` from clarusjs/icons. Without it, `<icon>` is an error. */
  icon?: IconResolver
  /**
   * Reads the module an `<icon [map]>` imports its map from (#2135): `(specifier) => iconModule(specifier, file)` from
   * clarusjs/icons. Without it, an imported map is an error.
   */
  iconModule?: IconModuleReader
}
/**
 * `css`: the component's stylesheet (`<style scoped>` blocks wrapped in @scope, the others as written); '' without
 * <style>. `warnings`: things that compile but likely aren't meant (each a located ClarusError, not thrown).
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#compile
 */
export type CompileResult = {
  code: string
  stateful: boolean
  css: string
  warnings: ClarusError[]
  /** The script's lines mapped to the .tscl (#884 P2), for stack traces and DevTools; none without a script. */
  map?: SourceMap
  /** @internal `[cssLine, sourceLine]` where each <style> block starts (#824 P5). */
  cssLines?: [number, number][]
}

/**
 * Compile a `.tscl` component: for the server, a module whose `render(props)` returns its HTML; for the client, an
 * island's `attach(root, props)` (or `export {}` when it has no script). Pure: strings in, strings out. Throws a
 * located `ClarusError` for a template it can't compile.
 * @example
 * ```ts
 * import { compile } from 'clarusjs/compiler'
 * const { code, css, stateful, warnings } = compile(source, { file: 'src/components/card.tscl', target: 'server', clientUrl: '/card.js' })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#compile
 */
export function compile(source: string, options: CompileOptions): CompileResult {
  const front = frontOf(source, options)
  if (!front.wrapper || options.fill !== undefined) return emitLowered(front.page, options)
  if (options.renderImports) throw new ClarusError('this page is an island (it has a <script> or a @model input), and its layouts are rendered in the browser here (a client route): make the route static or server, move the script into a component the page uses, or add @layout none', options.file, source, 0, 'CL0048')
  // An island page with layouts: one module, the page's render under another name and the wrapper's as the module's.
  const page = emitLowered(front.page, options)
  if (options.target === 'client') return page
  const wrapper = emitLowered(front.wrapper, { ...options, loader: undefined, fillUrl: undefined }) // its fills are numbered apart
  const inner = page.code.replace(/^(async )?function __cl_render\(/m, '$1function __cl_page_render(').replace(/^export \{ __cl_render as render \}\n/m, '')
  const [innerHead, ...innerRest] = inner.split('\n')
  const [outerHead, ...outerRest] = wrapper.code.split('\n')
  const names = (line: string) => /\{(.*)\}/.exec(line)![1]!.split(',').map((x) => x.trim()).filter(Boolean)
  const runtime = `import { ${[...new Set([...names(innerHead!), ...names(outerHead!)])].join(', ')} } from 'clarusjs/runtime/server'`
  const selfImport = outerRest.findIndex((l) => l.endsWith(` from '${SELF}'`))
  const self = /render as (\w+)/.exec(outerRest[selfImport]!)![1]
  outerRest.splice(selfImport, 1, `const ${self} = __cl_page_render`)
  // The page's lines keep their numbers (its import line is swapped for one, the export taken out is after them): its map holds (#1873 review)
  return { code: [runtime, ...innerRest, ...outerRest].join('\n'), stateful: page.stateful, css: page.css, cssLines: page.cssLines, warnings: [...page.warnings, ...wrapper.warnings], ...(page.map ? { map: page.map } : {}) }
}

/**
 * #1263: a file's row templates (its <slot>s in an island's @for, by name) and its numbered fills (those that take
 * data: their number, slot name and the import of the component they fill), for the build's fill modules.
 * @internal
 */
export function rowTemplates(source: string, options: CompileOptions): { rowSlots: string[]; fills: { index: number; name: string; from: string }[] } {
  const { ir } = frontOf(source, options).page
  const from = new Map(ir.imports.map((i) => [i.name, i.from]))
  const fills = walk(ir.nodes).flatMap((n) => (n.kind === 'component' ? n.fills.flatMap((f) => (f.index !== undefined && from.has(n.name) ? [{ index: f.index, name: f.name, from: from.get(n.name)! }] : [])) : []))
  return { rowSlots: ir.rowSlots ?? [], fills }
}

/** A file lowered, before a target's emit: the IR, its stylesheet and warnings. */
type Lowered = { ir: ComponentIR; css: string; cssLines?: [number, number][]; warnings: ClarusError[]; source: string; serverScript?: number; serverEnd?: number }
/** What compile() emits from: the component, and for an island page with layouts, the module around it. */
type Front = { page: Lowered; wrapper?: Lowered }

// #887 P3: Vite compiles a file once per environment (server, client), in one process; lowering doesn't depend on the
// target, so the second compile only emits. Keyed by everything but what only the emit reads; the icon resolver (a new
// function per call) by what it answered: asked again, it must answer the same.
// ponytail: one entry per file (its latest source and options), for the life of the process.
// The automatic names by what they hold (a record that may change between calls), serialized with the rest.
const EMIT_ONLY = new Set(['target', 'clientUrl', 'hot', 'loader', 'icon', 'iconModule', 'renderImports', 'classMerge', 'fill', 'fillUrl'])
const fronts = new Map<string, { source: string; key: string; icons: Map<string, string>; modules: Map<string, string | undefined>; front: Front }>()

function frontOf(source: string, options: CompileOptions): Front {
  const key = JSON.stringify(options, (k, v) => {
    if (EMIT_ONLY.has(k)) return undefined
    return k === 'base' && v === '/' ? undefined : v // the same as none
  }) + (options.icon ? ' icon' : '') + (options.iconModule ? ' modules' : '')
  const known = fronts.get(options.file)
  const same = (icons: Map<string, string>) => { try { return [...icons].every(([name, got]) => JSON.stringify(options.icon!(name)) === got) } catch { return false } }
  // and the modules its icon maps came from (#2135): an edited map is a new front
  const unchanged = (modules: Map<string, string | undefined>) => { try { return [...modules].every(([spec, text]) => options.iconModule!(spec) === text) } catch { return false } }
  if (known && known.source === source && known.key === key && same(known.icons) && unchanged(known.modules)) return known.front
  const icons = new Map<string, string>()
  const modules = new Map<string, string | undefined>()
  const icon = options.icon && ((name: string) => { const got = options.icon!(name); icons.set(name, JSON.stringify(got)); return got })
  const iconModule = options.iconModule && ((spec: string) => { const text = options.iconModule!(spec); modules.set(spec, text); return text })
  const front = lowerFront(source, { ...options, ...(icon && { icon }), ...(iconModule && { iconModule }) })
  fronts.set(options.file, { source, key, icons, modules, front })
  return front
}

/** A target's module from the lowered file. */
function emitLowered({ ir, css, cssLines, warnings, source, serverScript, serverEnd }: Lowered, options: CompileOptions): CompileResult {
  const track = { script: '', emitted: '' }
  // the script's lines and the template's expressions, mapped to the .tscl (#884), the markers taken out
  // A module the browser loads (a fill, a render module, an island) carries its map there: its copy of the source leaves
  // out the <script server> block, which never leaves the server (security review, #884).
  const browser = options.fill !== undefined || !!options.renderImports || options.target === 'client'
  const hidden = [...(ir.comments ?? []), ...(browser && serverScript !== undefined && serverEnd !== undefined ? [[serverScript, serverEnd] as [number, number]] : [])]
  const mapped = (emitted: string) => {
    const { code, segments } = templateMarks(emitted, source)
    if (ir.script !== undefined && ir.scriptStart !== undefined) segments.push(...scriptSegments(source, code, track, ir.script, ir.scriptStart))
    const map = sourceMap(source, options.file, segments, hidden)
    return { code, ...(map ? { map } : {}) }
  }
  // #1263: one of its fills, as a browser module
  if (options.fill !== undefined) return { ...mapped(emitFill(ir, options.fill, source)), stateful: false, css: '', warnings: [] }
  // renderImports: a render module that runs in the browser (a client route's page, a child an island re-renders).
  if (options.renderImports && serverScript !== undefined) throw new ClarusError('<script server> runs on the server only, and this component renders in the browser (a client route, or a child of an island, which re-renders it): make the route static or server, or render the component outside the island', options.file, source, serverScript, 'CL0029')
  if (options.target === 'client') return { ...mapped(emitClient(ir, options.hot, track)), stateful: ir.stateful, css, cssLines, warnings: [...warnings] }
  if (ir.stateful && !options.clientUrl) throw new Error(`[clarusjs] ${options.file}: clientUrl is required to compile a stateful component for the server`)
  return { ...mapped(emitServer(ir, options.clientUrl ?? '', options.renderImports, options.loader, options.classMerge, options.fillUrl, track)), stateful: ir.stateful, css, cssLines, warnings: [...warnings] }
}

function lowerFront(source: string, options: CompileOptions): Front {
  const parsed = parse(source, options.file)
  stripTemplate(parsed.nodes, options.file, source) // TypeScript in expressions (#1048): check reads it as written
  // #847: the plugin gives a folder layout no layouts, so its @layout would do nothing.
  if (parsed.layoutStart !== undefined && FOLDER_LAYOUT.test(options.file)) {
    throw new ClarusError("@layout in a folder layout: a +layout.tscl can't choose its own layouts yet (it is always inside the folder and config layouts above it)", options.file, source, parsed.layoutStart, 'CL0047')
  }
  // A page (the plugin gives every page its layouts, [] for none): its own <cl-head>s are marked, so the server lets
  // their tags win over its layouts' whatever the document order (#850·5).
  if (options.layouts) markPageHead(parsed.nodes)
  // An island page (#472): its layouts go around the island, not inside it.
  if (options.layouts?.length && parsed.layout !== 'none' && isIsland(parsed, options.file, source)) return islandFront(parsed, source, options)
  return { page: lowerParsed(parsed, source, options) }
}

/** compile() up to the emit, from the parsed template. */
function lowerParsed(parsed: ReturnType<typeof parse>, source: string, options: CompileOptions): Lowered {
  checkExtends(parsed, options.file, source)
  const parentFills = FOLDER_LAYOUT.test(options.file) ? takeParentFills(parsed, source, options) : undefined
  // #810, before <fragment>s are unwrapped: a root <fragment> is several roots
  const severalRoots = oneRoot(parsed.nodes, options.file)
  if (severalRoots !== undefined) throw new ClarusError(oneRootMessage(parsed.nodes), options.file, source, severalRoots, 'CL0049')
  // #944: the factories' old names, an error since 0.38 (clarusjs migrate renames them)
  const old = parsed.script?.oldFactories?.[0]
  if (old) {
    // The fix renames every old call, unless the script declares a new name itself (as the lint rule's does)
    const all = parsed.script!.oldFactories!
    let declared: Set<string>
    try { declared = new Set(scriptDeclarations(parsed.script!.code).map((d) => d.name)) } catch { declared = new Set(Object.values(OLD)) }
    const fix = all.some((o) => declared.has(OLD[o.name]!) || !plainName(source, o)) ? undefined : all.map((o) => ({ start: o.start, end: o.start + o.name.length, text: OLD[o.name]! }))
    throw new ClarusError(deprecatedFactory(old.name), options.file, source, old.start, 'CL0050', fix && { fix })
  }
  const fragmentRoot = unwrapFragments(parsed, options.file, source)
  if (options.components) autoImport(parsed, options.components, options.file, source)
  // A parent fill is content passed to a component: these passes, not the root's (one root, fallthrough, its scope class)
  const fills = parentFills?.length ? { ...parsed, nodes: parentFills } : undefined
  if (fills) unwrapFragments(fills, options.file, source)
  if (fills && options.components) autoImport(fills, options.components, options.file, source)
  if (options.layouts?.length && parsed.layout !== 'none') wrapInLayouts(parsed, options.layouts, options.layoutSlots, options.file, source, options.layoutFills)
  const warnings: ClarusError[] = []
  // Every component's top-level elements carry its scope class, styled or not: a parent's scope then takes in a
  // child's top-level element and stops inside it.
  const id = options.scope ?? scopeId(options.file)
  if (!fragmentRoot) fallThrough(parsed, isIsland(parsed, options.file, source)) // a <fragment> root renders no element for them
  const components = new Set(parsed.imports.map((imp) => imp.name))
  foldClass([...parsed.nodes, ...parentFills ?? []], components)
  const rootComponent = markRoots(parsed.nodes, `cl-c-${id}`, components, parsed.styles.some((st) => st.mode === 'scoped'))
  // Slot content is marked only when this component has scoped styles to reach it (#418): no class on every
  // paragraph of every Markdown page otherwise.
  if (parsed.styles.some((st) => st.mode === 'scoped')) markPassed([...parsed.nodes, ...parentFills ?? []], `cl-c-${id}`, components)
  let css = ''
  // The keyframes every scoped block defines, and the custom properties an animation reads, first: one block may use
  // another's
  const names = new Set<string>(), vars = new Set<string>()
  for (const s of parsed.styles) if (s.mode === 'scoped') scopeCss(s.css, id, names, vars)
  for (const w of parsed.warnings ?? []) warnings.push(new ClarusError(w.text, options.file, source, w.start, w.code))
  // #1475: a parent's class and style on a component's tag fall through to its root, so such a prop is set only by page or island props
  for (const i of parsed.inputs) if (i.name === 'class' || i.name === 'style') warnings.push(new ClarusError(`"${i.name}" as a prop: a parent's ${i.name}="…" on this component goes to its root element, not to this prop; name it for what it means (tone, variant)`, options.file, source, i.nameStart, 'CL0051'))
  const bodyRoot = parsed.nodes.some((n) => n.type === 'element' && n.tag === 'body')
  // #1736: <html> is the document, not the component's markup: it gets no scope class, nor does anything inside it
  const htmlRoot = parsed.nodes.some((n) => n.type === 'element' && n.tag === 'html')
  const scoped = parsed.styles.find((st) => st.mode === 'scoped')
  if (htmlRoot && scoped) warnings.push(new ClarusError("<style scoped> matches nothing here: this component's top-level element is <html>, which (and everything in it) doesn't get the component's scope class. Use <style global> for a full-document layout's styles", options.file, source, scoped.tag, 'CL0052'))
  const cssLines: [number, number][] = []
  const lines = (text: string) => text.split('\n').length - 1
  const lineAt = (at: number) => 1 + lines(source.slice(0, at))
  for (const s of parsed.styles) {
    // Each block starts on a line of its own, so its lines map back on their own (#1882 review)
    if (css && !css.endsWith('\n')) css += '\n'
    if (s.mode !== 'scoped') { cssLines.push([1 + lines(css), lineAt(s.start)]); css += s.css; continue }
    // Native @scope: rules apply to the component's top-level elements and inside them (scopeCss lets `.card` match a
    // root), and to the top-level elements of the components it renders, not inside those.
    // Statements that must be top-level (@reference for Tailwind's @apply, @import) go before the @scope block.
    const head = /^(?:\s*@(?:reference|import)\b[^;{]*;)+/.exec(s.css)?.[0] ?? ''
    const statements = head.split(';').map((x) => x.trim()).filter(Boolean).map((x) => `${x};\n`).join('')
    // The limit matches a cl-c- class token (first or after a space), not a class that only contains "cl-c-" (#826).
    // #826·3: a rule starting outside the component warns (body is inside it when it's the template's top level)
    const warn = (text: string, at: number, context: string) => { if (context !== 'body' || !bodyRoot) warnings.push(new ClarusError(text, options.file, source, s.start + head.length + at, 'CL0078')) }
    // A root component's root (cl-c-ID-r, #826) is a scope root whose children are limits: :scope, as a limit's
    // selector is matched only strictly inside the root.
    const roots = rootComponent ? `:is(.cl-c-${id}, .cl-c-${id}-r)` : `.cl-c-${id}`
    const limit = `:is([class^="cl-c-"], [class*=" cl-c-"]):not(.cl-c-${id}) > *${rootComponent ? `, :scope:is(.cl-c-${id}-r) > *` : ''}`
    if (statements) cssLines.push([1 + lines(css), lineAt(s.start)])
    cssLines.push([1 + lines(css) + lines(statements), lineAt(s.start + head.length)])
    css += `${statements}@scope (${roots}) to (${limit}) {${scopeCss(s.css.slice(head.length), id, names, vars, warn).replace(/\s*$/, '')}\n}\n`
  }
  // Lowered as components (__cl_fills_k) after the rest, so nothing above takes them for the layout's own markup.
  if (parentFills) parsed.nodes.push(...parentFills)
  const ir = lower(parsed, options.file, source, { collapseWhitespace: options.collapseWhitespace, icon: options.icon, iconModule: options.iconModule, base: options.base, passedBound: shipping.get(parsed), passable })
  // #1963: an island's <cl-island> wrapper isn't allowed inside a table, so the browser's parser moves it out before the
  // table and leaves its rows behind: attach can't find them. A table part at the top is an error where it is written.
  if (ir.stateful) {
    const tops = (nodes: TemplateNode[]): TemplateNode[] => nodes.flatMap((n) => (n.type === 'if' ? ifBranches(n).flatMap((b) => tops(b.children)) : n.type === 'for' ? tops([...n.children, ...(n.empty ?? [])]) : [n]))
    const part = tops(parsed.nodes).find((n) => n.type === 'element' && /^(tr|td|th|tbody|thead|tfoot|caption|col|colgroup)$/.test(n.tag))
    if (part?.type === 'element') throw new ClarusError(`this component is an island (it has browser work), and its top-level <${part.tag}> can't sit in a table inside the island's <cl-island> wrapper: the browser moves the wrapper out of the table. Wrap the table in the island instead (put the <table> in this component), or keep the rows static and make an island of what's inside a cell`, options.file, source, part.start, 'CL0041')
  }
  warnings.push(...ir.warnings)
  return { ir, css, ...(css && { cssLines }), warnings, source, ...(parsed.serverScript ? { serverScript: parsed.serverScript.tag, serverEnd: parsed.serverScript.end } : {}) }
}

/** 'src/components/card.tscl' → 'card-<short hash of the path>'. @internal */
export function scopeId(file: string): string {
  let h = 0x811c9dc5 // FNV-1a
  for (let i = 0; i < file.length; i++) h = Math.imul(h ^ file.charCodeAt(i), 0x01000193)
  const name = (file.split(/[\\/]/).pop() ?? 'c').replace(/\.tscl$/, '').replace(/[^\w-]/g, '') || 'c'
  return `${name}-${(h >>> 0).toString(36)}`
}

// Elements that aren't the component's own visible markup: the document element, <head> tags (a page's or ones it
// moves there), scripts.
const UNMARKED = new Set(['slot', 'cl-head', 'script', 'style', 'html', 'title', 'meta', 'link', 'base'])

/**
 * The component's top-level HTML elements (also inside top-level @if/@for) get the scope class, merged with theirs,
 * then the class its parent passed (`<card class="wide">`): `__cl_class`, ' wide' or '', which render() and attach()
 * define.
 */
/** The scope class on the top-level elements of content passed to a component (static, merged with their own class). */
function markSlotContent(nodes: TemplateNode[], cls: string, components: Set<string>): void {
  for (const node of nodes) {
    if (node.type === 'fill') markSlotContent(node.children, cls, components)
    else if (node.type === 'if') for (const b of ifBranches(node)) markSlotContent(b.children, cls, components)
    else if (node.type === 'for') {
      markSlotContent(node.children, cls, components)
      if (node.empty) markSlotContent(node.empty, cls, components)
    } else if (node.type === 'await') for (const kids of awaitLists(node)) markSlotContent(kids, cls, components)
    else if (node.type === 'element' && components.has(node.tag)) markSlotContent(node.children, cls, components)
    else if (node.type === 'element' && !UNMARKED.has(node.tag)) {
      const at = node.attrs.findIndex((a) => a.name === 'class' && a.kind !== 'event')
      const own = node.attrs[at]
      if (!own) node.attrs.push({ kind: 'static', name: 'class', value: cls, start: node.start })
      else if (own.kind === 'static') node.attrs[at] = { ...own, value: own.value === true || !own.value ? cls : `${own.value} ${cls}` }
      else if (own.kind === 'interp') own.parts.push(` ${cls}`)
      else if (own.kind === 'prop') node.attrs[at] = { kind: 'interp', name: 'class', parts: [{ expr: own.expr.startsWith('__cl_classValue(') ? own.expr : `__cl_classValue((${own.expr}))`, start: own.start }, ` ${cls}`], start: own.start }
    }
  }
}

// ARIA attributes that hold a list of ids (#463): a passed one joins the root's own instead of losing to it.
const ID_LISTS = ['aria-describedby', 'aria-labelledby', 'aria-controls', 'aria-owns']

/**
 * `@extends tag`: a known element, and the component's root is that element (one, or a stateless @if … @else of one
 * each: an island re-renders blocks in the browser, without the passed attributes).
 */
function checkExtends(parsed: ReturnType<typeof parse>, file: string, source: string): void {
  const ext = parsed.extends
  const da = parsed.attrs
  if (da && ext) throw new ClarusError('@extends puts the attributes on the root, defAttrs() where you place them: use one', file, source, ext.start, 'CL0053')
  if (!ext) return
  const fail = (code: Code, text: string, at: number): never => { throw new ClarusError(text, file, source, at, code) }
  if (!knownElement(ext.tag)) fail('CL0053', `@extends ${ext.tag}: clarusjs knows the attributes of ${Object.keys(ELEMENT_ATTRS).join(', ')}`, ext.start)
  const top = rootNodes
  const nodes = top(parsed.nodes)
  const is = (list: TemplateNode[]) => list.length === 1 && list[0]!.type === 'element' && list[0]!.tag === ext.tag
  // Its own [...] spread takes the place of the passed attributes (see fallOnto): they would be dropped.
  const spread = (el: TemplateNode) => el.type === 'element' && el.attrs.some((a) => a.kind === 'prop' && a.name === '...')
  for (const r of [nodes, ...(nodes[0]?.type === 'if' ? nodes[0].branches.map((b) => top(b.children)) : [])]) if (is(r) && spread(r[0]!)) fail('CL0053', `@extends ${ext.tag}: its root has its own [...] spread, which takes the place of the attributes passed to it; pass what it spreads as inputs instead`, r[0]!.start)
  if (is(nodes)) return
  const first = nodes[0]
  const wrong = `@extends ${ext.tag}: the root must be a <${ext.tag}>, where the attributes land`
  if (nodes.length !== 1 || first!.type !== 'if') return fail('CL0053', wrong, (nodes[0] ?? { start: ext.start }).start)
  if (parsed.script || parsed.inputs.some((i) => i.model)) fail('CL0053', `@extends ${ext.tag}: an island's root must be one <${ext.tag}> (it re-renders an @if in the browser, without the passed attributes)`, first.start)
  if (first.branches.at(-1)!.cond !== null || !first.branches.every((b) => is(top(b.children)))) fail('CL0053', wrong, first.start)
}

/**
 * `<fragment>` groups nodes without rendering an element: each one is replaced by its children, anywhere in the
 * template, before anything else sees it. It takes no attributes (there is no element to put them on); true when it
 * is the component's root, which then takes none from a parent either.
 */
function unwrapFragments(parsed: ReturnType<typeof parse>, file: string, source: string): boolean {
  const reserved = parsed.imports.find((i) => i.name === 'fragment')
  if (reserved) throw new ClarusError('fragment is reserved: <fragment> groups elements without rendering one; import the component under another name', file, source, reserved.start, 'CL0054')
  // Every list of child nodes, whatever holds it: elements, @if branches, @for (and its @empty), @await parts, fills.
  const isNode = (x: unknown) => !!x && typeof x === 'object' && 'type' in x
  const holders = (n: TemplateNode): { children: TemplateNode[] }[] => {
    const out: { children: TemplateNode[] }[] = []
    for (const v of Object.values(n)) {
      const items = Array.isArray(v) ? v : [v]
      for (const x of items) if (x && typeof x === 'object' && !isNode(x) && Array.isArray(x.children)) out.push(x)
    }
    return out
  }
  const flat = (nodes: TemplateNode[]): TemplateNode[] =>
    nodes.flatMap((n) => {
      if ('children' in n) n.children = flat(n.children)
      const r = n as unknown as Record<string, unknown>
      for (const key of ['pending', 'empty']) if (Array.isArray(r[key])) r[key] = flat(r[key] as TemplateNode[])
      for (const h of holders(n)) h.children = flat(h.children)
      if (n.type !== 'element' || n.tag !== 'fragment') return [n]
      if (n.attrs.length) throw new ClarusError('<fragment> renders no element: attributes and events can\'t land on it', file, source, n.start, 'CL0054')
      return n.children
    })
  const root = fragmentRoot(parsed.nodes)
  // A <fragment> at the top level renders like its children written there: whitespace-only text between them is
  // dropped, as at the top level (else wrapping inline roots in one would add spaces between them).
  // Text with words keeps its spaces, but not the line break after <fragment> (written at the top level, it'd start there).
  parsed.nodes = parsed.nodes.flatMap((n) => {
    if (n.type !== 'element' || n.tag !== 'fragment' || n.attrs.length) return [n]
    const kept = n.children.filter((c) => !(c.type === 'text' && !c.value.trim()))
    const head = kept[0]
    if (head?.type === 'text') kept[0] = { ...head, value: head.value.replace(/^[ \t]*\r?\n/, '') } // only that line break
    return kept
  })
  parsed.nodes = flat(parsed.nodes)
  return root
}

/**
 * Attributes a parent passes to this component land on its root element (#463): a spread of __cl_attrs (the passed
 * attribute-like props, see passed() in runtime/attrs.ts) onto the one top-level element, which can be a component too.
 * A passed attribute wins over the root's own (#830 P3/P4, since 0.38), and over the root's own [...]; style (the fold
 * merges it) and ARIA id lists (joined here) merge.
 * ponytail: nothing falls through with several top-level elements, or text or blocks beside one; Vue warns there.
 */
function fallThrough(parsed: ReturnType<typeof parse>, island: boolean): void {
  // defAttrs() (#825 P5): the component places them itself ([...]="attrs"); an island ships them all for the browser
  if (parsed.attrs) return void (island && shipping.set(parsed, '*'))
  // The root oneRoot accepts (#810): past what renders no box (unless that's all there is: a lone hidden input is the
  // root); an @if chain, with or without @else
  const meaningfulOf = (nodes: typeof parsed.nodes) => { const r = roots(nodes); return (r.length ? r : rootNodes(nodes)).filter((n) => !(n.type === 'element' && UNMARKED.has(n.tag))) }
  const meaningful = meaningfulOf(parsed.nodes)
  if (meaningful.length !== 1) return
  const top = meaningful[0]!
  // An @if chain, one element per branch: each is the root. An island (#825) ships the passed attributes for the
  // branches its browser renders (an island, not any script: one that only declares ships nothing, #720).
  if (top.type === 'if') {
    const branches = top.branches.map((b) => meaningfulOf(b.children))
    if (branches.some((r) => r.length !== 1 || r[0]!.type !== 'element')) return
    for (const [r] of branches) fallOnto(parsed, r as El, island)
    if (island) shipping.set(parsed, '*')
    return
  }
  // A page's layouts wrap it as its root: they take nothing from the page's props (route params, load() data), as
  // components.md says (#1893)
  if (top.type === 'element' && !top.tag.startsWith('__cl_layout_')) fallOnto(parsed, top, island)
}

/** #830 P3: the passed attributes an island's own root bindings would overwrite, which it ships to the browser as
 * __cl_attrs (`'*'`: all of them, for a root's own bound [...]); lower() puts them in the IR. */
const shipping = new WeakMap<ReturnType<typeof parse>, string[] | '*'>()

type El = Extract<ReturnType<typeof parse>['nodes'][number], { type: 'element' }>
// A root's static attributes a parent may pass (#830 P3): a WeakSet, so the syntax tree's public types don't change.
const passable = new WeakSet<object>()

function fallOnto(parsed: ReturnType<typeof parse>, root: El, island: boolean): void {
  // Not onto elements that load something (iframe, embed…): a spread could set what they load.
  if (SPREAD_REFUSED.has(root.tag.toLowerCase())) return
  // An island whose root is a component re-renders it in the browser: it ships the passed attributes for that (#825).
  if (island && parsed.imports.some((i) => i.name === root.tag)) shipping.set(parsed, '*')
  // The root's own [...] takes the passed attributes after its own keys (style aside: the fold below has it), so they
  // win; an island ships them all for it, since its spread is wired in the browser.
  const own = root.attrs.findIndex((a) => a.kind === 'prop' && a.name === '...')
  if (own !== -1) {
    const spread = root.attrs[own] as Extract<El['attrs'][number], { kind: 'prop' }>
    // An ARIA id list both set is joined, own ids first, as on a written one (#1791 review): both relationships stay.
    const lists = JSON.stringify(ID_LISTS)
    root.attrs[own] = { ...spread, expr: `((__cl_o, __cl_p) => ({ ...__cl_o, ...__cl_p, ...Object.fromEntries(${lists}.filter((__cl_k) => __cl_o?.[__cl_k] != null && __cl_p[__cl_k] != null).map((__cl_k) => [__cl_k, __cl_o[__cl_k] + " " + __cl_p[__cl_k]])) }))((${spread.expr}), (({ style: __cl_s, ...__cl_r }) => __cl_r)(__cl_attrs))` }
    if (island) shipping.set(parsed, '*')
  } else root.attrs.push({ kind: 'prop', name: '...', expr: '__cl_attrs', start: root.start })
  // An attribute the root writes itself that a parent may pass: the passed one wins, null included (it removes it). In
  // an island, a bound one is wired in the browser: the island ships the passed value for it (passedBound).
  const shipped: string[] = []
  // What a parent can pass: attribute-like names, and an @extends component's element attributes (button's type…)
  const element = parsed.extends ? Object.keys(extendedAttrs(parsed.extends.tag)) : []
  for (const [i, a] of root.attrs.entries()) {
    const name = a.name.toLowerCase()
    if (a.kind === 'event' || a.name === '...' || name === 'style' || name === 'class' || ID_LISTS.includes(name) || !(PASSED.test(name) || element.includes(name))) continue
    if (a.kind === 'prop' && a.name.startsWith('style.')) continue
    // Static: kept as written (its type, entities and property handling stay), the server leaves it out when one is
    // passed. Bound: the passed value in its expression, shipped to an island for its browser wiring.
    // Not the type of a root with a two-way binding (#1791 review): the binding is compiled for its own type.
    if (a.kind === 'static' && name === 'type' && root.attrs.some((x) => x.kind === 'model')) continue
    if (a.kind === 'static') { passable.add(a); continue }
    const ownValue = a.kind === 'prop' ? `(${a.expr})` : a.kind === 'interp' ? `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')` : undefined
    if (ownValue === undefined) continue
    const key = JSON.stringify(a.name)
    root.attrs[i] = { kind: 'prop', name: a.name, expr: `(${key} in __cl_attrs ? __cl_attrs[${key}] : ${ownValue})`, start: a.start }
    if (island) shipped.push(a.name)
  }
  if (shipped.length && shipping.get(parsed) !== '*') shipping.set(parsed, shipped)
  // ponytail: a root with its own [...] takes no passed style (as before 0.38): its spread may set style itself, and the
  // fold of both needs styleWithout in the browser too. Upgrade path: fold the passed style into the merged spread.
  for (const [i, a] of root.attrs.entries()) {
    if (a.kind !== 'static' || typeof a.value !== 'string' || !ID_LISTS.includes(a.name.toLowerCase())) continue
    const more = `__cl_attrs[${JSON.stringify(a.name)}] == null ? "" : " " + __cl_attrs[${JSON.stringify(a.name)}]`
    root.attrs[i] = { kind: 'interp', name: a.name, parts: [a.value, { expr: more, start: a.start }], start: a.start }
  }
  if (own !== -1) return
  // style, on an element (a component root gets it in the spread, as a prop): after a static one of the root's own; the
  // root's own [style] wins; else the passed one, since an element's spread skips style.
  if (parsed.imports.some((i) => i.name === root.tag)) return
  // [style.x] beside a written style at most (#825): the fold renders the passed style after the written one, and an
  // island sets only its own properties in the browser, so the passed ones stay (see PASSED_STYLE in class-style.ts).
  const bound = root.attrs.filter((a) => (a.name === 'style' || a.name.startsWith('style.')) && a.kind !== 'event' && a.kind !== 'static')
  if (bound.length && bound.every((a) => a.name.startsWith('style.'))) return void root.attrs.push({ kind: 'prop', name: 'style', expr: PASSED_STYLE, start: root.start })
  // Not with a bound [style]: an island's browser code writes the whole attribute, without the passed one.
  if (bound.length) return
  const style = root.attrs.findIndex((a) => a.name === 'style' && a.kind !== 'event')
  const ownStyle = root.attrs[style]
  if (ownStyle?.kind === 'static' && typeof ownStyle.value === 'string') {
    // The passed style may be a string, an object or an array, as on an element (#825): styleValue makes it text.
    // CSS whitespace only: a U+00A0 is part of a value
    const own = ownStyle.value.replace(/^[ \t\n\f\r]+|[ \t\n\f\r]*(?:;[ \t\n\f\r]*)?$/g, '')
    root.attrs[style] = { kind: 'interp', name: 'style', parts: [own, { expr: '__cl_attrs.style == null ? "" : "; " + __cl_styleValue(__cl_attrs.style)', start: ownStyle.start }], start: ownStyle.start }
  } else if (!ownStyle) root.attrs.push({ kind: 'prop', name: 'style', expr: '__cl_attrs.style', start: root.start })
}

/**
 * Content passed to a component (#418: a page's content inside its layout) is this component's own: the top-level
 * elements of a component tag's content get the scope class, default slot and @slot('name') fills alike, for the
 * component tags at the top of the template (through @if, @for and @await, not inside elements). Not the class passed
 * to this component, which is for its own top-level output.
 * ponytail: a component tag inside an element isn't marked (#826-1): marking it there makes its content a scope limit
 * for the child, whose own rules then stop short of what it styles inside that content (a table's th and td).
 * Marking it needs passed content told apart from a nested component's root, which the HTML contract doesn't do yet.
 */
function markPassed(nodes: TemplateNode[], cls: string, components: Set<string>): void {
  for (const node of nodes) {
    if (node.type === 'element' && components.has(node.tag)) markSlotContent(node.children, cls, components)
    else if (node.type === 'if') for (const b of ifBranches(node)) markPassed(b.children, cls, components)
    else if (node.type === 'for') {
      markPassed(node.children, cls, components)
      if (node.empty) markPassed(node.empty, cls, components)
    } else if (node.type === 'await') for (const kids of awaitLists(node)) markPassed(kids, cls, components)
  }
}

function markRoots(nodes: TemplateNode[], cls: string, components: Set<string>, scoped = false): boolean {
  let rootComponent = false
  for (const node of nodes) {
    if (node.type === 'element' && !components.has(node.tag) && !UNMARKED.has(node.tag)) {
      const at = node.attrs.findIndex((a) => a.name === 'class' && a.kind !== 'event')
      const own = node.attrs[at]
      const passed = { expr: '__cl_class', start: node.start }
      if (!own) node.attrs.push({ kind: 'interp', name: 'class', parts: [cls, passed], start: node.start })
      else if (own.kind === 'static') node.attrs[at] = { kind: 'interp', name: 'class', parts: [own.value === true || !own.value ? cls : `${own.value} ${cls}`, passed], start: own.start }
      else if (own.kind === 'interp') own.parts.push(` ${cls}`, passed)
      // ponytail: a bound [class] that is null/false still gets the scope class (the class can't go away entirely).
      // classValue: the bound value may be an object or an array (#403), joined here with the scope class as text.
      else if (own.kind === 'prop') node.attrs[at] = { kind: 'interp', name: 'class', parts: [{ expr: own.expr.startsWith('__cl_classValue(') ? own.expr : `__cl_classValue((${own.expr}))`, start: own.start }, ` ${cls}`, passed], start: own.start }
    } else if (node.type === 'element' && components.has(node.tag) && !node.tag.startsWith('__cl_')) {
      // A root that is a component (#826): its root gets this one's scope class as cl-c-ID-r and the class passed to this
      // one, so this one's scoped CSS reaches that root (an @scope root too) and stops at it (the limit takes any other
      // cl-c- class), Vue's rule. Not a page's generated layouts (__cl_): a page's styles never reach its layout. Only
      // with scoped styles to reach it; the class passed to this one always goes on.
      node.attrs.push({ kind: 'static', name: '__cl_passclass', value: true, start: node.start })
      if (!scoped) continue
      const at = node.attrs.findIndex((a) => a.name === 'class' && a.kind === 'static')
      const own = node.attrs[at] as Extract<Attr, { kind: 'static' }> | undefined
      if (own) own.value = own.value === true || !own.value ? `${cls}-r` : `${own.value} ${cls}-r`
      else node.attrs.push({ kind: 'static', name: 'class', value: `${cls}-r`, start: node.start })
      rootComponent = true
    } else if (node.type === 'if') {
      for (const b of ifBranches(node)) rootComponent = markRoots(b.children, cls, components, scoped) || rootComponent
    } else if (node.type === 'for') {
      rootComponent = markRoots(node.children, cls, components, scoped) || rootComponent
      if (node.empty) rootComponent = markRoots(node.empty, cls, components, scoped) || rootComponent
    } else if (node.type === 'await') {
      for (const kids of awaitLists(node)) rootComponent = markRoots(kids, cls, components, scoped) || rootComponent
    }
  }
  return rootComponent
}

/**
 * Wrap a page's template in its layouts (#456): each becomes an imported component (a generated name) around the
 * next, the page's own nodes innermost, so they keep their places. A top-level @slot('x') fill goes to the innermost
 * layout with a slot x (#850), given `slots`; without them, to the innermost. Each layout gets the route's path and
 * params from the render options.
 */
function wrapInLayouts(parsed: ReturnType<typeof parse>, layouts: string[], slots?: string[][], file?: string, source = '', fills?: boolean[]): void {
  const at = new Map<TemplateNode, number>() // a fill and the layout it goes to
  if (slots) for (const node of parsed.nodes) {
    if (node.type !== 'fill' || node.name === 'default') continue
    const k = slots.findLastIndex((names) => names.includes(node.name))
    if (k < 0) {
      const meant = closest(node.name, slots.flat())
      const each = layouts.map((l, i) => `${l.replace(/^\//, '')}: ${slots[i]?.length ? slots[i]!.join(', ') : 'no named slots'}`).join('; ')
      throw new ClarusError(`no layout of this page has a slot "${node.name}": ${meant ? `did you mean "${meant}"? ` : ''}(${each})`, file ?? '', source, node.start, 'CL0047')
    }
    if (k < layouts.length - 1) at.set(node, k)
  }
  let nodes = parsed.nodes.filter((n) => !at.has(n))
  for (let k = layouts.length - 1; k >= 0; k--) {
    const name = `__cl_layout_${k}`
    parsed.imports.push({ name, from: layouts[k]!, start: 0 })
    const attrs: Attr[] = [
      { kind: 'prop', name: 'path', expr: "__cl_opts?.route?.path ?? ''", start: 0 },
      { kind: 'prop', name: 'params', expr: '__cl_opts?.route?.params ?? {}', start: 0 },
    ]
    // The fills the layouts inside it give it (#850 P2), by its specifier; the page's own come after, so they win.
    const given = layouts.flatMap((_, j) => (j > k && fills?.[j] ? [`__cl_fills___cl_layout_${j}({ path: __cl_opts?.route?.path ?? '', params: __cl_opts?.route?.params ?? {} }, undefined, { cx: __cl_cx, l: 1 })?.[${JSON.stringify(layouts[k])}]`] : []))
    if (given.length) attrs.push({ kind: 'prop', name: '__cl_fills', expr: given.length > 1 ? `{ ${given.map((g) => `...${g}`).join(', ')} }` : given[0]!, start: 0 })
    nodes = [{ type: 'element', tag: name, attrs, children: [...nodes, ...[...at].filter(([, i]) => i === k).map(([n]) => n)], start: 0 }]
  }
  parsed.nodes = nodes
}

function markPageHead(nodes: TemplateNode[]): void {
  for (const node of nodes) {
    if (node.type === 'element') {
      if (node.tag === 'cl-head' && !node.attrs.some((a) => a.name === 'data-cl-page')) node.attrs.push({ kind: 'static', name: 'data-cl-page', value: true, start: node.start })
      markPageHead(node.children)
    } else if ('children' in node && Array.isArray(node.children)) markPageHead(node.children as TemplateNode[])
    if (node.type === 'if') for (const b of ifBranches(node)) markPageHead(b.children)
    if (node.type === 'for' && node.empty) markPageHead(node.empty)
    if (node.type === 'await') for (const kids of awaitLists(node)) markPageHead(kids)
  }
}

const FOLDER_LAYOUT = /(^|[\\/])\+layout\.tscl$/

/**
 * A folder layout's own top-level @slot fills (#850 P2), taken out of its template: one synthetic component per layout
 * around it that gets some (`__cl_fills_k`, its `for` the layout's specifier), which emitServer makes its `fills`
 * export. Each goes to the innermost layout around it with its slot, as a page's do; without `parentLayouts` (its
 * stylesheet, its browser module) they're dropped unchecked.
 * ponytail: a fill can't forward the page's fill for the same name (a <slot> inside it renders its fallback); pass
 * the layout's slots to its fills export when that's wanted.
 */
function takeParentFills(parsed: ReturnType<typeof parse>, source: string, options: CompileOptions): TemplateNode[] {
  const fills = parsed.nodes.filter((n): n is Extract<TemplateNode, { type: 'fill' }> => n.type === 'fill')
  if (!fills.length) return []
  parsed.nodes = parsed.nodes.filter((n) => n.type !== 'fill')
  const fail = (code: Code, text: string, at: number): never => { throw new ClarusError(text, options.file, source, at, code) }
  const deflt = fills.find((f) => f.name === 'default')
  if (deflt) fail('CL0047', "@slot('default') in a folder layout fills nothing: its own template is what goes around the page", deflt.start)
  if (isIsland(parsed, options.file, source)) fail('CL0048', "this island layout can't fill its parent layouts' slots: they're outside its island (move the script into a component the layout uses)", fills[0]!.start)
  const parents = options.parentLayouts
  if (!parents) return []
  // Its fills render in the layouts around it, before its own markup, each set up apart (#850 P2): a <script server>
  // would run twice (and an awaiting one after its fills were needed).
  // ponytail: one setup per render shared by fills() and render() would lift this; the page would pass it to both.
  if (parsed.serverScript) fail('CL0048', "this folder layout fills its parent layouts' slots, so it can't have a <script server>: its fills and its own markup would each run it. Load its data in a +layout.load.ts, or move the script into a component the layout uses", parsed.serverScript.tag)
  const slots = options.layoutSlots
  const to = new Map<number, TemplateNode[]>()
  for (const fill of fills) {
    const k = slots ? slots.findLastIndex((names) => names.includes(fill.name)) : parents.length - 1
    if (k < 0) {
      const meant = closest(fill.name, slots?.flat() ?? [])
      const each = parents.length ? parents.map((l, i) => `${l.replace(/^\//, '')}: ${slots?.[i]?.length ? slots[i]!.join(', ') : 'no named slots'}`).join('; ') : 'no layouts are around it'
      fail('CL0047', `no layout around this layout has a slot "${fill.name}": ${meant ? `did you mean "${meant}"? ` : ''}(${each})`, fill.start)
    }
    to.set(k, [...(to.get(k) ?? []), fill])
  }
  return [...to].map(([k, children], i) => {
    parsed.imports.push({ name: `__cl_fills_${i}`, from: '', start: 0 })
    return { type: 'element', tag: `__cl_fills_${i}`, attrs: [{ kind: 'static', name: 'for', value: parents[k]!, start: 0 }], children, start: children[0]!.start }
  })
}

const SELF = '\0clarusjs-page'

/**
 * An island page with layouts (#472): the page compiles as it is (the island; the browser's module is just that), and
 * its server module renders the layouts around it, passing it the page's props. The layouts stay server HTML, outside
 * the island. Its fills for the layouts' slots would be inside the island, so it can't have any.
 */
function islandFront(parsed: ReturnType<typeof parse>, source: string, options: CompileOptions): Front {
  const fill = parsed.nodes.find((n) => n.type === 'fill')
  if (fill) throw new ClarusError("this island page can't fill its layouts' slots: its content is inside the island (put it in the layout, or move the script into a component the page uses)", options.file, source, fill.start, 'CL0048')
  const page = lowerParsed(parsed, source, { ...options, layouts: undefined })
  const outer = parse('', options.file)
  outer.imports.push({ name: '__cl_page', from: SELF, start: 0 })
  outer.nodes = [{ type: 'element', tag: '__cl_page', attrs: [{ kind: 'prop', name: '...', expr: '__cl_props', start: 0 }], children: [], start: 0 }]
  wrapInLayouts(outer, options.layouts!, undefined, undefined, undefined, options.layoutFills)
  return { page, wrapper: lowerParsed(outer, '', { ...options, layouts: undefined, loader: undefined }) }
}
