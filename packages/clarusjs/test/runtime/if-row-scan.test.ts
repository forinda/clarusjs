// @vitest-environment happy-dom
// #843 P1: an @if branch (an @if per row, the natural way to filter) looks for islands to attach only when its HTML
// has one. Each scan covers the branch's whole parent (a <tbody> of every row), so a filter coming back over N rows
// was N scans of N rows: a minute at 10k rows.
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

test('clearing a filter over 200 rows (@if per row) scans for islands no time at all when the rows have none', async () => {
  const src = `<script>
  let q = state('x')
  const rows = Array.from({ length: 200 }, (_, i) => 'row ' + i)
</script>
<button (click)="q = q ? '' : 'x'">toggle</button>
<table><tbody>
@for (r of rows; track r) {
  @if (!q || r.endsWith('0')) {<tr><td>{{ r }}</td></tr>}
}
</tbody></table>`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'ifscan-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ifscan-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const g = globalThis as { __clAttach?: (root: ParentNode) => unknown }
  const attach = vi.fn(g.__clAttach)
  g.__clAttach = attach
  expect(document.querySelectorAll('tr')).toHaveLength(20)
  document.querySelector('button')!.click() // the filter clears: 180 rows come back
  await Promise.resolve()
  expect(document.querySelectorAll('tr')).toHaveLength(200)
  expect(attach).toHaveBeenCalledTimes(0)
})

// #1346 review: the scan is also how the loader releases islands taken out of the page (attachAll disposes the
// disconnected ones). A branch whose island leaves, for an island-free branch or for none, still calls it.
const kid = `<script>
  let n = state(0)
</script>
<button class="kid" (click)="n++">{{ n }}</button>`
for (const [name, other] of [['an island-free @else', ' @else {<p class="none">none</p>}'], ['no @else', '']] as const) {
  test(`an @if branch whose island leaves for ${name} lets the loader release it`, async () => {
    const page = `<script>
  let on = state(true)
</script>
<button class="flip" (click)="on = !on">flip</button>
<div>@if (on) {<x-kid />}${other}</div>`
    const components = { 'x-kid': './kid.tscl' }
    const deps = { './kid.tscl': compile(kid, { file: 'kid.tscl', target: 'server', clientUrl: '/kid.js' }).code, './kid.tscl?render': compile(kid, { file: 'kid.tscl', target: 'server', clientUrl: '/kid.js' }).code }
    const key = name.replace(/\W/g, '')
    const s = await importCode(compile(page, { file: 'p.tscl', target: 'server', clientUrl: '/p.js', components }).code, `ifgone-s-${key}`, deps)
    const c = await importCode(compile(page, { file: 'p.tscl', target: 'client', components }).code, `ifgone-c-${key}`, deps)
    const k = await importCode(compile(kid, { file: 'kid.tscl', target: 'client' }).code, `ifgone-k-${key}`)
    document.body.innerHTML = s.render({})
    await attachAll(document, async (url) => (url === '/kid.js' ? k : c))
    expect(document.querySelector('cl-island[c="kid"]')?.hasAttribute('data-cl-ready')).toBe(true)
    const g = globalThis as { __clAttach?: (root: ParentNode) => unknown }
    const attach = vi.fn(g.__clAttach)
    g.__clAttach = attach
    ;(document.querySelector('.flip') as HTMLElement).click()
    await Promise.resolve()
    expect(document.querySelector('.kid')).toBeNull()
    expect(attach).toHaveBeenCalledTimes(1)
  })
}
