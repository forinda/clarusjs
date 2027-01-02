// .tscl → virtual TypeScript for type checking (it never runs). Template expressions are copied verbatim inside
// TypeScript that has the same meaning (@if → if, @for → for…of, a component → an object typed as its Inputs), and
// every copied span is recorded so tsc's errors can be mapped back to the template. Pure: string in, string out.
import { bindable, fragmentRoot, rootNodes } from '../compiler/parse.ts'
import { ARIA, ELEMENT_ATTRS, extendedAttrs, HTML_ATTRS, knownElement, propertyOf, ROLES } from '../compiler/element-attrs.ts'
import { autoImport, type ComponentNames } from '../compiler/components.ts'
import { parseExpressionAt } from 'acorn'
import { routeFromFile, segmentParam } from '../server/handler.ts'
import { folderOf, PAGES, type Folder } from '../server/folders.ts'
import { ClarusError } from '../compiler/errors.ts'
import { TS as tsParser } from '../compiler/strip-types.ts'
import { closest, modifierError, splitEvent } from '../compiler/events.ts'
import { outerIndexIn } from '../compiler/loops.ts'
import { isIsland } from '../compiler/ir.ts'
import { propKey } from '../compiler/shared.ts'
import { FOR_IMPLICIT, ifBranches, parse, type Attr, type ParsedFile, type Script, type TemplateNode, type Transition } from '../compiler/parse.ts'
import { checkScript, formName, handlerAwaits, importedAs, runtimeBindings, scriptDeclarations, handlerFunction, guardCallees, type GuardCall, providesIn, referencesNames, scriptAnnotations, scriptTypeImports, splitImports, usesRuntime } from '../compiler/script.ts'

/**
 * [virtual offset, length, source offset, exact, source length]. Exact spans are verbatim copies (offsets map one to
 * one); other spans stand for a whole template construct (a component's tag, a binding's name): the source length
 * says how much of the template that is. Features: the editor operations a stand-in has (TypeScript 7.1's content mapper
 * bitmask, 1 = hover; none when absent).
 */
/** A stand-in's features: hover only (TypeScript 7.1's content mapper bitmask; measured, #878). */
const HOVER = 1
export type Mapping = [number, number, number, boolean, number?, number?]

/** The name a page's layouts go by in its generated file (#847): their slots, the innermost layout's winning (#850). */
const LAYOUT = '__cl_layout'

// Boolean attributes whose DOM property is spelled differently (the rest match their lowercase name).
// Enumerated attributes whose DOM property happens to be a boolean: the attribute takes strings ("true"/"false").
// #832 P10: the tags with their own event map in lib.dom (the rest: HTMLElementEventMap, or SVGElementEventMap)
// Prototype-free: a tag like constructor isn't a map
const EVENT_MAPS: Record<string, string | undefined> = Object.assign(Object.create(null), { video: 'HTMLVideoElementEventMap', audio: 'HTMLMediaElementEventMap', body: 'HTMLBodyElementEventMap', frameset: 'HTMLFrameSetElementEventMap', svg: 'SVGSVGElementEventMap' })
const ENUMERATED = new Set(['draggable', 'spellcheck', 'translate', 'autocorrect', 'contenteditable'])
const PROPERTY: Record<string, string> = { readonly: 'readOnly', novalidate: 'noValidate', formnovalidate: 'formNoValidate', allowfullscreen: 'allowFullscreen', playsinline: 'playsInline', nomodule: 'noModule', ismap: 'isMap' }

/**
 * `loader`: the module specifier of the page's .load.ts when it exports load(); what it returns is checked against
 * the page's inputs. `componentSuffix`: added to component imports ('.ts' for `clarusjs check`'s generated files; ''
 * for the content mapper, where TypeScript resolves the .tscl file itself). `loaderSpan` is where that check sits in the generated code, so its errors can say so.
 * `componentLoader`: that load() is a layout's or a component's, which may not answer a request (#2145): `answerSpan` is
 * where that's checked, so its error is reported in the .load.ts.
 * `parsed`: the source's shared parse (#887 P4), with `components`' automatic imports added; read only.
 */
/** The names a parameter pattern binds ({ item, index: i, extra = 1, ...rest }, [a, b], props). */
function patternNames(params: string): string[] {
  type P = { type: string; name?: string; properties?: P[]; elements?: (P | null)[]; value?: P; left?: P; argument?: P }
  const names: string[] = []
  const walk = (p: P | null | undefined): void => {
    if (!p) return
    if (p.type === 'Identifier') names.push(p.name!)
    else if (p.type === 'ObjectPattern') for (const prop of p.properties!) walk(prop.type === 'RestElement' ? prop.argument : prop.value)
    else if (p.type === 'ArrayPattern') p.elements!.forEach(walk)
    else if (p.type === 'AssignmentPattern') walk(p.left)
    else if (p.type === 'RestElement') walk(p.argument)
  }
  try {
    walk((parseExpressionAt(`(${params}) => 0`, 0, { ecmaVersion: 'latest' }) as unknown as { params: P[] }).params[0])
  } catch {} // the compiler reports a pattern that isn't one
  return names
}

/** A fill's `{ note = '' }` keys: names with a default, which the slot may not pass (#472). */
function defaultedKeys(params: string): string[] {
  type P = { type: string; computed?: boolean; key?: { type: string; name?: string; value?: unknown }; value?: { type: string }; properties?: P[] }
  try {
    const p = (parseExpressionAt(`(${params}) => 0`, 0, { ecmaVersion: 'latest' }) as unknown as { params: P[] }).params[0]!
    if (p.type !== 'ObjectPattern') return []
    return p.properties!.flatMap((x) => x.type === 'Property' && !x.computed && x.value?.type === 'AssignmentPattern'
      ? [String(x.key!.type === 'Identifier' ? x.key!.name : x.key!.value)] : [])
  } catch { return [] }
}

// The script form's factories: what each hover says (they are compiled away, so these docs live here).
const FACTORY_DOCS: [string, string][] = [
  ['defProps', 'The component\'s inputs, typed by `T`: `const { size = \'md\' } = defProps<{ size?: \'sm\' | \'md\' }>()`. Compiled away; since 0.25.0 (`props()` before). @see https://clarusjs.com/reference/runtime#defprops '],
  ['defModel', 'A two-way value the parent binds with `[(value)]`; written back when assigned: `let value = defModel<string>()`. Since 0.25.0 (`model()` before). @see https://clarusjs.com/reference/runtime#defmodel '],
  ['defEvents', 'The events this component sends, typed by `T`: `const emit = defEvents<{ pick: string }>()`, then `emit(\'pick\', id)`. Since 0.25.0 (`events()` before). @see https://clarusjs.com/reference/runtime#defevents '],
  ['defAttrs', 'The attributes a parent passes, placed where you spread them: `const attrs = defAttrs<\'input\'>()`, then `<input [...]="attrs" />`. Every name the parent writes that is not a prop passes (attribute values only); the root no longer takes them. The type argument (a tag, an element type, any type) types them, on the parent and here. Since 0.41.0. @see https://clarusjs.com/guide/components#placing-passed-attributes-defattrs '],
  ['defContext', 'A value a component around this one provides, read through its key: `const tabs = defContext(tabsKey)`. Since 0.25.0 (`context()` before). @see https://clarusjs.com/reference/runtime#defcontext '],
]

const SIGNAL_CALLS = new Set(['state', 'derived', 'shared'])
// form()'s messages keys besides paths (clarusjs/forms' FLAGS, then its form-level messages)
const FLAGS = "'valueMissing' | 'typeMismatch' | 'patternMismatch' | 'tooLong' | 'tooShort' | 'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' | 'badInput' | 'schema' | 'step' | 'submit'"
type N = { type: string; start: number; end: number; [key: string]: any }

/**
 * `layouts`: a page's folder and config layouts (#847), outermost first, as import specifiers (the plugin's root paths):
 * each top-level @slot fill is the innermost one's with its slot, as the build wraps it (#850).
 */
export function generateTs(source: string, file: string, options: { loader?: string; /** #2145 */ componentLoader?: boolean; componentSuffix?: string; components?: ComponentNames; layouts?: string[]; parsed?: ParsedFile; /** @internal check: the specifier a component import is typed from, when not its own (#2022) */ importOf?: (from: string) => string | undefined } = {}): { code: string; mappings: Mapping[]; loaderSpan?: [number, number]; answerSpan?: [number, number]; fills: Fill[]; events: Fill[] } {
  const parsed = options.parsed ?? parse(source, file)
  const outer = outerIndexIn(parsed.nodes) // an inner @for's $index on an outer list (#585), as the compiler reports it
  if (outer) throw new ClarusError(outer.message, file, source, outer.start)
  // A script is JavaScript (#432): TypeScript-only syntax is the compiler's error here too, not TypeScript's to accept.
  for (const s of [parsed.script, parsed.serverScript]) if (s) checkScript(s.code, file, source, s.start)
  // Components used by name (#458), imported as the build imports them.
  if (options.components && !options.parsed) autoImport(parsed, options.components, file, source)
  const mappings: Mapping[] = []
  const fills: Fill[] = []
  const events: Fill[] = [] // (name) on component tags (#833): where each is, its component and the name
  let code = ''
  const emit = (text: string) => { code += text }
  const factoryNames = new Set<string>() // the factories declared for hovers (below)
  const copy = (text: string, sourceStart: number) => { mappings.push([code.length, text.length, sourceStart, true]); code += text }
  const point = (text: string, sourceStart: number, sourceLength = 1, features = 0) => { mappings.push(features ? [code.length, text.length, sourceStart, false, sourceLength, features] : [code.length, text.length, sourceStart, false, sourceLength]); code += text }
  // Where a trimmed expression starts in the source, searching from `from`.
  const at = (text: string, from: number) => source.indexOf(text, from)
  // #1505: a template expression, each call it tests through __cl_guard (declared at the end, when used). `cond`: the
  // whole expression is tested (an @if's); `statements`: an event handler.
  let guardsUsed = false
  const copyExpr = (text: string, start: number, cond = false, statements = false) => {
    let from = 0
    for (const [at, mark] of guardMarks(guardCallees(text, cond, statements))) {
      if (at > from) copy(text.slice(from, at), start + from)
      emit(mark)
      from = at
      guardsUsed = true
    }
    if (from < text.length || !from) copy(text.slice(from), start + from)
  }
  // ...and as text, for an @if's condition repeated in a handler (guarded()).
  const guardedText = (text: string) => guardMarks(guardCallees(text, true), true).reduceRight((t, [at, mark]) => t.slice(0, at) + mark + t.slice(at), text)
  // A handler's statements; one written as a function (`inc`, `(e) => f(e)`) is called with $event, as it runs (#832).
  const handler = (text: string, start: number) => {
    const f = handlerFunction(text)
    if (!f) return copyExpr(text, start, false, true)
    // Given to an event-callback type, not called: a function that takes no event (() => n++) is a fine handler, an
    // inline one's parameter takes the event's type, and a non-function is an error at it. obj?.save may be missing.
    emit(`__cl_on${f.chain ? 'Maybe' : ''}<typeof $event>(`)
    copyExpr(text.slice(...f.typed), start + f.typed[0])
    emit(')')
  }
  const components = new Map(parsed.imports.map((imp) => [imp.name, imp]))
  const alias = (name: string) => `__cl_I_${name.replace(/-/g, '$')}`

  emit('// Generated by clarusjs for type checking. It never runs.\n')
  // An empty array literal is never[] to TypeScript; scripts are JavaScript (no state<string[]>), so it widens.
  // #779: state<Row>(initial) starts from a readonly input: the state is writable by assignment, and writing it never
  // reaches the input's object (assignments and two-way bindings write a copy; changes in place are warned about).
  // Each with its docs: a hover in the script shows them (these declarations, not the runtime's, are what it reads).
  const script = parsed.script ? splitImports(parsed.script.code, file, source, parsed.script.start) : null
  // #1131: a name the script binds itself (other than the runtime's own import) isn't declared: the compiler's located
  // error says what to do, where TypeScript would only report the two declarations.
  const ownRuntime = new Set(parsed.script && script ? runtimeBindings(parsed.script.code, script.imports).map((d) => d.name) : [])
  if (!ownRuntime.has('state')) {
    emit('/** A reactive value, read and written as a plain variable: `let count = state(0)`, then `count++`. @see https://clarusjs.com/reference/runtime#state */\n')
    emit('declare function state<T>(value: T | __cl_Readonly<T>): T extends never[] ? any[] : T\n')
  }
  if (!ownRuntime.has('derived')) {
    emit('/** A read-only value computed from other state, kept up to date: `const total = derived(() => price * quantity)`. @see https://clarusjs.com/reference/runtime#derived */\n')
    emit('declare function derived<T>(fn: () => T): T\n')
  }
  if (!ownRuntime.has('shared')) {
    emit('/** A store\'s `state()` in this island: read and written as a plain variable, in sync with every island using it. @see https://clarusjs.com/reference/runtime#shared */\n')
    // #884: shared() writes the store and reads its initial: a derived() is an error saying what to pass.
    emit('declare function shared<S>(store: S extends { get(): unknown; set(v: never): void; initial: unknown } ? S : "a state() or from() store, not a derived()"): S extends { get(): infer T } ? T : never\n')
  }
  // defProps() and the other factories are compiled away: declared only for their hover, in a block at the factory's
  // own statement (see copyScript; a global declaration would let the script read the name as a value elsewhere, which
  // nothing compiles), and only those a script calls and doesn't declare itself (factory-shadow: then the name is the
  // script's own). The calls are the parser's (by the call's own name, not the text: not in a comment or a string).
  const scripts = [parsed.serverScript, parsed.script].filter((x): x is Script => !!x)
  const called = new Set(scripts.flatMap((x) => (x.factoryCalls ?? []).map((c) => c.name)))
  const declared = new Set(scripts.flatMap((x) => { try { return scriptDeclarations(x.code).map((d) => d.name) } catch { return [] } }))
  for (const [name] of FACTORY_DOCS) if (called.has(name) && !declared.has(name)) factoryNames.add(name)
  // effect() is used without importing it too (the compiler adds the import); not when the script imports it itself
  if (parsed.script && usesRuntime(parsed.script.code, [], 'effect')) {
    emit('/** Runs `fn` in the browser, and again when the state it read changes; it may return a cleanup. Returns a function that stops it. @see https://clarusjs.com/reference/runtime#effect */\n')
    emit('declare function effect(fn: () => void | (() => void)): () => void\n')
  }
  emit('declare function __cl_use(value: unknown): void\n')
  emit('declare function __cl_default<T>(value: T): Exclude<T, undefined>\n') // #1917: a default, of its input's type (the error at the value)
  emit('declare function __cl_list<L extends Iterable<unknown> | null | undefined>(list: L): NonNullable<L> | []\n') // []: a null list (#842)
  emit('declare const __cl_bool: boolean\n') // a row's $first…: boolean, not narrowed to false
  // @transition (name, options): typed as clarusjs/motion takes them. Declared only where used, so a file without one
  // needs no clarusjs/motion types.
  const transitions = (nodes: TemplateNode[]): boolean => nodes.some((n) => {
    if (n.type === 'if') return !!n.transition || n.branches.some((b) => transitions(b.children))
    if (n.type === 'for') return !!n.transition || transitions(n.children) || (!!n.empty && transitions(n.empty))
    if (n.type === 'await') return !!n.transition || transitions(n.pending) || (!!n.then && transitions(n.then.children)) || (!!n.catch && transitions(n.catch.children))
    return 'children' in n && Array.isArray(n.children) && transitions(n.children as TemplateNode[])
  })
  if (transitions(parsed.nodes)) emit("declare function __cl_transition(name: string, options?: import('clarusjs/motion').TransitionOptions): void\n")
  // [prop] on an element sets an attribute: true → bare, false/null → removed, anything else as text. So a boolean
  // attribute (per the DOM's own types) takes a boolean (a string, even 'false', would switch it on), and any other a
  // primitive (an object would read "[object Object]").
  // (The text type is spelled out, not aliased, so errors name it.)
  const text = 'string | number | boolean | null | undefined'
  // class (#403) takes what classValue does: a string, an array or an object of class names; a toggle ([class.x])
  // is read as true or false, so it takes anything.
  emit(`export type __cl_Class = ${text} | readonly __cl_Class[] | { [name: string]: unknown }\n`)
  // style (#404): a string, an object of properties (or an array of those); one property ([style.x]) takes text.
  emit(`export type __cl_Style = ${text} | readonly __cl_Style[] | { readonly [property: string]: ${text} }\n`)
  // An element spread (#830·P9): its keys are that element's attribute names (the DOM's property names lowercased,
  // without handlers and the ones whose attribute is spelt otherwise: className, htmlFor), each taking what [name]
  // takes; class, style, for, data-* and aria-* too. An element the DOM doesn't know takes anything.
  emit(`type __cl_Spread<T extends string> = T extends keyof HTMLElementTagNameMap ? { [K in keyof HTMLElementTagNameMap[T] as K extends 'className' | 'htmlFor' | 'style' | 'innerHTML' | 'outerHTML' | 'innerText' | 'outerText' | 'textContent' ? never : HTMLElementTagNameMap[T][K] extends ((...a: never[]) => unknown) | null ? never : K extends string ? Lowercase<K> : never]?: HTMLElementTagNameMap[T][K] extends boolean ? K extends string ? Lowercase<K> extends ${[...ENUMERATED].map((a) => `'${a}'`).join(' | ')} ? ${text} : boolean | null | undefined : never : ${text} } & { class?: __cl_Class; style?: __cl_Style; for?: ${text}; [name: \`data-\${string}\`]: unknown; [name: \`aria-\${string}\`]: unknown } & { [K in __cl_HtmlAttr]?: ${text} } : { [name: string]: unknown }\n`)
  // HTML's attribute names (#1711 review): those without a reflected property (itemprop, itemscope) are a spread's too
  emit(`type __cl_HtmlAttr = ${[...HTML_ATTRS].filter((a) => !/^(class|style|for)$/.test(a)).map((a) => `'${a}'`).join(' | ')}\n`)
  emit(`type __cl_AttrOf<T extends string, P extends string> = P extends '...' ? __cl_Spread<T> | null | undefined : P extends 'class' ? __cl_Class : P extends \`class.\${string}\` ? unknown : P extends 'style' ? __cl_Style : T extends keyof HTMLElementTagNameMap ? P extends keyof HTMLElementTagNameMap[T] ? (HTMLElementTagNameMap[T][P] extends boolean ? boolean | null | undefined : ${text}) : ${text} : ${text}\n`)
  emit('declare function __cl_attr<T extends string, P extends string>(value: __cl_AttrOf<T, P>): void\n')
  // A component spread's keys (#830·P2): each one the child takes, else an object type whose one key names the key and
  // the tag (a text type would meet a literal value and reduce the whole object to never). A numeric key is the input
  // of its name ({ 42: x }, '42'); a computed key typed as string (an index signature) and a symbol are skipped, and the
  // literal's other keys still checked (#1875 review).
  emit('declare function __cl_keys<T, N extends string>(): <V extends object | null | undefined>(value: V & NoInfer<V extends object ? { [K in keyof V as K extends symbol ? never : string extends K ? never : number extends K ? never : K extends keyof T ? never : `${K & (string | number)}` extends keyof T ? never : K]: { [M in `${K & (string | number)} is not an input of <${N}>, nor an attribute it passes to its root`]: never } } : unknown>) => V\n')
  // A binding the browser sets as a property (#831): the DOM's type for it; on a custom element, its declared one
  // (an HTMLElementTagNameMap augmentation), else anything.
  emit('declare function __cl_prop<T extends string, P extends string>(value: T extends keyof HTMLElementTagNameMap ? P extends keyof HTMLElementTagNameMap[T] ? HTMLElementTagNameMap[T][P] | null | undefined : unknown : unknown): void\n')
  // #831: ARIA values and roles (a role's first token), bound or written. A value typed wider than a literal passes.
  if (/aria-|role/.test(source)) {
    emit(`export type __cl_Role = ${ROLES.map((r) => JSON.stringify(r)).join(' | ')} | \`doc-\${string}\` | \`graphics-\${string}\`\n`)
    emit(`export type __cl_Aria = { ${Object.entries(ARIA).map(([k, t]) => `"aria-${k}": ${t}`).join('; ')}; role: __cl_Role }\n`)
    emit('export type __cl_Tok<T, A, R> = T extends unknown ? ((R extends 1 ? T extends `${infer F} ${string}` ? F : T : T) extends A ? T : string extends T ? T : number extends T ? T : A) : never\n')
    emit(`declare function __cl_aria<P extends keyof __cl_Aria>(): <T extends ${text}>(value: __cl_Tok<T, __cl_Aria[P] | false | null | undefined, P extends 'role' ? 1 : 0>) => void\n`)
  }
  // [style.x] (#831): a CSS property (font-size, fontSize, -webkit-line-clamp) or a --custom-property.
  emit('export type __cl_Camel<S extends string> = S extends `${infer A}-${infer B}` ? `${A}${Capitalize<__cl_Camel<B>>}` : S\n')
  emit('declare function __cl_css<N extends string>(name: N extends `--${string}` ? N : Uncapitalize<__cl_Camel<N>> extends keyof CSSStyleDeclaration ? N : "a CSS property, or a --custom-property"): void\n')
  // {{ }} in an attribute value (#831): text; a boolean only in class and aria-*.
  emit('declare function __cl_text(value: string | number | null | undefined): void\n')
  // {{ }} as text (#883 S5): anything ({{ }} shows an object as JSON), except a signal, whose fields that would show:
  // a store used without shared(). A zero-argument get() is a signal's (a Map's get takes a key).
  // A writable store can also be bound with shared(); a derived value (get() only) can't (#1303 review)
  // A Promise shows as {} (#2225): awaited first, in load() or with @await
  emit('declare function __cl_show<T>(value: T extends PromiseLike<unknown> ? "a Promise: await it first (in load(), or with @await)" : T extends { get(): unknown; set(v: never): void } ? "a signal: show its value with .get(), or bind it in the script with shared()" : T extends { get(): unknown } ? "a read-only signal: show its value with .get()" : T): void\n')
  // A name the DOM doesn't know is a custom event (a child island's CustomEvent, with its detail).
  // currentTarget is the element the handler is on (an unknown tag: HTMLElement). Helper types are exported only so a
  // file that doesn't use one isn't an unused declaration under noUnusedLocals.
  // $event's type written out, not as a helper type: a hover then shows the event (MouseEvent & { … }), not the helper's
  // name. Each conditional sits in a mapped type over its one key, so TypeScript doesn't check the branch not taken
  // (HTMLElementEventMap['my-event'] would be an error) and indexing them resolves to the type itself.
  const eventType = (type: string, tag: string) => {
    const k = JSON.stringify(type), t = JSON.stringify(tag)
    // The whole type inside both (the tag's, then the event's), so it's built afresh with currentTarget resolved too
    const el = `T extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[T] : T extends keyof SVGElementTagNameMap ? SVGElementTagNameMap[T] : HTMLElement`
    // #832 P10: the element's own event map (a video's enterpictureinpicture, body's hashchange), else an SVG
    // element's, else HTMLElementEventMap
    const m = EVENT_MAPS[tag] ?? '(T extends keyof HTMLElementTagNameMap ? HTMLElementEventMap : T extends keyof SVGElementTagNameMap ? SVGElementEventMap : HTMLElementEventMap)'
    return `{ [K in ${k}]: { [T in ${t}]: (K extends keyof ${m} ? ${m}[K] : CustomEvent) & { target: any; currentTarget: ${el} } }[${t}] }[${k}]`
  }
  emit('export type __cl_El<T extends string> = T extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[T] : T extends keyof SVGElementTagNameMap ? SVGElementTagNameMap[T] : HTMLElement\n')
  for (const t of parsed.typeImports) {
    emit('import type ')
    copy(t.clause, t.clauseStart)
    emit(` from ${JSON.stringify(t.from)}\n`)
  }
  // The layouts around a page (#847): their slots type the page's top-level fills, each by the innermost layout with
  // its slot (#850), as the build routes them.
  const chain = options.layouts?.length && parsed.layout !== 'none' ? options.layouts : []
  const layout = chain.length ? chain.map((l) => l.replace(/^\//, '')) : undefined
  chain.forEach((l, k) => emit(`import type { Slots as ${alias(LAYOUT)}${k}_S } from ${JSON.stringify(options.importOf?.(l) ?? `${l}${options.componentSuffix ?? '.ts'}`)}\n`))
  // default stays the innermost layout's alone (the build never routes it outward: #1732 review)
  // exported: only a page with a top-level @slot fill reads it, and noUnusedLocals never reports an export (#1858)
  if (chain.length) emit(`export type ${alias(LAYOUT)}_S = ${chain.reduce((m, _, k) => (k ? `Omit<${m}, keyof ${alias(LAYOUT)}${k}_S | 'default'> & ${alias(LAYOUT)}${k}_S` : `${alias(LAYOUT)}0_S`), '')}\n`)
  for (const imp of parsed.imports) emit(`import type { Inputs as ${alias(imp.name)}, Island as ${alias(imp.name)}_Is, Models as ${alias(imp.name)}_M, Events as ${alias(imp.name)}_E, Attrs as ${alias(imp.name)}_A, DomEvents as ${alias(imp.name)}_D, DomEventMap as ${alias(imp.name)}_DM, Slots as ${alias(imp.name)}_S } from ${JSON.stringify(options.importOf?.(imp.from) ?? `${imp.from}${options.componentSuffix ?? '.ts'}`)}\n`)
  for (const d of parsed.dataImports) {
    emit('import ')
    copy(d.clause, d.clauseStart)
    emit(` from ${JSON.stringify(d.from)}\n`)
  }
  if (options.loader) emit(`import { load as __cl_load } from ${JSON.stringify(options.loader)}\n`)
  // provide's rules (#465), located like the build's.
  const provides = (!!parsed.script && !!script && providesIn(script, file, source, parsed.script.start).length > 0)
    || (!!parsed.serverScript && providesIn(splitImports(parsed.serverScript.code, file, source, parsed.serverScript.start, true), file, source, parsed.serverScript.start).length > 0)
  if (parsed.script && script) {
    for (const imp of script.imports) {
      // #1129: state(), derived() and shared() it imports itself mean what they do without the import (declared above):
      // blanked (with a comma after), so the declarations stay the only ones.
      const text = importedAs(imp.text, 'clarusjs/runtime').filter((x) => SIGNAL_CALLS.has(x.name))
        .reduce((t, x) => {
          let i = x.end, r = /\s+|\/\*[\s\S]*?(?:\*\/|$)|\/\/.*/y // past spaces and comments to its comma
          while ((r.lastIndex = i, r.test(t))) i = r.lastIndex
          const end = t[i] === ',' ? i + 1 : x.end
          return t.slice(0, x.start) + t.slice(x.start, end).replace(/[^\n]/g, ' ') + t.slice(end)
        }, imp.text)
      copy(text, parsed.script.start + imp.start)
      emit('\n')
    }
    if (parsed.script.ts) {
      // lang="ts": its type-only imports and its top-level types, at the top (@input can use them).
      // (A type that uses a script value, typeof item, isn't among them: it stays in the script, where the value is.)
      for (const t of [...(parsed.script.typeImports ?? []), ...(parsed.script.typeDecls ?? [])]) {
        if (parsed.script.ts.startsWith(t.text, t.start)) copy(t.text, parsed.script.start + t.start)
        else emit(t.text) // import type { C } from …, gathered from `import { b, type C }`
        emit('\n')
      }
    } else for (const line of scriptTypeImports(parsed.script.code)) emit(`${line}\n`) // JSDoc @import
  }
  // <script server> (#430): its imports at the top too (node: allowed: it runs on the server only).
  const serverScript = parsed.serverScript ? splitImports(parsed.serverScript.code, file, source, parsed.serverScript.start, true) : null
  if (parsed.serverScript && serverScript) {
    if (parsed.serverScript.ts) {
      // lang="ts": its type-only imports and top-level types at the top, as for <script lang="ts">
      for (const t of [...(parsed.serverScript.typeImports ?? []), ...(parsed.serverScript.typeDecls ?? [])]) {
        if (parsed.serverScript.ts.startsWith(t.text, t.start)) copy(t.text, parsed.serverScript.start + t.start)
        else emit(t.text)
        emit('\n')
      }
    } else for (const line of scriptTypeImports(parsed.serverScript.code)) emit(`${line}\n`) // JSDoc @import
    for (const imp of serverScript.imports) {
      copy(imp.text, parsed.serverScript.start + imp.start)
      emit('\n')
    }
  }

  // @type: local aliases (not exported: other files see them only through Inputs).
  for (const t of parsed.types) {
    if (t.doc) emit(t.doc + '\n') // the directive's doc: hovers on the type show it
    emit(t.kind === 'interface' ? `interface ${t.name}${t.params ?? ''} ` : `type ${t.name}${t.params ?? ''} = `)
    copy(t.type, t.typeStart)
    emit('\n')
  }

  emit('\nexport interface Inputs {\n')
  // No inputs: one hidden optional member, so Inputs isn't an empty type (which accepts any props unchecked).
  if (!parsed.inputs.length) emit('  __cl_none?: never\n')
  for (const input of parsed.inputs) {
    // its doc: hovers and completions on the prop show it, in this component and where it's used
    if (input.doc) emit(`  ${input.doc}\n`)
    emit('  ')
    copy(propKey(input.name), input.nameStart) // 'data-x' quoted: its quote is where the name starts
    emit(input.default !== undefined || input.optional ? '?: ' : ': ')
    copy(input.type, input.typeStart)
    emit('\n')
  }
  emit('}\n')
  // The inputs a parent may bind two ways ([(name)]): this component's @model ones.
  const models = parsed.inputs.filter((i) => i.model).map((i) => JSON.stringify(i.name))
  emit(`export type Models = ${models.length ? models.join(' | ') : 'never'}\n`)
  // Whether it's an island (#833): its inputs then go to the browser as data. A template error is reported elsewhere.
  let isle = false
  try { isle = isIsland(parsed, file, source) } catch {}
  emit(`export type Island = ${isle}\n`)
  // What it sends its parent (#442): each @event's value type; emit() in its script is typed by them.
  // What a parent may put on its tag besides inputs: the root's attributes and the DOM events from it (#463, #508).
  // A <fragment> root renders no element, so nothing: each attribute or DOM event on its tag is reported.
  const fragment = fragmentRoot(parsed.nodes)
  // @extends tag: that element's attributes too, typed (a declared input of the same name wins).
  // defAttrs<'tag'>() (#825 P5) the same, where the component places them
  const extTag = parsed.extends?.tag ?? parsed.attrs?.tag
  const record = (r: Record<string, string>) => `{ ${Object.entries(r).map(([k, t]) => `${JSON.stringify(k)}?: ${t}`).join('; ')} }`
  const ext = extTag && (parsed.attrs || knownElement(extTag)) ? extendedAttrs(extTag) : null
  // defAttrs<T>() with a type (an element interface, an alias, an imported type): TypeScript reads it, through
  // __cl_AttrsOf (below), since the compiler can't. Any tag defAttrs<'div'>() takes is the global attributes at least.
  // A type that reads a script value (typeof config, or a script type that does: those stay in the script) can't be
  // read out here: the parent's tag is open, as defAttrs()'s alone, and the component's variable is typed by it inside.
  // (declarations only, at a statement's start and followed by = < or {: not `import type T` or `{ type T }`)
  const scriptTypes = parsed.script?.ts ? [...parsed.script.ts.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ').matchAll(/(?:^|[;{}\n])\s*(?:export\s+)?(?:declare\s+)?(?:type|interface)\s+([\w$]+)\s*(?:[=<{]|extends\b)/g)].map((m) => m[1]!) : []
  const hoisted = new Set((parsed.script?.typeDecls ?? []).map((d) => /\b(?:type|interface)\s+([\w$]+)/.exec(d.text)?.[1]))
  const inScript = !!parsed.attrs?.type && (/\btypeof\b/.test(parsed.attrs.type) || scriptTypes.some((n) => !hoisted.has(n) && new RegExp(`(^|[^\\w$])${n.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(parsed.attrs!.type!)))
  const typed = inScript ? undefined : parsed.attrs?.type
  const own = typed ? ' & Omit<__cl_AttrsOf<__cl_AttrsT, Inputs>, keyof Inputs>' : ext ? ` & Omit<${record(ext)}, keyof Inputs>` : parsed.attrs ? ' & { [name: string]: unknown }' : ''
  if (typed) {
    // The type as written, mapped to its place (an unknown name is reported there).
    emit('type __cl_AttrsT = ')
    point(typed, parsed.attrs!.typeStart ?? 0, typed.length)
    emit('\n')
  }
  if (parsed.attrs?.type) {
    // defAttrs<T>() with a type (an element interface, an alias, an imported type): TypeScript reads it, as the
    // compiler can't. A tag name, aliased or not, is that element's. Otherwise: the global attributes and those of each
    // element clarusjs knows that T is (structurally), then T's members. A member of a DOM element T matches is
    // optional (T may match one it doesn't mean: HTMLDivElement & { value } is an HTMLDataElement too), and only an
    // attribute's (lowercase, an attribute value); T's own keep their type and whether they're required, attribute
    // values only (style may be an object), and win over the usual names' types (#1886 review).
    emit('type __cl_DomKeys<T> = { [K in keyof HTMLElementTagNameMap]: T extends HTMLElementTagNameMap[K] ? keyof HTMLElementTagNameMap[K] : never }[keyof HTMLElementTagNameMap]\n')
    emit("type __cl_AttrValue<K, V> = K extends 'style' ? V extends (...args: never[]) => unknown ? never : V : V extends string | number | boolean | null | undefined ? V : never\n")
    emit('type __cl_Own<T, D = __cl_DomKeys<T>> = T extends string ? {} : { [K in keyof T as string extends K ? never : number extends K ? never : K extends D ? never : K]: __cl_AttrValue<K, T[K]> }\n')
    // An index signature (Record<string, string>): what it takes, or a declared prop's value (Omit can't take one name
    // out of an index signature, so a prop's would have to be a string too)
    emit('type __cl_Index<T, I> = T extends string ? {} : string extends keyof T ? { [name: string]: __cl_AttrValue<string, T[string & keyof T]> | I[keyof I] } : {}\n')
    // (a camel-case property under its attribute's name: playsInline is playsinline)
    emit('type __cl_FromDom<T, D> = { [K in keyof T as K extends D ? K extends string ? T[K] extends string | number | boolean | null | undefined ? K extends Lowercase<K> ? K : Lowercase<K> extends __cl_HtmlAttr ? Lowercase<K> : never : never : never : never]?: T[K] }\n')
    emit(`type __cl_Known<T> = ${record(extendedAttrs('div'))} & ${Object.entries(ELEMENT_ATTRS).map(([tag, r]) => `(T extends HTMLElementTagNameMap[${JSON.stringify(tag)}] ? ${record(r)} : {})`).join(' & ')}\n`)
    emit('type __cl_AttrsOf<T, I = {}> = 0 extends 1 & T ? { [name: string]: unknown } : T extends keyof HTMLElementTagNameMap ? __cl_AttrsOf<HTMLElementTagNameMap[T], I> : T extends string ? __cl_Known<T> : __cl_Parts<T, __cl_DomKeys<T>, I>\n')
    emit('type __cl_Parts<T, D, I, O = __cl_Own<T, D>, N = __cl_Known<T>> = Omit<N, keyof O> & Omit<__cl_FromDom<T, D>, keyof N | keyof O> & O & __cl_Index<T, I>\n')
  }
  // A declared input wins over a passed attribute of the same name (#870: an `id: number` input met `id?: string`); so
  // does a member of defAttrs<T>()'s own type.
  emit(`export type Attrs = ${fragment && !parsed.attrs ? '{ __cl_fragment_root_takes_no_attributes?: never }' : `Omit<__cl_Passed, keyof Inputs${typed ? ' | keyof __cl_Own<__cl_AttrsT>' : ''}>${own}`}\n`)
  // #1737: the root element's own event map (a <video>'s enterpictureinpicture), as an element's events are typed (#832 P10)
  const top = rootNodes(parsed.nodes)
  const rootTag = top.length === 1 && top[0]!.type === 'element' ? top[0]!.tag.toLowerCase() : ''
  emit(`export type DomEventMap = ${EVENT_MAPS[rootTag] ?? `__cl_MapOf<${JSON.stringify(rootTag)}>`}\n`)
  emit(`export type DomEvents = ${fragment ? 'never' : '__cl_Bubbling<DomEventMap>'}\n`)
  emit('export interface Events {\n')
  for (const e of parsed.events) {
    if (e.doc) emit(`  ${e.doc}\n`) // its doc: hovers show it
    // The name as written, where it can be (an identifier): it hovers in defEvents<{ name: T }>()
    if (/^[A-Za-z_$][\w$]*$/.test(e.name)) {
      emit('  ')
      copy(e.name, e.nameStart)
      emit(': ')
    } else emit(`  ${JSON.stringify(e.name)}: `)
    if (e.type === 'void') emit('void')
    else copy(e.type, e.typeStart)
    emit('\n')
  }
  emit('}\n')
  // provide(key, value) (#465). It's reserved: a script's own provide clashes with it, as in the build.
  if (provides) emit('declare function provide<T>(key: string | { readonly name: string; readonly __clContext?: T }, value: NoInfer<T>): void\n')
  // defContext(tabsKey): the value's type, from the key
  if (parsed.contexts.length) emit('declare function __cl_context<T>(fallback?: () => T): T\n')
  if (parsed.contexts.some((c) => c.key)) emit('declare function __cl_publicKey(key: { readonly public: true }): void\n')
  if (parsed.contexts.some((c) => c.key)) emit('type __cl_ContextOf<K> = K extends { readonly __clContext?: infer T } ? T : unknown\n')
  if (parsed.events.length) {
    emit('declare const ')
    if (parsed.emitStart !== undefined) copy('emit', parsed.emitStart) // hovers where it's declared, const emit = defEvents<T>()
    else emit('emit')
  }
  if (parsed.events.length) emit(': <K extends keyof Events>(name: K, ...args: Events[K] extends void ? [value?: undefined, info?: { reason?: string; event?: Event }] : [value: Events[K], info?: { reason?: string; event?: Event }]) => boolean\n')
  let loaderSpan: [number, number] | undefined
  let answerSpan: [number, number] | undefined
  if (options.loader && options.componentLoader) {
    // #2145: a layout's or a component's load() can't answer (the server's 500): a Response it may return is an error
    // (one typed any says nothing)
    emit('type __cl_Loads = Awaited<ReturnType<typeof __cl_load>>\ndeclare const __cl_answer: 0 extends 1 & __cl_Loads ? never : Extract<__cl_Loads, globalThis.Response>\n')
    const start = code.length
    emit('const __cl_no_answer: never = __cl_answer')
    answerSpan = [start, code.length]
    emit('; __cl_use(__cl_no_answer)\n')
  }
  if (options.loader) {
    // Params and defaults fill the rest, so load() may return any subset of the inputs, each with the right type.
    // A Response (such as redirect()) is the answer instead of the page: only the rest is checked.
    emit('declare const __cl_loaded: Exclude<Awaited<ReturnType<typeof __cl_load>>, globalThis.Response>\n')
    const start = code.length
    point('const __cl_from_load: Partial<Inputs> = __cl_loaded', 0)
    loaderSpan = [start, code.length]
    emit('; __cl_use(__cl_from_load)')
    emit('\n')
  }
  // Inputs are read-only, all the way down: they belong to the parent (copy one into state() to change it here).
  emit('export type __cl_Readonly<T> = T extends (...args: any[]) => unknown ? T : T extends object ? { readonly [K in keyof T]: __cl_Readonly<T[K]> } : T\n')
  // #833: an island's inputs are sent to the browser as data (runtime/serialize.ts), which a function can't be: what a
  // parent may pass one has each function type replaced by the error, at the input (islandInputMessage).
  emit(`export type __cl_Send<P, I, T extends string> = I extends true ? { [K in keyof P]: P[K] extends infer V ? V extends (...args: any[]) => unknown ? \`${ISLAND_INPUT}<\${T}> is an island: its input \${K & string} can't be a function (an island's inputs are sent to the browser as data). Send an event with defEvents() instead, and listen to it with (name) on the tag\` : V : never } : P\n`)
  emit('declare function __cl_on<E>(handler: (event: E) => unknown): void\ndeclare function __cl_onMaybe<E>(handler: ((event: E) => unknown) | null | undefined): void\n')
  emit('export type __cl_Mutable<T> = T extends (...args: any[]) => unknown ? T : T extends object ? { -readonly [K in keyof T]: __cl_Mutable<T[K]> } : T\n')
  // A child's event value (#442), any for a name it doesn't declare (that's reported once, on the binding).
  // A component's (name): its @event's value, else the DOM event from what it renders (Vue's fallthrough). Only
  // events that bubble: one that doesn't (focus, mouseenter…) would never arrive, so it's reported.
  emit("export type __cl_MapOf<T> = T extends keyof HTMLElementTagNameMap ? HTMLElementEventMap : T extends keyof SVGElementTagNameMap ? SVGElementEventMap : HTMLElementEventMap\n")
  emit("export type __cl_Bubbling<M> = Exclude<keyof M & string, 'focus' | 'blur' | 'mouseenter' | 'mouseleave' | 'pointerenter' | 'pointerleave' | 'load' | 'error' | 'scroll' | 'scrollend' | 'toggle' | 'beforetoggle' | 'loadstart' | 'loadeddata' | 'loadedmetadata' | 'play' | 'pause' | 'ended'>\n")
  emit('export type __cl_Ev<T, M, K> = K extends keyof T ? T[K] : K extends keyof M ? M[K] : any\n')
  emit('export type __cl_EvName<E, D, N> = N extends keyof E | D ? N : `${keyof E & string}`\n') // spelled out, not keyof Events
  emit('export type __cl_SlotOf<S, K extends string> = K extends keyof S ? S[K] : any\n')
  // A fill's name must be one of the component's slots (#862): its render throws on any other.
  emit('declare function __cl_fill<S>(): <K extends keyof S & string>(name: K) => void\n')
  emit('export type __cl_Use<E> = ((el: E) => unknown) | readonly ((el: E) => unknown)[]\n')
  // A passed style takes what an element's [style] does (#825): a string, an object, or an array of those. Spelled out
  // one level deep, not as the recursive __cl_Style: __cl_Readonly on the tag's props would never end.
  emit("type __cl_StylePart = string | number | boolean | null | undefined | { [property: string]: string | number | boolean | null | undefined }\n")
  emit('export type __cl_PassedStyle = __cl_StylePart | readonly (__cl_StylePart | readonly unknown[])[]\n')
  // What a parent may pass a component as attributes for its root (#463): the names passed() in runtime/attrs.ts keeps.
  emit('export type __cl_Passed = { class?: unknown; id?: string; role?: string; tabindex?: string | number; hidden?: boolean; lang?: string; dir?: string; style?: __cl_PassedStyle; [k: `data-${string}`]: unknown; [k: `aria-${string}`]: unknown }\n')
  // What a test imports from this component (#894): its server side's render (x.tscl in node, x.tscl?render), its
  // browser side's attach (x.tscl in a DOM environment). Declared under generated names: a script may import its own.
  // props may be left out when none is required, as the runtime defaults them to {} (#1873 review)
  emit('declare function __cl_render(...args: [...({} extends Inputs & Attrs ? [props?: Inputs & Attrs] : [props: Inputs & Attrs]), slots?: { [name: string]: string | ((data: any, cx?: any) => string) }, options?: { class?: string }]): string | Promise<string>\n')
  emit('declare function __cl_attach(root: Element, props: object, state?: object): ((props: object) => void) | void\n')
  emit('export { __cl_render as render, __cl_attach as attach }\n')
  // A <script server> may await at the top level: the check function is async then, as render is.
  const awaits = !!parsed.serverScript && /\bawait\b/.test(parsed.serverScript.code)
  emit(`\nexport default ${awaits ? 'async ' : ''}function __cl_check(__cl_props: __cl_Readonly<Inputs>) {\n`)
  // Inputs are constants; @model inputs may be written (the write goes to the parent), so they are `let`.
  // #830: with const props = defProps<T>(), a name the script declares itself (const { tone, ...rest } = props) is its own,
  // and one no variable can have (class) is read only as props.class.
  const inputs = parsed.inputs.filter((x) => !(parsed.props?.keys.includes(x.name) && (declared.has(x.name) || !bindable(x.name))))
  for (const [keyword, list] of [['const', inputs.filter((x) => !x.model)], ['let', inputs.filter((x) => x.model)]] as const) {
    if (!list.length) continue
    emit(`  ${keyword} { `)
    list.forEach((input, i) => {
      if (i) emit(', ')
      // #878 P4: the local is a second symbol at the prop's place (the Inputs member, mapped exactly, is the first).
      // Mapped exactly, renaming the local wrote "name: renamed" over the declaration; now no rename lands there: the
      // key isn't mapped, and where a pattern names the variable (const { name } = defProps<T>()) it only hovers. The
      // language server renames the prop, its reads and its call sites (packages/language-server/src/props.ts).
      emit(input.name)
      if (input.bindingStart !== undefined) {
        emit(': ')
        point(input.name, input.bindingStart, input.name.length, HOVER)
      }
      if (input.default !== undefined && input.defaultStart !== undefined) {
        emit(` = __cl_default<Inputs[${JSON.stringify(input.name)}]>(`) // #1917: of its type, not widening the local's
        copy(input.defaultTs ?? input.default, input.defaultStart) // as written: TypeScript checks it
        emit(')')
      }
    })
    emit(' } = __cl_props;\n')
    // An input the template doesn't read isn't an unused variable of this generated code.
    emit(`  __cl_use([${list.map((x) => x.name).join(', ')}]);\n`)
  }
  // #1917: a prop read only as props.name (no local of its own) has its default checked on its own
  for (const input of parsed.inputs) {
    if (inputs.includes(input) || input.default === undefined || input.defaultStart === undefined) continue
    emit(`  __cl_default<Inputs[${JSON.stringify(input.name)}]>(`)
    copy(input.defaultTs ?? input.default, input.defaultStart)
    emit(');\n')
  }
  // defModel(() => d, { get, set }) (#833·8): as written, at its place, each a function of the model's type
  for (const input of parsed.inputs) {
    if (input.optionsTs === undefined || input.optionsStart === undefined) continue
    emit('  __cl_use((')
    copy(input.optionsTs, input.optionsStart)
    emit(`) satisfies { get?: (v: ${input.type}) => ${input.type}; set?: (v: ${input.type}) => ${input.type} });\n`)
  }
  if (parsed.props) {
    // defProps<T>(): read as props.name; a prop with a default is always there.
    const defaulted = parsed.inputs.filter((i) => parsed.props!.keys.includes(i.name) && i.default !== undefined).map((i) => JSON.stringify(i.name))
    const keys = parsed.props.keys.map((k) => JSON.stringify(k)).join(' | ') || 'never'
    const d = defaulted.join(' | ') || 'never'
    emit('  const ')
    copy(parsed.props.name, parsed.props.nameStart) // hovers where it's declared, const props = defProps<T>()
    emit(`: __cl_Readonly<Omit<Pick<Inputs, ${keys}>, ${d}> & Required<Pick<Inputs, ${d}>>> = __cl_props as any;\n  __cl_use(${parsed.props.name});\n`)
  }
  if (parsed.attrs) {
    // defAttrs() (#825 P5): what the parent passed, as its tag types it
    emit('  const ')
    copy(parsed.attrs.name, parsed.attrs.nameStart)
    // Typed by its tag or type when it has one; defAttrs() alone stays open.
    if (inScript) {
      emit(': Readonly<Omit<__cl_Passed, keyof Inputs> & Omit<__cl_AttrsOf<')
      copy(parsed.attrs.type!, parsed.attrs.typeStart ?? 0)
      emit(`, Inputs>, keyof Inputs>> = __cl_props as any;\n  __cl_use(${parsed.attrs.name});\n`)
    } else emit(`: ${parsed.attrs.type || parsed.attrs.tag ? 'Readonly<Attrs>' : 'Readonly<Record<string, any>>'} = __cl_props as any;\n  __cl_use(${parsed.attrs.name});\n`)
  }
  // @context (#465): typed like an input, read from the components around this one.
  // An island reads context only through a public key (its value is written into the page): a type error at the key.
  // (as the compiler decides it, isIsland: a script that only makes ids, const id = useId(), is not one)
  for (const c of parsed.contexts) {
    if (isle && c.key) {
      emit('  __cl_publicKey(')
      copy(c.key, c.typeStart)
      emit(')\n')
    }
    if (c.doc) emit(`  ${c.doc}\n`) // its doc: hovers on the context show it
    emit('  const ')
    copy(c.name, c.nameStart)
    emit(': ')
    copy(c.type, c.typeStart)
    // The fallback is checked against the type, but isn't the value: a provider may give any value of the type
    // (`= 'light'` would narrow a 'light' | 'dark' context to 'light').
    emit(` = __cl_context<${c.type}>(`) // T given, not inferred from the fallback
    if (c.default !== undefined && c.defaultStart !== undefined) {
      emit('() => (')
      copy(c.defaultTs ?? c.default, c.defaultStart)
      emit(')')
    }
    emit(');\n')
  }
  if (parsed.contexts.length) emit(`  __cl_use([${parsed.contexts.map((c) => c.name).join(', ')}]);\n`)
  // $slots: whether each of this component's slots was given content (the compiler's, unless the script names its own).
  if (!declared.has('$slots')) {
    const names = new Set<string>()
    const find = (list: TemplateNode[]): void => list.forEach((n) => {
      if (n.type === 'element') {
        if (n.tag === 'slot') { const a = n.attrs.find((x) => x.kind === 'static' && x.name === 'name'); names.add(a && a.kind === 'static' && typeof a.value === 'string' ? a.value : 'default') }
        find(n.children)
      } else if (n.type === 'if') ifBranches(n).forEach((b) => find(b.children))
      else if (n.type === 'for') { find(n.children); find(n.empty ?? []) }
      else if (n.type === 'await') { find(n.pending); find(n.then?.children ?? []); find(n.catch?.children ?? []) }
      else if (n.type === 'fill') find(n.children)
    })
    find(parsed.nodes)
    emit(`  const $slots: { ${[...names].map((n) => `readonly ${JSON.stringify(n)}: boolean`).join('; ')} } = null!; __cl_use([$slots]);\n`)
  }
  // A script in verbatim pieces: its imports (already at the top) are blanked, and untyped parameters annotated.
  const copyScript = (from: Script, split: { imports: { text: string; start: number }[]; body: string }) => {
    let body = split.body
    // lang="ts": the TypeScript as written, wherever the JavaScript is (same positions). What moved to the top is a
    // blank cut, so the pieces around it stay verbatim copies (hovers need those).
    const moved = from.ts ? [...(from.typeImports ?? []), ...(from.typeDecls ?? [])].filter((t) => from.ts!.startsWith(t.text, t.start)) : []
    // defProps()/defModel()/defEvents() statements: declared above, from what they stand for
    // (in JavaScript, #734, the code already has them as spaces: the cut is the same length)
    for (const [s, e] of from.factories ?? []) moved.push({ text: (from.ts ?? from.code).slice(s, e), start: s })
    // ...but the factory's name stays, as `void defProps;` at its place, so it hovers with its docs (declared there).
    const named = new Map<number, { name: string; at: number; typeArgs?: [number, number] }>() // statement start → its factory call's name, where it is
    for (const [s, e] of from.factories ?? []) {
      const call = from.factoryCalls?.find((c) => c.start >= s && c.start < e && factoryNames.has(c.name))
      if (call) named.set(s, { name: call.name, at: call.start, ...(call.typeArgs ? { typeArgs: call.typeArgs } : {}) })
    }
    if (from.ts) body = body.split('').map((c, i) => (c === from.code[i] ? from.ts![i]! : c)).join('') // UTF-16 code units, as positions are
    const cuts: { at: number; end: number; text: string; factory?: { name: string; at: number; typeArgs?: [number, number] } }[] = [
      ...moved.map((t) => ({ at: t.start, end: t.start + t.text.length, text: t.text.replace(/[^\n]/g, ' '), factory: named.get(t.start) })),
      // `export` on a type that stays here (export type Row = typeof item): the keyword can't be inside the check function
      ...(from.ts ? (from.stayingExports ?? []).map((at) => ({ at, end: at + 'export'.length, text: '      ' })) : []),
      ...split.imports.map((imp) => ({ at: imp.start, end: imp.start + imp.text.length, text: imp.text.replace(/[^\n]/g, ' ') })), // at the top already
      ...(from.ts ? [] : scriptAnnotations(from.code).map((e) => ({ ...e, end: e.at }))), // TypeScript types itself
    ].sort((a, b) => a.at - b.at)
    // #1505: a call the script tests (`if (isGroup(props.entry)) … else props.entry.href`) goes through __cl_guard too,
    // so a guard narrows a readonly input on its false side, as in the template
    const callees = guardCallees(from.code, false, true)
    const copyGuarded = (a: number, b: number) => {
      for (const [at, mark] of guardMarks(callees.filter(([s, e]) => s >= a && e <= b))) {
        if (at > a) copy(body.slice(a, at), from.start + a)
        emit(mark)
        a = at
        guardsUsed = true
      }
      if (b > a) copy(body.slice(a, b), from.start + a)
    }
    let pos = 0
    for (const cut of cuts) {
      if (cut.at > pos) copyGuarded(pos, cut.at)
      if (cut.factory) {
        const doc = FACTORY_DOCS.find(([n]) => n === cut.factory!.name)![1]
        emit(`;{\n/** ${doc} */\nfunction ${cut.factory.name}<__cl_T = unknown>(...__cl_args: unknown[]): unknown { return undefined } void `)
        copy(cut.factory.name, from.start + cut.factory.at) // verbatim: it hovers (and renames) as written
        // its type argument as written (#1715): what it names is used, and hovers there
        const ta = cut.factory.typeArgs
        // (defAttrs<T>()'s is __cl_AttrsT's, mapped there: one report of a name it can't find)
        if (ta && from.ts && !(cut.factory.name === 'defAttrs' && parsed.attrs?.type)) copy(from.ts.slice(ta[0], ta[1]), from.start + ta[0])
        emit('; }')
      }
      emit(cut.text)
      pos = Math.max(pos, cut.end)
    }
    if (body.length > pos) copyGuarded(pos, body.length)
    emit('\n;\n') // the script may end without a semicolon; what follows must not continue its last statement
  }
  if (parsed.serverScript && serverScript) copyScript(parsed.serverScript, serverScript)
  if (parsed.script && script) copyScript(parsed.script, script)
  // #1758: `const f = form(values, { messages: { … } })`: each key is one of the values' paths, a validity flag, schema
  // or step, so a misspelt one is an excess property at the key (the forms types take any string there)
  const formFn = script && formName(script.imports.map((i) => i.text))
  if (formFn) {
    let body: N[] = []
    try { body = (tsParser.parse(parsed.script!.ts ?? parsed.script!.code, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as { body: N[] }).body } catch { /* the compiler reports it */ }
    for (const d of body.flatMap((s) => (s.type === 'ExportNamedDeclaration' ? s.declaration : s)?.declarations ?? [])) {
      const msgs = d.init?.type === 'CallExpression' && d.init.callee.name === formFn && d.id.type === 'Identifier'
        ? d.init.arguments[1]?.properties?.find((p: N) => !p.computed && (p.key?.name ?? p.key?.value) === 'messages')?.value : undefined
      if (msgs?.type !== 'ObjectExpression' || msgs.properties.some((p: N) => p.type !== 'Property' || p.computed)) continue
      // one object per key: tsc reports one excess property per literal
      for (const p of msgs.properties) {
        emit(`  ;((__cl_m: { [K in (typeof ${d.id.name} extends import('clarusjs/forms').Form<infer T> ? import('clarusjs/forms').Path<T> : string) | ${FLAGS}]?: 0 }) => __cl_use(__cl_m))({ `)
        copy(source.slice(parsed.script!.start + p.key.start, parsed.script!.start + p.key.end), parsed.script!.start + p.key.start)
        emit(': 0 });\n')
      }
    }
  }

  const use = (expr: string, start: number) => {
    emit('  __cl_use((')
    copy(expr, at(expr, start))
    emit('));\n')
  }
  const aria = (name: string) => { const n = name.toLowerCase(); return n === 'role' || (n.startsWith('aria-') && Object.hasOwn(ARIA, n.slice(5))) }
  const attrValueStart = (a: Attr) => a.start + a.name.length + (a.kind === 'static' || a.kind === 'interp' ? 2 : a.kind === 'model' ? 6 : 4)
  // [(x)]="path": the path must be assignable (a state variable or a property path; not a read-only input).
  // The conditions of the @if branches around the current node. A handler or write-back is a function, and TypeScript
  // drops the narrowing of a variable that can change inside functions, so each repeats them, on a line of its own
  // under @ts-ignore: the condition's errors are reported once, where it's written (this copy has no place in the
  // template), and what follows on the next line is checked as usual.
  const guards: string[] = []
  const guarded = () => {
    if (guards.length) emit(`\n    // @ts-ignore\n    if (${guards.join(' && ')})\n    `)
  }
  // A model is the parent's value: [(x)]="value.street" (or value[$index].street, for a list) in the template writes it
  // back copy-on-write, with that field changed, so a binding may write inside a model; a script's value.street = …
  // stays an error (#219), and so does a read-only input's inside.
  const modelRoots = new Set(parsed.inputs.filter((i) => i.model).map((i) => i.name))
  // A @for item or @await name hiding defAttrs()'s variable: a spread of it is then checked as any (#1886 review)
  let attrsHidden = 0
  const hidesAttrs = (names: string[]) => !!parsed.attrs && names.some((t) => new RegExp(`(^|[^\\w$])${parsed.attrs!.name.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(t))
  const rootOf = (expr: string) => /^\s*([A-Za-z_$][\w$]*)/.exec(expr)
  // `value`: what the binding writes, when it's known here (a radio's static value, #267); else itself (writable?).
  // A binding's path, written: inside a model (value.street) through a mutable view of it, the write going to the parent
  // (an element's binding and a component's alike, #1826); anything else as written, so a read-only input is refused.
  const modelTarget = (expr: string, start: number, write: (text: string, start: number) => void = copy) => {
    const root = rootOf(expr)
    if (root && modelRoots.has(root[1]!) && root[0].length < expr.trimEnd().length) {
      emit('(')
      copy(root[0], start)
      emit(` as __cl_Mutable<typeof ${root[1]}>)`)
      write(expr.slice(root[0].length), start + root[0].length)
    } else write(expr, start)
  }
  const writable = (a: Attr & { expr: string }, value?: string) => {
    emit('  ;(() => { ')
    guarded()
    // With a known value the target is written bare, so an error lands on it (a parenthesis would be unmapped).
    emit(value === undefined ? '(' : '')
    const start = at(a.expr, attrValueStart(a))
    const target = () => modelTarget(a.expr, start)
    target()
    emit(value === undefined ? ') = (' : ' = (')
    // Read through the same cast: a list inside a model reads as readonly string[], which the mutable target refuses.
    if (value === undefined) target()
    else emit(value)
    emit(') });\n')
  }

  let owner: string | undefined = layout ? LAYOUT : undefined // the component whose @slot fills are being visited
  const slotVars: [string, string][] = [] // each <slot>'s name and the var holding what it passes

  /** @transition (name, options) around an @if, @for or @await: a typed call, mapped to the arguments as written. */
  const transitionCall = (tr: Transition | undefined) => {
    if (!tr) return
    emit('  __cl_transition(')
    if (tr.name !== null) copy(tr.name, tr.nameStart)
    else emit("'cl'")
    if (tr.options !== null) { emit(', '); copy(tr.options, tr.optionsStart) }
    emit(')\n')
  }
  function visit(node: TemplateNode): void {
    switch (node.type) {
      case 'text':
      case 'raw':
        return
      case 'expr':
        emit('  __cl_show((')
        copyExpr(node.expr, at(node.expr, node.start + 2))
        emit('));\n')
        return
      case 'fill': {
        // A fill that receives the slot's data (#455) names it as a parameter, typed by what the child's <slot> with
        // that name passes (#472): any when the child has no such slot.
        const of = owner
        owner = undefined
        if (of) {
          // Its name, mapped to the quoted name as written; check's message says which slots there are.
          const quote = /@slot\s*\(\s*/y
          quote.lastIndex = node.start
          const nameAt = quote.test(source) ? quote.lastIndex : node.start
          emit(`  __cl_fill<${alias(of)}_S>()(`)
          fills.push({ at: code.length, owner: of === LAYOUT ? (layout!.length > 1 ? `its layouts ${layout!.slice(0, -1).join(', ')} and ${layout!.at(-1)}` : `its layout ${layout![0]}`) : `<${of}>`, name: node.name })
          point(JSON.stringify(node.name), nameAt, node.name.length + 2)
          emit(')\n')
        }
        if (node.params !== undefined) {
          // As an array pattern: any parameter list is one ({ item }, ...args), as the fill's (params) => ….
          const slot = of ? `__cl_SlotOf<${alias(of)}_S, ${JSON.stringify(node.name)}>` : 'any'
          // A name with a default that the slot doesn't pass is any (the default, unchecked), not reported. One it
          // passes keeps the slot's type.
          const own = defaultedKeys(node.params).map((k) => `${JSON.stringify(k)}?: any`)
          const data = own.length && of ? `${slot} & Omit<{ ${own.join('; ')} }, keyof ${slot}>` : slot
          emit('  { const [')
          copy(node.params, node.paramsStart!) // mapped: an error in a parameter (a default that doesn't fit) lands on it
          emit(`]: [${data}, ...any[]] = null!; __cl_use([${patternNames(node.params).join(', ')}])\n`)
          const hides = hidesAttrs(patternNames(node.params))
          if (hides) attrsHidden++
          node.children.forEach(visit)
          if (hides) attrsHidden--
          emit('  }\n')
        } else node.children.forEach(visit)
        owner = of
        return
      }
      case 'if':
        transitionCall(node.transition)
        node.branches.forEach((b, i) => {
          if (b.cond === null) emit('  else {\n')
          else {
            emit(i === 0 ? '  if ((' : '  else if ((')
            copyExpr(b.cond, at(b.cond, b.condStart), true)
            emit(')) {\n')
          }
          // This branch runs when every earlier condition is false and its own is true.
          const earlier = node.branches.slice(0, i).map((x) => `!(${guardedText(x.cond!)})`)
          guards.push([...earlier, ...(b.cond === null ? [] : [`(${guardedText(b.cond)})`])].join(' && ') || 'true')
          b.children.forEach(visit)
          guards.pop()
          emit('  }\n')
        })
        // #1315: @placeholder, checked as a block of its own
        if (node.placeholder) { emit('  {\n'); node.placeholder.children.forEach(visit); emit('  }\n') }
        return
      case 'await': {
        transitionCall(node.transition)
        // The expression is checked once; @then's name is what it resolves to, @catch's an unknown error (#430).
        emit('  { const __cl_aw = (')
        copy(node.expr, at(node.expr, node.exprStart))
        emit(');\n')
        emit('  {\n')
        node.pending.forEach(visit)
        emit('  }\n')
        for (const [b, type] of [[node.then, 'Awaited<typeof __cl_aw>'], [node.catch, 'any']] as const) {
          if (!b) continue
          emit('  { const ')
          copy(b.name, b.nameStart)
          emit(`: ${type} = null!; __cl_use(${b.name})\n`)
          const outer = guards.splice(0) // inside, its name shadows outer ones (as a @for item does)
          guards.push(...outer.filter((g) => !referencesNames(g, new Set([b.name]))))
          const hadModel = modelRoots.delete(b.name) // and a model's: writing inside it is no model write
          const hides = hidesAttrs([b.name])
          if (hides) attrsHidden++
          b.children.forEach(visit)
          if (hides) attrsHidden--
          if (hadModel) modelRoots.add(b.name)
          guards.splice(0, guards.length, ...outer)
          emit('  }\n')
        }
        emit('  }\n')
        return
      }
      case 'for': {
        transitionCall(node.transition)
        emit('  for (const ')
        copy(node.item, node.itemStart)
        // #842: a missing list renders @empty, as an empty one does (the runtime reads list ?? [])
        emit(' of __cl_list(')
        copy(node.list, node.listStart)
        emit(')')
        // The row's implicit names: $index and $count numbers; $first, $last, $even, $odd booleans.
        emit(') {\n    const $index: number = 0, $count: number = 0, $first = __cl_bool, $last = __cl_bool, $even = __cl_bool, $odd = __cl_bool; __cl_use([$index, $count, $first, $last, $even, $odd])\n')
        // let s = $index (#585): the same value under its own name.
        for (const a of node.aliases) emit(`    const ${a.name} = ${a.of}; __cl_use(${a.name})\n`)
        if (node.track !== null) use(node.track, node.trackStart)
        // Inside the loop its item (and $index) shadow outer names: a condition about an outer `row` must not be
        // repeated where `row` is the loop's.
        const outer = guards.splice(0)
        guards.push(...outer.filter((g) => !referencesNames(g, new Set([node.item, ...FOR_IMPLICIT, ...node.aliases.map((a) => a.name)]))))
        // The item hides a model of the same name (the compiler binds rows by index: value[$index].street).
        const item = node.item.trim()
        const hadItem = modelRoots.delete(item)
        const hides = hidesAttrs([node.item, ...node.aliases.map((a) => a.name)])
        if (hides) attrsHidden++
        node.children.forEach(visit)
        if (hides) attrsHidden--
        if (hadItem) modelRoots.add(item)
        guards.splice(0, guards.length, ...outer)
        emit('  }\n')
        if (node.empty) {
          emit('  {\n')
          node.empty.forEach(visit)
          emit('  }\n')
        }
        return
      }
      case 'element': {
        const component = components.get(node.tag)
        if (component) {
          // An object literal typed as the child's Inputs: unknown props are excess properties, missing ones are
          // reported on the variable, which maps to the tag.
          emit('  { const ')
          point('__cl_p', node.start, node.tag.length + 1) // the tag: `<card`
          // a child reads its inputs only, so readonly values fit; #463: attributes too; #833: no functions to an island
          emit(`: __cl_Readonly<__cl_Send<${alias(node.tag)}, ${alias(node.tag)}_Is, ${JSON.stringify(node.tag)}> & ${alias(node.tag)}_A> = { `)
          // A spread (#406) first: it must provide the required inputs the tag doesn't write (TypeScript doesn't check a
          // spread's extra keys).
          // #830·P2: an object literal goes through __cl_keys, so a key the child doesn't take (neither an input nor an
          // attribute it passes to its root) is reported at the key, as one written alone is. A value (a record with
          // more fields than the child takes: <post-card [...]="post" />) passes, as on an element.
          for (const a of node.attrs) {
            if (a.kind !== 'prop' || a.name !== '...') continue
            const literal = a.expr.trim().startsWith('{')
            emit(literal ? `...__cl_keys<__cl_Send<${alias(node.tag)}, ${alias(node.tag)}_Is, ${JSON.stringify(node.tag)}> & ${alias(node.tag)}_A, ${JSON.stringify(node.tag)}>()(` : '...(')
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('), ')
          }
          // #825 P1: the class and style forms fold into one class and one style: one key each, the toggles, [style.x]
          // and any further source checked as expressions after the object.
          const seen = new Set<string>()
          const folded: Extract<typeof node.attrs[number], { kind: 'prop' }>[] = []
          for (const a of node.attrs) {
            const styling = /^(class|style)(\.|$)/.exec(a.name)
            if (a.kind === 'prop' && styling && (styling[2] || seen.has(styling[1]!))) { folded.push(a); continue }
            if (styling && a.kind !== 'event') seen.add(styling[1]!)
            // Static attributes (#463) are props too, for the child's root: id="x", data-test, aria-…
            // class (written or with {{ }}) lands on the root too: only its presence is checked.
            if (a.name === 'class' && (a.kind === 'static' || a.kind === 'interp')) {
              copy(a.name, a.start)
              emit(': undefined, ')
              continue
            }
            if (a.kind === 'static' && a.name !== 'attach') {
              // my-thing="d": quoted, the quotes pointing at the name, so an error at the key has a place (as [aria-x] below)
              if (/^[A-Za-z_$][\w$]*$/.test(a.name)) copy(a.name, a.start)
              else point(JSON.stringify(a.name), a.start, a.name.length)
              emit(': ')
              if (a.value === true) point('true', a.start, a.name.length)
              else point(JSON.stringify(a.value), a.start + a.name.length + 1, a.value.length + 2) // the quoted value
              emit(', ')
              continue
            }
            if ((a.kind !== 'prop' && a.kind !== 'model') || a.name === '...') continue
            // [aria-controls]: quoted, the quotes mapped over the brackets, so an error at the key has a place
            if (/^[A-Za-z_$][\w$]*$/.test(a.name)) copy(a.name, a.start + (a.kind === 'model' ? 2 : 1))
            else copy(JSON.stringify(a.name), a.start + (a.kind === 'model' ? 1 : 0))
            emit(': (')
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('), ')
          }
          emit('}; __cl_use(__cl_p) }\n')
          for (const a of folded) {
            emit('  ;(')
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit(');\n')
          }
          for (const a of node.attrs) {
            if (a.kind !== 'model') continue
            // [(x)] needs @model x in the child.
            emit('  { const ')
            point('__cl_m', a.start, a.name.length + 4) // the binding: `[(open)]` (TypeScript reports a wrong initializer at the variable's name)
            emit(`: ${alias(node.tag)}_M = ${JSON.stringify(a.name)}; __cl_use(__cl_m) }\n`)
            // What the child writes back (its model's type; a default only makes the input optional) must fit the
            // target, and the target must be writable.
            emit('  ;(() => { ') // no parentheses around the path: TypeScript reports the assignment at its left side
            guarded()
            modelTarget(a.expr, at(a.expr, attrValueStart(a)), copyExpr)
            emit(` = (undefined as unknown as Exclude<${alias(node.tag)}[${JSON.stringify(a.name)}], undefined>) });\n`)
          }
          for (const a of node.attrs) {
            if (a.kind !== 'event') continue
            // (name) is the child's @event (#442; $event its value, $info the rest) or a DOM event on what it renders.
            const name = JSON.stringify(a.name)
            emit('  { const ')
            events.push({ at: code.length, owner: `<${node.tag}>`, name: a.name })
            point('__cl_ev', a.start, a.name.length + 2) // the binding's name: `(change)`
            // A name it doesn't have is reported against its own events only (#833), not every DOM event's.
            emit(`: __cl_EvName<${alias(node.tag)}_E, ${alias(node.tag)}_D, ${name}> = ${name}; __cl_use(__cl_ev) }\n`)
            emit(`  ;(${handlerAwaits(a.expr) ? 'async ' : ''}($event: __cl_Ev<${alias(node.tag)}_E, ${alias(node.tag)}_DM, ${name}>, $info: { reason?: string; event?: Event; cancel(): void }) => { `)
            guarded()
            emit('{ ')
            handler(a.expr, at(a.expr, attrValueStart(a)))
            emit(' } __cl_use([$event, $info]) });\n') // used, for noUnusedParameters: a handler may read neither (#769)
          }
          const outer = owner
          owner = node.tag // its @slot fills are typed by its slots
          // Content outside any @slot fills its default slot (#1964): one it hasn't is reported, at the content, as a fill is
          const content = node.children.find((c) => c.type !== 'fill' && (c.type !== 'text' || c.value.trim()))
          if (content) {
            emit(`  __cl_fill<${alias(node.tag)}_S>()(`)
            fills.push({ at: code.length, owner: `<${node.tag}>`, name: 'default', content: true })
            point('"default"', content.start + (content.type === 'text' ? content.value.length - content.value.trimStart().length : 0), 1)
            emit(')\n')
          }
          node.children.forEach(visit)
          owner = outer
          return
        }
        if (node.tag === 'slot') {
          // What this slot passes its fill (#472): a var, so it's in scope at the end, where Slots is read from.
          const name = node.attrs.find((a) => a.kind === 'static' && a.name === 'name')
          const key = name?.kind === 'static' && typeof name.value === 'string' ? name.value : 'default'
          const v = `__cl_slot_${slotVars.length}`
          slotVars.push([key, v])
          emit(`  var ${v} = { `)
          for (const a of node.attrs) {
            if (a.kind !== 'prop') continue
            emit(`${JSON.stringify(a.name)}: (`)
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('), ')
          }
          emit('};\n')
        }
        for (const a of node.attrs) {
          if (a.kind === 'model') {
            use(a.expr, attrValueStart(a))
            // A radio in a group writes its own value: check that value against the bound type.
            const type = node.attrs.find((x) => x.kind === 'static' && x.name === 'type')
            const own = node.attrs.find((x) => x.kind === 'static' && x.name === 'value')
            const kind = node.tag === 'input' && a.name === 'value' && type?.kind === 'static' ? String(type.value).toLowerCase() : ''
            const radio = kind === 'radio' && own?.kind === 'static'
            // A number or range field writes numbers (#1012; '' while empty, left out so number state passes)
            writable(a, radio ? JSON.stringify(own.value === true ? '' : own.value) : kind === 'number' || kind === 'range' ? '0 as number' : undefined)
          }
          else if (a.kind === 'prop' && node.tag === 'slot') {
            continue // data the slot passes to its fill (#455): checked above, any value, whatever its name
          } else if (a.kind === 'prop' && node.tag === 'icon' && (a.name === 'name' || a.name === 'map') && node.attrs.some((x) => x.kind === 'prop' && x.name === 'map')) {
            // <icon [name] [map]> (#777): [name] is one of the map's keys
            const map = node.attrs.find((x) => x.kind === 'prop' && x.name === 'map') as Extract<Attr, { kind: 'prop' }>
            if (a.name === 'map') continue
            emit('  ;(<__cl_M,>(__cl_m: __cl_M, __cl_k: keyof __cl_M) => __cl_use(__cl_k))((')
            copyExpr(map.expr, at(map.expr, attrValueStart(map)))
            emit('), (')
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('));\n')
          } else if (a.kind === 'prop' && a.name === 'use') {
            // [use]="behaviour" (#464): a function of this element (or a list of them), run in the browser.
            emit(`  ;((__cl_u: __cl_Use<__cl_El<${JSON.stringify(node.tag.toLowerCase())}>>) => __cl_use(__cl_u))((`)
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('));\n')
          } else if (a.kind === 'prop' && a.name === 'engine') {
            // [engine]="f": a form from clarusjs/forms.
            emit(`  ;((__cl_f: import('clarusjs/forms').Form<any>) => __cl_use(__cl_f))((`)
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('));\n')
          } else if (a.kind === 'prop' && propertyOf(node.tag, a.name)) {
            emit(`  __cl_prop<${JSON.stringify(node.tag.toLowerCase())}, ${JSON.stringify(propertyOf(node.tag, a.name)!.name)}>((`)
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('));\n')
          } else if ((a.kind === 'prop' || a.kind === 'static') && aria(a.name)) {
            emit(`  __cl_aria<${JSON.stringify(a.name.toLowerCase())}>()((`)
            if (a.kind === 'prop') copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            else if (a.value === true) point('""', a.start, a.name.length)
            else {
              const v = at(a.value, a.start + a.name.length)
              point(JSON.stringify(a.value), v < 0 ? a.start : v, v < 0 ? a.name.length : a.value.length)
            }
            emit('));\n')
          } else if (a.kind === 'prop') {
            if (a.name.startsWith('style.')) {
              emit('  __cl_css(')
              point(JSON.stringify(a.name.slice(6)), a.start + 7, a.name.length - 6)
              emit(');\n')
            }
            // defAttrs()'s variable spread whole: attribute values already, typed by the parent's side, so it goes anywhere.
            if (a.name === '...' && parsed.attrs && !attrsHidden && a.expr.trim() === parsed.attrs.name) emit('  __cl_use((')
            else emit(`  __cl_attr<${JSON.stringify(node.tag.toLowerCase())}, ${JSON.stringify(ENUMERATED.has(a.name.toLowerCase()) ? '' : PROPERTY[a.name.toLowerCase()] ?? a.name.toLowerCase())}>((`)
            copyExpr(a.expr, at(a.expr, attrValueStart(a)))
            emit('));\n')
          }
          else if (a.kind === 'interp') {
            const any = a.name === 'class' || aria(a.name)
            for (const p of a.parts) {
              if (typeof p === 'string') continue
              if (any) { use(p.expr, p.start + 2); continue }
              emit('  __cl_text((')
              copyExpr(p.expr, at(p.expr, p.start + 2))
              emit('));\n')
            }
          } else if (a.kind === 'event') {
            // (type.mods) (#444): $event is the type's; $values, the form's fields.
            const { type, mods } = splitEvent(a.name)
            const wrong = modifierError(type, mods)
            if (wrong) throw new ClarusError(wrong, file, source, a.start)
            emit(`  ;(${handlerAwaits(a.expr) ? 'async ' : ''}($event: ${eventType(type, node.tag.toLowerCase())}, $values: Record<string, any>) => { `)
            guarded()
            emit('{ ')
            handler(a.expr, at(a.expr, attrValueStart(a)))
            emit(' } __cl_use([$event, $values]) });\n') // used, for noUnusedParameters: a handler may read neither (#769)
          }
        }
        node.children.forEach(visit)
        return
      }
    }
  }
  parsed.nodes.forEach(visit)
  // Each slot's data, by name (several slots of one name: any of theirs), for the components that fill them.
  const byName = new Map<string, string[]>()
  for (const [key, v] of slotVars) byName.set(key, [...(byName.get(key) ?? []), `typeof ${v}`])
  emit(`  return { __cl_slots: null! as { ${[...byName].map(([k, t]) => `${JSON.stringify(k)}: ${t.join(' | ')}`).join('; ')} } }\n`)
  emit('}\n')
  emit('export type Slots = Awaited<ReturnType<typeof __cl_check>>[\'__cl_slots\']\n')
  // #1505: a type guard as a template condition calls it. Its predicate is the part of what it's given that fits the
  // guard's type: TypeScript's false side drops only a member the predicate names as it is, and an input's members are
  // readonly copies (__cl_Readonly) of the types the guard names. A generic guard, or any other function, stays as it is.
  if (guardsUsed) emit('declare function __cl_guard<F>(f: F): F extends (x: any, ...rest: infer P) => x is infer B ? unknown extends B ? OmitThisParameter<F> : F extends (x: infer A, ...rest: any) => unknown ? <X extends A>(x: X, ...rest: P) => x is [Extract<X, B>] extends [never] ? X & B : Extract<X, B> : OmitThisParameter<F> : OmitThisParameter<F>\n')
  // #1567: a method's: a `this is T` guard (narrowed by the call as written), a generic guard (the same) or any other
  // method narrows nothing here, `self is never` or `x is never` when `t` is false (an || adds no case) and `self is S`
  // or `x is X` when true (an && takes none away); an `x is B` guard narrows x as __cl_guard does.
  if (guardsUsed) emit('type __cl_Narrow<X, B> = Extract<[Extract<X, B>] extends [never] ? X & B : Extract<X, B>, X>\ndeclare function __cl_method<F, T extends boolean>(f: F, t: T): F extends (...a: any) => this is any ? <S>(self: S, x?: unknown) => self is (T extends true ? S : never) : F extends (x: any, ...rest: any) => x is infer B ? unknown extends B ? <X>(self: unknown, x: X) => x is (T extends true ? X : never) : <X>(self: unknown, x: X) => x is __cl_Narrow<X, B> : <X>(self: unknown, x: X) => x is (T extends true ? X : never)\n')
  return { code, mappings, loaderSpan, answerSpan, fills, events }
}

/** What starts the type that stands for a function passed to an island (#833), so its error is found in TypeScript's. */
const ISLAND_INPUT = 'clarusjs: '

/**
 * TypeScript's error on a function passed to an island's input (#833: Type '() => void' is not assignable to type
 * '"clarusjs: <picker> is an island: …"') as the template's, or null for any other error.
 */
export function islandInputMessage(tsMessage: string): string | null {
  return new RegExp(`'"${ISLAND_INPUT}(<[^>]+> is an island: .*?)"'`).exec(tsMessage)?.[1] ?? null
}

/** A @slot fill in a generated file (#862): where its name is, and the component (or layout) it fills. */
export type Fill = { at: number; owner: string; name: string; content?: true }

/**
 * TypeScript's error on a fill's name (#862: Argument of type '"titel"' is not assignable to parameter of type
 * '"title" | "footer"') as the template's: what has no such slot, the closest slot name, and the slots there are.
 */
export function unknownSlotMessage(fill: Fill, tsMessage: string): string {
  // Its named slots, sorted (TypeScript's order is its own); the default slot takes the tag's other content.
  const all = [...(/parameter of type '(.*)'/.exec(tsMessage)?.[1] ?? '').matchAll(/"([^"]*)"/g)].map((m) => m[1]!)
  const slots = all.filter((s) => s !== 'default').sort()
  const meant = closest(fill.name, all)
  const several = fill.owner.startsWith('its layouts ') // a page's layouts (#850): their slots together
  const has = several ? 'have' : 'has'
  // Content in the tag with no default slot to show it (#1964)
  if (fill.content) return `${fill.owner} has no default slot, so the content in its tag isn't shown: ${slots.length ? `put it in one of its slots (@slot('${slots[0]}') { … }; its slots: ${slots.join(', ')})` : 'it has no slots: remove the content'}`
  if (!slots.length) return `${fill.owner} ${has} no named slots: ${meant ? `did you mean "${meant}"? ` : ''}remove @slot('${fill.name}'), or put its content in the tag itself for the default slot`
  return `${fill.owner} ${has} no slot "${fill.name}": ${meant ? `did you mean "${meant}"? ` : ''}(${several ? 'their' : 'its'} slots: ${slots.join(', ')})`
}

// TypeScript's string literal, escapes decoded ("say\"hi"); one JSON doesn't read (\0) is shown unquoted as is.
const decode = (lit: string): string => { try { return JSON.parse(lit) as string } catch { return lit.slice(1, -1) } }

/**
 * TypeScript's error on an event a component doesn't send (#833: Type '"rtae"' is not assignable to type '"rate" |
 * "close"', its own events only) as the template's: the name, the component and the events it sends.
 */
export function unknownEventMessage(use: Fill, tsMessage: string): string {
  // The union is read name by name (a name may hold any text), up to its closing quote: a near miss (TS2820) then
  // ends with its suggestion, not one more event. TypeScript's order is its own.
  const own: string[] = []
  const name = /\s*("(?:[^"\\]|\\.)*")\s*\|?/y
  name.lastIndex = tsMessage.indexOf("to type '") + 9
  for (let m; name.lastIndex > 8 && (m = name.exec(tsMessage)); ) own.push(decode(m[1]!))
  own.sort()
  return own.length ? `"${use.name}" is not an event of ${use.owner}: ${own.join(', ')}` : `"${use.name}" is not an event of ${use.owner}, which sends none`
}

/** The template offset for an offset in the virtual file, or null when it falls in generated scaffolding. */
export function toSourceOffset(mappings: Mapping[], virtualOffset: number): number | null {
  for (const [v, length, s, exact] of mappings) {
    if (virtualOffset >= v && virtualOffset < v + Math.max(length, 1)) return exact ? s + (virtualOffset - v) : s
  }
  return null
}

/** 'src/components' + '../domain/user' → 'src/domain/user' (POSIX, no fs). */
function joinPath(dir: string, rel: string): string {
  const out = dir.split('/').filter(Boolean)
  for (const part of rel.split('/')) {
    if (part === '..') out.pop()
    else if (part !== '.' && part !== '') out.push(part)
  }
  return out.join('/')
}

/**
 * .clarusjs/views.d.ts: view name → inputs, as declarations only, so an app's own tsconfig can include it. Each view's
 * inputs are written inline in a namespace; its `@import type`s become import() types with paths relative to
 * .clarusjs/ (where this file lives). Views that don't parse are left out (check reports them).
 */
export function viewsDeclaration(views: { file: string; source: string; parsed?: ParsedFile }[], options: { /** #2120: engines' templates (paths from the root): views with data of any shape */ templates?: string[]; /** ~/ is the built-in src/; false when the project maps ~ itself (#2096) */ builtinTilde?: boolean; /** An aliased import's path from .clarusjs/ (`../src/types.ts`), so an app's own tsconfig needn't know the alias; undefined leaves it as written */ alias?: (spec: string) => string | undefined } = {}): string {
  const builtinTilde = options.builtinTilde ?? true
  const lines = ['// Generated by clarusjs check: view name → inputs, for render() from clarusjs/views. Declarations only.']
  const entries: string[] = []
  // Each module the views' types come from, imported once at the top: `import * as __cl_i0 from "…"`.
  const modules = new Map<string, string>()
  const moduleAlias = (from: string) => {
    if (!modules.has(from)) modules.set(from, `__cl_i${modules.size}`)
    return modules.get(from)!
  }

  views.forEach(({ file, source, parsed: shared }, i) => {
    let parsed = shared
    if (!parsed) try { parsed = parse(source, file) } catch { return }
    const ns = `__cl_v${i}`
    const body: string[] = []
    const renames = new Map<string, string>() // default type imports: local name → mod.default
    // A <script lang="ts">'s type-only imports count as @import type lines (defProps<T>() may use what they bring in).
    const scriptImports = [parsed.script, parsed.serverScript].flatMap((s) => s?.typeImports ?? [])
      .map((imp) => /^import\s+type\s+(\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+(['"])(.+?)\2/.exec(imp.text))
      .filter((m): m is RegExpExecArray => !!m).map((m) => ({ clause: m[1]!, from: m[3]! }))
    // Relative paths are written from .clarusjs/, one level below the project root; so is an alias check resolves (a
    // Vite-only one included, which an app's own tsconfig can't), and the built-in ~/ (src/). Others stay as written.
    const fromHere = (spec: string) => (spec.startsWith('.') ? `../${joinPath(file.split('/').slice(0, -1).join('/'), spec)}` : options.alias?.(spec) ?? (builtinTilde && spec.startsWith('~/') ? `../src/${spec.slice(2)}` : spec))
    // A value import a script type names with typeof (theme: typeof themeKey): declared by its type, never imported.
    const scriptTypes = [parsed.script, parsed.serverScript].flatMap((s) => (s?.typeDecls ?? []).map((d) => d.text)).join('\n') + parsed.inputs.map((i) => i.type).join('\n')
    // ...and a template's @import values (an @input's keyof typeof MAP, #2135), as [clause, , from]
    const valueImports = [
      ...[parsed.script, parsed.serverScript].flatMap((s) => (s?.ts ? [...s.code.matchAll(/^\s*import\s+(\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+(['"])(.+?)\2/gm)] : [])),
      ...parsed.dataImports.map((d) => ['', d.clause.trim(), '', d.from]),
    ]
    {
      for (const m of valueImports) {
        // import * as theme: typeof theme.themeKey needs the namespace itself
        if (m[1]!.startsWith('*')) {
          const local = m[1]!.replace(/^\*\s+as\s+/, '')
          if (new RegExp(`\\btypeof\\s+${local.replace(/\$/g, '\\$')}\\b`).test(scriptTypes)) body.push(`  const ${local}: typeof import(${JSON.stringify(fromHere(m[3]!))})`)
          continue
        }
        const names = m[1]!.startsWith('{')
          ? m[1]!.slice(1, -1).split(',').map((p) => p.trim()).filter(Boolean).map((p) => { const [name, local = name] = p.split(/\s+as\s+/).map((x) => x.trim()); return { name: name!, local: local! } })
          : [{ name: 'default', local: m[1]! }]
        for (const { name, local } of names) if (new RegExp(`\\btypeof\\s+${local.replace(/\$/g, '\\$')}\\b`).test(scriptTypes)) body.push(`  const ${local}: typeof import(${JSON.stringify(fromHere(m[3]!))}).${name}`)
      }
    }
    // Type imports as import aliases of a module imported once at the top (types only: this is a declaration file), so a
    // generic keeps its parameters (Box<string>) and a namespace import works (Model.User).
    for (const t of [...parsed.typeImports, ...scriptImports]) {
      const mod = moduleAlias(fromHere(t.from))
      const clause = t.clause.trim()
      if (clause.startsWith('{')) {
        for (const part of clause.slice(1, -1).split(',').map((p) => p.trim().replace(/^type\s+/, '')).filter(Boolean)) {
          const [name, local = name] = part.split(/\s+as\s+/).map((x) => x.trim())
          body.push(`  import ${local} = ${mod}.${name}`)
        }
      } else if (clause.startsWith('*')) body.push(`  import ${clause.replace(/^\*\s+as\s+/, '')} = ${mod}`)
      // a default export: its name in this view's types becomes mod.default (an alias can't name `default`, and a type
      // alias would drop a generic's parameters), so Def<string> is __cl_i0.default<string>
      else renames.set(clause, `${mod}.default`)
    }
    // @type aliases stay inside this view's namespace.
    // and its top-level interfaces and type aliases, which inputs from defProps<T>() may name (interface User…)
    for (const s of [parsed.script, parsed.serverScript]) for (const d of s?.typeDecls ?? []) body.push(`  ${d.text}`)
    for (const t of parsed.types) body.push(...(t.doc ? [`  ${t.doc}`] : []), t.kind === 'interface' ? `  interface ${t.name}${t.params ?? ''} ${t.type}` : `  type ${t.name}${t.params ?? ''} = ${t.type}`)
    body.push(`  interface Inputs {`)
    if (!parsed.inputs.length) body.push('    __cl_none?: never') // not empty: unknown props are errors
    for (const input of parsed.inputs) body.push(...(input.doc ? [`    ${input.doc}`] : []), `    ${propKey(input.name)}${input.default !== undefined || input.optional ? `?: (${input.type}) | undefined` : `: ${input.type}`}`)
    body.push('  }')
    // A default import's name, as a type, wherever this view's types use it (not a property name, nor after a dot)
    const renamed = (line: string) => [...renames].reduce((l, [local, to]) => l.replace(new RegExp(`(?<![\\w$.])${local.replace(/\$/g, '\\$')}(?![\\w$]|\\s*\\??:)`, 'g'), to), line)
    lines.push(`declare namespace ${ns} {`, ...body.map((l) => (l.startsWith('  import ') ? l : renamed(l))), '}')
    // and what a root takes besides (#2234), as the direct render and the runtime do
    entries.push(`    ${JSON.stringify(file.replace(/^src\//, '').replace(/\.[^./]+$/, ''))}: ${ns}.Inputs & Omit<__cl_ViewRoot, keyof ${ns}.Inputs>`)
  })
  // an engine's template declares no inputs: its data is any object (#2120)
  for (const file of options.templates ?? []) entries.push(`    ${JSON.stringify(file.replace(/^src\//, '').replace(/\.[^./]+$/, ''))}: object`)
  lines.splice(1, 0, ...[...modules].map(([from, alias]) => `import * as ${alias} from ${JSON.stringify(from)}`))
  lines.push('type __cl_ViewRoot = { class?: unknown; id?: string | undefined; role?: string | undefined; tabindex?: string | number | undefined; hidden?: boolean | undefined; lang?: string | undefined; dir?: string | undefined; style?: unknown; [k: `data-${string}`]: unknown; [k: `aria-${string}`]: unknown }')
  lines.push("declare module 'clarusjs/views' {", '  interface Views {', ...entries, '  }', '}', 'export {}', '')
  return lines.join('\n')
}

/**
 * .clarusjs/routes.d.ts: every page's route → its params, for href() from clarusjs/navigation. A page is any file
 * under src/pages but scripts (.ts/.js, so .load.ts too), styles and data, and _-prefixed files (partials). Markdown
 * and other page sources count, though check only type-checks .tscl pages (#142).
 */
// A route's params as the router reads them (#2024): only whole segments that are params ([my-id] and post-[slug] are
// literal); [[...rest]] may be left out (its empty value is its folder)
const paramKeys = (route: string): string[] => route.split('/').flatMap((seg) => {
  const p = segmentParam(seg)
  // an optional one takes undefined too, for exactOptionalPropertyTypes (#2253)
  return p ? [`${p.key}${p.rest === 2 ? '?: string | undefined' : ': string'}`] : [] // keys are identifiers
})

export function routesDeclaration(files: string[], folders: Folder[] = PAGES): string {
  // ponytail: page sources are recognised by what they aren't; a stray asset under src/pages would become a route.
  const pageFolders = folders.filter((f) => !f.api)
  const pages = files.filter((f) => folderOf(f, pageFolders) && !/\.(m?[jt]s|css|json)$/.test(f) && !/(^|\/)[_+][^/]*$/.test(f))
  const routes = [...new Set(pages.map((f) => routeFromFile(`/${f}`, folders)))].sort()
  const entries = routes.map((route) => {
    // [id], [...rest]: strings; [[...rest]] may be left out (its empty value is its folder)
    const keys = paramKeys(route)
    return `    ${JSON.stringify(route)}: ${keys.length ? `{ ${keys.join('; ')} }` : '{}'}`
  })
  return ['// Generated by clarusjs check: every page route → its params, for href() from clarusjs/navigation.', "declare module 'clarusjs/navigation' {", '  interface Routes {', ...entries, '  }', '}', 'export {}', ''].join('\n')
}

/**
 * .clarusjs/types/<folder>/$types.d.ts (#1725): each route folder's params, imported as `./$types` (the tsconfig's
 * rootDirs joins .clarusjs/types to the project). Routes are named by their file (`[slug]` for [slug].tscl,
 * [slug].load.ts and [slug].ts, `index` for index files); with one route in the folder, `Params` is its.
 */
export function routeTypesDeclarations(files: string[], endpoint: (file: string) => boolean, folders: Folder[] = PAGES): [string, string][] {
  const byDir = new Map<string, Map<string, string>>()
  for (const f of files) {
    const at = folderOf(f, folders)
    if (!at) continue
    const page = !at.api && !/\.(m?[jt]s|css|json)$/.test(f) && !/(^|\/)[_+][^/]*$/.test(f)
    if (!page && !endpoint(f) && !/\.load\.ts$/.test(f)) continue
    const dir = f.slice(0, f.lastIndexOf('/'))
    const stem = f.slice(dir.length + 1).replace(/\.(load\.)?[^.]+$/, '')
    // [id], [...rest]: strings; [[...rest]] may be missing (its empty value is its folder)
    const keys = paramKeys(`${dir}/${stem === 'index' ? '' : stem}`)
    if (!byDir.has(dir)) byDir.set(dir, new Map())
    byDir.get(dir)!.set(stem, keys.length ? `{ ${keys.join('; ')} }` : '{}')
  }
  return [...byDir].sort(([a], [b]) => (a < b ? -1 : 1)).map(([dir, routes]) => {
    const names = [...routes.keys()].sort()
    const all = names.length === 1 ? JSON.stringify(names[0]) : 'keyof Routes'
    return [`${dir}/$types.d.ts`, [
      "// Generated by clarusjs: this folder's routes and their params (#1725), imported as './$types'.",
      "import type { EndpointContext, LoadContext as Load, RequestHandler as Handler } from 'clarusjs/server'",
      `type Routes = { ${names.map((n) => `${JSON.stringify(n)}: ${routes.get(n)}`).join('; ')} }`,
      "/** A route's params, named by its file (Params<'[id]'>); with one route in this folder, Params is its. */",
      `export type Params<File extends keyof Routes = ${all}> = Routes[File]`,
      "/** A defineHandler() handler's context with this route's params: defineHandler(({ params }: Context) => …). */",
      `export type Context<File extends keyof Routes = ${all}> = EndpointContext<{}, Params<File>>`,
      "/** A load()'s context with this route's params: load = ({ params }: LoadContext) => …. */",
      `export type LoadContext<File extends keyof Routes = ${all}> = Load<Params<File>>`,
      "/** An endpoint method with this route's params: GET: RequestHandler = ({ params }) => …. */",
      `export type RequestHandler<File extends keyof Routes = ${all}> = Handler<Params<File>>`,
      '',
    ].join('\n')]
  })
}

// Each method api() may call → the export that answers it: its own, or fallback for the others (HEAD is GET's).
const handled = (methods: string[]): [string, string][] => {
  const own = methods.filter((m) => m !== 'fallback').map((m): [string, string] => [m, m])
  if (!methods.includes('fallback')) return own
  const rest = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].filter((m) => !methods.includes(m) && !(m === 'HEAD' && methods.includes('GET')))
  return [...own, ...rest.map((m): [string, string] => [m, 'fallback'])]
}

/**
 * .clarusjs/endpoints.d.ts: every endpoint route → its methods' handler types, for api() from clarusjs/fetch (#1594).
 * Paths are relative to .clarusjs/; a module that exports no method isn't an endpoint and is left out.
 */
// methods null: unknown from the source (export *), so the module's own method exports, whatever they are.
export function endpointsDeclaration(files: { file: string; methods: string[] | null }[], folders: Folder[] = PAGES): string {
  const all = `'${['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].join("' | '")}'`
  const entries = files.filter((f) => f.methods?.length !== 0).map((f) => ({ route: routeFromFile(`/${f.file}`, folders), ...f })).sort((a, b) => (a.route < b.route ? -1 : 1))
    .map(({ route, file, methods }) => `    ${JSON.stringify(route)}: ${!methods ? `__ClHandled<typeof import(${JSON.stringify(`../${file}`)})>` : `{ ${handled(methods).map(([m, by]) => `${m}: typeof import(${JSON.stringify(`../${file}`)}).${by}`).join('; ')} }`}`)
  // methods unknown from the source (export *): its own method exports, then fallback for the others (HEAD is GET's)
  const unknown = files.some((f) => f.methods === null)
    ? [`type __ClHandled<T> = { [M in ${all} as M extends keyof T ? M : 'fallback' extends keyof T ? (M extends 'HEAD' ? ('GET' extends keyof T ? never : M) : M) : never]: M extends keyof T ? T[M] : T['fallback' & keyof T] }`]
    : []
  return ['// Generated by clarusjs: every endpoint route → its handlers, for api() from clarusjs/fetch.', ...unknown, "declare module 'clarusjs/fetch' {", '  interface Endpoints {', ...entries, '  }', '}', 'export {}', ''].join('\n')
}

/** A ClarusError's message without its `file:line:col ` prefix, and its offset in `source`. */
function located(err: ClarusError, source: string): { text: string; offset: number } {
  const lines = source.split('\n')
  const offset = Math.min(source.length, lines.slice(0, err.line - 1).reduce((n, l) => n + l.length + 1, 0) + err.column - 1)
  return { text: err.message.slice(`${err.file}:${err.line}:${err.column} `.length), offset }
}

// What closes a construct left open at the end of the file, by the error that reports it.
const CLOSERS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^unclosed \{\{--/, () => ' --}}'],
  [/^unclosed <!--/, () => ' -->'],
  [/^unclosed \{\{$/, () => ' }}'],
  [/^unclosed <\/([\w:-]+)>$/, () => '>'],
  [/^unclosed <(script|style)\b/, (m) => `</${m[1]}>`],
  [/^unclosed <([\w:-]+)(?: verbatim)?>$/, (m) => `</${m[1]}>`],
  [/^unclosed @?[\w-]+ block$/, () => '\n}'],
]

type Node = { type: string; start: number; end: number }

/**
 * guardCallees' ranges as the text to insert where, in order: a function's callee goes in `__cl_guard(`…`)`. A method
 * call (#1567) stays as written, its `this is T` guard narrowing its receiver, and is joined with two __cl_method calls
 * that narrow its first argument when it is an `x is T` guard (each does nothing to the narrowing otherwise):
 * `((o.f(x) || __cl_method(o.f, false)(o, x)) && __cl_method(o.f, true)(o, x))`. Those repeat names the call already
 * has, so they go on a line of their own under `// @ts-ignore` (an error there is the call's, reported on it); `inline`
 * (a line that is all ignored already) keeps them on it. A range may hold another (`(isA(x) ? a : b).has(x)`): the
 * inner one is wrapped inside the outer, so both still narrow.
 */
function guardMarks(ranges: GuardCall[], inline = false): [number, string][] {
  const marks = ranges.flatMap(([s, e, m]): [number, string, number, boolean][] => {
    if (!m) return [[s, '__cl_guard(', -e, false], [e, ')', -s, true]]
    const w = (t: boolean) => `__cl_method(${m.callee}, ${t})(${m.self}, ${m.x})`
    return [[s, '(((', -e, false], [e, `)${inline ? ' ' : '\n// @ts-ignore\n'}|| ${w(false)}) && ${w(true)})${inline ? '' : '\n'}`, -s, true]]
  })
  // At one offset, ends before starts; the longer range opens first and closes last.
  return marks.sort((x, y) => x[0] - y[0] || (x[3] ? 0 : 1) - (y[3] ? 0 : 1) || x[2] - y[2]).map(([at, mark]) => [at, mark])
}

/**
 * #1456: what to blank for an error at `offset` inside a <script> that parses (a script error that isn't about its
 * syntax): the list item that starts there (a prop, a destructured name) with its `,` or `;`, else its whole top-level
 * statement, so the rest of the script still parses. Undefined outside a script or if the script doesn't parse.
 */
function scriptSpan(text: string, offset: number): [number, number] | undefined {
  for (const m of text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/g)) {
    const start = m.index + m[1].length
    if (offset < start || offset >= start + m[2].length) continue
    const at = offset - start
    let ast: { body: Node[] }
    try { ast = tsParser.parse(m[2], { ecmaVersion: 'latest', sourceType: 'module' }) as never } catch { return undefined }
    let span = ast.body.map((n): [number, number] => [n.start, n.end]).find(([s, e]) => s <= at && at < e)
    const walk = (node: Node): void => {
      for (const v of Object.values(node)) {
        for (const c of Array.isArray(v) ? v : [v]) {
          if (!c || typeof c.type !== 'string' || !(c.start <= at && at < c.end)) continue
          if (Array.isArray(v) && c.start === at) span = [c.start, c.end + (/^\s*[,;]/.exec(m[2].slice(c.end))?.[0].length ?? 0)]
          walk(c)
        }
      }
    }
    walk(ast as never)
    return span && [start + span[0], start + span[1]]
  }
  return undefined
}

/**
 * A <script> that doesn't parse (a `script:` error, as someone types `let x = {`): the top-level statement the error is
 * in, from its first token up to the error's line (or through it, if the statement starts on that line), so the rest
 * of the script and its </script> stay. A statement starts at a token outside brackets that begins a line or follows
 * `;` (a line break after a token that wants more, like `=` or `+`, doesn't end one). Undefined outside a script.
 */
function syntaxSpan(text: string, offset: number): [number, number] | undefined {
  for (const m of text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/g)) {
    const start = m.index + m[1].length
    if (offset < start || offset > start + m[2].length) continue // at the end: an error at </script>
    const at = offset - start
    let depth = 0
    let from = 0
    let prev = ''
    let prevEnd = 0
    let wantsMore = false
    // A statement ends at `;`, or at a line break after a token that doesn't expect an expression next (`const a =`).
    const ends = (to: number) => prev === ';' || (!wantsMore && m[2].slice(prevEnd, to).includes('\n'))
    try {
      for (const t of tsParser.tokenizer(m[2], { ecmaVersion: 'latest', sourceType: 'module' }) as Iterable<{ type: { label: string; beforeExpr?: boolean }; start: number; end: number }>) {
        if (t.start >= at) break
        if (depth === 0 && ends(t.start)) from = t.start
        const label = t.type.label
        if (label === '{' || label === '(' || label === '[' || label === '${') depth++
        else if ((label === '}' || label === ')' || label === ']') && depth > 0) depth--
        prev = label
        prevEnd = t.end
        wantsMore = !!t.type.beforeExpr
      }
    } catch { /* a token that doesn't scan: the statement so far */ }
    // The error token starts a statement itself (`const a = 1;` then `@`): that one goes, the finished one before stays.
    if (depth === 0 && ends(at)) from = at
    const lineStart = m[2].lastIndexOf('\n', at - 1) + 1
    const lineEnd = m[2].indexOf('\n', at) === -1 ? m[2].length : m[2].indexOf('\n', at)
    return [start + from, start + (from < lineStart ? lineStart : lineEnd)]
  }
  return undefined
}

/**
 * generateTs for a template that may not parse, as an editor has it while someone types: each error is collected and
 * the text repaired (what's open at the end is closed; an error in a script that parses blanks the name or statement it
 * is about (scriptSpan), a syntax error the statement it is in (syntaxSpan); any other error blanks its line, from the error on, then whole)
 * until it parses, so TypeScript still covers the rest. Repairs only append or replace with spaces, so every offset
 * in `source` stays where it was. `result` is null if it still doesn't parse after a few repairs.
 */
export function generateTolerant(source: string, file: string, options: Parameters<typeof generateTs>[2] = {}): { result: ReturnType<typeof generateTs> | null; errors: { message: string; offset: number }[] } {
  const errors: { message: string; offset: number }[] = []
  let text = source
  // ponytail: 20 repairs at most; a file with more errors than that gets no TypeScript until some are fixed.
  for (let tries = 0; tries < 20; tries++) {
    try {
      const result = generateTs(text, file, options)
      // Nothing maps into what the repairs appended.
      result.mappings = result.mappings.filter(([, , s]) => s < source.length).map((m) => (m[2] + m[1] > source.length && m[3] ? [m[0], m[1], m[2], false, source.length - m[2]] : m))
      return { result, errors }
    } catch (err) {
      if (!(err instanceof ClarusError)) throw err
      const { text: message, offset } = located(err, text)
      const at = Math.min(offset, source.length)
      if (!errors.some((e) => e.message === message && e.offset === at)) errors.push({ message, offset: at })
      const closer = CLOSERS.map(([re, close]) => { const m = re.exec(message); return m && close(m) }).find((c) => c)
      if (closer && text.slice(offset).indexOf('\n', 1) === -1 || closer && /^unclosed (<[\w:-]+|@?[\w-]+ block)/.test(message)) {
        text += closer
        continue
      }
      // A broken @-construct (@if, @for, @slot, a block) goes from its @, which may be on an earlier line than the error.
      // (A script's error isn't about a directive, even if its text names one: #594 review.)
      const syntax = /^(script:|TypeScript syntax)/.test(message)
      const span = message.startsWith('script:') ? syntaxSpan(text, offset) : syntax ? undefined : scriptSpan(text, offset)
      const blanked = span && text.slice(0, span[0]) + text.slice(span[0], span[1]).replace(/[^\n]/g, ' ') + text.slice(span[1])
      if (blanked && blanked !== text) {
        text = blanked
        continue
      }
      const directive = !syntax && /@|block|\( after|\(\s*$/.test(message)
      const from = directive && text.lastIndexOf('@', offset) !== -1 ? text.lastIndexOf('@', offset) : offset
      const lineStart = text.lastIndexOf('\n', from - 1) + 1
      const lineEnd = text.indexOf('\n', from) === -1 ? text.length : text.indexOf('\n', from)
      const blank = (from: number) => text.slice(0, from) + text.slice(from, lineEnd).replace(/[^\n]/g, ' ') + text.slice(lineEnd)
      const next = blank(from) !== text ? blank(from) : blank(lineStart)
      if (next === text) break
      text = next
    }
  }
  return { result: null, errors }
}
