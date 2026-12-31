// <script> analysis and signal rewrites. Reads `count` → `count.get()`, writes `count++` → `count.set(count.get() + 1)`.
import type { Code } from './codes.ts'
import { freeNames, resolve } from './free-names.ts'
import { tokenizer, parse as acornParse, parseExpressionAt } from 'acorn'
import { FOR_IMPLICIT } from './parse.ts'
import { ClarusError } from './errors.ts'
import { stripExpr, stripTypes, typedExprRange } from './strip-types.ts'
import { jsdocImports, tags, typedefs } from './jsdoc.ts'

// state(): local state; derived(): computed; shared(store): a local name for a store's signal (see runtime/signals.ts).
// input: an @input of an island, a read-only signal its parent updates (see runtime: attach returns an update).
// model: a @model input, the one kind a component may write (writes go to the parent: two-way binding).
export type Signals = Map<string, 'state' | 'derived' | 'shared' | 'input' | 'model'>

// Minimal ESTree node view; acorn produces ESTree with start/end offsets.
type N = { type: string; start: number; end: number; [key: string]: any }
type Hook = (node: N, parent: N | null, key: string) => string | undefined

const OPTS = { ecmaVersion: 'latest', sourceType: 'module' } as const

function isNode(v: unknown): v is N {
  return !!v && typeof (v as N).type === 'string' && typeof (v as N).start === 'number'
}

// Child slots that hold names, not reads.
function isBinding(parent: N | null, key: string): boolean {
  if (!parent) return false
  switch (parent.type) {
    case 'MemberExpression': return key === 'property' && !parent.computed
    case 'Property': case 'MethodDefinition': case 'PropertyDefinition': return key === 'key' && !parent.computed
    case 'VariableDeclarator': return key === 'id'
    case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': return key === 'id' || key === 'params'
    case 'LabeledStatement': case 'BreakStatement': case 'ContinueStatement': return key === 'label'
    case 'ImportSpecifier': case 'ImportDefaultSpecifier': case 'ExportSpecifier': return true
  }
  return false
}

// Print `node` from `code`, replacing any subtree for which `hook` returns a string.
function print(node: N, code: string, hook: Hook, parent: N | null = null, key = ''): string {
  const replaced = hook(node, parent, key)
  if (replaced !== undefined) return replaced
  const kids: { node: N; key: string }[] = []
  for (const [k, v] of Object.entries(node)) {
    if (Array.isArray(v)) for (const c of v) { if (isNode(c)) kids.push({ node: c, key: k }) }
    else if (isNode(v) && k !== 'loc') kids.push({ node: v, key: k })
  }
  kids.sort((a, b) => a.node.start - b.node.start)
  let out = ''
  let pos = node.start
  for (const kid of kids) {
    if (kid.node.start < pos) continue // shorthand property: key and value share a range
    out += code.slice(pos, kid.node.start) + print(kid.node, code, hook, node, kid.key)
    pos = kid.node.end
  }
  return out + code.slice(pos, node.end)
}

// #432: a <script> is JavaScript (acorn), while clarusjs check reads it with TypeScript: TypeScript-only syntax is an
// error here, named, so the build, dev and check agree. TypeScript: <script lang="ts"> (strip-types.ts).
const TS = 'TypeScript syntax in a <script> (scripts are JavaScript): '
// A script runs once per use of its component (inside render() and attach()): no module of its own to export from
const EXPORT_WHY = "its names are for this component's template, and it runs once per use. Put a value other files need in a .ts module and import it here; a type can be exported (export interface, export type), or written as a JSDoc @typedef"
const TS_WHERE = '. For TypeScript, write <script lang="ts">; in JavaScript, types come from JSDoc, @input and the .ts modules a script imports'

/** What TypeScript construct starts where acorn stopped (`pos`), if it looks like one. */
function typescriptAt(code: string, pos: number): string | null {
  const before = code.slice(0, pos).trimEnd()
  const at = code.slice(pos)
  if (/^as\s/.test(at) && /[\w$)\]]$/.test(before)) return 'an as cast'
  if (/^satisfies\s/.test(at)) return 'a satisfies check'
  if (/^!(?!=)/.test(at) && /[\w$)\]]$/.test(before)) return 'a non-null assertion (!)'
  if (/^:/.test(at) && /[\w$)\]]$/.test(before)) return 'a type annotation'
  if (/(^|[\n;{}])\s*(interface|enum)\s*$/.test(before) || /(^|[\n;{}])\s*(interface|enum|type\s+[\w$]+\s*[=<])/.test(code.slice(code.lastIndexOf('\n', pos - 1) + 1, pos + 40))) return 'a type declaration'
  if (/^</.test(at) && /\bfunction\s+[\w$]+$|[\w$]$/.test(before)) return 'type parameters (<T>)'
  if (/<[^<>]*>\s*\(?$/.test(before)) return 'a type argument (<…>)'
  return null
}

// Tokens that may stand between a type argument's < and >: names, literals and type punctuation, not operators.
const TYPE_TOKENS = new Set(['name', 'string', 'num', ',', '.', '[', ']', '{', '}', ':', '?', '|', '&', '=>', '(', ')', 'true', 'false', 'null', 'void', 'typeof', 'new', '...'])

/**
 * A type argument written in JavaScript (#432): a name touching a `<`, type tokens, the matching `>` (a `>>` closes
 * two), then `(`. f<T>(x) is f < T > (x) here; spaced comparisons (a < b), and strings and regexes (tokens of their
 * own), never match. Where it starts and how it reads, or null.
 */
function typeArgumentIn(code: string): { start: number; text: string; what: string; comparison: string } | null {
  let tokens: { type: { label: string }; value?: unknown; start: number; end: number }[]
  try { tokens = [...tokenizer(code, OPTS)] as typeof tokens } catch { return null } // not even tokens: acorn says why
  for (let i = 1; i < tokens.length; i++) {
    const lt = tokens[i]!
    const name = tokens[i - 1]!
    if (lt.value !== '<' || name.type.label !== 'name' || name.end !== lt.start) continue
    let depth = 1
    let j = i + 1
    for (; j < tokens.length && depth > 0; j++) {
      const t = tokens[j]!
      if (t.value === '<') depth++
      else if (t.value === '>') depth--
      else if (t.value === '>>') depth -= 2
      else if (t.value === '>>>') depth -= 3
      else if (!TYPE_TOKENS.has(t.type.label) && t.type.label !== 'keyof') break
      if (depth < 0) break
    }
    if (depth !== 0 || tokens[j]?.type.label !== '(') continue
    let k = i - 1 // back over a member chain: api.get<T>(…)
    while (k >= 2 && tokens[k - 1]!.type.label === '.' && tokens[k - 2]!.type.label === 'name') k -= 2
    // function f<T>(x) declares type parameters; anything else passes a type argument.
    const what = tokens[k - 1]?.type.label === 'function' ? 'type parameters' : 'a type argument'
    // a<b>(c) is valid JavaScript too (two comparisons), so say how to write the comparison both read alike. Only for
    // a plain name between the brackets: a<Map<K, V>>(c) is no comparison anyone meant.
    const between = code.slice(lt.end, tokens[j - 1]!.start).trim()
    let p = j + 1
    for (let open = 1; p < tokens.length && open; p++) open += tokens[p]!.type.label === '(' ? 1 : tokens[p]!.type.label === ')' ? -1 : 0
    const inside = code.slice(tokens[j]!.end, tokens[p - 1]!.start).trim()
    const comparison = /^[\w$.]+$/.test(between) && tokens[j - 1]!.value === '>' ? `(${code.slice(tokens[k]!.start, lt.start)} < ${between}) > ${inside.includes(',') ? `(${inside})` : inside}` : ''
    return { start: tokens[k]!.start, text: `${code.slice(tokens[k]!.start, tokens[j - 1]!.end)}(…)`, what, comparison }
  }
  return null
}

// One compile asks for the same script about 10 times and each expression several times (#925); the trees are only read.
// ponytail: emptied whole at 500 entries (a dev session would grow it otherwise); an LRU if a page ever needs more.
const scripts = new Map<string, N>()
const exprs = new Map<string, N>()
function memo(cache: Map<string, N>, code: string, parse: (code: string) => N): N {
  let ast = cache.get(code)
  if (!ast) {
    ast = parse(code) // failures throw, uncached: each caller locates its own error
    if (cache.size >= 500) cache.clear()
    cache.set(code, ast)
  }
  return ast
}

export function parseScript(code: string, file = '<script>', source = code, offset = 0): N {
  return memo(scripts, code, () => parseScriptOnce(code, file, source, offset))
}

function parseScriptOnce(code: string, file: string, source: string, offset: number): N {
  // Valid JavaScript or not (f<A, B>(x) in an arrow's body, new Map<K, V>()), a type argument is named first.
  const arg = typeArgumentIn(code)
  if (arg) throw new ClarusError(`${TS}${arg.what}, ${arg.text}${TS_WHERE}${arg.comparison ? ` (for a comparison, add parentheses: ${arg.comparison})` : ''}`, file, source, offset + arg.start, 'CL0061')
  try {
    return acornParse(code, OPTS) as unknown as N
  } catch (e) {
    const pos = (e as { pos?: number }).pos ?? 0
    const ts = typescriptAt(code, pos)
    if (ts) throw new ClarusError(TS + ts + TS_WHERE, file, source, offset + pos, 'CL0061')
    throw new ClarusError(`script: ${(e as Error).message.replace(/ \(\d+:\d+\)$/, '')}`, file, source, offset + pos, 'CL0059')
  }
}

/** Throw a located ClarusError for a script that isn't JavaScript (#432): what clarusjs check runs before reading it. */
export function checkScript(code: string, file: string, source: string, offset: number): void {
  parseScript(code, file, source, offset)
}

function parseExpr(expr: string): N {
  return memo(exprs, expr, parseExprOnce)
}

function parseExprOnce(expr: string): N {
  const ast = parseExpressionAt(expr, 0, OPTS) as unknown as N
  // acorn drops wrapping parens from the node range: `({ a })` gives a node ending before `)`. Allow exactly those.
  const open = (expr.slice(0, ast.start).match(/\(/g) ?? []).length
  if (!/^[\s(]*$/.test(expr.slice(0, ast.start)) || expr.slice(ast.end).replace(/\s/g, '') !== ')'.repeat(open)) {
    throw Object.assign(new SyntaxError('expected a single expression'), { pos: ast.end })
  }
  return ast
}

function located<T>(fn: () => T, what: string, file: string, source: string, offset: number): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof ClarusError) throw e
    throw new ClarusError(`${what}: ${(e as Error).message.replace(/ \(\d+:\d+\)$/, '')}`, file, source, offset, 'CL0060')
  }
}

/** Throw a located ClarusError unless `expr` is exactly one JS expression. */
export function checkExpr(expr: string, file: string, source: string, offset: number): void {
  located(() => parseExpr(expr), 'invalid expression', file, source, offset)
}

/**
 * A handler written as a function rather than statements (`inc`, `obj.save`, `obj?.save`, `(e) => f(e)`), as Vue reads
 * one: where that function is in `code`, so the compiler and check call it with $event (#832). `chain`: an optional
 * member (`obj?.save`), called inside its chain (`obj?.save($event)`) so a missing `obj` is a no-op. Statements: undefined.
 */
export function handlerFunction(code: string): { start: number; end: number; chain?: true; typed: [number, number] } | undefined {
  try {
    const js = stripExpr(code, true).code // check reads it with its types
    const body = (acornParse(js, OPTS) as unknown as N).body as N[]
    const e = body.length === 1 && body[0]!.type === 'ExpressionStatement' ? (body[0]!.expression as N) : undefined
    if (!e) return undefined
    // `typed`: the function with its assertions (`cb as Handler`, `(cb satisfies H)`), as check gives it to TypeScript:
    // the statement's expression as TypeScript reads it (parentheses and comments around it left out, so it's balanced).
    const typed = js === code ? [e.start, e.end] as [number, number] : typedExprRange(code) ?? [e.start, e.end]
    if (e.type === 'ChainExpression' && (e.expression as N).type === 'MemberExpression') return { start: e.start, end: e.end, chain: true, typed }
    return /^(Identifier|MemberExpression|ArrowFunctionExpression|FunctionExpression)$/.test(e.type) ? { start: e.start, end: e.end, typed } : undefined
  } catch { return undefined }
}

/** `code` as statements: a handler written as a function, called with $event (#832); otherwise as it is. */
export const handlerStatements = (code: string): string => {
  const f = handlerFunction(code)
  if (f?.chain) return `${code.slice(f.start, f.end)}($event)`
  return f ? `(${code.slice(f.start, f.end)})($event)` : code
}

/** A handler that awaits outside any function of its own: it runs as an async function (#832). */
export function handlerAwaits(code: string): boolean {
  try { return !!topLevelAwait(acornParse(stripExpr(code, true).code, OPTS) as unknown as N) } catch { return false }
}

/** Throw a located ClarusError unless `code` parses as statements (event handlers may hold several). */
export function checkHandler(code: string, file: string, source: string, offset: number, signals?: Signals): void {
  const ast = located(() => acornParse(code, OPTS) as unknown as N, 'invalid event handler', file, source, offset)
  if ((ast.body as N[]).some((n) => n.type === 'ImportDeclaration' || n.type.startsWith('Export'))) {
    throw new ClarusError('imports and exports in event handlers are not supported', file, source, offset, 'CL0060')
  }
  if (signals?.size) walkNames(ast, code, new Set(signals.keys()), (node, active) => {
    const wrong = awaitInPattern(node, active)
    if (wrong) throw new ClarusError(wrong, file, source, offset, 'CL0066')
    return undefined
  })
}

/** Every name bound by a declaration pattern: `a`, `{ a, b: [c] }`, `...rest`, `x = 1`. */
function patternNames(p: N | null | undefined, out: Set<string> = new Set()): Set<string> {
  if (!p) return out
  switch (p.type) {
    case 'Identifier': out.add(p.name); break
    case 'ObjectPattern': for (const prop of p.properties as N[]) patternNames(prop.type === 'RestElement' ? prop.argument : prop.value, out); break
    case 'ArrayPattern': for (const el of p.elements as (N | null)[]) patternNames(el, out); break
    case 'AssignmentPattern': patternNames(p.left, out); break
    case 'RestElement': patternNames(p.argument, out); break
  }
  return out
}

/** The names a parameter pattern binds, as written (a slot fill's `{ item, index }`). */
export const boundNames = (pattern: string): Set<string> => patternNames(parseExpr(`(${pattern}) => 0`).params[0])

/** Names a scope node declares for its own body (params, block-level declarations, loop heads, catch params). */
function scopeNames(node: N, parent?: N | null): Set<string> {
  const names = new Set<string>()
  const declare = (stmt: N) => {
    if (stmt.type === 'VariableDeclaration') for (const d of stmt.declarations as N[]) patternNames(d.id, names)
    else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) names.add(stmt.id.name)
  }
  switch (node.type) {
    case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
      for (const p of node.params as N[]) patternNames(p, names)
      if (node.type === 'FunctionExpression' && node.id) names.add(node.id.name)
      if (node.body.type === 'BlockStatement') (node.body.body as N[]).forEach(declare)
      hoistedVars(node.body, names) // #883 C3: a var in a nested block belongs to the whole function
      break
    case 'BlockStatement': case 'StaticBlock': (node.body as N[]).forEach(declare); break
    // #883: a switch's cases share a scope, which the discriminant is outside of.
    case 'SwitchCase': for (const c of parent?.cases ?? []) (c.consequent as N[]).forEach(declare); break
    case 'ForStatement': if (node.init) declare(node.init); break
    case 'ForInStatement': case 'ForOfStatement': declare(node.left); break
    case 'CatchClause': patternNames(node.param, names); break
  }
  return names
}

/** Names a `var` declares anywhere in a function body (nested blocks, loops, try), not inside nested functions. */
function hoistedVars(node: unknown, names: Set<string>): void {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const n of node) hoistedVars(n, names); return }
  const n = node as N
  if (typeof n.type !== 'string') return
  if (/Function/.test(n.type) || n.type === 'ClassExpression' || n.type === 'ClassDeclaration') return
  if (n.type === 'VariableDeclaration' && n.kind === 'var') for (const d of n.declarations as N[]) patternNames(d.id, names)
  for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end' && k !== 'loc') hoistedVars(n[k], names)
}

/** Whether a `var` in a block or loop head of the script (not a nested function) binds `name`: hoisted to its scope. */
export function hoistsVar(code: string, name: string): boolean {
  const names = new Set<string>()
  try { for (const s of parseScript(code).body as N[]) if (s.type !== 'VariableDeclaration') hoistedVars(s, names) } catch { /* located later */ }
  return names.has(name)
}

/** [start, end] ranges of template literals in `code`, so formatting never touches their contents. */
export function templateRanges(code: string): [number, number][] {
  const ranges: [number, number][] = []
  print(parseScript(code), code, (node) => {
    if (node.type === 'TemplateLiteral') ranges.push([node.start, node.end])
    return undefined
  })
  return ranges
}

/** Parenthesize expressions whose meaning changes when inlined as an argument or arrow body (`a, b`, `{ … }`). */
export function wrapExpr(expr: string): string {
  const t = parseExpr(expr).type
  return t === 'SequenceExpression' || t === 'ObjectExpression' ? `(${expr})` : expr
}

/**
 * Whether a script calls a runtime function it didn't import or declare at its top level: effect(), which (like
 * state() and derived()) a script uses without importing. `imports` are the script's import statements.
 */
export function usesRuntime(code: string, imports: readonly string[], name: string): boolean {
  if (scriptNames(code).has(name) || imports.some((line) => scriptNames(line).has(name))) return false
  let found = false
  print(parseScript(code), code, (node, parent, key) => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === name && !isBinding(parent, key)) found = true
    return undefined
  })
  return found
}

/** Names declared at the top level of <script>: variables, functions, classes. */
/** The names a script declares at its top level, each with where and how (for linters). */
export function scriptDeclarations(code: string): { name: string; start: number; kind: 'import' | 'function' | 'class' | 'variable' }[] {
  const out: { name: string; start: number; kind: 'import' | 'function' | 'class' | 'variable' }[] = []
  const pattern = (p: N | null | undefined): void => {
    if (!p) return
    if (p.type === 'Identifier') out.push({ name: p.name, start: p.start, kind: 'variable' })
    else if (p.type === 'ObjectPattern') for (const prop of p.properties as N[]) pattern(prop.type === 'RestElement' ? prop.argument : prop.value)
    else if (p.type === 'ArrayPattern') for (const el of p.elements as (N | null)[]) pattern(el)
    else if (p.type === 'AssignmentPattern') pattern(p.left)
    else if (p.type === 'RestElement') pattern(p.argument)
  }
  for (const stmt of parseScript(code).body as N[]) {
    const decl = stmt.type === 'ExportNamedDeclaration' && stmt.declaration ? (stmt.declaration as N) : stmt
    if (decl.type === 'VariableDeclaration') for (const d of decl.declarations as N[]) pattern(d.id)
    else if ((decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration') && decl.id) out.push({ name: decl.id.name, start: decl.id.start, kind: decl.type === 'FunctionDeclaration' ? 'function' : 'class' })
    else if (decl.type === 'ImportDeclaration') for (const spec of decl.specifiers as N[]) out.push({ name: spec.local.name, start: spec.local.start, kind: 'import' })
  }
  return out
}

/**
 * The values an import statement imports from `from` under their own name, with where each is in it (#1129: the
 * compiler doesn't import them again, and check doesn't declare them again). `renamed`: those imported under another
 * name too (`useId as uid`), with the name they're exported as (`imported`).
 */
export function importedAs(text: string, from: string, renamed = false): { name: string; imported: string; start: number; end: number }[] {
  const stmt = (parseScript(text).body as N[])[0]
  if (stmt?.type !== 'ImportDeclaration' || stmt.source.value !== from || stmt.importKind === 'type') return []
  return (stmt.specifiers as N[])
    .filter((spec) => spec.type === 'ImportSpecifier' && spec.importKind !== 'type' && (renamed || spec.imported.name === spec.local.name))
    .map((spec) => ({ name: spec.local.name, imported: spec.imported.name, start: spec.start, end: spec.end }))
}

/**
 * #1299: `lens(x, …)` (the runtime's, named `lens` here) given one of `names` (the island's own signals): in a script
 * those are read as values, so it would get a value, not a signal. Each with where it starts and the path written
 * directly (`cart.items[0]`), for the error.
 */
export function lensesOfState(code: string, lens: string, names: Set<string>): { start: number; name: string; path: string; keys: string }[] {
  const found: { start: number; name: string; path: string; keys: string }[] = []
  // `lens` is followed too: a local of that name (a parameter) is the script's own function.
  walkNames(parseScript(code), code, new Set([...names, lens]), (node, active) => {
    const [first, ...rest] = (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === lens && active.has(lens) ? node.arguments : []) as N[]
    if (first?.type === 'Identifier' && active.has(first.name)) {
      const part = (a: N) => (a.type === 'Literal' && typeof a.value === 'string' && /^[A-Za-z_$][\w$]*$/.test(a.value) ? `.${a.value}` : `[${code.slice(a.start, a.end)}]`)
      found.push({ start: node.start, name: first.name, path: first.name + rest.map(part).join(''), keys: rest.map((a) => code.slice(a.start, a.end)).join(', ') })
    }
    return undefined
  })
  return found
}

/** The store a script's `let name = shared(store)` names, as written (`store`, `stores.cart`), if it declares one. */
export function sharedStore(code: string, name: string): string | undefined {
  for (const n of parseScript(code).body as N[]) {
    if (n.type !== 'VariableDeclaration') continue
    const d = (n.declarations as N[]).find((x) => x.id.type === 'Identifier' && x.id.name === name && x.init?.type === 'CallExpression' && x.init.callee.name === 'shared')
    const arg = d?.init.arguments[0] as N | undefined
    if (arg) return code.slice(arg.start, arg.end)
  }
}

const RUNTIME_USE = { state: 'state', derived: 'derived values', shared: 'shared state' } as const

/** The script's own top-level bindings of state, derived or shared, other than the runtime's (imported unaliased). */
export function runtimeBindings(code: string, imports: readonly { text: string; start: number }[]): ReturnType<typeof scriptDeclarations> {
  const own = new Set(imports.flatMap((imp) => importedAs(imp.text, 'clarusjs/runtime').map((x) => imp.start + x.start)))
  return scriptDeclarations(code).filter((d) => Object.hasOwn(RUNTIME_USE, d.name) && !(d.kind === 'import' && own.has(d.start)))
}

/**
 * #1131: the script's own top-level `state`, `derived` or `shared` (an import from elsewhere or under an alias, a
 * function, a class, a variable), where the compiler needs the runtime's: the script calls the name (its calls are
 * compiled as signals, whoever's function it is) or, for `state`, the island has inputs (the client module imports
 * it). Two bindings of one name: a SyntaxError in the browser. `code` is the whole script, `imports` its import
 * statements (splitImports); the runtime's own name, imported unaliased from clarusjs/runtime, is allowed (#1129).
 */
export function runtimeShadow(code: string, imports: readonly { text: string; start: number }[], inputs: boolean): { start: number; message: string; code: Code } | undefined {
  const bound = runtimeBindings(code, imports)
  if (!bound.length) return undefined
  const called = new Set<string>() // calls to the top-level name, not to a function's own of that name
  walkNames(parseScript(code), code, new Set(bound.map((d) => d.name)), (node, active) => {
    if (node.type === 'CallExpression' && active.has(node.callee.name)) called.add(node.callee.name)
    return undefined
  })
  const d = bound.find((x) => called.has(x.name) || (x.name === 'state' && inputs))
  if (!d) return undefined
  const name = d.name as keyof typeof RUNTIME_USE
  const other = `other${name[0]!.toUpperCase()}${name.slice(1)}`
  // An import's own specifier, renamed: `{ state as otherState }`, `{ batch as otherState }`, `* as otherState`.
  const imp = d.kind === 'import' ? imports.find((x) => d.start >= x.start && d.start < x.start + x.text.length) : undefined
  const spec = imp && ((parseScript(imp.text).body as N[])[0]?.specifiers as N[]).find((x) => x.local.start === d.start - imp.start)
  const renamed = !spec ? '' : spec.type === 'ImportSpecifier' ? `{ ${spec.imported.name ?? spec.imported.value} as ${other} }` : spec.type === 'ImportNamespaceSpecifier' ? `* as ${other}` : other
  return {
    start: d.start, code: 'CL0068',
    message: `\`${name}\` is the runtime's name in a component script, which the compiler uses for ${RUNTIME_USE[name]}: ` +
      (spec ? `import it under another name, as ${renamed}` : `rename this ${d.kind} (${other})`),
  }
}

export function scriptNames(code: string): Set<string> {
  const names = new Set<string>()
  for (const stmt of parseScript(code).body as N[]) {
    if (stmt.type === 'VariableDeclaration') {
      for (const d of stmt.declarations as N[]) patternNames(d.id, names)
    } else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) {
      names.add(stmt.id.name)
    } else if (stmt.type === 'ImportDeclaration') {
      for (const spec of stmt.specifiers as N[]) names.add(spec.local.name)
    }
  }
  return names
}

function signalCall(init: N | null | undefined): 'state' | 'derived' | 'shared' | undefined {
  if (init?.type !== 'CallExpression' || init.callee.type !== 'Identifier') return undefined
  const name = init.callee.name
  return name === 'state' || name === 'derived' || name === 'shared' ? name : undefined
}

/**
 * Take the `import` statements out of a <script> so they can go at the top of the compiled modules. Their text is
 * blanked in the body (same length, newlines kept), so positions in the rest of the script don't move.
 * Island scripts are bundled for the browser, so `node:` imports are a build error.
 */
/** Import statements (text and offset in `code`), and the body with them blanked out. */
export function splitImports(code: string, file: string, source: string, offset: number, server = false): { imports: { text: string; start: number }[]; body: string } {
  const imports: { text: string; start: number }[] = []
  let body = code
  for (const stmt of parseScript(code, file, source, offset).body as N[]) {
    if (stmt.type !== 'ImportDeclaration') continue
    const from = String(stmt.source.value)
    if (!server && from.startsWith('node:')) {
      throw new ClarusError(`\`${from}\` can't be imported in an island script: the script is bundled for the browser`, file, source, offset + stmt.start, 'CL0029')
    }
    imports.push({ text: code.slice(stmt.start, stmt.end), start: stmt.start })
    body = body.slice(0, stmt.start) + code.slice(stmt.start, stmt.end).replace(/[^\n]/g, ' ') + body.slice(stmt.end)
  }
  return { imports, body }
}

/**
 * A `<script server>` (#430): its imports (hoisted to the server module, `node:` allowed: it never reaches a browser),
 * the rest (run at the top of render), and whether it awaits at the top level (then render is async).
 */
export function serverScriptParts(code: string, file: string, source: string, offset: number): { imports: string[]; body: string; awaits: boolean } {
  const ast = parseScript(code, file, source, offset)
  const imports: string[] = []
  let body = code
  for (const stmt of ast.body as N[]) {
    if (stmt.type.startsWith('Export')) throw new ClarusError(`a <script server> can't export a value: ${EXPORT_WHY}`, file, source, offset + stmt.start, 'CL0064')
    if (stmt.type !== 'ImportDeclaration') continue
    imports.push(code.slice(stmt.start, stmt.end))
    body = body.slice(0, stmt.start) + code.slice(stmt.start, stmt.end).replace(/[^\n]/g, ' ') + body.slice(stmt.end)
  }
  return { imports, body, awaits: !!topLevelAwait(ast) }
}

/**
 * Type annotations for type checking, which reads the script (JavaScript) as TypeScript: JSDoc `@param`, `@returns`,
 * `@type` and `@typedef` as annotations; otherwise `: any` on the untyped parameters of the script's own functions and
 * of callbacks passed straight to them (a strict project would report each). Other callbacks keep their context.
 */
export function scriptAnnotations(code: string): { at: number; text: string }[] {
  const ast = parseScript(code)
  const comments: { text: string; start: number; end: number }[] = []
  acornParse(code, { ...OPTS, onComment: (block, text, start, end) => { if (block && text.startsWith('*')) comments.push({ text: `/*${text}*/`, start, end }) } })
  // The doc comment right before `start` (only whitespace between).
  const docBefore = (start: number) => {
    let found: string | undefined
    for (const c of comments) if (c.end <= start) found = /\S/.test(code.slice(c.end, start)) ? undefined : c.text
    return found
  }
  const isFn = (n: N | null | undefined) => !!n && (n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression')
  // The script's own top-level functions, by name, with their parameters. (Top level only: a nested function of the
  // same name as an import isn't what a top-level call reaches.)
  // ponytail: a top-level name shadowed inside a nested scope is still taken as the script's own; resolve scopes if
  // that ever matters.
  const own = new Map<string, N[]>()
  // …and which of their parameters JSDoc types: a callback passed there takes that type from context (no fallback any)
  const typedParam = new Map<string, (i: number) => boolean>()
  const typedBy = (doc: string | undefined, params: N[]) => {
    const named = doc ? tags(doc).filter((t) => t.tag === 'param' && t.type && t.name && !t.name.includes('.')) : []
    return (i: number) => { const p = params[i]; const id = p?.type === 'AssignmentPattern' ? p.left : p; return id?.type === 'Identifier' ? named.some((t) => t.name === id.name) : !!named[i] }
  }
  for (const stmt of ast.body as N[]) {
    if (stmt.type === 'FunctionDeclaration' && stmt.id) { own.set(stmt.id.name, stmt.params); typedParam.set(stmt.id.name, typedBy(docBefore(stmt.start), stmt.params)) }
    if (stmt.type === 'VariableDeclaration') for (const d of stmt.declarations as N[]) if (d.id.type === 'Identifier' && isFn(d.init)) { own.set(d.id.name, d.init.params); typedParam.set(d.id.name, typedBy(docBefore(stmt.start), d.init.params)) }
  }
  const edits: { at: number; text: string }[] = []
  const targets = new Set<N>() // untyped: `: any`
  const docs = new Map<N, string>() // function → its doc comment
  const typed = new Set<N>() // functions a variable's @type types: their parameters take it
  print(ast, code, (node, parent, key) => {
    if (node.type === 'VariableDeclaration') {
      const doc = docBefore(node.start)
      const type = doc && tags(doc).find((t) => t.tag === 'type')?.type
      for (const d of node.declarations as N[]) {
        if (type && d.id.type === 'Identifier' && node.declarations.length === 1) {
          edits.push({ at: d.id.end, text: `: ${type}` })
          if (isFn(d.init)) typed.add(d.init)
        } else if (doc && isFn(d.init)) docs.set(d.init, doc)
      }
    }
    if (node.type === 'FunctionDeclaration' || (isFn(node) && parent?.type !== 'VariableDeclarator')) {
      const doc = docBefore(parent?.type === 'MethodDefinition' ? parent.start : node.start)
      if (doc) docs.set(node, doc)
    }
    if (node.type === 'FunctionDeclaration' || (isFn(node) && ((parent?.type === 'VariableDeclarator' && key === 'init') || parent?.type === 'MethodDefinition'))) targets.add(node)
    const params = node.type === 'CallExpression' && node.callee.type === 'Identifier' ? own.get(node.callee.name) : undefined
    // A callback for a parameter with a default is typed by that default: only the others have no type.
    if (params) (node.arguments as N[]).forEach((arg, i) => { if (isFn(arg) && params[i]?.type !== 'AssignmentPattern' && !typedParam.get(node.callee.name)?.(i)) targets.add(arg) })
    return undefined
  })
  for (const fn of new Set([...targets, ...docs.keys()])) {
    if (typed.has(fn)) continue
    const all = docs.has(fn) ? tags(docs.get(fn)!) : []
    const params = all.filter((t) => t.tag === 'param' && t.name && !t.name.includes('.'))
    const bareArrow = fn.type === 'ArrowFunctionExpression' && fn.params.length === 1 && !code.slice(fn.start, fn.params[0].start).includes('(')
    const returns = all.find((t) => (t.tag === 'returns' || t.tag === 'return') && t.type)?.type
    let annotated = false
    ;(fn.params as N[]).forEach((p, i) => {
      const at = p.type === 'AssignmentPattern' ? p.left : p
      const tag = at.type === 'Identifier' ? params.find((t) => t.name === at.name) : at.type === 'RestElement' && at.argument.type === 'Identifier' ? params.find((t) => t.name === at.argument.name) : params[i]
      let type = tag?.type
      if (type && at.type === 'RestElement') type = type.startsWith('...') ? `${type.slice(3)}[]` : type
      if (!type) {
        if (!targets.has(fn) || p.type === 'AssignmentPattern') return
        type = p.type === 'RestElement' ? 'any[]' : 'any'
      }
      if (bareArrow) edits.push({ at: p.start, text: '(' })
      // [name] in JSDoc: optional (a parameter with a default already is). A bare arrow's return type follows its `)`.
      const optional = tag?.optional && at === p && p.type === 'Identifier' ? '?' : ''
      edits.push({ at: at.end, text: `${optional}: ${type}${bareArrow ? `)${returns ? `: ${returns}` : ''}` : ''}` })
      if (bareArrow) annotated = true
    })
    if (returns && bareArrow && !annotated) edits.push({ at: fn.params[0].start, text: '(' }, { at: fn.params[0].end, text: `): ${returns}` })
    if (returns && !bareArrow) {
      const close = code.indexOf(')', fn.params.length ? (fn.params as N[])[fn.params.length - 1].end : fn.start)
      if (close !== -1 && close < fn.body.start) edits.push({ at: close + 1, text: `: ${returns}` })
    }
  }
  for (const c of comments) {
    const types = typedefs(c.text)
    if (types) edits.push({ at: c.end, text: ` ${types}` })
  }
  return edits.sort((a, b) => a.at - b.at)
}

/** A script's JSDoc `@import { A } from '…'` tags, as `import type` lines for the top of the checked file. */
export function scriptTypeImports(code: string): string[] {
  const out: string[] = []
  acornParse(code, { ...OPTS, onComment: (block, text) => { if (block && text.startsWith('*')) out.push(...jsdocImports(text)) } })
  return out
}

// Globals that only exist on a server runtime. An island's script also runs in the browser and its state() values
// are written into the page, so reading these would leak server data (or simply fail in the browser).
const SERVER_GLOBALS = new Set(['process', 'Deno', 'Bun', 'require'])

const serverOnly = (ast: N, _code: string, declared: Set<string>, file: string, source: string, offset: number): void => {
  // A read of the global: by scope, so a parameter or local of that name is the code's own, and { process } reads it
  // (free-names.ts, #1788 review)
  const id = freeNames(ast).filter((x) => SERVER_GLOBALS.has(x.name) && !declared.has(x.name)).sort((a, b) => a.start - b.start)[0]
  if (id) {
    const why = `\`${id.name}\` is server-only: an island's script also runs in the browser, and its state and props are sent to the browser in the page`
    throw new ClarusError(why, file, source, offset + id.start, 'CL0029')
  }
}

/**
 * The same check for what an island compiles in besides its script: a factory's default, defModel()'s { get, set }
 * and an @input's default (`expr` at `offset` in the file), which the script check doesn't see (their statements are
 * blanked in it). One that doesn't parse is left to its own located error.
 */
export function checkServerGlobals(expr: string, declared: Set<string>, file: string, source: string, offset: number): void {
  let ast: N
  try { ast = parseExpr(expr) } catch { return }
  serverOnly(ast, expr, declared, file, source, offset)
}

export function analyzeScript(code: string, file: string, source: string, offset: number): Signals {
  const signals: Signals = new Map()
  const ast = parseScript(code, file, source, offset)
  const declared = scriptNames(code)
  serverOnly(ast, code, declared, file, source, offset)
  // @for row names ($count, $first…) would be shadowed by a row's own: refused as script names.
  for (const stmt of ast.body as N[]) {
    const ids: N[] = stmt.type === 'VariableDeclaration' ? (stmt.declarations as N[]).map((d) => d.id as N) : stmt.type === 'FunctionDeclaration' && stmt.id ? [stmt.id as N] : []
    for (const id of ids) {
      if (id.type === 'Identifier' && FOR_IMPLICIT.includes(id.name as string)) throw new ClarusError(`"${id.name}" is a @for row name: name it something else`, file, source, offset + id.start, 'CL0068')
    }
  }
  // render() and attach() are synchronous: an await outside any function would be invalid JavaScript in them.
  const tla = topLevelAwait(ast)
  if (tla) throw new ClarusError("an island's <script> can't await at the top level (the browser attaches it without waiting): await data on the server in a <script server>, or in the browser inside a function, such as a resource()'s fetcher or an event handler", file, source, offset + tla.start, 'CL0065')
  for (const stmt of ast.body as N[]) {
    if (stmt.type.startsWith('Export')) {
      throw new ClarusError(`a <script> can't export a value: ${EXPORT_WHY}`, file, source, offset + stmt.start, 'CL0064')
    }
    if (stmt.type !== 'VariableDeclaration') continue
    for (const d of stmt.declarations as N[]) {
      const kind = signalCall(d.init)
      if (kind && d.id.type === 'Identifier') signals.set(d.id.name, kind)
    }
  }
  // #883: a destructured state() gives plain values (and a const in the browser); count.set()/count.get() on a
  // signal's name compiles to count.get().set(). A Map's get(key) and set(key, value) take more arguments.
  walkNames(ast, code, new Set(signals.keys()), (node, active) => {
    const kind = node.type === 'VariableDeclarator' && node.id.type !== 'Identifier' && signalCall(node.init)
    const wrong = kind ? `${kind}() can't be destructured: declare one state per name, or one state holding the object` : signalMethod(node, active) ?? awaitInPattern(node, active)
    if (wrong) throw new ClarusError(wrong, file, source, offset + node.start, 'CL0066') // a declarator starts at its pattern
    return undefined
  })
  return signals
}

/** A destructuring assignment to a state whose pattern awaits or yields (#1303 review): the rewrite runs it in a function of its own. */
function awaitInPattern(node: N, active: Set<string>): string | undefined {
  if (node.type !== 'AssignmentExpression' || node.operator !== '=' || !/Pattern$/.test(node.left.type)) return undefined
  let target = false, waits: string | undefined
  const walk = (n: N) => {
    if (!n || typeof n !== 'object' || /Function/.test(n.type)) return
    if (n.type === 'Identifier' && active.has(n.name)) target = true
    if (n.type === 'AwaitExpression' || n.type === 'YieldExpression') waits = n.type === 'AwaitExpression' ? 'await' : 'yield'
    for (const v of Object.values(n)) for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object' && typeof (c as N).type === 'string') walk(c as N)
  }
  walk(node.left)
  return target && waits ? `a destructuring assignment to a state can't ${waits} inside its pattern: ${waits} the value first, into a const, and use that` : undefined
}

/** `count.get()` or `count.set(v)` on a signal's name: what to write instead. */
function signalMethod(node: N, active: Set<string>): string | undefined {
  const c = node.callee // a member whose object is a name: only an Identifier has one
  if (node.type !== 'CallExpression' || c.computed || !active.has(c.object?.name)) return undefined
  const n = c.object.name, args = node.arguments.length
  if (c.property.name === 'get' && !args) return `${n}.get(): read it as ${n}`
  if (c.property.name === 'set' && args === 1) return `${n}.set(…): write ${n} = …`
}

// Scope-aware: a parameter or local that shadows a signal name turns the rewrite off inside that scope.
// A `var` anywhere in a function body shadows for the whole function (hoistedVars).
/** Do these import statements bring in form from clarusjs/forms (so `form(x)` is the engine's, not a function of its own)? */
export function formName(imports: string[]): string | undefined {
  for (const line of imports) {
    if (!/from\s*['"]clarusjs\/forms['"]/.test(line)) continue
    const m = /\{[^}]*\bform\b(?:\s+as\s+([A-Za-z_$][\w$]*))?[^}]*\}/.exec(line)
    if (m) return m[1] ?? 'form'
  }
}

/** Does `node` await or yield outside the functions it holds? */
const waits = (node: unknown): boolean => {
  if (!node || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some(waits)
  const n = node as N
  if (/Function/.test(n.type)) return false
  return n.type === 'AwaitExpression' || n.type === 'YieldExpression' || Object.keys(n).some((k) => k !== 'type' && waits(n[k]))
}

/**
 * #1299 (#839 C1): a change in place to a state, found as `mutationsOf` finds it (a property written, incremented or
 * deleted, or a mutating method called, on a chain of members from the state's name), as the parts of a copy along its
 * path: the root's name, the keys to the changed part, and the change made to that part's copy (`(__cl_o) => …`). Not
 * for an optional chain (`form?.a.push(x)`: nothing to copy when it's missing) or a private field.
 */
type InPlace = { root: string; start: number; keys: string; f: string; lift?: string[]; guard?: string }
/** An expression that runs no code of its own when evaluated: a literal, a name, a read, `[]`/`{}` of those, a function. */
const inert = (n: N): boolean => n.type === 'Literal' || n.type === 'Identifier' || n.type === 'ThisExpression'
  || n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression'
  || (n.type === 'TemplateLiteral' && (n.expressions as N[]).every(inert))
  || (n.type === 'MemberExpression' && inert(n.object) && (!n.computed || inert(n.property)))
  || (n.type === 'ArrayExpression' && (n.elements as (N | null)[]).every((e) => !e || (e.type !== 'SpreadElement' && inert(e))))
  || (n.type === 'ObjectExpression' && (n.properties as N[]).every((p) => p.type === 'Property' && !p.computed && inert(p.value)))
  || (n.type === 'UnaryExpression' && n.operator !== 'delete' && inert(n.argument))
  || (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === '__cl_row') // a keyed row's place: reads only

function inPlace(node: N, isRoot: (n: N) => boolean, rec: (n: N) => string): InPlace | undefined {
  // The members from the root out, to the changed part's parent (an assignment's) or the part itself (a method's).
  const path = (n: N): N[] | undefined => {
    const out: N[] = []
    for (; n.type === 'MemberExpression'; n = n.object) {
      if (n.optional || n.property.type === 'PrivateIdentifier') return undefined
      out.unshift(n)
    }
    return isRoot(n) ? out : undefined
  }
  let on: N, pieces: N[], change: (o: string, piece: (i: number) => string) => string
  // `x ||= v`, `&&=`, `??=`: v runs only if the part says so, so it stays inside the change.
  const logical = node.type === 'AssignmentExpression' && /^(\|\||&&|\?\?)=$/.test(node.operator)
  if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed && !node.callee.optional && !node.optional && Object.hasOwn(MUTATORS, node.callee.property.name)) {
    on = node.callee.object
    const method = node.callee.property.name as string
    // count.set(1) on a state is C5's error, not a Map's set()
    if (on.type === 'Identifier' && method === 'set' && node.arguments.length === 1) return undefined
    pieces = node.arguments
    change = (o, piece) => `${o}.${method}(${pieces.map((_, i) => piece(i)).join(', ')})`
  } else {
    const target = node.type === 'AssignmentExpression' ? node.left : node.type === 'UpdateExpression' ? node.argument : node.type === 'UnaryExpression' && node.operator === 'delete' ? node.argument : null
    if (target?.type !== 'MemberExpression' || target.optional || target.property.type === 'PrivateIdentifier') return undefined
    on = target.object
    const last = target.computed ? [target.property] : []
    pieces = node.type === 'AssignmentExpression' && !logical ? [...last, node.right] : last
    change = (o, piece) => {
      const part = `${o}${target.computed ? `[${piece(0)}]` : `.${target.property.name}`}`
      // A logical assignment's value that runs nothing: in its place, grouped.
      if (logical) return `${part} ${node.operator} (${rec(node.right)})`
      if (node.type === 'AssignmentExpression') return `${part} ${node.operator} ${piece(pieces.length - 1)}`
      if (node.type === 'UpdateExpression') return node.prefix ? `${node.operator}${part}` : `${part}${node.operator}`
      return `delete ${part}`
    }
    // A logical assignment whose value runs code (`form.a ||= (form.b = 1)`, `||= await …`) is written as JavaScript
    // defines it, `form.a || (form.a = …)`: the part read first, the value only if needed, then worked out before the
    // copy as any assignment's. Its keys are then worked out twice, so only keys that run nothing are taken.
    if (logical && !inert(node.right)) {
      if (!(path(target) ?? []).every((m) => !m.computed || inert(m.property))) return undefined
      const found = inPlace({ ...node, operator: '=' }, isRoot, rec)
      return found && { ...found, guard: `${rec(target)} ${node.operator.slice(0, -1)}` }
    }
  }
  const members = path(on)
  if (!members) return undefined
  const rootNode: N = on.type === 'Identifier' ? on : members[0]!.object
  const root = rootNode.name as string, start = rootNode.start
  // The keys to the part, then the pieces (an assignment's last key and value, a method's arguments), are worked out
  // first, in that order, as JavaScript does, and before the copy: one that writes the state (items.push(items.pop()))
  // lands first, and one that awaits stays in the function that awaits. Names, literals and plain reads stay in place.
  const plain = (n: N): boolean => n.type === 'Literal' || n.type === 'Identifier' || n.type === 'ThisExpression'
    || (n.type === 'TemplateLiteral' && !n.expressions.length)
    || (n.type === 'MemberExpression' && !n.optional && plain(n.object) && (!n.computed || plain(n.property)))
    || (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === '__cl_row') // a row's place: reads only
  const computed = members.filter((m) => m.computed).map((m) => m.property as N)
  const all = [...computed, ...pieces]
  const lift = all.some((p) => !plain(p.type === 'SpreadElement' ? p.argument : p))
  const spread = (i: number) => pieces[i]!.type === 'SpreadElement'
  let k = 0
  const keys = members.map((m) => (!m.computed ? JSON.stringify(m.property.name) : lift ? `__cl_a${k++}` : rec(m.property))).join(', ')
  const at = (i: number) => (lift ? `${spread(i) ? '...' : ''}__cl_a${computed.length + i}` : rec(pieces[i]!))
  const f = `(__cl_o) => ${change('__cl_o', at)}`
  if (!lift) return { root, start, keys, f }
  return { root, start, keys, f, lift: all.map((p) => (p.type === 'SpreadElement' ? `[${rec(p)}]` : `(${rec(p)})`)) }
}
/**
 * A change `inPlace` found, written with `call` (the browser's write or the server's at), its lifted pieces first. As a
 * statement, one starting with `(` gets `void` before it, so it never continues the line above (no semicolons).
 */
function inPlaceCall(found: InPlace, call: string, parent: N | null): string {
  // The pieces worked out first, as the arguments of a function making the write; a logical assignment's read first.
  const made = found.lift ? `((${found.lift.map((_, i) => `__cl_a${i}`).join(', ')}) => ${call})(${found.lift.join(', ')})` : call
  const out = found.guard ? `(${found.guard} (${made}))` : made
  return parent?.type === 'ExpressionStatement' && out[0] === '(' ? `void ${out}` : out
}

function clientHook(code: string, signals: Signals, entered: WeakSet<N> = new WeakSet(), forms?: string, server = false): Hook {
  const hook: Hook = (node, parent, key) => {
    const rec = (n: N) => print(n, code, hook, node, '')
    const isSignal = (n: N) => n.type === 'Identifier' && signals.has(n.name)
    if (!entered.has(node)) {
      const names = scopeNames(node, parent)
      const shadowed = [...names].filter((n) => signals.has(n))
      // A local of the same name as the imported form() is the script's own function: not special.
      const formHidden = !!forms && names.has(forms)
      if (shadowed.length || formHidden) {
        // Marked while it prints with the inner names (so that print doesn't enter it again), then unmarked: a node can
        // be printed twice (a logical assignment's read and its write), each time with its own names (#1331 review).
        entered.add(node)
        const inner: Signals = new Map([...signals].filter(([n]) => !shadowed.includes(n)))
        try {
          return print(node, code, clientHook(code, inner, entered, formHidden ? undefined : forms, server), parent, key)
        } finally {
          entered.delete(node)
        }
      }
    }
    if (!server && node.type === 'VariableDeclaration' && node.kind === 'let' && (node.declarations as N[]).every((d) => signalCall(d.init))) {
      return 'const' + print({ ...node, kind: 'const', start: node.start + 3 }, code, hook, parent, key)
    }
    // form(x) from clarusjs/forms takes the signal itself, as shared() does: the engine reads and follows it.
    if (forms && node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === forms && node.arguments[0] && isSignal(node.arguments[0])) {
      const [first, ...rest] = node.arguments as N[]
      return `${forms}(${first!.name}${rest.map((a) => `, ${rec(a)}`).join('')})`
    }
    const provided = !server && provideCall(node, rec)
    if (provided) return provided
    // #1299: a change in place to a state, a shared store or a model: a copy along its path, set on it.
    const found = inPlace(node, (n) => n.type === 'Identifier' && WRITABLE.has(signals.get(n.name)!), rec)
    if (found) return inPlaceCall(found, `__cl_write(${found.root}, [${found.keys}], ${found.f})`, parent)
    if (node.type === 'UpdateExpression' && isSignal(node.argument)) {
      const name = node.argument.name
      const op = node.operator[0]
      if (parent?.type === 'ExpressionStatement') return `${name}.set(${name}.get() ${op} 1)` // value unused
      return node.prefix
        ? `(${name}.set(${name}.get() ${op} 1), ${name}.get())`
        : `((__cl_v) => (${name}.set(__cl_v ${op} 1), __cl_v))(${name}.get())`
    }
    // #883 C2: a destructuring assignment to signals assigns temporaries, then sets each signal from its own, and keeps
    // the assignment's value: [a, b] = [b, a].
    if (node.type === 'AssignmentExpression' && node.operator === '=' && /Pattern$/.test(node.left.type)) {
      const targets = new Map<N, string>()
      const find = (p: N | null): void => {
        if (!p) return
        if (isSignal(p)) targets.set(p, `__cl_s[${targets.size}]`)
        else if (p.type === 'ArrayPattern') (p.elements as (N | null)[]).forEach(find)
        else if (p.type === 'ObjectPattern') for (const q of p.properties as N[]) find(q.type === 'RestElement' ? q : q.value)
        else if (p.type === 'AssignmentPattern') find(p.left)
        else if (p.type === 'RestElement') find(p.argument)
      }
      find(node.left)
      if (targets.size) {
        // Each target assigns a slot (__cl_s[i]); a default reading a target reads its slot once filled, else the state,
        // and the states whose slots were filled are set after, even if a later target throws. So it does what
        // JavaScript does ({ a, c = a } = p gives c the new a; a target never reached isn't written), with no read of a
        // state up front (an effect destructuring into states doesn't follow them). A shorthand property is written
        // out ({ a } → { a: __cl_s[0] }).
        const slot = new Map([...targets].map(([t, v]) => [t.name as string, v] as const).reverse())
        const inPattern: Hook = (n, parent, key) =>
          targets.get(n) ?? (n.type === 'Property' && n.shorthand && (targets.has(n.value) || targets.has(n.value.left))
            ? `${n.key.name}: ${print(n.value, code, inPattern, n, 'value')}`
            : isSignal(n) && !isBinding(parent, key) && slot.has(n.name) ? `(${slot.get(n.name)!.slice(7, -1)} in __cl_s ? ${slot.get(n.name)} : ${n.name}.get())` : hook(n, parent, key))
        const pattern = print(node.left, code, inPattern, node, 'left')
        const sets = [...targets].map(([t, v]) => `${v.slice(7, -1)} in __cl_s && ${t.name}.set(${v})`).join('; ')
        // The right side in parentheses: a sequence ((0, [3, 4])) stays one argument.
        return `((__cl_v, __cl_s = []) => { try { (${pattern} = __cl_v) } finally { ${sets} } return __cl_v })((${rec(node.right)}))`
      }
    }
    if (node.type === 'AssignmentExpression' && isSignal(node.left)) {
      const name = node.left.name
      const right = rec(node.right)
      const value = node.operator === '=' ? right : `${name}.get() ${node.operator.slice(0, -1)} (${right})`
      if (parent?.type === 'ExpressionStatement') return `${name}.set(${value})` // value unused
      // Used (a = b = v): set() returns nothing (#1226).
      return `((__cl_v) => (${name}.set(__cl_v), __cl_v))(${value})`
    }
    if (node.type === 'Property' && node.shorthand && isSignal(node.value)) {
      return `${node.key.name}: ${node.value.name}.get()`
    }
    if (isSignal(node) && !isBinding(parent, key)) return `${node.name}.get()`
    return undefined
  }
  return hook
}

/** Whether an expression depends on being in the browser: reads `browser` (the name, not a property of that name), or
 * asks `typeof window` / `typeof document`. ponytail: an alias of either is not seen. */
export function browserTest(node: unknown, parent?: N, key?: string): boolean {
  if (!node || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some((x) => browserTest(x, parent, key))
  const n = node as N
  if (n.type === 'Identifier') return n.name === 'browser' && !((parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) || (parent?.type === 'Property' && key === 'key' && !parent.computed))
  if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier' && /^(window|document)$/.test(n.argument.name)) return true
  for (const k in n) if (k !== 'type' && browserTest(n[k], n, k)) return true
  return false
}

/**
 * The names the script's top-level code assigns (`n++`, `items = […]`) outside the functions it declares: `written`
 * the same way on the server and in the browser, `guarded` where a write depends on being in the browser (one side's
 * own on purpose, so those names keep the browser's value).
 */
function topLevelWrites(ast: N): { written: Set<string>; guarded: Set<string> } {
  const written = new Set<string>()
  const guarded = new Set<string>()
  // The part of a statement that runs whatever its test says: the test itself, a for's initializer, an assignment's value.
  const head: Record<string, string[]> = { IfStatement: ['test'], ConditionalExpression: ['test'], WhileStatement: ['test'], DoWhileStatement: ['test'], ForStatement: ['init', 'test'], SwitchStatement: ['discriminant'], LogicalExpression: ['left'], AssignmentExpression: ['right'] }
  // Names a block declares for itself (let, const, class, a for's let, a catch's parameter) shadow the top level's.
  const own = (n: N): string[] => {
    const names = new Set<string>()
    const decl = (d: N | null | undefined) => {
      if (d?.type === 'VariableDeclaration' && d.kind !== 'var') for (const x of d.declarations as N[]) patternNames(x.id, names)
      else if (d?.type === 'ClassDeclaration' && d.id) names.add(d.id.name)
    }
    if (n.type === 'BlockStatement' || n.type === 'StaticBlock') (n.body as N[]).forEach(decl)
    else if (n.type === 'SwitchStatement') (n.cases as N[]).forEach((c) => (c.consequent as N[]).forEach(decl))
    else if (/^For(In|Of)?Statement$/.test(n.type)) decl(n.init ?? n.left)
    else if (n.type === 'CatchClause' && n.param) patternNames(n.param, names)
    return [...names]
  }
  const visit = (node: unknown, into: Set<string>, hidden: Set<string>): void => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((x) => visit(x, into, hidden))
    const n = node as N
    if (/Function/.test(n.type)) return
    const shadows = own(n)
    if (shadows.length) hidden = new Set([...hidden, ...shadows])
    // A write that depends on the browser (under `if (browser)`, `browser && …`, or with `browser ? … : …` as its value)
    // (or a switch on it, or a loop whose condition is: `switch (typeof window)`, `while (browser && …)`).
    const test = /^(If|While|DoWhile|For)Statement$|ConditionalExpression/.test(n.type) ? n.test : n.type === 'SwitchStatement' ? n.discriminant : n.type === 'LogicalExpression' ? n.left : n.type === 'AssignmentExpression' ? n.right : null
    const to = test && browserTest(test) ? guarded : into
    const target = n.type === 'AssignmentExpression' ? n.left : n.type === 'UpdateExpression' ? n.argument : null
    if (target && target.type !== 'MemberExpression') {
      const names = new Set<string>()
      patternNames(target, names)
      for (const x of names) if (!hidden.has(x)) to.add(x)
    }
    // A change in place (`items.push(2)`, `form.a = 1`) writes its root: compiled to a copy along its path (#1299).
    const changed = inPlace(n, (x) => x.type === 'Identifier' && !hidden.has(x.name), () => '')
    if (changed) to.add(changed.root)
    for (const k in n) visit(n[k], head[n.type]?.includes(k) ? into : to, hidden)
  }
  visit(ast.body, written, new Set())
  return { written, guarded }
}

/**
 * #1526: a script's top-level `const id = useId()` declarators (useId imported from clarusjs/runtime, under any name),
 * and `let id = useId()` where the script never assigns `id` again, each with its statement. An island's ids go into
 * its state, so attach reuses the server's.
 */
function idDeclarators(imports: string[], body: string): { stmt: N; decl: N }[] {
  const names = new Set(imports.flatMap((t) => importedAs(t, 'clarusjs/runtime', true).filter((x) => x.imported === 'useId').map((x) => x.name)))
  if (!names.size) return []
  const made = (d: N) => d.id.type === 'Identifier' && d.init?.type === 'CallExpression' && d.init.callee.type === 'Identifier' && names.has(d.init.callee.name) && !d.init.arguments.length
  const found = (parseScript(body).body as N[])
    .filter((n) => n.type === 'VariableDeclaration' && (n.kind === 'const' || n.kind === 'let'))
    .flatMap((stmt) => (stmt.declarations as N[]).filter(made).map((decl) => ({ stmt, decl })))
  const lets = new Set(found.filter((x) => x.stmt.kind === 'let').map((x) => x.decl.id.name as string))
  const assigned = lets.size ? new Set(writesTo(body, lets).map((w) => w.name)) : lets
  return found.filter((x) => x.stmt.kind === 'const' || !assigned.has(x.decl.id.name))
}

/** The statements that only make ids (idDeclarators): a script with only these (and declarations) is stateless. */
export function useIds(imports: string[], body: string): N[] {
  const ids = idDeclarators(imports, body)
  const decls = new Set(ids.map((x) => x.decl))
  return [...new Set(ids.map((x) => x.stmt))].filter((n) => (n.declarations as N[]).every((d) => decls.has(d)))
}

/** The names of the ids an island's state carries (idDeclarators), one per declarator: `const id = useId(), title = 'x'` too. */
export const useIdNames = (imports: string[], body: string): string[] => idDeclarators(imports, body).map((x) => x.decl.id.name as string)

/** `printed` (a whole script) with `lines` after its last statement, indented as its first one. */
function addLines(printed: string, code: string, ast: N, lines: string[]): string {
  if (!lines.length) return printed
  const at = /[ \t]*$/.exec(code.slice(0, (ast.body as N[])[0]?.start ?? 0))![0]
  const tail = /\s*$/.exec(printed)![0]
  return printed.slice(0, printed.length - tail.length) + lines.map((l) => `\n${at}${l}`).join('') + tail
}

/**
 * Rewrite a script (or event handler) for the browser. With `stateFromServer`, each top-level `let x = state(init)`
 * starts from the value the server rendered with (`__cl_state.x`) when there is one, so `init` isn't re-run.
 */
export function rewriteClient(code: string, signals: Signals, options: { stateFromServer?: boolean; forms?: string; ids?: string[] } = {}): string {
  const ast = parseScript(code)
  const hook = clientHook(code, signals, new WeakSet(), options.forms)
  if (!options.stateFromServer) return code.slice(0, ast.start) + print(ast, code, hook) + code.slice(ast.end)
  const topLevel = new Set((ast.body as N[]).filter((n) => n.type === 'VariableDeclaration').flatMap((n) => n.declarations as N[]))
  const withState: Hook = (node, parent, key) => {
    // `let x = state()` becomes `const x = …`; re-print with this hook so the declarators below still see it.
    if (node.type === 'VariableDeclaration' && node.kind === 'let' && (node.declarations as N[]).every((d) => signalCall(d.init))) {
      return 'const' + print({ ...node, kind: 'const', start: node.start + 3 }, code, withState, parent, key)
    }
    if (topLevel.has(node) && node.id.type === 'Identifier' && signals.get(node.id.name) === 'state' && node.init?.arguments?.length) {
      const name = node.id.name
      const init = print(node.init.arguments[0] as N, code, hook)
      return `${name} = state(__cl_state && ${JSON.stringify(name)} in __cl_state ? __cl_state.${name} : ${init})`
    }
    // const id = useId(): the id the server made (#1526); a new one only where the server's isn't there.
    if (topLevel.has(node) && options.ids?.includes(node.id.name)) {
      const name = node.id.name
      return `${name} = __cl_state && ${JSON.stringify(name)} in __cl_state ? __cl_state.${name} : ${print(node.init, code, hook)}`
    }
    return hook(node, parent, key)
  }
  // The script ran on the server too: its top-level writes (`n++`, `items = [...items, 2]`) are in the server's final
  // state already. Back to that state once they've run again here, so they apply once and derived values follow (#883).
  // Only states the top-level code writes (not a handler or function, which runs later): the others can't drift.
  // A name the browser also writes on its own (`if (browser) n = 10`) keeps the browser's value: not re-seeded.
  const { written, guarded } = topLevelWrites(ast)
  const seeded = [...topLevel].filter((d) => d.id.type === 'Identifier' && signals.get(d.id.name) === 'state' && d.init?.arguments?.length && written.has(d.id.name) && !guarded.has(d.id.name)).map((d) => d.id.name as string)
  // All in one batch: a derived reading two of them never runs with one restored and the other not (#883 review).
  const reseed = seeded.length ? [`__cl_batch(() => { ${seeded.map((n) => `if (__cl_state && ${JSON.stringify(n)} in __cl_state) ${n}.set(__cl_state.${n})`).join('; ')} })`] : []
  return code.slice(0, ast.start) + addLines(print(ast, code, withState), code, ast, reseed) + code.slice(ast.end)
}

export function rewriteClientExpr(expr: string, signals: Signals): string {
  const ast = parseExpr(expr)
  return expr.slice(0, ast.start) + print(ast, expr, clientHook(expr, signals)) + expr.slice(ast.end)
}

/**
 * provide(key, value) calls (#465): the key must be a string literal naming a value; provide itself is reserved (a
 * script may not declare or import its own). Each call's key: a typed key's text, undefined where a block or function
 * declares that name for itself (not the top level's key: unread). Shared by build and check.
 */
export function providesIn(split: { imports: { text: string; start: number }[]; body: string }, file: string, source: string, offset: number): (string | { key: string | undefined })[] {
  for (const imp of split.imports) {
    if ((parseScript(imp.text).body[0] as N).specifiers.some((x: N) => x.local.name === 'provide')) throw new ClarusError('provide is reserved for context: rename this import (import { provide as other } …)', file, source, offset + imp.start, 'CL0067')
  }
  const code = split.body
  const found: (string | { key: string | undefined })[] = []
  const usage = "provide is called with a key and a value: provide('tabs', { value }), or provide(tabsKey, { value }) with a key from contextKey()"
  // `hidden`: the names the functions and blocks around declare for themselves, as rewriteServer's scoped hook tracks them
  const scoped = (hidden: ReadonlySet<string>, entered: WeakSet<N>): Hook => (node, parent, key) => {
    const own = entered.has(node) ? undefined : scopeNames(node, parent)
    if (own?.size) {
      entered.add(node)
      try { return print(node, code, scoped(new Set([...hidden, ...own]), entered), parent, key) } finally { entered.delete(node) }
    }
    if (node.type === 'Identifier' && node.name === 'provide' && !(parent?.type === 'CallExpression' && key === 'callee') && (!isBinding(parent, key) || parent?.shorthand)) {
      throw new ClarusError(usage, file, source, offset + node.start, 'CL0067')
    }
    const declared = (node.type === 'FunctionDeclaration' || node.type === 'VariableDeclarator' || node.type === 'ClassDeclaration') && node.id?.type === 'Identifier' && node.id.name === 'provide'
    if (declared) throw new ClarusError('provide is reserved for context: give this function another name', file, source, offset + node.start, 'CL0067')
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'provide') {
      const key = (node.arguments as N[])[0]
      // a string, or a typed key (contextKey<T>('tabs'), imported: provide(tabsKey, value))
      const typed = key && (key.type === 'Identifier' || key.type === 'MemberExpression')
      if (!key || (!typed && (key.type !== 'Literal' || typeof key.value !== 'string')) || node.arguments.length !== 2) {
        throw new ClarusError(usage, file, source, offset + node.start, 'CL0067')
      }
      // @context reads it by name, so the key must be one.
      if (!typed && !/^[A-Za-z_$][\w$]*$/.test(key.value)) throw new ClarusError(`provide's key "${key.value}" isn't a name @context can read: use letters, digits, _ or $, like 'tabs'`, file, source, offset + node.start, 'CL0067')
      found.push(typed ? { key: key.type === 'Identifier' && hidden.has(key.name) ? undefined : code.slice(key.start, key.end) } : key.value)
    }
    return undefined
  }
  print(parseScript(code, file, source, offset), code, scoped(new Set(), new WeakSet()))
  return found
}

/**
 * #1749: where a typed context key named `local` comes from in a module or script: its name, when declared there
 * (`const local = contextKey<T>('name', …)`), or the import it's bound by. `exported`: `local` is the name a module
 * exports (`export const local = …`, `export { x as local }`), not a binding of its own. Undefined otherwise
 * (a re-export, a key built at run time), and for code that doesn't parse. `code` is JavaScript or TypeScript.
 */
export function contextKeyOrigin(code: string, local: string, exported = false): { name: string } | { from: string; imported: string } | undefined {
  let body: N[]
  try { body = parseScript(stripTypes(code).code).body as N[] } catch { return undefined } // a .ts module, or a script
  // the names clarusjs/runtime's contextKey is imported as: a function of the module's own called contextKey isn't it
  const makers = new Set(body.flatMap((s) => (s.type === 'ImportDeclaration' && s.source.value === 'clarusjs/runtime' ? (s.specifiers as N[]) : []).filter((x) => x.type === 'ImportSpecifier' && (x.imported.name ?? x.imported.value) === 'contextKey').map((x) => x.local.name as string)))
  if (exported) {
    for (const stmt of body) {
      const spec = stmt.type === 'ExportNamedDeclaration' && !stmt.declaration && (stmt.specifiers as N[]).find((x) => (x.exported.name ?? x.exported.value) === local)
      if (!spec) continue
      if (stmt.source) return undefined // a re-export: not followed
      local = spec.local.name
      exported = false // `export { x as local }`: x, declared here
    }
  }
  for (const stmt of body) {
    if (exported && stmt.type !== 'ExportNamedDeclaration') continue
    if (stmt.type === 'ImportDeclaration') {
      const spec = (stmt.specifiers as N[]).find((x) => x.type === 'ImportSpecifier' && x.local.name === local)
      if (spec) return { from: stmt.source.value, imported: spec.imported.name ?? spec.imported.value }
    }
    const decl = stmt.type === 'ExportNamedDeclaration' && stmt.declaration ? (stmt.declaration as N) : stmt
    if (decl.type !== 'VariableDeclaration' || decl.kind !== 'const') continue
    for (const d of decl.declarations as N[]) {
      if (d.id.type !== 'Identifier' || d.id.name !== local) continue
      const init = d.init?.type === 'TSAsExpression' || d.init?.type === 'TSSatisfiesExpression' ? d.init.expression : d.init
      const name = init?.type === 'CallExpression' && init.callee.type === 'Identifier' && makers.has(init.callee.name) ? (init.arguments as N[])[0] : undefined
      return name?.type === 'Literal' && typeof name.value === 'string' ? { name: name.value } : undefined
    }
  }
  return undefined
}

/** provide(key, value) → provide(key, () => (value)): read when a child renders, so it sees current values. */
function provideCall(node: N, rec: (n: N) => string): string | undefined {
  if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || node.callee.name !== 'provide' || node.arguments.length !== 2) return undefined
  const [key, value] = node.arguments as N[]
  return `provide(${rec(key!)}, () => (${rec(value!)}))`
}

/** Whether `code` has any statement (comments and blank space don't count). */
export const hasStatements = (code: string): boolean => (parseScript(code).body as N[]).length > 0
/** Where the first statement starts in `code`, if it has one (#1654). */
export const firstStatement = (code: string): number | undefined => (parseScript(code).body as N[])[0]?.start

/** A <script server>'s provide(key, value) calls as provide(key, () => (value)), as the script's are (read when a child renders). */
export function provideGetters(code: string): string {
  const ast = parseScript(code)
  const hook: Hook = (node) => provideCall(node, (n) => print(n, code, hook))
  return code.slice(0, ast.start) + print(ast, code, hook) + code.slice(ast.end)
}

/** `browser`: a render module that runs in the browser (a client route, a child an island re-renders). */
/**
 * The server's script with each model with options (`names`) as the browser has it (#1789): a signal (__cl_s_x, made
 * by __cl_model in inputsLine) the script reads and writes through the browser's own rewrite, so a field written in
 * place, a destructuring default reading it and when a throwing get runs are the same on both sides. The template
 * reads its value after the script (emit-server.ts); a function of the script's that the template calls reads it live.
 */
export function serverModels(code: string, names: Set<string>, local: (name: string) => string = (n) => n): string {
  if (!names.size) return code
  const at = resolve(parseScript(code)).filter((x) => names.has(x.id.name)).sort((a, b) => b.id.start - a.id.start)
  if (!at.length) return code
  let out = code
  for (const x of at) out = out.slice(0, x.id.start) + (x.shorthand ? `${x.id.name}: ` : '') + `__cl_s_${local(x.id.name)}` + out.slice(x.id.end)
  const signals: Signals = new Map([...names].map((n) => [`__cl_s_${local(n)}`, 'model'] as const))
  const ast = parseScript(out)
  return out.slice(0, ast.start) + print(ast, out, clientHook(out, signals, new WeakSet(), undefined, true)) + out.slice(ast.end)
}

export function rewriteServer(code: string, browser = false): string {
  const ast = parseScript(code)
  // A top-level derived is computed again once the script has run, from the final state (#883): at its own line it
  // misses the writes after it. Only one written inline (derived(() => …), a function the client has too, not a name
  // that may hold another later) that reads a written name, or a derived that does: the others keep their value.
  // A name counts when it can't hold another function later: a const function, or a function declaration never assigned.
  // Only signals (state() and shared() bindings): a plain variable the script changes is no signal, so the browser's
  // derived doesn't follow it either.
  const { written } = topLevelWrites(ast)
  const states = (ast.body as N[]).flatMap((n) => (n.type === 'VariableDeclaration' ? (n.declarations as N[]) : [])).filter((d) => d.id.type === 'Identifier' && d.init?.type === 'CallExpression' && /^(state|shared)$/.test(d.init.callee.name)).map((d) => d.id.name as string)
  const reads = new Set(states.filter((n) => written.has(n)))
  const named = (name: string): N | undefined => {
    for (const n of ast.body as N[]) {
      if (n.type === 'FunctionDeclaration' && n.id?.name === name) return writesTo(code, new Set([name])).length ? undefined : n
      if (n.type === 'VariableDeclaration' && n.kind === 'const') {
        const d = (n.declarations as N[]).find((d) => d.id.type === 'Identifier' && d.id.name === name)
        if (d) return /FunctionExpression/.test(d.init?.type) ? d.init : undefined
      }
    }
    return undefined
  }
  const isDerived = (d: N) => {
    let arg = d.id.type === 'Identifier' && d.init?.type === 'CallExpression' && d.init.callee.name === 'derived' ? (d.init.arguments as N[])[0] : undefined
    // derived(stable(fn, equals)) (#1109): what it reads is fn's (#1777 review)
    if (arg?.type === 'CallExpression' && arg.callee.type === 'Identifier' && arg.callee.name === 'stable') arg = (arg.arguments as N[])[0]
    const fn = arg?.type === 'Identifier' ? named(arg.name) : arg && /FunctionExpression/.test(arg.type) ? arg : undefined
    if (!fn || !readsNames(fn, code, reads)) return false
    reads.add(d.id.name)
    return true
  }
  const again = new Set(reads.size ? (ast.body as N[]).flatMap((n) => (n.type === 'VariableDeclaration' ? (n.declarations as N[]) : [])).filter(isDerived) : [])
  const late = (ast.body as N[]).filter((n) => n.type === 'VariableDeclaration' && (n.declarations as N[]).some((d) => again.has(d)))
  // A state, derived or shared a function or block declares for itself (a parameter, a local) is its own: its calls
  // there stay as written, as in the browser.
  // #1299: a change in place to a top-level state (a plain variable here) is a copy along its path, assigned to it, as
  // in the browser: an initial value from a prop or a module is never changed under its owner.
  const lets = new Set((ast.body as N[]).flatMap((n) => (n.type === 'VariableDeclaration' && n.kind === 'let' ? (n.declarations as N[]) : [])).filter((d) => d.id.type === 'Identifier' && d.init?.type === 'CallExpression' && d.init.callee.name === 'state').map((d) => d.id.name as string))
  const scoped = (hidden: ReadonlySet<string>, entered: WeakSet<N>): Hook => {
    const hook: Hook = (node, parent, key) => {
      if (!entered.has(node)) {
        const shadows = [...scopeNames(node, parent)].filter((n) => (Object.hasOwn(RUNTIME_USE, n) || lets.has(n)) && !hidden.has(n))
        if (shadows.length) {
          entered.add(node) // while it prints with its own names only, as in the browser's hook
          try {
            return print(node, code, scoped(new Set([...hidden, ...shadows]), entered), parent, key)
          } finally {
            entered.delete(node)
          }
        }
      }
      if (late.includes(node) && node.kind === 'const') return 'let' + print({ ...node, kind: 'let', start: node.start + 5 }, code, hook, parent, key)
      const found = inPlace(node, (n) => n.type === 'Identifier' && lets.has(n.name) && !hidden.has(n.name), (n) => print(n, code, hook))
      // As a statement, its value unused: the new root, assigned.
      const at = found && `__cl_at(${found.root}, [${found.keys}], ${found.f})`
      if (found) return inPlaceCall(found, parent?.type === 'ExpressionStatement' && !found.lift ? `${found.root} = ${at}[0]` : `((__cl_p) => (${found.root} = __cl_p[0], __cl_p[1]))(${at})`, parent)
      if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return undefined
      const provided = provideCall(node, (n) => print(n, code, hook))
      if (provided) return provided
      if (hidden.has(node.callee.name)) return undefined
      const arg = node.arguments[0] as N | undefined
      const inner = arg ? print(arg, code, hook) : 'undefined'
      if (node.callee.name === 'state') return `(${inner})`
      if (node.callee.name === 'derived') return `(${inner})()`
      // A store's current value lives across requests on the server; render from its initial value instead, and from
      // a copy, so a render that mutates it can't change what the next request sees. In the browser there is one visitor:
      // its current value, as the island shows it, and no copy (a URL, currentUrl's value, can't be cloned: #904).
      // #1717: __cl_snapshot keeps a store's functions (its actions) by reference, where structuredClone throws
      if (node.callee.name === 'shared') return browser ? `(${inner}).get()` : `__cl_snapshot((${inner}).initial)`
      return undefined
    }
    return hook
  }
  // A hook per print: `entered` is the scopes one print went into.
  const hook = () => scoped(new Set(), new WeakSet())
  const lines = [...again].map((d) => `${d.id.name} = ${print(d.init, code, hook())}`)
  return code.slice(0, ast.start) + addLines(print(ast, code, hook()), code, ast, lines) + code.slice(ast.end)
}

export function referencesSignal(expr: string, signals: Signals): boolean {
  return referencesNames(expr, new Set(signals.keys()))
}

/** The signals a change in place writes back to (#1299): not an input or a derived value, which aren't the island's to write. */
const WRITABLE = new Set(['state', 'shared', 'model'])

/** Methods that change an array, a Map or a Set in place, and the copy that does the same as a new value. */
const MUTATORS: Record<string, (name: string) => string> = {
  push: (n) => `${n} = [...${n}, …]`,
  unshift: (n) => `${n} = […, ...${n}]`,
  pop: (n) => `${n} = ${n}.slice(0, -1)`,
  shift: (n) => `${n} = ${n}.slice(1)`,
  splice: (n) => `${n} = ${n}.toSpliced(…)`,
  sort: (n) => `${n} = ${n}.toSorted(…)`,
  reverse: (n) => `${n} = ${n}.toReversed()`,
  fill: (n) => `${n} = ${n}.map(…)`,
  copyWithin: (n) => `${n} = [...${n}]`,
  set: (n) => `${n} = new Map(${n}).set(…)`,
  add: (n) => `${n} = new Set(${n}).add(…)`,
  delete: (n) => `a copy without it: ${n} = new Map(${n}), then delete from that`,
  clear: (n) => `${n} = new Map() or new Set()`,
}

/** Walks `node` with the `names` not declared again in the scope at each node; `fn` returning '' skips one. */
function walkNames(node: N, code: string, names: Set<string>, fn: (n: N, active: Set<string>, parent: N | null, key: string) => string | undefined): void {
  const visit = (active: Set<string>, entered: WeakSet<N>): Hook => (n, parent, key) => {
    if (!entered.has(n)) {
      const shadowed = [...scopeNames(n, parent)].filter((x) => active.has(x))
      if (shadowed.length) {
        entered.add(n)
        print(n, code, visit(new Set([...active].filter((x) => !shadowed.includes(x))), entered), parent, key)
        return ''
      }
    }
    return fn(n, active, parent, key)
  }
  print(node, code, visit(names, new WeakSet()))
}

/** The name a member chain starts from (`form` in `form.b.c`, `items` in `items[0]`), if it is an identifier. */
function rootOf(node: N): N | undefined {
  let n = node
  while (n.type === 'MemberExpression') n = n.object
  return n.type === 'Identifier' ? n : undefined
}
/** A member chain as written, with computed parts shortened: `form.b.c`, `items[…]`. */
function chain(node: N): string {
  if (node.type === 'Identifier') return node.name
  if (node.type !== 'MemberExpression') return '…'
  return node.computed ? `${chain(node.object)}[…]` : `${chain(node.object)}.${node.property.name}`
}

/** The member right off a chain's root: `items[i]` in `items[i].tags.x`. */
function firstMember(node: N): N {
  let n = node
  while (n.object.type === 'MemberExpression') n = n.object
  return n
}
/** A part's key as written, for a hint: short source, else `i`. */
const keyText = (node: N, code: string) => { const t = code.slice(node.start, node.end); return t.length <= 16 ? t : 'i' }

/**
 * The copy to assign when `target` (a member chain from `root`) changes in place (#839 P1): an array element replaced
 * with `with()` (`items = items.with(i, { ...items[i], done: … })`), an object's property with a spread
 * (`form = { ...form, a: … }`). One level past the root is spelt out, deeper is `…`.
 */
function copyOf(root: string, target: N, code: string): string {
  const first = firstMember(target)
  const next = first === target ? undefined : (() => { let n = target; while (n.object !== first) n = n.object; return n })()
  const field = next && !next.computed ? `{ ...${root}[${keyText(first.property, code)}], ${next.property.name}: … }` : next ? `{ ...${root}[${keyText(first.property, code)}], … }` : '…'
  // A bracket with anything but a string names an element: an array's, most likely.
  if (first.computed && !(first.property.type === 'Literal' && typeof first.property.value === 'string')) {
    return `${root} = ${root}.with(${keyText(first.property, code)}, ${field}), or ${root}.map(…)`
  }
  return first.computed ? `${root} = { ...${root}, … }` : `${root} = { ...${root}, ${first.property.name}: … }`
}

/**
 * State changed in place (#350): a mutating method called on one of `names` (`items.push(x)`), or one of its properties
 * written, incremented or deleted (`form.a = 1`). Nothing notifies, so the page doesn't update. Skips places where a
 * local declaration shadows the name. Each with where it starts in `code` and what to write instead.
 */
export function mutationsOf(code: string, names: Set<string>, rows?: Map<string, RowList>, written?: Set<string>): { name: string; start: number; message: string; code: Code }[] {
  const found: { name: string; start: number; message: string; code: Code }[] = []
  // `written`: names a change in place is compiled for (#1299), as a copy along its path: nothing to warn about.
  const compiled = (node: N, active: Set<string>) => !!written && !!inPlace(node, (n) => n.type === 'Identifier' && written.has(n.name) && active.has(n.name), () => '')
  // on: the chain the change is made to (`form.tags` in form.tags.push(x)), the name itself for items.push(x).
  const say = (name: string, start: number, what: string, on: N, method?: string) => {
    const row = rows?.get(name)
    if (row) return found.push({ name, start, message: `${what} changes the row ${name} in place, so the page won't update: ${rowCopy(name, row, on)}`, code: 'CL0079' })
    const instead = on.type === 'Identifier' ? MUTATORS[method!]!(name) : copyOf(name, on, code)
    found.push({ name, start, message: `${what} changes ${name} in place, so the page won't update: assign a new value instead (${instead})`, code: 'CL0079' })
  }
  walkNames(parseScript(code), code, names, (node, active) => {
    const own = !rows && signalMethod(node, active) // #883: not a Map's set()
    if (own) { found.push({ name: node.callee.object.name, start: node.start, message: own, code: 'CL0066' }); return '' }
    if (compiled(node, active)) return undefined
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
      const method = node.callee.property.name as string
      const on = node.callee.object as N
      const root = rootOf(on)
      // items.push(x) copies items; form.tags.push(x) or items[i].tags.push(x) copies the part holding tags.
      if (root && active.has(root.name) && Object.hasOwn(MUTATORS, method)) say(root.name, node.start, `${chain(on)}.${method}()`, on, method)
    }
    const target = node.type === 'AssignmentExpression' ? node.left : node.type === 'UpdateExpression' ? node.argument : node.type === 'UnaryExpression' && node.operator === 'delete' ? node.argument : null
    if (target?.type === 'MemberExpression') {
      const root = rootOf(target)
      if (root && active.has(root.name)) {
        const what = node.type === 'AssignmentExpression' ? `${chain(target)} ${node.operator} …` : node.type === 'UpdateExpression' ? `${chain(target)}${node.operator}` : `delete ${chain(target)}`
        say(root.name, node.start, what, target)
      }
    }
    return undefined
  })
  return found
}

/**
 * #1299: a handler's changes in place to @for rows (`t.done = true`, `t.tags.push(x)`), each row named by its path
 * from the script's state (`todos[$index]`, from `paths`): the row's name replaced by that path where the handler
 * changes the row, and where it reads it, so a read after the change sees it (#1318 review). Only where every name in
 * the path is the script's there: a local of the same name (`const todos = []`) leaves the row as it is.
 */
export function rowTargets(code: string, paths: Map<string, string>): string {
  // A name the handler declares itself (`const todos = []`) is its own, at its top level too.
  const own = scriptNames(code)
  // The names a path reads (`t['id']`'s string is no name).
  const reads = (path: string) => path.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""').match(/(?<![.\w$])[A-Za-z_$][\w$]*/g) ?? []
  paths = new Map([...paths].filter(([, path]) => !reads(path).some((x) => own.has(x))))
  if (!paths.size) return code
  const used = new Map([...paths].map(([row, path]) => [row, reads(path)]))
  const names = new Set([...paths.keys(), ...[...used.values()].flat()])
  const ast = parseScript(code)
  const written = new Set<string>()
  walkNames(ast, code, names, (node, active) => {
    const found = inPlace(node, (n) => n.type === 'Identifier' && paths.has(n.name) && active.has(n.name) && used.get(n.name)!.every((x) => active.has(x)), () => '')
    if (found) written.add(found.root)
    return undefined
  })
  if (!written.size) return code
  const at: { start: number; end: number; text: string }[] = []
  walkNames(ast, code, names, (node, active, parent, key) => {
    const name = node.type === 'Identifier' ? node.name : node.type === 'Property' && node.shorthand ? node.value?.name : undefined
    if (!written.has(name) || !active.has(name) || !used.get(name)!.every((x) => active.has(x))) return undefined
    if (node.type === 'Property') { at.push({ start: node.start, end: node.end, text: `${name}: ${paths.get(name)}` }); return '' }
    if (!isBinding(parent, key)) at.push({ start: node.start, end: node.end, text: paths.get(name)! })
    return undefined
  })
  let out = code
  for (const x of at.sort((a, b) => b.start - a.start)) out = out.slice(0, x.start) + x.text + out.slice(x.end)
  return out
}

/**
 * A @for row's list, for the copy a change to the row should be (#839 P1a): `list` when it is a name the handler can
 * assign, `index` the name of the row's index there, `alias` when the loop needs `let index = $index` to have one.
 */
export type RowList = { list?: string; index: string; alias?: boolean }

/** What to write instead of changing row `name` in place: the list with this row replaced. */
function rowCopy(name: string, row: RowList, on: N): string {
  if (!row.list) return `change the list it comes from instead, by key or by ${row.alias ? 'its index' : row.index}`
  const first = on.type === 'MemberExpression' ? firstMember(on) : undefined
  const field = !first ? '…' : first.computed ? `{ ...${name}, … }` : `{ ...${name}, ${first.property.name}: … }`
  return `change the list instead (${row.list} = ${row.list}.with(${row.index}, ${field})${row.alias ? `, with let ${row.index} = $index on its @for` : ''})`
}

/** Does `node` (in `code`) read any of `names` as they are where it stands, past names its own scopes declare? */
function readsNames(node: N, code: string, names: Set<string>): boolean {
  let found = false
  walkNames(node, code, names, (n, active, parent, key) => {
    if (found) return ''
    if (n.type === 'Identifier' && active.has(n.name) && !isBinding(parent, key)) found = true
    if (n.type === 'Property' && n.shorthand && active.has(n.value?.name)) found = true
    return undefined
  })
  return found
}

// Methods that call the function they're given before they return.
const CALLS_NOW = new Set(['map', 'filter', 'forEach', 'reduce', 'reduceRight', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'flatMap', 'sort', 'toSorted', 'replace', 'replaceAll'])

/** A function the expression holds to run later, not one it calls at once or gives to a CALLS_NOW method. */
const held = (node: N, parent: N | null, key: string) =>
  /Function/.test(node.type) && !(parent?.type === 'CallExpression' && (key === 'callee' || CALLS_NOW.has(parent.callee.property?.name)))

/**
 * Assignments and ++/-- to any of `names` in a script or event handler, skipping places where a local declaration
 * shadows the name: where each written name starts in `code`. With `expression`, in a template expression, outside the
 * functions it holds (they run later, not as the expression is read).
 */
export function writesTo(code: string, names: Set<string>, expression = false): { name: string; start: number }[] {
  const found: { name: string; start: number }[] = []
  walkNames(expression ? parseExpr(code) : parseScript(code), code, names, (node, active, parent, key) => {
    if (expression && held(node, parent, key)) return ''
    const target = node.type === 'AssignmentExpression' ? node.left : node.type === 'UpdateExpression' ? node.argument : null
    if (target?.type === 'Identifier' && active.has(target.name)) found.push({ name: target.name, start: target.start })
    // ({ value } = …) and [value] = …: each name the pattern writes.
    if (target && target.type !== 'Identifier' && target.type !== 'MemberExpression') {
      const written = new Set<string>()
      patternNames(target, written)
      for (const name of written) if (active.has(name)) found.push({ name, start: target.start })
    }
    return undefined
  })
  return found
}

/** Does `expr` read any of `names` (not shadowed)? `direct`: not in the functions it holds (`held`). */
export function referencesNames(expr: string, names: Set<string>, direct = false): boolean {
  let found = false
  let js = expr // check asks, types and all
  try { js = stripExpr(expr).code } catch { return false } // <T>x: the compiler reports it, located
  walkNames(parseExpr(js), js, names, (node, active, parent, key) => {
    if (direct && held(node, parent, key)) return ''
    if (node.type === 'Identifier' && active.has(node.name) && !isBinding(parent, key)) found = true
    if (node.type === 'Property' && node.shorthand && active.has(node.value?.name)) found = true
    return undefined
  })
  return found
}

/**
 * #884 P4: how a template expression reads `name` as another library's store, as the template renders: `name.get()`,
 * `name.getState()`, `name.getSnapshot()` called, or with `value`, `name.value`. Code only (not strings or comments),
 * not where a local binding shadows it (a callback's parameter), and not in a function the expression holds for later
 * ([use]'s handlers); callbacks that run as it renders (map's) count. Undefined if none, or it doesn't parse.
 */
export function storeRead(expr: string, name: string, value: boolean): string | undefined {
  let found: string | undefined
  let js: string
  try { js = stripExpr(expr).code } catch { return undefined }
  try {
    walkNames(parseExpr(js), js, new Set([name]), (node, active, parent, key) => {
      if (found || held(node, parent, key)) return ''
      if (node.type !== 'MemberExpression' || node.computed || node.object.type !== 'Identifier' || !active.has(node.object.name)) return undefined
      const prop = node.property.name as string
      if (value && prop === 'value') found = `${name}.value`
      else if (/^(get|getState|getSnapshot)$/.test(prop) && parent?.type === 'CallExpression' && key === 'callee') found = `${name}.${prop}()`
      return undefined
    })
  } catch { return undefined }
  return found
}

/**
 * #1505: the calls a template expression tests (`f(x)` in `@if (f(x))`, `f(x) ? a : b`, `f(x) && a`, `!f(x)`), in
 * `expr`, for clarusjs check to pass through a guard wrapper, so a type guard narrows a readonly input on its false side
 * too. [start, end] is a function's callee (`f`), wrapped in __cl_guard. A method's (`o.f(x)`, #1567) is the whole
 * call with `method`: its callee, receiver and first argument as text; check keeps the call as written (its `this`, its
 * overloads, a `this is T` guard's narrowing of `o`) and adds __cl_method calls beside it that narrow `x` when it is an
 * `x is T` guard. `cond`: the whole expression is tested (an @if's). `statements`: an event handler. None if it doesn't parse.
 */
export type GuardCall = [number, number, { callee: string; self: string; x: string }?]
export function guardCallees(expr: string, cond = false, statements = false): GuardCall[] {
  const found: GuardCall[] = []
  let ast: N
  try {
    const js = stripExpr(expr, statements).code
    ast = statements ? acornParse(js, OPTS) as unknown as N : parseExpr(js)
  } catch { return found }
  const narrowable = (n: N | undefined): boolean => n?.type === 'Identifier' || n?.type === 'ThisExpression' || (n?.type === 'MemberExpression' && narrowable(n.object)) || (n?.type === 'ChainExpression' && narrowable(n.expression))
  // A reference a guard narrows, as one line of text (no comments or line breaks): undefined if it can't be written so.
  const ref = (n: N): string | undefined => {
    if (n.type === 'Identifier') return n.name
    if (n.type === 'ThisExpression') return 'this'
    if (n.type === 'ChainExpression') return ref(n.expression)
    if (n.type !== 'MemberExpression') return undefined
    const object = ref(n.object)
    const dot = n.optional ? '?.' : '.'
    const key = !n.computed ? (n.property.type === 'PrivateIdentifier' ? `#${n.property.name}` : n.property.name) : n.property.type === 'Literal' ? n.property.raw : n.property.type === 'Identifier' ? n.property.name : undefined
    return object === undefined || key === undefined ? undefined : n.computed ? `${object}${n.optional ? '?.' : ''}[${key}]` : `${object}${dot}${key}`
  }
  // `used`: the call's value is used, not only its truthiness (`a ?? b`'s left, `f(x) || 'none'` in a value): a
  // method call then keeps its type through __cl_guard, as the && / || form beside it would make it a boolean.
  const conditions = new Set<N>() // && and || expressions a condition tests: their value is only tested too
  const tested = (n: N | null | undefined, used = false): void => {
    if (!n) return
    if (n.type === 'CallExpression' && !n.optional && n.callee.type === 'Identifier') found.push([n.callee.start, n.callee.end])
    // o.f(x), when x is something a guard narrows (a name, a.b): o.f(true) narrows only o, as written.
    else if (n.type === 'CallExpression' && !n.optional && n.callee.type === 'MemberExpression' && !n.callee.optional && narrowable(n.arguments[0])) {
      if (used) { found.push([n.callee.start, n.callee.end]); return }
      const [callee, self, x] = [ref(n.callee), ref(n.callee.object), ref(n.arguments[0])]
      // ponytail: a receiver that isn't a reference (getNav().isGroup(x)), or a call whose value is used, goes through
      // __cl_guard: a method with `this` keeps its last overload only there. Test it in a condition if that matters.
      found.push(callee && self && x ? [n.start, n.end, { callee, self, x }] : [n.callee.start, n.callee.end])
    }
    else if (n.type === 'UnaryExpression' && n.operator === '!') tested(n.argument)
    else if (n.type === 'LogicalExpression') {
      if (!used && n.operator !== '??') conditions.add(n)
      tested(n.left, used || n.operator === '??')
      tested(n.right, used)
    }
  }
  const walk = (n: N): void => {
    if (/^(ConditionalExpression|IfStatement|WhileStatement|DoWhileStatement|ForStatement)$/.test(n.type)) tested(n.test)
    // a && b as a statement (a handler's `ok(x) && go()`): its value is thrown away, so `a` is only tested
    else if (n.type === 'ExpressionStatement' && n.expression.type === 'LogicalExpression' && n.expression.operator !== '??') {
      conditions.add(n.expression) // its right side's value is thrown away, not tested: walked as any other call
      tested(n.expression.left)
    }
    else if (n.type === 'LogicalExpression' && !conditions.has(n)) tested(n.left, true)
    for (const key of Object.keys(n)) for (const c of [n[key]].flat()) if (c && typeof c.type === 'string') walk(c)
  }
  if (cond) tested(ast)
  walk(ast)
  return [...new Map(found.map((r) => [r[0], r])).values()].sort((a, b) => a[0] - b[0])
}

/**
 * #841 P3: `expr` with each read of a @for row's list at that row's index (`rows[$index]`, `rows[i]` for an alias of
 * it) replaced by the row's item, where none of the names is shadowed: the item is the same value, and reading it
 * follows that row alone instead of the whole list. `rows` lists each loop the expression is in. An expression with
 * types, or that doesn't parse, is returned as written.
 */
export function rowReads(expr: string, rows: { list: string; item: string; index: string[] }[]): string {
  if (!rows.length) return expr
  const names = new Set(rows.flatMap((r) => [r.list, r.item, ...r.index]))
  const found: { start: number; end: number; item: string }[] = []
  try {
    if (stripExpr(expr).code !== expr) return expr
    walkNames(parseExpr(expr), expr, names, (node, active, parent, key) => {
      if (node.type !== 'MemberExpression' || !node.computed || node.optional || node.object.type !== 'Identifier' || node.property.type !== 'Identifier') return undefined
      // a write (reported elsewhere), not a read
      if ((parent?.type === 'AssignmentExpression' && key === 'left') || parent?.type === 'UpdateExpression' || (parent?.type === 'UnaryExpression' && parent.operator === 'delete')) return undefined
      const row = rows.find((r) => r.list === node.object.name && r.index.includes(node.property.name))
      if (!row || ![row.list, row.item, node.property.name].every((x) => active.has(x))) return undefined
      found.push({ start: node.start, end: node.end, item: row.item })
      return ''
    })
  } catch { return expr }
  let out = expr
  for (const f of found.sort((a, b) => b.start - a.start)) out = out.slice(0, f.start) + f.item + out.slice(f.end)
  return out
}

/**
 * #883 S3: the script's top-level plain `let`s (not state(), derived() or shared()) that a function in it, or one of
 * `handlers` (statements, types and all), writes: each with where its name starts in `code` and its initial value.
 * Nothing notifies when they change. A write outside any function (setup) is fine.
 */
export function unnotifiedLets(code: string, handlers: string[]): { name: string; start: number; init: string }[] {
  const ast = parseScript(code)
  const lets = new Map<string, { start: number; init: string }>()
  for (const stmt of ast.body as N[]) {
    if (stmt.type !== 'VariableDeclaration' || stmt.kind !== 'let') continue
    for (const d of stmt.declarations as N[]) if (d.id.type === 'Identifier' && !signalCall(d.init)) lets.set(d.id.name, { start: d.id.start, init: d.init ? code.slice(d.init.start, d.init.end) : 'undefined' })
  }
  if (!lets.size) return []
  const names = new Set(lets.keys())
  const functions: [number, number][] = []
  const walk = (node: N): void => {
    if (/Function/.test(node.type)) functions.push([node.start, node.end])
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) walk(child)
  }
  walk(ast)
  const written = new Set(writesTo(code, names).filter((w) => functions.some(([a, b]) => w.start > a && w.start < b)).map((w) => w.name))
  for (const h of handlers) {
    try { for (const w of writesTo(stripExpr(h, true).code, names)) written.add(w.name) } catch {} // the compiler reports it
  }
  return [...lets].filter(([name]) => written.has(name)).map(([name, l]) => ({ name, ...l }))
}

/**
 * #883 S2: the script's top-level `const`s and `let`s (not state(), derived() or shared()) whose initial value reads a
 * signal outside any function it holds: worked out once, they don't follow it. Each with where its name starts in
 * `code`, its kind, initial value and the first signal it reads. A `let` that `handlers` or a function writes is
 * unnotifiedLets' (non-reactive-update). `forms`: the name clarusjs/forms' form() has here (formName), whose first
 * argument is the signal itself, followed (as clientHook passes it).
 */
export function snapshots(code: string, handlers: string[], forms?: string): { name: string; start: number; kind: string; init: string; initStart: number; initEnd: number; signal: string }[] {
  const ast = parseScript(code)
  const signals = new Set<string>()
  for (const stmt of ast.body as N[]) {
    if (stmt.type === 'VariableDeclaration') for (const d of stmt.declarations as N[]) if (d.id.type === 'Identifier' && signalCall(d.init)) signals.add(d.id.name)
  }
  if (!signals.size) return []
  const written = new Set(unnotifiedLets(code, handlers).map((l) => l.name))
  const found: { name: string; start: number; kind: string; init: string; initStart: number; initEnd: number; signal: string }[] = []
  for (const stmt of ast.body as N[]) {
    if (stmt.type !== 'VariableDeclaration') continue
    for (const d of stmt.declarations as N[]) {
      if (d.id.type !== 'Identifier' || !d.init || signalCall(d.init) || written.has(d.id.name)) continue
      const init = code.slice(d.init.start, d.init.end)
      // A signal passed straight to the forms engine's form(), wherever the call is, is the signal itself: it follows it
      let read = init
      if (forms) {
        const blank = (n: N) => {
          if (!n || typeof n !== 'object') return
          if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === forms) {
            // replaced by a 0 of the same length: the call still parses (form(0     , { show: 'blur' }))
            const a = n.arguments[0] as N | undefined // the signal it keeps; its options are read once, as any value
            if (a?.type === 'Identifier') read = read.slice(0, a.start - d.init.start) + '0'.padEnd(a.end - a.start) + read.slice(a.end - d.init.start)
          }
          for (const v of Object.values(n)) for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object' && typeof (c as N).type === 'string') blank(c as N)
        }
        blank(d.init)
      }
      const signal = [...signals].find((n) => referencesNames(read, new Set([n]), true))
      if (signal) found.push({ name: d.id.name, start: d.id.start, kind: stmt.kind, init, initStart: d.init.start, initEnd: d.init.end, signal })
    }
  }
  return found
}

/** The type of `expr`'s outermost node (`ArrowFunctionExpression`, `Identifier`…), or undefined if it doesn't parse. */
export function exprKind(expr: string): string | undefined {
  try { return parseExpr(expr).type as string } catch { return undefined }
}

/** The first `await` (or `for await`) outside any function in a script, or undefined. */
function topLevelAwait(node: N): N | undefined {
  if (/Function/.test(node.type)) return undefined // its own scope: await there is fine
  if (node.type === 'AwaitExpression' || (node.type === 'ForOfStatement' && node.await)) return node
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child === 'object' && typeof (child as N).type === 'string') {
        const found = topLevelAwait(child as N)
        if (found) return found
      }
    }
  }
  return undefined
}
