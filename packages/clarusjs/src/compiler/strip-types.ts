// <script lang="ts">: TypeScript in, JavaScript out, with every character at the same place. Type-only syntax is
// replaced by spaces (newlines kept), as Node's type stripping does, so the compiler reads the result as before and its
// errors stay located; type checking reads the original. Syntax that would need generated code is an error.
import type { Code } from './codes.ts'
import { Parser } from 'acorn'
import { tsPlugin } from '@sveltejs/acorn-typescript'
import { ClarusError } from './errors.ts'
import type { Attr, TemplateNode } from './parse.ts'

type N = { type: string; start: number; end: number; [k: string]: any }
export const TS = Parser.extend(tsPlugin() as never)
const TYPE_KEYS = new Set(['typeAnnotation', 'returnType', 'typeParameters', 'typeArguments'])
const NEEDS_CODE: Record<string, string> = {
  TSEnumDeclaration: 'an enum (use a union of strings, or an object with as const)',
  TSModuleDeclaration: 'a namespace (use a module)',
  TSParameterProperty: 'a constructor parameter property (assign it in the constructor)',
  TSImportEqualsDeclaration: 'import … = require(…)',
  TSExportAssignment: 'export =',
}

/** An error at `pos` in the script. */
/** The names a binding pattern declares ({ a, b: [c] } → a, c). */
function names(p: N): string[] {
  if (!p) return []
  if (p.type === 'Identifier') return [p.name]
  if (p.type === 'ObjectPattern') return (p.properties as N[]).flatMap((x) => names(x.type === 'RestElement' ? x.argument : x.value))
  if (p.type === 'ArrayPattern') return (p.elements as N[]).flatMap((x) => names(x))
  if (p.type === 'AssignmentPattern') return names(p.left)
  if (p.type === 'RestElement') return names(p.argument)
  return []
}

export class StripError extends Error {
  readonly pos: number
  /** its code (#2076) */
  readonly code: Code
  /** Another place it's about (#2076), as an offset in the same code */
  readonly related?: { pos: number; label: string }[]
  constructor(message: string, pos: number, code: Code, related?: { pos: number; label: string }[]) { super(message); this.pos = pos; this.code = code; if (related) this.related = related }
}

/**
 * `code` (TypeScript) as JavaScript of the same length, and its type-only imports as written (for type checking, which
 * puts imports at the top of its file).
 */
export function stripTypes(code: string): { code: string; typeImports: { text: string; start: number }[]; typeDecls: { text: string; start: number }[]; stayingExports: number[] } {
  let ast: N
  try {
    ast = TS.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true }) as unknown as N
  } catch (e) {
    throw new StripError(`script: ${(e as Error).message.replace(/ \(\d+:\d+\)$/, '')}`, (e as { pos?: number }).pos ?? 0, 'CL0059')
  }
  const out = code.split('')
  const blank = (from: number, to: number) => { for (let i = from; i < to; i++) if (out[i] !== '\n') out[i] = ' ' }
  // The first position from `from` that isn't whitespace, a comment or one of `skip`.
  const past = (from: number, skip: string) => {
    for (let i = from; i < code.length;) {
      if (/\s/.test(code[i]!) || skip.includes(code[i]!)) i++
      else if (code.startsWith('/*', i)) { const e = code.indexOf('*/', i + 2); i = e === -1 ? code.length : e + 2 }
      else if (code.startsWith('//', i)) { const n = code.slice(i).search(/[\n\r\u2028\u2029]/); i = n === -1 ? code.length : i + n } // any line terminator ends it
      else return i
    }
    return code.length
  }
  const typeImports: { text: string; start: number }[] = []
  // The comma after `from`, past whitespace and comments (/* … */, // …); -1 when something else comes first.
  const commaAfter = (from: number) => {
    const i = past(from, '')
    return code[i] === ',' ? i : -1
  }
  // Specifiers removed with a comma each: the one after them, or for the last one, the one before (still JavaScript).
  const blankSpecifiers = (specs: N[], all: N[]) => {
    for (const s of specs) {
      const after = commaAfter(s.end)
      if (after !== -1) { blank(s.start, after + 1); continue }
      const prev = all[all.indexOf(s) - 1]
      const before = prev ? commaAfter(prev.end) : -1
      blank(s.start, s.end)
      if (before !== -1 && out[before] === ',') blank(before, before + 1)
    }
  }
  const ends = new Set<number>() // where statements end
  const visit = (node: N, parent?: N): void => {
    if (NEEDS_CODE[node.type] && !node.declare) throw new StripError(`TypeScript that needs generated code isn't supported in a <script lang="ts">: ${NEEDS_CODE[node.type]}`, node.start, 'CL0062')
    if (node.abstract || node.accessibility || node.override || (node.readonly && parent?.type === 'ClassBody') || node.decorators?.length) {
      throw new StripError('class modifiers (public, private, protected, readonly, abstract, override) and decorators aren\'t supported in a <script lang="ts">', node.start, 'CL0062')
    }
    // Whole statements that are only types.
    if (node.type === 'TSInterfaceDeclaration' || node.type === 'TSTypeAliasDeclaration' || node.type === 'TSDeclareFunction' || (node.declare && node.type !== 'PropertyDefinition') || ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') && node.exportKind === 'type')) {
      return blank(node.start, node.end)
    }
    if (node.type === 'ImportDeclaration') {
      if (node.importKind === 'type') {
        typeImports.push({ text: code.slice(node.start, node.end), start: node.start })
        return blank(node.start, node.end)
      }
      const types = (node.specifiers as N[]).filter((s) => s.importKind === 'type')
      if (types.length) typeImports.push({ text: `import type { ${types.map((s) => code.slice(s.start, s.end).replace(/^type\s+/, '')).join(', ')} } from ${code.slice(node.source.start, node.source.end)}`, start: node.start })
      blankSpecifiers(types, node.specifiers)
      return
    }
    // export { type A, a }: the type specifiers go, with their commas
    if (node.type === 'ExportNamedDeclaration' && node.specifiers?.length) blankSpecifiers((node.specifiers as N[]).filter((s) => s.exportKind === 'type'), node.specifiers)
    // A node's range leaves out its parentheses: (a ?? []) as T is blanked from `as`, <T>(a) up to its `>`.
    if (/(Statement|Declaration)$/.test(node.type) || node.type === 'PropertyDefinition') ends.add(node.end)
    // A type that ends a statement leaves spaces the next line could continue (`m as T\n(f)(n)` would call m): a `;`
    // in its first place, as TypeScript reads it (ts-blank-space does the same).
    const cut = (from: number) => { if (ends.has(node.end) && /[([`+\-/<]/.test(code[past(node.end, '')] ?? '')) out[from] = ';' }
    if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression') { const from = past(node.expression.end, ')'); blank(from, node.end); cut(from) }
    else if (node.type === 'TSNonNullExpression') { blank(node.end - 1, node.end); cut(node.end - 1) }
    else if (node.type === 'TSTypeAssertion') { const gt = past(node.typeAnnotation.end, ''); blank(node.start, code[gt] === '>' ? gt + 1 : node.typeAnnotation.end) }
    // `a?: T` and `let x!: T`: the ? and ! go too (the annotation goes below).
    if ((node.type === 'Identifier' && node.optional) || (node.type === 'VariableDeclarator' && node.definite)) {
      const at = node.type === 'Identifier' ? node.start + node.name.length : node.id.start + (node.id.name?.length ?? 0)
      const mark = code.slice(at).search(/[?!]/)
      if (mark !== -1) blank(at + mark, at + mark + 1)
    }
    if (node.implements?.length) {
      const first = node.implements[0] as N
      blank(code.lastIndexOf('implements', first.start), (node.implements.at(-1) as N).end)
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue
      const value = node[key]
      const children = Array.isArray(value) ? value : [value]
      for (const child of children) {
        if (!child || typeof child.type !== 'string') continue
        if (TYPE_KEYS.has(key) && child.type.startsWith('TS')) blank(child.start, child.end)
        else if (key === 'implements') continue
        else if (!(node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression' || node.type === 'TSTypeAssertion') || key === 'expression') visit(child, node)
      }
    }
  }
  visit(ast)
  // Top-level interfaces and type aliases: type checking puts them at the top of its file, where @input can use them.
  // Not one that uses a script value (typeof item), or names a type that stays: the value only exists in the script.
  const top = (ast.body as N[]).map((s) => (s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s))
  const values = top.flatMap((s) => (s.type === 'VariableDeclaration' ? (s.declarations as N[]).flatMap((d) => names(d.id)) : (s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id ? [s.id.name as string] : []))
  // (with its `export`, if it has one: the whole statement moves)
  const outer = new Map((ast.body as N[]).filter((s) => s.type === 'ExportNamedDeclaration' && s.declaration).map((s) => [s.declaration, s]))
  const decls = top.filter((s) => s.type === 'TSInterfaceDeclaration' || s.type === 'TSTypeAliasDeclaration').map((s) => { const w = outer.get(s) ?? s; return { name: s.id.name as string, text: code.slice(w.start, w.end), start: w.start } })
  const word = (w: string) => new RegExp(`(?<![\\w$.])${w.replace(/\$/g, '\\$')}(?![\\w$])`)
  const stays = new Set(decls.filter((d) => values.some((v) => new RegExp(`\\btypeof\\s+${v.replace(/\$/g, '\\$')}(?![\\w$])`).test(d.text))).map((d) => d.name))
  for (let grew = true; grew;) {
    grew = false
    for (const d of decls) if (!stays.has(d.name) && [...stays].some((s) => word(s).test(d.text.slice(d.text.indexOf(d.name) + d.name.length)))) { stays.add(d.name); grew = true }
  }
  const typeDecls = decls.filter((d) => !stays.has(d.name)).map(({ text, start }) => ({ text, start }))
  // `export` on a type that stays in the script: type checking reads the script inside a function, where it can't be
  const stayingExports = [...outer].filter(([d]) => stays.has(d.id?.name)).map(([, s]) => s.start as number)
  return { code: out.join(''), typeImports, typeDecls, stayingExports }
}

const JS = Parser
const PARSE = { ecmaVersion: 'latest', sourceType: 'module' } as const
const parses = (parser: typeof Parser, code: string): N | null => { try { return parser.parse(code, PARSE) as unknown as N } catch { return null } }

/**
 * Where the one expression of `code` (statements, TypeScript) is, assertions included and its outer parentheses and
 * comments left out (`(cb as any)` → `cb as any`), or undefined when `code` isn't one expression statement.
 */
export function typedExprRange(code: string): [number, number] | undefined {
  const body = parses(TS, code)?.body as N[] | undefined
  const e = body?.length === 1 && body[0]!.type === 'ExpressionStatement' ? (body[0]!.expression as N) : undefined
  return e && [e.start, e.end]
}

/**
 * A template expression (`statements`: an event handler) with TypeScript's expression-level types turned to spaces
 * (#1048, #776): `x!`, `x as T`, `x satisfies T`, a parameter's annotation. Code that parses as JavaScript is left as
 * it is (a < b > (c) stays two comparisons), and so is code that parses neither way (the compiler says why). `<T>x`
 * is a StripError: next to HTML it reads as a tag. `cast`: the whole expression is an `as` or a `satisfies`.
 */
export function stripExpr(code: string, statements = false): { code: string; cast: boolean } {
  if (!/[!<:]|\bas\b|\bsatisfies\b/.test(code)) return { code, cast: false } // no type syntax can be in it: no parse
  // An expression in parentheses: a module would read `{ a: 1 }` as a block.
  const wrapped = statements ? code : `(${code}\n)`
  if (parses(JS, wrapped)) return { code, cast: false }
  const ast = parses(TS, wrapped)
  if (!ast) return { code, cast: false }
  const shift = statements ? 0 : 1
  const find = (node: N): void => {
    if (node.type === 'TSTypeAssertion') {
      const expr = code.slice(node.expression.start - shift, node.expression.end - shift)
      throw new StripError(`<${code.slice(node.typeAnnotation.start - shift, node.typeAnnotation.end - shift)}>${expr} reads as a tag in a template: write ${expr} as ${code.slice(node.typeAnnotation.start - shift, node.typeAnnotation.end - shift)}`, node.start - shift, 'CL0063')
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue
      for (const child of [node[key]].flat()) if (child && typeof child.type === 'string') find(child)
    }
  }
  find(ast)
  const top = statements ? undefined : ((ast.body as N[])[0]?.expression as N | undefined)
  // (the spaces the types leave at the end go: nothing points past them)
  const out = stripTypes(wrapped).code
  return { code: (statements ? out : out.slice(1, -2)).trimEnd(), cast: !!top && (top.type === 'TSAsExpression' || top.type === 'TSSatisfiesExpression') }
}

/**
 * A parsed template's expressions as JavaScript (stripExpr), in place: what the compiler reads. clarusjs check reads
 * the template as written, types and all. A two-way binding's path loses the spaces its `!` leaves (form!.b → form.b);
 * one that is a cast isn't a path to write to.
 */
export function stripTemplate(nodes: TemplateNode[], file: string, source: string): void {
  const strip = (code: string, at: number, statements = false): { code: string; cast: boolean } => {
    try { return stripExpr(code, statements) } catch (e) {
      if (!(e instanceof StripError)) throw e
      const from = source.indexOf(code, at)
      throw new ClarusError(e.message, file, source, from === -1 ? at : from + e.pos, e.code)
    }
  }
  const expr = (code: string, at: number) => strip(code, at).code
  const transition = (t?: { name: string | null; nameStart: number; options: string | null; optionsStart: number }) => {
    if (t?.name) t.name = expr(t.name, t.nameStart)
    if (t?.options) t.options = expr(t.options, t.optionsStart)
  }
  const attr = (a: Attr) => {
    if (a.kind === 'event') {
      const out = strip(a.expr, a.start, true).code
      if (out !== a.expr) [a.ts, a.expr] = [a.expr, out]
    }
    else if (a.kind === 'prop') a.expr = expr(a.expr, a.start)
    else if (a.kind === 'interp') for (const p of a.parts) { if (typeof p !== 'string') p.expr = expr(p.expr, p.start) }
    else if (a.kind === 'model') {
      const out = strip(a.expr, a.start)
      if (out.cast) throw new ClarusError(`[(${a.name})] is a two-way binding: it writes back to its path, and "${a.expr.trim()}" is a cast, not a path: bind the path itself (form.name), and give the type in the script`, file, source, a.start, 'CL0030')
      // only the spaces the types left (in place: same offsets), never one in the path's own text ('a .b')
      if (out.code !== a.expr) a.expr = out.code.replace(/\s/g, (c, i: number) => (/\s/.test(a.expr[i]!) ? c : ''))
    }
  }
  for (const n of nodes) {
    if (n.type === 'expr') n.expr = expr(n.expr, n.start)
    else if (n.type === 'element') { n.attrs.forEach(attr); stripTemplate(n.children, file, source) }
    else if (n.type === 'if') {
      transition(n.transition)
      for (const b of n.branches) { if (b.cond !== null) b.cond = expr(b.cond, b.condStart); stripTemplate(b.children, file, source) }
    } else if (n.type === 'for') {
      transition(n.transition)
      n.list = expr(n.list, n.listStart)
      if (n.track !== null) n.track = expr(n.track, n.trackStart)
      stripTemplate(n.children, file, source)
      if (n.empty) stripTemplate(n.empty, file, source)
    } else if (n.type === 'await') {
      transition(n.transition)
      n.expr = expr(n.expr, n.exprStart)
      for (const list of [n.pending, n.then?.children ?? [], n.catch?.children ?? []]) stripTemplate(list, file, source)
    } else if (n.type === 'fill') stripTemplate(n.children, file, source)
  }
}
