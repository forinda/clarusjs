// clarusjs migrate for vite.config (#1689): the deprecated `adapter: 'netlify' | 'vercel' | 'cloudflare'` option of
// clarusjs() becomes the @clarusjs/deploy plugin: the option goes, the plugin is imported and called right after
// clarusjs() in `plugins`. A config it can't be sure of (the option computed, repeated or maybe in a spread, clarusjs()
// shadowed or not in a plugins list, the adapter's name taken) is left as it is, with a note; so is one whose rewrite
// wouldn't parse. Strings in, strings out.
import { TS } from '../compiler/strip-types.ts'

type N = { type: string; start: number; end: number; [k: string]: any }

const ADAPTERS = new Set(['netlify', 'vercel', 'cloudflare'])
const parse = (code: string) => TS.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as N

/** Every node with its parent, depth first. */
function* walk(node: N, parent: N | null = null): Generator<[N, N | null]> {
  yield [node, parent]
  for (const v of Object.values(node)) {
    for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object' && typeof c.type === 'string') yield* walk(c, node)
  }
}

/** The names a binding pattern declares. */
const names = (p: N | null | undefined): string[] =>
  !p ? [] : p.type === 'Identifier' ? [p.name]
    : p.type === 'ObjectPattern' ? p.properties.flatMap((q: N) => names(q.type === 'RestElement' ? q.argument : q.value))
    : p.type === 'ArrayPattern' ? p.elements.flatMap(names)
    : p.type === 'RestElement' ? names(p.argument)
    : p.type === 'AssignmentPattern' ? names(p.left)
    : p.type === 'TSParameterProperty' ? names(p.parameter) : []

/** What a node declares: its function's name and parameters, a variable, a class, a caught error, an import. */
const declares = (n: N): string[] =>
  /Function/.test(n.type) ? [...names(n.id), ...n.params.flatMap(names)]
    : n.type === 'VariableDeclarator' ? names(n.id)
    : n.type === 'ClassDeclaration' || n.type === 'ClassExpression' ? names(n.id)
    : n.type === 'CatchClause' ? names(n.param)
    : /^Import(Default|Namespace)?Specifier$/.test(n.type) ? [n.local.name] : []

const keyOf = (p: N) => (p.type === 'Property' && !p.computed ? (p.key.name ?? p.key.value) : undefined)
const ownLine = (source: string, at: number) => /(^|\n)[ \t]*$/.test(source.slice(0, at))
const indentAt = (source: string, at: number) => /[ \t]*$/.exec(source.slice(0, at))![0]

export function migrateConfig(source: string, file: string): { code: string; notes: string[] } {
  const same = { code: source, notes: [] as string[] }
  const leave = (why: string) => ({ code: source, notes: [`${file}: ${why} by hand`] })
  let program: N
  try { program = parse(source) } catch { return same }
  // clarusjs()'s local name: the default import from clarusjs/vite
  const imports = (program.body as N[]).filter((s) => s.type === 'ImportDeclaration')
  const local = imports.find((s) => s.source.value === 'clarusjs/vite')?.specifiers.find((s: N) => s.type === 'ImportDefaultSpecifier')?.local.name
  if (!local) return same
  const parents = new Map<N, N | null>()
  const declared: string[] = []
  const used = new Set<string>()
  let call: N | undefined
  for (const [n, p] of walk(program)) {
    parents.set(n, p)
    declared.push(...declares(n))
    if (n.type === 'Identifier') used.add(n.name)
    if (!call && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === local && n.arguments[0]?.type === 'ObjectExpression') {
      if ((n.arguments[0].properties as N[]).some((q) => keyOf(q) === 'adapter' || q.computed)) call = n
    }
  }
  if (!call) return same
  const options = call.arguments[0] as N
  const props = options.properties as N[]
  const prop = props.find((q) => keyOf(q) === 'adapter')
  const fix = 'move the adapter option to its @clarusjs/deploy plugin'
  if (!prop || props.some((q) => q.type !== 'Property' || q.computed) || props.filter((q) => keyOf(q) === 'adapter').length > 1) {
    return leave(`the adapter option is computed, repeated or may come from a spread: ${fix}`)
  }
  const name = prop.value.type === 'Literal' ? String(prop.value.value) : ''
  if (!ADAPTERS.has(name)) return leave(`the adapter option isn't a literal 'netlify', 'vercel' or 'cloudflare': import the adapter from @clarusjs/deploy and add it to plugins`)
  // the clarusjs() here must be the import: declared once, never shadowed
  if (declared.filter((d) => d === local).length > 1) return leave(`${local} is declared again in this file: ${fix}`)
  if (used.has(name)) return leave(`${name} is already a name here: import the adapter from '@clarusjs/deploy/${name}' and add it to plugins`)
  const list = parents.get(call)
  const holder = list && parents.get(list)
  if (list?.type !== 'ArrayExpression' || !holder || keyOf(holder) !== 'plugins') {
    return leave(`clarusjs() is not in a plugins: […] list: import ${name} from '@clarusjs/deploy/${name}' and add ${name}() after it`)
  }
  const edits: { start: number; end: number; text: string }[] = []
  // The option out. Alone: the whole argument up to the call's ")" (a trailing comma and comments too). Before
  // another: up to that one (on its own line, the line goes). Last: from the end of the one before it.
  const i = props.indexOf(prop)
  const next = props[i + 1]
  if (props.length === 1) edits.push(call.arguments.length === 1 ? { start: options.start, end: call.end - 1, text: '' } : { start: options.start, end: options.end, text: '{}' })
  else if (next) {
    edits.push(ownLine(source, prop.start) && ownLine(source, next.start)
      ? { start: prop.start - indentAt(source, prop.start).length, end: next.start - indentAt(source, next.start).length, text: '' }
      : { start: prop.start, end: next.start, text: '' })
  } else edits.push({ start: props[i - 1]!.end, end: prop.end, text: '' })
  // the plugin after clarusjs(): after its comma (on its own line when clarusjs() is), else after it
  const after = /^\s*,/.exec(source.slice(call.end))?.[0]
  if (after) edits.push({ start: call.end + after.length, end: call.end + after.length, text: ownLine(source, call.start) ? `\n${indentAt(source, call.start)}${name}(),` : ` ${name}(),` })
  else edits.push({ start: call.end, end: call.end, text: `, ${name}()` })
  // the import after the last one, ended as it is
  const last = imports[imports.length - 1]!
  edits.push({ start: last.end, end: last.end, text: `\nimport ${name} from '@clarusjs/deploy/${name}'${source[last.end - 1] === ';' ? ';' : ''}` })
  let code = source
  for (const e of edits.sort((a, b) => b.start - a.start)) code = code.slice(0, e.start) + e.text + code.slice(e.end)
  try { parse(code) } catch { return leave(`the rewrite of this config wouldn't parse: ${fix}`) }
  return { code, notes: [`${file}: the ${name} adapter is now a plugin from @clarusjs/deploy: install it (pnpm add -D @clarusjs/deploy)`] }
}
