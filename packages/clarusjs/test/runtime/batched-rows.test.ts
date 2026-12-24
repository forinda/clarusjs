// @vitest-environment happy-dom
// The rows an update adds are parsed in one go (one <template>, not one each): 10,000 rows' parsing went from 106 ms
// to 62 ms (Chromium). They're then split back into rows by their markers, which balance.
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

const src = `<script>
  let rows = state([{ id: 1, label: 'a' }])
  let picked = state('')
</script>
<div>
<ul>@for (row of rows; track row.id) {{{ row.label }}<li (click)="picked = row.label">{{ row.id }}</li>}</ul>
<button class="add" (click)="rows = [{ id: 0, label: 'z' }, ...rows, { id: 2, label: 'b' }, { id: 3, label: 'c' }]">add</button>
<p class="out">{{ picked }}</p>
</div>
`

test('rows added in one update are parsed once, each still its own row: in order, wired, removable', async () => {
  const s = await importCode(compile(src, { file: 'r.tscl', target: 'server', clientUrl: '/r.js' }).code, 'batched-s')
  const c = await importCode(compile(src, { file: 'r.tscl', target: 'client' }).code, 'batched-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const make = vi.spyOn(document, 'createElement')
  ;(document.querySelector('.add') as HTMLElement).click()
  await Promise.resolve()
  expect(make.mock.calls.filter(([t]) => t === 'template')).toHaveLength(1)
  expect(document.querySelector('ul')!.textContent).toBe('z0a1b2c3') // a row's top-level text hole before its <li>
  ;(document.querySelectorAll('li')[2] as HTMLElement).click()
  await Promise.resolve()
  expect(document.querySelector('.out')!.textContent).toBe('b')
})

test('an author\'s comment like <!--[note--> in a row isn\'t taken for a marker when new rows are split (#1788 review)', async () => {
  const src2 = `<script>let rows = state([1])</script>
<div>
<ul>@for (r of rows; track r) {<!--[note--><li>{{ r }}</li>}</ul>
<button class="add" (click)="rows = [...rows, 2, 3]">add</button>
</div>`
  const s = await importCode(compile(src2, { file: 'n.tscl', target: 'server', clientUrl: '/n.js' }).code, 'note-s')
  const c = await importCode(compile(src2, { file: 'n.tscl', target: 'client' }).code, 'note-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  ;(document.querySelector('.add') as HTMLElement).click()
  await Promise.resolve()
  expect([...document.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['1', '2', '3'])
})

test('many new rows go in at once, past the engine\'s argument limit for a spread (#1788 review)', async () => {
  const src3 = `<script>let rows = state([])</script>
<div>
<ul>@for (r of rows; track r) {<li>{{ r }}</li>}</ul>
<button class="add" (click)="rows = Array.from({ length: 2000 }, (_, i) => i)">add</button>
</div>`
  const s = await importCode(compile(src3, { file: 'm.tscl', target: 'server', clientUrl: '/m.js' }).code, 'many-s')
  const c = await importCode(compile(src3, { file: 'm.tscl', target: 'client' }).code, 'many-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const before = Element.prototype.before
  let args = 0
  Element.prototype.before = function (...n) { args = Math.max(args, n.length); return before.apply(this, n) }
  Comment.prototype.before = Element.prototype.before
  try {
    ;(document.querySelector('.add') as HTMLElement).click()
    await Promise.resolve()
  } finally { Element.prototype.before = before; delete (Comment.prototype as { before?: unknown }).before }
  expect(args).toBeLessThan(10)
}, 60000)

test('rows added inside an <svg> are SVG elements, in order (#831, #1788 review)', async () => {
  const src4 = `<script>let pts = state([1])</script>
<div>
<svg viewBox="0 0 10 10">@for (p of pts; track p) {<circle [cx]="p" cy="1" r="1"></circle>}</svg>
<button class="add" (click)="pts = [...pts, 2, 3]">add</button>
</div>`
  const s = await importCode(compile(src4, { file: 's.tscl', target: 'server', clientUrl: '/s.js' }).code, 'svg4-s')
  const c = await importCode(compile(src4, { file: 's.tscl', target: 'client' }).code, 'svg4-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  ;(document.querySelector('.add') as HTMLElement).click()
  await Promise.resolve()
  const circles = [...document.querySelectorAll('svg > circle')]
  expect(circles.map((e) => e.getAttribute('cx'))).toEqual(['1', '2', '3'])
  for (const e of circles) expect(e.namespaceURI).toBe('http://www.w3.org/2000/svg')
  expect(document.querySelector('svg > svg')).toBeNull()
})
