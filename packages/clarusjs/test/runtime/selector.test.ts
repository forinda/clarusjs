// @vitest-environment happy-dom
// #1301 P6: a row expression `row.KEY === S` (S an island signal) compiles to is(S, row.KEY): one map from key to a
// boolean for each S, so changing S re-runs the two rows whose answer changed, not every row (Solid's createSelector).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { is } from '../../src/runtime/dom.ts'
import { effect, state } from '../../src/runtime/signals.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

test('is(S, key): only the readers of the old and the new key re-run when S changes', () => {
  const sel = state(1)
  const runs: number[] = []
  for (const k of [1, 2, 3]) effect(() => { is(sel, k); runs.push(k) })
  runs.length = 0
  sel.set(3)
  expect(runs.sort()).toEqual([1, 3])
  runs.length = 0
  sel.set(3)
  expect(runs).toEqual([])
  expect([1, 2, 3].map((k) => is(sel, k))).toEqual([false, false, true])
})

const list = `<script>
  let rows = state([{ id: 1, label: 'a' }, { id: 2, label: 'b' }, { id: 3, label: 'c' }])
  let selected = state(0)
</script>
<table><tbody>@for (row of rows; track row.id) {<tr [class.on]="row.id === selected" [data-off]="selected !== row.id ? '' : false"><td (click)="selected = row.id">{{ row.label }}</td></tr>}</tbody></table>
`

test('compiled: a click selects its row, the old one is cleared, and the rows the server rendered take part', async () => {
  const s = await importCode(compile(list, { file: 'l.tscl', target: 'server', clientUrl: '/l.js' }).code, 'sel-s')
  const code = compile(list, { file: 'l.tscl', target: 'client' }).code
  expect(code).toContain('__cl_is(selected, row.get().id)')
  expect(code).toContain('!__cl_is(selected, row.get().id)')
  const c = await importCode(code, 'sel-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const rows = () => [...document.querySelectorAll('tr')].map((tr) => (tr.classList.contains('on') ? 'on' : '') + (tr.hasAttribute('data-off') ? 'off' : ''))
  expect(rows()).toEqual(['off', 'off', 'off'])
  ;(document.querySelectorAll('td')[1] as HTMLElement).click()
  await Promise.resolve()
  expect(rows()).toEqual(['off', 'on', 'off'])
  ;(document.querySelectorAll('td')[2] as HTMLElement).click()
  await Promise.resolve()
  expect(rows()).toEqual(['off', 'off', 'on'])
})

test('only where === is the whole comparison: a sum, a call or a row-local right side stay as they are', () => {
  const at = (expr: string) => compile(`<script>\n  let rows = state([{ id: 1, n: 2 }])\n  let selected = state(0)\n</script>\n<ul>@for (row of rows; track row.id) {<li [data-x]="${expr}">x</li>}</ul>\n`, { file: 'l.tscl', target: 'client' }).code
  expect(at('row.id + 1 === selected')).not.toContain('__cl_is')
  expect(at('row.id === selected + 1')).not.toContain('__cl_is')
  expect(at('row.id === row.n')).not.toContain('__cl_is')
  expect(at("row.id === selected ? 'y' : 'n'")).toContain('__cl_is(selected, row.get().id)')
  expect(at('ok(row.id === selected)')).toContain('__cl_is(selected, row.get().id)')
})
