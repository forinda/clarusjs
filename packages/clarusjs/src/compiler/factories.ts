// A component's API declared in <script lang="ts"> with four factories, each one concern:
//   const props = defProps<Props>(() => ({ age: 0 }))   inputs: one per member of Props (type, JSDoc), defaults by callback
//   let open = defModel<boolean>(() => false)            a two-way input named like the variable
//   const emit = defEvents<{ pick: string }>()            events: one per member
//   const theme = defContext(themeKey, () => fallback)      a context, through a public typed key (contextKey<T>(name, { public: true }))
//   const attrs = defAttrs<'input'>()                       the attributes a parent passes, placed by [...]="attrs" (#825 P5)
// Their old names (props, model, events, context; #944) still work for a minor, each call listed in `old` for a warning.
// They become the same declarations @input, @model and @event make, so everything after the parser is unchanged. The
// statements themselves are turned to spaces (the parser emits what they stand for). Positions are into the script.
// In a plain <script> (JavaScript, #734) the types come from JSDoc instead: /** @type {T} */ above the statement, T
// inline or a @typedef in the script ({{ … }}, or {object} with @property lines, each one's description its doc).
import { freeNames } from './free-names.ts'
import { Parser } from 'acorn'
import { tsPlugin } from '@sveltejs/acorn-typescript'
import { StripError } from './strip-types.ts'
import type { Code } from './codes.ts'

type N = { type: string; start: number; end: number; [k: string]: any }
const TS = Parser.extend(tsPlugin() as never)

export type FactoryInput = { name: string; type: string; nameStart: number; typeStart: number; /** Destructured, const { name } = defProps<T>(): where the pattern names it. */ bindingStart?: number; default?: string; /** The default as written (TypeScript), for type checking. */ defaultTs?: string; defaultStart?: number; /** defModel()'s { get, set }: as compiled, as written, and where. */ options?: string; optionsTs?: string; optionsStart?: number; model?: true; optional?: true; doc?: string; start: number }
export type FactoryEvent = { name: string; type: string; nameStart: number; typeStart: number; start: number; doc?: string }
export type FactoryContext = Omit<FactoryInput, 'model'> & { key?: string }
export type Factories = { /** const attrs = defAttrs<'tag'>() (#825 P5) */ attrs?: { name: string; nameStart: number; start: number; tag?: string; tagStart?: number; type?: string; typeStart?: number }; inputs: FactoryInput[]; events: FactoryEvent[]; contexts: FactoryContext[]; props?: { name: string; keys: string[]; nameStart: number }; /** Where const emit = defEvents<T>() names emit. */ emitStart?: number; blank: [number, number][]; /** Each factory call's name, where it is, and where its type argument list is (for check's hovers, and so the types it names count as used, #1715). */ calls: { name: string; start: number; typeArgs?: [number, number] }[]; /** The names their arguments use at runtime (a key, a default's import): not type members. */ refs: string[]; /** Old-name calls (#944) */ old: { name: string; start: number }[] }

// #944: each factory by its name, the old ones (an error since 0.38; clarusjs migrate renames them) by the new name they stand for.
export const OLD: Record<string, 'defProps' | 'defModel' | 'defEvents' | 'defContext'> = { props: 'defProps', model: 'defModel', events: 'defEvents', context: 'defContext' }
// How each old name's statement reads with the new one, for the deprecation warning.
export const RENAMED: Record<string, string> = { props: 'const props = defProps<T>()', model: 'let value = defModel<T>()', events: 'const emit = defEvents<T>()', context: 'const theme = defContext(key)' }
// The message for a call by an old name (the compile error, and the deprecated-factory lint rule migrate fixes with).
export const deprecatedFactory = (name: string) => `${name}() is now ${OLD[name]}(): ${RENAMED[name]} (clarusjs migrate renames it)`
const FACTORIES: Record<string, 'defProps' | 'defModel' | 'defEvents' | 'defContext' | 'defAttrs'> = { defProps: 'defProps', defModel: 'defModel', defEvents: 'defEvents', defContext: 'defContext', defAttrs: 'defAttrs', ...OLD }

/** The names an expression reads (not property names, object keys, or what's inside a type). */
function identifiers(n: N | null | undefined): string[] {
  if (!n || typeof n !== 'object' || typeof n.type !== 'string') return []
  // an assertion wraps a runtime expression (size as number, x!, y satisfies T, <T>z): follow it; other TS nodes are types
  if (['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion'].includes(n.type)) return identifiers(n.expression)
  if (n.type.startsWith('TS')) return []
  if (n.type === 'Identifier') return [n.name]
  const out: string[] = []
  for (const [k, v] of Object.entries(n)) {
    if (k === 'loc' || k === 'typeAnnotation' || k === 'typeArguments' || k === 'typeParameters' || k === 'returnType') continue
    if (n.type === 'MemberExpression' && k === 'property' && !n.computed) continue
    if (n.type === 'Property' && k === 'key' && !n.computed) continue
    for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object') out.push(...identifiers(c as N))
  }
  return out
}

/** A type written in a JSDoc comment, parsed where it stands: positions are the comment's, as for a type in TypeScript. */
function typeAt(text: string, at: number): N {
  // ` * ` on a continuation line is the comment's, not the type's: a space, so offsets stay
  const clean = text.replace(/(\n[ \t]*)\*/g, '$1 ')
  const lead = 'let _: '
  try {
    const ast = TS.parse(' '.repeat(at - lead.length) + lead + clean, { ecmaVersion: 'latest', sourceType: 'module' } as never) as unknown as N
    return ast.body[0].declarations[0].id.typeAnnotation.typeAnnotation
  } catch (e) {
    const err = e as { message: string; pos?: number }
    throw new StripError(`this JSDoc type doesn't parse: ${err.message.replace(/\s*\(\d+:\d+\)$/, '')}`, err.pos ?? at, 'CL0071')
  }
}

/** `{…}` from `open` (the brace's index) to its match, braces nested; undefined if it doesn't close. */
function braced(text: string, open: number): string | undefined {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    // a quoted string ('{', "}", `…`) is skipped whole: its braces aren't the type's
    if (text[i] === "'" || text[i] === '"' || text[i] === '`') {
      const q = text[i]
      for (i++; i < text.length && text[i] !== q; i++) if (text[i] === '\\') i++
      continue
    }
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i)
  }
  return undefined
}

/** A JSDoc comment as a doc for editors: its prose, without the tags (@type, @typedef…); undefined if none. */
function prose(comment: string): string | undefined {
  const lines = comment.replace(/^\/\*\*|\*\/$/g, '').split('\n').map((l) => l.replace(/^\s*\*?\s?/, '').trim())
  const text = lines.slice(0, lines.findIndex((l) => l.startsWith('@')) === -1 ? lines.length : lines.findIndex((l) => l.startsWith('@'))).filter(Boolean).join(' ')
  return text ? `/** ${text} */` : undefined
}

/** The factories in `code` (TypeScript, as written; or JavaScript with JSDoc types, with `js: true`). */
export function factories(code: string, js: string = code, options: { js?: boolean } = {}): Factories {
  const comments: { text: string; start: number; end: number }[] = []
  const onComment = (block: boolean, text: string, start: number, end: number) => { if (block && text.startsWith('*')) comments.push({ text: `/*${text}*/`, start, end }) }
  const ast = (options.js ? Parser : TS).parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, onComment } as never) as unknown as N
  const commentBefore = (start: number) => {
    let found: (typeof comments)[number] | undefined
    for (const c of comments) if (c.end <= start) found = /\S/.test(code.slice(c.end, start)) ? undefined : c
    return found
  }
  const docBefore = (start: number) => {
    const c = commentBefore(start)
    return c && (options.js ? prose(c.text) : c.text)
  }
  // JavaScript: a statement's type is the JSDoc @type above it
  const jsdocType = (stmtStart: number): N | undefined => {
    const c = commentBefore(stmtStart)
    const at = c ? c.text.search(/@type\s*\{/) : -1
    if (!c || at === -1) return undefined
    const open = c.text.indexOf('{', at)
    const text = braced(c.text, open)
    return text === undefined ? undefined : typeAt(text, c.start + open + 1)
  }
  // JavaScript: the script's @typedefs, by name: a type ({{ … }}), or members from @property lines ({object})
  const typedefs = new Map<string, N | N[]>()
  if (options.js) {
    for (const c of comments) {
      const at = c.text.search(/@typedef\s*\{/)
      if (at === -1) continue
      const open = c.text.indexOf('{', at)
      const text = braced(c.text, open)
      if (text === undefined) continue
      const name = /^\}\s*([A-Za-z_$][\w$]*)/.exec(c.text.slice(open + text.length + 1))?.[1]
      if (!name) continue
      if (typedefs.has(name)) throw new StripError(`@typedef ${name} is declared twice in this script: give one another name`, c.start + at, 'CL0002')
      if (!/^\s*(object|Object)\s*$/.test(text)) { typedefs.set(name, typeAt(text, c.start + open + 1)); continue }
      const list: N[] = []
      for (const m of c.text.matchAll(/@property\s*\{/g)) {
        const pOpen = c.text.indexOf('{', m.index)
        const pType = braced(c.text, pOpen)
        if (pType === undefined) continue
        const after = c.text.slice(pOpen + pType.length + 2)
        const p = /^(\s*)(\[)?\s*([A-Za-z_$][\w$]*)(?:\s*=[^\]]*)?\s*\]?[ \t]*(?:-\s*)?([^\n@]*)/.exec(after)
        if (!p) continue
        const keyStart = c.start + pOpen + pType.length + 2 + p[1]!.length + (p[2] ? after.slice(p[1]!.length).indexOf(p[3]!) : 0)
        const desc = p[4]!.replace(/\*\/\s*$/, '').trim()
        list.push({ type: 'TSPropertySignature', start: keyStart, end: keyStart + p[3]!.length, key: { type: 'Identifier', name: p[3], start: keyStart, end: keyStart + p[3]!.length }, optional: !!p[2], computed: false, typeAnnotation: { typeAnnotation: typeAt(pType, c.start + pOpen + 1) }, doc: desc ? `/** ${desc} */` : undefined, jsdoc: true })
      }
      typedefs.set(name, list)
    }
  }
  // How to write a factory's type, for the errors: TypeScript's <T>, or JavaScript's JSDoc
  const howTo = (what: string) => (options.js ? `/** @type {{ name: Type }} */ above it (or the name of a @typedef in this script)` : `${what}<{ … }>(), or the name of an interface in this script`)
  const out: Factories = { inputs: [], events: [], contexts: [], blank: [], calls: [], refs: [], old: [] }
  const body = ast.body as N[]
  let seenProps: number | undefined // the first defProps()'s statement
  const imported = new Set(body.filter((s) => s.type === 'ImportDeclaration').flatMap((s) => (s.specifiers as N[]).map((x) => x.local.name as string)))
  const fail = (code: Code, message: string, at: number, related?: { pos: number; label: string }): never => { throw new StripError(message, at, code, related && [related]) }
  const importSource = (local: string): string | undefined => {
    for (const s of body) if (s.type === 'ImportDeclaration' && (s.specifiers as N[]).some((x) => x.local.name === local)) return s.source.value
    return undefined
  }
  // The members of a type the compiler can read: written inline, or an interface / object type alias in this script.
  const members = (t: N | undefined, what: string, at = 0): N[] => {
    if (!t) return fail('CL0071', options.js ? `${what}(): its type is the JSDoc ${howTo(what)}` : `${what}<T>() needs its type: ${howTo(what)}`, at)
    if (t.type === 'TSTypeLiteral') return t.members
    if (options.js && t.type === 'TSTypeReference' && t.typeName.type === 'Identifier') {
      const def = typedefs.get(t.typeName.name)
      if (Array.isArray(def)) return def
      if (def?.type === 'TSTypeLiteral') return def.members
      return fail('CL0071', `${what}(): the compiler reads the type's members, so ${t.typeName.name} is an object type written in the @type, or a @typedef in this script ({{ … }}, or {object} with @property lines), not imported`, t.start)
    }
    if (t.type === 'TSTypeReference' && t.typeName.type === 'Identifier') {
      const generic = () => fail('CL0071', `${what}<${t.typeName.name}<…>>(): a generic type isn't read (its members would name its parameters); write the members here, or declare a non-generic interface`, t.start)
      if (t.typeArguments?.params?.length || t.typeParameters?.params?.length) generic()
      for (const s of body) {
        const d = s.type === 'ExportNamedDeclaration' && s.declaration ? s.declaration : s
        if ((d.type === 'TSInterfaceDeclaration' || d.type === 'TSTypeAliasDeclaration') && d.id.name === t.typeName.name && d.typeParameters?.params?.length) generic()
        if (d.type === 'TSInterfaceDeclaration' && d.id.name === t.typeName.name) {
          if (d.extends?.length) fail('CL0071', `${what}<${d.id.name}>(): an interface that extends another isn't read (write its members here)`, d.start)
          return d.body.body
        }
        if (d.type === 'TSTypeAliasDeclaration' && d.id.name === t.typeName.name && d.typeAnnotation.type === 'TSTypeLiteral') return d.typeAnnotation.members
      }
    }
    // #1716: the compiler is pure (strings in, strings out), so another file's type isn't read; check types the members
    const from = t.type === 'TSTypeReference' && t.typeName.type === 'Identifier' ? importSource(t.typeName.name) : undefined
    if (from !== undefined) {
      const n = t.typeName.name as string
      const one = (n[0]!.toLowerCase() + n.slice(1)).replace(/(?<=.)(Type|Props)$/, '')
      const prop = what === 'defProps' ? `, take it as one prop (defProps<{ ${one}: ${n} }>()), or destructure it (const { name } = defProps<${n}>()), and the pattern names the props` : ''
      fail('CL0071', `${what}<${n}>(): ${n} is imported from '${from}', and the compiler reads the members from this file only: write them here with the imported types (${what}<{ name: ${n}['name'] }>())${prop}`, t.start)
    }
    return fail('CL0071', `${what}<T>(): the compiler reads T's members, so T is written here (${what}<{ … }>()) or declared in this script as an interface or object type, not imported`, t.start)
  }
  // A type's text as written; in JSDoc, without the comment's ` * ` line markers (spaces: the same length, so positions stay)
  const typeText = (t: N) => (options.js ? code.slice(t.start, t.end).replace(/(\n[ \t]*)\*/g, '$1 ') : code.slice(t.start, t.end))
  const named = (m: N, what: string) => {
    if (m.type !== 'TSPropertySignature' || m.computed || !(m.key.type === 'Identifier' || (m.key.type === 'Literal' && typeof m.key.value === 'string'))) fail('CL0071', `${what}: each member is a name and its type (name: Type)`, m.start)
    const type = m.typeAnnotation?.typeAnnotation as N | undefined
    if (m.typeText) return { name: String(m.key.name ?? m.key.value), nameStart: m.key.start, type: m.typeText as string, typeStart: m.typeStart as number }
    return { name: String(m.key.name ?? m.key.value), nameStart: m.key.start, type: type ? typeText(type) : 'any', typeStart: type?.start ?? m.key.start }
  }
  // () => value, or () => ({ … }): the value's source text.
  const returned = (fn: N | undefined, what: string): N | undefined => {
    if (!fn) return undefined
    if (fn.type !== 'ArrowFunctionExpression' || fn.params.length || fn.body.type === 'BlockStatement') fail('CL0070', `${what}: the default is a function returning it, () => value`, fn.start)
    return fn.body
  }
  // #833·8: defModel(() => d, { get, set }): an object written there, of get and set only. They run as the model is
  // made, before the script: a let, const or class of the script isn't set yet (a function is: it's hoisted).
  // A name is the script's where no scope inside get or set declares it there (free-names.ts, #1788 review).
  // The names a pattern binds (not those its defaults read, #1913)
  const binds = (p: N | null): string[] => !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? (p.properties as N[]).flatMap((x) => binds(x.type === 'RestElement' ? x.argument : x.value))
    : p.type === 'ArrayPattern' ? (p.elements as N[]).flatMap(binds) : p.type === 'AssignmentPattern' ? binds(p.left) : p.type === 'RestElement' ? binds(p.argument) : []
  const tdz = new Set(body.flatMap((s) => (s.type === 'VariableDeclaration' ? (s.declarations as N[]).flatMap((x) => binds(x.id)) : s.type === 'ClassDeclaration' && s.id ? [s.id.name] : [])))
  // What get or set reads that isn't set yet: its own reads, and those of the script's functions it calls (hoisted,
  // so callable then), however deep (#1788 review)
  const hoisted = new Map(body.filter((s) => s.type === 'FunctionDeclaration' && s.id).map((s) => [s.id.name as string, s]))
  const early = (fn: N, own: ReadonlySet<string> = new Set()): N | undefined => {
    const seen = new Set<N>([fn])
    for (const f of seen) for (const x of freeNames(f)) {
      if (tdz.has(x.name) && !own.has(x.name)) return x
      const h = hoisted.get(x.name)
      if (h) seen.add(h)
    }
    return undefined
  }
  const modelOptions = (o: N | undefined): N | undefined => {
    if (!o) return undefined
    if (o.type !== 'ObjectExpression') fail('CL0073', 'defModel(): its options are an object written here, { get(v) { … }, set(v) { … } }', o.start)
    for (const p of o.properties as N[]) {
      const key = p.type === 'Property' && !p.computed ? (p.key.name ?? p.key.value) : undefined
      if (key !== 'get' && key !== 'set') fail('CL0073', `defModel(): its options are { get, set }: ${key === undefined ? 'a spread or a computed key' : `"${key}"`} isn't one`, p.start)
      const fn = p.value as N
      if (!['FunctionExpression', 'ArrowFunctionExpression'].includes(fn.type)) fail('CL0073', `defModel(): ${key} is a function of the value, ${key}: (v) => …`, fn.start)
      const late = early(fn)
      if (late) fail('CL0073', `defModel(): get and set run before the script: "${late.name}" isn't set yet (use an import, or a constant written in them)`, late.start)
    }
    return o
  }
  // #1914: a def*() call anywhere else (in a function, a block, a bare statement) would stay a call to a global that
  // isn't there. Only the new names: props() or model() there may be the script's own.
  const placed = new Set(body.flatMap((x) => (x.type === 'VariableDeclaration' ? [x.declarations[0]?.init] : [])))
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    const x = n as N
    if (x.type === 'CallExpression' && x.callee.type === 'Identifier' && /^def(Props|Model|Events|Context|Attrs)$/.test(x.callee.name) && !placed.has(x)) {
      const how = x.callee.name === 'defModel' ? 'let value = defModel<T>()' : x.callee.name === 'defProps' ? 'const props = defProps<T>(), or const { name } = defProps<T>()' : RENAMED[Object.keys(OLD).find((k) => OLD[k] === x.callee.name)!] ?? "const attrs = defAttrs<'input'>()"
      fail('CL0070', `${x.callee.name}() is a declaration at the top of the script: ${how}`, x.callee.start)
    }
    for (const k in x) if (k !== 'loc' && typeof x[k] === 'object') walk(x[k])
  }
  walk(body)
  for (const stmt of body) {
    if (stmt.type !== 'VariableDeclaration') continue
    const d = stmt.declarations[0] as N
    const call = d?.init as N | undefined
    if (!call || call.type !== 'CallExpression' || call.callee.type !== 'Identifier' || !Object.hasOwn(FACTORIES, call.callee.name)) continue
    const kind = FACTORIES[call.callee.name]!
    if (Object.hasOwn(OLD, call.callee.name)) out.old.push({ name: call.callee.name, start: call.callee.start })
    const args = call.typeArguments ?? call.typeParameters
    out.calls.push({ name: call.callee.name, start: call.callee.start, ...(args ? { typeArgs: [args.start, args.end] as [number, number] } : {}) })
    if (stmt.declarations.length > 1) fail('CL0070', `${kind}(): one declaration per statement`, stmt.start)
    const t = options.js ? jsdocType(stmt.start) : ((call.typeArguments ?? call.typeParameters)?.params?.[0] as N | undefined)
    // JavaScript: its JSDoc goes with it (left alone it would type whatever statement comes next)
    const own = options.js ? commentBefore(stmt.start) : undefined
    out.blank.push([own ? own.start : stmt.start, stmt.end])
    for (const arg of call.arguments as N[]) out.refs.push(...identifiers(arg))
    if (kind === 'defProps') {
      // const props = defProps<T>() (read props.name), or const { name, size = 'sm' } = defProps<T>() (read name: the compiler
      // binds it, reactive, as it does an @input's name)
      const pattern = d.id.type === 'ObjectPattern' ? (d.id as N) : undefined
      if (d.id.type !== 'Identifier' && !pattern) fail('CL0070', 'defProps(): const props = defProps<Props>(…) and read props.name, or const { name } = defProps<Props>(…)', d.id.start)
      if (seenProps !== undefined) fail('CL0003', 'defProps(): one per component', stmt.start, { pos: seenProps, label: 'the first defProps()' })
      seenProps = stmt.start
      const defaults = returned(call.arguments[0], 'defProps()')
      if (defaults && defaults.type !== 'ObjectExpression') fail('CL0072', 'defProps(): the defaults are an object, () => ({ name: value })', defaults.start)
      const given = new Map<string, N>()
      for (const p of (defaults?.properties ?? []) as N[]) {
        if (p.type !== 'Property' || p.computed || !(p.key.type === 'Identifier' || (p.key.type === 'Literal' && typeof p.key.value === 'string'))) fail('CL0072', 'defProps(): each default is name: value', p.start)
        given.set(p.key.name ?? p.key.value, p.value)
      }
      // the pattern's names, each a prop by its own name, with an optional default (= value)
      const bound = new Map<string, N | undefined>()
      const bindings = new Map<string, number>() // where the pattern names each
      for (const p of (pattern?.properties ?? []) as N[]) {
        if (p.type === 'RestElement') fail('CL0072', 'defProps(): a ...rest element isn\'t supported: name each prop, or read props.name from const props = defProps<T>()', p.start)
        const local = p.value.type === 'AssignmentPattern' ? p.value.left : p.value
        if (p.computed || p.key.type !== 'Identifier' || local.type !== 'Identifier' || local.name !== p.key.name) fail('CL0072', `defProps(): a prop is read by its own name; renaming it (${code.slice(p.start, p.end)}) isn't supported: read ${propRead(p, code)} from const props = defProps<T>()`, p.start)
        if (p.value.type === 'AssignmentPattern' && given.has(p.key.name)) fail('CL0072', `defProps(): "${p.key.name}" has a default twice (in the pattern and in the callback): keep one`, p.value.right.start)
        bound.set(p.key.name, p.value.type === 'AssignmentPattern' ? p.value.right : undefined)
        bindings.set(p.key.name, local.start)
      }
      // In the pattern's order (a default may read an earlier name, as in JavaScript), then the type's other members
      const order = [...bound.keys()]
      const rank = (m: N) => { const i = order.indexOf(named(m, 'defProps').name); return i === -1 ? order.length : i }
      // JavaScript, destructured, no @type: the pattern names the props (any; optional with a default)
      const untyped = options.js && !t && pattern ? [...bound].map(([name, value]): N => {
        const p = (pattern.properties as N[]).find((x) => x.key?.name === name)!
        return { type: 'TSPropertySignature', start: p.start, end: p.end, key: p.key, optional: !!value || given.has(name), computed: false, jsdoc: true }
      }) : undefined
      // #1716: an imported type, destructured: the pattern names the props, each typed as the import's member (check
      // types them; the compiler still reads this file only)
      const from = !options.js && pattern && t?.type === 'TSTypeReference' && t.typeName.type === 'Identifier' && !t.typeArguments?.params?.length ? importSource(t.typeName.name) : undefined
      const imported = from !== undefined ? [...bound].map(([name, value]): N => {
        const p = (pattern!.properties as N[]).find((x) => x.key?.name === name)!
        return { type: 'TSPropertySignature', start: p.start, end: p.end, key: p.key, optional: !!value || given.has(name), computed: false, typeText: `${t!.typeName.name}['${name}']`, typeStart: t!.start }
      }) : undefined
      if (options.js && !t && !pattern) fail('CL0071', `defProps(): its type is the JSDoc ${howTo('defProps')}; or destructure it, const { name } = defProps(), and the pattern names the props`, stmt.start)
      const list = [...(untyped ?? imported ?? members(t, 'defProps', stmt.start))].sort((a, b) => rank(a) - rank(b)) // stable: the rest keep the type's order
      const keys = new Set(list.map((m) => named(m, 'defProps').name))
      for (const [name] of bound) if (!keys.has(name)) fail('CL0072', `defProps(): "${name}" isn't a prop`, (pattern!.properties as N[]).find((p) => p.key?.name === name)!.start)
      for (const m of list) {
        const decl = named(m, 'defProps')
        const value = given.get(decl.name) ?? bound.get(decl.name)
        if (value && !m.optional) fail('CL0072', `defProps(): "${decl.name}" is required, so it takes no default (make it optional: ${decl.name}?:)`, value.start)
        // #1913: the props, and so their defaults, are read before the script: a let, const or class of it isn't set yet
        // (an earlier prop of the pattern is)
        const late = value && early(value, new Set(bound.keys()))
        if (late) fail('CL0072', `defProps(): a default is read before the script runs: "${late.name}" isn't set yet (use an import, or a value written in the default)`, late.start)
        given.delete(decl.name)
        const doc = m.jsdoc ? m.doc : docBefore(m.start)
        out.inputs.push({ ...decl, ...(bindings.has(decl.name) ? { bindingStart: bindings.get(decl.name)! } : {}), start: m.start, ...(value ? { default: js.slice(value.start, value.end).trim(), defaultTs: code.slice(value.start, value.end), defaultStart: value.start } : m.optional ? { optional: true as const } : {}), ...(doc ? { doc } : {}) })
      }
      for (const [name, value] of given) fail('CL0072', `defProps(): "${name}" isn't a prop`, value.start)
      if (!pattern) out.props = { name: d.id.name, keys: [...keys], nameStart: d.id.start }
    } else if (kind === 'defModel') {
      if (stmt.kind !== 'let' || d.id.type !== 'Identifier') fail('CL0070', 'defModel(): let name = defModel<Type>(() => default); the variable is the model, written to update the parent', stmt.start)
      // defModel(undefined, { get, set }): no fallback, so a required model can have options (#1788 review)
      const first = call.arguments[0] as N | undefined
      const value = returned(first?.type === 'Identifier' && first.name === 'undefined' ? undefined : first, 'defModel()')
      const opts = modelOptions(call.arguments[1] as N | undefined)
      const doc = docBefore(stmt.start)
      out.inputs.push({ name: d.id.name, nameStart: d.id.start, type: t ? typeText(t) : 'any', typeStart: t?.start ?? d.id.start, start: stmt.start, model: true, ...(value ? { default: js.slice(value.start, value.end).trim(), defaultTs: code.slice(value.start, value.end), defaultStart: value.start } : {}), ...(opts ? { options: js.slice(opts.start, opts.end), optionsTs: code.slice(opts.start, opts.end), optionsStart: opts.start } : {}), ...(doc ? { doc } : {}) })
    } else if (kind === 'defContext') {
      if (stmt.kind !== 'const' || d.id.type !== 'Identifier') fail('CL0070', 'defContext(): const name = defContext(key, () => fallback)', stmt.start)
      // defContext(tabsKey, …): a typed key (an imported name, or a.b); defContext<T>(…): the variable's name is the context's
      const [first, second] = call.arguments as N[]
      const keyed = first && (first.type === 'Identifier' || first.type === 'MemberExpression')
      // A script makes an island, whose context is written into the page: only through a key made public for that.
      // An imported key (or a.b on an imported namespace): the lookup runs before the script, where a local isn't set yet.
      // keys.themeKey or keys['themeKey']; keys[which] would read a script variable before the script runs
      const root = (n: N): N | undefined => (n.type !== 'MemberExpression' ? n : n.computed && !(n.property.type === 'Literal' && typeof n.property.value === 'string') ? undefined : root(n.object))
      if (keyed && !imported.has(root(first)?.name)) fail('CL0074', `defContext(${code.slice(first.start, first.end)}): the key is imported from a .ts module (it's read before this script runs), e.g. import { themeKey } from './context.ts'`, first.start)
      if (!keyed) fail('CL0074', "defContext() reads through a typed key: defContext(themeKey, () => fallback), with themeKey = contextKey<T>('theme', { public: true }) in a .ts module (an island's context is written into the page, so the key says it may be)", call.start)
      const value = returned(keyed ? second : first, 'defContext()')
      const doc = docBefore(stmt.start)
      out.contexts.push({ name: d.id.name, nameStart: d.id.start, type: keyed ? `__cl_ContextOf<typeof ${code.slice(first.start, first.end)}>` : t ? typeText(t) : 'any', typeStart: keyed ? first.start : t?.start ?? d.id.start, start: stmt.start, ...(keyed ? { key: code.slice(first.start, first.end) } : {}), ...(value ? { default: js.slice(value.start, value.end).trim(), defaultTs: code.slice(value.start, value.end), defaultStart: value.start } : {}), ...(doc ? { doc } : {}) })
    } else if (kind === 'defAttrs') {
      // #825 P5: const attrs = defAttrs<'input'>(): the tag decides which names pass, as @extends does
      if (stmt.kind !== 'const' || d.id.type !== 'Identifier' || call.arguments.length) fail('CL0070', "defAttrs(): const attrs = defAttrs<'input'>(), then <input [...]=\"attrs\" />", stmt.start)
      if (out.attrs) fail('CL0003', 'a component has one defAttrs()', stmt.start, { pos: out.attrs.start, label: 'the first defAttrs()' })
      // The type argument is check's alone: a tag ('input'), an element interface, an alias or an imported type. A tag
      // names the element for tooling; whatever it is, every name that isn't a prop passes.
      const lit = t?.type === 'TSLiteralType' && typeof t.literal?.value === 'string' ? t.literal : undefined
      out.attrs = { name: d.id.name, nameStart: d.id.start, start: stmt.start, ...(lit ? { tag: lit.value as string, tagStart: lit.start } : t ? { type: typeText(t), typeStart: t.start } : {}) }
    } else {
      if (d.id.type !== 'Identifier' || d.id.name !== 'emit') fail('CL0070', 'defEvents(): const emit = defEvents<{ name: Type }>(), then emit(\'name\', value)', d.id.start)
      out.emitStart = d.id.start
      for (const m of members(t, 'defEvents', stmt.start)) { const doc = m.jsdoc ? m.doc : docBefore(m.start); out.events.push({ ...named(m, 'defEvents'), start: m.start, ...(doc ? { doc } : {}) }) }
    }
  }
  return out
}

// How the error above says to read a pattern's prop: props.name, or props['data-x'] / props[k] when it isn't an identifier (#830)
function propRead(p: N, code: string): string {
  const key = p.key.name ?? p.key.value
  if (p.computed) return `props[${code.slice(p.key.start, p.key.end)}]`
  return typeof key === 'string' && /^[A-Za-z_$][\w$]*$/.test(key) ? `props.${key}` : `props[${JSON.stringify(String(key)).replace(/^"|"$/g, "'")}]`
}

/**
 * Whether an old factory's call is written as its plain name, so renaming the name's characters renames the call (a
 * name written with an escape, `pr\u006fps`, is longer in the source: no fix is offered for it).
 */
export const plainName = (source: string, old: { name: string; start: number }): boolean =>
  source.startsWith(old.name, old.start) && !/[\w$\\]/.test(source[old.start + old.name.length] ?? '')
