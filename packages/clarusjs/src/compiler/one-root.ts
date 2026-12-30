// #810: a component renders one root element, where what a parent passes lands and `:scope` is one element. Used
// by the compiler (an error since 0.38) and the `one-root` lint rule (what check and editors show).
import { rootNodes, type TemplateNode } from './parse.ts'

// The message, compiler and lint alike.
export const ONE_ROOT: string = 'a component has one root element: wrap these in one (clarusjs migrate does it)'
// #2099: a lone root that is a wrapper already, but renders no element (a parent's class and attributes, an island,
// need one).
const NO_ELEMENT: Record<string, string> = {
  fragment: "a component's root is one element, and <fragment> renders no element: make the root an element (<div>, <dl>…) with the fragment's children in it (clarusjs migrate does it)",
  slot: "a component's root is one element, and a <slot /> renders no element of its own: put it inside one, <div><slot /></div> (clarusjs migrate does it)",
}

/** The message for where oneRoot() found the rule broken: ONE_ROOT, or what's wrong with a lone <fragment> or <slot> root. */
export function oneRootMessage(nodes: TemplateNode[]): string {
  const top = roots(nodes)
  const [first] = top
  return (top.length === 1 && first!.type === 'element' && NO_ELEMENT[first!.tag]) || ONE_ROOT
}

// ponytail: pages and layouts known by their folder; a config layout kept elsewhere is reported. A flag from the
// plugin (it knows them) if that matters.
const EXEMPT = /(^|[\\/])(pages|layouts)[\\/]/
const HEAD = new Set(['meta', 'title', 'link', 'base'])

// Where a template breaks the rule (the second root, or the root that isn't one element); `undefined` if it has one
// root (an element but `<fragment>`/`<slot>`, or an `@if` chain of one each), renders nothing, or is exempt.
// Not roots: what renders no box (head tags, hidden inputs, a static `hidden`), and an @if of only those. Also how
// fallThrough finds the root what a parent passes lands on.
const quiet = (n: TemplateNode): boolean => (n.type === 'element'
  ? HEAD.has(n.tag) || n.attrs.some((a) => a.kind === 'static' && (a.name === 'hidden' || (n.tag === 'input' && a.name === 'type' && a.value === 'hidden')))
  : n.type === 'if' && n.branches.every((b) => rootNodes(b.children).every(quiet)))
export const roots = (list: TemplateNode[]): TemplateNode[] => rootNodes(list).filter((n) => !quiet(n))

export function oneRoot(nodes: TemplateNode[], file: string): number | undefined {
  if (EXEMPT.test(file)) return
  const top = roots(nodes)
  if (top.some((n) => n.type === 'element' && n.tag === 'html')) return
  const one = (list: TemplateNode[]) => list.length === 1 && list[0]!.type === 'element' && list[0]!.tag !== 'fragment' && list[0]!.tag !== 'slot'
  const [first] = top
  if (!first || one(top)) return
  if (top.length === 1 && first.type === 'if' && first.branches.every((b) => one(roots(b.children)))) return
  return (top.length > 1 && one([first]) ? top[1]! : first).start
}
