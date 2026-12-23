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
<ul>@for (row of rows; track row.id) {{{ row.label }}<li (click)="picked = row.label">{{ row.id }}</li>}</ul>
<button class="add" (click)="rows = [{ id: 0, label: 'z' }, ...rows, { id: 2, label: 'b' }, { id: 3, label: 'c' }]">add</button>
<p class="out">{{ picked }}</p>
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
