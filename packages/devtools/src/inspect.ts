// How the panel shows the tree (#1652, #1653): names, badges, values as text, and the tree as rows.
import type { IslandInfo, TreeNode } from './tree.ts'

/** What naming a node needs: a page node (bridge.ts) or a tree node. */
type Named = Pick<TreeNode, 'file'> & { island?: Pick<IslandInfo, 'attach' | 'status'> }

export const UNKNOWN = "a component the dev server doesn't know"
export const nameOf = (n: Named): string => n.file?.split('/').pop() ?? 'unknown component'
export const badgeOf = (n: Named): string => (n.island ? `island · ${n.island.attach} · ${n.island.status}` : 'static')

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

/** A route as the dev server's routes() gives it (clarusjs/src/vite/devtools.ts, DevRoute). */
export type DevRoute = {
  pattern: string
  kind: 'page' | 'endpoint'
  file: string
  mode: 'static' | 'server' | 'client'
  params: string[]
  layouts: string[]
  guards: string[]
  loaders: { page?: string; layouts: string[] }
  methods?: string[]
  mayShip: string[]
}

export const routeBadge = (r: DevRoute): string => r.kind === 'endpoint'
  ? `endpoint · ${r.methods?.join(', ') ?? 'methods unknown'}`
  : ['page', r.mode, r.loaders.page && 'loader', r.guards.length && 'guarded'].filter(Boolean).join(' · ')

const EACH = 'on the server, for each request'
/** Where each part of a route runs, as lines (guide/rendering-modes, guide/auth: guards). */
/** Routes for reading, by path: numbers compared as numbers (page-4 before page-39), case ignored. The dev server
 * answers in the order it matches them, which reads as random in a long list. */
export const byPath = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })

export function runsOf(r: DevRoute): string[] {
  if (r.kind === 'endpoint') return [`runs ${EACH}`]
  // A client route's data is written at build, unless guards cover it: then it's answered per request, after them.
  const load = r.mode === 'server' || (r.mode === 'client' && r.guards.length) ? EACH : 'once, at build time, for each path'
  return [
    `HTML: ${r.mode === 'static' ? 'rendered at build time' : r.mode === 'server' ? `rendered ${EACH}` : 'rendered in the browser from its data'}`,
    ...(r.loaders.page ? [`load() runs ${load}`] : []),
    ...(r.loaders.layouts.length ? [`layout loaders run ${load}`] : []),
    ...(r.guards.length ? [`guards run ${EACH}`] : []),
  ]
}

/** A badge's colour (panel.css data-tone). */
export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'
export const toneOf = (n: Named): Tone => !n.island ? 'neutral' : n.island.status === 'error' ? 'danger' : n.island.status === 'waiting' ? 'warning' : 'accent'
export const routeTone = (r: DevRoute): Tone => r.kind === 'endpoint' ? 'success' : r.mode === 'server' ? 'accent' : r.mode === 'client' ? 'info' : 'neutral'

/**
 * Which rows a search shows: those whose text has every word of it (case aside), and the rows above a match in the
 * tree (by depth), so a match is seen where it is. An empty search shows all.
 */
export function visible(rows: { text: string; depth: number }[], query: string): boolean[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return rows.map(() => true)
  const shown = rows.map((r) => words.every((w) => r.text.toLowerCase().includes(w)))
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!shown[i]) continue
    // Each nearer row with a smaller depth is an ancestor
    let depth = rows[i]!.depth
    for (let j = i - 1; j >= 0 && depth > 0; j--) if (rows[j]!.depth < depth) { shown[j] = true; depth = rows[j]!.depth }
  }
  return shown
}
