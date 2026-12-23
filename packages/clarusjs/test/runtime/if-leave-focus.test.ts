// @vitest-environment happy-dom
// #909 item 5: when an @if branch holding focus goes (a panel's Close button, a step's Next), focus moves to the next
// focusable element after the block, the new branch's first, instead of dropping to <body> (or, with @transition,
// staying on a leaving, inert node).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const plain = `<script>
  let open = state(true)
</script>
<div><button class="before">before</button>
@if (open) {<p><button class="close" (click)="open = false">Close</button></p>} @else {<p><button class="reopen" (click)="open = true">Open</button></p>}
<button class="after">after</button></div>`

const bare = `<script>
  let open = state(true)
</script>
<div>@if (open) {<button class="close" (click)="open = false">Close</button>}<a class="next" href="#n">next</a></div>`

const moved = `<script>
  let open = state(true)
</script>
<div>@transition ('fade', { mode: 'out-in' }) { @if (open) {<button class="close" (click)="open = false">Close</button>} }<input class="next"></div>`

// happy-dom has no Web Animations: none running, so a leave ends at once
;(document as unknown as { getAnimations: () => unknown[] }).getAnimations ??= () => []
;(Element.prototype as unknown as { getAnimations: () => unknown[] }).getAnimations ??= () => []
afterEach(() => { document.body.innerHTML = '' })

async function mount(source: string, id: string) {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, id + '-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
}
const click = async (sel: string) => {
  const el = document.querySelector(sel) as HTMLElement
  el.focus()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise((r) => setTimeout(r)) // focus moves once the event is handled
}

test('the focused button\'s branch goes: focus moves to the first focusable of the branch that replaces it', async () => {
  await mount(plain, 'lf1')
  await click('.close')
  expect(document.activeElement?.className).toBe('reopen')
  await click('.reopen')
  expect(document.activeElement?.className).toBe('close')
})

test('no branch comes instead: focus moves to the next focusable after the block', async () => {
  await mount(bare, 'lf2')
  await click('.close')
  expect(document.querySelector('.close')).toBe(null)
  expect(document.activeElement?.className).toBe('next')
})

test('focus elsewhere stays where it is', async () => {
  await mount(plain, 'lf3')
  const after = document.querySelector('.after') as HTMLElement
  after.focus()
  ;(document.querySelector('.close') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise((r) => setTimeout(r))
  expect(document.activeElement).toBe(after)
})

test('a focus the app sets before then wins (a handler focusing a field after tick())', async () => {
  await mount(plain, 'lf5')
  const before = document.querySelector('.before') as HTMLElement
  const close = document.querySelector('.close') as HTMLElement
  close.focus()
  close.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  before.focus()
  await new Promise((r) => setTimeout(r))
  expect(document.activeElement).toBe(before)
})

test('@transition: focus moves to what follows the block, never into a leaving copy', async () => {
  await mount(moved, 'lf4')
  await click('.close')
  expect(document.activeElement?.className).toBe('next')
})
