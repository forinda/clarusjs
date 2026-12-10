// @vitest-environment happy-dom
// #1301 P5 (#908 hotspot 5): attaching walks an island's markers once per context. Each holes(), block(), forBlock()
// and region() call walked the whole island again, and every marker went through a regex.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const source = `<script>
  let title = state('list')
  let open = state(true)
  let items = state(Array.from({ length: 1000 }, (_, i) => ({ id: i, name: 'r' + i })))
</script>
<h1>{{ title }}</h1>
<button type="button" (click)="open = !open">{{ open ? 'close' : 'open' }}</button>
@if (open) { <p>{{ items.length }} rows</p> }
<ul>@for (item of items; track item.id) {<li>{{ item.name }}</li>}</ul>
<footer>@for (n of [1, 2]; track n) {<i>{{ n }}</i>}</footer>`

test('attaching an island steps over each of its nodes a few times, not once per hole, block and list', async () => {
  const s = await importCode(compile(source, { file: 'scan.tscl', target: 'server', clientUrl: '/scan.tscl' }).code, 'scan-s')
  const c = await importCode(compile(source, { file: 'scan.tscl', target: 'client' }).code, 'scan-c')
  document.body.innerHTML = s.render({})
  const nodes = document.querySelectorAll('cl-island *').length
  const desc = Object.getOwnPropertyDescriptor(Node.prototype, 'nextSibling')!
  let steps = 0
  Object.defineProperty(Node.prototype, 'nextSibling', { configurable: true, get() { steps++; return desc.get!.call(this) } })
  try { await attachAll(document, async () => c) } finally { Object.defineProperty(Node.prototype, 'nextSibling', desc) }
  expect(document.querySelectorAll('li')).toHaveLength(1000)
  expect(steps / nodes).toBeLessThan(16) // 37 before: a walk of the island per call; 13 with one per context
})

test('only the markers the compiler writes count: other comments in the page are left alone', async () => {
  const src = `<script>let n = state(1)</script><p><!--[1]--><!--[b1--><!--[f--><!--[x2-->{{ n }}<!--]--></p><button type="button" (click)="n++">+</button>`
  const s = await importCode(compile(src, { file: 'odd.tscl', target: 'server', clientUrl: '/odd.tscl' }).code, 'odd-s')
  const c = await importCode(compile(src, { file: 'odd.tscl', target: 'client' }).code, 'odd-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  ;(document.querySelector('button') as HTMLElement).click()
  expect(document.querySelector('p')!.textContent).toBe('2')
})
