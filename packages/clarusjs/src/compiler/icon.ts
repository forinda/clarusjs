// <icon name="set:name" />: a built-in tag, drawn at compile time from the icon sets the caller resolves (the compiler
// stays pure: clarusjs/vite, clarusjs check and the editor pass `resolveIcon` from clarusjs/icons).
import type { Code } from './codes.ts'
import { parseExpressionAt } from 'acorn'
import type { IconLookup } from '../icons.ts'
import { ClarusError } from './errors.ts'
import { awaitLists, valueClause, type Attr, type ParsedFile, type TemplateNode } from './parse.ts'
import { boundNames, parseScript } from './script.ts'
import { TS } from './strip-types.ts'

/**
 * Finds an icon by `set:name` for `<icon>`: `resolveIcon` from clarusjs/icons, bound to the file being compiled.
 * @stability experimental
 * @see https://clarusjs.com/guide/icons
 */
export type IconResolver = (name: string) => IconLookup

/**
 * Reads the module an `<icon [map]>` imports its map from (#2135): its text, or undefined when there's no such module.
 * `iconModule` from clarusjs/icons, bound to the file being compiled. The compiler reads the map from the text; it never
 * runs the module.
 * @stability experimental
 * @see https://clarusjs.com/guide/icons#picking-from-a-map
 */
export type IconModuleReader = (specifier: string) => string | undefined

type Element = Extract<TemplateNode, { type: 'element' }>
// What names an svg: a title attribute doesn't (only a <title> child would), so a titled icon stays hidden.
const LABELS = new Set(['aria-label', 'aria-labelledby'])

/** `<icon>` as the `<svg>` it renders and the body that goes inside it; throws a located error when it can't. */
export function iconElement(node: Element, file: string, source: string, icon: IconResolver | undefined): { svg: Element; body: string } {
  const fail = (code: Code, text: string): never => { throw new ClarusError(text, file, source, node.start, code) }
  const name = node.attrs.find((a) => a.name === 'name')
  if (!name) return fail('CL0055', '<icon> needs a name: <icon name="lucide:rocket" />')
  if (name.kind !== 'static' || name.value === true) return fail('CL0055', `a bound name needs [map], the icons it picks from: <icon [name]="tab" [map]="{ home: 'lucide:house', team: 'lucide:users' }" />`)
  if (node.children.some((c) => c.type !== 'text' || c.value.trim())) return fail('CL0055', '<icon> takes no content')
  if (!icon) return fail('CL0056', 'icons are resolved at build time: <icon> needs clarusjs/vite or clarusjs check (the playground has no icon sets)')
  const id = name.value
  // Iconify names: lowercase letters, digits and hyphens, as set:icon (this also keeps a name inside @iconify-json/).
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return fail('CL0055', `<icon> name is set:icon, like lucide:rocket (got '${id}')`)
  let found: IconLookup
  try {
    found = icon(id)
  } catch (e) {
    return fail('CL0056', (e as Error).message)
  }
  if ('missing' in found) {
    if (found.missing === 'set') return fail('CL0056', `no icon set '${found.set}': install it with pnpm add -D @iconify-json/${found.set}`)
    const mean = found.suggestions.length ? ` (did you mean ${found.suggestions.map((s) => `'${s}'`).join(' or ')}?)` : ''
    return fail('CL0056', `no icon '${id.slice(found.set.length + 1)}' in ${found.set}${mean}`)
  }
  const { data } = found
  const own = node.attrs.filter((a) => a !== name && a.name !== 'map')
  const has = (n: string) => own.some((a) => a.name === n)
  const at = node.start
  const fixed = (n: string, value: string): Attr[] => (has(n) ? [] : [{ kind: 'static', name: n, value, start: at }])
  // ponytail: an icon used twice repeats its ids (gradients in coloured sets); prefix them per use if it bites.
  // What the author sets wins: a generated attribute is left out when the author wrote it (or, for the accessibility
  // pair, either of them).
  const a11y: Attr[] = has('role') || has('aria-hidden') ? [] : own.some((a) => LABELS.has(a.name)) ? fixed('role', 'img') : fixed('aria-hidden', 'true')
  const attrs: Attr[] = [
    ...fixed('xmlns', 'http://www.w3.org/2000/svg'),
    ...fixed('width', `${+(data.width / data.height).toFixed(4)}em`),
    ...fixed('height', '1em'),
    ...fixed('viewBox', `${data.left} ${data.top} ${data.width} ${data.height}`),
    ...fixed('data-icon', id), // which icon it is, to style or test by (#2137)
    ...a11y,
    ...own,
  ]
  return { svg: { type: 'element', tag: 'svg', attrs, children: [], start: node.start }, body: data.body }
}

type If = Extract<TemplateNode, { type: 'if' }>
type Node = { type: string; [k: string]: any } // ESTree, as acorn gives it

// `<icon [name]="x" [map]="{ key: 'set:name' }" />` (#777) as the @if chain over static icons that it means: one
// branch per distinct icon, each a static <icon> with the tag's other attributes. null for an <icon> without [map].
// The map is an object literal on the tag or a top-level const of the component's script: read here, at build time.
export function iconMap(node: Element, parsed: ParsedFile, file: string, source: string, read?: IconModuleReader): If | null {
  const fail = (code: Code, text: string): never => { throw new ClarusError(text, file, source, node.start, code) }
  const map = node.attrs.find((a) => a.name === 'map')
  const name = node.attrs.find((a) => a.name === 'name')
  if (!map) return null
  if (map.kind !== 'prop' || name?.kind !== 'prop') return fail('CL0055', `[map] needs a bound [name], the key it picks: <icon [name]="tab" [map]="{ home: 'lucide:house' }" />`)
  const unread = `[map] is an object literal, a const in this component's <script>, or an export const imported from a module`
  // ponytail: any binding of the name anywhere in the template, not only around this tag (iconMap has no scope);
  // stricter than needed, and renaming fixes it. Scope-aware lookup if that ever bites.
  const bare = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(map.expr)?.[1]
  if (bare && templateNames(parsed.nodes).has(bare)) return fail('CL0055', `[map] "${bare}" is also a name in this template (a @for, @await or slot binding), so it isn't the script's const: rename one of them`)
  let obj: Node | undefined
  try {
    const expr = parseExpressionAt(map.expr, 0, { ecmaVersion: 'latest' }) as unknown as Node
    if (expr.type === 'ObjectExpression') obj = expr
    else if (expr.type === 'Identifier') {
      for (const st of parsed.script ? (parseScript(parsed.script.code).body as Node[]) : []) {
        const decl = st.type === 'ExportNamedDeclaration' ? st.declaration : st
        if (decl?.type !== 'VariableDeclaration' || decl.kind !== 'const') continue
        for (const d of decl.declarations as Node[]) if (d.id.type === 'Identifier' && d.id.name === expr.name && literalOf(d.init)) obj = literalOf(d.init)
      }
      // #2135: a map imported from a module, read from the module's text (an export const of an object literal)
      if (!obj) {
        const from = importOf(parsed, expr.name)
        if (from) {
          if (!read) return fail('CL0055', `[map] ${expr.name} is imported, and an imported map is read at build time: it needs clarusjs/vite or clarusjs check`)
          const text = read(from.module)
          if (text === undefined) return fail('CL0055', `[map] ${expr.name}: no module '${from.module}'`)
          obj = exportedConst(text, from.name)
          if (!obj) return fail('CL0055', `[map] ${expr.name}: '${from.module}' has no export const ${from.name} = { … } (an object literal of 'set:name' strings)`)
        }
      }
    }
  } catch (e) {
    if (e instanceof ClarusError) throw e
  }
  if (!obj) return fail('CL0055', unread)
  const icons = new Map<string, string[]>() // icon → the keys that pick it, in the map's order
  for (const p of obj.properties as Node[]) {
    const key = p.type === 'Property' && !p.computed ? (p.key.type === 'Identifier' ? p.key.name : p.key.value) : undefined
    if (typeof key !== 'string' || p.value.type !== 'Literal' || typeof p.value.value !== 'string') return fail('CL0055', `[map] values are 'set:name' strings, keyed by name: { home: 'lucide:house' }`)
    icons.set(p.value.value, [...(icons.get(p.value.value) ?? []), key])
  }
  if (!icons.size) return fail('CL0055', `[map] is empty: give it at least one key, { home: 'lucide:house' }`)
  const rest = node.attrs.filter((a) => a !== map && a !== name)
  const pick = `(${name.expr})`
  return {
    type: 'if',
    start: node.start,
    branches: [...icons].map(([id, keys]) => ({
      cond: keys.map((k) => `${pick} === ${JSON.stringify(k)}`).join(' || '),
      condStart: name.start,
      children: [{ ...node, attrs: [{ kind: 'static', name: 'name', value: id, start: name.start }, ...rest] }],
    })),
  }
}

// The module and export name `local` is imported from, as a named import (`import { MAP as local } from '…'`): by the
// script, or by the template's @import.
function importOf(parsed: ParsedFile, local: string): { module: string; name: string } | undefined {
  // inline type specifiers out (a JS parse)
  const code = [...parsed.dataImports.flatMap((d) => { const c = valueClause(d.clause); return c === null ? [] : [`import ${c} from ${JSON.stringify(d.from)}`] }), parsed.script?.code ?? ''].join('\n')
  for (const st of parseScript(code).body as Node[]) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue
    for (const s of st.specifiers as Node[]) {
      if (s.type === 'ImportSpecifier' && s.importKind !== 'type' && s.local.name === local) return { module: String(st.source.value), name: s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value) }
    }
  }
}

// An object literal, through `as const` and `satisfies`.
function literalOf(init: Node | null | undefined): Node | undefined {
  while (init && /^TS(As|Satisfies)Expression$/.test(init.type)) init = init.expression
  return init?.type === 'ObjectExpression' ? init : undefined
}

// `export const name = { … }` in a module's text (`as const` and `satisfies` included), as its object literal.
function exportedConst(text: string, name: string): Node | undefined {
  let body: Node[]
  // any TypeScript (an enum…): a module isn't held to a <script>'s rules
  try { body = (TS.parse(text, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as { body: Node[] }).body } catch { return undefined }
  for (const st of body) {
    const decl = st.type === 'ExportNamedDeclaration' ? st.declaration : undefined
    if (decl?.type !== 'VariableDeclaration' || decl.kind !== 'const') continue
    for (const d of decl.declarations as Node[]) {
      if (d.id.type === 'Identifier' && d.id.name === name && literalOf(d.init)) return literalOf(d.init)
    }
  }
}

// The names the template binds: @for items and aliases, @await's @then/@catch names, slot parameters.
function templateNames(nodes: TemplateNode[], out = new Set<string>()): Set<string> {
  // The names a pattern binds, not its property keys (#1669 review): { ICONS: row } binds only row.
  const ids = (text: string | undefined) => {
    if (!text) return
    try { for (const name of boundNames(text)) out.add(name) } catch { for (const m of text.match(/[A-Za-z_$][\w$]*/g) ?? []) out.add(m) } // unparsable: the compiler reports it
  }
  for (const n of nodes) {
    if (n.type === 'element') templateNames(n.children, out)
    else if (n.type === 'if') for (const b of n.branches) templateNames(b.children, out)
    else if (n.type === 'for') { ids(n.item); for (const a of n.aliases) out.add(a.name); templateNames(n.children, out); templateNames(n.empty ?? [], out) }
    else if (n.type === 'await') { ids(n.then?.name); ids(n.catch?.name); for (const l of awaitLists(n)) templateNames(l, out) }
    else if (n.type === 'fill') { ids(n.params); templateNames(n.children, out) }
  }
  return out
}

/**
 * Every `<icon>` error in a file (lower() stops at the first): `clarusjs check` reports them all.
 * @example
 * checkIcons(parse(source, file), file, source, (name) => resolveIcon(name, file)) // [ClarusError, …]
 * @stability experimental
 * @see https://clarusjs.com/guide/icons
 */
export function checkIcons(parsed: ParsedFile, file: string, source: string, icon: IconResolver | undefined, read?: IconModuleReader): ClarusError[] {
  const components = new Set(parsed.imports.map((i) => i.name))
  const errors: ClarusError[] = []
  const walk = (nodes: TemplateNode[]): void => {
    for (const node of nodes) {
      if (node.type === 'element') {
        if (node.tag === 'icon' && !components.has('icon')) {
          try {
            const chain = iconMap(node, parsed, file, source, read)
            if (chain) { walk(chain.branches.flatMap((b) => b.children)); continue }
            iconElement(node, file, source, icon)
          } catch (e) {
            if (!(e instanceof ClarusError)) throw e
            errors.push(e)
          }
          continue
        }
        walk(node.children)
      } else if (node.type === 'if') for (const b of node.branches) walk(b.children)
      else if (node.type === 'for') {
        walk(node.children)
        if (node.empty) walk(node.empty)
      } else if (node.type === 'fill') walk(node.children)
      else if (node.type === 'await') for (const kids of awaitLists(node)) walk(kids)
    }
  }
  walk(parsed.nodes)
  return errors
}
