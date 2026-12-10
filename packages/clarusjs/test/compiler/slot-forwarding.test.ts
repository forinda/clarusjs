// #862 (1): a wrapper that forwards a slot (`@slot('x') { <slot name="x" /> }`) passes the outer fill through. Unfilled,
// the inner component's fallback shows (not the wrapper's whitespace); scoped data passes through; a fallback on the
// forwarding <slot> becomes the fill.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode, unscoped } from '../helpers.ts'

const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: '/x.js', scope: file.replace(/\W/g, '') }).code

const DIALOG = `<dialog>
  <h2 class="title"><slot name="title">Default title</slot></h2>
  <div><slot /></div>
  <footer><slot name="footer">OK (default)</slot></footer>
</dialog>
`
const WRAPPER = `@import innerDialog from './dialog.tscl'
<innerDialog>
  @slot('title') {
    <slot name="title" />
  }
  @slot('footer') { <slot name="footer">Close</slot> }
  <slot />
</innerDialog>
`
const renderDialog = async (page: string) => {
  const deps = { './dialog.tscl': server(DIALOG, 'dialog.tscl'), './wrapper.tscl': server(WRAPPER, 'wrapper.tscl') }
  const { render } = await importCode(server(page, 'page.tscl'), 'fwd', deps)
  return unscoped(await render({})).replace(/\s+/g, ' ')
}

test('an unfilled forwarded slot shows the inner fallback; a fallback on the forwarding <slot> becomes the fill', async () => {
  const html = await renderDialog(`@import wrapper from './wrapper.tscl'\n<wrapper>Body</wrapper>\n`)
  expect(html).toContain('<h2 class="title">Default title</h2>')
  expect(html).toContain('<footer>Close</footer>')
})

test('a filled forwarded slot renders the outer fill', async () => {
  const html = await renderDialog(`@import wrapper from './wrapper.tscl'\n<wrapper>@slot('title') {Hi}@slot('footer') {<b>Done</b>}Body</wrapper>\n`)
  expect(html).toContain('<h2 class="title">Hi</h2>') // the outer fill itself: the wrapper's whitespace is formatting
  expect(html).toContain('<footer><b>Done</b></footer>')
  expect(html).toContain('<div>Body</div>')
})

test('forwarding the default slot: unfilled, the inner default content shows', async () => {
  const child = server('<p><slot>inner default</slot></p>\n', 'child.tscl')
  const mid = server("@import child from './child.tscl'\n<child>\n  <slot />\n</child>\n", 'mid.tscl')
  const deps = { './child.tscl': child, './mid.tscl': mid }
  expect(unscoped(await (await importCode(server("@import mid from './mid.tscl'\n<mid />\n", 'page.tscl'), 'def', deps)).render({}))).toBe('<p>inner default</p>')
  expect(unscoped(await (await importCode(server("@import mid from './mid.tscl'\n<mid>given</mid>\n", 'page.tscl'), 'def2', deps)).render({}))).toBe('<p>given</p>')
})

const TABLE = `@input rows: { id: number; name: string }[]
<table>@for (r of rows; track r.id) {<tr><td><slot name="cell" [row]="r">{{ r.name }}</slot></td></tr>}</table>
`
const LIST = `@import dataTable from './table.tscl'
@input rows: { id: number; name: string }[]
<dataTable [rows]="rows">
  @slot('cell', { row }) {
    <slot name="cell" [row]="row" />
  }
</dataTable>
`
const renderList = async (page: string) => {
  const deps = { './table.tscl': server(TABLE, 'table.tscl'), './list.tscl': server(LIST, 'list.tscl') }
  const { render } = await importCode(server(page, 'page.tscl'), 'fwdlist', deps)
  return unscoped(await render({}))
}
const ROWS = "[{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }]"

test('scoped forwarding, unfilled: the table\'s fallback renders each cell', async () => {
  expect(await renderList(`@import list from './list.tscl'\n<list [rows]="${ROWS}" />\n`)).toBe('<table><tr><td>Ada</td></tr><tr><td>Grace</td></tr></table>')
})

test('scoped forwarding, filled: the data passes through to the outer fill', async () => {
  const html = await renderList(`@import list from './list.tscl'\n<list [rows]="${ROWS}">@slot('cell', { row }) {<b>{{ row.id }}</b>}</list>\n`)
  expect(html.replace(/\s+/g, '')).toBe('<table><tr><td><b>1</b></td></tr><tr><td><b>2</b></td></tr></table>')
})

test('a blank fill that forwards nothing still counts as filled (only forwarding passes through)', async () => {
  const child = server('<p><slot name="x">fallback</slot></p>\n', 'child.tscl')
  const { render } = await importCode(server("@import child from './child.tscl'\n<child>@slot('x') { }</child>\n", 'page.tscl'), 'blank', { './child.tscl': child })
  expect(unscoped(await render({}))).toBe('<p> </p>')
})

test('content beside the forwarding <slot> keeps the fill as written', async () => {
  const child = server('<p><slot name="x">fallback</slot></p>\n', 'child.tscl')
  const mid = server("@import child from './child.tscl'\n<child>@slot('x') {<i>a</i><slot name=\"x\" />}</child>\n", 'mid.tscl')
  const { render } = await importCode(server("@import mid from './mid.tscl'\n<mid />\n", 'page.tscl'), 'beside', { './child.tscl': child, './mid.tscl': mid })
  expect(unscoped(await render({}))).toBe('<p><i>a</i></p>')
})
