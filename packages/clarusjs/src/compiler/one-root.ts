// #810: a component renders one root element, where what a parent passes lands and `:scope` is one element. Used
// by the compiler (a warning, then an error) and the `one-root` lint rule (what check and editors show).
import { rootNodes, type TemplateNode } from './parse.ts'

/** The message, compiler and lint alike. @internal */
export const ONE_ROOT: string = 'a component has one root element: wrap these in one (clarusjs migrate does it). This is an error from the next minor version'

// ponytail: pages and layouts known by their folder; a config layout kept elsewhere is reported. A flag from the
// plugin (it knows them) if that matters.
const EXEMPT = /(^|[\\/])(pages|layouts)[\\/]/

/**
 * Where a template breaks the rule (the second root, or the root that isn't one element); `undefined` if it has one
 * root (an element but `<fragment>`/`<slot>`, or an `@if` … `@else` of one each), renders nothing, or is exempt.
 * @internal
 */
export function oneRoot(nodes: TemplateNode[], file: string): number | undefined {
  if (EXEMPT.test(file)) return
  const top = rootNodes(nodes)
  if (top.some((n) => n.type === 'element' && n.tag === 'html')) return
  const one = (list: TemplateNode[]) => list.length === 1 && list[0]!.type === 'element' && list[0]!.tag !== 'fragment' && list[0]!.tag !== 'slot'
  const [first] = top
  if (!first || one(top)) return
  if (top.length === 1 && first.type === 'if' && first.branches.at(-1)!.cond === null && first.branches.every((b) => one(rootNodes(b.children)))) return
  return (top.length > 1 && one([first]) ? top[1]! : first).start
}
