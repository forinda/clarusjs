// Syntax tree → IR: static HTML chunks, holes (reactive or not), child components, events. Build-time checks live here.
import type { Code } from './codes.ts'
import { modifierError, splitEvent, targetWarning } from './events.ts'
import { extendedAttrs, propertyOf } from './element-attrs.ts'
import { parseExpressionAt } from 'acorn'
import { iconElement, iconMap, type IconModuleReader, type IconResolver } from './icon.ts'
import { ClarusError } from './errors.ts'
import { outerIndexIn } from './loops.ts'
import { awaitLists, FOR_IMPLICIT, importNames, type Attr, type DataImport, type ImportDecl, type InputDecl, type ParsedFile, type TemplateNode } from './parse.ts'
import { baseUrl, isBaseAttr } from '../runtime/attrs.ts'
import { parseScript, analyzeScript, hoistsVar, scriptDeclarations, checkServerGlobals, importedAs, lensesOfState, sharedStore, exprKind, firstStatement, hasStatements, provideGetters, providesIn, mutationsOf, writesTo, checkExpr, checkHandler, handlerStatements, referencesNames, rowReads, rowTargets, type RowList, runtimeShadow, scriptNames, serverScriptParts, splitImports, usesRuntime, useIds, type Signals } from './script.ts'
import { propLocal } from './shared.ts'

/** An expression without the parentheses around it: `( (i) )` is `i` (a name in parentheses is the same key). */
const unwrapped = (e: string): string => {
  let t = e.trim()
  while (t.startsWith('(') && t.endsWith(')')) t = t.slice(1, -1).trim() // `(a) + (b)` gives no name: never a match
  return t
}

/** The first @for in a row's nodes (its branches, awaited content and slot fills too, not a nested @for's own rows). */
const forIn = (nodes: TemplateNode[]): Extract<TemplateNode, { type: 'for' }> | null => {
  for (const n of nodes) {
    if (n.type === 'for') return n
    const kids = n.type === 'element' || n.type === 'fill' ? [n.children] : n.type === 'if' ? n.branches.map((b) => b.children) : n.type === 'await' ? awaitLists(n) : []
    for (const k of kids) { const f = forIn(k); if (f) return f }
  }
  return null
}

export type IRNode =
  | { kind: 'static'; html: string; /** The server leaves it out when a parent passed this attribute (#830 P3). */ unless?: string }
  | { kind: 'hole'; expr: string; reactive: boolean; index: number; json?: true; /** @internal Where it's written (its {{), for the source map (#884). */ at?: number } // index = -1 when not reactive; json: JSON-LD
  // children: content for the default slot; fills: content for named slots (@slot('name') { … }).
  // region: inside an island, a component whose props read state or that wraps content gets markers so the browser
  // can re-render it (-1 otherwise).
  // models: [(name)]="path" bindings: each write from the child runs `set` (a statement using __cl_v).
  | { kind: 'component'; name: string; props: { name: string; expr: string }[]; models?: { name: string; set: string }[]; listens?: { name: string; handler: string }[]; children: IRNode[]; fills: { name: string; params?: string; index?: number; nodes: IRNode[] }[]; region: number; attach?: string; paths?: { name: string; expr: string }[]; class?: string; /** a bound class (#825 P1): every class form folded into one expression */ classExpr?: string; /** A root component (#826): it takes this one's __cl_class too. */ passClass?: true; marks?: { name: string; expr: string }[]; given?: string }
  // Where a stateless component renders content it is given ('default' or a name); fallback shows when none is given.
  // props: what the slot passes to the content filling it (#455): <slot name="row" [item]="r" />.
  | { kind: 'slot'; name: string; props: { name: string; expr: string }[]; fallback: IRNode[]; /** #1263: in an island's @for row */ row?: true; /** #1961: a row template's hole, re-rendered when its data changes */ index?: number }
  // A dynamic attribute: [name]="expr" (value) or name="a {{ b }}" (parts, joined into a string).
  // name '...': a spread (#405); skip: the names written on the element (lowercase), where: its place, for warnings.
  // content: a textarea's value, written as its text in HTML (a value attribute means nothing there); the browser
  // still sets the property.
  // base: under Vite's base, a URL attribute's value gets it, or a spread's (or passed attributes') URL attributes.
  | { kind: 'attr'; name: string; value: { expr: string } | { parts: (string | { expr: string })[] }; reactive: boolean; index: number; tag: string; /** @internal Where it's written, for the source map (#884). */ at?: number; skip?: string[]; where?: string; content?: true; base?: string; prop?: { name: string; only?: true; custom?: true }; own?: [string, string][] }
  // [engine]="f": an element connected to a form from clarusjs/forms (marked data-cl-form="index").
  | { kind: 'connect'; expr: string; index: number }
  // A value read once for the nodes inside (a <select [value]>'s, an <option>'s): `name` is a generated __cl_ name.
  | { kind: 'let'; name: string; expr: string; nodes: IRNode[] }
  // #1570: useId()'s id space for the nodes inside a data-cl-persist element (`key`: its key, an expression) or the
  // data-cl-swap region (key null), so ids a fragment swap keeps never meet the next page's. Server only.
  | { kind: 'ids'; key: string | null; nodes: IRNode[] }
  // [use]="behaviour" (#464): an element handed to a function in the browser (marked data-cl-u="index").
  | { kind: 'use'; expr: string; index: number }
  // @if / @else. block = -1 outside islands (plain server-side choice); inside an island, the block's marker index.
  // fixed: in an island, an @if that reads only $slots (fixed for a render): chosen on the server, no markers; the
  // browser wires the branch it was given (`fixed` is its events' scope prefix, `s<n>`).
  | { kind: 'if'; branches: { cond: string | null; nodes: IRNode[]; /** @internal Where the condition is written, for the source map (#884). */ at?: number }[]; block: number; /** #1315: shown in the browser while a branch's lazy children load */ placeholder?: IRNode[]; transition?: { name: string | null; options: string | null }; fixed?: string }
  // @await (#430): `block` shares @if's markers (<!--[bN:K-->, K = 0 pending, 1 then, 2 catch); -1 outside islands.
  | { kind: 'await'; expr: string; /** @internal Where the promise is written, for the source map (#884). */ at?: number; pending: IRNode[]; then: { name: string; nodes: IRNode[] } | null; catch: { name: string; nodes: IRNode[] } | null; block: number; transition?: { name: string | null; options: string | null } }
  // @for / @empty. block = -1 outside islands; inside an island, the list's marker index. `item` and `$index` are in
  // scope in `nodes`; `track` (or the index) keys rows.
  | { kind: 'for'; item: string; list: string; /** file:line:col: @for (item of list), for the server's errors (#842 P7) */ at: string; /** @internal Where the list and the track key are written, for the source map (#884). */ listAt?: number; trackAt?: number; track: string | null; aliases: { name: string; of: string }[]; nodes: IRNode[]; empty: IRNode[] | null; block: number; transition?: { name: string | null; options: string | null } }
// scope: which @if branch the element is in ("block.branch"); undefined at the top level.
/** An element's (type.mods)="handler"; mods are #444's modifiers, as written. */
export type IREvent = { index: number; type: string; handler: string; scope?: string; mods?: string[]; /** @internal Where its attribute is written, for the source map (#884). */ at?: number }
export type ComponentIR = {
  file: string
  name: string // basename without .tscl
  inputs: InputDecl[]
  /** defProps<T>() in the script: the object it's read through (props.name) and its keys. */
  props?: { name: string; keys: string[] }
  /** #1263: the island's row templates (<slot>s in a @for row), by name: its `f` attribute names their fills. */
  rowSlots?: string[]
  /** `@extends tag`: the attribute names passed through to the root besides the usual ones. */
  extends?: string[]
  /** `defAttrs()`: every name that isn't an input passes (attribute values only), not a list. */
  passAll?: boolean
  /** `const attrs = defAttrs()` (#825 P5): the variable the passed attributes are. */
  attrs?: string
  /** @internal The passed attributes an island ships for its root's own bindings (#830 P3), see ParsedFile. */
  passedBound?: string[] | '*'
  imports: ImportDecl[]
  script?: string // without its import statements, which are in scriptImports
  /** Where the script's code starts in the .tscl (#884 P2: its source map). */
  scriptStart?: number
  /** @internal The template's `{{-- --}}` comments (ParsedFile.comments), blanked in the source map's copy of the source. */
  comments?: [number, number][]
  scriptImports: string[]
  /** The script calls effect() without importing it. */
  effect?: true
  /** <script server> (#430): its hoisted imports, its body (run at the top of render), and whether it awaits. */
  server?: { imports: string[]; body: string; awaits: boolean }
  dataImports: DataImport[]
  signals: Signals
  stateful: boolean
  nodes: IRNode[]
  events: IREvent[]
  /** The component sends events to its parent (@event, #442), or declares emit = defEvents() with none (#1165): its script gets emit(). */
  sends: boolean
  /** Their names: the parent's (name) listens for these as component events, not DOM events. */
  sendNames: string[]
  /** @context declarations (#465): values read from the components around this one. */
  contexts: InputDecl[]
  /** The script calls provide() (#465): this component adds to the context its children render with. */
  provides: boolean
  /** The template reads $slots (which slots were given content): the names of its slots, for the $slots object. */
  slots?: string[]
  /** Things that compile but likely aren't meant (located, not thrown). */
  warnings: ClarusError[]
}

const ATTACH_MODES = ['load', 'idle', 'visible', 'interaction']
// Elements a spread could make load something (their URL attributes are static only): no [...] on them.
export const SPREAD_REFUSED = new Set(['iframe', 'frame', 'embed', 'object', 'base', 'link', 'script', 'meta'])
// Elements the compiler has rules for by name (script and style content, URL loading, raw text, form binding).
const CASE_CHECKED = new Set([...SPREAD_REFUSED, 'style', 'textarea', 'title', 'select', 'input', 'option', 'optgroup', 'slot', 'svg', 'icon'])
// The data-cl- attributes authors write (the forms engine's step, field and message; fragment navigation's swap), which
// may be written on a component's tag for its root (see the component case below). data-cl-persist is passed as a prop.
const TAG_MARKS = new Set(['data-cl-step', 'data-cl-field', 'data-cl-message', 'data-cl-swap'])
/** An attribute's value as an expression (a valueless one is ''), for #1570's id spaces; undefined for a binding of another kind. */
const attrKey = (a: Attr): string | undefined =>
  a.kind === 'static' ? JSON.stringify(a.value === true ? '' : a.value) : a.kind === 'prop' ? a.expr
    : a.kind === 'interp' ? `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')` : undefined
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

/** Why a component is an island (#1654): the first reason found, what it is as written, and where. */
export type IslandReason = {
  because: 'script' | 'events' | 'event' | 'bind' | 'use' | 'engine' | 'transition' | 'model'
  detail: string
  at: { line: number; col: number }
}

/**
 * An island: a script with code (more than imports, and the types and defProps()/defContext() declarations that are spaces
 * by now), events it sends, browser work in its template, or a @model input (which it writes, even from a handler alone).
 */
export function isIsland(parsed: ParsedFile, file: string, source: string): boolean {
  return !!islandReason(parsed, file, source)
}

/** The first reason `parsed` is an island, in isIsland()'s order, at its place in `source`; none for a static component. */
export function islandReason(parsed: ParsedFile, file: string, source: string): IslandReason | undefined {
  const at = (offset: number) => {
    const before = source.slice(0, offset)
    return { line: before.split('\n').length, col: offset - (before.lastIndexOf('\n') + 1) + 1 }
  }
  if (parsed.script) {
    const split = splitImports(parsed.script.code, file, source, parsed.script.start)
    // const id = useId() only names ids (#1526): the server makes them, and a component with nothing else ships nothing.
    // An <icon [map]>'s const is read at build time (#2134): a declaration too.
    const blank = (b: string, n: { start: number; end: number }) => b.slice(0, n.start) + ' '.repeat(n.end - n.start) + b.slice(n.end)
    const ids = useIds(split.imports.map((x) => x.text), split.body).reduce(blank, split.body)
    const body = mapConsts(parsed, ids, source).reduce(blank, ids)
    const first = hasStatements(body) ? firstStatement(body) : undefined
    if (first !== undefined) return { because: 'script', detail: 'code in its <script>', at: at(parsed.script.start + first) }
    const ev = parsed.events[0]
    if (ev) return { because: 'events', detail: `defEvents (${parsed.events.map((e) => e.name).join(', ')})`, at: at(ev.nameStart) }
    const node = browserWork(parsed.nodes)
    if (node) return { because: node.because, detail: node.detail, at: at(node.start) }
  }
  const model = parsed.inputs.find((i) => i.model)
  return model ? { because: 'model', detail: `model ${model.name}`, at: at(model.start) } : undefined
}

/**
 * #2134: the top-level `const NAME = { … }` statements (`as const` and `satisfies` too) of a script body whose every
 * name an `<icon [map]="NAME">` reads: iconMap() reads them at build time, so they are declarations, not code.
 */
type N = { type: string; start: number; end: number; [k: string]: any } // ESTree
function mapConsts(parsed: ParsedFile, body: string, source: string): { start: number; end: number }[] {
  const maps = new Map<string, number>() // a map's name → the [map]s naming it
  const walk = (nodes: TemplateNode[]): void => {
    for (const n of nodes) {
      if (n.type === 'element' && n.tag === 'icon') for (const a of n.attrs) if (a.name === 'map' && a.kind === 'prop') maps.set(a.expr.trim(), (maps.get(a.expr.trim()) ?? 0) + 1)
      walk(n.type === 'element' || n.type === 'fill' ? n.children : n.type === 'if' ? n.branches.flatMap((b) => b.children) : n.type === 'for' ? [...n.children, ...(n.empty ?? [])] : n.type === 'await' ? awaitLists(n).flat() : [])
    }
  }
  walk(parsed.nodes)
  if (!maps.size || parsed.imports.some((i) => i.name === 'icon')) return []
  // and read by those alone (#2138 review): the template (source but script) names it no more often; prose keeps an island
  const script = parsed.script!
  const template = source.slice(0, script.start) + source.slice(script.start + script.code.length)
  const only = (name: string) => (template.match(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))?.length ?? 0) <= maps.get(name)!
  const literal = (e: N | null | undefined): boolean => e?.type === 'ObjectExpression' || (!!e && /^TS(As|Satisfies)Expression$/.test(e.type) && literal(e.expression))
  try {
    return (parseScript(body).body as N[]).filter((st) => st.kind === 'const' && (st.declarations as N[]).every((d) => maps.has(d.id.name) && only(d.id.name) && literal(d.init)))
  } catch {
    return [] // the compiler reports it
  }
}

/** The first thing in a template that needs the browser: an event or two-way binding, [use], [engine], or a transition. */
function browserWork(nodes: TemplateNode[]): { because: IslandReason['because']; detail: string; start: number } | undefined {
  for (const n of nodes) {
    const kids: TemplateNode[][] = []
    if ('transition' in n && n.transition) return { because: 'transition', detail: '@transition', start: n.transition.start }
    if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'event') return { because: 'event', detail: `(${a.name})`, start: a.start }
        if (a.kind === 'model') return { because: 'bind', detail: `[(${a.name})]`, start: a.start }
        if (a.kind === 'prop' && (a.name === 'use' || a.name === 'engine')) return { because: a.name, detail: `[${a.name}]`, start: a.start }
      }
      kids.push(n.children)
    } else if (n.type === 'if') kids.push(...n.branches.map((b) => b.children))
    else if (n.type === 'for') kids.push(n.children, ...(n.empty ? [n.empty] : []))
    else if (n.type === 'await') kids.push(...awaitLists(n))
    else if (n.type === 'fill') kids.push(n.children)
    for (const list of kids) {
      const found = browserWork(list)
      if (found) return found
    }
  }
  return undefined
}

/**
 * #1023: a `<link rel="preload">` whose href is relative (`./x`, `../x`) preloads the built file: the href becomes an
 * import of it (`?cl-preload`), which the Vite plugin resolves to the file's built URL (hashed into assets/, as a
 * stylesheet's url() of it is), or, with no such file beside the component, to the href as written (a URL relative to
 * the page, as before). Only the compiler sets `asset`, so a bound href from data is still refused.
 */
function preloadAssets(parsed: ParsedFile): void {
  let n = 0
  const visit = (nodes: TemplateNode[]): void => {
    for (const node of nodes) {
      if (node.type === 'element') {
        const rel = node.attrs.filter((a) => a.name.toLowerCase() === 'rel')
        const preload = node.tag.toLowerCase() === 'link' && rel.length === 1 && rel[0]!.kind === 'static' && typeof rel[0]!.value === 'string' && rel[0]!.value.toLowerCase().split(/\s+/).includes('preload')
        if (preload) node.attrs = node.attrs.map((a) => {
          if (a.kind !== 'static' || a.name.toLowerCase() !== 'href' || typeof a.value !== 'string' || !/^\.\.?\//.test(a.value)) return a
          const name = `__cl_asset${n++}`
          parsed.dataImports.push({ clause: name, from: `${a.value}?cl-preload`, start: a.start, clauseStart: a.start })
          return { kind: 'prop', name: a.name, expr: name, start: a.start, asset: true }
        })
        visit(node.children)
      } else if (node.type === 'if') node.branches.forEach((b) => visit(b.children))
      else if (node.type === 'for') { visit(node.children); if (node.empty) visit(node.empty) }
      else if (node.type === 'await') awaitLists(node).forEach(visit)
      else if (node.type === 'fill') visit(node.children)
    }
  }
  visit(parsed.nodes)
}

// A file as server messages name it (#842 P7 review): from its src/ folder on, else its last two parts, never the whole
// path (the server module, or a client route's render module in the browser, carries it).
const shortFile = (file: string) => { const f = file.replace(/\\/g, '/'); return /(?:^|\/)(src\/.*)$/.exec(f)?.[1] ?? f.split('/').slice(-2).join('/') }

/**
 * The body of each <svg> an <icon> became, emitted right after its open tag. Keyed by the element object itself, so
 * visit() must emit the open tag of the node it was given: a pass that copies the element first ({ ...node, attrs })
 * would lose the body (the icon tests catch that: the svg would come out empty).
 */
const iconBodies = new WeakMap<object, string>()

export function lower(parsed: ParsedFile, file: string, source: string, options: { collapseWhitespace?: boolean; icon?: IconResolver; iconModule?: IconModuleReader; base?: string; passedBound?: string[] | '*'; passable?: WeakSet<object> } = {}): ComponentIR {
  // Vite's base for root-relative URL attributes; none at '/' (the output is then exactly as without one).
  const base = options.base && options.base !== '/' ? options.base : undefined
  const fail = (code: Code | undefined, text: string, at: number, related?: { at: number; label: string }): never => { throw new ClarusError(text, file, source, at, code, related && { related: [related] }) }
  // $attrs is @attrs's own name: a top-level binding of it in the script (an import too) would be declared twice
  if (parsed.attrs?.name === '$attrs' && parsed.script) {
    let declared: ReturnType<typeof scriptDeclarations> = []
    try { declared = scriptDeclarations(parsed.script.code) } catch { /* the script's own error comes later, located */ }
    // a var in a block or a loop head is hoisted to the component's scope too (not one inside a nested function)
    const at = declared.find((d) => d.name === '$attrs')?.start ?? (hoistsVar(parsed.script.code, '$attrs') ? parsed.script.code.indexOf('$attrs') : undefined)
    if (at !== undefined) fail('CL0027', '$attrs is the attributes @attrs takes: name this binding otherwise', parsed.script.start + at)
  }
  preloadAssets(parsed)
  // An inner @for's $index on an outer loop's list (#585): the wrong row, silently.
  const outer = outerIndexIn(parsed.nodes)
  if (outer) fail('CL0069', outer.message, outer.start)
  const split = parsed.script ? splitImports(parsed.script.code, file, source, parsed.script.start) : { imports: [], body: '' }
  // let: off while a fill that receives data inside an island is lowered, as plain server HTML (#472).
  let stateful = isIsland(parsed, file, source)
  const island = stateful // stateful is off while a fill that receives data is lowered; this stays (#1990 review)
  // A component sends its events from its script (#442).
  if (parsed.events.length && !parsed.script) fail('CL0028', '@event needs a <script> that sends it with emit(\'name\', value)', parsed.events[0]!.start)
  // Context (#465): an island has no incoming context in the browser, so it can't read any yet.
  // ponytail: lift by serializing the island's incoming context into its props.
  // An island's context is written into the page: only through a public typed key, which says the provider allows it.
  if (stateful) for (const c of parsed.contexts) if (!c.key) fail('CL0029', `context "${c.name}" is read in an island (a component with a <script> or @model), where its value is written into the page: read it through a typed key made public for that, contextKey<T>('${c.name}', { public: true }), or read it in a component without a script`, c.start)
  // (a context named as an input: parse.ts, with every name declared twice, #1915)
  const warnings: ClarusError[] = []
  const ss = parsed.serverScript
  // ponytail: not in an island yet: its names would be gone when the island re-renders in the browser. Lift it when
  // islands can take server values as props automatically.
  if (ss && stateful) fail('CL0029', '<script server> runs on the server only, and this component is an island (it has a <script> or a @model input): load the data in a parent, or in a page\'s <script server>, and pass it to the island as props', ss.tag)
  const server = ss ? serverScriptParts(ss.code, file, source, ss.start) : undefined
  // This component's @model inputs: fields bound to them take their path from the parent (see modelPath).
  const modelNames = new Set(parsed.inputs.filter((i) => i.model).map((i) => i.name))
  const signals: Signals = parsed.script ? analyzeScript(split.body, file, source, parsed.script.start) : new Map()
  // An island compiles its inputs' defaults and defModel()'s { get, set } in too: no server-only global in them either
  if (stateful) {
    const declared = parsed.script ? scriptNames(parsed.script.code) : new Set<string>()
    for (const i of [...parsed.inputs, ...parsed.contexts]) {
      if (i.default !== undefined && i.defaultStart !== undefined) checkServerGlobals(i.default, declared, file, source, i.defaultStart)
      if (i.options !== undefined && i.optionsStart !== undefined) checkServerGlobals(i.options, declared, file, source, i.optionsStart)
    }
  }
  // provide() in the script, or in a <script server> (where a session or other server-only value belongs)
  const serverProvides = ss ? providesIn(splitImports(ss.code, file, source, ss.start, true), file, source, ss.start).length > 0 : false
  if (server && serverProvides) server.body = provideGetters(server.body)
  const provides = (parsed.script ? providesIn(split, file, source, parsed.script.start).length > 0 : false) || serverProvides
  // A hole is reactive if it reads anything the script declares: a signal directly, or a function/value that may read one.
  // text()'s effect tracks the real dependencies, so over-marking only costs a pair of comment markers.
  // defProps<T>()'s object too: its statement is spaces in the script, and reading it reads inputs
  const scriptScope = parsed.script ? new Set([...signals.keys(), ...scriptNames(parsed.script.code), ...(parsed.props ? [parsed.props.name] : []), ...(parsed.attrs ? [parsed.attrs.name] : [])]) : new Set<string>()
  // An island's inputs are read-only signals its parent updates in place: what reads them is reactive, and writing
  // to one is an error (to change a value locally, copy it into state()).
  // By local: a prop the script also names is __cl_p_name (propLocal)
  const local = (name: string) => propLocal({ props: parsed.props, script: parsed.script ? split.body : undefined, server }, name)
  const inputNames = new Set(stateful ? parsed.inputs.filter((i) => !i.model).map((i) => local(i.name)).filter((name) => !signals.has(name)) : [])
  for (const name of inputNames) {
    signals.set(name, 'input')
    scriptScope.add(name)
  }
  // #1131: the script's own state, derived or shared where the compiler needs the runtime's
  const shadow = parsed.script ? runtimeShadow(parsed.script.code, split.imports, inputNames.size > 0) : undefined
  if (shadow) fail(shadow.code, shadow.message, parsed.script!.start + shadow.start)
  // defAttrs()'s variable (or $attrs) in an island: an input too, set again when a parent re-renders it.
  if (stateful && !server && parsed.attrs && !signals.has(parsed.attrs.name)) {
    signals.set(parsed.attrs.name, 'input')
    scriptScope.add(parsed.attrs.name)
  }
  // @model inputs may be written: the write goes to the parent island (or, with none, stays here).
  for (const i of stateful ? parsed.inputs.filter((x) => x.model && !signals.has(local(x.name))) : []) {
    signals.set(local(i.name), 'model')
    scriptScope.add(local(i.name))
  }
  /**
   * [(x)]="path": the statement writing `value` back to path, copy-on-write: `form.name` gives
   * form = { ...form, name: value }, and `rows[$index].name` gives rows = rows.map((r, i) => i === $index ? … : r).
   */
  const writeBack = (path: string, value: string, name: string, at: number): string => {
    if (!stateful) fail('CL0028', `[(${name})] needs a <script> with state to write back to`, at)
    const invalid = () => fail('CL0030', `[(${name})] needs a variable or a property path (form.name, rows[$index].name) to write back to, not "${path}"`, at)
    const parsed = pathSegments(path) ?? invalid()
    const { root, segments } = parsed
    if (loopNames.has(root)) {
      const added: string[] = []
      const row = rowPath(root, added)
      const like = row === undefined ? `rows[$index].name` : row + path.slice(root.length)
      fail('CL0030', `[(${name})] can't write back to the row variable "${root}": bind the list by index, like [(${name})]="${like}"${added.length ? `, with ${added.join(', ')} on the outer @for` : ''}`, at)
    }
    // #1299: into a state, a shared store or a model, the path assigned as written: compiled as a path write (a copy
    // along the path, nothing else copied).
    if (segments.length && writable.has(root)) {
      const statement = `${path} = ${value}`
      for (const w of writesTo(statement, inputNames)) readOnly(w.name, at)
      return statement
    }
    // From the innermost segment out: each level is a copy of its parent with one part replaced.
    const bases = [root]
    for (const seg of segments) bases.push('key' in seg ? `${bases.at(-1)}.${seg.key}` : `${bases.at(-1)}[${seg.index}]`)
    let next = value
    for (let k = segments.length - 1; k >= 0; k--) {
      const seg = segments[k]!
      const parent = bases[k]!
      // A bracket picks an array element (a copy with it replaced) or an object property (form['name']).
      next = 'key' in seg
        ? `{ ...${parent}, ${seg.key}: ${next} }`
        : `(Array.isArray(${parent}) ? ${parent}.map((__cl_x, __cl_i) => __cl_i === (${seg.index}) ? ${next} : __cl_x) : { ...${parent}, [${seg.index}]: ${next} })`
    }
    const statement = `${root} = ${next}`
    for (const w of writesTo(statement, inputNames)) readOnly(w.name, at)
    return statement
  }
  // Named as it was declared: a prop of defProps() in the script, or an @input line.
  const inScript = (name: string) => {
    const i = parsed.inputs.find((x) => x.name === name)
    return !!(i && parsed.script && i.start >= parsed.script.start && i.start < parsed.script.start + parsed.script.code.length)
  }
  // #883 S4: as [(x)] on a row name (see writeBack). ownRowNames: the row names a handler hasn't declared for itself.
  const ownRowNames = (handler: string) => { const own = scriptNames(handler); return new Set([...loopNames].filter((n) => !own.has(n))) }
  const rowWrite = (name: string, at: number): never =>
    fail('CL0032', `a handler can't write to the row variable "${name}": that changes this row's copy, not the list, so the list's next update undoes it. Change the list instead, by $index or by key (rows = rows.map(…))`, at)
  const readOnly = (name: string, at: number): never =>
    fail('CL0032', `${inScript(name) ? `prop ${name} is read-only: props` : `@input ${name} is read-only: inputs`} belong to the parent. Copy it to change it here: let local = state(${name})`, at)
  if (parsed.script && inputNames.size) for (const w of writesTo(parsed.script.code, inputNames)) readOnly(w.name, parsed.script.start + w.start)
  // State changed in place (items.push(x), form.a = 1) notifies nothing, so the page doesn't update (#350): a warning
  // with the copy to write, in the script here and in event handlers below.
  const stateNames = new Set(signals.keys())
  // #1299: a change in place to these is compiled to a copy along its path, not warned about.
  const writable = new Set([...signals].filter(([, kind]) => kind === 'state' || kind === 'shared' || kind === 'model').map(([name]) => name))
  // #1299: lens() is for stores. In a script the island's own signals (states, models, a shared() store's local name)
  // are read as values, so it would get a value: their parts are changed directly, a store's lensed in shared().
  const lens = split.imports.flatMap((imp) => importedAs(imp.text, 'clarusjs/runtime')).find((x) => x.name === 'lens')
  if (lens && parsed.script) for (const l of lensesOfState(split.body, lens.name, writable)) {
    const store = signals.get(l.name) === 'shared' && sharedStore(split.body, l.name)
    fail('CL0045', store
      ? `lens() takes a store, and ${l.name} is this island's name for one: lens the store itself, let part = shared(lens(${store}, ${l.keys}))`
      : `lens() takes a store (a signal from a .ts module), and ${l.name} is this island's own state: read and write the part directly (${l.path} = …)`, parsed.script.start + l.start)
  }
  if (parsed.script) for (const m of mutationsOf(parsed.script.code, stateNames, undefined, writable)) warnings.push(new ClarusError(m.message, file, source, parsed.script.start + m.start, m.code))
  for (const d of parsed.dataImports) {
    // In an island the import is bundled for the browser, like a script import.
    if (stateful && d.from.startsWith('node:')) fail('CL0029', `\`${d.from}\` can't be imported in an island: its imports are bundled for the browser`, d.start)
    if (stateful) for (const name of importNames(d.clause)) scriptScope.add(name)
  }
  const components = new Set(parsed.imports.map((i) => i.name))
  const nodes: IRNode[] = []
  let out = nodes // where lowering writes; switched while lowering a component's children
  const events: IREvent[] = []
  let holeCount = 0
  let eventElementCount = 0
  let attrElementCount = 0
  let formCount = 0
  let useCount = 0
  const attributeOnly = new WeakSet<object>() // bindings the compiler adds that stay attributes in the browser
  let selectModel: string | undefined // inside a <select [value]> or [(value)]: its bound value, for its options' `selected`
  let letCount = 0
  // A value read once, by a generated name, for the element being lowered (its nodes go in a `let`). Reactive when what
  // it reads is: the name counts as a row name, so what uses it is reactive too.
  const bindOnce = (lets: { name: string; expr: string }[], prefix: string, expr: string) => {
    const name = `__cl_${prefix}${letCount++}`
    lets.push({ name, expr })
    if (stateful && (referencesNames(expr, scriptScope) || referencesNames(expr, loopNames))) loopNames = new Set([...loopNames, name])
    return name
  }
  // Under an [engine] element: the object its fields bind (one per form, so a path can't silently miss).
  let engineScope: { root: string | null } | null = null
  const sameRoot = (path: string, at: number) => {
    const root = pathSegments(path)?.root
    if (!engineScope || !root) return
    if (engineScope.root === null) engineScope.root = root
    else if (engineScope.root !== root) fail('CL0030', `fields under [engine] bind one object: found ${engineScope.root} and ${root}`, at)
  }
  let blockCount = 0
  let forCount = 0
  let regionCount = 0
  let loopNames = new Set<string>() // @for item and $index names in scope: they make holes inside rows reactive
  // The @for loops being lowered, outermost first: each row's item, its list as written and its alias of $index.
  const loops: { item: string; list: string; index?: string; track?: string | null; aliases: { name: string; of: string }[] }[] = []
  /**
   * #841 P3: in an island's rows, `rows[$index]` (the loop's list at its own index, or an alias of it) read as the row's
   * item, so what reads it follows that row, not the whole list. Only where no loop inside binds the names again.
   */
  const rowReadsFor = (expr: string): string => {
    if (!stateful || !loops.length) return expr
    const rebound = (from: number) => new Set(loops.slice(from).flatMap((l) => [l.item, ...l.aliases.map((a) => a.name)]))
    const all = rebound(0)
    const rows = loops.flatMap((l, d) => {
      const inner = rebound(d + 1)
      if (!/^[A-Za-z_$][\w$]*$/.test(l.list) || !signals.has(l.list) || all.has(l.list) || inner.has(l.item)) return []
      const index = [...l.aliases.filter((a) => a.of === '$index' && !inner.has(a.name)).map((a) => a.name), ...(d === loops.length - 1 ? ['$index'] : [])]
      return index.length ? [{ list: l.list, item: l.item, index }] : []
    })
    return rowReads(expr, rows)
  }
  /** Each loop's row by its item name, with the list to change instead and the index naming the row (#839 P1a). */
  const rowLists = (): Map<string, RowList> => {
    const lists = new Map<string, RowList>()
    loops.forEach((l, d) => {
      const inner = d === loops.length - 1
      const kind = signals.get(l.list)
      lists.set(l.item, { list: kind === 'state' || kind === 'model' ? l.list : undefined, index: indexOf(d), alias: !l.index && !inner })
    })
    return lists
  }
  /** The name of loop `d`'s index in its rows: its alias of $index, $index in the innermost loop, else one to add. */
  const indexOf = (d: number): string => {
    const l = loops[d]!
    if (l.index) return l.index
    if (d === loops.length - 1) return '$index'
    const missing = loops.slice(0, -1).filter((x) => !x.index)
    return 'ijkmn'[missing.indexOf(l)] ?? `i${missing.indexOf(l)}`
  }
  /**
   * Row `name`'s path from the script's names, by each loop's own index (#845 N5): groups[i].items[$index]. `added`
   * collects the `let i = $index` an outer loop on the path needs to name its index. `keyed`: the row itself by row().
   */
  const rowPath = (name: string, added: string[], upTo = loops.length, keyed = false): string | undefined => {
    const d = loops.slice(0, upTo).findLastIndex((l) => l.item === name)
    if (d === -1) return undefined
    const list = loops[d]!.list
    const root = pathSegments(list)?.root
    const outer = root === undefined ? undefined : rowPath(root, added, d)
    if (!loops[d]!.index && d < loops.length - 1) added.push(`let ${indexOf(d)} = $index`)
    const at = outer === undefined ? list : outer + list.slice(root!.length)
    // by its key where it is now: a function the handler calls may move it (#1318)
    const { item, track, aliases } = loops[d]!
    if (keyed && track && !referencesNames(track, new Set(['$index', ...aliases.map((a) => a.name)]))) {
      return `${at}[__cl_row(() => [${at}, ${indexOf(d)}, ${item}], (${item}) => (${track}))]`
    }
    return `${at}[${indexOf(d)}]`
  }
  /**
   * #1299: the rows a handler can change in place, by their path from a state the island writes (`todos[$index]`,
   * `groups[i].items[$index]`): not a row of a list worked out in the template (`items.slice(1)`), nor one whose outer
   * loop has no name for its index yet (the warning says to add one). The innermost row is found by its key where it is
   * when written (row()). ponytail: an outer loop's row still by its index.
   */
  const rowPaths = (handler: string): Map<string, string> => {
    const out = new Map<string, string>()
    for (const name of ownRowNames(handler)) {
      const added: string[] = []
      const path = rowPath(name, added, loops.length, true)
      const root = path === undefined ? undefined : pathSegments(path)?.root
      // Not where the handler also changes the list itself (todos.reverse()): the row's $index is the one it had
      // before, until the handler ends, so it would name another row (#1318 review).
      const own = root === undefined ? [] : [...writesTo(handler, new Set([root])), ...mutationsOf(handler, new Set([root]))]
      if (root !== undefined && !added.length && writable.has(root) && !own.length) out.set(name, path!)
    }
    return out
  }
  /** A handler as the island runs it: its changes in place to rows made to their lists (rowPaths). */
  const rowHandler = (handler: string) => rowTargets(handler, rowPaths(handler))
  /** In-place changes to a @for row's item in a handler that rowHandler can't compile (see rowPaths): warnings. */
  const rowMutations = (handler: string, at: number) => {
    const own = ownRowNames(handler)
    const lists = rowLists()
    // The rows whose changes rowHandler compiles (one whose path the handler shadows isn't)
    const compiled = new Set([...rowPaths(handler)].filter(([n, path]) => rowTargets(handler, new Map([[n, path]])) !== handler).map(([n]) => n))
    const names = new Set([...lists.keys()].filter((n) => own.has(n) && !compiled.has(n)))
    if (names.size) for (const m of mutationsOf(handler, names, lists)) warnings.push(new ClarusError(m.message, file, source, at + m.start, m.code))
  }
  let scopeKey: string | undefined // the @if branch being lowered, for events
  // $slots: which slots were given content, unless the script names its own $slots. Fixed for a render, so an island's
  // @if that reads nothing else is chosen on the server (`fixed`); `realScope` is the scope around such @ifs, where a
  // <slot /> is checked.
  const slotsMagic = !scriptScope.has('$slots')
  let fixedCount = 0
  let realScope: string | undefined
  let fillCount = 0
  const rowSlots = new Set<string>() // #1263: the island's row templates, by slot name
  let readsSlots = false

  const emitStatic = (html: string) => {
    const last = out[out.length - 1]
    if (last?.kind === 'static' && !last.unless) last.html += html
    else out.push({ kind: 'static', html })
  }

  for (const input of parsed.inputs) if (input.default !== undefined) checkExpr(input.default, file, source, input.start)
  // A template expression only reads (#842, #883): it runs at every render, and in an island again at every update (a
  // write there loops). Its writes to the script's names, inputs and row names are errors.
  const readExpr = (expr: string, at: number, row: string[] = []) => {
    checkExpr(expr, file, source, at)
    const found = source.indexOf(expr, at)
    for (const w of writesTo(expr, new Set([...scriptScope, ...loopNames, ...row, ...parsed.inputs.map((i) => i.name)]), true)) {
      fail('CL0032', `this expression writes ${w.name}: a template expression runs at every render, so it can only read. Change ${w.name} in an event handler or an effect()`, (found === -1 ? at : found) + w.start)
    }
  }

  // Elements whose content is raw text: comment markers inside them would be literal text, not Comment nodes.
  const RAW_TEXT = new Set(['textarea', 'title', 'style'])
  const RAW_TEXT_INSTEAD: Record<string, string> = {
    title: "compute the title in the page's load() and pass it as an input, or put <title> in a component with neither a <script> nor an @model (a layout or the page)",
    textarea: 'bind its value instead: <textarea [value]="text"> (or [(value)] to write it back)',
    style: 'set a CSS custom property from the template ([style.--x]="value") and use var(--x) in the <style>',
  }

  // A block in raw text (#842): its markers would be literal text in an island, so the browser can't find them. An SVG
  // <style> is parsed as markup, so they stay Comment nodes there ({{ }} holes in it are still refused, as CSS).
  const blockInRawText = (kind: string, rawText: string | undefined, at: number) => {
    if (stateful && rawText && !(inSvg && rawText === 'style')) fail('CL0033', `@${kind} inside <${rawText}> is not supported in an interactive component (raw text can't hold the block's update markers): ${RAW_TEXT_INSTEAD[rawText] ?? 'compute it on the server'}`, at)
  }
  // Rows straight inside <table> (#842): the HTML parser moves them into a <tbody> of its own, away from the markers an
  // island's block puts around them. parentTag: the element being lowered into; viaBlock: the block in between, if any.
  let parentTag: string | undefined
  let inSvg = false
  let viaBlock: { kind: string; start: number } | undefined
  // The innermost @for row or @await branch, where a ?lazy child can't go yet (#1315): rows and resolved branches render
  // synchronously in the browser
  let rendersNow: string | null = null
  // Inside an island's <cl-head> (#1955): its tags go into <head> once, as the server renders them, so they render
  // once (no update markers, which the island would look for in its own content and not find)
  let head = false
  // The island's blocks around the node lowered, innermost last (a <cl-head> in one is a warning, #1955)
  const blocks: string[] = []
  const inBlock = <T>(kind: string, start: number, fn: () => T): T => {
    const outer = viaBlock
    const was = rendersNow
    viaBlock ??= { kind, start }
    if (kind !== 'if') rendersNow = kind
    blocks.push(kind)
    try { return fn() } finally { viaBlock = outer; rendersNow = was; blocks.pop() }
  }

  // A whitespace run (not \u00a0) becomes one character, \n if it had one.
  const KEEP_WHITESPACE = new Set(['pre', 'textarea', 'script', 'style'])
  let keep = 0
  const text = (value: string) => options.collapseWhitespace && !keep ? value.replace(/[ \t\n\f\r]+/g, (run) => (run.includes('\n') ? '\n' : ' ')) : value

  function visit(node: TemplateNode, rawText?: string): void {
    if (node.type === 'text') return emitStatic(text(node.value))
    if (node.type === 'fill') return fail('CL0034', '@slot only works directly inside a component tag', node.start)
    if (node.type === 'if') {
      const tr = node.transition
      if (tr) {
        // The wrapper only does something in the browser: a component without an island has no code there.
        if (!stateful) fail('CL0028', '@transition runs in the browser: this component needs a <script> or a @model input (an island)', tr.start)
        if (tr.name !== null) readExpr(tr.name, tr.nameStart)
        if (tr.options !== null) readExpr(tr.options, tr.optionsStart)
      }
      blockInRawText('if', rawText, node.start)
      const SLOTS = new Set(['$slots'])
      const locals = () => new Set([...scriptScope, ...loopNames, ...parsed.inputs.map((i) => i.name), ...parsed.contexts.map((c) => c.name)])
      if (slotsMagic && node.branches.some((b) => b.cond !== null && referencesNames(b.cond, SLOTS))) readsSlots = true
      const fixed = stateful && slotsMagic && !tr && node.branches.every((b) => b.cond === null || (referencesNames(b.cond, SLOTS) && !referencesNames(b.cond, locals())))
        ? `s${fixedCount++}` : undefined
      const block = stateful && !fixed ? blockCount++ : -1
      const parent = out
      const parentScope = scopeKey
      const parentReal = realScope
      if (fixed && !scopeKey?.startsWith('s')) realScope = scopeKey
      const lower = () => node.branches.map((b, i) => {
        if (b.cond !== null) readExpr(b.cond, b.condStart)
        const branchNodes: IRNode[] = []
        out = branchNodes
        if (stateful) scopeKey = fixed ? `${fixed}.${i}` : `${block}.${i}`
        b.children.forEach((child) => visit(child, rawText))
        if (b.cond === null) return { cond: null, nodes: branchNodes }
        let at = b.condStart // its first character, past the spaces after the parenthesis
        while (/\s/.test(source[at] ?? '')) at++
        return { cond: rowReadsFor(b.cond), nodes: branchNodes, at }
      })
      // #1315: @placeholder is a branch only the browser renders, while a branch's lazy children load
      let placeholder: IRNode[] | undefined
      const lowerAll = () => {
        const b = lower()
        if (node.placeholder) {
          const lazy = new Set(parsed.imports.filter((x) => x.lazy).map((x) => x.name))
          const holds = (nodes: TemplateNode[]): boolean => nodes.some((c) => (c.type === 'element' && lazy.has(c.tag)) || ('children' in c && Array.isArray(c.children) && holds(c.children as TemplateNode[])) || (c.type === 'if' && c.branches.some((x) => holds(x.children))))
          if (!stateful || !node.branches.some((x) => holds(x.children))) fail('CL0037', '@placeholder shows in an island while a branch\'s lazy children load: this @if has none (import one with ?lazy)', node.placeholder.start)
          placeholder = []
          out = placeholder
          scopeKey = `${block}.${node.branches.length}`
          node.placeholder.children.forEach((child) => visit(child, rawText))
        }
        return b
      }
      const branches = fixed ? lower() : inBlock('if', node.start, lowerAll)
      out = parent
      scopeKey = parentScope
      realScope = parentReal
      out.push({ kind: 'if', branches, block, ...(placeholder ? { placeholder } : {}), ...(tr ? { transition: { name: tr.name, options: tr.options } } : {}), ...(fixed ? { fixed } : {}) })
      return
    }
    if (node.type === 'await') {
      const tr = node.transition
      if (tr) {
        if (!stateful) fail('CL0028', '@transition runs in the browser: this component needs a <script> or a @model input (an island)', tr.start)
        if (tr.name !== null) readExpr(tr.name, tr.nameStart)
        if (tr.options !== null) readExpr(tr.options, tr.optionsStart)
      }
      readExpr(node.expr, node.exprStart)
      blockInRawText('await', rawText, node.start)
      const block = stateful ? blockCount++ : -1
      const parent = out
      const parentScope = scopeKey
      const lowerBranch = (children: TemplateNode[], k: number) => {
        const list: IRNode[] = []
        out = list
        if (stateful) scopeKey = `${block}.${k}`
        inBlock('await', node.start, () => children.forEach((child) => visit(child, rawText)))
        return list
      }
      const pending = lowerBranch(node.pending, 0)
      const then = node.then ? { name: node.then.name, nodes: lowerBranch(node.then.children, 1) } : null
      const caught = node.catch ? { name: node.catch.name, nodes: lowerBranch(node.catch.children, 2) } : null
      out = parent
      scopeKey = parentScope
      let exprAt = node.exprStart // past the spaces after the parenthesis, as an @if's condition
      while (/\s/.test(source[exprAt] ?? '')) exprAt++
      out.push({ kind: 'await', expr: node.expr, at: exprAt, pending, then, catch: caught, block, ...(tr ? { transition: { name: tr.name, options: tr.options } } : {}) })
      return
    }
    if (node.type === 'for') {
      const tr = node.transition
      if (tr) {
        if (!stateful) fail('CL0028', '@transition runs in the browser: this component needs a <script> or a @model input (an island)', tr.start)
        if (tr.name !== null) readExpr(tr.name, tr.nameStart)
        if (tr.options !== null) readExpr(tr.options, tr.optionsStart)
      }
      readExpr(node.list, node.listStart)
      // track reads the row: its names are in scope there, not in the list
      if (node.track !== null) readExpr(node.track, node.trackStart, [node.item.trim(), ...FOR_IMPLICIT, ...node.aliases.map((a) => a.name)])
      blockInRawText('for', rawText, node.start)
      const block = stateful ? forCount++ : -1
      // A browser row's code uses __cl_ names of its own (#864 review): an item or alias named like one of them breaks
      // the row: an error (since 0.38; clarusjs migrate renames them). A loop that renders only on the server has no such
      // row, so its names stay free.
      if (stateful) for (const [name, start] of [[node.item.trim(), node.itemStart], ...node.aliases.map((x) => [x.name, x.start])] as [string, number][]) {
        if (name.startsWith('__cl_')) fail('CL0026', `"${name}": names starting with __cl_ are the compiler's in an island's @for: rename it, or run clarusjs migrate`, start)
      }
      const parent = out
      const parentScope = scopeKey
      const parentLoop = loopNames
      const lowerInto = (children: TemplateNode[], key: string, names: Set<string>) => {
        const list: IRNode[] = []
        out = list
        loopNames = names
        if (stateful) scopeKey = key
        inBlock('for', node.start, () => children.forEach((child) => visit(child, rawText)))
        return list
      }
      if (node.track !== null && referencesNames(node.track, new Set([...FOR_IMPLICIT.filter((x) => x !== '$index'), ...node.aliases.filter((a) => a.of !== '$index').map((a) => a.name)]))) fail('CL0016', 'track can use the item and $index, not $count, $first, $last, $even or $odd (a key must not change when the list grows)', node.trackStart)
      // A key that doesn't read the row (#842): every row gets the same one (a function, `track byId`, is never called).
      if (node.track !== null) {
        const t = node.track
        const kind = exprKind(t)
        const item = node.item.trim()
        if (kind === 'ArrowFunctionExpression' || kind === 'FunctionExpression') fail('CL0016', `track takes the row's key, not a function: name the key, track ${item}.id, or call a function with the row, track key(${item})`, node.trackStart)
        if (!referencesNames(t, new Set([item, '$index', ...node.aliases.filter((a) => a.of === '$index').map((a) => a.name)]))) {
          fail('CL0016', `track ${t} doesn't read the row (${item} or $index), so every row would get the same key: ${kind === 'Identifier' ? `call it with the row, track ${t}(${item}), or ` : ''}name the row's key, track ${item}.id`, node.trackStart)
        }
      }
      if (block >= 0 && node.track === null) warnings.push(new ClarusError('@for without track: rows are matched by position, so a row\'s state moves to another item when the list changes order; add track item.id (or another unique key)', file, source, node.start, 'CL0038'))
      // #845 N4: kept by position, an outer row gets another item when the list changes order, and its inner @for finds
      // none of its keys: every inner row is rebuilt (reverse 100 groups of 100: 50,000 nodes added and 50,000 removed).
      if (block >= 0 && node.track !== null && ['$index', ...node.aliases.filter((x) => x.of === '$index').map((x) => x.name)].includes(unwrapped(node.track))) {
        const inner = forIn(node.children)
        if (inner) {
          const item = node.item.trim()
          warnings.push(new ClarusError(`@for tracked by $index keeps rows by position: when ${node.list.trim()} changes order, each row gets another ${item}, and its inner @for (over ${inner.list.trim()}) rebuilds every row it holds; track ${item} by a key of its own, track ${item}.id`, file, source, node.start, 'CL0038'))
        }
      }
      loops.push({ item: node.item.trim(), list: node.list, index: node.aliases.find((a) => a.of === '$index')?.name, track: node.track, aliases: node.aliases })
      const nodes = lowerInto(node.children, `f${block}`, new Set([...parentLoop, node.item, ...FOR_IMPLICIT, ...node.aliases.map((a) => a.name)]))
      loops.pop()
      const empty = node.empty ? lowerInto(node.empty, `f${block}e`, parentLoop) : null
      out = parent
      scopeKey = parentScope
      loopNames = parentLoop
      const where = new ClarusError('', file, source, node.listStart)
      out.push({ kind: 'for', item: node.item, list: node.list, at: `${shortFile(file)}:${where.line}:${where.column}: @for (${node.item} of ${node.list.replace(/\s+/g, ' ')})`, listAt: node.listStart, ...(node.track !== null ? { trackAt: node.trackStart } : {}), track: node.track, aliases: node.aliases.map(({ name, of }) => ({ name, of })), nodes, empty, block, ...(tr ? { transition: { name: tr.name, options: tr.options } } : {}) })
      return
    }
    if (node.type === 'raw') return emitStatic(node.value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    if (node.type === 'expr') {
      readExpr(node.expr, node.start)
      if (node.json) {
        if (stateful) fail('CL0029', 'JSON-LD is rendered on the server: put it in a component with neither a <script> nor an @model (a layout or page)', node.start)
        out.push({ kind: 'hole', expr: node.expr, reactive: false, index: -1, json: true, at: node.start })
        return
      }
      const reads = stateful && (referencesNames(node.expr, scriptScope) || referencesNames(node.expr, loopNames))
      const reactive = reads && !head
      // CSS from data: escape() makes it safe for HTML, not for CSS, so no hole in any <style> (a layout's <head>, an
      // <svg>, a branch), as in a component's own.
      if (rawText === 'style') fail('CL0024', `{{ }} holes are not supported in a <style>: ${RAW_TEXT_INSTEAD.style}`, node.start)
      // Raw text can't hold update markers (#778): say what to write instead.
      if (reads && rawText) fail('CL0033', `reactive {{ }} inside <${rawText}> is not supported in an interactive component (raw text can't hold update markers): ${RAW_TEXT_INSTEAD[rawText] ?? 'compute it on the server'}`, node.start)
      out.push({ kind: 'hole', expr: rowReadsFor(node.expr), reactive, index: reactive ? holeCount++ : -1, at: node.start })
      return
    }
    // <icon name="set:name" />: the icon as an <svg>, drawn now (a component imported as icon wins).
    if (node.tag === 'icon' && !components.has('icon')) {
      // [map] (#777): the @if chain it stands for, over static icons
      const chain = iconMap(node, parsed, file, source, options.iconModule)
      if (chain) return visit(chain, rawText)
      const { svg, body } = iconElement(node, file, source, options.icon)
      iconBodies.set(svg, body)
      return visit(svg, rawText)
    }
    // The <svg> an <icon> became is always the element, even when a component named svg is imported.
    if (components.has(node.tag) && !iconBodies.has(node)) {
      const props: { name: string; expr: string }[] = []
      const models: { name: string; set: string }[] = []
      let attach: string | undefined
      let cls: string | undefined
      let classExpr: string | undefined
      let passClass = false
      let given: string | undefined
      const marks: { name: string; expr: string }[] = [] // TAG_MARKS written on the tag, for the child's root
      const paths: { name: string; expr: string }[] = []
      const listens: { name: string; handler: string }[] = []
      for (const a of node.attrs) {
        if (a.kind === 'prop' && a.name === 'use') fail('CL0042', '[use] is for elements: put it on an element inside the component', a.start)
        // [...]="props" (#406): every key a prop, first, so props written on the tag win.
        if (a.kind === 'prop' && a.name === '...') {
          if (props.some((p) => p.name === '...')) fail('CL0043', 'one [...] per element', a.start, { at: node.attrs.find((x) => x.kind === 'prop' && x.name === '...')!.start, label: 'the first [...]' })
          readExpr(a.expr, a.start)
          props.unshift({ name: '...', expr: a.expr })
          // A root that is a component takes what this one was passed (fallThrough in index.ts): its marks too, by the
          // options, as passed() drops them from the spread. First, so the ones written on this tag win.
          if (a.expr === '__cl_attrs') marks.unshift({ name: '...', expr: '__cl_opts?.marks' })
          continue
        }
        // The data-cl- attributes authors write (data-cl-step, -field, -message, -swap) go to the child's root by the render
        // options, not as props: passed() drops every data-cl-* prop, so a spread's data can't mark a step or fake the
        // runtime's wiring, while what is written on the tag here is the author's.
        if (TAG_MARKS.has(a.name.toLowerCase()) && (a.kind === 'static' || a.kind === 'prop' || a.kind === 'interp')) {
          if (a.kind === 'prop') readExpr(a.expr, a.start)
          if (a.kind === 'interp') for (const p of a.parts) if (typeof p !== 'string') readExpr(p.expr, p.start)
          const expr = a.kind === 'static' ? JSON.stringify(a.value) : a.kind === 'prop' ? a.expr
            : `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')` // data-cl-message="for-{{ x }}"
          marks.push({ name: a.name.toLowerCase(), expr })
          continue
        }
        if (a.name === 'class') {
          // Passed through to the component's top-level elements (see markRoots in index.ts).
          // A bound one (#825 P1) is every class form folded into one (foldComponent in class-style.ts).
          if (a.kind === 'prop') { readExpr(a.expr, a.start); classExpr = a.expr }
          else if (a.kind === 'static' && typeof a.value === 'string') cls = a.value
          else fail('CL0042', 'class on a component is a value: class="…", or a bound [class]', a.start)
          continue
        }
        if (a.name === '__cl_passclass') { passClass = true; continue } // a root component takes this one's __cl_class (#826)
        if (a.kind === 'prop' && a.name === '__cl_fills') given = a.expr // a layout's fills from the layouts inside it (#850 P2)
        else if (a.kind === 'prop') { readExpr(a.expr, a.start); props.push({ name: a.name, expr: a.expr }) }
        else if (a.kind === 'model') {
          const set = writeBack(a.expr, '__cl_v', a.name, a.start)
          checkExpr(a.expr, file, source, a.start)
          props.push({ name: a.name, expr: a.expr })
          sameRoot(a.expr, a.start)
          // The forms engine's path for this component (the first two-way binding's); island() puts it on the island.
          paths.push({ name: a.name, expr: modelPath(a.expr, modelNames) })
          models.push({ name: a.name, set })
        }
        else if (a.kind === 'event') {
          // (change)="…": the child's @event change (#442), handled in this island with $event (the value) and $info.
          if (!stateful) fail('CL0028', 'event bindings need a <script> with state; this component is static', a.start)
          if (a.name.includes('.')) fail('CL0042', `(${a.name}): modifiers are for elements' DOM events; handle it in the handler`, a.start)
          checkHandler(a.expr, file, source, a.start, signals)
          const found = source.indexOf(a.expr, a.start)
          for (const w of writesTo(a.expr, ownRowNames(a.expr))) rowWrite(w.name, (found === -1 ? a.start : found) + w.start)
          if (found !== -1) rowMutations(a.expr, found)
          listens.push({ name: a.name, handler: handlerStatements(rowHandler(a.expr)) })
        }
        else if (a.kind === 'interp') {
          // name="a {{ b }}": the text, as a string prop.
          for (const p of a.parts) if (typeof p !== 'string') readExpr(p.expr, p.start)
          props.push({ name: a.name, expr: `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')` })
        }
        else if (a.kind === 'static' && a.name !== 'attach') {
          // An attribute for the child's root element (#463): passed as a prop; the child keeps attribute-like ones.
          props.push({ name: a.name, expr: JSON.stringify(a.value) })
        }
        else if (a.kind === 'static' && a.name === 'attach') {
          // When the island's code loads in the browser (see runtime/loader.ts).
          if (typeof a.value !== 'string' || !ATTACH_MODES.includes(a.value)) fail('CL0042', `attach must be one of ${ATTACH_MODES.join(', ')}`, a.start)
          attach = a.value as string
        } else fail('CL0042', `component <${node.tag}> only takes [prop], [(prop)] and (event) bindings and attach="…"`, a.start)
      }
      // Content is rendered here, in this component's scope, and handed to the child for its slots.
      const hasContent = node.children.some((c) => c.type !== 'text' || c.value.trim())
      const readsState = [...props, ...marks, ...(classExpr ? [{ expr: classExpr }] : [])].some((p) => referencesNames(p.expr, scriptScope) || referencesNames(p.expr, loopNames))
      // An island that provides (#465): any child may read the context, so each re-renders when what it reads changes.
      const region = stateful && (hasContent || readsState || models.length > 0 || listens.length > 0 || provides) ? regionCount++ : -1
      const parentScope = scopeKey
      if (region >= 0) scopeKey = `c${region}`
      const lowerList = (list: TemplateNode[]) => {
        const nodes_: IRNode[] = []
        const parent = out
        const outerTag = parentTag
        const outerSvg = inSvg
        out = nodes_
        // Content goes where the child puts it: maybe in a <foreignObject>, so not known to be SVG.
        parentTag = undefined
        inSvg = false
        list.forEach((child) => visit(child, rawText))
        out = parent
        parentTag = outerTag
        inSvg = outerSvg
        return nodes_
      }
      const fills: { name: string; params?: string; index?: number; nodes: IRNode[] }[] = []
      for (const child of node.children) {
        if (child.type !== 'fill') continue
        if (fills.some((f) => f.name === child.name)) fail('CL0034', `slot "${child.name}" is filled twice`, child.start, { at: node.children.find((c) => c.type === 'fill' && c.name === child.name)!.start, label: 'first filled here' })
        let nodes: IRNode[]
        if (child.params !== undefined) {
          slotParamsCheck(child.params, file, source, child.paramsStart!)
          // In an island (#472) it shows what it receives: the region re-renders the component, fill included, when
          // what they read changes, so its content is plain server HTML, no markers.
          // ponytail: handlers and bindings would need the slot's data in the browser, per call of the fill; wire them
          // when a region can re-run a fill function there.
          if (stateful) {
            const wired = wiredIn(child.children)
            if (wired) fail('CL0035', `a fill that receives data inside an island shows the data it receives: ${wired.what} would need that data in the browser, which isn't supported yet. Move it outside the @slot, or render this component outside the island`, wired.start)
            stateful = false
            nodes = lowerList(child.children)
            stateful = true
          } else nodes = lowerList(child.children)
        } else nodes = lowerList(child.children)
        // #1263: a fill that takes data is numbered, in template order: the browser's module of it (compile option `fill`)
        fills.push({ name: child.name, ...(child.params !== undefined ? { params: child.params, index: fillCount++ } : {}), nodes })
      }
      const rest = node.children.filter((c) => c.type !== 'fill')
      // Whitespace around @slot blocks is not content for the default slot.
      const children = rest.every((c) => c.type === 'text' && !c.value.trim()) ? [] : lowerList(rest)
      if (children.length && fills.some((f) => f.name === 'default')) fail('CL0034', 'the default slot is filled twice: by @slot(\'default\') and by content outside any @slot', node.start)
      scopeKey = parentScope
      if (stateful && rendersNow && parsed.imports.some((x) => x.lazy && x.name === node.tag)) fail('CL0039', `${node.tag} is imported with ?lazy, which in an island goes in an @if branch or outside blocks: an @${rendersNow === 'for' ? 'for row' : 'await branch'} renders at once. Import it without ?lazy`, node.start)
      out.push({ kind: 'component', name: node.tag, props, ...(models.length ? { models } : {}), ...(listens.length ? { listens } : {}), children, fills, region, ...(attach ? { attach } : {}), ...(paths.length ? { paths } : {}), ...(cls ? { class: cls } : {}), ...(classExpr ? { classExpr } : {}), ...(passClass ? { passClass } : {}), ...(marks.length ? { marks } : {}), ...(given ? { given } : {}) })
      return
    }
    if (node.tag === 'slot') {
      // In an island (#465) the content is server HTML the browser never re-renders: so not where the browser re-renders.
      // #1263: directly in a @for row, a row template: its fill renders each row, in the browser through the fill's module
      const where = scopeKey?.startsWith('s') ? realScope : scopeKey
      const row = stateful && !!where && /^f\d+$/.test(where)
      if (stateful && where !== undefined && !row) fail('CL0035', 'in an island, <slot /> goes outside @if, @for and @await blocks and component content: the browser re-renders those, and slot content only exists on the server', node.start)
      let name = 'default'
      const props: { name: string; expr: string }[] = []
      for (const a of node.attrs) {
        if (a.kind === 'static' && a.name === 'name' && typeof a.value === 'string' && a.value) name = a.value
        // A bound name (#862 item 7) would otherwise be data called "name", given to the default slot: an error, so a
        // dynamic slot name can be added later without changing what this compiles to.
        else if (a.kind === 'prop' && a.name === 'name') fail('CL0036', 'a slot\'s name is fixed: write name="…" (to pass data to the fill, give it another name, [item]="…")', a.start)
        // What the slot passes to its content (#455): [item]="r".
        else if (a.kind === 'prop' && /^[A-Za-z_$][\w$]*$/.test(a.name)) { readExpr(a.expr, a.start + a.name.length + 4); props.push({ name: a.name, expr: a.expr }) }
        else fail('CL0036', '<slot> only takes name="…", and the data it passes to its fill as [item]="expression"', a.start)
      }
      // Fallback content belongs to this component: its holes read this component's inputs.
      const fallback: IRNode[] = []
      const parent = out
      // #1263: in an island the server picks the fallback, and the browser never touches the slot's range (a fill's or
      // the fallback's), so the fallback may hold no wiring: the counters of what the browser wires stay unchanged.
      const wired = () => [holeCount, eventElementCount, attrElementCount, formCount, useCount, blockCount, regionCount, events.length].join()
      const before = wired()
      out = fallback
      node.children.forEach((child) => visit(child, rawText))
      out = parent
      // ponytail: island slots are plain holes for server HTML. Data, and fallbacks that change, would need the slot in the browser.
      if (stateful && !row && props.length) fail('CL0035', 'in an island, a slot outside a @for passes no data: render the component outside the island to use [name]="…" on <slot>, or place the slot in the @for, as a row template', node.start)
      if (row && !props.length) fail('CL0035', `a slot in an island's @for is a row template: pass it the row, <slot name="${name}" [item]="…">`, node.start)
      if (row) rowSlots.add(name)
      if (stateful && wired() !== before) fail('CL0035', 'in an island, a slot\'s fallback content is rendered once, on the server: it can\'t read state or inputs, or bind events. Keep it to plain content, or show changing content with @if (!$slots.name) { … } beside the slot', node.start)
      out.push({ kind: 'slot', name, props, fallback, ...(row ? { row, index: holeCount++ } : {}) })
      return
    }
    // Tag names are case-insensitive in HTML: <SCRIPT> is a <script>, so the rules below (checked by lowercase name)
    // would not see it. Elements with such rules are written in lowercase.
    const lower = node.tag.toLowerCase()
    if (lower !== node.tag && CASE_CHECKED.has(lower)) fail('CL0040', `write <${lower}> in lowercase (HTML reads <${node.tag}> as <${lower}>, and its rules apply to the lowercase name)`, node.start)
    if (stateful && lower === 'tr' && parentTag === 'table' && viaBlock) fail('CL0041', `in an interactive component, rows a @${viaBlock.kind} renders straight inside <table> lose their place: the browser moves them into a <tbody> of its own. Wrap them in one: <table><tbody>@${viaBlock.kind} (…) { <tr>…</tr> }</tbody></table>`, viaBlock.start)
    const outerSelect = selectModel // restored after this element: a <select>'s binding reaches its options only
    const outerLoop = loopNames // bindOnce() may add to it: restored after this element
    const lets: { name: string; expr: string }[] = [] // this element's values read once: its nodes go in them
    const parentOut = out
    // [(value)] / [(checked)] on a form element: the property, and an event writing it back (copy-on-write).
    const tag = node.tag
    const attrs = node.attrs.flatMap((attr): Exclude<Attr, { kind: 'model' }>[] => {
      if (attr.kind !== 'model') return [attr]
      // #833·8: [(value.trim)], .number, .lazy (Vue's v-model modifiers), compiled into the write-back
      const [name, ...mods] = attr.name.split('.')
      const a = { ...attr, name: name! }
      const bindable = (a.name === 'value' && ['input', 'select', 'textarea'].includes(tag)) || (a.name === 'checked' && tag === 'input')
      if (!bindable) fail('CL0031', `[(${a.name})] on <${tag}>: an element binds two ways only with [(value)] (input, select, textarea) or [(checked)]`, a.start)
      const type = a.name === 'checked' || tag === 'select' ? 'change' : 'input'
      sameRoot(a.expr, a.start)
      // A radio group (#267): [(value)] on each radio binds one value: checked when it equals the radio's value, and
      // picking the radio writes that value (as Vue's v-model on radios).
      // Radios, checkboxes and number fields bind differently: that needs a static type. A bound [type] (text or email,
      // a field component's prop) binds as text.
      // as the browser reads it: the name and value case-insensitive, character references decoded (#1932 review)
      const typeAttr = node.attrs.find((x) => x.kind === 'static' && x.name.toLowerCase() === 'type')
      const inputType = typeAttr?.kind === 'static' && typeof typeAttr.value === 'string' ? (decodeText(typeAttr.value) ?? typeAttr.value).trim().toLowerCase() : 'text'
      // #1932: a file field's value is the browser's (C:\fakepath\name); a script may only clear it
      if (inputType === 'file' && a.name === 'value') fail('CL0031', '[(value)] on <input type="file">: a file field can\'t be bound two ways (its value is a fake path); read its files in (change)="files = $event.target.files", or use clarusjs/forms, which posts them', a.start)
      const path = { kind: 'prop' as const, name: 'data-cl-path', expr: modelPath(a.expr, modelNames), start: a.start }
      if (mods.length) {
        const wrong = mods.find((m) => !['trim', 'number', 'lazy'].includes(m))
        if (wrong) fail('CL0031', `unknown modifier .${wrong} on [(${a.name})]: use .trim, .number or .lazy`, a.start)
        if (a.name !== 'value' || !(tag === 'textarea' || tag === 'input' && !['checkbox', 'radio'].includes(inputType))) fail('CL0031', `.${mods[0]} is for [(value)] on a text field or <textarea>`, a.start)
        let v = mods.includes('trim') ? '$event.target.value.trim()' : '$event.target.value'
        if (mods.includes('number') || inputType === 'number' || inputType === 'range') v = `((__cl_v) => (isNaN(parseFloat(__cl_v)) ? __cl_v : parseFloat(__cl_v)))(${v})`
        const write = writeBack(a.expr, v, a.name, a.start)
        const prop = { kind: 'prop' as const, name: a.name, expr: a.expr, start: a.start }
        // .lazy: written once the field is left (change); otherwise as typed, but not while an input method composes
        if (mods.includes('lazy')) return [prop, { kind: 'event', name: 'change', expr: write, start: a.start }, path]
        return [prop, { kind: 'event', name: 'input', expr: `if (!$event.isComposing) { ${write} }`, start: a.start }, { kind: 'event', name: 'compositionend', expr: write, start: a.start }, path]
      }
      // Checkboxes with a value bound by [(value)] (#241): an array, as Vue's v-model: checked when it includes the
      // value; toggling adds or removes it.
      if (a.name === 'value' && tag === 'input' && inputType === 'checkbox') {
        const own = node.attrs.find((x) => x.name === 'value' && (x.kind === 'static' || x.kind === 'prop'))
        if (!own) return fail('CL0031', "a checkbox bound with [(value)] needs a value (value=\"…\" or [value]): it's what goes into the array; for a boolean, use [(checked)]", a.start)
        const mine = own.kind === 'static' ? staticValue(own.value) : `(${(own as { expr: string }).expr})`
        // #1906: an object value is compared by value (as Vue's looseEqual): props and state are decoded apart, so the
        // same option is another object. Its value attribute is left out (it would read [object Object]).
        if (own.kind === 'prop') (own as { expr: string }).expr = `((__cl_v) => __cl_v !== null && typeof __cl_v == 'object' ? undefined : __cl_v)(${mine})`
        // A missing array (undefined, null) is an empty one.
        const next = `($event.target.checked ? [...((${a.expr}) ?? []), ${mine}] : ((${a.expr}) ?? []).filter((__cl_x) => !${own.kind === 'static' ? `(__cl_x === ${mine})` : `__cl_same(__cl_x, ${mine})`}))`
        return [
          { kind: 'prop', name: 'checked', expr: own.kind === 'static' ? `((${a.expr}) ?? []).includes(${mine})` : `((${a.expr}) ?? []).some((__cl_x) => __cl_same(__cl_x, ${mine}))`, start: a.start },
          { kind: 'event', name: 'change', expr: writeBack(a.expr, next, a.name, a.start), start: a.start },
          path,
        ]
      }
      // A <select>: its value, or (multiple, static or bound) the selected values as an array. Its options render
      // `selected` on the server (see the option case below), so the page shows the choice before any JavaScript.
      if (a.name === 'value' && tag === 'select') {
        return [
          { kind: 'prop', name: a.name, expr: a.expr, start: a.start },
          // A pick is written as the type the bound value (or an array's first item) has (#1909): a number stays a number.
          // ponytail: numbers only, read off the value now (an empty array's picks are text); writing each option's
          // own bound value (as Vue keeps it on the element) is the upgrade.
          { kind: 'event', name: 'change', expr: writeBack(a.expr, `((__cl_n) => $event.target.multiple ? Array.from($event.target.selectedOptions, (__cl_o) => __cl_n(__cl_o.value)) : __cl_n($event.target.value))(((__cl_c) => (__cl_v) => typeof __cl_c == 'number' && __cl_v.trim() && !isNaN(__cl_v) ? +__cl_v : __cl_v)([].concat(${a.expr})[0]))`, a.name, a.start), start: a.start },
          path,
        ]
      }
      // Number and range inputs write numbers (as Vue's v-model): a field that isn't a number (empty) stays a string.
      if (a.name === 'value' && tag === 'input' && (inputType === 'number' || inputType === 'range')) {
        return [
          { kind: 'prop', name: a.name, expr: a.expr, start: a.start },
          { kind: 'event', name: type, expr: writeBack(a.expr, '((__cl_v) => (isNaN(parseFloat(__cl_v)) ? __cl_v : parseFloat(__cl_v)))($event.target.value)', a.name, a.start), start: a.start },
          path,
        ]
      }
      // Text: no write while an input method composes (IME); the composed text is written when it ends.
      if (type === 'input' && !(tag === 'input' && inputType === 'radio')) {
        const write = writeBack(a.expr, `$event.target.${a.name}`, a.name, a.start)
        return [
          { kind: 'prop', name: a.name, expr: a.expr, start: a.start },
          { kind: 'event', name: 'input', expr: `if (!$event.isComposing) { ${write} }`, start: a.start },
          { kind: 'event', name: 'compositionend', expr: write, start: a.start },
          path,
        ]
      }
      if (a.name === 'value' && tag === 'input' && inputType === 'radio') {
        const own = node.attrs.find((x) => x.name === 'value' && (x.kind === 'static' || x.kind === 'prop'))
        if (!own) return fail('CL0031', "a radio bound with [(value)] needs a value (value=\"…\" or [value]): it's what the radio writes when picked", a.start)
        const mine = own.kind === 'static' ? staticValue(own.value) : `(${(own as { expr: string }).expr})`
        return [
          { kind: 'prop', name: 'checked', expr: `(${a.expr}) === ${mine}`, start: a.start },
          { kind: 'event', name: 'change', expr: writeBack(a.expr, mine, a.name, a.start), start: a.start },
          { kind: 'prop', name: 'data-cl-path', expr: modelPath(a.expr, modelNames), start: a.start },
        ]
      }
      const event = { kind: 'event' as const, name: type, expr: writeBack(a.expr, `$event.target.${a.name}`, a.name, a.start), start: a.start }
      // Its path, for the forms engine (clarusjs/forms): see docs/architecture.md §5.
      return [{ kind: 'prop', name: a.name, expr: a.expr, start: a.start }, event, { kind: 'prop', name: 'data-cl-path', expr: modelPath(a.expr, modelNames), start: a.start }]
    })
    // A bound field posts under its path, before JavaScript and without it (#1754): named by it, unless it has a name
    // of its own, or its path is the whole value ("") or comes from a parent (a @model's "@x").
    // Never one that may hold a secret: a GET (a form without method, or a button's formmethod, sent before the island
    // attaches) puts its fields in the URL. A password, a type or autocomplete known only when rendered, a sensitive
    // autocomplete, a spread (a component root's passed attributes among them) may carry one: its author names it.
    const bound = node.attrs.find((a) => a.kind === 'model')
    const own = (name: string) => node.attrs.find((a) => a.kind !== 'model' && a.kind !== 'event' && 'name' in a && a.name.toLowerCase() === name)
    // A static value as the browser reads it (character references decoded); one decodeText can't be sure of counts.
    // A radio isn't named either: outside a form, radios of one name are one group across the page, so two instances
    // of a component would clear each other.
    const read = (a: (typeof node.attrs)[number] | undefined, test: (v: string) => boolean) => {
      if (!a) return false
      const v = a.kind === 'static' ? decodeText(String(a.value)) : undefined
      return v === undefined || test(v.trim().toLowerCase())
    }
    const secret = node.attrs.some((a) => a.kind === 'prop' && a.name === '...') ||
      read(own('type'), (v) => v === 'password' || v === 'radio') ||
      read(own('autocomplete'), (v) => /(^|\s)(current-password|new-password|one-time-code|cc-[\w-]+)(\s|$)/.test(v))
    if (bound && !own('name') && !secret) {
      const p = modelPath(bound.expr, modelNames)
      // A path of plain literal keys is written as it is (a static attribute's text isn't escaped: only word characters,
      // dots and dashes); one with a computed key ($index) or other characters is rendered, escaped, from it.
      const fixed = /^"[\w.-]+"$/.test(p) ? p.slice(1, -1) : undefined
      if (p !== '""' && !p.startsWith('"@')) attrs.unshift(fixed !== undefined ? { kind: 'static', name: 'name', value: fixed, start: bound.start } : { kind: 'prop', name: 'name', expr: p, start: bound.start })
    }
    // A field's value and checked go last: a browser clamps a value to the min/max/step (and type) already set.
    const late = (x: { kind: string; name: string }) => x.kind !== 'event' && (x.name === 'value' || x.name === 'checked')
    attrs.sort((x, y) => Number(late(x)) - Number(late(y)))
    // An <option> of a bound <select>: `selected` when the bound value (or array, for multiple) has its value, or
    // without one its text, as the browser reads it (entities decoded, ASCII white space trimmed and collapsed):
    // written, or with {{ }} in it, rendered (each value as text renders it: null and undefined empty, else String()).
    let children = node.children
    if (tag === 'option' && selectModel !== undefined) {
      // Each value is read once (#1017 review), for `selected` and for what the option renders: an interpolated
      // value="…" joined as an attribute's parts are, a {{ }} in the text by itself.
      const own = attrs.find((x) => x.name === 'value' && (x.kind === 'static' || x.kind === 'prop' || x.kind === 'interp'))
      const kids = node.children
      const parts = kids.map((c) => (c.type === 'text' ? decodeText(c.value) : undefined))
      const plain = kids.every((c, i) => (c.type === 'text' && parts[i] !== undefined) || (c.type === 'expr' && !c.json))
      let mine: string | undefined
      if (own?.kind === 'static') mine = staticValue(own.value)
      else if (own?.kind === 'prop' || own?.kind === 'interp') {
        const joined = own.kind === 'prop' ? own.expr : `[${own.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')`
        for (const e of own.kind === 'prop' ? [own] : own.parts.filter((p) => typeof p !== 'string')) readExpr(e.expr, e.start)
        mine = bindOnce(lets, 'opt', joined)
        attrs[attrs.indexOf(own)] = own.kind === 'prop' ? { ...own, expr: mine } : { ...own, parts: [{ expr: mine, start: own.start }] }
      } else if (plain && kids.every((c) => c.type === 'text')) mine = JSON.stringify(optionText(parts.join('')))
      else if (plain) {
        const names = kids.map((c) => (c.type === 'expr' ? (readExpr(c.expr, c.start), bindOnce(lets, 'opt', c.expr)) : undefined))
        children = kids.map((c, i) => (c.type === 'expr' ? { ...c, expr: names[i]! } : c))
        mine = `[${kids.map((c, i) => (c.type === 'text' ? JSON.stringify(parts[i]) : names[i])).join(', ')}].map((__cl_t) => (__cl_t == null ? '' : String(__cl_t))).join('').replace(/^[ \\t\\n\\f\\r]+|[ \\t\\n\\f\\r]+$/g, '').replace(/[ \\t\\n\\f\\r]+/g, ' ')`
      }
      // An attribute, not the property: the select's own value already picks the option in the browser.
      if (mine !== undefined) {
        const selected = { kind: 'prop' as const, name: 'selected', expr: `((__cl_s, __cl_v) => (Array.isArray(__cl_s) ? __cl_s.map(String).includes(String(__cl_v)) : String(__cl_s) === String(__cl_v)))(${selectModel}, ${mine})`, start: own?.start ?? node.start }
        attributeOnly.add(selected)
        attrs.push(selected)
      }
    }
    if (lets.length) out = []
    // Spread (#405): one per element, never where it could set what loads; and the forms that look like a binding.
    for (const a of node.attrs) {
      if (a.name.startsWith('{')) fail('CL0043', `${a.name} isn't a binding: spread with [...]="${a.name.replace(/^\{\.*|\}$/g, '')}"`, a.start)
      if (a.kind === 'prop' && a.name.includes('.') && a.name !== '...' && !/^(class|style)\./.test(a.name)) fail('CL0009', `[${a.name}]: only class. and style. take a . ([class.name], [style.prop])`, a.start)
    }
    const spreads = node.attrs.filter((a) => a.kind === 'prop' && a.name === '...')
    if (spreads.length > 1) fail('CL0043', 'one [...] per element', spreads[1]!.start, { at: spreads[0]!.start, label: 'the first [...]' })
    if (spreads.length && SPREAD_REFUSED.has(node.tag.toLowerCase())) fail('CL0043', `[...] can't spread onto <${node.tag}>: it could set what the element loads (write its attributes one by one)`, spreads[0]!.start)
    emitStatic(`<${node.tag}`)
    const elementEvents = attrs.filter((a) => a.kind === 'event')
    const dynamic: Extract<IRNode, { kind: 'attr' }>[] = []
    let textareaValue: string | undefined
    let selectValue: string | undefined
    let engine = false
    for (const a of attrs) {
      if (a.kind === 'static' && options.passable?.has(a)) out.push({ kind: 'static', html: a.value === true ? ` ${a.name}` : ` ${a.name}="${base ? baseUrl(base, a.name, a.value) : a.value}"`, unless: a.name })
      else if (a.kind === 'static') emitStatic(a.value === true ? ` ${a.name}` : ` ${a.name}="${base ? baseUrl(base, a.name, a.value) : a.value}"`)
      else if (a.kind === 'event') {
        if (!stateful) fail('CL0028', 'event bindings need a <script> with state; this component is static', a.start)
        const { type, mods } = splitEvent(a.name)
        const wrong = modifierError(type, mods)
        if (wrong) fail('CL0058', wrong, a.start)
        // A custom element dispatches its own events, (document:keydown) among them; components don't come here.
        const target = node.tag.includes('-') ? null : targetWarning(type, node.tag)
        if (target) warnings.push(new ClarusError(target, file, source, a.start, 'CL0058'))
        checkHandler(a.expr, file, source, a.start, signals)
        const found = source.indexOf(a.ts ?? a.expr, a.start)
        const exprStart = found === -1 ? a.start : found // a generated handler ([(value)]): at the binding
        if (inputNames.size) for (const w of writesTo(a.expr, inputNames)) readOnly(w.name, exprStart + w.start)
        if (found !== -1) for (const w of writesTo(a.expr, ownRowNames(a.expr))) rowWrite(w.name, exprStart + w.start)
        // A generated handler ([(value)]) writes a copy already: only handlers as written are checked.
        if (found !== -1) for (const m of mutationsOf(a.expr, stateNames, undefined, writable)) warnings.push(new ClarusError(m.message, file, source, exprStart + m.start, m.code))
        if (found !== -1) rowMutations(a.expr, exprStart)
      } else if (a.kind === 'prop' && a.name === '...') {
        readExpr(a.expr, a.start)
        const reactive = stateful && !head && (referencesNames(a.expr, scriptScope) || referencesNames(a.expr, loopNames))
        // Written attributes win over the spread's (class and style merge, in the fold): their names, lowercase.
        // Not a passable static (#830 P3): the passed value renders in its place.
        const skip = [...new Set(attrs.filter((x) => x !== a && x.kind !== 'event' && !(x.kind === 'static' && !!options.passable?.has(x) && a.kind === 'prop' && a.expr === '__cl_attrs')).map((x) => x.name.toLowerCase()))]
        const at = new ClarusError('', file, source, a.start)
        const node_ = { kind: 'attr' as const, name: '...', value: { expr: a.expr }, reactive, index: -1, tag: node.tag, skip, ...(a.expr === '__cl_attrs' ? {} : { where: `${file}:${at.line}:${at.column}` }), ...(base ? { base } : {}) }
        // A textarea's value is its content (#1910): the spread's value, when it has one, or the text written in it
        if (node.tag === 'textarea' && textareaValue === undefined && a.expr !== '__cl_attrs') {
          const written = node.children.every((c) => c.type === 'text') ? decodeText(node.children.map((c) => (c as { value: string }).value).join('')) : undefined
          if (written !== undefined || !node.children.length) textareaValue = `((__cl_s) => __cl_s?.value ?? ${JSON.stringify(written ?? '')})(${a.expr})`
        }
        if (reactive) dynamic.push(node_)
        out.push(node_)
      } else if (a.kind === 'prop' && a.name === 'use') {
        // [use]="behaviour" (#464): the browser calls it with this element; what it returns, when the element goes.
        if (!stateful) fail('CL0028', '[use] needs a <script> (an island): behaviours run in the browser', a.start)
        readExpr(a.expr, a.start)
        const index = useCount++
        emitStatic(` data-cl-u="${index}"`)
        out.push({ kind: 'use', expr: a.expr, index })
      } else if (a.kind === 'prop' && a.name === 'engine') {
        // [engine]="f": this element's form (and its fields) belong to the forms engine f (clarusjs/forms).
        if (!stateful) fail('CL0028', '[engine] needs a <script> (an island): the forms engine runs in the browser', a.start)
        readExpr(a.expr, a.start)
        const index = formCount++
        emitStatic(` data-cl-form="${index}"`)
        out.push({ kind: 'connect', expr: a.expr, index })
        engine = true
      } else {
        if (/^on/i.test(a.name)) fail('CL0044', `use (${a.name.slice(2).toLowerCase()}) for events, not an ${a.name} attribute`, a.start)
        // srcdoc is a whole HTML document: binding data into it is HTML injection, so it stays static.
        if (a.name.toLowerCase() === 'srcdoc') fail('CL0044', 'srcdoc cannot be bound; write it as a static attribute', a.start)
        // These would be junk attributes (innerhtml="…"), not the element's content (#831).
        if (/^(inner|outer)html$|^(textcontent|innertext)$/i.test(a.name)) fail('CL0044', `[${a.name}] would set an attribute, not the element's content: write the text as its content, {{ value }} (escaped), or for HTML built on the server, {{ h(…) }} from clarusjs/views`, a.start)
        const loads = loadingUrl(node.tag, a.name, node.attrs)
        // #800: a page of this site, its path written here and only values after it, each URL-encoded: they can't
        // change the origin or the scheme (src="/stores/{{ slug }}?preview={{ mode }}"). The path starts with a written
        // path character after its /: a value there, if empty, could leave //host with what follows, and so could a tab or
        // line break (the browser strips them) or an entity (&#47;, decoded), so only plain URL path characters count.
        const framed = !!loads && /^i?frame$/i.test(node.tag) && a.name.toLowerCase() === 'src' && a.kind === 'interp' && typeof a.parts[0] === 'string' && /^\/[\w.~%!$'()*+,;=:@-]/.test(a.parts[0])
        if (loads && !framed && !(a.kind === 'prop' && a.asset)) fail('CL0044', `${a.name} on <${node.tag}> ${loads}, so it can't come from data: write it as a static attribute${/^i?frame$/i.test(node.tag) && a.name.toLowerCase() === 'src' ? ', or as a path of this site with values after it: src="/path/{{ value }}" (each value is URL-encoded)' : ''}`, a.start)
        const exprs = a.kind === 'prop' ? [{ expr: a.expr, start: a.start }] : a.parts.filter((p) => typeof p !== 'string')
        for (const e of exprs) readExpr(e.expr, e.start)
        const prop = a.kind === 'prop' && !attributeOnly.has(a) ? propertyOf(node.tag, a.name) : undefined
        if (prop?.only && !stateful) warnings.push(new ClarusError(`[${a.name}] is a property with no attribute: only the browser sets it, so it needs a <script> with state (an island)`, file, source, a.start, 'CL0028'))
        // In an island a property is set once at least, even from a value that never changes.
        const reactive = stateful && !head && (!!prop || exprs.some((e) => referencesNames(e.expr, scriptScope) || referencesNames(e.expr, loopNames)))
        const written = a.kind === 'prop' ? { expr: rowReadsFor(a.expr) } : { parts: a.parts.map((p) => (typeof p === 'string' ? p : { expr: framed ? `encodeURIComponent((${rowReadsFor(p.expr)}) ?? '')` : rowReadsFor(p.expr) })) }
        // Under a base, a URL attribute carries it (the emitters pass its value through baseUrl(): the base once, for a
        // root-relative URL); the value keeps the shape it has without one.
        // A textarea's value is its text; a select's is the option marked `selected` (#831): neither has a value attribute.
        const content = (node.tag === 'textarea' || node.tag === 'select') && a.name === 'value'
        // Mapped (#884) when the author wrote an expression in it: not the class and style the compiler adds (__cl_ names).
        const authored = exprs.some((e) => !/^\(*__cl_/.test(e.expr.trim()))
        const node_ = { kind: 'attr' as const, name: a.name, value: written, reactive, index: -1, tag: node.tag, ...(authored ? { at: a.start } : {}), ...(content ? { content: true as const } : {}), ...(base && isBaseAttr(a.name) ? { base } : {}), ...(prop ? { prop: { name: prop.name, ...(prop.only ? { only: true as const } : {}), ...(prop.custom ? { custom: true as const } : {}) } } : {}), ...(a.kind === 'prop' && a.own ? { own: a.own } : {}) }
        const joined = a.kind === 'prop' ? a.expr : `[${a.parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : `(${p.expr})`)).join(', ')}].join('')`
        if (content && node.tag === 'textarea') textareaValue = joined
        else if (content) selectValue = joined
        if (reactive) dynamic.push(node_)
        out.push(node_)
      }
    }
    // One marker per element for its reactive attributes, one for its events.
    if (dynamic.length) {
      const index = attrElementCount++
      for (const d of dynamic) d.index = index
      emitStatic(` data-cl-a="${index}"`)
    }
    if (elementEvents.length) {
      const index = eventElementCount++
      emitStatic(` data-cl-e="${index}"`)
      for (const a of elementEvents) {
        const { type, mods } = splitEvent(a.name)
        events.push({ index, type, handler: a.kind === 'event' ? handlerStatements(rowHandler(a.expr)) : '', scope: scopeKey, ...(mods.length ? { mods } : {}), at: a.start })
      }
    }
    emitStatic('>')
    // A textarea's value is its text: written in place of its children.
    if (textareaValue !== undefined) {
      // The HTML parser drops one line break right after <textarea>: write one, so a value starting with one keeps it.
      emitStatic('\n')
      out.push({ kind: 'hole', expr: textareaValue, reactive: false, index: -1 })
      emitStatic('</textarea>')
      return
    }
    const iconBody = iconBodies.get(node)
    if (iconBody !== undefined) emitStatic(iconBody)
    const outer = engineScope
    if (engine) engineScope = { root: null }
    // A select's value is read once, where the select is (#1017 review): inside, a @for item may have its name.
    const selectLets: { name: string; expr: string }[] = []
    selectModel = tag === 'select' ? (selectValue === undefined ? undefined : bindOnce(selectLets, 'sel', selectValue)) : tag === 'optgroup' || tag === 'option' ? selectModel : undefined
    const beforeContent = out
    if (selectLets.length) out = []
    // #1570: a data-cl-persist element's content, and the data-cl-swap region's, make ids in their own space.
    const spaceAttr = node.attrs.find((a) => a.name.toLowerCase() === 'data-cl-persist') ?? node.attrs.find((a) => a.name.toLowerCase() === 'data-cl-swap')
    const space = !spaceAttr ? undefined : spaceAttr.name.toLowerCase() === 'data-cl-swap' ? null : attrKey(spaceAttr)
    const beforeSpace = out
    if (space !== undefined) out = []
    const keeps = KEEP_WHITESPACE.has(node.tag)
    if (keeps) keep++
    const outerTag = parentTag
    const outerBlock = viaBlock
    const outerSvg = inSvg
    // In <svg>, a <title> is SVG's, not raw text; its content, and a <desc>'s and <foreignObject>'s, is HTML again.
    const raw = RAW_TEXT.has(node.tag) && !(inSvg && node.tag === 'title')
    inSvg = lower === 'svg' || (inSvg && !['title', 'desc', 'foreignobject'].includes(lower))
    parentTag = lower
    viaBlock = undefined
    const outerHead = head
    if (stateful && node.tag === 'cl-head') head = true
    if (island && lower === 'cl-head') {
      const kind = blocks.at(-1)
      // The server moves it into <head>; the browser renders the block again where the block is, in the body
      if (kind) warnings.push(new ClarusError(`<cl-head> inside an island's @${kind}: the server puts its tags in <head>, but when the browser renders the @${kind} again they land in the body; move it out of the @${kind} (an island's <cl-head> renders once, as the server renders it)`, file, source, node.start, 'CL0046'))
    }
    // The HTML parser drops one line break right after <pre> or <listing> (#1912), as after <textarea>: before content
    // that starts with a {{ }}, one is written, so a value starting with a line break keeps it. Written text keeps what
    // the browser makes of it.
    if ((lower === 'pre' || lower === 'listing') && children[0]?.type === 'expr') emitStatic('\n')
    children.forEach((child) => visit(child, raw ? node.tag : rawText))
    head = outerHead
    parentTag = outerTag
    viaBlock = outerBlock
    inSvg = outerSvg
    if (keeps) keep--
    engineScope = outer
    selectModel = outerSelect
    loopNames = outerLoop
    if (space !== undefined) {
      const inner = out
      out = beforeSpace
      out.push({ kind: 'ids', key: space, nodes: inner })
    }
    const wrap = (inner: IRNode[], over: { name: string; expr: string }[]) => over.reduceRight((nodes, l): IRNode[] => [{ kind: 'let', name: l.name, expr: l.expr, nodes }], inner)
    if (selectLets.length) {
      const inner = out
      out = beforeContent
      out.push(...wrap(inner, selectLets))
    }
    if (!VOID.has(node.tag)) emitStatic(`</${node.tag}>`)
    if (lets.length) {
      const inner = out
      out = parentOut
      out.push(...wrap(inner, lets))
    }
  }

  parsed.nodes.forEach((n) => visit(n))
  return {
    file,
    name: file.split('/').pop()!.replace(/\.tscl$/, ''),
    inputs: parsed.inputs,
    ...(parsed.props ? { props: parsed.props } : {}),
    ...(rowSlots.size ? { rowSlots: [...rowSlots] } : {}),
    ...(parsed.extends ? { extends: Object.keys(extendedAttrs(parsed.extends.tag)) } : parsed.attrs?.tag ? { extends: Object.keys(extendedAttrs(parsed.attrs.tag)) } : {}),
    ...(parsed.attrs ? { passAll: true } : {}),
    ...(parsed.attrs ? { attrs: parsed.attrs.name } : {}),
    ...(options.passedBound ? { passedBound: options.passedBound } : {}),
    imports: parsed.imports,
    script: parsed.script ? split.body : undefined,
    ...(parsed.script ? { scriptStart: parsed.script.start } : {}),
    ...(parsed.comments ? { comments: parsed.comments } : {}),
    scriptImports: split.imports.map((imp) => imp.text),
    // effect() without an import (like state() and derived()): the client imports it, the server makes it a no-op
    ...(parsed.script && usesRuntime(split.body, split.imports.map((imp) => imp.text), 'effect') ? { effect: true as const } : {}),
    ...(server ? { server } : {}),
    dataImports: parsed.dataImports,
    signals,
    stateful,
    nodes,
    events,
    sends: parsed.events.length > 0 || parsed.emitStart !== undefined,
    sendNames: parsed.events.map((e) => e.name),
    contexts: parsed.contexts,
    provides,
    ...(slotsMagic && (readsSlots || templateReadsSlots(nodes) || events.some((e) => /\$slots\b/.test(e.handler)) || /\$slots\b/.test(parsed.script?.code ?? '')) ? { slots: [...new Set(walkSlots(nodes))] } : {}),
    warnings,
  }
}

/** The first handler or binding in these nodes (an island wires those in the browser): its spelling and place. */
function wiredIn(nodes: TemplateNode[]): { what: string; start: number } | undefined {
  for (const n of nodes) {
    if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'event') return { what: `(${a.name})`, start: a.start }
        if (a.kind === 'model') return { what: `[(${a.name})]`, start: a.start }
        if (a.kind === 'prop' && (a.name === 'use' || a.name === 'engine')) return { what: `[${a.name}]`, start: a.start }
      }
    }
    const inner = n.type === 'element' || n.type === 'fill' ? [n.children]
      : n.type === 'if' ? n.branches.map((b) => b.children)
      : n.type === 'for' ? [n.children, n.empty ?? []]
      : n.type === 'await' ? [n.pending, n.then?.children ?? [], n.catch?.children ?? []]
      : []
    for (const list of inner) { const found = wiredIn(list); if (found) return found }
  }
}

/** What a fill receives, as a function parameter ({ item }, props): checked to be one, located. */
function slotParamsCheck(params: string, file: string, source: string, at: number): void {
  const bad = () => { throw new ClarusError('a fill names what its slot passes like a function parameter: @slot(\'row\', { item }) or @slot(\'row\', props)', file, source, at, 'CL0034') }
  try {
    const node = parseExpressionAt(`(${params}) => 0`, 0, { ecmaVersion: 'latest' }) as unknown as { type: string; params?: unknown[]; end: number }
    if (node.type !== 'ArrowFunctionExpression' || node.params?.length !== 1 || node.end !== params.length + 7) bad()
  } catch (err) {
    if (err instanceof ClarusError) throw err
    bad()
  }
}

/** A two-way binding's path: its root name and its segments (`.key`, `[index]`), or null when it isn't a path. */
function pathSegments(path: string): { root: string; segments: ({ key: string } | { index: string })[] } | null {
  const root = /^[A-Za-z_$][\w$]*/.exec(path)?.[0]
  if (!root) return null
  const segments: ({ key: string } | { index: string })[] = []
  for (let rest = path.slice(root.length); rest; ) {
    const key = /^\.([A-Za-z_$][\w$]*)/.exec(rest)
    if (key) { segments.push({ key: key[1]! }); rest = rest.slice(key[0].length); continue }
    if (rest[0] !== '[') return null
    let depth = 0
    let close = 0
    for (; close < rest.length; close++) {
      if (rest[close] === '[') depth++
      else if (rest[close] === ']' && --depth === 0) break
    }
    const index = rest.slice(1, close).trim()
    if (close >= rest.length || !index) return null
    segments.push({ index })
    rest = rest.slice(close + 1)
  }
  return { root, segments }
}

/**
 * The forms engine's path for a two-way binding, as a JS expression: the path without its root name, dotted, with
 * computed indexes evaluated: `order.lines[$index].item` → `"lines." + ($index) + ".item"`, `value` → `""`.
 */
function modelPath(path: string, models: Set<string> = new Set()): string {
  const parsed = pathSegments(path)
  const parts = (parsed?.segments ?? []).map((seg) => {
    if ('key' in seg) return JSON.stringify(seg.key)
    // A literal key is its value ('email', "\u0065mail", 2); anything else is computed where it's rendered.
    let literal: unknown
    try {
      const node = parseExpressionAt(seg.index, 0, { ecmaVersion: 'latest' }) as unknown as { type: string; value?: unknown; end: number }
      if (node.type === 'Literal' && node.end === seg.index.length && (typeof node.value === 'string' || typeof node.value === 'number')) literal = node.value
    } catch {}
    return literal !== undefined ? JSON.stringify(String(literal)) : `(${seg.index})`
  })
  // Bound to one of this component's own @model inputs: its path comes from the parent ('@name', resolved by the
  // engine through the island's data-cl-path-name).
  if (parsed && models.has(parsed.root)) parts.unshift(JSON.stringify(`@${parsed.root}`))
  if (!parts.length) return '""'
  return parts.map((p, i) => (i ? `"." + ${p}` : p)).join(' + ')
}

// #248: URLs that load a page, plugin, stylesheet or base URL into this page. A value from data there (even
// https) could embed anyone's page or restyle the site, so these are static only, like srcdoc. Links and images
// keep the URL check (runtime/attrs.ts). (<script> in markup is `inline`, which takes static attributes only.)
const LOADS: Record<string, Record<string, string>> = {
  iframe: { src: 'loads a page into this one', sandbox: 'sets what the iframe may do', allow: 'sets what the iframe may do', referrerpolicy: 'sets what the iframe sends' },
  frame: { src: 'loads a page into this one' },
  embed: { src: 'loads a plugin or page into this one' },
  object: { data: 'loads a plugin or page into this one', codebase: 'sets where a plugin loads from' },
  base: { href: 'sets where every relative URL on the page points' },
}
// <link> rels that load nothing: their href may come from data (a canonical URL from the page's path).
const SAFE_RELS = new Set(['canonical', 'alternate', 'prev', 'next', 'author', 'license', 'help', 'search', 'me', 'bookmark', 'external', 'nofollow', 'noopener', 'noreferrer', 'tag', 'privacy-policy', 'terms-of-service'])

/** Why binding `attr` on `<tag>` is refused (it loads something into the page), or undefined. */
function loadingUrl(tag: string, attr: string, attrs: Attr[]): string | undefined {
  const t = tag.toLowerCase()
  const name = attr.toLowerCase()
  if (t === 'link' && name === 'href') {
    // Exactly one rel, and static: a second one (bound, or later in the tag) could say what really loads.
    const relAttrs = attrs.filter((x) => x.name.toLowerCase() === 'rel')
    const rel = relAttrs.length === 1 ? relAttrs[0] : undefined
    const rels = rel?.kind === 'static' && typeof rel.value === 'string' ? rel.value.toLowerCase().split(/\s+/).filter(Boolean) : []
    return rels.length && rels.every((r) => SAFE_RELS.has(r)) ? undefined : 'can load a stylesheet, icon or script (only rel="canonical", "alternate" and other rels that load nothing take an href from data)'
  }
  // <meta http-equiv> is a page directive (refresh sends the visitor elsewhere): its content is written as is.
  if (t === 'meta' && name === 'content' && attrs.some((x) => x.name.toLowerCase() === 'http-equiv')) return 'is a page directive (a refresh can send the visitor to another site)'
  return LOADS[t]?.[name]
}

// An option's text as the browser reads it: ASCII white space trimmed and collapsed (not &nbsp;).
const optionText = (text: string) => text.replace(/^[ \t\n\f\r]+|[ \t\n\f\r]+$/g, '').replace(/[ \t\n\f\r]+/g, ' ')
const CP1252 = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ'
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }
/**
 * Written text with its character references decoded, or undefined when it has one this can't be sure of.
 * ponytail: numeric references and the six common names only; another name (&copy;), or one without its `;`, gives
 * no match. The full table (2,000+ names) would cost the package more than it is worth here.
 */
function decodeText(text: string): string | undefined {
  let sure = true
  const out = text.replace(/&(?:#(\d+)|#[xX]([\da-fA-F]+)|([a-zA-Z][a-zA-Z\d]*));?|&[#a-zA-Z]/g, (ref, dec?: string, hex?: string, name?: string) => {
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : undefined
    if (code !== undefined && ref.endsWith(';')) {
      // As HTML decodes them: 0x80-0x9F through Windows-1252; 0, a surrogate or past U+10FFFF is U+FFFD.
      if (code >= 0x80 && code <= 0x9f) return CP1252[code - 0x80]!
      return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '\ufffd' : String.fromCodePoint(code)
    }
    if (name && ref.endsWith(';') && name in NAMED) return NAMED[name]!
    sure = false
    return ref
  })
  return sure ? out : undefined
}

/** A static value="…" as an expression, as the browser reads it (#1905): its character references decoded. */
const staticValue = (v: string | true) => JSON.stringify(v === true ? '' : decodeText(v) ?? v)

/** Every node, nested ones included (a local walk: html-expr.ts builds on this module). */
function everyNode(nodes: IRNode[]): IRNode[] {
  return nodes.flatMap((n) => [n, ...everyNode(
    n.kind === 'if' ? n.branches.flatMap((b) => b.nodes)
      : n.kind === 'await' ? [...n.pending, ...(n.then?.nodes ?? []), ...(n.catch?.nodes ?? [])]
      : n.kind === 'for' ? [...n.nodes, ...(n.empty ?? [])]
      : n.kind === 'component' ? [...n.children, ...n.fills.flatMap((f) => f.nodes)]
      : n.kind === 'slot' ? n.fallback
      : n.kind === 'let' || n.kind === 'ids' ? n.nodes
      : [])])
}

/** The names of the component's own slots, in template order. */
function walkSlots(nodes: IRNode[]): string[] {
  return everyNode(nodes).flatMap((n) => (n.kind === 'slot' ? [n.name] : []))
}

/** Does an expression in the template read $slots? */
function templateReadsSlots(nodes: IRNode[]): boolean {
  const SLOTS = new Set(['$slots'])
  const exprs = everyNode(nodes).flatMap((n): string[] => {
    if (n.kind === 'hole' || n.kind === 'connect' || n.kind === 'use' || n.kind === 'let' || n.kind === 'await') return [n.expr]
    if (n.kind === 'attr') return 'expr' in n.value ? [n.value.expr] : n.value.parts.flatMap((p) => (typeof p === 'string' ? [] : [p.expr]))
    if (n.kind === 'component') return [...n.props.map((p) => p.expr), ...(n.marks ?? []).map((m) => m.expr)]
    if (n.kind === 'for') return [n.list]
    if (n.kind === 'slot') return n.props.map((p) => p.expr)
    return []
  })
  return exprs.some((e) => e.includes('$slots') && referencesNames(e, SLOTS))
}
