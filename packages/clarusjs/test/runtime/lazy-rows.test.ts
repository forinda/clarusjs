// @vitest-environment happy-dom
// #1301 P9: rows the server rendered are wired only when first needed: an outer state their holes read changes (for
// row.id === selected, only the rows with the old and the new value), an event inside one, or a change to the list.
// Until then a row costs nothing at attach. Rows whose wiring the compiler can't see through are wired at once.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { forBlock } from '../../src/runtime/dom.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const list = `<script>
  let rows = state([{ id: 1, label: 'a' }, { id: 2, label: 'b' }, { id: 3, label: 'c' }])
  let selected = state(0)
  let suffix = state('')
</script>
<div>
<table><tbody>@for (row of rows; track row.id) {<tr [class.on]="row.id === selected"><td (click)="selected = row.id">{{ row.label + suffix }}</td></tr>}</tbody></table>
<button class="s" (click)="suffix = '!'">s</button>
<button class="add" (click)="rows = [...rows, { id: 4, label: 'd' }]">add</button>
</div>
`
let wired: unknown[] = []
;(globalThis as any).__spyFor = (ctx: any, i: number, l: any, k: any, row: any, e: any, t: any) =>
  forBlock(ctx, i, l, k, { ...row, wire: (c: any, item: any, ...rest: any[]) => { wired.push(item.get().id); return row.wire(c, item, ...rest) } }, e, t)

async function mount(src: string, name: string) {
  wired = []
  const s = await importCode(compile(src, { file: 'l.tscl', target: 'server', clientUrl: '/l.js' }).code, name + '-s')
  const code = compile(src, { file: 'l.tscl', target: 'client' }).code
  const c = await importCode(code.replace('__cl_for(__cl_root', 'globalThis.__spyFor(__cl_root'), name + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  return code
}
const cells = () => [...document.querySelectorAll('td')].map((td) => (td.parentElement!.classList.contains('on') ? '*' : '') + td.textContent)
const tick = () => new Promise((r) => setTimeout(r, 0))

test('no server row is wired at attach; a click wires its own row and runs its handler', async () => {
  const code = await mount(list, 'lazy-click')
  expect(code).toContain('lazy: {')
  expect(wired).toEqual([])
  ;(document.querySelectorAll('td')[1] as HTMLElement).click()
  await tick()
  // the clicked row, and (selected 0 → 2) the rows with the old and the new value: only row 2
  expect(wired).toEqual([2])
  expect(cells()).toEqual(['a', '*b', 'c'])
  ;(document.querySelectorAll('td')[2] as HTMLElement).click()
  await tick()
  expect(wired).toEqual([2, 3])
  expect(cells()).toEqual(['a', 'b', '*c'])
})

test('an outer state a hole reads wires the rows waiting; so does a change to the list', async () => {
  await mount(list, 'lazy-deps')
  expect(wired).toEqual([])
  ;(document.querySelector('.s') as HTMLElement).click()
  await tick()
  expect(wired.sort()).toEqual([1, 2, 3])
  expect(cells()).toEqual(['a!', 'b!', 'c!'])
  wired = []
  await mount(list, 'lazy-list')
  expect(wired).toEqual([])
  ;(document.querySelector('.add') as HTMLElement).click()
  await tick()
  expect(wired.sort()).toEqual([1, 2, 3, 4])
  expect(cells()).toEqual(['a', 'b', 'c', 'd'])
})

test('a row whose holes call a function of the script is wired at once (its reads aren\'t known)', async () => {
  const src = list.replace('{{ row.label + suffix }}', '{{ show(row) }}').replace("let suffix = state('')", "let suffix = state('')\n  function show(r) { return r.label + suffix }")
  const code = await mount(src, 'eager')
  expect(code).not.toContain('lazy: {')
  expect(wired.sort()).toEqual([1, 2, 3])
})

test('rows wait only when they\'re surely the server\'s: without track there\'s no key on their markers, so they\'re wired at once', async () => {
  await mount(list.replace('; track row.id', ''), 'lazy-untracked')
  expect(wired.sort()).toEqual([1, 2, 3])
})

test('a click in a row already wired wires nothing more (not the row before it)', async () => {
  await mount(list, 'lazy-again')
  const third = () => document.querySelectorAll('td')[2] as HTMLElement
  third().click()
  await tick()
  third().click()
  await tick()
  expect(wired).toEqual([3])
})

test('a row with an attribute the browser also changes ([checked], [value], [open]…) is wired at once: waking at the event would write the old value back', async () => {
  const src = list.replace('<tr [class.on]="row.id === selected">', '<tr><input type="checkbox" [checked]="row.id === selected" (change)="selected = row.id" />')
  const code = await mount(src, 'eager-checked')
  expect(code).not.toContain('lazy: {')
  expect(wired.sort()).toEqual([1, 2, 3])
})
