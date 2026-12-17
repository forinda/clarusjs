// How the panel shows the tree (#1652, #1653): names, badges, values as text, and the tree as rows.
import type { TreeNode } from './tree.ts'

export const UNKNOWN = "a component the dev server doesn't know"
export const nameOf = (n: TreeNode): string => n.file?.split('/').pop() ?? 'unknown component'
export const badgeOf = (n: TreeNode): string => (n.island ? `island · ${n.island.attach} · ${n.island.status}` : 'static')

/** Island data as text: what JSON can't show (Map, Set, BigInt, undefined) in a readable form. */
export const show = (value: unknown): string => value === undefined ? '—' : typeof value === 'string' ? value
  : JSON.stringify(value, (_, v: unknown) => typeof v === 'bigint' ? `${v}n` : v instanceof Map ? Object.fromEntries(v) : v instanceof Set ? [...v] : v === undefined ? null : v)

/** The tree as rows, each with its depth, in page order. */
export function flatten(roots: TreeNode[]): { node: TreeNode; depth: number }[] {
  const out: { node: TreeNode; depth: number }[] = []
  const walk = (nodes: TreeNode[], depth: number) => { for (const node of nodes) { out.push({ node, depth }); walk(node.children, depth + 1) } }
  walk(roots, 0)
  return out
}
