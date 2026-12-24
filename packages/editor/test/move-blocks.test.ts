// @vitest-environment happy-dom
// #1187: moveBlocks(): top-level blocks moved by command and key (one undo step each, the caret staying in the moved
// block), and the optional handle: labelled, reachable, a drag of its block through ProseMirror's own drag and drop.
import { afterEach, expect, test } from 'vitest'
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { createEditor } from './editors.ts'
import type { Editor } from '../src/core/editor.ts'
import { base } from '../src/extensions/base.ts'
import { history } from '../src/extensions/history.ts'
import { moveBlocks } from '../src/extensions/move-blocks.ts'

afterEach(() => { document.body.innerHTML = '' })
const make = (options: Parameters<typeof moveBlocks>[0] = {}) => {
  const box = document.createElement('div')
  document.body.append(box)
  const ed = createEditor({ element: box, extensions: [base, moveBlocks(options), history], format: 'html', value: '<p>one</p><p>two</p><p>three</p>' })
  return { box, ed }
}
const caretIn = (ed: Editor, text: string, offset = 1) => {
  let at = -1
  ed.view.state.doc.descendants((n, p) => { if (at < 0 && n.isText && n.text === text) at = p + offset })
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, at)))
}
const key = (ed: Editor, k: string) => ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: k, altKey: true, shiftKey: true, bubbles: true, cancelable: true }))

test('commands and Alt+Shift+arrows move the block with the caret; the caret moves with it; each is one undo step', () => {
  const { ed } = make()
  caretIn(ed, 'two', 2)
  expect(ed.run('moveBlockUp')).toBe(true)
  expect(ed.value.get()).toBe('<p>two</p><p>one</p><p>three</p>')
  expect(ed.view.state.selection.$from.parent.textContent).toBe('two')
  expect(ed.view.state.selection.$from.parentOffset).toBe(2)
  expect(ed.run('moveBlockUp')).toBe(false) // already first
  key(ed, 'ArrowDown')
  key(ed, 'ArrowDown')
  expect(ed.value.get()).toBe('<p>one</p><p>three</p><p>two</p>')
  expect(ed.can('moveBlockDown')).toBe(false) // last
  ed.run('undo')
  expect(ed.value.get()).toBe('<p>one</p><p>two</p><p>three</p>')
})

test('without handle: no handle; with it, a labelled button beside the block under the pointer, or the caret\'s block on focus', () => {
  expect(make().box.querySelector('[data-part="block-handle"]')).toBeNull()
  const handled: number[] = []
  const { box, ed } = make({ handle: true, onHandle: (pos) => handled.push(pos) })
  const handle = box.querySelector<HTMLButtonElement>('[data-part="block-handle"]')!
  expect(handle.getAttribute('aria-label')).toBe('Move block')
  expect(handle.tabIndex).toBe(0)
  const third = ed.view.dom.children[2] as HTMLElement
  third.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
  expect(handle.dataset.pos).toBe('10') // before "three"
  handle.click()
  expect(handled).toEqual([10])
  caretIn(ed, 'one')
  handle.dispatchEvent(new FocusEvent('focus'))
  expect(handle.dataset.pos).toBe('0')
})

test('dragging the handle selects its block and hands it to ProseMirror\'s drag and drop as a move', () => {
  const { box, ed } = make({ handle: true })
  ;(ed.view.dom.children[1] as HTMLElement).dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
  const handle = box.querySelector<HTMLButtonElement>('[data-part="block-handle"]')!
  expect(handle.draggable).toBe(true)
  const data = new DataTransfer()
  handle.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: data }))
  expect(ed.view.state.selection).toBeInstanceOf(NodeSelection)
  expect((ed.view.state.selection as NodeSelection).node.textContent).toBe('two')
  expect(ed.view.dragging?.move).toBe(true)
  expect(ed.view.dragging?.slice.content.firstChild?.textContent).toBe('two')
})

test('a click on the handle acts on the block under the pointer, not the caret\'s; with a block selected, focus finds it', () => {
  const handled: number[] = []
  const { box, ed } = make({ handle: true, onHandle: (pos) => handled.push(pos) })
  const handle = box.querySelector<HTMLButtonElement>('[data-part="block-handle"]')!
  caretIn(ed, 'one')
  ;(ed.view.dom.children[2] as HTMLElement).dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
  // a pointer's click focuses the button before it clicks
  handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  handle.dispatchEvent(new FocusEvent('focus'))
  handle.click()
  expect(handled).toEqual([10])
  // a block moved, or picked, is a node selection at the top level: its own position
  ed.view.dispatch(ed.view.state.tr.setSelection(NodeSelection.create(ed.view.state.doc, 5)))
  handle.dispatchEvent(new FocusEvent('focus'))
  expect(handle.dataset.pos).toBe('5')
})
