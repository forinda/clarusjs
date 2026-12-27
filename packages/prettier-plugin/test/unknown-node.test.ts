// #1043 (the syntax tree grows additively): a node type this plugin doesn't know, from a newer clarusjs minor, is kept
// as written, with or without children, and the rest of the file is still formatted.
import { format } from 'prettier'
import { expect, test, vi } from 'vitest'

vi.mock('clarusjs/compiler', async (real) => {
  const mod = await real<typeof import('clarusjs/compiler')>()
  type Node = { type: string; children?: unknown[]; branches?: unknown }
  const rename = (nodes: Node[]): void => {
    for (const n of nodes) {
      // an @if (x) block stands for a future block; an @if (bare) one for a future node without children
      if (n.type === 'if') { const bare = JSON.stringify(n).includes('"bare"'); n.type = 'future'; if (bare) delete n.branches; else n.children = (n.branches as { children: unknown[] }[])[0]!.children; delete n.branches }
      if (n.children) rename(n.children as Node[])
    }
  }
  return { ...mod, parse: (source: string, file: string) => { const p = mod.parse(source, file); rename(p.nodes as Node[]); return p } }
})
const plugin = await import('../src/index.ts')
const fmt = (text: string) => format(text, { parser: 'tscl', plugins: [plugin] })

test('a node type the plugin does not know is kept as written; the rest is formatted', async () => {
  const src = `<section>@if (x) {<p>  kept   as   is</p>}<div   id="x"    class="y"><span>a</span></div></section>\n`
  const out = await fmt(src)
  expect(out).toContain('@if (x) {<p>  kept   as   is</p>}')
  expect(out).toContain('<div id="x" class="y">') // formatted around it
  expect(out).not.toContain('<div   id=')
})

test('one without children does not stop the formatter, and the rest is formatted', async () => {
  const out = await fmt(`<section>@if (bare) {<b>y</b>}<div   id="x"    class="y"></div></section>\n`)
  expect(out).toContain('@if (bare) {<b>y</b>}')
  expect(out).toContain('<div id="x" class="y">')
})

// #1876 review: its whole range, whatever it holds: a } in a hole of a branch it doesn't give as children, or in a
// node without children, doesn't end it early
test('its range runs past a } in a hole, in other branches and without children', async () => {
  const branches = `<section>@if (x) {<p>one</p>} @else {<p>{{ "}" }}</p>}<div   id="x"    class="y"></div></section>\n`
  const out = await fmt(branches)
  expect(out).toContain('@if (x) {<p>one</p>} @else {<p>{{ "}" }}</p>}')
  expect(out).toContain('<div id="x" class="y">')
  const bare = await fmt(`<section>@if (bare) {<p>{{ "}" }}</p>}<div   id="x"    class="y"></div></section>\n`)
  expect(bare).toContain('@if (bare) {<p>{{ "}" }}</p>}')
  expect(bare).toContain('<div id="x" class="y">')
})
