// .tscl source → syntax tree. Pure: no file system, no JS parsing (expressions are kept as raw strings).
import { parse as acornParse, parseExpressionAt } from 'acorn'
import type { Code } from './codes.ts'
import { ClarusError } from './errors.ts'
import { stripTypes, StripError } from './strip-types.ts'
import { factories } from './factories.ts'
import { STYLE_HEAD, styleAttrs, styleCss } from './style-check.ts'

/**
 * An attribute in the syntax tree: static, an event `(x)`, a prop `[x]`, a two-way binding `[(x)]`, or a value with
 * `{{ }}` holes. `start`: its offset in the source.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export type Attr =
  | { kind: 'static'; name: string; value: string | true; start: number }
  | { kind: 'event'; name: string; expr: string; start: number; /** The handler as written, when it has TypeScript in it: `expr` is it as JavaScript (#776). */ ts?: string } // (click)="..."
  | { kind: 'prop'; name: string; expr: string; start: number; own?: [string, string][]; /** @internal The compiler's: a preload's relative href, imported (#1023) */ asset?: true } // [start]="..."
  | { kind: 'model'; name: string; expr: string; start: number } // [(value)]="form.name": two-way binding
  | { kind: 'interp'; name: string; parts: (string | { expr: string; start: number })[]; start: number } // a="x {{ y }}"
/** An @await's lists of children: pending, then @then's and @catch's (those it has). */
export const awaitLists = (n: Extract<TemplateNode, { type: 'await' }>): TemplateNode[][] => [n.pending, ...(n.then ? [n.then.children] : []), ...(n.catch ? [n.catch.children] : [])]

/** An @await's @then or @catch: the name it binds, and its content. */
export type AwaitBranch = { name: string; nameStart: number; children: TemplateNode[] }

/**
 * `@transition (name, options) { … }` around an @if, a @for or an @await: its argument expressions as written (null: none).
 * @stability stable
 * @see https://clarusjs.com/guide/animations#transition
 */
export type Transition = { name: string | null; nameStart: number; options: string | null; optionsStart: number; start: number }

/**
 * A node of a template's syntax tree: an element, text, a `{{ }}` hole, an `@if`, an `@for`, a slot fill…
 * Grows additively in 1.x: a minor may add a node `type` or an optional field, never change an existing one. Give a
 * walk over nodes a way past a `type` it doesn't know (keep its source as written), not an exhaustive `never` check.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export type TemplateNode =
  | { type: 'element'; tag: string; attrs: Attr[]; children: TemplateNode[]; start: number; end?: number } // end: after its closing tag (one that has one)
  | { type: 'text'; value: string; start: number }
  | { type: 'expr'; expr: string; start: number; json?: true } // {{ expr }}; json: written as JSON (JSON-LD)
  | { type: 'raw'; value: string; start: number } // content of a `verbatim` element, shown as text
  | {
      type: 'if'
      branches: { cond: string | null; condStart: number; children: TemplateNode[] }[]
      start: number
      /** `@transition (name, options) { @if … }` around it: the argument expressions as written (null: none). */
      transition?: Transition
      placeholder?: { start: number; children: TemplateNode[] }
    }
  // @await (promise) { pending } @then (value) { … } @catch (error) { … } (#430)
  | { type: 'await'; expr: string; exprStart: number; pending: TemplateNode[]; then: AwaitBranch | null; catch: AwaitBranch | null; start: number; transition?: Transition }
  // @slot('name') { … } inside a component tag; @slot('name', { item }) { … } names what the slot passes (#455).
  | { type: 'fill'; name: string; params?: string; paramsStart?: number; children: TemplateNode[]; start: number }
  | { type: 'for'; item: string; list: string; track: string | null; headStart: number; itemStart: number; listStart: number; trackStart: number; aliases: ForAlias[]; children: TemplateNode[]; empty: TemplateNode[] | null; start: number; transition?: Transition }
// model: declared with @model, the one kind of input a component may write (two-way binding, [(name)] at the use site).
/**
 * A component's script. `code` is JavaScript; with `lang="ts"` it's the TypeScript with its types turned to spaces
 * (every position the same), `ts` is the TypeScript as written and `typeImports` its type-only imports (type checking
 * reads those).
 */
export type Script = { code: string; start: number; ts?: string; typeImports?: { text: string; start: number }[]; typeDecls?: { text: string; start: number }[]; /** defProps()/defModel()/defEvents() statements: what they declare is in inputs and events. */ factories?: [number, number][]; /** The names those statements' arguments use (for linters: they're spaces in `code`). */ /** Each factory call's name and where it is (script positions), and its type argument list's span. */ factoryCalls?: { name: string; start: number; typeArgs?: [number, number] }[]; factoryRefs?: string[]; /** Calls by a factory's old name, props() and so on (#944): deprecated. */ oldFactories?: { name: string; start: number }[]; /** Where `export` starts on a type that stays in the script (type checking drops the keyword). */ stayingExports?: number[] }
/**
 * An `@input` (or `@model`) declaration: its name, type text, default, and offsets.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export type InputDecl = { name: string; type: string; default?: string; start: number; nameStart: number; typeStart: number; defaultStart?: number; model?: true; /** The `/** … *\/` right before it, as written: what editors show for it. */ doc?: string; /** A context read with a typed key: the key's expression (defContext(tabsKey)). */ key?: string; /** defProps<{ a?: T }>() without a default: optional all the same. */ optional?: true; /** Destructured, const { name } = defProps<T>(): where the pattern names it. */ bindingStart?: number; /** A factory default as written, TypeScript (`default` is it stripped, for the compiler). */ defaultTs?: string; /** defModel(() => d, { get, set }) (#833·8): the options object, stripped; as written; where it is. */ options?: string; optionsTs?: string; optionsStart?: number }
// @import type { A, B } from '…': types for @input declarations (erased from compiled output, used by type checking).
export type TypeImport = { clause: string; from: string; start: number; clauseStart: number }
// @import { a, b } from '…' or @import data from './x.json': values a template uses. Server-only in components
// without a script; bundled for the browser in islands.
export type DataImport = { clause: string; from: string; start: number; clauseStart: number }
/**
 * A component `@import`: the name it's used by in the template, and where it comes from.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export type ImportDecl = { name: string; from: string; start: number; /** `?lazy` (#1315) */ lazy?: 'load' | 'idle' }
// An @if's branches, and its @placeholder (#1315) as one more: for walks over what a template holds.
/** @internal */
export const ifBranches = (n: Extract<TemplateNode, { type: 'if' }>): { cond: string | null; children: TemplateNode[] }[] =>
  n.placeholder ? [...n.branches, { cond: null, children: n.placeholder.children }] : n.branches
/**
 * An `@event` declaration (#442): the event's name and the type of the value it sends, with their offsets.
 * @stability stable
 * @see https://clarusjs.com/guide/events#from-a-child-island-to-its-parent
 */
export type EventDecl = { name: string; type: string; start: number; nameStart: number; typeStart: number; /** The `/** … *\/` right before it (defEvents<T>() members). */ doc?: string }
// @type Name = … and @interface Name { … }: types for the file's @input props. Local: other files see them only
// through the component's props; types to share go in a .ts file. Erased from compiled output, used by type checking.
// `type`: what follows the name (and its type parameters): the aliased type, or the interface's `extends … { … }`.
export type TypeDecl = { kind: 'type' | 'interface'; name: string; params?: string; type: string; start: number; nameStart: number; typeStart: number; /** The `/** … *\/` right before it, as written. */ doc?: string }
/**
 * A `.tscl` file's syntax tree, as `parse()` gives it: inputs, imports, the script, styles and template nodes.
 * Grows additively in 1.x, as `TemplateNode` does: new optional fields in a minor, never a change to an existing one.
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export type ParsedFile = {
  /** @internal Where each template `{{-- --}}` comment is ([start, end) in the source): blanked in a source map's copy of it. */
  comments?: [number, number][]
  inputs: InputDecl[]
  /** `@event change: string` (#442): what the component sends its parent, and its value's type ('void' when none). */
  events: EventDecl[]
  /** `@context tabs: Type` (#465): values a component around this one provides; same shape as an @input. */
  contexts: InputDecl[]
  imports: ImportDecl[]
  typeImports: TypeImport[]
  types: TypeDecl[]
  dataImports: DataImport[]
  script?: Script // start = offset of the first char inside <script>
  /** <script server> (#430): runs at render on the server only. `tag` = offset of `<script`. */
  /** end: where its </script> ends, so a browser module's source map leaves the block out (#884). */
  serverScript?: Script & { tag: number; end: number }
  /** defProps<T>() in the script: the variable it's read through (props.name), and the props it holds. */
  props?: { name: string; keys: string[]; nameStart: number }
  /** const emit = defEvents<T>() in the script: where it names emit. */
  emitStart?: number
  // Top-level <style> blocks: `scoped` ones are scoped to the component; `global` and `plain` (no attribute) aren't.
  // `tag`: where the <style> tag starts.
  styles: { css: string; mode: 'scoped' | 'global' | 'plain'; start: number; tag: number }[]
  cssImports: { from: string; start: number }[] // @import './x.css': stylesheets the component needs
  /** Things that parse but likely aren't meant (an attribute a <style> ignores): compile() gives them as warnings. */
  warnings?: { text: string; start: number; code?: string }[]
  /** `@layout none` (#456): the page renders without its folder and config layouts. `layoutStart`: where it is. */
  layout?: 'none'
  layoutStart?: number
  /** `@extends button`: the native element this component stands for; it takes all of that element's attributes. */
  extends?: { tag: string; start: number }
  /** `const attrs = defAttrs<'tag'>()` (#825 P5): the variable the passed attributes are, placed by `[...]`; `tag` decides which names pass. */
  attrs?: { name: string; nameStart: number; start: number; tag?: string; tagStart?: number; type?: string; typeStart?: number }
  nodes: TemplateNode[]
}

/** `let name = $index` in a @for header: another name for a row's implicit value, for a nested loop to reach. */
export type ForAlias = { name: string; of: string; start: number }
/** The names a @for row has besides its item: $index, $count, $first, $last, $even, $odd. */
export const FOR_IMPLICIT = ['$index', '$count', '$first', '$last', '$even', '$odd']
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const DATA_IMPORT_RE = /^@import\s+(\{[^}]*\})\s+from\s+(['"])(.+?)\2\s*$/d
const IMPORT_TYPE_RE = /^@import\s+type\s+(\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*)\s+from\s+(['"])(.+?)\2\s*$/d
const IMPORT_RE = /^@import\s+([A-Za-z_$][\w-]*)\s+from\s+(['"])(.+?)\2\s*$/
const CSS_IMPORT_RE = /^@import\s+(['"])(.+?)\1\s*$/

/** The local names an `@import type` clause brings in: `{ A, B as C }` → A, C; `* as M` → M; `D` → D. */
const typeNames = (clause: string) =>
  clause.startsWith('{') ? clause.slice(1, -1).split(',').map((p) => p.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()!.trim()).filter(Boolean) : [clause.trim().replace(/^\*\s+as\s+/, '')]

/**
 * A template's top-level nodes that render: no whitespace or comments, no <cl-head>, <script> or <style>. What one-root, @extends,
 * fragment roots and check all look at.
 * @internal
 */
export function rootNodes(nodes: TemplateNode[]): TemplateNode[] {
  // HTML comments render, but aren't a root: a text node of only comments and whitespace doesn't count.
  return nodes.filter((n) => !(n.type === 'text' && !n.value.replace(/<!--[\s\S]*?-->/g, '').trim()) && !(n.type === 'element' && ['cl-head', 'script', 'style'].includes(n.tag)))
}

/**
 * Whether a component's root is (or may be) a <fragment>: one at the top, or in a branch of a top-level @if. It
 * renders no single element, so a parent's attributes and events have nowhere to land.
 * @internal
 */
export function fragmentRoot(nodes: TemplateNode[]): boolean {
  const top = rootNodes(nodes)
  const frag = (list: TemplateNode[]) => list.length === 1 && list[0]!.type === 'element' && list[0]!.tag === 'fragment'
  return frag(top) || (top.length === 1 && top[0]!.type === 'if' && top[0]!.branches.some((b) => frag(rootNodes(b.children))))
}

/** Where text can stop being plain: a tag or comment (<), a hole ({), a directive (@), a block's end (}), a doc comment (/). */
const PLAIN = /[<{@}/]/g
// Matched where they stand (sticky), not on a copy of the rest of the source.
const SPACE = /\s*/y
const ATTR_NAME = /[^\s=/>"']+/y
const TAG_NAME = /[\w-]+/y
/** What `re` (sticky) matches at `pos` in `text`, or undefined. */
function matchAt(re: RegExp, text: string, pos: number): string | undefined {
  re.lastIndex = pos
  return re.exec(text)?.[0]
}

/**
 * Parse a `.tscl` file into its syntax tree, without compiling it: for tools (an editor, a linter, a docs
 * generator). Throws a located `ClarusError` for a syntax error.
 * @example
 * ```ts
 * import { parse } from 'clarusjs/compiler'
 * const { inputs, imports } = parse(source, 'src/components/card.tscl')
 * console.log(inputs.map((i) => `${i.name}: ${i.type}`))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#parse
 */
export function parse(source: string, file: string): ParsedFile {
  const out: ParsedFile = { inputs: [], events: [], contexts: [], imports: [], typeImports: [], types: [], dataImports: [], styles: [], cssImports: [], nodes: [] }
  let i = source.charCodeAt(0) === 0xfeff ? 1 : 0 // a byte order mark is not content (#2019)
  const at = (re: RegExp, pos: number) => matchAt(re, source, pos)
  const fail = (code: Code | undefined, text: string, at: number, more?: ConstructorParameters<typeof ClarusError>[5]): never => { throw new ClarusError(text, file, source, at, code, more) }
  const also = (at: number, label: string) => ({ related: [{ at, label }] })
  let scriptTag = 0 // the component <script>'s tag, for a second one's error
  const atLineStart = (at: number) => /^\uFEFF?[ \t]*$/.test(source.slice(source.lastIndexOf('\n', at - 1) + 1, at))
  // A /** … */ at the top, followed by a directive: that declaration's doc (kept for editors, not page text).
  let doc: string | undefined
  const docComment = (at: number): { text: string; end: number } | undefined => {
    if (!source.startsWith('/**', at) || source.startsWith('/**/', at) || !atLineStart(at)) return undefined
    const close = source.indexOf('*/', at + 3)
    if (close === -1) return undefined
    const next = /^\s*@(input|model|context|type|interface|import)\s/.exec(source.slice(close + 2))
    return next && /\n/.test(next[0]) ? { text: source.slice(at, close + 2), end: close + 2 } : undefined
  }
  // <script> or <script lang="ts"> (types turned to spaces: the compiler reads JavaScript at the same positions).
  // The declarations the factories make (defProps()/defModel()/defEvents()/defContext()), into the parse, at the file's positions
  const declare = (made: ReturnType<typeof factories>, start: number) => {
    for (const i of made.inputs) out.inputs.push({ ...i, start: start + i.start, nameStart: start + i.nameStart, typeStart: start + i.typeStart, ...(i.defaultStart !== undefined ? { defaultStart: start + i.defaultStart } : {}), ...(i.bindingStart !== undefined ? { bindingStart: start + i.bindingStart } : {}), ...(i.optionsStart !== undefined ? { optionsStart: start + i.optionsStart } : {}) })
    for (const c of made.contexts) out.contexts.push({ ...c, start: start + c.start, nameStart: start + c.nameStart, typeStart: start + c.typeStart, ...(c.defaultStart !== undefined ? { defaultStart: start + c.defaultStart } : {}) })
    for (const e of made.events) out.events.push({ ...e, start: start + e.start, nameStart: start + e.nameStart, typeStart: start + e.typeStart })
    if (made.props) out.props = { ...made.props, nameStart: start + made.props.nameStart }
    if (made.emitStart !== undefined) out.emitStart = start + made.emitStart
    if (made.attrs && out.attrs) fail('CL0002', '@attrs and defAttrs() both take the passed attributes: use one', start + made.attrs.start, also(out.attrs.start, '@attrs here'))
    if (made.attrs) out.attrs = { ...made.attrs, nameStart: start + made.attrs.nameStart, start: start + made.attrs.start, ...(made.attrs.tagStart !== undefined ? { tagStart: start + made.attrs.tagStart } : {}), ...(made.attrs.typeStart !== undefined ? { typeStart: start + made.attrs.typeStart } : {}) }
  }
  const old = (made: ReturnType<typeof factories>, start: number) => (made.old.length ? { oldFactories: made.old.map((o) => ({ name: o.name, start: start + o.start })) } : {})
  const blanked = (code: string, made: ReturnType<typeof factories>) => {
    for (const [from, to] of made.blank) code = code.slice(0, from) + code.slice(from, to).replace(/[^\n]/g, ' ') + code.slice(to)
    return code
  }
  const script = (code: string, start: number, attrs: Attr[]): Script => {
    const lang = attrs.find((a) => a.name === 'lang')
    if (!lang) {
      // JavaScript (#734): the factories typed with JSDoc; a script without them is as it was
      // (only whether a name is there: the reader decides from the syntax, comments and all)
      if (!/\b(defProps|defModel|defEvents|defContext|defAttrs|props|model|events|context)\b/.test(code)) return { code, start }
      try {
        const made = factories(code, code, { js: true })
        if (!made.blank.length) return { code, start }
        declare(made, start)
        return { code: blanked(code, made), start, factories: made.blank, factoryRefs: made.refs, factoryCalls: made.calls, ...old(made, start) }
      } catch (e) {
        if (e instanceof StripError) fail(e.code, e.message, start + e.pos, e.related && { related: e.related.map((r) => ({ at: start + r.pos, label: r.label })) })
        if (e instanceof ClarusError) throw e // a declaration conflict (@attrs with defAttrs()), as in TypeScript
        // not JavaScript the factories' reader parses: left to the compiler's own errors, as before
        return { code, start }
      }
    }
    if (lang.kind !== 'static' || !['ts', 'typescript'].includes(String(lang.value))) fail('CL0004', '<script lang> takes "ts"', lang.start)
    try {
      const js = stripTypes(code)
      // defProps()/defModel()/defEvents(): the declarations @input, @model and @event make; their statements turn to spaces.
      const made = factories(code, js.code) // defaults read from the JavaScript: 1 as number is 1
      const jsCode = blanked(js.code, made)
      declare(made, start)
      return { code: jsCode, start, ts: code, typeImports: js.typeImports, typeDecls: js.typeDecls, ...(js.stayingExports.length ? { stayingExports: js.stayingExports } : {}), ...(made.blank.length ? { factories: made.blank, factoryRefs: made.refs, factoryCalls: made.calls } : {}), ...old(made, start) }
    } catch (e) {
      if (e instanceof StripError) fail(e.code, e.message, start + e.pos, e.related && { related: e.related.map((r) => ({ at: start + r.pos, label: r.label })) })
      throw e
    }
  }
  // directive: a template @import, whose line is its whole statement; a script import's line need not be (two on one
  // line, or one over several), so it gets no fix.
  const directives = new Set<number>()
  const component = (name: string, from: string, start: number, directive = false) => {
    if (directive) directives.add(start)
    const first = out.imports.find((imp) => imp.name === name)
    if (first) {
      // The same import written again: removing the repeat (its line) is the fix
      const line = (at: number) => source.slice(at, source.indexOf('\n', at) === -1 ? source.length : source.indexOf('\n', at) + 1)
      const repeat = directive && directives.has(first.start) && line(start).trimEnd() === line(first.start).trimEnd()
      fail('CL0002', `${name} is imported twice: keep one import of it`, start, { ...also(first.start, 'first imported here'), ...(repeat ? { fix: [{ start, end: start + line(start).length, text: '' }] } : {}) })
    }
    // #1315: ./x.tscl?lazy (or ?lazy&prefetch=idle) is the same component, loaded in islands when first needed
    const q = /\?(.*)$/.exec(from)?.[1]
    if (q === undefined) return void out.imports.push({ name, from, start })
    if (q !== 'lazy' && q !== 'lazy&prefetch=idle') fail('CL0005', `a component import takes ?lazy or ?lazy&prefetch=idle, not ?${q}`, start)
    out.imports.push({ name, from: from.slice(0, from.indexOf('?')), start, lazy: q === 'lazy' ? 'load' : 'idle' })
  }
  // a component: no query, or ?lazy (#1315); any other query (?raw, ?url) stays a script import
  const isComponent = (from: string) => /\.tscl(\?lazy\b.*)?$/.test(from)
  // #1765: import Card from './card.tscl' in a script is the component, as @import Card is: it moves from the script
  // (blanked, positions kept) to the imports. A .tscl module has no default export, so the script never had a value.
  const scriptComponents = (s: Script): Script => {
    if (!/\.tscl(\?[^'"]*)?['"]/.test(s.code)) return s
    let body: { type: string; start: number; end: number; specifiers?: { type: string; local: { name: string } }[]; source?: { value: unknown } }[]
    try { body = acornParse(s.code, { ecmaVersion: 'latest', sourceType: 'module' }).body as never } catch { return s } // the compiler reports it
    for (const stmt of body) {
      const from = String(stmt.source?.value)
      if (stmt.type !== 'ImportDeclaration' || stmt.specifiers!.length !== 1 || stmt.specifiers![0]!.type !== 'ImportDefaultSpecifier' || !isComponent(from)) continue
      component(stmt.specifiers![0]!.local.name, from, s.start + stmt.start)
      const blank = (t: string) => t.slice(0, stmt.start) + t.slice(stmt.start, stmt.end).replace(/[^\n]/g, ' ') + t.slice(stmt.end)
      s = { ...s, code: blank(s.code), ...(s.ts !== undefined ? { ts: blank(s.ts) } : {}) }
    }
    return s
  }
  const takeDoc = () => { const d = doc; doc = undefined; return d ? { doc: d } : {} }

  function directive(): void {
    const end = source.indexOf('\n', i) === -1 ? source.length : source.indexOf('\n', i)
    const lineStart = i + (source.slice(i, end).length - source.slice(i, end).trimStart().length)
    // A directive may end with a ';', as a line of TypeScript would, and comments (#1480). Offsets are unchanged.
    const line = source.slice(i, end).replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1|\/\*.*?(?:\*\/|$)|\/\/.*/g, (s, _, at, l) => s[0] === '/' && !l.slice(at + s.length).replace(/\/\*.*?(?:\*\/|$)|\/\/.*|\s/g, '') ? ' '.repeat(s.length) : s).trim().replace(/\s*;$/, '')
    let m: RegExpExecArray | RegExpMatchArray | null
    if (/^@(input|model|context)\s/.test(line)) {
      return inputDecl(lineStart, line.startsWith('@model'), line.startsWith('@context'))
    } else if (/^@(type|interface)\s/.test(line)) {
      return typeDecl(lineStart)
    } else if ((m = IMPORT_TYPE_RE.exec(line))) {
      out.typeImports.push({ clause: m[1]!, from: m[3]!, start: i, clauseStart: lineStart + (m as RegExpExecArray).indices![1]![0] })
    } else if ((m = DATA_IMPORT_RE.exec(line))) {
      out.dataImports.push({ clause: m[1]!, from: m[3]!, start: i, clauseStart: lineStart + (m as RegExpExecArray).indices![1]![0] })
    } else if ((m = line.match(IMPORT_RE))) {
      // A default import of a .tscl file is a component; of anything else, data.
      if (isComponent(m[3]!)) component(m[1]!, m[3]!, i, true)
      else out.dataImports.push({ clause: m[1]!, from: m[3]!, start: i, clauseStart: lineStart + line.indexOf(m[1]!, 7) })
    }
    else if ((m = CSS_IMPORT_RE.exec(line))) {
      if (!/\.css(\?|$)/.test(m[2]!)) fail('CL0006', `@import without a name only takes a stylesheet (.css): "${m[2]}"`, i)
      out.cssImports.push({ from: m[2]!, start: i })
    }
    else if (/^@event(\s|$)/.test(line)) {
      const d = /^@event\s+([A-Za-z_$][\w$-]*)\s*(?::\s*(\S[\s\S]*?))?\s*$/.exec(line)
      if (!d) fail('CL0001', '@event takes a name and the type of its value: @event change: string (or @event close for none)', i)
      const nameStart = lineStart + line.indexOf(d![1]!, 6)
      const typeStart = d![2] ? lineStart + line.lastIndexOf(d![2]!) : nameStart
      out.events.push({ name: d![1]!, type: d![2] ?? 'void', start: i, nameStart, typeStart })
    }
    else if ((m = /^@attrs(?:\s+(\S[\s\S]*?))?\s*$/.exec(line))) {
      // @attrs [tag | type]: defAttrs() without a script; the template places them with [...]="$attrs"
      if (out.attrs) out.attrs.name === '$attrs' ? fail('CL0003', 'a component has one @attrs', i, also(out.attrs.start, 'the first @attrs')) : fail('CL0002', '@attrs and defAttrs() both take the passed attributes: use one', i, also(out.attrs.start, 'defAttrs() here'))
      const t = m[1]
      const at = t ? lineStart + line.indexOf(t, 6) : i
      out.attrs = { name: '$attrs', nameStart: i, start: i, ...(t && /^[a-z][a-z0-9-]*$/.test(t) ? { tag: t, tagStart: at } : t ? { type: t, typeStart: at } : {}) }
    }
    else if ((m = /^@extends(?:\s+(\S+))?\s*$/.exec(line))) {
      if (out.extends) fail('CL0003', 'a component has one @extends', i, also(out.extends.start, 'the first @extends'))
      if (!m[1]) fail('CL0001', '@extends takes an element name: @extends button', i)
      out.extends = { tag: m[1]!, start: i }
    } else if ((m = /^@layout(?:\s+(\S+))?\s*$/.exec(line))) {
      if (m[1] !== 'none') fail('CL0001', '@layout only takes none: @layout none renders the page without its folder and config layouts', i)
      out.layout = 'none'
      out.layoutStart = i
    }
    else fail('CL0001', `unknown or malformed directive "${line.split(/\s/)[0]}"`, i)
    i = end
  }

  // A comment's last character (#1477)
  const comment = (j: number) => source[j + 1] === '*' ? (source.indexOf('*/', j + 2) + 1 || source.length) : eol(j) - 1
  // A string's closing quote, past escapes (source.length if unclosed)
  const str = (j: number) => { const q = source[j]; while (++j < source.length && source[j] !== q) if (source[j] === '\\') j++; return j }
  const eol = (j: number) => { const n = source.indexOf('\n', j); return n === -1 ? source.length : n }

  // Whether code ending here ends with an operand, so a '/' after it divides (a prefix keyword like typeof isn't one)
  const operand = (b: string) =>
    /[\w$)\]'"`]$/.test(b) && !/(?:^|[^\w$.])(?:typeof|void|delete|instanceof|in|of|new|return|case|await|yield)$/.test(b)

  /** Where a type ends: the first line end or // outside brackets ((), [], {}), skipping strings and comments. */
  function typeEnd(from: number, what: string, angles = false): number {
    const open: string[] = []
    for (let j = from; j <= source.length; j++) {
      const c = source[j]
      if (c === undefined || (c === '\n' && !open.length)) {
        if (open.length) fail('CL0007', `${what}: unclosed ${open[0]}`, i)
        return j
      }
      if (c === "'" || c === '"' || c === '`') {
        j = str(j)
      } else if (c === '/' && (source[j + 1] === '*' || source[j + 1] === '/')) {
        if (!open.length && source[j + 1] === '/') return j
        j = comment(j)
      } else if (c === '/' && !operand(source.slice(from, j).trimEnd())) {
        // A regex literal in a default (no operand before it; a prefix keyword like typeof isn't one): to its closing '/',
        // past escapes and [classes] (#1512)
        for (let cls = false; ++j < source.length && source[j] !== '\n' && (cls || source[j] !== '/');) {
          if (source[j] === '\\') j++
          else if (source[j] === '[' || source[j] === ']') cls = source[j] === '['
        }
      } else if (c === '(' || c === '[' || c === '{' || (angles && c === '<')) open.push(c)
      else if (c === ')' || c === ']' || c === '}' || (angles && c === '>' && source[j - 1] !== '=')) open.pop()
    }
    return source.length
  }

  /**
   * @input name: type = default. The type runs to the first '=' outside brackets that isn't part of '=>'; type and
   * default continue onto the next lines while a bracket is open (an object type, a function, a default object).
   */
  function inputDecl(lineStart: number, model: boolean, context = false): void {
    const directive = context ? '@context' : model ? '@model' : '@input'
    const malformed = () => fail('CL0001', `unknown or malformed directive "${directive}"`, i)
    let pos = lineStart + directive.length
    while (source[pos] === ' ' || source[pos] === '\t') pos++
    const name = /^[A-Za-z_$][\w$]*/.exec(source.slice(pos))?.[0] ?? malformed()
    const nameStart = pos
    pos += name.length
    if (!model && !context && /^[\w$-]*-/.test(source.slice(pos))) fail('CL0008', unbindable(name + /^[\w$-]*/.exec(source.slice(pos))![0]), nameStart) // @input data-x
    // #1918: @input name?: Type, optional without a default, as defProps<{ name?: Type }>() has it
    const optional = !model && !context && source[pos] === '?'
    if (optional) pos++
    while (source[pos] === ' ' || source[pos] === '\t') pos++
    if (source[pos] !== ':') malformed()
    pos++
    while (source[pos] === ' ' || source[pos] === '\t') pos++
    const typeStart = pos
    const open: string[] = []
    let j = pos
    for (; j < source.length; j++) {
      const c = source[j]!
      if (c === '\n' && !open.length) break
      if (c === "'" || c === '"' || c === '`') {
        j = str(j)
      } else if (c === '/' && (source[j + 1] === '*' || source[j + 1] === '/')) {
        if (!open.length && source[j + 1] === '/') break
        j = comment(j)
      } else if ('([{<'.includes(c)) open.push(c)
      else if (')]}'.includes(c) || (c === '>' && source[j - 1] !== '=')) open.pop()
      else if (c === '=' && !open.length && source[j + 1] !== '>' && source[j + 1] !== '=') break
    }
    if (open.length) fail('CL0007', `@input ${name}: unclosed ${open[0]}`, i)
    // A ';' ending the line ends the declaration: neither a type nor an expression ends with one
    const type = source.slice(typeStart, j).trim().replace(/\s*;$/, '')
    if (!type) malformed()
    let end = j
    let fallback: { default: string; defaultStart: number } | undefined
    if (source[j] === '=') {
      let at = j + 1
      while (source[at] === ' ' || source[at] === '\t') at++
      end = typeEnd(at, `@input ${name}`)
      const value = source.slice(at, end).trim().replace(/\s*;$/, '')
      if (!value) malformed()
      fallback = { default: value, defaultStart: at }
    }
    ;(context ? out.contexts : out.inputs).push({ name, type, start: i, nameStart, typeStart, ...fallback, ...(model ? { model: true as const } : {}), ...(optional ? { optional: true as const } : {}), ...takeDoc() })
    i = eol(end)
  }

  /** @type Name<P> = type, or @interface Name<P> extends … { … }: on one line, or on more while a bracket is open. */
  function typeDecl(lineStart: number): void {
    const kind = source.startsWith('@interface', lineStart) ? 'interface' : 'type'
    const malformed = () => fail('CL0001', `unknown or malformed directive "@${kind}"`, i)
    let pos = lineStart + kind.length + 1
    while (source[pos] === ' ' || source[pos] === '\t') pos++
    const name = /^[A-Za-z_$][\w$]*/.exec(source.slice(pos))?.[0] ?? malformed()
    const nameStart = pos
    pos += name.length
    let params: string | undefined
    if (source[pos] === '<') {
      // Type parameters, with their constraints and defaults: to the matching '>' (one in '=>' doesn't count).
      let depth = 0
      let end = pos
      for (; end < source.length; end++) {
        const c = source[end]
        // Skip strings and comments (#1480)
        if (c === "'" || c === '"' || c === '`') { if ((end = str(end)) >= source.length) malformed(); continue }
        if (c === '/' && (source[end + 1] === '*' || source[end + 1] === '/')) { end = comment(end); continue }
        if (c === '<') depth++
        else if (c === '>' && source[end - 1] !== '=' && --depth === 0) break
        else if (c === '\n') malformed()
      }
      params = source.slice(pos, end + 1)
      pos = end + 1
    }
    while (source[pos] === ' ' || source[pos] === '\t') pos++
    if (kind === 'type') {
      if (source[pos] !== '=') malformed()
      pos++
      while (source[pos] === ' ' || source[pos] === '\t') pos++
    }
    const end = typeEnd(pos, `@${kind} ${name}`, true) // type arguments (Array<…>) may span lines too
    const type = source.slice(pos, end).trimEnd().replace(/;$/, '').trimEnd()
    if (!type || (kind === 'interface' && !type.includes('{'))) malformed()
    const declared = out.types.find((t) => t.name === name)
    if (declared) fail('CL0002', `@type ${name} is declared twice`, i, also(declared.start, 'first declared here'))
    const imported = out.typeImports.find((t) => typeNames(t.clause).includes(name))
    if (imported) fail('CL0002', `@type ${name} is already imported with @import type`, i, also(imported.start, 'imported here'))
    out.types.push({ kind, name, ...(params ? { params } : {}), type, start: i, nameStart, typeStart: pos, ...takeDoc() })
    i = eol(end)
  }

  function attrs(): Attr[] {
    const list: Attr[] = []
    for (;;) {
      SPACE.lastIndex = i
      SPACE.test(source)
      i = SPACE.lastIndex
      if (i >= source.length) return list
      if (source[i] === '>' || source.startsWith('/>', i)) return list
      const start = i
      const name = at(ATTR_NAME, i) ?? fail('CL0009', 'expected an attribute name', i)
      i += name.length
      let value: string | true = true
      if (source[i] === '=') {
        if (source[i + 1] !== '"') fail('CL0009', 'attribute values must be double-quoted', i + 1)
        const close = source.indexOf('"', i + 2)
        if (close === -1) fail('CL0019', 'unclosed attribute value', i + 1)
        value = source.slice(i + 2, close)
        i = close + 1
      }
      // #2212: a block written as an attribute, as other frameworks spell it, would be written into the HTML as is
      const block = /^@(transition|if|else|for|empty|await|then|catch)$/i.exec(name)
      if (block) {
        const form = block[1]!.toLowerCase() === 'transition' ? "@transition ('fade') { @if (…) { … } }" : `@${block[1]!.toLowerCase()} (…) { … }`
        fail('CL0001', `${name} is a block, not an attribute: write ${form} around the element`, start)
      }
      if (name.startsWith('(') && name.endsWith(')')) {
        if (value === true) fail('CL0010', `event binding ${name} needs a handler`, start)
        list.push({ kind: 'event', name: name.slice(1, -1), expr: (value as string).trim(), start })
      } else if (name.startsWith('[(') && name.endsWith(')]')) {
        if (value === true) fail('CL0010', `two-way binding ${name} needs a variable or property path`, start)
        list.push({ kind: 'model', name: name.slice(2, -2), expr: (value as string).trim(), start })
      } else if (name.startsWith('[') && name.endsWith(']')) {
        if (value === true) fail('CL0010', `binding ${name} needs an expression`, start)
        list.push({ kind: 'prop', name: name.slice(1, -1), expr: (value as string).trim(), start })
      } else {
        if (typeof value === 'string' && value.includes('{{')) {
          // Split into literal text and {{ expr }} parts; valueStart is the offset of the value's first character.
          const valueStart = start + name.length + 2
          const parts: (string | { expr: string; start: number })[] = []
          let at = 0
          while (at < value.length) {
            const open = value.indexOf('{{', at)
            if (open === -1) { parts.push(value.slice(at)); break }
            if (open > at) parts.push(value.slice(at, open))
            const close = value.indexOf('}}', open + 2)
            if (close === -1) fail('CL0019', 'unclosed {{ in attribute value', valueStart + open)
            parts.push({ expr: value.slice(open + 2, close).trim(), start: valueStart + open })
            at = close + 2
          }
          list.push({ kind: 'interp', name, parts, start })
        } else {
          list.push({ kind: 'static', name, value, start })
        }
      }
    }
  }

  // Find the `}}` that closes a hole, skipping strings, template literals and nested brackets.
  // ponytail: regex literals containing quotes or braces are not recognised; tokenise with acorn if that ever bites
  function holeEnd(from: number): number {
    const stack: string[] = []
    for (let j = from; j < source.length; j++) {
      const c = source[j]!
      const top = stack[stack.length - 1]
      if (top === '`') {
        if (c === '\\') j++
        else if (c === '`') stack.pop()
        else if (c === '$' && source[j + 1] === '{') { stack.push('${'); j++ }
        continue
      }
      if (c === '"' || c === "'") {
        j = str(j)
      } else if (c === '`') stack.push('`')
      else if (c === '(' || c === '[' || c === '{') stack.push(c)
      else if (c === ')' || c === ']') stack.pop()
      else if (c === '}') {
        if (!stack.length && source[j + 1] === '}') return j
        stack.pop()
      }
    }
    return -1
  }

  // Parse children until `</parent>` (or end of input at top level).
  // A parenthesised JS condition after `@if` / `@else if`, skipping strings and nested parentheses.
  function condition(keyword: string): { cond: string; condStart: number } {
    while (/\s/.test(source[i] ?? '')) i++
    if (source[i] !== '(') fail('CL0011', `expected ( after ${keyword}`, i)
    const open = i
    let depth = 0
    for (; i < source.length; i++) {
      const c = source[i]!
      if (c === '"' || c === "'" || c === '`') {
        for (i++; i < source.length && source[i] !== c; i++) if (source[i] === '\\') i++
      } else if (c === '(') depth++
      else if (c === ')' && --depth === 0) {
        i++
        return { cond: source.slice(open + 1, i - 1).trim(), condStart: open + 1 }
      }
    }
    return fail('CL0011', `unclosed ( after ${keyword}`, open)
  }

  // @await (promise) { pending } @then (value) { … } @catch (error) { … }: @then and @catch optional, in that order.
  function awaitBlock(): TemplateNode {
    const start = i
    i += 6
    const { cond: expr, condStart: exprStart } = condition('@await')
    const open = () => {
      while (/\s/.test(source[i] ?? '')) i++
      if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
      i++
    }
    open()
    const pending = children({ tag: '@await', start, block: true })
    let then: AwaitBranch | null = null
    let caught: AwaitBranch | null = null
    for (;;) {
      const save = i
      while (/\s/.test(source[i] ?? '')) i++
      const kw = /^@(then|catch)[\s(]/.exec(source.slice(i, i + 7))?.[1]
      if (!kw) { i = save; break }
      const at = i
      if (kw === 'then' && caught) fail('CL0012', '@then comes before @catch', at)
      if ((kw === 'then' && then) || (kw === 'catch' && caught)) fail('CL0012', `only one @${kw} per @await`, at)
      i += kw.length + 1
      const { cond: name, condStart: nameStart } = condition(`@${kw}`)
      const what = kw === 'then' ? 'value' : 'error'
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) fail('CL0012', `@${kw} takes a name for the ${what}: @${kw} (${what})`, nameStart)
      open()
      const branch = { name, nameStart, children: children({ tag: `@${kw}`, start: at, block: true }) }
      if (kw === 'then') then = branch
      else caught = branch
    }
    return { type: 'await', expr, exprStart, pending, then, catch: caught, start }
  }

  // @transition (name, options) { @if … }, { @for … } or { @await … }: the one block inside, carrying the transition
  // (motion phases 2, 3; @await #909).
  function transitionBlock(): TemplateNode {
    const start = i
    i += '@transition'.length
    while (/\s/.test(source[i] ?? '')) i++
    let args: { name: string | null; nameStart: number; options: string | null; optionsStart: number } = { name: null, nameStart: i, options: null, optionsStart: i }
    if (source[i] === '(') {
      const { condStart } = condition('@transition')
      const raw = source.slice(condStart, i - 1) // between the parentheses, as written
      const comma = topLevelComma(raw)
      const part = (from: number, to: number) => {
        const text = raw.slice(from, to)
        const lead = text.length - text.trimStart().length
        return { text: text.trim() || null, at: condStart + from + lead }
      }
      const name = part(0, comma === -1 ? raw.length : comma)
      const options = comma === -1 ? { text: null, at: condStart + raw.length } : part(comma + 1, raw.length)
      args = { name: name.text, nameStart: name.at, options: options.text, optionsStart: options.at }
      while (/\s/.test(source[i] ?? '')) i++
    }
    if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
    i++
    const kids = children({ tag: '@transition', start, block: true })
    const wrapped = kids.filter((n) => !(n.type === 'text' && !n.value.trim()))
    const only = wrapped[0]
    const blockish = (n: TemplateNode) => n.type === 'if' || n.type === 'for' || n.type === 'await'
    if (wrapped.length !== 1 || !blockish(only!)) fail('CL0013', '@transition wraps one @if, @for or @await', (wrapped.find((n) => !blockish(n)) ?? wrapped[1] ?? { start }).start)
    const node = only as Extract<TemplateNode, { type: 'if' | 'for' | 'await' }>
    node.transition = { ...args, start }
    return node
  }

  /**
   * The first `,` outside brackets, strings, comments and template literals (their `${}` included) in `text`, or -1.
   */
  function topLevelComma(text: string): number {
    let depth = 0
    // Past the template literal opening at `j` (its `${…}` parts may hold anything, backticks too).
    const template = (j: number): number => {
      for (j++; j < text.length; j++) {
        if (text[j] === '\\') j++
        else if (text[j] === '`') return j
        else if (text[j] === '$' && text[j + 1] === '{') {
          let inner = 1
          for (j += 2; j < text.length && inner; j++) {
            const c = text[j]!
            if (c === '`') j = template(j)
            else if (c === '"' || c === "'") { for (j++; j < text.length && text[j] !== c; j++) if (text[j] === '\\') j++ }
            else if (c === '{') inner++
            else if (c === '}') inner--
          }
          j--
        }
      }
      return j
    }
    for (let j = 0; j < text.length; j++) {
      const c = text[j]!
      if (c === '"' || c === "'") { for (j++; j < text.length && text[j] !== c; j++) if (text[j] === '\\') j++ }
      else if (c === '`') j = template(j)
      else if (c === '/' && text[j + 1] === '/') { const nl = text.indexOf('\n', j); j = nl === -1 ? text.length : nl }
      else if (c === '/' && text[j + 1] === '*') { const close = text.indexOf('*/', j + 2); j = close === -1 ? text.length : close + 1 }
      else if (c === '(' || c === '[' || c === '{') depth++
      else if (c === ')' || c === ']' || c === '}') depth--
      else if (c === ',' && depth === 0) return j
    }
    return -1
  }

  // @if (a) { … } @else if (b) { … } @else { … }
  function ifBlock(): TemplateNode {
    const start = i
    i += 3
    const branches: { cond: string | null; condStart: number; children: TemplateNode[] }[] = []
    let next: { cond: string | null; condStart: number } | null = condition('@if')
    while (next) {
      while (/\s/.test(source[i] ?? '')) i++
      if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
      i++
      branches.push({ ...next, children: children({ tag: '@if', start, block: true }) })
      if (next.cond === null) break // @else is last
      const save = i
      while (/\s/.test(source[i] ?? '')) i++
      if (!source.startsWith('@else', i)) { i = save; break }
      i += 5
      while (/\s/.test(source[i] ?? '')) i++
      if (/^if[\s(]/.test(source.slice(i, i + 3))) { i += 2; next = condition('@else if') }
      else next = { cond: null, condStart: i }
    }
    // #1315: @placeholder { … } after the chain: shown in an island while a branch's lazy children load
    const save = i
    while (/\s/.test(source[i] ?? '')) i++
    if (!/^@placeholder\s*\{/.test(source.slice(i, i + 40))) return (i = save), { type: 'if', branches, start }
    const at = i
    i = source.indexOf('{', i) + 1
    return { type: 'if', branches, start, placeholder: { start: at, children: children({ tag: '@placeholder', start: at, block: true }) } }
  }

  // Split at top-level ';' (outside strings and brackets).
  /** Top-level `;` clauses, trimmed, each with its offset in `text`. */
  function splitClauses(text: string): { text: string; start: number }[] {
    const parts: { text: string; start: number }[] = []
    const push = (from: number, to: number) => {
      const raw = text.slice(from, to)
      if (raw.trim()) parts.push({ text: raw.trim(), start: from + raw.length - raw.trimStart().length })
    }
    let depth = 0
    let from = 0
    for (let j = 0; j < text.length; j++) {
      const c = text[j]!
      if (c === '"' || c === "'" || c === '`') { for (j++; j < text.length && text[j] !== c; j++) if (text[j] === '\\') j++ }
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
      else if (c === ';' && depth === 0) { push(from, j); from = j + 1 }
    }
    push(from, text.length)
    return parts
  }

  // @for (item of list; track key) { … } @empty { … }
  function forBlock(): TemplateNode {
    const start = i
    i += 4
    const { cond: head, condStart: headStart } = condition('@for')
    // Where `head` (trimmed) starts in the source, so every part below gets its exact offset.
    let at = headStart
    while (/\s/.test(source[at] ?? '')) at++
    const [first = { text: '', start: 0 }, ...rest] = splitClauses(head)
    const m = /^([\s\S]+?)\s+of\s+([\s\S]+)$/d.exec(first.text)
    if (!m) fail('CL0014', 'expected "item of list" in @for', headStart)
    if (!/^[A-Za-z_$][\w$]*$/.test(m![1]!.trim())) fail('CL0014', 'the @for item must be a simple name', headStart)
    const itemStart = at + first.start + m!.indices![1]![0]
    if (FOR_IMPLICIT.includes(m![1]!.trim())) fail('CL0014', `"${m![1]!.trim()}" is an implicit @for variable: name the item something else`, itemStart)
    const listStart = at + first.start + m!.indices![2]![0]
    let track: string | null = null
    let trackStart = -1
    const aliases: ForAlias[] = []
    for (const clause of rest) {
      // let s = $index, n = $count (#585): the row's implicit names, named for nested loops.
      if (/^let\s/.test(clause.text)) {
        let from = at + clause.start + 4
        for (const part of clause.text.slice(4).split(',')) {
          const lead = part.length - part.trimStart().length
          const a = /^([A-Za-z_$][\w$]*)\s*=\s*(\S+)$/.exec(part.trim())
          const start = from + lead
          from += part.length + 1
          if (!a) fail('CL0015', 'let takes name = $index (or $count, $first, $last, $even, $odd), separated by commas', start)
          const [, name, of] = a!
          if (!FOR_IMPLICIT.includes(of!)) fail('CL0015', `let takes the row's $index, $count, $first, $last, $even or $odd: ${name} = ${of}`, start)
          if (FOR_IMPLICIT.includes(name!)) fail('CL0015', `"${name}" is an implicit @for variable: name the alias something else`, start)
          if (name === m![1]!.trim()) fail('CL0015', `"${name}" is this @for's item: name the alias something else`, start)
          if (aliases.some((x) => x.name === name)) fail('CL0015', `"${name}" is named twice in this @for`, start)
          aliases.push({ name: name!, of: of!, start })
        }
        continue
      }
      const t = /^track\s+([\s\S]+)$/d.exec(clause.text)
      // #842 P10: located at the clause, not the loop's head
      if (clause.text === 'track') fail('CL0016', `track needs the row's key: track ${m![1]!.trim()}.id (or another unique key)`, at + clause.start)
      if (!t) fail('CL0016', `unknown @for clause "${clause.text}": a clause is track key or let name = $index`, at + clause.start)
      if (track !== null) fail('CL0016', 'only one track per @for', at + clause.start)
      track = t![1]!.trim()
      trackStart = at + clause.start + t!.indices![1]![0]
    }
    while (/\s/.test(source[i] ?? '')) i++
    if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
    i++
    const body = children({ tag: '@for', start, block: true })
    let empty: TemplateNode[] | null = null
    const save = i
    while (/\s/.test(source[i] ?? '')) i++
    if (/^@empty[\s{]/.test(source.slice(i, i + 7))) {
      i += 6
      while (/\s/.test(source[i] ?? '')) i++
      if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
      i++
      empty = children({ tag: '@empty', start, block: true })
      const after = i
      while (/\s/.test(source[i] ?? '')) i++
      if (/^@empty[\s{]/.test(source.slice(i, i + 7))) fail('CL0017', 'only one @empty per @for', i)
      i = after
    } else i = save
    return { type: 'for', item: m![1]!, list: m![2]!.trim(), track, headStart, itemStart, listStart, trackStart, aliases, children: body, empty, start }
  }

  // @slot('name') { … }: content for a component's named slot.
  function fillBlock(): TemplateNode {
    const start = i
    i += 5
    const { cond, condStart } = condition('@slot')
    // A quoted name, then optionally what the slot passes, named as a function parameter: { item }, props.
    const m = /^(['"])([\w-]+)\1\s*(?:,\s*([\s\S]*\S))?\s*$/.exec(cond)
    if (!m) fail('CL0018', `@slot needs a quoted name, like @slot('aside'), or @slot('row', { item }) for a slot that passes data`, start)
    const params = m![3]
    const paramsStart = params === undefined ? undefined : condStart + cond.indexOf(params, m![1]!.length * 2 + m![2]!.length)
    while (/\s/.test(source[i] ?? '')) i++
    if (source[i] !== '{') fail('CL0011', 'expected { to open the block', i)
    i++
    return { type: 'fill', name: m![2]!, ...(params !== undefined ? { params, paramsStart } : {}), children: children({ tag: '@slot', start, block: true }), start }
  }

  const openTags: string[] = [] // the elements being parsed, outermost first
  function children(parent?: { tag: string; start: number; block?: boolean }): TemplateNode[] {
    const nodes: TemplateNode[] = []
    let text = ''
    let textStart = i
    const flush = () => {
      if (text && (parent || text.trim())) nodes.push({ type: 'text', value: text, start: textStart })
      text = ''
    }
    // The block whose closing } comes right before i, with only white space between, if any.
    const strayAfterBlock = () => {
      if (text.trim()) return undefined
      const last = nodes.findLast((n) => !(n.type === 'text' && !n.value.trim()))
      return last && ['if', 'for', 'await', 'fill'].includes(last.type) ? last.type : undefined
    }
    while (i < source.length) {
      if (source.startsWith('{{--', i)) {
        const end = source.indexOf('--}}', i)
        if (end === -1) fail('CL0019', 'unclosed {{-- comment', i)
        ;(out.comments ??= []).push([i, end + 4])
        flush(); i = end + 4; textStart = i
      } else if (source.startsWith('<!--', i)) {
        const end = source.indexOf('-->', i + 4)
        if (end === -1) fail('CL0019', 'unclosed <!-- comment', i)
        text += source.slice(i, end + 3) // kept verbatim as static text: no tags, no holes inside
        i = end + 3
      } else if (source[i] === '@' && /^@if[\s(]/.test(source.slice(i, i + 4))) {
        flush(); nodes.push(ifBlock()); textStart = i
      } else if (source[i] === '@' && /^@transition[\s({]/.test(source.slice(i, i + 12))) {
        flush(); nodes.push(transitionBlock()); textStart = i
      } else if (source[i] === '@' && /^@await[\s(]/.test(source.slice(i, i + 7))) {
        flush(); nodes.push(awaitBlock()); textStart = i
      } else if (source[i] === '@' && /^@placeholder\s*\{/.test(source.slice(i, i + 40)) && strayAfterBlock()) {
        fail('CL0017', '@placeholder follows an @if (its last branch): it shows while a branch\'s lazy children load', i)
      } else if (source[i] === '@' && /^@(then|catch)[\s(]/.test(source.slice(i, i + 7))) {
        fail('CL0017', `${/^@\w+/.exec(source.slice(i))![0]} without @await before it`, i)
      } else if (source[i] === '@' && /^@(else|empty)[\s({]/.test(source.slice(i, i + 7)) && strayAfterBlock()) {
        // Right after a block's closing } that didn't take it (#842): it would be printed as page text. Anywhere else
        // (after a hole's }}, in a sentence) it is text.
        const before = strayAfterBlock()
        if (source.startsWith('@else', i)) fail('CL0017', before === 'for' ? "@else follows @if, not @for: a @for's empty content is @empty { … }" : `@else without @if before it (it follows @${before === 'fill' ? 'slot' : before})`, i)
        fail('CL0017', before === 'if' ? "@empty follows @for, not @if: an @if's other content is @else { … }" : `@empty without @for before it (it follows @${before === 'fill' ? 'slot' : before})`, i)
      } else if (source[i] === '@' && /^@for[\s(]/.test(source.slice(i, i + 5))) {
        flush(); nodes.push(forBlock()); textStart = i
      } else if (source[i] === '@' && /^@slot[\s(]/.test(source.slice(i, i + 6))) {
        flush(); nodes.push(fillBlock()); textStart = i
      } else if (parent?.block && source[i] === '}') {
        flush(); i++
        return nodes
      } else if (!parent && source[i] === '/' && docComment(i)) {
        flush(); const d = docComment(i)!; doc = d.text; i = d.end; textStart = i
      } else if (!parent && source[i] === '@' && atLineStart(i)) {
        flush(); directive(); doc = undefined; textStart = i

      } else if (source.startsWith('{{', i)) {
        const end = holeEnd(i + 2)
        if (end === -1) fail('CL0019', 'unclosed {{', i)
        flush()
        nodes.push({ type: 'expr', expr: source.slice(i + 2, end).trim(), start: i })
        i = end + 2; textStart = i
      } else if (source.startsWith('</', i)) {
        const start = i
        const tag = at(TAG_NAME, i + 2) ?? ''
        if (parent?.block && openTags.includes(tag)) {
          // #842 P10: an element's closing tag inside a block that isn't closed: name the block.
          const before = source.slice(0, parent.start)
          const where = `${before.split('\n').length}:${parent.start - before.lastIndexOf('\n')}`
          fail('CL0020', `unexpected closing tag </${tag}>: the ${parent.tag} block opened at ${where} is still open, close it with } first`, start, also(parent.start, `the ${parent.tag} block opened here`))
        }
        if (!parent || tag !== parent.tag) fail('CL0020', `unexpected closing tag </${tag}>`, start)
        const gt = source.indexOf('>', i)
        if (gt === -1) fail('CL0019', `unclosed </${tag}>`, start)
        flush(); i = gt + 1
        return nodes
      } else if (source[i] === '<' && /[A-Za-z]/.test(source[i + 1] ?? '')) {
        flush()
        const start = i
        const tag = at(TAG_NAME, i + 1)!
        i += 1 + tag.length
        const list = attrs()
        if (i >= source.length) fail('CL0019', `unclosed <${tag}>`, start)
        const selfClosing = source.startsWith('/>', i)
        i += selfClosing ? 2 : 1
        if (tag === 'script' && (list.some((a) => a.name === 'inline') || openTags.includes('svg'))) {
          // <script inline>: written out as is and run where it stands (e.g. in <head>, before the first paint). So is
          // a <script> in an <svg> (#2221): SVG content, as SVG 2 allows.
          const bound = list.find((a) => a.kind !== 'static')
          if (bound) fail('CL0021', 'an inline script takes static attributes only', bound.start)
          const end = source.indexOf('</script>', i)
          if (end === -1) fail('CL0019', 'unclosed <script inline>', start)
          const kids: TemplateNode[] = selfClosing ? [] : [{ type: 'text', value: source.slice(i, end), start: i }]
          nodes.push({ type: 'element', tag, attrs: list.filter((a) => a.name !== 'inline'), children: kids, start })
          i = selfClosing ? i : end + '</script>'.length
        } else if (tag === 'script' && list.some((a) => a.kind === 'static' && a.name === 'type' && a.value === 'application/ld+json')) {
          // JSON-LD: static JSON as written, or one {{ }} hole holding the whole value, written as JSON.
          const bound = list.find((a) => a.kind !== 'static')
          if (bound) fail('CL0021', 'a JSON-LD script takes static attributes only', bound.start)
          const end = source.indexOf('</script>', i)
          if (end === -1) fail('CL0019', 'unclosed <script type="application/ld+json">', start)
          const body = selfClosing ? '' : source.slice(i, end)
          const hole = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(body)
          const at = i + body.indexOf('{{')
          if (!hole && body.includes('{{')) fail('CL0022', 'JSON-LD takes static JSON, or one {{ }} hole holding the whole value ({{ { "@type": "Article", headline: title } }})', at)
          const kids: TemplateNode[] = hole ? [{ type: 'expr', expr: hole[1]!.trim(), start: at, json: true }] : body ? [{ type: 'text', value: body, start: i }] : []
          nodes.push({ type: 'element', tag, attrs: list, children: kids, start })
          i = selfClosing ? i : end + '</script>'.length
        } else if (tag === 'script' && list.some((a) => a.name === 'server')) {
          // <script server>: the component's server-only script (#430), run at render; it can await.
          if (parent) fail('CL0023', '<script server> must be at the top level (it runs once per render, before the template)', start)
          if (out.serverScript) fail('CL0003', 'only one <script server> block is allowed', start, also(out.serverScript.tag, 'the first <script server>'))
          const other = list.find((a) => a.name !== 'server' && a.name !== 'lang')
          if (other) fail('CL0021', '<script server> takes no other attributes than lang="ts"', other.start)
          const end = source.indexOf('</script>', i)
          if (end === -1) fail('CL0019', 'unclosed <script server>', start)
          out.serverScript = { ...scriptComponents(script(source.slice(i, end), i, list)), tag: start, end: end + '</script>'.length }
          i = end + '</script>'.length
        } else if (tag === 'script') {
          if (parent) fail('CL0023', '<script> must be at the top level (a component script); add `inline` for a script that runs where it stands', start)
          if (out.script) fail('CL0003', 'only one <script> block is allowed', start, also(scriptTag, 'the first <script>'))
          scriptTag = start
          const end = source.indexOf('</script>', i)
          if (end === -1) fail('CL0019', 'unclosed <script>', start)
          out.script = scriptComponents(script(source.slice(i, end), i, list))
          i = end + '</script>'.length
        } else if (tag === 'style' && !parent) {
          // A top-level <style> is the component's stylesheet. One inside markup (a layout's <head>) stays HTML.
          const end = source.indexOf('</style>', i)
          if (end === -1) fail('CL0019', 'unclosed <style>', start)
          const hole = source.slice(i, end).indexOf('{{')
          if (hole !== -1) fail('CL0024', '{{ }} holes are not supported in a component <style>: set a CSS custom property from the template instead (style="--x: {{ x }}")', i + hole)
          const mode = list.some((a) => a.name === 'scoped') ? 'scoped' : list.some((a) => a.name === 'global') ? 'global' : 'plain'
          const checked = styleAttrs(list)
          if (checked.error) fail(checked.error.code, checked.error.text, checked.error.at)
          const css = source.slice(i, end)
          const bad = styleCss(css, mode === 'scoped', STYLE_HEAD.exec(css)?.[0].length ?? 0)
          if (bad) fail(bad.code, bad.text, i + bad.at)
          if (checked.warnings.length) (out.warnings ??= []).push(...checked.warnings.map((w) => ({ text: w.text, start: w.at, code: w.code })))
          out.styles.push({ css, mode, start: i, tag: start })
          i = end + '</style>'.length
        } else if (list.some((a) => a.name === 'verbatim')) {
          // Everything up to </tag> is text: no holes, tags or directives.
          const attr = list.find((a) => a.name === 'verbatim')!
          if (attr.kind !== 'static' || attr.value !== true) fail('CL0025', 'verbatim takes no value', attr.start)
          if (out.imports.some((imp) => imp.name === tag)) fail('CL0025', 'verbatim only works on HTML elements, not components', attr.start)
          let kids: TemplateNode[] = []
          if (!selfClosing && !VOID.has(tag)) {
            // </tag>, in any case and with space before the > (as a formatter may lay it out: #2020)
            const end = new RegExp(`</${tag}\\s*>`, 'giy')
            let close = -1
            for (let j = source.indexOf('</', i); j !== -1; j = source.indexOf('</', j + 2)) { end.lastIndex = j; if (end.test(source)) { close = j; break } }
            if (close === -1) fail('CL0019', `unclosed <${tag} verbatim>`, start)
            kids = [{ type: 'raw', value: source.slice(i, close), start: i }]
            i = end.lastIndex
          }
          nodes.push({ type: 'element', tag, attrs: list.filter((a) => a !== attr), children: kids, start })
        } else {
          openTags.push(tag)
          const kids = selfClosing || VOID.has(tag) ? [] : children({ tag, start })
          openTags.pop()
          nodes.push({ type: 'element', tag, attrs: list, children: kids, start, ...(selfClosing || VOID.has(tag) ? {} : { end: i }) })
        }
        textStart = i
      } else {
        // A run of characters none of the branches above can start at, taken at once: a page of highlighted code is
        // millions of them, and testing each against every branch (and growing the text by one) was most of a parse.
        PLAIN.lastIndex = i + 1
        const end = PLAIN.test(source) ? PLAIN.lastIndex - 1 : source.length
        text += source.slice(i, end)
        i = end
      }
    }
    if (parent) fail('CL0019', parent.block ? `unclosed ${parent.tag} block` : `unclosed <${parent.tag}>`, parent.start)
    flush()
    return nodes
  }

  out.nodes = children()
  // An imported component also answers to its name in kebab case (uiButton or UiButton → <ui-button>): the tree names
  // it by its import, so every later step sees the component. Only a hyphenated form: a one-word import (Button) never
  // takes an HTML element's name.
  const kebab = new Map(out.imports.map((imp): [string, string] => [kebabOf(imp.name), imp.name]).filter(([k, name]) => k !== name && k.includes('-')))
  if (kebab.size) renameTags(out.nodes, kebab)
  // #1915: a name declared twice (two @inputs, an @input and an @model or @context, an @input and a defProps() prop)
  // would be declared twice in the compiled code; an @event twice is ambiguous. #1916: a __cl_ name is the compiler's.
  const line = (at: number) => source.slice(0, at).split('\n').length
  const declaredAt = new Map<string, number>()
  for (const d of [...out.inputs, ...out.contexts].sort((x, y) => x.nameStart - y.nameStart)) {
    // (a prop read as props.name is no local of its own: any name, #1474)
    if (d.name.startsWith('__cl_') && !out.props?.keys.includes(d.name)) fail('CL0026', `"${d.name}": names starting with __cl_ are the compiler's: rename it`, d.nameStart)
    const was = declaredAt.get(d.name)
    if (was !== undefined) fail('CL0002', `"${d.name}" is declared twice: also at line ${line(was)}`, d.nameStart, also(was, 'first declared here'))
    declaredAt.set(d.name, d.nameStart)
  }
  const sent = new Map<string, number>()
  for (const e of [...out.events].sort((x, y) => x.nameStart - y.nameStart)) {
    const was = sent.get(e.name)
    if (was !== undefined) fail('CL0002', `@event "${e.name}" is declared twice: also at line ${line(was)}`, e.nameStart, also(was, 'first declared here'))
    sent.set(e.name, e.nameStart)
  }
  // #830: an @input (or a destructured prop) is a local, so class or 'data-x' can't be one. const props = defProps<T>()
  // reads props.class: the compiler binds such a prop to a __cl_ local (propLocal).
  for (const i of out.inputs) if (!bindable(i.name) && !out.props?.keys.includes(i.name)) fail('CL0008', unbindable(i.name), i.nameStart)
  if (out.attrs?.name === '$attrs') {
    // @attrs fields: a type when the file declares or imports one of that name (before or after it), else a tag
    const a = out.attrs
    if (a.tag && (out.types.some((t) => t.name === a.tag) || out.typeImports.some((t) => typeNames(t.clause).includes(a.tag!)))) {
      out.attrs = { name: a.name, nameStart: a.nameStart, start: a.start, type: a.tag, typeStart: a.tagStart }
    }
    // $attrs is the directive's own name: an input or a script binding of it would be declared twice
    const input = out.inputs.find((x) => x.name === '$attrs')
    if (input) fail('CL0027', '$attrs is the attributes @attrs takes: name this input otherwise', input.nameStart)
    // (a script binding of it: ir.ts, which reads the script's top-level declarations)
  }
  return out
}

const unbindable = (name: string) => {
  const id = /^[A-Za-z_$][\w$]*$/.test(name)
  return `"${name}" can't be a variable name: read it as props${id ? `.${name}` : `['${name}']`}, from const props = defProps<{ ${id ? name : `'${name}'`}: … }>()`
}

/** A name a variable can have in module code: not class, let or yield, nor 'data-x' (nor x=1 or a,b, a pattern). */
export function bindable(name: string): boolean {
  try { return !!parseExpressionAt(`({${name.replace(/[^$\p{ID_Continue}]/gu, '(')}})=>0`, 0, { ecmaVersion: 'latest', sourceType: 'module' }) } catch { return false }
}

/** Local names an import clause binds: `{ a, b as c, type T }` → a, c; `x` → x. */
// Walks a clause's text: quoted names (escapes included: "a\\",b") are copied as they are, comments ({ a /* , */ })
// become a space, and each comma outside both ends a part. Returns the parts as written and the same without comments.
function scan(text: string): { parts: string[]; bare: string[] } {
  const parts: string[] = []
  const bare: string[] = []
  let from = 0
  let plain = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '"' || c === "'") {
      const at = i
      while (++i < text.length && text[i] !== c) if (text[i] === '\\') i++
      plain += text.slice(at, i + 1)
    } else if (c === '/' && (text[i + 1] === '*' || text[i + 1] === '/')) {
      const close = text[i + 1] === '*' ? text.indexOf('*/', i + 2) : text.indexOf('\n', i)
      i = close < 0 ? text.length : text[i + 1] === '*' ? close + 1 : close - 1
      plain += ' '
    } else if (c === ',') {
      parts.push(text.slice(from, i))
      bare.push(plain)
      from = i + 1
      plain = ''
    } else plain += c
  }
  parts.push(text.slice(from))
  bare.push(plain)
  return { parts, bare }
}

// A brace clause's specifiers, as written (comments kept), each with its text without comments to read what it imports.
function specifiers(clause: string): { text: string; bare: string }[] {
  const { parts, bare } = scan(clause.slice(1, -1))
  return parts.map((p, i) => ({ text: p.trim(), bare: bare[i]!.trim() })).filter((p) => p.bare)
}
// An inline type modifier: `type A`, `type A as B`, `type as` (the type named as) and `type as as B`; not `type as B`
// (the value named type, renamed) or a lone `type` (the value named type).
const typeOnly = (spec: { bare: string }) => /^type\s+(?!as\s+(?!as\b)[\w$"'])\S/.test(spec.bare)

/**
 * A data import's clause as JavaScript: without its inline `type` specifiers ({ type A, b } → { b }), as TypeScript
 * leaves them out (#801); null when only those were there, so the import goes too (as @import type). A clause without
 * them stays as written ({} too: the module runs for its side effects).
 */
export function valueClause(clause: string): string | null {
  if (!clause.startsWith('{')) return clause // a default import
  const all = specifiers(clause)
  const kept = all.filter((p) => !typeOnly(p))
  if (kept.length === all.length) return clause
  return kept.length ? `{ ${kept.map((p) => p.text).join(', ')} }` : null
}

export function importNames(clause: string): string[] {
  if (!clause.startsWith('{')) return [clause]
  return specifiers(clause).filter((p) => !typeOnly(p)).map((p) => p.bare.split(/\s+as\s+/).pop()!.trim())
}

/** Renames element tags in place (kebab form → import name), through every kind of block. */
function renameTags(nodes: TemplateNode[], names: Map<string, string>): void {
  for (const n of nodes) {
    if (n.type === 'element') {
      n.tag = names.get(n.tag) ?? n.tag
      renameTags(n.children, names)
    } else if (n.type === 'fill') renameTags(n.children, names)
    else if (n.type === 'if') for (const b of n.branches) renameTags(b.children, names)
    else if (n.type === 'for') {
      renameTags(n.children, names)
      if (n.empty) renameTags(n.empty, names)
    } else if (n.type === 'await') {
      renameTags(n.pending, names)
      if (n.then) renameTags(n.then.children, names)
      if (n.catch) renameTags(n.catch.children, names)
    }
  }
}

/** A component name in kebab case, as a tag: uiButton and UiButton → ui-button, XMLViewer → xml-viewer. */
export function kebabOf(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()
}

/** The named slots a template has (#850): each `<slot name="…">`, in order, once. */
export function slotNames(nodes: TemplateNode[]): string[] {
  const out = new Set<string>()
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(visit)
    if (!v || typeof v !== 'object') return
    const n = v as { type?: string; tag?: string; attrs?: Attr[] }
    if (n.type === 'element' && n.tag === 'slot') {
      const name = n.attrs?.find((a) => a.kind === 'static' && a.name === 'name')
      if (name?.kind === 'static' && typeof name.value === 'string' && name.value) out.add(name.value)
    }
    // Every child list (element children, @if branches, @for rows and empty content, @await's parts), not attributes.
    for (const [k, child] of Object.entries(v)) if (k !== 'attrs' && typeof child === 'object') visit(child)
  }
  visit(nodes)
  return [...out]
}
