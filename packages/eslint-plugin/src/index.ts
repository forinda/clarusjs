// @clarusjs/eslint-plugin (#305): ESLint for .tscl components.
// - parser: the file with everything outside <script> blanked to spaces (newlines kept), so every offset is where it
//   was: errors land on the .tscl line and column, and fixes apply to the file. Parsed by ESLint's own espree, or by
//   `parserOptions.parser` (typescript-eslint, …). The file's inputs, imported data and state()/derived()/shared() are
//   its globals.
// - clarusjs/uses-vars: script names the template reads count as used (no-unused-vars).
// - clarusjs/template: the template rules of `clarusjs check` (#304), with a project's own from settings.
// - parserOptions.typeAware (#339): typescript-eslint's type-aware rules on the script, types from a program built by
//   type-aware.ts (TypeScript 6 until typescript-eslint runs on 7).
import { createRequire } from 'node:module'
import { lint, parse, ClarusError, type LintConfig, type LintRuleDef, type TemplateNode } from 'clarusjs/compiler'
import type { ESLint, Linter, Rule, Scope } from 'eslint'
import { declarations, fromTypescriptEslint, loadTypeScript, typeProgram } from './type-aware.ts'

type Node = { type: string; range: [number, number]; loc: { start: { line: number; column: number }; end: { line: number; column: number } } }
type Program = Node & { body: Node[]; tokens?: Node[]; comments?: Node[] }
type Parser = { parse?(code: string, options?: object): unknown; parseForESLint?(code: string, options?: object): { ast: unknown; scopeManager?: unknown; visitorKeys?: unknown; services?: unknown } }
type ScopeManager = Scope.ScopeManager & { addGlobals?(names: string[]): void }

// ESLint's own parser and scope analyzer: dependencies of the project's eslint (a peer), loaded from there.
const fromEslint = createRequire(createRequire(import.meta.url).resolve('eslint'))
const espree = fromEslint('espree') as Required<Pick<Parser, 'parse'>>
const eslintScope = fromEslint('eslint-scope') as { analyze(ast: unknown, options: object): ScopeManager }

const RUNTIME = ['state', 'derived', 'shared', 'effect'] // what a script uses without importing (see the compiler's script.ts)

/** Every expression a template reads, as text. */
function* expressions(nodes: TemplateNode[]): Generator<string> {
  for (const n of nodes) {
    if (n.type === 'expr') yield n.expr
    else if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'interp') for (const p of a.parts) { if (typeof p !== 'string') yield p.expr }
        else if (a.kind !== 'static') yield a.expr
      }
      yield* expressions(n.children)
    } else if (n.type === 'if') {
      // @transition (name, options) around it: its arguments read script names too.
      if (n.transition?.name) yield n.transition.name
      if (n.transition?.options) yield n.transition.options
      for (const b of n.branches) { if (b.cond) yield b.cond; yield* expressions(b.children) }
      if (n.placeholder) yield* expressions(n.placeholder.children) // @placeholder { … } (#2069)
    }
    else if (n.type === 'for') { if (n.transition?.name) yield n.transition.name; if (n.transition?.options) yield n.transition.options; yield n.list; if (n.track) yield n.track; yield* expressions(n.children); if (n.empty) yield* expressions(n.empty) }
    else if (n.type === 'fill') { if (n.params) yield* paramReads(n.params); yield* expressions(n.children) } // a param's default reads names (#2069)
    else if (n.type === 'await') { if (n.transition?.name) yield n.transition.name; if (n.transition?.options) yield n.transition.options; yield n.expr; for (const kids of [n.pending, ...(n.then ? [n.then.children] : []), ...(n.catch ? [n.catch.children] : [])]) yield* expressions(kids) }
    else if (n.type !== 'text' && n.type !== 'raw') yield* unknown(n)
  }
}

/**
 * What a @slot's params read: their defaults and computed keys, not the names they bind (#2069 review). Params that
 * don't parse are read whole, as before: reading too much only keeps a name from being reported unused.
 */
function* paramReads(params: string): Generator<string> {
  const code = `(${params}) => 0`
  let ast: { body: { expression: { params: unknown[] } }[] }
  try { ast = espree.parse(code, { ecmaVersion: 'latest', range: true } as never) as never } catch { yield params; return }
  type N = { type: string; range: [number, number]; [k: string]: unknown }
  const walk = function* (n: N | null | undefined): Generator<string> {
    if (!n) return
    if (n.type === 'AssignmentPattern') { yield* walk(n.left as N); yield code.slice(...(n.right as N).range) }
    else if (n.type === 'ObjectPattern') for (const p of n.properties as N[]) {
      if (p.type === 'RestElement') yield* walk(p.argument as N)
      else { if (p.computed) yield code.slice(...(p.key as N).range); yield* walk(p.value as N) }
    }
    else if (n.type === 'ArrayPattern') for (const e of n.elements as N[]) yield* walk(e)
    else if (n.type === 'RestElement') yield* walk(n.argument as N)
  }
  for (const p of ast.body[0]!.expression.params as N[]) yield* walk(p)
}

/**
 * A node type from a newer clarusjs minor (#1043: the syntax tree grows additively): every text field may be an
 * expression, and arrays hold its child nodes. Reading too much only keeps a name from being reported as unused.
 */
function* unknown(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* (v && typeof v === 'object' && 'type' in v ? expressions([v as TemplateNode]) : unknown(v))
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (k !== 'type') yield* unknown(v)
}

/** The text ESLint parses: the scripts where they are (<script> and <script server>: #2068), everything else spaces (line breaks kept). */
function blank(text: string, ...scripts: ({ code: string; start: number } | undefined)[]): string {
  const spaces = (s: string) => s.replace(/[^\r\n]/g, ' ')
  let out = ''
  let at = 0
  for (const script of scripts.filter((x) => x !== undefined).sort((a, b) => a.start - b.start)) {
    out += spaces(text.slice(at, script.start)) + script.code
    at = script.start + script.code.length
  }
  return out + spaces(text.slice(at))
}

/** A template syntax error as ESLint reports a parsing error: at its line and column. */
function parsingError(err: ClarusError): Error {
  const message = err.message.slice(`${err.file}:${err.line}:${err.column} `.length)
  return Object.assign(new SyntaxError(message), { lineNumber: err.line, column: err.column, index: 0 })
}

export const parser = {
  meta: { name: '@clarusjs/eslint-plugin/parser' },
  parseForESLint(code: string, options: { filePath?: string; parser?: Parser; ecmaVersion?: Linter.EcmaVersion; sourceType?: string } & Record<string, unknown> = {}) {
    let parsed
    try {
      parsed = parse(code, options.filePath ?? 'file.tscl')
    } catch (err) {
      throw err instanceof ClarusError ? parsingError(err) : err
    }
    const { parser: delegate, typeAware, typescript, ...rest } = options
    const parserOptions = { ecmaVersion: 'latest', sourceType: 'module', ...rest, range: true, loc: true, tokens: true, comment: true }
    const parseText = (text: string) => delegate?.parseForESLint ? delegate.parseForESLint(text, parserOptions) : { ast: (delegate ?? espree).parse!(text, parserOptions) }
    // The server script is linted with the browser's, as one module (#2068). They are two modules to the compiler, so a
    // name both declare (an import of each) is a redeclaration here: then the browser's alone, as before.
    // ponytail: one parse of both; two parses with merged reports would lint each on its own.
    let text = blank(code, parsed.script, parsed.serverScript)
    let result
    try { result = typeAware ? undefined : parseText(text) } catch (err) {
      if (!parsed.serverScript) throw err
      text = blank(code, parsed.script)
    }
    if (typeAware) return typeAwareParse(code, blank(code, parsed.script), parsed, options.filePath ?? 'file.tscl', delegate, parserOptions, typescript as object | undefined)
    result ??= parseText(text)
    const scopeManager = (result.scopeManager as ScopeManager | undefined) ?? eslintScope.analyze(result.ast, { ecmaVersion: 2022, sourceType: 'module', ...(result.visitorKeys ? { childVisitorKeys: result.visitorKeys } : {}) })
    // ponytail: addGlobals is eslint-scope's (ESLint 9.x late and 10); older ones skip it, so no-undef may report them.
    scopeManager.addGlobals?.(globalsOf(parsed))
    return { ...result, scopeManager }
  },
}

/** The file's own globals: inputs (and props()'s object), imported data, and the runtime's signal functions. */
const globalsOf = (parsed: ReturnType<typeof parse>) => [...RUNTIME, ...parsed.inputs.map((i) => i.name), ...parsed.contexts.map((c) => c.name), ...(parsed.props ? [parsed.props.name] : []), ...(parsed.events.length ? ['emit'] : []), ...parsed.dataImports.flatMap((d) => importNames(d.clause))]

/**
 * typescript-eslint's parse of the script followed by declarations for what it uses without importing, with the types
 * of a program that has them; the declarations are then cut from the tree, so ESLint sees the file as it is.
 */
function typeAwareParse(code: string, text: string, parsed: ReturnType<typeof parse>, file: string, delegate: Parser | undefined, parserOptions: Record<string, unknown>, typescript?: object) {
  if (!delegate?.parseForESLint) throw new Error("clarusjs: typeAware needs typescript-eslint's parser as parserOptions.parser (import tseslint from 'typescript-eslint', then parserOptions: { parser: tseslint.parser, typeAware: true })")
  const ts = loadTypeScript(file, typescript)
  const virtualFile = `${file}.ts` // never written: the program reads it from memory
  const full = text + declarations(parsed)
  const program = typeProgram(ts, file, virtualFile, full)
  const { project: _p, projectService: _s, ...options } = parserOptions
  const result = delegate.parseForESLint(full, { ...options, filePath: virtualFile, programs: [program] })
  const ast = result.ast as Program
  const inFile = (n: Node) => n.range[1] <= code.length
  ast.body = ast.body.filter(inFile)
  if (ast.tokens) ast.tokens = ast.tokens.filter(inFile)
  if (ast.comments) ast.comments = ast.comments.filter(inFile)
  const lines = code.split('\n')
  ast.range = [ast.range[0], code.length]
  ast.loc = { ...ast.loc, end: { line: lines.length, column: lines.at(-1)!.length } }
  // The scopes of the file as ESLint sees it (without the declarations), and its globals as without typeAware.
  const { analyze } = fromTypescriptEslint(file)('@typescript-eslint/scope-manager') as { analyze(ast: unknown, options: object): ScopeManager }
  const scopeManager = analyze(ast, { sourceType: 'module', lib: ['esnext', 'dom'] })
  scopeManager.addGlobals?.(globalsOf(parsed))
  return { ...result, ast, scopeManager }
}

/** Local names an import clause binds: `{ a, b as c }` → a, c. */
function importNames(clause: string): string[] {
  if (!clause.startsWith('{')) return [clause]
  return clause.slice(1, -1).split(',').map((p) => p.trim()).filter((p) => p && !p.startsWith('type ')).map((p) => p.split(/\s+as\s+/).pop()!.trim())
}

const usesVars: Rule.RuleModule = {
  meta: { type: 'problem', docs: { description: 'Script names the template reads count as used (for no-unused-vars)' }, schema: [] },
  create(context) {
    const { sourceCode } = context
    return {
      Program(node) {
        let parsed
        try { parsed = parse(sourceCode.text, context.filename) } catch { return }
        // the template's expressions, and the names the props()/model()/events()/context() arguments use (spaces in
        // what ESLint parses, but context(themeKey) uses themeKey; a type member named like a variable doesn't)
        const factories = [parsed.script, parsed.serverScript].flatMap((s) => s?.factoryRefs ?? [])
        const corpus = [...expressions(parsed.nodes), ...factories].join('\n')
        const scope = sourceCode.getScope(node)
        // The module scope's names (a script is a module), and the global scope's for scripts parsed as scripts. A name
        // after a single `.` is a member; after `...` it's a spread of the name (#2069).
        for (const variable of [...scope.variables, ...(scope.childScopes[0]?.variables ?? [])]) {
          if (new RegExp(`(?<![\\w$])(?<!(?<!\\.)\\.)${variable.name.replace(/\$/g, '\\$')}(?![\\w$])`).test(corpus)) sourceCode.markVariableAsUsed(variable.name, node)
        }
      },
    }
  },
}

const template: Rule.RuleModule = {
  meta: {
    type: 'problem',
    fixable: 'code',
    docs: { description: 'The template rules of clarusjs check: unused inputs and imports, images without alt, labels and buttons without names' },
    schema: [{ type: 'object', additionalProperties: { enum: ['off', 'warn', 'error'] } }],
  },
  create(context) {
    const levels = (context.options[0] ?? {}) as LintConfig
    const own = ((context.settings as { clarusjs?: { lintRules?: LintRuleDef[] } }).clarusjs?.lintRules) ?? []
    return {
      'Program:exit'() {
        let found
        try { found = lint(context.sourceCode.text, context.filename, levels, own) } catch { return } // the parser reports it
        // One ESLint rule for them all: its severity is the configured one, and the finding's rule is in the message.
        // A finding's fix applies with eslint --fix, as with clarusjs check --fix.
        for (const m of found) {
          const fix = m.fix
          context.report({ loc: { line: m.line, column: m.column - 1 }, message: `${m.message} (${m.rule})`, ...(fix ? { fix: (fixer: Rule.RuleFixer) => fixer.replaceTextRange([fix.start, fix.end], fix.text) } : {}) })
        }
      },
    }
  },
}

// `let x = state(…)` (or shared(store)) is a signal the template assigns (`(click)="x++"`, `[(value)]="x.name"`), where
// ESLint can't see: prefer-const's report on its declaration is dropped. The file itself is linted as it is.
// The declarations are read from the scripts' text (comments blanked), so a type (`let open: boolean = state(false)`)
// or a line break before state( doesn't hide one (#2070); a report is dropped only at a declaration found so, by its
// line and column, not for every `let` of the same name (#2070 review).
const signals = new Map<string, Set<string>>()
const SIGNAL = /\blet\s+([\w$]+)\s*(?::[^=;]*?)?=\s*(?:state|shared)\s*(?:<[^(]*>)?\s*\(/g // state<T>(…) too
// ponytail: comments blanked by a regex, so `//` in a string blanks the rest of its line (a declaration after it on that
// line is missed, and reported as before). Upgrade path: the parsed tree's declarators.
const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g
// #2245: any `let` the template writes is one too (a plain `let q = ''` with [(value)]="q", `(click)="n++"`)
const LET = /\blet\s+([\w$]+)/g
// A string's text, and a template literal's with no ${} holes (one with holes stays, so a write in a hole counts).
// A handler holding a `/` (a regex literal's quote could open a false string, hiding a write) is read as it is.
const STRINGS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`/g
/** Names the template assigns: in a handler (=, op=, ++, --), or bound two-way as a whole ([(value)]="q"). */
function* writes(nodes: TemplateNode[], bound: ReadonlySet<string> = new Set()): Generator<string> {
  // ponytail: a destructuring assignment in a handler ([a, b] = …) isn't seen; its let is reported as before
  const ASSIGN = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?:(?:\*\*|<<|>>>?|&&|\|\||\?\?|[-+*/%&|^])?=(?![=>])|\+\+|--)|(?:\+\+|--)\s*([A-Za-z_$][\w$]*)/g
  for (const n of nodes as (TemplateNode & { attrs?: { kind: string; expr?: string }[]; children?: TemplateNode[]; branches?: { children: TemplateNode[] }[]; empty?: TemplateNode[]; placeholder?: { children: TemplateNode[] } })[]) {
    for (const a of n.attrs ?? []) {
      // Text in a string isn't a write (console.log('n++')): strings blanked first (#2257 review). ponytail: a name a
      // handler binds itself (an arrow's parameter) still counts by its name; it only hides a report, never fixes wrong
      if (a.kind === 'event' && a.expr) for (const m of (a.expr.includes('/') ? a.expr : a.expr.replace(STRINGS, '""')).matchAll(ASSIGN)) { const name = (m[1] ?? m[2])!; if (!bound.has(name)) yield name }
      else if (a.kind === 'model' && a.expr && /^[A-Za-z_$][\w$]*$/.test(a.expr) && !bound.has(a.expr)) yield a.expr
    }
    // An @await's pending, then and catch parts too (#2255 review)
    // A name a block binds (@for's item and aliases, @then's and @catch's) is its own inside it, not the script's
    // (#2257 review). Only a plain name binds here: a pattern binds nothing, so a write to the script's let is never
    // missed (missing one would let --fix write a const the template assigns)
    const held = n as { pending?: TemplateNode[]; then?: { name: string; children: TemplateNode[] } | null; catch?: { name: string; children: TemplateNode[] } | null; item?: string; aliases?: { name: string }[] }
    const within = (...names: (string | undefined)[]) => { const plain = names.filter((x): x is string => !!x && /^[A-Za-z_$][\w$]*$/.test(x.trim())).map((x) => x.trim()); return plain.length ? new Set([...bound, ...plain]) : bound }
    const row = n.type === 'for' ? within(held.item, ...(held.aliases ?? []).map((x) => x.name)) : bound
    for (const list of [n.children, n.placeholder?.children, ...(n.branches ?? []).map((b) => b.children), held.pending]) if (list) yield* writes(list, n.type === 'for' ? row : bound)
    if (n.empty) yield* writes(n.empty, bound)
    if (held.then) yield* writes(held.then.children, within(held.then.name))
    if (held.catch) yield* writes(held.catch.children, within(held.catch.name))
  }
}
function signalsAt(text: string): Set<string> {
  let parsed
  try { parsed = parse(text, 'file.tscl') } catch { return new Set() } // the parser reports it
  const at = new Set<string>()
  const written = new Set(writes(parsed.nodes))
  for (const script of [parsed.script, parsed.serverScript]) {
    if (!script) continue
    const code = script.code.replace(COMMENT, (c) => c.replace(/[^\n]/g, ' '))
    // at the script's top level only: a `let` of the same name in a function is its own (#2070 review).
    // ponytail: depth by counting braces, so one in a string or template literal miscounts it
    const top = (at: number) => { let depth = 0; for (const ch of code.slice(0, at)) depth += ch === '{' ? 1 : ch === '}' ? -1 : 0; return depth === 0 }
    for (const m of [...code.matchAll(SIGNAL), ...[...code.matchAll(LET)].filter((l) => written.has(l[1]!) && top(l.index))]) {
      const offset = script.start + m.index + m[0].indexOf(m[1]!, 3)
      const before = text.slice(0, offset)
      const line = before.split('\n').length
      at.add(`${line}:${offset - before.lastIndexOf('\n')}`)
    }
  }
  return at
}
const processor: Linter.Processor = {
  meta: { name: '@clarusjs/eslint-plugin/tscl' },
  supportsAutofix: true,
  preprocess(text, filename) {
    signals.set(filename, signalsAt(text))
    return [text]
  },
  postprocess(messages, filename) {
    const at = signals.get(filename) ?? new Set()
    signals.delete(filename)
    return messages.flat().filter((m) => m.ruleId !== 'prefer-const' || !at.has(`${m.line}:${m.column}`))
  },
}

/** The plugin: its parser, the .tscl processor, its rules, and `configs.recommended`. */
const plugin: ESLint.Plugin & { parser: typeof parser; configs: { recommended: Linter.Config[] } } = {
  meta: { name: '@clarusjs/eslint-plugin' },
  parser,
  processors: { tscl: processor },
  rules: { 'uses-vars': usesVars, template },
  configs: { recommended: [] },
}

/** For .tscl files: the parser, script names the template reads marked as used, and the template rules as warnings. */
plugin.configs.recommended = [
  {
    name: 'clarusjs/recommended',
    files: ['**/*.tscl'],
    plugins: { clarusjs: plugin },
    languageOptions: { parser },
    processor,
    rules: { 'clarusjs/uses-vars': 'error', 'clarusjs/template': 'warn' },
  },
]

export default plugin
