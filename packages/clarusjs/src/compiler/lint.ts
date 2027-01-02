// Template lint (#304): rules only clarusjs understands, located like compile errors. Pure: a source string in,
// findings out. `clarusjs check` reports them, and editors show them through the language server. Each rule is a
// LintRuleDef: the built-in ones below, and a project's own (the plugin's `lintRules`).

import { ClarusError } from './errors.ts'
import type { Code } from './codes.ts'
import { awaitLists, FOR_IMPLICIT, ifBranches, importNames, kebabOf, parse, rootNodes, type Attr, type ParsedFile, type TemplateNode } from './parse.ts'
import { boundNames, formName, parseScript, referencesNames, scriptDeclarations, scriptNames, snapshots, splitImports, storeRead, unnotifiedLets } from './script.ts'
import { deprecatedFactory, OLD, plainName } from './factories.ts'
import { parseExpressionAt, tokenizer } from 'acorn'
import { ONE_ROOT, oneRoot, oneRootMessage, rootWrapper } from './one-root.ts'
import { closest, handlerAttr, misspeltEvent, splitEvent, targetWarning } from './events.ts'
import { ARIA, HTML_ATTRS, obsoleteAttr, ownersOf, propertyOf } from './element-attrs.ts'
import { isIsland } from './ir.ts'

/**
 * The built-in rules' names.
 * @stability stable
 * @see https://clarusjs.com/guide/lint#rules
 */
export type LintRule = 'unused-input' | 'variant-selector' | 'unused-import' | 'img-alt' | 'label-field' | 'accessible-name' | 'one-root' | 'multi-word-name' | 'for-shadow' | 'for-outer-row' | 'factory-shadow' | 'deprecated-factory' | 'server-env-in-browser' | 'event-name' | 'attribute-name' | 'non-reactive-update' | 'html-nesting' | 'script-css-import' | 'state-snapshot' | 'spread-shadowed' | 'foreign-store' | 'browser-global'
/**
 * Each rule's level, built-in or a project's, keyed by rule name.
 * @stability stable
 * @see https://clarusjs.com/guide/lint#warnings-and-errors
 */
export type LintConfig = Partial<Record<LintRule, LintLevel>> & Record<string, LintLevel>
/**
 * A rule's level: 'warn' (the default), 'error', or 'off'.
 * @stability stable
 * @see https://clarusjs.com/guide/lint#warnings-and-errors
 */
export type LintLevel = 'off' | 'warn' | 'error'
/**
 * A finding, at its 1-based line and column (`start`: its offset in the source).
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#lint
 */
export type LintMessage = {
  rule: string
  /** A built-in rule's code (`CL0083`, #2076), explained by `clarusjs explain CL0083`; a project's own rule has none. */
  code?: string
  severity: 'warning' | 'error'
  message: string
  file: string
  line: number
  column: number
  start: number
  fix?: LintFix
}
/**
 * An edit that fixes a finding: the source from `start` to `end` (offsets) becomes `text`. `clarusjs check --fix` and
 * the ESLint plugin apply them.
 * @since 0.16.0
 * @stability stable
 * @see https://clarusjs.com/guide/lint#fixes
 */
export type LintFix = { start: number; end: number; text: string }
/**
 * A template element, as `parse` returns it.
 * @stability stable
 * @see https://clarusjs.com/guide/lint#writing-a-rule
 */
export type LintElement = Extract<TemplateNode, { type: 'element' }>

/**
 * What a rule's check() gets: the file, its syntax tree, every element in it, and report().
 * @stability stable
 * @see https://clarusjs.com/guide/lint#writing-a-rule
 */
export type LintContext = {
  file: string
  source: string
  parsed: ParsedFile
  /** Every element, in branches, rows, empty content and slot fills too, in source order. */
  elements: LintElement[]
  /** The names of the components this file imports (their tags). */
  components: Set<string>
  /** Whether the template, the script, or an input's type or default reads `name`. */
  reads(name: string): boolean
  /** A finding at `start`, an offset in the source (an element's, an attribute's, an @input's). */
  report(start: number, message: string, fix?: LintFix): void
  /** The prefixes of the environment variables Vite sends to the browser (its `envPrefix`; default `['VITE_']`). */
  envPrefix: string[]
}
/**
 * A lint rule: a name (used in levels and ignore comments) and a check over one file.
 * @stability stable
 * @see https://clarusjs.com/guide/lint#writing-a-rule
 */
export type LintRuleDef = { name: string; check(context: LintContext): void }

// Libraries whose signals are read as .value (a Preact or Vue ref, an Angular-style signal polyfill).
// Globals a browser has and the server (Node 22 and later, workers) doesn't: navigator and WebSocket exist in Node.
type N = { type: string; start: number; end: number; [key: string]: any } // an ESTree node
const SERVERLESS = new Set(['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'EventSource', 'matchMedia', 'IntersectionObserver', 'ResizeObserver', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'getComputedStyle', 'customElements', 'indexedDB', 'alert', 'confirm', 'prompt'])
const SIGNAL_LIBRARIES = /^(@preact\/signals(-core|-react)?|@vue\/reactivity|vue|signal-polyfill|@angular\/core|alien-signals|@maverick-js\/signals|usignal)(\/|$)/

// SVG elements a component may hold without an <svg> around them (camelCase ones are skipped by their case).
// SVG's and MathML Core's elements by name (#2213): a component's root may be one, with its <svg> or <math> in the parent
const SVG = /^(svg|math|path|g|circle|rect|line|polyline|polygon|ellipse|text|tspan|use|defs|symbol|mask|stop|pattern|marker|image|filter|animate\w*|set|desc|metadata|switch|view|discard|mpath|annotation|maction|merror|mfrac|mi|mmultiscripts|mn|mo|mover|mpadded|mphantom|mprescripts|mroot|mrow|ms|mspace|msqrt|mstyle|msub|msubsup|msup|mtable|mtd|mtext|mtr|munder|munderover|semantics)$/
const FIELDS = new Set(['input', 'select', 'textarea', 'meter', 'output', 'progress', 'button'])
// What a label can name (#2211, WHATWG §4.10.2): a labelable element, or a custom one (form-associated, maybe); not a
// hidden input, nor anything in a <template> (inert content)
function* labelable(nodes: TemplateNode[]): Generator<LintElement> {
  for (const n of nodes) {
    if (n.type === 'element') { if (n.tag !== 'template') { yield n; yield* labelable(n.children) } }
    else yield* elements([n])
  }
}
const labels = (e: LintElement) => (FIELDS.has(e.tag) || e.tag.includes('-')) && !(e.tag === 'input' && e.attrs.some((a) => a.kind === 'static' && a.name.toLowerCase() === 'type' && String(a.value).toLowerCase() === 'hidden'))
/** Vue, Angular and Svelte attribute syntax (#874): the clarusjs form, or undefined. */
function foreignSyntax(a: Attr, el: LintElement, component: boolean): string | undefined {
  // Only plain attributes can be another framework's syntax, and Angular's [(ngModel)] (parsed as a model): (bind:x)
  // is an event and [v-model] a prop, both valid here (#1669 review).
  if (a.kind !== 'static' && !(a.kind === 'model' && a.name === 'ngModel')) return undefined
  const name = a.kind === 'model' ? '[(ngModel)]' : a.name
  const say = (from: string, to: string) => `"${name}" is ${from} syntax: ${to}`
  // Two-way binding as the compiler takes it: [(value)] on input/select/textarea, [(checked)] on a checkbox input,
  // any model on a component.
  const type = el.attrs.find((x) => x.kind === 'static' && x.name === 'type')
  const checkbox = el.tag === 'input' && type?.kind === 'static' && type.value === 'checkbox'
  const control = ['input', 'select', 'textarea'].includes(el.tag)
  const none = `two-way binding is for input, select, textarea and components: on <${el.tag}>, handle an event such as (input)="…"`
  const model = component ? 'write [(name)]="…" with the name of the component\'s model' : checkbox ? 'write [(checked)]="…" for a boolean, or [(value)]="…" with a value attribute for a list' : control ? 'write [(value)]="…"' : none
  const wrapIf = 'wrap the element in @if (…) { … }'
  const wrapFor = 'wrap the element in @for (x of xs; track x.id) { … }'
  let m: RegExpExecArray | null
  if ((m = /^(?:@|v-on:)([\w.-]+)$/.exec(name))) return say('Vue', `write (${m[1]})="…"`)
  if ((m = /^(?::|v-bind:)([\w.-]+)$/.exec(name))) return say('Vue', `write [${m[1]}]="…"`)
  if (name === 'v-if') return say('Vue', wrapIf)
  if (name === 'v-for') return say('Vue', wrapFor)
  if (name === 'v-show') return say('Vue', 'write [hidden]="!(…)"')
  if (name === 'v-model') return say('Vue', model)
  if (name === '*ngIf') return say('Angular', wrapIf)
  if (name === '*ngFor') return say('Angular', wrapFor)
  if (name === '[(ngModel)]') return say('Angular', model)
  if ((m = /^bind:([\w-]+)$/.exec(name))) {
    const prop = m[1]!
    if (prop === 'this') return say('Svelte', 'to work with the element itself, give it a [use] behaviour')
    if (component) return say('Svelte', `write [(${prop})]="…" (if ${prop} is the component's model)`)
    if (!control) return say('Svelte', none)
    if ((prop === 'value' && !checkbox) || (prop === 'checked' && el.tag === 'input')) return say('Svelte', `write [(${prop})]="…"`)
    return say('Svelte', `an element binds two ways only with [(value)] or [(checked)]: handle (change)="…" and read $event.target.${prop}`)
  }
}
const IGNORE_RE = /\{\{--\s*clarusjs-ignore\b([\w\s,-]*?)\s*--\}\}/g

function* elements(nodes: TemplateNode[]): Generator<LintElement> {
  for (const n of nodes) {
    if (n.type === 'element') { yield n; yield* elements(n.children) }
    else if (n.type === 'if') for (const b of ifBranches(n)) yield* elements(b.children)
    else if (n.type === 'for') { yield* elements(n.children); if (n.empty) yield* elements(n.empty) }
    else if (n.type === 'fill') yield* elements(n.children)
    else if (n.type === 'await') for (const kids of awaitLists(n)) yield* elements(kids)
  }
}

/** Every @for in the template, nested ones too. */
function* fors(nodes: TemplateNode[]): Generator<Extract<TemplateNode, { type: 'for' }>> {
  for (const n of nodes) {
    if (n.type === 'element' || n.type === 'fill') yield* fors(n.children)
    else if (n.type === 'if') for (const b of ifBranches(n)) yield* fors(b.children)
    else if (n.type === 'for') { yield n; yield* fors(n.children); if (n.empty) yield* fors(n.empty) }
    else if (n.type === 'await') for (const kids of awaitLists(n)) yield* fors(kids)
  }
}

/**
 * A @for row's own expressions and where each starts: not those in a nested @for's rows (that loop's names), but that
 * loop's list and @empty content, which are this row's.
 */
function* rowExpressions(nodes: TemplateNode[]): Generator<{ expr: string; start: number }> {
  for (const n of nodes) {
    if (n.type === 'expr') yield { expr: n.expr, start: n.start }
    else if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'interp') for (const p of a.parts) { if (typeof p !== 'string') yield { expr: p.expr, start: p.start } }
        else if (a.kind !== 'static') yield { expr: a.expr, start: a.start }
      }
      yield* rowExpressions(n.children)
    } else if (n.type === 'if') for (const b of n.branches) { if (b.cond !== null) yield { expr: b.cond, start: b.condStart }; yield* rowExpressions(b.children) }
    else if (n.type === 'for') { yield { expr: n.list, start: n.listStart }; if (n.empty) yield* rowExpressions(n.empty) }
    else if (n.type === 'fill') yield* rowExpressions(n.children)
    else if (n.type === 'await') { yield { expr: n.expr, start: n.exprStart }; for (const kids of awaitLists(n)) yield* rowExpressions(kids) }
  }
}

/** Whether code reads `name` (not as a property, not in a string). */
const readsName = (code: string, name: string) =>
  new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(code.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""'))

/** A script's top-level names, or none when it doesn't parse (the compiler reports that). */
function namesIn(code: string | undefined): Set<string> {
  try { return code ? scriptNames(code) : new Set() } catch { return new Set() }
}

/**
 * Every expression a template reads, as text: holes, bindings, conditions, lists (and handlers, unless `shown`). With
 * `name`, not those where an @then, @catch, @for row or slot fill binds it: there it isn't the script's. With 'writes', a
 * two-way binding's path as the write it is (`path = undefined`).
 */
function* expressions(nodes: TemplateNode[], shown: boolean | 'writes' = false, name?: string): Generator<string> {
  const free = (bound: string[]) => !name || !bound.includes(name)
  for (const n of nodes) {
    if (n.type === 'expr') yield n.expr
    else if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'interp') for (const p of a.parts) { if (typeof p !== 'string') yield p.expr }
        else if (shown === 'writes' && a.kind === 'model') yield `${a.expr} = undefined`
        else if (a.kind !== 'static' && !(shown === true && a.kind === 'event')) yield a.expr
      }
      yield* expressions(n.children, shown, name)
    } else if (n.type === 'if') {
      // @transition (name, options) around it reads names too.
      if (n.transition?.name) yield n.transition.name
      if (n.transition?.options) yield n.transition.options
      for (const b of ifBranches(n)) { if (b.cond) yield b.cond; yield* expressions(b.children, shown, name) }
    }
    else if (n.type === 'for') {
      if (n.transition?.name) yield n.transition.name
      if (n.transition?.options) yield n.transition.options
      yield n.list
      if (free([n.item.trim(), ...FOR_IMPLICIT, ...n.aliases.map((a) => a.name)])) { if (n.track) yield n.track; yield* expressions(n.children, shown, name) }
      if (n.empty) yield* expressions(n.empty, shown, name)
    }
    else if (n.type === 'fill') { let bound: string[] = []; try { bound = n.params ? [...boundNames(n.params)] : [] } catch {} if (free(bound)) yield* expressions(n.children, shown, name) }
    else if (n.type === 'await') {
      if (n.transition?.name) yield n.transition.name
      if (n.transition?.options) yield n.transition.options
      yield n.expr
      yield* expressions(n.pending, shown, name)
      for (const b of [n.then, n.catch]) if (b && free([b.name])) yield* expressions(b.children, shown, name)
    }
  }
}

// Attribute names are case-insensitive (#2215): ALT is alt
const has = (el: LintElement, name: string) => el.attrs.some((a: Attr) => a.name.toLowerCase() === name)
// A non-empty one (#2216: aria-label="" names nothing); a bound value is taken to say something
const given = (el: LintElement, name: string) => el.attrs.some((a: Attr) => a.kind !== 'event' && a.name.toLowerCase() === name && !(a.kind === 'static' && (a.value === true || a.value.trim() === '')))
const labelled = (el: LintElement) => given(el, 'aria-label') || given(el, 'aria-labelledby') || given(el, 'title')
// Content no name comes from (#2216): hidden, or aria-hidden="true"
const unseen = (el: LintElement) => el.attrs.some((a: Attr) => a.kind === 'static' && (a.name.toLowerCase() === 'hidden' || (a.name.toLowerCase() === 'aria-hidden' && String(a.value).toLowerCase() === 'true')))

/** Whether content gives a name: text, a hole, a labelled descendant, or content lint can't see (a component, a slot). */
function named(nodes: TemplateNode[], components: Set<string>): boolean {
  return nodes.some((n) => {
    // Spaces, &nbsp; written out included (#2216), aren't a name
    if (n.type === 'text') return n.value.replace(/&(nbsp|#160|#x0*a0);/gi, ' ').trim() !== ''
    if (n.type === 'expr' || n.type === 'raw') return true
    if (n.type === 'if') return ifBranches(n).some((b) => named(b.children, components))
    if (n.type === 'for') return named(n.children, components)
    if (n.type === 'await') return awaitLists(n).some((kids) => named(kids, components))
    if (n.type !== 'element' || unseen(n)) return false
    // A custom element (an icon from a library) may render a name, as a component may (#2216)
    if (components.has(n.tag) || n.tag.includes('-') || n.tag === 'slot' || n.tag === 'title' || labelled(n)) return true
    if (n.tag === 'img') return n.attrs.some((a) => a.name === 'alt' && !(a.kind === 'static' && (a.value === true || a.value.trim() === '')))
    return named(n.children, components)
  })
}

// #1127 html-nesting: nestings the HTML parser rewrites (the standard's "in body" and "in table" insertion modes), so
// the browser's DOM isn't the server's HTML and an island's markers can land elsewhere. Only rewrites: what the parser
// keeps as written (a <button> in an <a>, a stray <li> or <option>) isn't reported. Assumes no-quirks mode (a <table>
// closes a <p>), which <!doctype html> gives.
const words = (s: string) => new Set(s.split(' '))
// Start tags that close an open <p> ("close a p element" if one is in button scope).
const CLOSES_P = words('address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form header hgroup hr main menu nav ol p pre listing search section summary table ul h1 h2 h3 h4 h5 h6 li dd dt xmp plaintext')
// "has an element in scope": these end the search (button scope adds <button>).
const SCOPE = words('applet caption html table td th marquee object template')
// Markers in the list of active formatting elements: an <a> outside one doesn't close at a new <a>.
const MARKERS = words('applet object marquee template td th caption')
// The "special" category: an <li>, <dd> or <dt> looks for an open one up to the first of these (but address, div, p).
const SPECIAL = words('address applet area article aside base basefont bgsound blockquote body br button caption center col colgroup dd details dir div dl dt embed fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input keygen li link listing main marquee menu meta nav noembed noframes noscript object ol p param plaintext pre script search section select source style summary table tbody td template textarea tfoot th thead title tr track ul wbr xmp')
// Table parts and the elements they may be in. Outside a table, "in body" ignores their tags. A row straight in
// <table> or a cell straight in <tbody> stays in the table, in a <tbody> or <tr> the parser adds (ADDS).
const ROWS = ['tbody', 'thead', 'tfoot', 'table']
const PART_IN: Record<string, { in: string[]; place: string }> = {
  caption: { in: ['table'], place: 'A <caption> goes inside <table>' },
  colgroup: { in: ['table'], place: 'A <colgroup> goes inside <table>' },
  col: { in: ['colgroup', 'table'], place: 'A <col> goes inside <colgroup>' },
  tbody: { in: ['table'], place: 'A <tbody> goes inside <table>' },
  thead: { in: ['table'], place: 'A <thead> goes inside <table>' },
  tfoot: { in: ['table'], place: 'A <tfoot> goes inside <table>' },
  tr: { in: ROWS, place: 'A <tr> goes inside <table>, <thead>, <tbody> or <tfoot>' },
  td: { in: ['tr', ...ROWS], place: 'A <td> goes inside <tr>' },
  th: { in: ['tr', ...ROWS], place: 'A <th> goes inside <tr>' },
}
// What may be straight inside a table, a row group or a row; anything else is "foster parented" out of the table.
// ponytail: <form> and <input> there have rules of their own (kept, emptied or hidden-only): not reported.
const KEPT = 'script template style form input'
const TABLE_KIDS: Record<string, { kids: Set<string>; only: string }> = {
  table: { kids: words(`caption colgroup col tbody thead tfoot tr td th ${KEPT}`), only: 'Only <caption>, <colgroup>, <thead>, <tbody>, <tfoot> and <tr> go straight inside <table>' },
  tbody: { kids: words(`tr td th ${KEPT}`), only: 'Only <tr> rows go straight inside <tbody>' },
  thead: { kids: words(`tr td th ${KEPT}`), only: 'Only <tr> rows go straight inside <thead>' },
  tfoot: { kids: words(`tr td th ${KEPT}`), only: 'Only <tr> rows go straight inside <tfoot>' },
  tr: { kids: words(`td th ${KEPT}`), only: 'Only <td> and <th> cells go straight inside <tr>' },
}
const ADDS: Record<string, string> = { 'tr<table': '<tbody>', 'td<table': '<tbody> and a <tr>', 'td<tbody': '<tr>', 'td<thead': '<tr>', 'td<tfoot': '<tr>', 'col<table': '<colgroup>' }
const TABLE_PARTS = words('table caption colgroup tbody thead tfoot tr td th')
// Their content isn't parsed as HTML here (raw text, SVG and MathML, which have rules of their own).
const NOT_HTML = words('svg math script style textarea title xmp iframe noembed noframes noscript plaintext')

function htmlNesting({ source, parsed, components, report }: LintContext): void {
  const line = (at: number) => source.slice(0, at).split('\n').length
  const at = (el: LintElement) => `<${el.tag}> (line ${line(el.start)})`
  // Components and custom elements: what they render, and where, is theirs. ponytail (#2208): a custom element's
  // children are parsed as HTML, but a kebab tag may be a component lint can't see (one resolved from src/components
  // with no @import), whose children are slot content; walking them needs the resolved component list passed in.
  const opaque = (tag: string) => tag.includes('-') || /[A-Z]/.test(tag) || components.has(tag)
  // The open element the parser closes at `el`, once reported: no longer open for what follows (#2218)
  let closed: LintElement | undefined
  const closing = (open: LintElement | undefined) => { closed = open; return open }
  // block: whether an @if, @for or @await stands between the element and its parent.
  const check = (el: LintElement, stack: LintElement[], block: boolean): string | undefined => {
    const t = el.tag
    const parent = stack.at(-1)
    // The innermost open element `hit` takes, unless one `stop` takes comes first.
    const up = (hit: (tag: string) => boolean, stop: (tag: string) => boolean) => {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (hit(stack[i]!.tag)) return stack[i]
        if (stop(stack[i]!.tag)) return undefined
      }
    }
    const part = PART_IN[t]
    if (part) {
      // At the top of the template, a row or a cell is the component's root: the parent that uses it decides.
      if (!parent) return
      if (part.in.includes(parent.tag)) {
        const adds = ADDS[`${t === 'th' ? 'td' : t}<${parent.tag}`]
        // Rows a block renders straight in <table>: in an island the compiler's error (#842). ponytail: in a component
        // without one it isn't reported either, as lint doesn't know which a component is.
        if (!adds || (t === 'tr' && block)) return
        return `${at(el)} straight inside ${at(parent)}: the browser adds a ${adds} around it, so the page's table isn't the template's. Write the ${adds.replace(' and a ', ' and ')} in the template`
      }
      return up((x) => TABLE_PARTS.has(x), () => false)
        ? `${at(el)} inside ${at(parent)}: the browser moves it out of the <${parent.tag}>. ${part.place}`
        : `${at(el)} inside ${at(parent)}, outside a table: the browser ignores the <${t}> tag (its content stays, without it). ${part.place}`
    }
    const table = parent && TABLE_KIDS[parent.tag]
    if (table && !table.kids.has(t)) return `${at(el)} inside ${at(parent)}: the browser moves it out of the table, to just before it. ${table.only}`
    if (CLOSES_P.has(t)) {
      const p = closing(up((x) => x === 'p', (x) => SCOPE.has(x) || x === 'button'))
      if (p) return `${at(el)} inside ${at(p)}: the browser closes the <p> before the <${t}>, so the <${t}> and what follows end up after it (and the </p> adds an empty <p>). Make the outer element a <div>`
    }
    if (t === 'a') {
      const a = closing(up((x) => x === 'a', (x) => MARKERS.has(x)))
      if (a) return `${at(el)} inside ${at(a)}: links can't nest, so the browser closes the outer <a> before the inner one. Move the inner link out`
    }
    if (t === 'button') {
      const b = closing(up((x) => x === 'button', (x) => SCOPE.has(x)))
      if (b) return `${at(el)} inside ${at(b)}: buttons can't nest, so the browser closes the outer <button> before the inner one. Move the inner button out`
    }
    if (t === 'form') {
      const f = up((x) => x === 'form', () => false)
      if (f) return `${at(el)} inside ${at(f)}: forms can't nest, so the browser ignores the inner <form> tag: its fields belong to the outer form, and its attributes (action, method) and events are lost`
    }
    if (/^h[1-6]$/.test(t) && parent && /^h[1-6]$/.test(parent.tag) && closing(parent)) return `${at(el)} inside ${at(parent)}: the browser closes the <${parent.tag}> before the <${t}>, so they become siblings`
    const item = t === 'li' ? ['li'] : t === 'dd' || t === 'dt' ? ['dd', 'dt'] : undefined
    if (item) {
      const open = closing(up((x) => item.includes(x), (x) => SPECIAL.has(x) && x !== 'address' && x !== 'div' && x !== 'p'))
      if (open) return `${at(el)} inside ${at(open)} with no list between: the browser closes the ${open.tag === t ? `outer <${t}> before the inner one` : `<${open.tag}> before the <${t}>`}, so they become siblings. Put a ${t === 'li' ? '<ul> or <ol>' : '<dl>'} around the inner one`
    }
    // #2208: a <select>, <input> or <textarea> inside a <select> closes it; an <option> closes the one it's in; so
    // does a <nobr> an open <nobr> (§13.2.6.4.7)
    if (t === 'select' || t === 'input' || t === 'textarea') {
      const sel = closing(up((x) => x === 'select', (x) => SCOPE.has(x)))
      if (sel) return t === 'select'
        ? `${at(el)} inside ${at(sel)}: selects can't nest, so the browser closes the outer <select> before the inner one. Move the inner one out`
        : `${at(el)} inside ${at(sel)}: the browser closes the <select> before the <${t}>, so the <${t}> ends up after it. Move it out of the <select>`
    }
    if (t === 'option' && parent?.tag === 'option' && closing(parent)) return `${at(el)} inside ${at(parent)}: the browser closes the outer <option> before the inner one, so they become siblings. Close the first <option> before the next`
    if (t === 'nobr') {
      const nobr = closing(up((x) => x === 'nobr', (x) => SCOPE.has(x)))
      if (nobr) return `${at(el)} inside ${at(nobr)}: the browser closes the outer <nobr> before the inner one. Move the inner one out`
    }
  }
  const walk = (nodes: TemplateNode[], open: LintElement[], block = false): void => {
    let stack = open
    for (const n of nodes) {
      const table = stack.at(-1) && TABLE_KIDS[stack.at(-1)!.tag]
      // #2208: text and holes straight in a table part are "foster parented" out of the table (an island's markers
      // are left empty where they were)
      if (table && (n.type === 'expr' || n.type === 'raw' || (n.type === 'text' && n.value.trim()))) {
        const what = n.type === 'text' ? `Text "${n.value.trim().slice(0, 24)}"` : '{{ }}'
        const into = stack.at(-1)!.tag === 'table' ? '<td>, <th> or <caption>' : '<td> or <th>'
        report(n.start, `${what} straight inside ${at(stack.at(-1)!)}: the browser moves ${n.type === 'text' ? 'it' : 'what it writes'} out of the table, to just before it. Put it in a ${into}`)
      }
      if (n.type === 'if') for (const b of ifBranches(n)) walk(b.children, stack, true)
      else if (n.type === 'for') { walk(n.children, stack, true); if (n.empty) walk(n.empty, stack, true) }
      else if (n.type === 'await') for (const kids of awaitLists(n)) walk(kids, stack, true)
      else if (n.type === 'element' && !opaque(n.tag)) {
        // <slot> fallback content and a <fragment>'s children render in their place.
        if (n.tag === 'slot' || n.tag === 'fragment') { walk(n.children, stack, block); continue }
        closed = undefined
        const message = check(n, stack, block)
        if (message) report(n.start, message)
        // What the parser closed is closed for the rest (#2218): one report for one cause
        if (message && closed) stack = stack.slice(0, stack.indexOf(closed))
        // A <template>'s content is parsed on its own, as if at the top.
        if (n.tag === 'template') walk(n.children, [])
        else if (!NOT_HTML.has(n.tag)) walk(n.children, [...stack, n])
      }
    }
  }
  walk(parsed.nodes, [])
}

// Each built-in rule's code (#2076): one-root and deprecated-factory enforce the compile errors CL0049's and CL0050's
// rules, so they have those codes. A project's own rules have none.
const RULE_CODES: Record<LintRule, Code> = { 'unused-input': 'CL0080', 'variant-selector': 'CL0081', 'unused-import': 'CL0082', 'img-alt': 'CL0083', 'label-field': 'CL0084', 'accessible-name': 'CL0085', 'multi-word-name': 'CL0086', 'for-shadow': 'CL0087', 'for-outer-row': 'CL0088', 'factory-shadow': 'CL0089', 'server-env-in-browser': 'CL0090', 'event-name': 'CL0091', 'attribute-name': 'CL0092', 'non-reactive-update': 'CL0093', 'html-nesting': 'CL0094', 'script-css-import': 'CL0095', 'state-snapshot': 'CL0096', 'spread-shadowed': 'CL0097', 'foreign-store': 'CL0098', 'browser-global': 'CL0099', 'one-root': 'CL0049', 'deprecated-factory': 'CL0050' }

/** @internal A rule's code: a built-in rule's, by the rule itself (a project's rule of the same name has none). */
export function ruleCode(rule: LintRuleDef): Code | undefined {
  return lintRules.includes(rule) ? RULE_CODES[rule.name as LintRule] : undefined
}

/**
 * The built-in rules, each written as a project's own would be.
 * @example
 * ```ts
 * import { lintRules } from 'clarusjs/compiler'
 * console.log(lintRules.map((r) => r.name)) // ['unused-input', 'unused-import', …]
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/lint#rules
 */
export const lintRules: LintRuleDef[] = [
  {
    // #602: a component's <script> and <script inline> run in the browser, where process.env doesn't exist and Vite
    // sends only its prefixed variables (VITE_, or the project's envPrefix) and MODE, DEV, PROD, SSR, BASE_URL in
    // import.meta.env. An error by default. Read as tokens, so a mention in a comment or a string isn't a read.
    name: 'server-env-in-browser',
    check({ parsed, elements, report, envPrefix }) {
      const scripts = [
        ...(parsed.script ? [parsed.script] : []),
        ...elements.filter((e) => e.tag === 'script' && !e.attrs.some((a) => a.name === 'type' && a.kind === 'static' && a.value !== 'module' && a.value !== 'text/javascript'))
          .flatMap((e) => e.children.flatMap((c) => (c.type === 'text' ? [{ code: c.value, start: c.start }] : []))),
      ]
      const sent = (name: string) => envPrefix.some((p) => name.startsWith(p)) || /^(MODE|DEV|PROD|SSR|BASE_URL)$/.test(name)
      const prefixes = envPrefix.join(' or ')
      for (const { code, start } of scripts) {
        // acorn's Token type leaves out `value`, which every token has.
        let tokens: { type: { label: string }; value: unknown; start: number }[]
        try { tokens = [...tokenizer(code, { ecmaVersion: 'latest', sourceType: 'module' })] as unknown as typeof tokens } catch { continue } // the compiler reports it
        const is = (i: number, label: string, value?: string) => tokens[i]?.type.label === label && (value === undefined || tokens[i]!.value === value)
        const dot = (i: number) => is(i, '.') || is(i, '?.')
        for (let i = 0; i < tokens.length; i++) {
          // process.env[.NAME], also through globalThis (window, self, global), as process['env'], or the whole process
          // taken (const { env } = process): not obj.process.env, typeof process or process.versions (#1948)
          const global = dot(i - 1) && is(i - 2, 'name') && /^(globalThis|window|self|global)$/.test(String(tokens[i - 2]!.value)) && !dot(i - 3)
          if (is(i, 'name', 'process') && (!dot(i - 1) || global)) {
            const from = global ? i - 2 : i
            const bracket = (j: number) => is(j, '[') && is(j + 1, 'string', 'env') && is(j + 2, ']') ? j + 3 : 0
            const after = dot(i + 1) && is(i + 2, 'name', 'env') ? i + 3 : bracket(i + 1) || (is(i + 1, '?.') && bracket(i + 2))
            if (!after && !(is(from - 1, '=') && !dot(i + 1) && !is(i + 1, '['))) continue
            const name = after && dot(after) && is(after + 1, 'name') ? String(tokens[after + 1]!.value) : undefined
            if (name === 'NODE_ENV') continue // Vite replaces it
            report(start + tokens[from]!.start, `process.env runs in the browser here, where it doesn't exist: read ${name ?? 'it'} in <script server> or a load(), or name it ${envPrefix[0]}${name ?? 'NAME'} to send it to the browser`)
          }
          // import.meta.env.NAME
          if (is(i, 'import') && dot(i + 1) && is(i + 2, 'name', 'meta') && dot(i + 3) && is(i + 4, 'name', 'env') && dot(i + 5) && is(i + 6, 'name')) {
            const name = String(tokens[i + 6]!.value)
            if (sent(name)) continue
            report(start + tokens[i]!.start, `import.meta.env.${name} is never sent to the browser (only ${prefixes} variables are): read it in <script server> or a load(), or name it ${envPrefix[0]}${name}`)
          }
        }
      }
    },
  },
  {
    // #810: one root element (see one-root.ts). A compile error since 0.38, so an error by default here too: this is
    // what clarusjs check, editors and the ESLint plugin report, with its fix. The fix (`check --fix`, `clarusjs migrate`) wraps the roots in a <div>.
    name: 'one-root',
    check({ file, source, parsed, report }) {
      const at = oneRoot(parsed.nodes, file)
      if (at === undefined) return
      const nodes = rootNodes(parsed.nodes)
      const [first] = nodes
      // A <fragment> inside an @if branch: no fix (which element the branch should be is the author's call).
      if (nodes.length === 1 && first!.type === 'if') return report(at, ONE_ROOT)
      // Rows, list items, options, SVG parts: a <div> won't do, and which wrapper will is the author's call (#2209)
      if (rootWrapper(parsed.nodes)) return report(at, oneRootMessage(parsed.nodes))
      // The fix wraps the roots in a <div> (a root <fragment> becomes one). Not re-indented (that would change a
      // <pre>'s text). A <div> may change the layout: clarusjs migrate says so.
      const last = nodes.at(-1)!
      const blocks = [...parsed.styles.map((st) => st.tag), parsed.serverScript?.tag ?? -1, parsed.script ? source.lastIndexOf('<script', parsed.script.start) : -1]
      const after = [...parsed.nodes.map((n) => n.start), ...blocks].filter((x) => x > last.start)
      const rawEnd = after.length ? Math.min(...after) : source.length
      const end = source.slice(0, rawEnd).trimEnd().length
      // A <script>, <style> or declaration (@input, any @import, @event…) between the roots moves above them, in order:
      // inside the <div> it would no longer be the component's, and at the top level its place doesn't matter.
      // Every declaration the parser keeps: each field but the template (scripts and styles by their tags, above).
      const declared = Object.entries(parsed).flatMap(([key, value]) => {
        if (['nodes', 'script', 'serverScript', 'styles'].includes(key)) return []
        if (typeof value === 'number') return [value] // layoutStart
        const items: unknown[] = Array.isArray(value) ? value : [value]
        return items.flatMap((d) => (d && typeof d === 'object' && typeof (d as { start?: unknown }).start === 'number' ? [(d as { start: number }).start] : []))
      })
      const inside = (x: number) => x > first!.start && x < end
      const moving = new Set([...blocks, ...declared].filter(inside))
      // The span cut where each top-level thing starts; each piece runs to the next.
      const cuts = [...new Set([first!.start, ...parsed.nodes.map((n) => n.start).filter(inside), ...moving])].sort((a, b) => a - b)
      const pieces = cuts.map((c, i) => ({ c, text: source.slice(c, cuts[i + 1] ?? end) }))
      const nl = source.includes('\r\n') ? '\r\n' : '\n'
      const moved = pieces.filter((p) => moving.has(p.c)).map((p) => p.text.trimEnd() + nl).join('')
      // The whitespace before a declaration or <script> isn't part of the template: it goes with what moves. A line
      // break takes its place between two nodes that aren't text (as the top level drops it); next to text it'd join it.
      const typeAt = new Map(parsed.nodes.map((n) => [n.start, n.type]))
      const stay = pieces.filter((p) => !moving.has(p.c))
      const kept = stay.map((p, i) => {
        const next = stay[i + 1]
        if (!next || next.c === pieces[pieces.indexOf(p) + 1]?.c || typeAt.get(p.c) === 'text') return p.text // text: its end is rendered
        const text = p.text.trimEnd()
        return typeAt.get(p.c) !== 'text' && typeAt.get(next.c) !== 'text' ? text + nl : text
      }).join('').trimEnd()
      // A line break before </div>, except after text that had none: it would become part of that text.
      const close = last.type !== 'text' || source.slice(end, rawEnd).includes('\n') ? nl : ''
      const fragment = nodes.length === 1 && first!.type === 'element' && first!.tag === 'fragment'
      const fix = fragment
        // Through the fragment's own closing tag, as the parser found it (not a </fragment> in a comment): what follows
        // (a comment, a declaration) stays as it is.
        // A self-closing one (<fragment />, no closing tag) renders nothing: no fix.
        ? first!.end === undefined ? undefined : { start: first!.start, end: first!.end, text: source.slice(first!.start, first!.end).replace(/^<fragment/, '<div').replace(/<\/fragment\s*>$/, '</div>') }
        : { start: first!.start, end, text: `${moved}<div>${nl}${kept}${close}</div>` }
      report(at, oneRootMessage(parsed.nodes), fix)
    },
  },
  {
    // A component's name in two words or more (Vue's rule): only then has it a kebab-case tag (uiButton → <ui-button>),
    // and no one-word name can stand in for an HTML element, today's or a future one.
    // TODO: our own code moves to kebab-case tags (<ui-button>, not <uiButton>); open: also a rule preferring them, with
    // a `clarusjs migrate` step for existing code?
    name: 'multi-word-name',
    check({ parsed, report }) {
      for (const i of parsed.imports) {
        if (kebabOf(i.name).includes('-')) continue
        report(i.start, `'${i.name}' is one word: give components two or more (e.g. app${i.name[0]!.toUpperCase()}${i.name.slice(1)}), so the tag has a kebab-case form and can't be mistaken for an HTML element`)
      }
    },
  },
  {
    // #832: an (event) that never fires: (window:resize) listens on the element (the compiler warns too, but only a
    // build shows that), and a misspelled DOM event on an HTML element ((clik)) has no other source. Custom elements
    // and components dispatch their own, so they're skipped.
    name: 'event-name',
    check({ elements, components, report }) {
      for (const el of elements) for (const a of el.attrs) {
        if (a.kind !== 'event') continue
        // first: a component's defEvents<{ 'document:keydown': … }>() is its own event of that name
        if (el.tag.includes('-') || /[A-Z]/.test(el.tag) || components.has(el.tag)) continue
        const { type } = splitEvent(a.name)
        const target = targetWarning(type, el.tag)
        if (target) { report(a.start, target); continue }
        const meant = misspeltEvent(type)
        if (meant) report(a.start, `<${el.tag}> gets no event named "${type}": did you mean (${meant})?`)
      }
    },
  },
  {
    // #831: a name HTML (or ARIA) lacks is a junk attribute: a typo, a JSX name (fixed), xlink:href (an island sets it
    // without its namespace: fixed to href). Not on custom elements, components, SVG or MathML.
    name: 'attribute-name',
    check({ elements: all, components, report }) {
      const foreign = new Set(all.filter((e) => e.tag === 'svg' || e.tag === 'math').flatMap((e) => [...elements(e.children)]))
      for (const el of all) for (const a of el.attrs) {
        // #874: another framework's syntax, said in ours; on any element. No fix: the value's meaning differs
        // (Vue's @click="go" is a reference, (click) wants a call)
        const other = foreignSyntax(a, el, components.has(el.tag))
        if (other) { report(a.start, other); continue }
        if (a.kind === 'event' || a.kind === 'model') continue
        const at = a.start + (a.kind === 'prop' ? 1 : 0)
        const fix = (text: string) => ({ start: at, end: at + a.name.length, text })
        const name = a.name.toLowerCase()
        // An element that has the attribute already gets no second one from a fix (#2025): the warning says to remove this
        const has = (n: string) => el.attrs.some((o) => o !== a && o.kind !== 'event' && o.name.toLowerCase() === n) // (click)-style events are no attribute
        if (name === 'xlink:href') { report(a.start, has('href') ? 'xlink:href is deprecated, and this element has href already: remove it' : 'xlink:href is deprecated: write href (SVG 2), which islands update too', ...(has('href') ? [] : [fix('href')])); continue }
        if (name.startsWith('aria-') && !Object.hasOwn(ARIA, name.slice(5))) {
          const meant = closest(name.slice(5), Object.keys(ARIA))
          report(a.start, `"${a.name}" is not an ARIA attribute${meant ? `: did you mean aria-${meant}?` : ''}`)
          continue
        }
        // a customized built-in's (is="x-y", #2214) are its class's, as a custom element's are
        if (foreign.has(el) || SVG.test(el.tag) || el.tag.includes('-') || el.attrs.some((o) => o.kind === 'static' && o.name === 'is') || /[A-Z]/.test(el.tag) || components.has(el.tag) || el.tag === 'slot' || el.tag === 'fragment') continue
        // Another element's attribute on an element where it means nothing (#2220): <div href>
        const owners = ownersOf(el.tag, name)
        if (owners) { report(a.start, `<${el.tag}> has no attribute "${a.name}": it belongs to ${owners.map((o) => `<${o}>`).join(', ').replace(/, ([^,]*)$/, ' and $1')}`); continue }
        // on… only for an event handler (#2220): one, only, onion aren't
        if (name.startsWith('on') && handlerAttr(name.slice(2))) continue
        if (HTML_ATTRS.has(name) || /^(data-|aria-|\.\.\.$|(use|engine|verbatim)$|(class|style)\.)/.test(name) || name.includes(':')) continue
        // A DOM property with no attribute, bound ([indeterminate], [srcObject]): the browser sets it (#1247).
        if (a.kind === 'prop' && propertyOf(el.tag, a.name)) continue
        if (obsoleteAttr(el.tag, name)) continue // <table border>, <td nowrap>: obsolete, still applied (#2206)
        if (el.tag === 'icon' && name === 'map') continue // <icon [map]> (#777)
        if (el.tag === 'title' && name === 'template') continue // the site title template, opted in or out (#850·5)
        const html = a.name === 'className' ? 'class' : a.name === 'htmlFor' ? 'for' : a.name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
        if (html !== a.name && (HTML_ATTRS.has(html) || /^(data|aria)-/.test(html))) report(a.start, has(html) ? `<${el.tag}> has no attribute "${a.name}", and it has ${html} already: remove it` : `<${el.tag}> has no attribute "${a.name}": write ${html}`, ...(has(html) ? [] : [fix(html)]))
        else {
          // One edit away only (#2206: bgcolor isn't color, nor nowrap wrap)
          const meant = closest(name, HTML_ATTRS, 1)
          report(a.start, `<${el.tag}> has no attribute "${a.name}": ${meant ? `did you mean ${meant}? ` : ''}for your own data, use data-${name}`)
        }
      }
    },
  },
  {
    // #1792: a [...] spread never overrides what is written on its tag, whatever the order: a key of a literal object
    // that a written attribute (or, on a component, a written prop) takes is dropped, and nothing else says so.
    // Elements compare names in lowercase, as the runtime does; class and style merge, so they don't count.
    // ponytail: literal objects only; a spread of a variable or a call can't be read here.
    name: 'spread-shadowed',
    check({ elements: all, components, source, report }) {
      for (const el of all) {
        const component = components.has(el.tag)
        const name = (n: string) => (component ? n : n.toLowerCase())
        for (const a of el.attrs) {
          if (a.kind !== 'prop' || a.name !== '...') continue
          const written = new Map(el.attrs.filter((x) => x !== a && x.kind !== 'event' && !(x.kind === 'prop' && x.name === '...')).map((x) => [name(x.name), x.name]))
          for (const n of ['class', 'style']) written.delete(n)
          const at = source.indexOf(a.expr, a.start)
          let obj: { type: string; properties?: { type: string; computed?: boolean; key: { type: string; name?: string; value?: unknown; start: number } }[] }
          try {
            obj = parseExpressionAt(a.expr, 0, { ecmaVersion: 'latest' }) as unknown as typeof obj
          } catch {
            continue // the compiler reports it
          }
          if (obj.type !== 'ObjectExpression' || at === -1) continue
          for (const p of obj.properties ?? []) {
            if (p.type !== 'Property' || p.computed) continue
            const key = p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' && typeof p.key.value === 'string' ? p.key.value : undefined
            const mine = key === undefined ? undefined : written.get(name(key))
            if (mine === undefined) continue
            report(at + p.key.start, `the spread's ${key} loses to ${mine} written on this ${component ? 'component tag' : 'tag'}: ${component ? 'written props win' : 'written attributes win'}, whatever the order. Drop one`)
          }
        }
      }
    },
  },
  {
    // #2133: a browser-only global the server render reaches is a 500 (ReferenceError) when the page renders, though
    // the build is clean. A component's script runs on the server too, effect() and derived() callbacks included; code
    // under a browser test (if (browser), its early return, &&, ?:) and other functions' bodies (event handlers,
    // onDispose) don't. Names resolve by scope. ponytail: a function the top level calls is not followed, nor an alias
    // of browser, nor a test through a variable (const ok = browser).
    name: 'browser-global',
    check({ file, source, parsed, report }) {
      const script = parsed.script
      if (!script) return
      let ast: N
      try { ast = parseScript(script.code, file, source, script.start) as N } catch { return } // the compiler says so
      const bind = (p: N | null | undefined, into: Set<string>): void => {
        if (!p) return
        if (p.type === 'Identifier') into.add(p.name)
        else if (p.type === 'ObjectPattern') p.properties.forEach((x: N) => bind(x.type === 'RestElement' ? x.argument : x.value, into))
        else if (p.type === 'ArrayPattern') p.elements.forEach((x: N | null) => bind(x, into))
        else if (p.type === 'RestElement') bind(p.argument, into)
        else if (p.type === 'AssignmentPattern') bind(p.left, into)
        else if (p.type === 'TSParameterProperty') bind(p.parameter, into)
      }
      // The names a block's own statements declare (let, const, class, function, an import)
      const lexical = (stmts: N[], into: Set<string>): Set<string> => {
        for (let d of stmts) {
          if (/^Export(Named|Default)Declaration$/.test(d?.type) && d.declaration) d = d.declaration
          if (d?.type === 'VariableDeclaration' && d.kind !== 'var') d.declarations.forEach((x: N) => bind(x.id, into))
          else if (/^(Class|Function)Declaration$/.test(d?.type) && d.id) into.add(d.id.name)
          else if (d?.type === 'ImportDeclaration') d.specifiers.forEach((x: N) => into.add(x.local.name))
        }
        return into
      }
      // A function's (or the script's) var declarations, hoisted out of its blocks but not out of nested functions
      const hoisted = (n: unknown, into: Set<string>): Set<string> => {
        if (!n || typeof n !== 'object') return into
        if (Array.isArray(n)) return n.forEach((x) => hoisted(x, into)), into
        const x = n as N
        if (/Function/.test(x.type)) return into
        if (x.type === 'VariableDeclaration' && x.kind === 'var') x.declarations.forEach((d: N) => bind(d.id, into))
        for (const k in x) if (k !== 'type') hoisted(x[k], into)
        return into
      }
      // Whether a test, true or false, means the code runs in a browser: browser, typeof window !== 'undefined', !, &&, ||
      const kind = (t: N): [string, string] | undefined => {
        if (t.type !== 'BinaryExpression' || !/^[!=]==?$/.test(t.operator)) return
        const [u, l] = t.left.type === 'UnaryExpression' ? [t.left, t.right] : [t.right, t.left]
        if (u.type === 'UnaryExpression' && u.operator === 'typeof' && u.argument.type === 'Identifier' && /^(window|document)$/.test(u.argument.name) && l.type === 'Literal' && typeof l.value === 'string') return [t.operator[0]!, l.value]
      }
      const when = (t: N | null | undefined, truth: boolean): boolean => {
        if (!t) return false
        if (t.type === 'Identifier') return truth && t.name === 'browser'
        if (t.type === 'UnaryExpression' && t.operator === '!') return when(t.argument, !truth)
        if (t.type === 'LogicalExpression' && (t.operator === '&&') === truth) return when(t.left, truth) || when(t.right, truth) // true && …: both hold
        if (t.type === 'LogicalExpression' && t.operator !== '??') return when(t.left, truth) && when(t.right, truth)
        const k = kind(t)
        return !!k && (k[1] === 'undefined') === ((k[0] === '!') === truth) // typeof window !== 'undefined' true, === false
      }
      const exits = (s: N): boolean => s.type === 'ReturnStatement' || s.type === 'ThrowStatement' || (s.type === 'BlockStatement' && s.body.some(exits))
      const seen = new Set<number>()
      type Scopes = Set<string>[]
      // run: whether the server render runs this code; scopes: the names declared around it
      const walk = (node: unknown, run: boolean, scopes: Scopes, parent?: N, key?: string): void => {
        if (!node || typeof node !== 'object') return
        if (Array.isArray(node)) {
          let on = run
          for (const s of node as N[]) {
            walk(s, on, scopes, parent, key)
            if (s?.type === 'IfStatement' && when(s.test, false) && exits(s.consequent)) on = false // if (!browser) return
          }
          return
        }
        const n = node as N
        if (n.type?.startsWith('TS')) return n.expression ? walk(n.expression, run, scopes, n, 'expression') : undefined // a type
        if (n.type === 'ImportDeclaration') return // its export names aren't reads
        if (/^(Function(Declaration|Expression)|ArrowFunctionExpression)$/.test(n.type)) {
          const called = run && parent?.type === 'CallExpression' && key === 'arguments' && parent.callee.type === 'Identifier' && /^(effect|derived)$/.test(parent.callee.name)
          const own = hoisted(n.body, new Set(n.type === 'FunctionExpression' && n.id ? [n.id.name] : []))
          n.params.forEach((p: N) => bind(p, own))
          walk(n.params, called, [...scopes, own], n, 'params') // defaults run when it's called
          return walk(n.body, called, [...scopes, own], n, 'body')
        }
        if (n.type === 'BlockStatement' || n.type === 'StaticBlock') return walk(n.body, run, [...scopes, lexical(n.body, new Set())], n, 'body')
        if (n.type === 'SwitchStatement') {
          walk(n.discriminant, run, scopes, n, 'discriminant')
          return walk(n.cases, run, [...scopes, lexical(n.cases.flatMap((c: N) => c.consequent), new Set())], n, 'cases')
        }
        if (n.type === 'CatchClause') {
          const own = new Set<string>()
          bind(n.param, own)
          return walk(n.body, run, [...scopes, own], n, 'body')
        }
        if (/^For(In|Of)?Statement$/.test(n.type)) {
          const d = n.init ?? n.left
          const own = d?.type === 'VariableDeclaration' && d.kind !== 'var' ? lexical([d], new Set()) : new Set<string>()
          for (const k of ['init', 'test', 'update', 'left', 'right', 'body']) walk(n[k], run, [...scopes, own], n, k)
          return
        }
        if (n.type === 'ClassBody') {
          for (const m of n.body as N[]) {
            if (m.computed) walk(m.key, run, scopes, m, 'key')
            // an instance field's value runs at new, a method when called: a static field's and a static block run now
            if (m.type === 'StaticBlock' || (m.type === 'PropertyDefinition' && m.static)) walk(m.type === 'StaticBlock' ? m : m.value, run, scopes, m, 'value')
          }
          return
        }
        if (n.type === 'IfStatement' || n.type === 'ConditionalExpression') {
          walk(n.test, run, scopes, n, 'test')
          walk(n.consequent, run && !when(n.test, true), scopes, n, 'consequent')
          return walk(n.alternate, run && !when(n.test, false), scopes, n, 'alternate')
        }
        if (n.type === 'LogicalExpression') {
          walk(n.left, run, scopes, n, 'left')
          const guarded = (n.operator === '&&' && when(n.left, true)) || (n.operator === '||' && when(n.left, false))
          return walk(n.right, run && !guarded, scopes, n, 'right')
        }
        if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier') return
        if (n.type === 'Identifier') {
          if (!run || !SERVERLESS.has(n.name) || scopes.some((s) => s.has(n.name)) || seen.has(n.start)) return
          if ((parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) || (/^(Property|MethodDefinition|PropertyDefinition)$/.test(parent?.type ?? '') && key === 'key' && !parent!.computed)) return
          seen.add(n.start)
          return report(script.start + n.start, `${n.name} doesn't exist on the server, and a component's script runs in the server render too (effect() and derived() included): put it under if (browser), with browser from clarusjs/runtime, or in an event handler`)
        }
        if (n.type === 'Property' && n.shorthand) return walk(n.value, run, scopes, n, 'value')
        for (const k in n) if (k !== 'type' && k !== 'typeAnnotation' && k !== 'returnType' && k !== 'typeParameters' && k !== 'label') walk(n[k], run, scopes, n, k)
      }
      // The component's own names (defProps(), defContext(), defAttrs()), which parsing takes out of the script
      const own = new Set([...parsed.inputs, ...parsed.contexts].map((i) => i.name))
      if (parsed.props) own.add(parsed.props.name)
      if (parsed.attrs) own.add(parsed.attrs.name)
      walk(ast.body, true, [hoisted(ast.body, lexical(ast.body, own))], ast, 'body')
    },
  },
  {
    // #884 P4: an island's template that reads another library's store (Zustand's getState(), a Preact signal's
    // .value) shows the server's value and never follows it: nothing subscribes. from() in clarusjs/interop does.
    // A read through a name the script imports, not from clarusjs; .value only from a signals library (an ordinary
    // object has a value too). ponytail: reads in the template only, not a script function the template calls.
    name: 'foreign-store',
    check({ file, source, parsed, report }) {
      const script = parsed.script
      if (!script) return
      try { if (!isIsland(parsed, file, source)) return } catch { return } // a script that doesn't parse: the compiler says so
      let body: { type: string; importKind?: string; source: { value: unknown }; specifiers: { type: string; importKind?: string; local: { name: string; start: number } }[] }[]
      try { body = parseScript(script.code, file, source, script.start).body as never } catch { return }
      for (const stmt of body) {
        if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue
        const from = String(stmt.source.value)
        if (/^clarusjs(\/|$)/.test(from)) continue
        const signals = SIGNAL_LIBRARIES.test(from)
        for (const spec of stmt.specifiers) {
          if (spec.importKind === 'type') continue
          const name = spec.local.name
          let how: string | undefined
          for (const e of expressions(parsed.nodes, true, name)) if ((how = storeRead(e, name, signals))) break
          if (!how) continue
          report(script.start + spec.local.start, `${name} is read in the template with ${how}: another library's store renders once and never updates here. Make it a signal: shared(from(${name}, { get: () => … })) with from() from clarusjs/interop (/guide/external-stores)`)
        }
      }
    },
  },
  {
    // #825 P7: a root binding [data-x] to a prop typed as a union of strings, styled by [data-x='v'] rules in the
    // component's scoped CSS: a rule's value that isn't in the union (a typo styles nothing), and a member with no rule
    // (its default aside: that look is the base one).
    name: 'variant-selector',
    check({ parsed, report }) {
      const scoped = parsed.styles.filter((st) => st.mode === 'scoped')
      if (!scoped.length) return
      const union = (type: string): string[] | null => {
        const parts = type.split('|').map((t) => t.trim()).filter((t) => t !== 'undefined' && t !== 'null')
        return parts.length && parts.every((t) => /^(['"]).*\1$/.test(t)) ? parts.map((t) => t.slice(1, -1)) : null
      }
      for (const root of rootNodes(parsed.nodes)) {
        if (root.type !== 'element') continue
        for (const a of root.attrs) {
          if (a.kind !== 'prop' || !/^data-[\w-]+$/.test(a.name)) continue
          const m = /^\s*(?:([A-Za-z_$][\w$]*)\s*\.\s*)?([A-Za-z_$][\w$]*)\s*$/.exec(a.expr)
          if (!m || (m[1] && m[1] !== parsed.props?.name)) continue
          const input = parsed.inputs.find((i) => i.name === m[2])
          const values = input && union(input.type)
          if (!values) continue
          const rules: { value: string; at: number }[] = []
          const selector = new RegExp(`\\[\\s*${a.name}\\s*=\\s*(['"]?)([^\\]'"\\s]*)\\1\\s*\\]`, 'g')
          for (const st of scoped) for (const r of st.css.matchAll(selector)) rules.push({ value: r[2]!, at: st.start + r.index! + r[0].indexOf(r[2]!, a.name.length + 1) })
          if (!rules.length) continue
          const list = values.map((v) => `'${v}'`).join(' | ')
          for (const r of rules) if (!values.includes(r.value)) report(r.at, `[${a.name}='${r.value}'] matches no value of ${input.name} (${list})`)
          const fallback = input.default?.trim().replace(/^(['"])(.*)\1$/, '$2')
          for (const v of values) if (v !== fallback && !rules.some((r) => r.value === v)) report(a.start, `${input.name} '${v}' has no [${a.name}='${v}'] rule in this component's <style scoped>`)
        }
      }
    },
  },
  {
    name: 'unused-input',
    check({ parsed, source, reads, report }) {
      // A defProps<T>() prop is read as props.name, or with props as a whole (passed on, spread).
      const via = parsed.props
      // its own declaration (const props = defProps<T>(), or defProps() with a JSDoc type) isn't a use
      const whole = via && new RegExp(`\\b${via.name}\\b(?!\\s*\\??\\.)`).test(source.replace(/\b(const|let|var)\s+\w+\s*=\s*(defProps|props)\s*[<(]/, ''))
      const viaProps = (name: string) => !!via && via.keys.includes(name) && (whole || new RegExp(`\\b${via.name}\\s*\\??\\.\\s*${name}\\b`).test(source))
      for (const i of parsed.inputs) {
        if (reads(i.name) || viaProps(i.name)) continue
        report(i.start, `${i.model ? '@model' : via?.keys.includes(i.name) ? 'prop' : '@input'} ${i.name} is never used`)
      }
    },
  },
  {
    name: 'unused-import',
    check({ parsed, elements, reads, report }) {
      const tags = new Set(elements.map((e) => e.tag))
      for (const i of parsed.imports) if (!tags.has(i.name) && !reads(i.name)) report(i.start, `'${i.name}' is imported but never used as <${i.name}>`)
      for (const d of parsed.dataImports) {
        const unused = importNames(d.clause).filter((name) => !reads(name))
        if (unused.length) report(d.start, `${unused.map((n) => `'${n}'`).join(', ')} ${unused.length === 1 ? 'is' : 'are'} imported but never used`)
      }
    },
  },
  {
    // #543: a row named like the component's own name hides it in the loop.
    name: 'for-shadow',
    check({ parsed, report }) {
      const declared = new Map<string, string>()
      const add = (name: string, what: string) => { if (!declared.has(name)) declared.set(name, what) }
      for (const n of namesIn(parsed.script?.code)) add(n, `the script's ${n}`)
      for (const n of namesIn(parsed.serverScript?.code)) add(n, `the server script's ${n}`)
      for (const i of parsed.inputs) add(i.name, `@${i.model ? 'model' : 'input'} ${i.name}`)
      for (const i of parsed.imports) add(i.name, `the import ${i.name}`)
      for (const d of parsed.dataImports) for (const n of importNames(d.clause)) add(n, `the import ${n}`)
      for (const f of fors(parsed.nodes)) {
        const what = declared.get(f.item)
        if (what) report(f.itemStart, `the row's ${f.item} hides ${what} inside this @for: rename one of them`)
      }
    },
  },
  {
    // #1036: in a nested @for, $first, $last, $even, $odd and $count are the inner loop's. Reported only when the inner
    // row reads neither its item nor $index (deeper loops included): a row about something else, as the outer row's
    // would be. An inner row styling its own first or last row (a separator, a divider, a class) reads its item, and
    // one naming its own (let f = $first) knows whose they are. ponytail: a row that reads its item and still meant
    // the outer row's isn't seen; a rule for that would flag every separator.
    name: 'for-outer-row',
    check({ parsed, report }) {
      type For = Extract<TemplateNode, { type: 'for' }>
      const check = (n: For, outer: For) => {
        if (n.aliases.length) return
        const own = [...rowExpressions(n.children)]
        if (readsName([...expressions(n.children)].join('\n'), n.item) || own.some((e) => readsName(e.expr, '$index'))) return
        for (const e of own) {
          const name = ['$first', '$last', '$even', '$odd', '$count'].find((x) => readsName(e.expr, x))
          if (!name) continue
          const alias = name.slice(1)
          return report(e.start, `${name} here is the inner @for's (over ${n.list}), not the outer row's: this row reads neither ${n.item} nor $index. For the outer row's, name it in that loop's header, @for (${outer.item} of ${outer.list}; …; let ${alias} = ${name}), and use ${alias}`)
        }
      }
      const walk = (nodes: TemplateNode[], outer: For | null): void => {
        for (const n of nodes) {
          if (n.type === 'element' || n.type === 'fill') walk(n.children, outer)
          else if (n.type === 'if') for (const b of ifBranches(n)) walk(b.children, outer)
          else if (n.type === 'await') for (const kids of awaitLists(n)) walk(kids, outer)
          else if (n.type === 'for') {
            if (outer) check(n, outer)
            walk(n.children, n)
            if (n.empty) walk(n.empty, outer)
          }
        }
      }
      walk(parsed.nodes, null)
    },
  },
  {
    // defProps()/defModel()/defEvents()/defContext() (and the old props()/model()/events()/context()) are read by name: a script's own `defProps` (an import, a function) doesn't
    // change that, so the call is still the factory and the script's name is never what it calls.
    name: 'factory-shadow',
    check({ parsed, report }) {
      const script = parsed.script
      if (!script?.factories?.length) return
      const source = script.ts ?? script.code
      const called = new Set(script.factories.map(([s, e]) => /=\s*(defProps|defModel|defEvents|defContext|defAttrs|props|model|events|context)\s*[<(]/.exec(source.slice(s, e))?.[1]).filter(Boolean))
      let declared: ReturnType<typeof scriptDeclarations>
      try { declared = scriptDeclarations(script.code) } catch { return } // the compiler reports it
      const KIND = { import: 'an import', function: 'a function', class: 'a class', variable: 'a variable' }
      const how = { import: (n: string) => `import { ${n} as other }`, function: () => 'function other()', class: () => 'class Other', variable: () => 'const other' }
      for (const d of declared) {
        if (called.has(d.name)) report(script.start + d.start, `the script's ${d.name} (${KIND[d.kind]}) hides the factory: ${d.name}(…) here is still the factory, so the ${d.kind === 'import' ? 'import' : d.kind} is never what it calls. Rename it (${how[d.kind](d.name)})`)
      }
    },
  },
  {
    // #944: props(), model(), events() and context() are defProps(), defModel(), defEvents() and defContext(); the old names work for
    // one minor. The fix renames the call, unless the script declares the new name itself (it would hide the factory).
    name: 'deprecated-factory',
    check({ parsed, source, report }) {
      const old = parsed.script?.oldFactories
      if (!old?.length) return
      let declared: Set<string>
      try { declared = new Set(scriptDeclarations(parsed.script!.code).map((d) => d.name)) } catch { declared = new Set(Object.values(OLD)) }
      for (const o of old) report(o.start, deprecatedFactory(o.name), declared.has(OLD[o.name]!) || !plainName(source, o) ? undefined : { start: o.start, end: o.start + o.name.length, text: OLD[o.name]! })
    },
  },
  {
    // #883 S3: a plain `let` a function or handler changes, shown by the template: nothing tells the page it changed.
    name: 'non-reactive-update',
    check({ parsed, elements, report }) {
      const script = parsed.script
      if (!script) return
      const handlers = elements.flatMap((el) => el.attrs.flatMap((a) => (a.kind === 'event' ? [a.expr] : a.kind === 'model' ? [`${a.expr} = undefined`] : [])))
      let lets: ReturnType<typeof unnotifiedLets>
      try { lets = unnotifiedLets(script.code, handlers) } catch { return } // the compiler reports it
      if (!lets.length) return
      // Read as the template renders: a callback in it ([use]="(el) => f(el, x)") reads the value when it runs.
      for (const l of lets) {
        // #1137: a write in a block that binds the name is to the block's.
        if (!unnotifiedLets(script.code, [...expressions(parsed.nodes, 'writes', l.name)]).some((w) => w.name === l.name)) continue
        if (![...expressions(parsed.nodes, true, l.name)].some((e) => { try { return referencesNames(e, new Set([l.name]), true) } catch { return false } })) continue
        report(script.start + l.start, `${l.name} changes but isn't state(), so the page won't show the change: let ${l.name} = state(${l.init.length > 40 || l.init.includes('\n') ? '…' : l.init === 'undefined' ? '' : l.init})`)
      }
    },
  },
  {
    // #883 S2: `const doubled = count * 2` reads count once, at setup: shown by the template, it never follows it.
    name: 'state-snapshot',
    check({ file, source, parsed, elements, report }) {
      const script = parsed.script
      if (!script) return
      const handlers = elements.flatMap((el) => el.attrs.flatMap((a) => (a.kind === 'event' ? [a.expr] : a.kind === 'model' ? [`${a.expr} = undefined`] : [])))
      let found: ReturnType<typeof snapshots>
      try { found = snapshots(script.code, handlers, formName(splitImports(script.code, file, source, script.start).imports.map((i) => i.text))) } catch { return } // the compiler reports it
      for (const f of found) {
        if (![...expressions(parsed.nodes, true, f.name)].some((e) => { try { return referencesNames(e, new Set([f.name]), true) } catch { return false } })) continue
        // The initialiser as written (script.code has its TypeScript blanked), found by its position, with the TypeScript
        // that follows it, up to the next code (n as { … } over lines: blanked, so outside the parsed initialiser). An object literal is
        // parenthesised, or it would read as the function's body.
        const at = script.start + f.initStart
        let end = script.start + f.initEnd
        for (let j = end; j < script.start + script.code.length && /\s/.test(script.code[j - script.start]!); j++) if (!/\s/.test(source[j]!)) end = j + 1
        const raw = source.slice(at, end)
        const init = raw[0] === '{' ? `(${raw})` : raw
        report(script.start + f.start, `${f.name} is worked out once from ${f.signal}, so the page won't follow ${f.signal}'s changes: ${f.kind} ${f.name} = derived(() => ${init.length > 40 || init.includes('\n') ? '…' : init})`, { start: at, end, text: `derived(() => ${init})` })
      }
    },
  },
  {
    name: 'html-nesting',
    check: htmlNesting,
  },
  {
    // #1127: `import './x.css'` in a script isn't linked into any page: in a build the stylesheet is dropped (or emitted
    // for an island and never linked). An import that gives a value (?inline, ?url, ?raw) is the script's own; a CSS
    // module's classes are too, but its stylesheet is no more linked (#827).
    name: 'script-css-import',
    check({ file, source, parsed, report }) {
      for (const script of [parsed.script, parsed.serverScript]) {
        if (!script) continue
        let imports: { text: string; start: number }[]
        try { imports = splitImports(script.code, file, source, script.start, true).imports } catch { continue } // the compiler reports it
        for (const i of imports) {
          const from = (/^import\s*(['"])(.*)\1/.exec(i.text) ?? /^import\s+(?!type\b)[^'"]*?\bfrom\s*(['"])(.*?)\1/.exec(i.text))?.[2]
          const m = from && /\.(css|scss|sass|less|styl|stylus|pcss|postcss)(?:\?(.*))?$/.exec(from)
          if (!m || /(^|&)(inline|url|raw)\b/.test(m[2] ?? '')) continue
          // #827: a CSS module's class names reach the script, but its stylesheet is no more linked than a bare import's
          report(script.start + i.start, /\.module\.\w+(\?|$)/.test(from) && !/^import\s*['"]/.test(i.text)
            ? `'${from}' is a CSS module imported in the script: its class names work, but no page links its stylesheet, so they style nothing. Use a <style scoped> block, or @import a .css file in the template`
            : m[1] === 'css'
            ? `'${from}' is imported in the script, where no page links it: import it in the template instead, @import '${from}' (each page that uses the component links it)`
            : `'${from}' is imported in the script, where no page links it: a template @import takes CSS, so compile it to a .css file and @import that`)
        }
      }
    },
  },
  {
    name: 'img-alt',
    check({ elements: all, report }) {
      // An img in a figure with a caption may go without (#2217: the caption describes it)
      const captioned = new Set(all.filter((f) => f.tag === 'figure' && f.children.some((c) => c.type === 'element' && c.tag === 'figcaption')).flatMap((f) => [...elements(f.children)]))
      for (const el of all) {
        if (el.tag === 'img' && !has(el, 'alt') && !captioned.has(el)) report(el.start, '<img> without alt: describe the image, or use alt="" when it is decoration')
        if (el.tag === 'area' && has(el, 'href') && !has(el, 'alt')) report(el.start, '<area href> without alt: say where the link goes') // #2217
      }
    },
  },
  {
    name: 'label-field',
    check({ elements: all, components, report }) {
      for (const el of all) {
        // An empty for names nothing (#2211)
        if (el.tag !== 'label' || el.attrs.some((a) => a.kind !== 'event' && a.name.toLowerCase() === 'for' && !(a.kind === 'static' && a.value === ''))) continue
        // A component or a slot inside may render the field: given the benefit of the doubt.
        if (![...labelable(el.children)].some((e) => labels(e) || components.has(e.tag) || e.tag === 'slot')) {
          report(el.start, '<label> names no field: put the field inside it, or point to one with for="id"')
        }
      }
    },
  },
  {
    name: 'accessible-name',
    check({ elements, components, report }) {
      for (const el of elements) {
        // An input button's name is its value, an image one's its alt (#2216); submit and reset have one of their own
        const type = el.tag === 'input' ? el.attrs.find((a) => a.kind === 'static' && a.name.toLowerCase() === 'type') : undefined
        const kind = type?.kind === 'static' ? String(type.value).toLowerCase() : ''
        if (kind === 'button' || kind === 'image') {
          const own = kind === 'button' ? 'value' : 'alt'
          if (!given(el, own) && !labelled(el)) report(el.start, `<input type="${kind}"> has no accessible name: give it ${kind === 'button' ? 'a value' : 'an alt'}, aria-label or title`)
          continue
        }
        if (el.tag !== 'button' && !(el.tag === 'a' && has(el, 'href'))) continue
        if (!labelled(el) && !named(el.children, components)) report(el.start, `<${el.tag}> has no accessible name: give it text, aria-label or title`)
      }
    },
  },
]

/**
 * Lint a `.tscl` file's template with the built-in rules and `extra` ones, at the levels in `config`. Throws a
 * located `ClarusError` for a syntax error, as `parse` does.
 * @example
 * ```ts
 * import { lint } from 'clarusjs/compiler'
 * for (const m of lint(source, 'src/components/card.tscl')) console.log(`${m.line}:${m.column} ${m.rule}: ${m.message}`)
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#lint
 */
export function lint(source: string, file: string, config: LintConfig = {}, extra: LintRuleDef[] = [], options: { envPrefix?: string | string[] } = {}): LintMessage[] {
  return lintParsed(parse(source, file), source, file, config, extra, options)
}

/** @internal `lint()` on a parse the caller already has (#1747: `clarusjs check`'s shared one), read only. */
export function lintParsed(parsed: ParsedFile, source: string, file: string, config: LintConfig = {}, extra: LintRuleDef[] = [], options: { envPrefix?: string | string[] } = {}): LintMessage[] {
  // Everything that can read a name: the template's expressions, the script, input types and defaults, type aliases.
  const corpus = [
    ...expressions(parsed.nodes),
    parsed.script?.code ?? '',
    parsed.serverScript?.code ?? '', // #430
    ...parsed.inputs.flatMap((i) => [i.type, i.default ?? '']),
    ...parsed.types.map((t) => t.type),
  ].join('\n')
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length
  // Lines a {{-- clarusjs-ignore [rules] --}} comment covers: its own and the next, for the rules it names (or all).
  const ignored = new Map<number, Set<string> | 'all'>()
  for (const m of source.matchAll(IGNORE_RE)) {
    const names = m[1]!.split(/[\s,]+/).filter(Boolean)
    const line = lineOf(m.index + m[0].length)
    for (const l of [line, line + 1]) ignored.set(l, names.length ? new Set(names) : 'all')
  }
  const base = {
    file,
    source,
    parsed,
    elements: [...elements(parsed.nodes)],
    components: new Set(parsed.imports.map((i) => i.name)),
    // Not a property (obj.name), but a spread (...name) is a read.
    reads: (name: string) => new RegExp(`(?<![\\w$])(?<!(?<!\\.\\.)\\.)${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(corpus),
    envPrefix: [options.envPrefix ?? 'VITE_'].flat(),
  }

  const out: LintMessage[] = []
  const add = (rule: string, code: Code | undefined, severity: LintMessage['severity'], start: number, message: string, fix?: LintFix) => {
    const { line, column } = new ClarusError(message, file, source, start)
    const skip = ignored.get(line)
    if (skip === 'all' || skip?.has(rule)) return
    out.push({ rule, ...(code ? { code } : {}), severity, message, file, line, column, start, ...(fix ? { fix } : {}) })
  }
  for (const rule of [...lintRules, ...extra]) {
    // Code that doesn't do what it says is an error by default: the rest are warnings.
    const level = config[rule.name] ?? (rule.name === 'server-env-in-browser' || rule.name === 'factory-shadow' || rule.name === 'one-root' ? 'error' : 'warn')
    if (level === 'off') continue
    const code = ruleCode(rule)
    try {
      rule.check({ ...base, report: (start, message, fix) => add(rule.name, code, level === 'error' ? 'error' : 'warning', start, message, fix) })
    } catch (err) {
      // A project's rule with a bug: said where it shows, rather than ending check or the editor's diagnostics.
      add(rule.name, undefined, 'error', 0, `the rule failed: ${(err as Error).message}`)
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

/**
 * The source with the findings' fixes applied. Overlapping fixes: the first one (by position) wins; run lint again for
 * the rest.
 * @example
 * ```ts
 * import { applyFixes, lint } from 'clarusjs/compiler'
 * const fixed = applyFixes(source, lint(source, 'src/components/card.tscl'))
 * ```
 * @since 0.16.0
 * @stability stable
 * @see https://clarusjs.com/reference/compiler#applyfixes
 */
export function applyFixes(source: string, messages: readonly Pick<LintMessage, 'fix'>[]): string {
  const fixes = messages.flatMap((m) => (m.fix ? [m.fix] : [])).sort((a, b) => a.start - b.start)
  const kept: LintFix[] = []
  for (const f of fixes) if (!kept.length || f.start >= kept.at(-1)!.end) kept.push(f)
  return kept.reduceRight((text, f) => text.slice(0, f.start) + f.text + text.slice(f.end), source)
}
