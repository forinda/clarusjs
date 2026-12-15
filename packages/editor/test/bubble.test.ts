// @vitest-environment happy-dom
// #1151: bubble(): a floating element at the selection, shown while show(state) holds and the editor (or the bubble)
// has focus; hidden on Escape (until the selection changes), on blur and while the pointer drags a selection.
import { afterEach, expect, test, vi } from 'vitest'
import { TextSelection } from 'prosemirror-state'
import { composerExtensions } from '../src/extensions/composer.ts'
import { editor, editorOf } from '../src/behaviours/editor.ts'
import { bubble } from '../src/behaviours/bubble.ts'

const placed: Element[] = []
vi.mock('@clarusjs/ui-primitives/position.js', () => ({ position: (_el: HTMLElement, anchor: Element) => { placed.push(anchor); return () => {} } }))
let stops: (() => void)[] = []
afterEach(() => { stops.forEach((s) => s()); stops = []; document.body.innerHTML = ''; placed.length = 0 })

function setup(options: Partial<Parameters<typeof bubble>[1]> = {}) {
  document.body.innerHTML = '<div id="ed"></div><div id="bubble"><button id="b">B</button><input id="href"></div><button id="away">x</button>'
  const el = document.getElementById('ed')!
  stops.push(editor(el, { extensions: composerExtensions(), format: 'json' }))
  const ed = editorOf(el)!
  const box = document.getElementById('bubble')!
  stops.push(bubble(box, { editor: el, ...options }))
  ed.view.dispatch(ed.view.state.tr.insertText('hello world'))
  ed.focus()
  const select = (from: number, to = from) => ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, from, to)))
  return { ed, box, select }
}

test('hidden at a caret; shown at the selection while the editor has focus, placed by it', () => {
  const { box, select } = setup()
  expect(box.hidden).toBe(true)
  expect(box.dataset.part).toBe('bubble')
  select(1, 6)
  expect(box.hidden).toBe(false)
  expect(placed.length).toBeGreaterThan(0)
  select(3)
  expect(box.hidden).toBe(true)
})

test('Escape hides it until the selection changes; a press inside keeps the selection, unless on a field', () => {
  const { ed, box, select } = setup()
  select(1, 6)
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  expect(box.hidden).toBe(true)
  select(1, 5)
  expect(box.hidden).toBe(false)
  const press = (id: string) => { const e = new MouseEvent('mousedown', { bubbles: true, cancelable: true }); document.getElementById(id)!.dispatchEvent(e); return e.defaultPrevented }
  expect(press('b')).toBe(true)
  expect(press('href')).toBe(false)
})

test('focus leaving to the bubble keeps it; anywhere else hides it; a drag hides it until the pointer is up', () => {
  const { ed, box, select } = setup()
  select(1, 6)
  document.getElementById('href')!.focus()
  expect(box.hidden).toBe(false)
  ed.focus()
  document.getElementById('away')!.focus()
  expect(box.hidden).toBe(true)
  ed.focus()
  expect(box.hidden).toBe(false)
  ed.view.dom.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  select(1, 4)
  expect(box.hidden).toBe(true)
  document.dispatchEvent(new Event('pointerup', { bubbles: true }))
  expect(box.hidden).toBe(false)
})

test('show decides when: here, only for a selection of more than three characters', () => {
  const { box, select } = setup({ show: (state) => state.selection.to - state.selection.from > 3 })
  select(1, 3)
  expect(box.hidden).toBe(true)
  select(1, 6)
  expect(box.hidden).toBe(false)
})
