// clarusjs migrate for vite.config (#1689): the deprecated `adapter: 'netlify' | 'vercel' | 'cloudflare'` option of
// clarusjs() becomes the @clarusjs/deploy plugin: the option goes, the plugin is imported and called right after
// clarusjs() in `plugins`. A config it can't rewrite safely (the option computed, clarusjs() not in a plugins list)
// is left as it is, with a note. Strings in, strings out.
import { TS } from '../compiler/strip-types.ts'

type N = { type: string; start: number; end: number; [k: string]: any }

const ADAPTERS = new Set(['netlify', 'vercel', 'cloudflare'])

/** Every node with its parent, depth first. */
function* walk(node: N, parent: N | null = null): Generator<[N, N | null]> {
  yield [node, parent]
  for (const v of Object.values(node)) {
    for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object' && typeof c.type === 'string') yield* walk(c, node)
  }
}

const keyOf = (p: N) => (p.type === 'Property' && !p.computed ? (p.key.name ?? p.key.value) : undefined)
const ownLine = (source: string, at: number) => /(^|\n)[ \t]*$/.test(source.slice(0, at))
const indentAt = (source: string, at: number) => /[ \t]*$/.exec(source.slice(0, at))![0]

export function migrateConfig(source: string, file: string): { code: string; notes: string[] } {
  const same = { code: source, notes: [] as string[] }
  let program: N
  try { program = TS.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as N } catch { return same }
  // clarusjs()'s local name: the default import from clarusjs/vite
  const imports = (program.body as N[]).filter((s) => s.type === 'ImportDeclaration')
  const local = imports.find((s) => s.source.value === 'clarusjs/vite')?.specifiers.find((s: N) => s.type === 'ImportDefaultSpecifier')?.local.name
  if (!local) return same
  const parents = new Map<N, N | null>()
  let call: N | undefined
  for (const [n, p] of walk(program)) {
    parents.set(n, p)
    if (!call && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === local && n.arguments[0]?.type === 'ObjectExpression') {
      if ((n.arguments[0].properties as N[]).some((q) => keyOf(q) === 'adapter')) call = n
    }
  }
  if (!call) return same
  const options = call.arguments[0] as N
  const props = options.properties as N[]
  const prop = props.find((q) => keyOf(q) === 'adapter')!
  const name = prop.value.type === 'Literal' ? String(prop.value.value) : ''
  if (!ADAPTERS.has(name)) return { code: source, notes: [`${file}: the adapter option isn't a literal 'netlify', 'vercel' or 'cloudflare': import the adapter from @clarusjs/deploy and add it to plugins by hand`] }
  const list = parents.get(call)
  const holder = list && parents.get(list)
  if (list?.type !== 'ArrayExpression' || !holder || keyOf(holder) !== 'plugins') {
    return { code: source, notes: [`${file}: clarusjs() is not in a plugins: […] list: import ${name} from '@clarusjs/deploy/${name}' and add ${name}() after it by hand`] }
  }
  if ((program.body as N[]).some((s) => s.type === 'VariableDeclaration' && s.declarations.some((d: N) => d.id.name === name)) || imports.some((s) => s.specifiers.some((x: N) => x.local.name === name))) {
    return { code: source, notes: [`${file}: ${name} is already a name here: import the adapter from '@clarusjs/deploy/${name}' and add it to plugins by hand`] }
  }
  const edits: { start: number; end: number; text: string }[] = []
  // the option out: the whole object when it's the only one, its own line, or it with its comma
  const comma = /^\s*,[ \t]*/.exec(source.slice(prop.end))?.[0] ?? ''
  if (props.length === 1) edits.push({ start: options.start, end: options.end, text: '' })
  else if (ownLine(source, prop.start) && comma) {
    const end = prop.end + comma.length
    edits.push({ start: prop.start - indentAt(source, prop.start).length, end: source[end] === '\n' ? end + 1 : end, text: '' })
  } else if (comma) edits.push({ start: prop.start, end: prop.end + comma.length, text: '' })
  else edits.push({ start: props[props.indexOf(prop) - 1]!.end, end: prop.end, text: '' })
  // the plugin after clarusjs(): after its comma (on its own line when clarusjs() is), else after it
  const after = /^\s*,/.exec(source.slice(call.end))?.[0]
  if (after) edits.push({ start: call.end + after.length, end: call.end + after.length, text: ownLine(source, call.start) ? `\n${indentAt(source, call.start)}${name}(),` : ` ${name}(),` })
  else edits.push({ start: call.end, end: call.end, text: `, ${name}()` })
  // the import after the last one
  const last = imports[imports.length - 1]!
  edits.push({ start: last.end, end: last.end, text: `\nimport ${name} from '@clarusjs/deploy/${name}'` })
  let code = source
  for (const e of edits.sort((a, b) => b.start - a.start)) code = code.slice(0, e.start) + e.text + code.slice(e.end)
  return { code, notes: [`${file}: the ${name} adapter is now a plugin from @clarusjs/deploy: install it (pnpm add -D @clarusjs/deploy)`] }
}
