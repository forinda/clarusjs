// @vitest-environment happy-dom
// #908: creating @for rows was O(rows²): each inserted row cleared the slot-range cache, so every row's owner() lookup
// walked back over all the rows before it, and every row re-scanned the list for islands.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `<script>
  let items = state([])
  function fill(n) { items = Array.from({ length: n }, (_, i) => ({ id: i, name: 'r' + i })) }
</script>
<div>
<button class="fill" (click)="fill(Number($event.target.dataset.n))">fill</button>
<table><tbody>@for (item of items; track item.id) {<tr [data-id]="item.id"><td>{{ item.name }}</td><td><b (click)="items = items.filter((x) => x !== item)">x</b></td></tr>}</tbody></table>
</div>`

async function mount() {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'perf-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'perf-c')
  document.body.innerHTML = s.render({})
  const island = document.querySelector('cl-island')!
  c.attach(island, {})
  return island
}
const g = globalThis as { __clAttach?: (root: ParentNode) => void }
afterEach(() => { delete g.__clAttach })

/** Sibling steps (previousSibling reads) while `n` rows are created. */
async function visits(n: number): Promise<number> {
  const island = await mount()
  const button = island.querySelector('.fill') as HTMLElement
  button.dataset.n = String(n)
  const desc = Object.getOwnPropertyDescriptor(Node.prototype, 'previousSibling')!
  let count = 0
  Object.defineProperty(Node.prototype, 'previousSibling', { configurable: true, get() { count++; return desc.get!.call(this) } })
  try { button.click() } finally { Object.defineProperty(Node.prototype, 'previousSibling', desc) }
  expect(island.querySelectorAll('tr')).toHaveLength(n)
  return count
}

test('creating rows takes work in proportion to the rows, not their square', async () => {
  const small = await visits(200)
  const large = await visits(400)
  expect(large / small).toBeLessThan(3) // linear: about 2; quadratic: about 4
})

test('new rows are scanned for islands once per update, and not at all when none has one', async () => {
  let calls = 0
  g.__clAttach = () => { calls++ }
  const island = await mount()
  const button = island.querySelector('.fill') as HTMLElement
  button.dataset.n = '50'
  button.click()
  expect(island.querySelectorAll('tr')).toHaveLength(50)
  expect(calls).toBe(0)
})

test('review: removing rows still lets the loader release islands that left, even when the new rows have none', async () => {
  let calls = 0
  g.__clAttach = () => { calls++ }
  const island = await mount()
  const button = island.querySelector('.fill') as HTMLElement
  button.dataset.n = '3'
  button.click()
  calls = 0
  island.querySelector('tr b')!.dispatchEvent(new Event('click', { bubbles: true })) // removes a row
  expect(island.querySelectorAll('tr')).toHaveLength(2)
  expect(calls).toBe(1)
})
