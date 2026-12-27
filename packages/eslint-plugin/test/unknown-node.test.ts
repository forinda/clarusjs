// #1043 (the syntax tree grows additively): a node type this plugin doesn't know, from a newer clarusjs minor, still
// counts what it reads: a script name used only there is no unused variable.
import { Linter } from 'eslint'
import { expect, test, vi } from 'vitest'

vi.mock('clarusjs/compiler', async (real) => {
  const mod = await real<typeof import('clarusjs/compiler')>()
  type Node = { type: string; children?: Node[]; branches?: { cond: string | null; children: Node[] }[] }
  // an @if stands for a future node type: its condition in a field of its own, its content as children
  const rename = (nodes: Node[]): void => {
    for (const n of nodes) {
      if (n.type === 'if') { const [b] = n.branches!; Object.assign(n, { type: 'future', on: b!.cond, children: b!.children }); delete n.branches }
      if (n.children) rename(n.children)
    }
  }
  return { ...mod, parse: (source: string, file: string) => { const p = mod.parse(source, file); rename(p.nodes as Node[]); return p } }
})
const { default: clarusjs } = await import('../src/index.ts')

test('a script name read only in a node type the plugin does not know is used', () => {
  const code = `<script lang="ts">\n  const shown = true\n  const label = 'a'\n</script>\n<section>@if (shown) {<p>{{ label }}</p>}</section>\n`
  const messages = new Linter().verify(code, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], rules: { 'no-unused-vars': 'error' } }], 'src/components/x.tscl')
  expect(messages).toEqual([])
})
