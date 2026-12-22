// #1765: a default import of a .tscl file in <script> registers the component, as @import does.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { lint } from '../../src/compiler/lint.ts'
import { parse } from '../../src/compiler/parse.ts'

const out = (src: string, target: 'server' | 'client') => compile(src, { file: 'src/x.tscl', target }).code
const ts = `<script lang="ts">\nimport Card from './card.tscl'\nconst props = defProps<{ title: string }>()\n</script>\n<div><Card [title]="props.title" /></div>\n`
const viaImport = `@import Card from './card.tscl'\n<script lang="ts">\n\nconst props = defProps<{ title: string }>()\n</script>\n<div><Card [title]="props.title" /></div>\n`

test('<script lang="ts">: the tag renders the component, as with @import; the script that only declares ships nothing', () => {
  const server = out(ts, 'server')
  expect(server).toContain("import { render as __cl_render_Card } from './card.tscl'")
  expect(server).toContain('__cl_render_Card({ title: props.title }')
  expect(server).not.toContain('<Card')
  expect(server).not.toContain("import Card from './card.tscl'")
  expect(out(ts, 'client')).toBe('export {}\n')
  expect(server).toBe(out(viaImport, 'server'))
})

test('a JavaScript <script>, an aliased path and the kebab spelling', () => {
  const src = `<script>\nimport UiCard from '~/components/ui-card.tscl'\n</script>\n<div><ui-card>Hi</ui-card></div>\n`
  expect(out(src, 'server')).toContain("import { render as __cl_render_UiCard } from '~/components/ui-card.tscl'")
  expect(out(src, 'client')).toBe('export {}\n')
  expect(parse(src, 'x.tscl').imports).toMatchObject([{ name: 'UiCard', from: '~/components/ui-card.tscl' }])
})

test('in an island the child is re-rendered like an @imported one; other imports stay', () => {
  const src = `<script>\nimport Card from './card.tscl'\nimport { state } from 'clarusjs/runtime'\nconst n = state(0)\n</script>\n<div><button (click)="n.set(n() + 1)">+</button>@if (n() > 0) {<Card />}</div>\n`
  const via = `@import Card from './card.tscl'\n<script>\n\nimport { state } from 'clarusjs/runtime'\nconst n = state(0)\n</script>\n<div><button (click)="n.set(n() + 1)">+</button>@if (n() > 0) {<Card />}</div>\n`
  expect(out(src, 'client')).toBe(out(via, 'client'))
  expect(out(src, 'client')).not.toContain("import Card from './card.tscl'")
})

test('only a default import of a .tscl file: named, namespace and ?raw imports stay script imports', () => {
  const src = `<script>\nimport { x } from './a.tscl'\nimport * as ns from './b.tscl'\nimport raw from './c.tscl?raw'\n</script>\n<p>{{ raw }}</p>\n`
  expect(parse(src, 'x.tscl').imports).toEqual([])
})

test('the same name by @import and the script, or twice: a located error', () => {
  const both = `@import Card from './card.tscl'\n<script>\nimport Card from './card.tscl'\n</script>\n<Card />\n`
  expect(() => parse(both, 'x.tscl')).toThrow(ClarusError)
  expect(() => parse(both, 'x.tscl')).toThrow(/^x\.tscl:3:1 Card is imported twice/)
  expect(() => parse(`@import Card from './a.tscl'\n@import Card from './b.tscl'\n<Card />\n`, 'x.tscl')).toThrow(/^x\.tscl:2:1 Card is imported twice/)
})

test('lint agrees: an unused script import is reported, a used one is not', () => {
  const unused = lint(`<script>\nimport Card from './card.tscl'\n</script>\n<p>hi</p>\n`, 'x.tscl').filter((m) => m.rule === 'unused-import')
  expect(unused).toMatchObject([{ line: 2 }])
  expect(lint(ts, 'x.tscl').filter((m) => m.rule === 'unused-import')).toEqual([])
})
