// #1263: row templates. A <slot> directly in an island's @for row takes data and is filled per row; anywhere else in
// an island's blocks it stays an error. A fill's browser module reads only what its slot passes.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const island = (row: string) => `<script>\n  let items = state([1, 2])\n</script>\n<ul>\n  @for (item of items; track item) {\n    ${row}\n  }\n</ul>\n`
const err = (src: string, file = 'pick-list.tscl') => { try { compile(src, { file, target: 'client' }); return '' } catch (e) { return String((e as Error).message) } }

test('#1263: a slot in a row takes the row as data; without data, or inside an @if in the row, it is an error', () => {
  expect(err(island('<li><slot name="option" [option]="item" /></li>'))).toBe('')
  expect(err(island('<li><slot name="option" /></li>'))).toContain('pick-list.tscl:6:9 a slot in an island\'s @for is a row template: pass it the row, <slot name="option" [item]="…">')
  expect(err(island('@if (item > 1) {\n      <li><slot name="option" [option]="item" /></li>\n    }'))).toContain('in an island, <slot /> goes outside @if')
  // outside a @for it still passes no data
  expect(err('<script>\n  let n = state(1)\n</script>\n<p><slot name="x" [n]="n" /></p>\n')).toContain('a slot outside a @for passes no data')
})

test('#1263: a fill\'s browser module reads what its slot passes, and the components it renders; not the page\'s names', () => {
  const page = (body: string, script = "<script server>\n  const label = 'Pick'\n</script>\n") => `@import pick-list from './pick-list.tscl'\n@import nice-badge from './nice-badge.tscl'\n${script}<pick-list>\n  @slot('option', { option }) {${body}}\n</pick-list>\n`
  const fill = (src: string) => compile(src, { file: 'page.tscl', target: 'server', renderImports: true, fill: 0 }).code
  const code = fill(page('<nice-badge [n]="option" /> {{ option * 2 }}'))
  expect(code).toContain("from './nice-badge.tscl?render'")
  expect(code).not.toContain('pick-list')
  expect(code).not.toContain("'Pick'")
  expect(code).toContain('export { __cl_render as render }')
  let message = ''
  try { fill(page('{{ label }} {{ option }}')) } catch (e) { message = (e as Error).message }
  expect(message).toBe("page.tscl:7:3 this fill renders rows in the browser (an island's row template), where the page's 'label' doesn't exist: pass it through the slot, <slot name=\"option\" [label]=\"…\">, or render it outside the fill")
})
