// clarusjs migrate: a component's @input, @model and @event lines (and @type, @interface, @import type) into its
// <script lang="ts">, as defProps(), defModel() and defEvents(), with every read of an input in the template and the
// script rewritten to props.name. Directives keep working; this is the form the docs recommend. A script already in
// that form with the factories' old names (props(), model(), events(), context(); #944) gets the new ones: only the
// factory calls change. Strings in, strings out.
import { parse as acornParse, parseExpressionAt } from 'acorn'
import { awaitLists, FOR_IMPLICIT, parse, type TemplateNode } from '../compiler/parse.ts'
import { applyFixes, compile, lint, lintRules } from '../compiler/index.ts'

type N = { type: string; start: number; end: number; [k: string]: any }
type Edit = { start: number; end: number; text: string }
const OPTS = { ecmaVersion: 'latest', sourceType: 'module' } as const

/** The names a binding pattern declares. */
function bindingNames(p: N | null | undefined, out: string[] = []): string[] {
  if (!p) return out
  if (p.type === 'Identifier') out.push(p.name)
  else if (p.type === 'ObjectPattern') for (const x of p.properties as N[]) bindingNames(x.type === 'RestElement' ? x.argument : x.value, out)
  else if (p.type === 'ArrayPattern') for (const x of p.elements as N[]) bindingNames(x, out)
  else if (p.type === 'AssignmentPattern') bindingNames(p.left, out)
  else if (p.type === 'RestElement') bindingNames(p.argument, out)
  return out
}

/** What a block (or a program) declares in itself: its let/const/var, functions and classes. */
function declaredIn(body: N[]): string[] {
  return body.flatMap((s) => {
    const d = s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s
    if (d.type === 'VariableDeclaration') return (d.declarations as N[]).flatMap((x) => bindingNames(x.id))
    if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) return [d.id.name as string]
    if (d.type === 'ImportDeclaration') return (d.specifiers as N[]).map((x) => x.local.name as string)
    return []
  })
}

/**
 * Edits turning each read of one of `names` in `ast` (an expression or a program, at `offset` in the file) into
 * `props.name`, unless a declaration in scope (or `shadow`, from the template around it) hides it.
 */
function renameReads(ast: N, names: Set<string>, shadow: Set<string>, offset: number, edits: Edit[]): void {
  const visit = (node: N, parent: N | undefined, key: string, scopes: Set<string>[]): void => {
    if (!node || typeof node.type !== 'string') return
    const hidden = (name: string) => shadow.has(name) || scopes.some((s) => s.has(name))
    if (node.type === 'Identifier') {
      if (!names.has(node.name) || hidden(node.name)) return
      if (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) return
      if ((parent?.type === 'Property' || parent?.type === 'MethodDefinition' || parent?.type === 'PropertyDefinition') && key === 'key' && !parent.computed) return
      edits.push({ start: offset + node.start, end: offset + node.end, text: `props.${node.name}` })
      return
    }
    // { name } reads name: it becomes { name: props.name }
    if (node.type === 'Property' && node.shorthand && node.value.type === 'Identifier' && names.has(node.value.name) && !hidden(node.value.name) && parent?.type === 'ObjectExpression') {
      edits.push({ start: offset + node.start, end: offset + node.end, text: `${node.key.name}: props.${node.key.name}` })
      return
    }
    // A binding pattern declares; only its defaults (and computed keys) read.
    const pattern = (p: N | null, s: Set<string>[]) => {
      if (!p) return
      if (p.type === 'AssignmentPattern') { pattern(p.left, s); visit(p.right, p, 'right', s) }
      else if (p.type === 'ObjectPattern') for (const x of p.properties as N[]) { if (x.type === 'RestElement') pattern(x.argument, s); else { if (x.computed) visit(x.key, x, 'key', s); pattern(x.value, s) } }
      else if (p.type === 'ArrayPattern') for (const x of p.elements as N[]) pattern(x, s)
      else if (p.type === 'RestElement') pattern(p.argument, s)
    }
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      const own = new Set<string>([...(node.params as N[]).flatMap((p) => bindingNames(p)), ...(node.type === 'FunctionExpression' && node.id ? [node.id.name] : [])])
      if (node.body.type === 'BlockStatement') for (const n of declaredIn(node.body.body)) own.add(n)
      const inner = [...scopes, own]
      for (const p of node.params as N[]) pattern(p, inner)
      visit(node.body, node, 'body', inner)
      return
    }
    if (node.type === 'Program' || node.type === 'BlockStatement' || node.type === 'StaticBlock') {
      const inner = [...scopes, new Set(declaredIn(node.body))]
      for (const s of node.body as N[]) visit(s, node, 'body', inner)
      return
    }
    if (node.type === 'VariableDeclarator') { pattern(node.id, scopes); if (node.init) visit(node.init, node, 'init', scopes); return }
    if (node.type === 'CatchClause') { const inner = [...scopes, new Set(bindingNames(node.param))]; visit(node.body, node, 'body', inner); return }
    if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const head = node.type === 'ForStatement' ? node.init : node.left
      const inner = [...scopes, new Set(head?.type === 'VariableDeclaration' ? (head.declarations as N[]).flatMap((x) => bindingNames(x.id)) : [])]
      for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object' && k !== 'loc') visit(v as N, node, k, inner)
      return
    }
    if (node.type === 'ImportDeclaration' || node.type === 'LabeledStatement' || node.type === 'BreakStatement' || node.type === 'ContinueStatement') return
    if ((node.type === 'ClassDeclaration' || node.type === 'ClassExpression')) { if (node.superClass) visit(node.superClass, node, 'superClass', scopes); visit(node.body, node, 'body', scopes); return }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'loc' || !v || typeof v !== 'object') continue
      for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === 'string') visit(c as N, node, k, scopes)
    }
  }
  visit(ast, undefined, '', [])
}

/** Reads of `names` in a template expression at `at` (a statement list for event handlers). */
function renameInExpression(source: string, text: string, at: number, names: Set<string>, shadow: Set<string>, statements: boolean, edits: Edit[]): void {
  const start = source.indexOf(text, at)
  if (start === -1 || !text.trim()) return
  try {
    const ast = (statements ? acornParse(text, OPTS) : parseExpressionAt(text, 0, OPTS)) as unknown as N
    renameReads(ast, names, shadow, start, edits)
  } catch {} // not JavaScript we can read (the compiler reports it): left as it is
}

/** The names a @slot fill's parameters declare: `{ item }`, `item, i`. */
const fillNames = (params: string) => { try { return bindingNames((parseExpressionAt(`(${params}) => 0`, 0, OPTS) as unknown as N).params[0]) .concat(((parseExpressionAt(`(${params}) => 0`, 0, OPTS) as unknown as N).params as N[]).slice(1).flatMap((p) => bindingNames(p))) } catch { return [] } }

function renameInTemplate(source: string, nodes: TemplateNode[], names: Set<string>, shadow: Set<string>, edits: Edit[]): void {
  for (const n of nodes) {
    if (n.type === 'expr') renameInExpression(source, n.expr, n.start, names, shadow, false, edits)
    else if (n.type === 'element') {
      for (const a of n.attrs) {
        if (a.kind === 'interp') { for (const p of a.parts) if (typeof p !== 'string') renameInExpression(source, p.expr, p.start, names, shadow, false, edits) }
        // (its value, after the =: the name may hold the same word, [data-tone]="tone")
        else if (a.kind !== 'static') renameInExpression(source, a.expr, source.indexOf('=', a.start + a.name.length) + 1, names, shadow, a.kind === 'event', edits)
      }
      renameInTemplate(source, n.children, names, shadow, edits)
    } else if (n.type === 'if') {
      for (const b of n.branches) { if (b.cond) renameInExpression(source, b.cond, b.condStart, names, shadow, false, edits); renameInTemplate(source, b.children, names, shadow, edits) }
    } else if (n.type === 'for') {
      renameInExpression(source, n.list, n.listStart, names, shadow, false, edits)
      const inner = new Set([...shadow, n.item, ...n.aliases.map((a) => a.name)])
      if (n.track) renameInExpression(source, n.track, n.trackStart, names, inner, false, edits)
      renameInTemplate(source, n.children, names, inner, edits)
      if (n.empty) renameInTemplate(source, n.empty, names, shadow, edits)
    } else if (n.type === 'await') {
      renameInExpression(source, n.expr, n.exprStart, names, shadow, false, edits)
      renameInTemplate(source, n.pending, names, shadow, edits)
      if (n.then) renameInTemplate(source, n.then.children, names, new Set([...shadow, n.then.name]), edits)
      if (n.catch) renameInTemplate(source, n.catch.children, names, new Set([...shadow, n.catch.name]), edits)
    } else if (n.type === 'fill') renameInTemplate(source, n.children, names, new Set([...shadow, ...(n.params ? fillNames(n.params) : [])]), edits)
  }
}

/** A doc comment re-indented for a member at `indent`. */
const indentDoc = (doc: string, indent: string) => doc.split('\n').map((l, i) => (i === 0 ? l.trim() : ` ${l.trim()}`)).join(`\n${indent}`)
const lineEnd = (source: string, at: number) => { const n = source.indexOf('\n', at); return n === -1 ? source.length : n + 1 }

/**
 * `source` in the script form with one root element, or unchanged when there's nothing to change. `notes` says what it left (an @context,
 * which reads by name) and what may need a hand (a script that became TypeScript may need parameter types).
 */
export function migrate(source: string, file: string): { code: string; notes: string[] } {
  const out = reservedLoopNames(scriptForm(source, file), file)
  // #810: several root elements in a <div>, by the one-root lint rule's fix
  const roots = lint(out.code, file).filter((m) => m.rule === 'one-root' && m.fix)
  if (!roots.length) return out
  const notes = [...out.notes, `${file}: wrapped several root elements in a <div>: check the layout`]
  if (parse(out.code, file).styles.some((st) => st.mode === 'scoped' && st.css.includes(':scope'))) notes.push(`${file}: its <style scoped> uses :scope, now the new <div>: write :scope.x as .x`)
  return { code: applyFixes(out.code, roots), notes }
}

/**
 * `@for` items and aliases named `__cl_…` (the compiler's prefix; deprecated in an island's @for), renamed without it.
 * ponytail: a whole-word rename across the file, not by scope: the prefix is reserved, so a `__cl_x` anywhere in a
 * component is the author's same name. A name already in the file gets `_` until it's free. Data keeps its names: a
 * property read after a dot, a quoted key and an object key written `__cl_x:` aren't renamed; an object shorthand
 * (`{ __cl_x }`) still is (a scope-aware rename over the parsed expressions would fix that).
 */
function reservedLoopNames(out: { code: string; notes: string[] }, file: string): { code: string; notes: string[] } {
  const found = new Set<string>()
  const walk = (nodes: TemplateNode[]): void => {
    for (const n of nodes) {
      if (n.type === 'for') { for (const name of [n.item.trim(), ...n.aliases.map((a) => a.name)]) if (name.startsWith('__cl_')) found.add(name); walk(n.children); walk(n.empty ?? []) }
      else if (n.type === 'element' || n.type === 'fill') walk(n.children)
      else if (n.type === 'if') for (const b of n.branches) walk(b.children)
      else if (n.type === 'await') for (const l of awaitLists(n)) walk(l)
    }
  }
  try { walk(parse(out.code, file).nodes) } catch { return out }
  if (!found.size) return out
  let code = out.code
  const renamed: string[] = []
  for (const name of found) {
    let next = name.slice('__cl_'.length)
    // the new name must be a loop binding: an identifier, and not one of a row's implicit $ names
    if (!/^[A-Za-z_$][\w$]*$/.test(next) || FOR_IMPLICIT.includes(next)) next = 'item'
    while (new RegExp(`(?<![\\w$])${next.replace(/\$/g, '\\$')}(?![\\w$])`).test(code)) next += '_'
    // not after a quote or a dot (a spread's ... is fine), nor before a quote or a colon right after the name: a
    // property, a string key or an object key is the data's name, not the binding's
    code = code.replace(new RegExp(`(?<![\\w$'"\`])(?<!(?<!\\.\\.)\\.)${name.replace(/\$/g, '\\$')}(?![\\w$'"\`:])`, 'g'), () => next)
    renamed.push(`${name} → ${next}`)
  }
  return { code, notes: [...out.notes, `${file}: renamed ${renamed.join(', ')} (names starting with __cl_ are the compiler's)`] }
}

function scriptForm(source: string, file: string): { code: string; notes: string[] } {
  const parsed = parse(source, file)
  const notes: string[] = []
  const inputs = parsed.inputs.filter((i) => !i.model)
  const models = parsed.inputs.filter((i) => i.model)
  if (parsed.props || parsed.script?.factories?.length) {
    // The deprecated-factory rule's fixes are the rename; a call it can't fix (the script declares the new name) stays.
    const only = Object.fromEntries(lintRules.map((r) => [r.name, r.name === 'deprecated-factory' ? 'warn' : 'off'] as const))
    const found = lint(source, file, only)
    for (const m of found) if (!m.fix) { const [old, now] = /^(\w+)\(\) is now (\w+)/.exec(m.message)!.slice(1); notes.push(`${file}: the script declares its own ${now}, which would hide the factory: ${old}() left as it is (rename yours, then migrate again)`) }
    return { code: applyFixes(source, found), notes }
  }
  if (!inputs.length && !models.length && !parsed.events.length && !parsed.types.length && !parsed.typeImports.length) return { code: source, notes }
  if (parsed.contexts.length) notes.push(`${file}: @context ${parsed.contexts.map((c) => c.name).join(', ')} kept (defContext() reads through a typed key; see the context guide)`)

  const edits: Edit[] = []
  // A static component (no island): its @import { … } data can move into the script, which then ships nothing either.
  // In an island a script import would ship to the browser, so data imports stay where they are there.
  let island = true
  try { island = compile(source, { file, target: 'client' }).code.trim() !== 'export {}' } catch {}
  // A {{-- … --}} right before a declaration (not the file's leading comment, which is the component's) is its doc.
  const commentBefore = (at: number): { start: number; doc: string } | undefined => {
    const before = source.slice(0, at).replace(/\s+$/, '')
    if (!before.endsWith('--}}')) return undefined
    const start = before.lastIndexOf('{{--')
    if (start === -1 || !/\S/.test(source.slice(0, start))) return undefined
    const lines = before.slice(start + 4, -4).trim().split('\n').map((l) => l.trim()).filter(Boolean)
    return { start, doc: lines.length === 1 ? `/** ${lines[0]} */` : `/**\n${lines.map((l) => ` * ${l}`).join('\n')}\n */` }
  }
  for (const d of [...parsed.inputs, ...parsed.types]) if (!d.doc) { const c = commentBefore(d.start); if (c) Object.assign(d, { doc: c.doc, commentStart: c.start }) }
  // 1. The directive lines go (each with its doc comment).
  const withDoc = (start: number, doc?: string) => {
    const from = (parsed.inputs as { start: number; commentStart?: number }[]).concat(parsed.types).find((d) => d.start === start)?.commentStart
    if (from !== undefined) return from
    const at = doc ? source.lastIndexOf(doc, start) : -1
    return at === -1 ? start : at
  }
  const drop = (from: number, last: number) => edits.push({ start: from, end: lineEnd(source, last), text: '' })
  for (const i of parsed.inputs) drop(withDoc(i.start, i.doc), i.defaultStart !== undefined ? i.defaultStart + i.default!.length - 1 : i.typeStart + i.type.length - 1)
  for (const t of parsed.types) drop(withDoc(t.start, t.doc), t.typeStart + t.type.length - 1)
  for (const t of parsed.typeImports) drop(t.start, t.start)
  for (const e of parsed.events) drop(e.start, e.start)
  const dataImports = island ? [] : parsed.dataImports
  for (const d of dataImports) drop(d.start, d.start)
  if (island) for (const d of parsed.dataImports) notes.push(`${file}: @import ${d.clause} from '${d.from}' kept (an island: as a script import it would ship to the browser)`)

  // A JavaScript <script> stays JavaScript (#734): the factories typed with JSDoc. Not when the directives declare types
  // (@type, @interface, @import type): those need TypeScript, so the script becomes it, as before.
  const scriptTag = parsed.script ? source.lastIndexOf('<script', parsed.script.start) : -1
  const jsScript = !!parsed.script && !/\blang=/.test(source.slice(scriptTag, parsed.script.start)) && !parsed.types.length && !parsed.typeImports.length
  // A type with */ in it would end the JSDoc comment it's written in: TypeScript keeps it outside one
  const closes = [...inputs, ...models, ...parsed.events].some((d) => d.type.includes('*/'))
  if (jsScript && closes) notes.push(`${file}: a type contains */, which would end a JSDoc comment: its <script> becomes TypeScript instead`)
  const js = jsScript && !closes
  // The generated typedef's name: Props, unless the script already uses it
  const scriptCode = parsed.script?.code ?? ''
  const propsType = ['Props', 'ComponentProps', 'InputProps'].find((n) => !new RegExp(`\\b${n}\\b`).test(scriptCode)) ?? `Props${scriptCode.length}`
  // A doc comment's prose, for a JSDoc line: '/** Whether it shows. */' → 'Whether it shows.'
  const proseOf = (doc?: string) => doc?.replace(/^\/\*\*|\*\/$/g, '').split('\n').map((l) => l.replace(/^\s*\*?\s?/, '').trim()).filter(Boolean).join(' ')

  // 2. What they declare, as the script's first lines.
  const decl: string[] = []
  for (const d of dataImports) decl.push(`import ${d.clause} from '${d.from}'`)
  for (const t of parsed.typeImports) decl.push(`import type ${t.clause} from '${t.from}'`)
  for (const t of parsed.types) decl.push(...(t.doc ? [indentDoc(t.doc, '  ')] : []), t.kind === 'interface' ? `interface ${t.name}${t.params ?? ''} ${t.type}` : `type ${t.name}${t.params ?? ''} = ${t.type}`)
  const defaultsOf = (list: typeof inputs) => { const d = list.filter((i) => i.default !== undefined); return d.length ? `() => ({ ${d.map((i) => `${i.name}: ${i.default}`).join(', ')} })` : '' }
  const modelDefault = (m: (typeof models)[number]) => (m.default !== undefined ? `() => ${/^\{/.test(m.default) ? `(${m.default})` : m.default}` : '')
  if (js) {
    if (inputs.length) {
      const lines = inputs.map((i) => { const d = proseOf(i.doc); return `   * @property {${i.type}} ${i.default !== undefined || i.optional ? `[${i.name}]` : i.name}${d ? ` - ${d}` : ''}` })
      decl.push(`/**\n   * @typedef {object} ${propsType}\n${lines.join('\n')}\n   */`, `/** @type {${propsType}} */`, `const props = defProps(${defaultsOf(inputs)})`)
    }
    for (const m of models) {
      const d = proseOf(m.doc)
      decl.push(d ? `/**\n   * ${d}\n   * @type {${m.type}}\n   */` : `/** @type {${m.type}} */`, `let ${m.name} = defModel(${modelDefault(m)})`)
    }
    if (parsed.events.length) decl.push(`/** @type {{ ${parsed.events.map((e) => `${e.name}: ${e.type}`).join(', ')} }} */`, 'const emit = defEvents()')
  } else {
    if (inputs.length) {
      const members = inputs.map((i) => `${i.doc ? `    ${indentDoc(i.doc, '    ')}\n` : ''}    ${i.name}${i.default !== undefined || i.optional ? '?' : ''}: ${i.type}`)
      decl.push(`const props = defProps<{\n${members.join('\n')}\n  }>(${defaultsOf(inputs)})`)
    }
    for (const m of models) decl.push(...(m.doc ? [indentDoc(m.doc, '  ')] : []), `let ${m.name} = defModel<${m.type}>(${modelDefault(m)})`)
    if (parsed.events.length) decl.push(`const emit = defEvents<{ ${parsed.events.map((e) => `${e.name}: ${e.type}`).join('; ')} }>()`)
  }
  const block = decl.map((l) => `  ${l}`).join('\n')

  // 3. Reads of an input become props.name, in the template and the script.
  const names = new Set(inputs.map((i) => i.name))
  if (names.size) {
    renameInTemplate(source, parsed.nodes, names, new Set(), edits)
    for (const s of [parsed.script]) if (s) renameReads(acornParse(s.code, OPTS) as unknown as N, names, new Set(), s.start, edits)
    if (parsed.serverScript) notes.push(`${file}: its <script server> reads inputs by name; left as it is (props.name there too, by hand)`)
  }

  // 4. The script: the declarations after its imports, and lang="ts"; or a new one where the directives were.
  if (parsed.script) {
    const s = parsed.script
    const tag = source.lastIndexOf('<script', s.start)
    if (!js && !/\blang=/.test(source.slice(tag, s.start))) {
      edits.push({ start: tag + '<script'.length, end: tag + '<script'.length, text: ' lang="ts"' })
      notes.push(`${file}: its <script> is now TypeScript: give its untyped function parameters types (clarusjs check lists them)`)
    }
    const imports = (acornParse(s.code, OPTS) as unknown as N).body.filter((x: N) => x.type === 'ImportDeclaration') as N[]
    const at = imports.length ? s.start + imports[imports.length - 1]!.end : s.start
    edits.push({ start: at, end: at, text: `${imports.length ? '\n' : '\n'}${block}${imports.length ? '' : '\n'}` })
  } else {
    const first = Math.min(...[...parsed.inputs.map((i) => withDoc(i.start, i.doc)), ...parsed.types.map((t) => withDoc(t.start, t.doc)), ...parsed.typeImports.map((t) => t.start), ...parsed.events.map((e) => e.start), ...dataImports.map((d) => d.start)])
    edits.push({ start: first, end: first, text: `<script lang="ts">\n${block}\n</script>\n\n` })
  }

  // Applied from the end; a removal and an insertion at one place keep their order (insertion first).
  edits.sort((a, b) => b.start - a.start || (a.end === a.start ? 1 : 0) - (b.end === b.start ? 1 : 0))
  let code = source
  for (const e of edits) code = code.slice(0, e.start) + e.text + code.slice(e.end)
  return { code: code.replace(/\n{3,}/g, '\n\n'), notes }
}
