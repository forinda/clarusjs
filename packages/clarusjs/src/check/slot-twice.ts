// #1962: content an island gives a component that places one slot twice is rendered twice, but its @if, @for and
// @await are wired in the last copy only (each copy would need its own scope). `clarusjs check` says so where the
// content is given; the parent's compile can't, as it doesn't see the child's template.
import { ClarusError } from '../compiler/errors.ts'
import { parseExpressionAt } from 'acorn'
import { freeNames } from '../compiler/free-names.ts'
import { awaitLists, ifBranches, type ParsedFile, type TemplateNode } from '../compiler/parse.ts'

const kids = (node: TemplateNode): TemplateNode[][] =>
  node.type === 'element' || node.type === 'fill' ? [node.children]
    : node.type === 'if' ? ifBranches(node).map((b) => b.children)
      : node.type === 'for' ? [node.children, ...(node.empty ? [node.empty] : [])]
        : node.type === 'await' ? awaitLists(node)
          : []

/**
 * The first @if, @for or @await in some content, if any. Not inside a fill that receives data (@slot('row', { item })):
 * the island renders that as plain HTML again when its data changes, every copy alike.
 */
function firstBlock(nodes: TemplateNode[], slots: boolean): { kind: string; start: number } | undefined {
  for (const n of nodes) {
    // An @if on $slots alone is chosen on the server, never updated (as the compiler's): its content is searched
    if (n.type === 'if' && slots && !n.transition && n.branches.every((b) => b.cond === null || onlySlots(b.cond))) {
      for (const list of kids(n)) { const found = firstBlock(list, slots); if (found) return found }
      continue
    }
    if (n.type === 'if' || n.type === 'for' || n.type === 'await') return { kind: n.type, start: n.start }
    if (n.type === 'fill' && n.params !== undefined) continue
    for (const list of kids(n)) { const found = firstBlock(list, slots); if (found) return found }
  }
  return undefined
}

/** Whether a condition reads $slots and nothing else. */
function onlySlots(cond: string): boolean {
  try {
    const names = freeNames(parseExpressionAt(cond, 0, { ecmaVersion: 'latest' }) as never).map((id) => (id as { name: string }).name)
    return names.includes('$slots') && names.every((n) => n === '$slots')
  } catch { return false }
}

type Counts = Map<string, number>
const add = (to: Counts, from: Counts): Counts => { for (const [k, v] of from) to.set(k, (to.get(k) ?? 0) + v); return to }
const most = (to: Counts, from: Counts): Counts => { for (const [k, v] of from) to.set(k, Math.max(to.get(k) ?? 0, v)); return to }

/**
 * How many times a component's template places each of its slots at once, by name ('default' for <slot> without
 * one): the branches of an @if or @await are counted apart (one renders), the most of them; a slot in an @for row
 * counts as two, as its rows may place it more than once; a slot's fallback counts only when the slot isn't
 * `filled` (#1990 review).
 */
export function slotCounts(parsed: ParsedFile, filled: Set<string> = new Set()): Counts {
  const count = (nodes: TemplateNode[]): Counts => {
    const out: Counts = new Map()
    for (const n of nodes) {
      if (n.type === 'element' && n.tag === 'slot') {
        const name = n.attrs.find((a) => a.kind === 'static' && a.name === 'name')
        const key = name?.kind === 'static' && typeof name.value === 'string' ? name.value : 'default'
        out.set(key, (out.get(key) ?? 0) + 1)
        if (filled.has(key)) continue // its fallback isn't rendered
      }
      if (n.type === 'if' || n.type === 'await') add(out, kids(n).map(count).reduce(most, new Map()))
      else if (n.type === 'for') add(out, most(new Map([...count(n.children)].map(([k, v]) => [k, v * 2])), n.empty ? count(n.empty) : new Map()))
      else for (const list of kids(n)) add(out, count(list))
    }
    return out
  }
  return count(parsed.nodes)
}

/**
 * An island's content for a slot its component places twice, holding an @if, @for or @await: a warning each, at the
 * block. `child`: the parsed template of the component an import names, or undefined (a package's, unreadable).
 */
export function slotPlacedTwice(parsed: ParsedFile, file: string, source: string, child: (from: string) => ParsedFile | undefined): ClarusError[] {
  const imports = new Map(parsed.imports.map((i) => [i.name, i.from]))
  const slotsMagic = !/\$slots\b/.test(parsed.script?.code ?? '') // a script's own $slots is an ordinary name
  const counts = new Map<string, Map<string, number> | undefined>()
  const out: ClarusError[] = []
  const walk = (nodes: TemplateNode[]): void => {
    for (const n of nodes) {
      const from = n.type === 'element' ? imports.get(n.tag) : undefined
      if (n.type === 'element' && from !== undefined) {
        // The slots this tag fills: their fallbacks don't render
        const filled = new Set([...(n.children.some((c) => c.type !== 'fill' && (c.type !== 'text' || c.value.trim())) ? ['default'] : []), ...n.children.flatMap((c) => (c.type === 'fill' ? [c.name] : []))])
        const key = `${from}\0${[...filled].sort().join(',')}`
        if (!counts.has(key)) { const c = child(from); counts.set(key, c && slotCounts(c, filled)) }
        const placed = counts.get(key)
        // A fill that receives data is the island's plain HTML, every copy rendered again alike: not one of these
        const fills: [string, TemplateNode[]][] = [['default', n.children.filter((c) => c.type !== 'fill')], ...n.children.flatMap((c): [string, TemplateNode[]][] => (c.type === 'fill' && c.params === undefined ? [[c.name, c.children]] : []))]
        for (const [name, content] of fills) {
          const times = placed?.get(name) ?? 0
          const block = times > 1 ? firstBlock(content, slotsMagic) : undefined
          if (block) out.push(new ClarusError(`<${n.tag}> places its ${name === 'default' ? 'default slot' : `slot "${name}"`} more than once, so this content is rendered more than once, but its @${block.kind} updates only in the last copy: place the slot once in <${n.tag}>, or move the @${block.kind} into <${n.tag}> (or around the component)`, file, source, block.start))
        }
      }
      for (const list of kids(n)) walk(list)
    }
  }
  walk(parsed.nodes)
  return out
}
