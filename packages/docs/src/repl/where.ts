// Where each line of a component runs (#1388), for the editor's gutter: the server only (static HTML, a
// <script server>), the server and the browser (an island's <script>: it renders, then runs again to attach), or
// updated in the browser (an island's bindings, {{ }} holes and @blocks). From the compiler's own parse.
import { parse } from 'clarusjs/compiler'

export type Where = 'server' | 'both' | 'live'

/** Line number (from 1) → where it runs, for the lines with something on them. `island`: it has a client part. */
export function whereLines(source: string, island: boolean): Record<number, Where> {
  let parsed: ReturnType<typeof parse>
  try {
    parsed = parse(source, 'src/pages/App.tscl')
  } catch {
    return {}
  }
  const starts = [0]
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1)
  const lineOf = (offset: number) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid]! <= offset) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
  const where: Record<number, Where> = {}
  source.split('\n').forEach((text, i) => {
    if (text.trim()) where[i + 1] = 'server'
  })
  // A script's lines, its tags included.
  const span = (s: { start: number; code: string } | undefined, as: Where) => {
    if (!s) return
    for (let l = lineOf(s.start - 1); l <= lineOf(s.start + s.code.length); l++) if (where[l]) where[l] = as
  }
  span(parsed.script, island ? 'both' : 'server')
  span(parsed.serverScript, 'server')
  if (!island) return where
  // What the browser keeps up to date: any node with an expression, wherever it is in the tree.
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!value || typeof value !== 'object') return
    const node = value as { type?: string; start?: number; attrs?: { kind: string; start: number }[] }
    if (node.type === 'expr' || node.type === 'if' || node.type === 'for' || node.type === 'await' || node.type === 'switch') where[lineOf(node.start!)] = 'live'
    for (const a of node.attrs ?? []) if (a.kind !== 'static') where[lineOf(a.start)] = 'live'
    for (const [key, child] of Object.entries(node)) if (key !== 'attrs' && typeof child === 'object') visit(child)
  }
  visit(parsed.nodes)
  return where
}

/** The gzipped size of `text`, in bytes. */
export async function gzipSize(text: string): Promise<number> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return (await new Response(stream).arrayBuffer()).byteLength
}
