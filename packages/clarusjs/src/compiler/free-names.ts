// The names a piece of code reads from outside it, resolved by scope (#1788 review): a parameter, a const in a block,
// a catch's parameter or a function's own name hides an outer name only where it's in scope. Plain ESTree (acorn,
// with TypeScript nodes skipped), so the parser can be swapped.
type N = any // eslint-disable-line @typescript-eslint/no-explicit-any
type Scope = { names: Set<string>; up: Scope | null }

/** The names a pattern binds: x, { a, b: c }, [d, ...e], f = 1. */
export const bound = (p: N | null | undefined): string[] =>
  !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'AssignmentPattern' ? bound(p.left) : p.type === 'RestElement' ? bound(p.argument)
    : p.type === 'ArrayPattern' ? (p.elements as N[]).flatMap(bound) : p.type === 'ObjectPattern' ? (p.properties as N[]).flatMap((x) => bound(x.type === 'RestElement' ? x : x.value))
    : p.type === 'TSParameterProperty' ? bound(p.parameter) : []

// What a list of statements declares for its block: let, const, class, function (and what an export declares).
const lexical = (stmts: N[]): string[] => stmts.flatMap((st) => {
  if (!st) return []
  if (st.type === 'VariableDeclaration') return st.kind === 'var' ? [] : (st.declarations as N[]).flatMap((d) => bound(d.id))
  if (st.type === 'ClassDeclaration' || st.type === 'FunctionDeclaration') return bound(st.id)
  if (st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration') return lexical([st.declaration])
  if (st.type === 'ImportDeclaration') return (st.specifiers as N[]).map((x) => x.local.name)
  return []
})
// What var declares in a function, wherever in it (not in functions or classes inside it: a static block's var is
// its own, #1788 review)
const vars = (n: N): string[] => {
  if (!n || typeof n !== 'object' || typeof n.type !== 'string' || /Function|Class/.test(n.type)) return []
  const here = n.type === 'VariableDeclaration' && n.kind === 'var' ? (n.declarations as N[]).flatMap((d) => bound(d.id)) : []
  return [...here, ...Object.entries(n).flatMap(([k, v]) => (k === 'loc' ? [] : Array.isArray(v) ? v.flatMap(vars) : v && typeof v === 'object' ? vars(v) : []))]
}
const SKIP = new Set(['loc', 'typeAnnotation', 'typeArguments', 'typeParameters', 'returnType'])

/** A reference to a name no scope inside the code declares: whether it writes it, and whether it's a shorthand
 * ({ count } = x, or { count }), where the key is the same node. */
export type Free = { id: N; write: boolean; shorthand: boolean }

/** Each Identifier in `root` that reads (or writes) a name no scope inside `root` declares. */
export function freeNames(root: N): N[] {
  return resolve(root).map((x) => x.id)
}

/** freeNames(), with which ones write. */
export function resolve(root: N): Free[] {
  const out: Free[] = []
  let shorthand = false
  const scope = (names: string[], up: Scope | null): Scope => ({ names: new Set(names), up })
  const ref = (id: N, s: Scope | null, write = false) => {
    for (let x = s; x; x = x.up) if (x.names.has(id.name)) return
    out.push({ id, write, shorthand })
  }
  // a pattern: a binding's names are declared already; an assignment's are references. Defaults and computed keys read.
  const pattern = (p: N, s: Scope | null, binding: boolean): void => {
    if (!p) return
    if (p.type === 'Identifier') { if (!binding) ref(p, s, true); return }
    if (p.type === 'AssignmentPattern') { pattern(p.left, s, binding); visit(p.right, s); return }
    if (p.type === 'RestElement') return pattern(p.argument, s, binding)
    if (p.type === 'ArrayPattern') { for (const e of p.elements) pattern(e, s, binding); return }
    if (p.type === 'ObjectPattern') {
      for (const x of p.properties) {
        if (x.type === 'RestElement') pattern(x, s, binding)
        else {
          if (x.computed) visit(x.key, s)
          // { count } and { count = 3 }: the name is the key too; a default is read after, not shorthand itself
          const target = x.value.type === 'AssignmentPattern' ? x.value.left : x.value
          shorthand = !!x.shorthand && target.type === 'Identifier'
          pattern(target, s, binding)
          shorthand = false
          if (target !== x.value) visit(x.value.right, s)
        }
      }
      return
    }
    if (p.type === 'TSParameterProperty') return pattern(p.parameter, s, binding)
    visit(p, s) // a member expression assigned to
  }
  const fn = (f: N, s: Scope | null) => {
    // the parameters' defaults see the parameters (and an expression's own name), not what the body declares
    const ps = scope([...(f.type !== 'FunctionDeclaration' && f.id ? [f.id.name] : []), ...(f.params as N[]).flatMap(bound)], s)
    for (const p of f.params) pattern(p, ps, true)
    if (f.body?.type === 'BlockStatement') {
      const bs = scope([...vars(f.body), ...lexical(f.body.body)], ps)
      for (const st of f.body.body) visit(st, bs)
    } else visit(f.body, ps)
  }
  const visit = (n: N, s: Scope | null): void => {
    if (!n || typeof n !== 'object' || typeof n.type !== 'string') return
    const t = n.type
    if (['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion'].includes(t)) return visit(n.expression, s)
    if (t.startsWith('TS')) return
    switch (t) {
      case 'Identifier': return ref(n, s)
      case 'Program': { const ps = scope([...vars(n), ...lexical(n.body)], s); for (const st of n.body) visit(st, ps); return }
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': return fn(n, s)
      case 'ClassExpression': case 'ClassDeclaration': {
        const cs = t === 'ClassExpression' && n.id ? scope([n.id.name], s) : s
        visit(n.superClass, cs)
        for (const m of n.body.body) { if (m.type === 'StaticBlock') { visit(m, cs); continue } if (m.computed) visit(m.key, cs); visit(m.value, cs) }
        return
      }
      case 'StaticBlock': { const bs = scope([...vars({ type: 'BlockStatement', body: n.body }), ...lexical(n.body)], s); for (const st of n.body) visit(st, bs); return }
      case 'BlockStatement': { const bs = scope(lexical(n.body), s); for (const st of n.body) visit(st, bs); return }
      case 'SwitchStatement': {
        visit(n.discriminant, s)
        const ss = scope(lexical((n.cases as N[]).flatMap((c) => c.consequent)), s)
        for (const c of n.cases) { visit(c.test, ss); for (const st of c.consequent) visit(st, ss) }
        return
      }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': {
        const head = t === 'ForStatement' ? n.init : n.left
        const fs = head?.type === 'VariableDeclaration' && head.kind !== 'var' ? scope(lexical([head]), s) : s
        if (t !== 'ForStatement' && head?.type !== 'VariableDeclaration') pattern(head, fs, false) // for (count of xs) writes it
        for (const k of ['init', 'left', 'right', 'test', 'update', 'body']) if (k !== 'left' || head?.type === 'VariableDeclaration') visit(n[k], fs)
        return
      }
      case 'CatchClause': { const cs = scope(bound(n.param), s); pattern(n.param, cs, true); visit(n.body, cs); return }
      case 'VariableDeclarator': pattern(n.id, s, true); return visit(n.init, s)
      case 'AssignmentExpression': pattern(n.left, s, false); return visit(n.right, s)
      case 'UpdateExpression': return n.argument.type === 'Identifier' ? ref(n.argument, s, true) : visit(n.argument, s)
      case 'MemberExpression': visit(n.object, s); if (n.computed) visit(n.property, s); return
      case 'Property':
        // { count } reads it: the key is the same node
        if (n.shorthand && n.value.type === 'Identifier') { shorthand = true; ref(n.value, s); shorthand = false; return }
        if (n.computed) visit(n.key, s)
        return visit(n.value, s)
      case 'PropertyDefinition': case 'MethodDefinition': if (n.computed) visit(n.key, s); return visit(n.value, s)
      case 'LabeledStatement': return visit(n.body, s)
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return
      case 'ImportDeclaration': return
      case 'ExportNamedDeclaration': return visit(n.declaration, s)
      case 'ExportSpecifier': case 'ImportSpecifier': case 'ImportDefaultSpecifier': case 'ImportNamespaceSpecifier': return
    }
    for (const [k, v] of Object.entries(n)) {
      if (SKIP.has(k)) continue
      if (Array.isArray(v)) for (const c of v) visit(c, s)
      else if (v && typeof v === 'object') visit(v, s)
    }
  }
  visit(root, null)
  return out
}
