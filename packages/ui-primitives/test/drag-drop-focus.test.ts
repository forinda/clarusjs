// @vitest-environment happy-dom
// #2042: a keyboard pick-up ends when focus leaves the held item (Space on another item then picks that one up), and
// stopping dragDrop mid-drag leaves no marks or transform behind.
import { afterEach, expect, test, vi } from 'vitest'
import { dragDrop } from '../src/drag-drop.ts'

afterEach(() => { document.body.innerHTML = '' })
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const board = () => {
  document.body.innerHTML = `<div id="board">
    <ul data-drop="todo" aria-label="To do"><li data-drag="a" tabindex="0">A</li><li data-drag="b" tabindex="0">B</li></ul>
    <ul data-drop="doing" aria-label="Doing"><li data-drag="c" tabindex="0">C</li></ul>
  </div><button id="away">away</button>`
  return document.getElementById('board')!
}
const item = (v: string) => document.querySelector<HTMLElement>(`[data-drag="${v}"]`)!

test('#2042 focus leaving the held item cancels the pick-up; Space on another item picks that one up', () => {
  const onDrop = vi.fn(), said: string[] = []
  const stop = dragDrop(board(), { onDrop, announce: (m) => said.push(m) })
  item('a').focus()
  key(item('a'), ' ')
  ;(document.getElementById('away') as HTMLElement).focus() // Tab away
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  expect(said.at(-1)).toMatch(/^Cancelled/)
  item('c').focus()
  key(item('c'), ' ')
  expect(onDrop).not.toHaveBeenCalled()
  expect(item('c').hasAttribute('data-grabbed')).toBe(true)
  stop()
})

test('#2042 stopping it mid-drag leaves no grabbed, over or drop-before marks, nor a transform', () => {
  const stop = dragDrop(board(), { onDrop: () => {}, announce: () => {} })
  item('a').focus()
  key(item('a'), ' ')
  key(item('a'), 'ArrowRight')
  item('a').style.transform = 'translate(4px,4px)' // as a pointer drag leaves it
  stop()
  expect(document.querySelectorAll('[data-grabbed],[data-over],[data-drop-before]').length).toBe(0)
  expect(item('a').style.transform).toBe('')
})

test('#2042 review: focus leaving through a control inside the held item cancels too', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="todo" aria-label="To do"><li data-drag="a" tabindex="0">A <button id="edit">edit</button></li><li data-drag="b" tabindex="0">B</li></ul></div>`
  const onDrop = vi.fn()
  const stop = dragDrop(document.getElementById('board')!, { onDrop, announce: () => {} })
  item('a').focus()
  key(item('a'), ' ')
  ;(document.getElementById('edit') as HTMLElement).focus() // inside A: still held
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
  item('b').focus() // out of A, from its button
  key(item('b'), ' ')
  expect(onDrop).not.toHaveBeenCalled()
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  expect(item('b').hasAttribute('data-grabbed')).toBe(true)
  stop()
})

test('#2042 review: a pointer drag cancelled by focus leaving does not start again on the next move, nor drop', () => {
  const onDrop = vi.fn()
  const root = board()
  const stop = dragDrop(root, { onDrop, announce: () => {} })
  document.elementsFromPoint = () => []
  const at = (type: string, x: number) => item('a').dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 0, button: 0 }))
  item('a').focus()
  at('pointerdown', 0)
  at('pointermove', 10)
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
  ;(document.getElementById('away') as HTMLElement).focus()
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  at('pointermove', 20)
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  at('pointerup', 20)
  expect(onDrop).not.toHaveBeenCalled()
  stop()
})
