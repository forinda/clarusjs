// The component tree of the page (#1652), read from the HTML contract alone (docs/architecture.md §5): an element with
// a cl-c-<id> class is a component, a <cl-island> an island. No runtime or compiler change; read-only.
// Known gaps (#855 (b)3): a component whose root is another component's shows as one of them, and slot content in a
// static component belongs to the component around it. Both show as their nearest known component.
import { parseIslandData } from 'clarusjs/runtime'

export type IslandInfo = {
  /** Its attach mode (`a`): load, idle, visible or interaction. */
  attach: string
  /** waiting covers an island that failed to load: the loader only logs that, and retries on the next attach. */
  status: 'waiting' | 'ready' | 'error'
  /** Decoded from `p`; the raw text when it doesn't decode. */
  props: unknown
  /** The server's state (`s`), decoded. */
  state: unknown
  /** Its signals now, from the dev build's `__cl_hot()`; read-only. */
  live: Record<string, unknown> | undefined
}

export type TreeNode = {
  kind: 'component' | 'island'
  /** An island's component name (`c`). */
  name?: string
  /** From the project root; none for a scope id the dev server doesn't know. */
  file?: string
  /** Its top-level elements (an island: the <cl-island> and its root). */
  elements: Element[]
  children: TreeNode[]
  island?: IslandInfo
}

const SCOPE = /(?:^|\s)cl-c-(\S+)/
const decode = (text: string | null): unknown => {
  if (text === null) return undefined
  try { return parseIslandData(text) } catch { return text }
}
// `/src/components/counter.tscl?t=1` → `src/components/counter.tscl`
const fileOfSrc = (src: string) => decodeURI(new URL(src, location.href).pathname).replace(/^\//, '')

/** The tree under `root`, and the node any element belongs to. `scopes` maps scope ids to files (api.devtools.components). */
export function buildTree(root: ParentNode, scopes: Record<string, string>, skip?: (el: Element) => boolean): { roots: TreeNode[]; nearest: (el: Element) => TreeNode | undefined } {
  const owner = new Map<Element, TreeNode>()
  const visit = (el: Element, into: TreeNode[]) => {
    if (skip?.(el)) return
    let node: TreeNode | undefined
    const scope = SCOPE.exec(el.getAttribute('class') ?? '')?.[1]
    const parent = el.parentElement
    if (el.localName === 'cl-island') {
      const hot = (el as Element & { __cl_hot?: () => Record<string, unknown> }).__cl_hot
      node = {
        kind: 'island', name: el.getAttribute('c') ?? undefined, file: fileOfSrc(el.getAttribute('src') ?? ''), elements: [el], children: [],
        island: {
          attach: el.getAttribute('a') ?? 'load',
          status: el.hasAttribute('data-cl-error') ? 'error' : el.hasAttribute('data-cl-ready') ? 'ready' : 'waiting',
          props: decode(el.getAttribute('p')), state: decode(el.getAttribute('s')), live: hot?.(),
        },
      }
    } else if (scope && parent?.localName === 'cl-island' && owner.get(parent)?.kind === 'island') {
      // The island's own root: the same component as the island.
      owner.get(parent)!.elements.push(el)
      owner.set(el, owner.get(parent)!)
    } else if (scope) {
      // A component with several top-level elements is one node.
      const last = into.at(-1)
      if (last?.kind === 'component' && last.elements.at(-1) === el.previousElementSibling && SCOPE.exec(last.elements[0]!.getAttribute('class') ?? '')?.[1] === scope) {
        last.elements.push(el)
        owner.set(el, last)
      } else node = { kind: 'component', file: scopes[scope], elements: [el], children: [] }
    }
    if (node) {
      into.push(node)
      owner.set(el, node)
    }
    const children = owner.get(el)?.children ?? into
    for (const child of el.children) visit(child, children)
  }
  const roots: TreeNode[] = []
  for (const child of (root as Element).children ?? []) visit(child, roots)
  return {
    roots,
    nearest: (el) => {
      for (let at: Element | null = el; at; at = at.parentElement) if (owner.has(at)) return owner.get(at)
      return undefined
    },
  }
}
