// @vitest-environment happy-dom
// #844 item 1: a @for that moves the row holding focus (a keyboard "move up" in a sortable list) keeps focus there:
// moveBefore where the browser has it, else focus put back after the move (happy-dom has no moveBefore).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `<script>
  let items = state(['a', 'b', 'c'])
  function up(i) { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; items = n }
</script>
<ul>@for (it of items; track it) {<li><input [class]="'f-' + it" value="x"><button [class]="'up-' + it" (click)="up($index)">up</button></li>}</ul>`

afterEach(() => { document.body.innerHTML = '' })

test('the focused field in a row moved up keeps focus and its selection', async () => {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'mf-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'mf-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  const field = document.querySelector('.f-c') as HTMLInputElement
  field.value = 'hello'
  field.focus()
  field.setSelectionRange(1, 3)
  ;(document.querySelector('.up-c') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  ;(document.querySelector('.up-c') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect([...document.querySelectorAll('input')].map((e) => e.className)).toEqual(['f-c', 'f-a', 'f-b'])
  expect(document.activeElement).toBe(field)
  expect([field.selectionStart, field.selectionEnd]).toEqual([1, 3])
})

test('where the browser has moveBefore, rows move with it (it keeps focus without a blur; checked in Chromium)', async () => {
  const proto = Element.prototype as unknown as { moveBefore?: (this: Element, n: Node, ref: Node | null) => void }
  const moved: Node[] = []
  proto.moveBefore = function (this: Element, n: Node, ref: Node | null) { moved.push(n); this.insertBefore(n, ref) }
  try {
    const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'mb-s')
    const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'mb-c')
    document.body.innerHTML = s.render({})
    c.attach(document.querySelector('cl-island')!, {})
    ;(document.querySelector('.up-b') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect([...document.querySelectorAll('input')].map((e) => e.className)).toEqual(['f-b', 'f-a', 'f-c'])
    expect(moved.some((n) => (n as Element).localName === 'li')).toBe(true)
  } finally {
    delete proto.moveBefore
  }
})
