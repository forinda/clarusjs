// @vitest-environment happy-dom
// A click on one row's button runs that row's handler once, and no other row's: a handler that removes its row
// detaches the clicked element, and a detached element must not be matched against other rows (#908).
import { afterEach, expect, onTestFinished, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const source = `<script>
  let rows = state(Array.from({ length: 200 }, (_, i) => ({ id: i })))
  function remove(id) { globalThis.__removed.push(id); rows = rows.filter((r) => r.id !== id) }
</script>
<ul>
  @for (row of rows; track row.id) {
    <li><button (click)="remove(row.id)">x</button></li>
  }
</ul>
`

// For disconnected nodes the spec leaves PRECEDING or FOLLOWING to the implementation (Chromium's answer varies by
// row). Answer the worst allowed way: a detached node looks inside every row (after its start, before its end).
function worstCaseDetached() {
  let o: object | null = document.createComment('')
  while (o && !Object.getOwnPropertyDescriptor(o, 'compareDocumentPosition')) o = Object.getPrototypeOf(o)
  const d = Object.getOwnPropertyDescriptor(o!, 'compareDocumentPosition')!
  Object.defineProperty(o!, 'compareDocumentPosition', { ...d, value(this: Node, other: Node) {
    const r = d.value.call(this, other) as number
    if (!(r & 1)) return r
    return 1 | 32 | (this.nodeType === 8 && (this as Comment).data.startsWith('[') ? 4 : 2)
  } })
  return () => Object.defineProperty(o!, 'compareDocumentPosition', d)
}

const click = (i: number) => document.querySelectorAll('button')[i]!.dispatchEvent(new Event('click', { bubbles: true }))

test('removing one row of 200 runs one handler, for that row only', async () => {
  const g = globalThis as { __removed?: number[] }
  g.__removed = []
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'rows-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'rows-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const undo = worstCaseDetached()
  onTestFinished(() => { undo() })
  click(4) // id 4
  expect(g.__removed).toEqual([4])
  expect(document.querySelectorAll('li')).toHaveLength(199)
  click(114) // now id 115
  click(0) // id 0
  expect(g.__removed).toEqual([4, 115, 0])
  expect(document.querySelectorAll('li')).toHaveLength(197)
})
