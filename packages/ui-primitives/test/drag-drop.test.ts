// @vitest-environment happy-dom
// #684: drag and drop with the keyboard (the pointer is in the site's e2e): pick up with Space, move with the arrows
// within a zone and between zones that accept the item, drop with Space, cancel with Escape; each step announced.
import { afterEach, expect, test, vi } from 'vitest'
import { dragDrop } from '../src/drag-drop.ts'

afterEach(() => { document.body.innerHTML = '' })
const board = () => {
  document.body.innerHTML = `<div id="board">
    <ul data-drop="todo" aria-label="To do"><li data-drag="a" tabindex="0">A</li><li data-drag="b" tabindex="0">B</li></ul>
    <ul data-drop="doing" aria-label="Doing"><li data-drag="c" tabindex="0">C</li></ul>
    <ul data-drop="done" aria-label="Done" data-accept="none"></ul>
  </div>`
  return document.getElementById('board')!
}
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const item = (v: string) => document.querySelector<HTMLElement>(`[data-drag="${v}"]`)!

test('Space picks up; ↓ moves the place within the zone; → to the next zone that accepts; Space drops there', () => {
  const onDrop = vi.fn()
  const said: string[] = []
  dragDrop(board(), { onDrop, accept: (_i, zone) => zone.dataset.accept !== 'none', announce: (m) => said.push(m) })
  key(item('a'), ' ')
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
  expect(said.at(-1)).toMatch(/^Picked up A\./)
  key(item('a'), 'ArrowDown') // after B in To do
  expect(said.at(-1)).toBe('To do, position 2 of 2')
  key(item('a'), 'ArrowRight') // Doing, keeping its place (after C)
  expect(document.querySelector('[data-drop="doing"]')!.hasAttribute('data-over')).toBe(true)
  expect(said.at(-1)).toBe('Doing, position 2 of 2')
  key(item('a'), 'ArrowRight') // Done doesn't accept it: Doing is the last zone that does
  expect(said.at(-1)).toBe('Doing, position 2 of 2')
  key(item('a'), 'ArrowUp') // before C
  key(item('a'), ' ')
  expect(onDrop).toHaveBeenCalledWith({ item: item('a'), from: document.querySelector('[data-drop="todo"]'), to: document.querySelector('[data-drop="doing"]'), index: 0 })
  expect(said.at(-1)).toBe('Dropped A in Doing, position 1 of 2')
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
})

test('Escape cancels: nothing dropped, said so', () => {
  const onDrop = vi.fn()
  const said: string[] = []
  dragDrop(board(), { onDrop, announce: (m) => said.push(m) })
  key(item('b'), 'Enter')
  key(item('b'), 'ArrowUp')
  key(item('b'), 'Escape')
  expect(onDrop).not.toHaveBeenCalled()
  expect(said.at(-1)).toBe('Cancelled. B is back where it was.')
  expect(document.querySelector('[data-over], [data-drop-before], [data-grabbed]')).toBeNull()
})

test('without announce, a polite status region inside the root says it; stopping removes it', () => {
  const root = board()
  const stop = dragDrop(root, { onDrop: () => {} })
  key(item('a'), ' ')
  const status = root.querySelector('[role="status"]')!
  expect(status.textContent).toMatch(/^Picked up A\./)
  stop()
  expect(root.querySelector('[role="status"]')).toBeNull()
})

test('#689 right to left: ← moves to the next zone (it sits to the left), → to the previous', () => {
  const said: string[] = []
  const root = board()
  root.setAttribute('dir', 'rtl')
  dragDrop(root, { onDrop: () => {}, announce: (m) => said.push(m) })
  key(item('a'), ' ')
  key(item('a'), 'ArrowLeft')
  expect(said.at(-1)).toMatch(/^Doing,/)
  key(item('a'), 'ArrowRight')
  expect(said.at(-1)).toMatch(/^To do,/)
})

test('keys pressed in a control inside an item are the control\'s: Enter in a field, Space on a button pick nothing up', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0">A <input aria-label="Rank" /><button type="button">Delete</button></li></ul></div>`
  const onDrop = vi.fn()
  dragDrop(document.getElementById('board')!, { onDrop, announce: () => {} })
  const field = document.querySelector('input')!, button = document.querySelector('button')!
  expect(key(field, 'Enter')).toBe(true) // not prevented: a form's Enter still submits
  expect(key(button, ' ')).toBe(true) // the button's own press
  expect(key(button, 'Enter')).toBe(true)
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  key(item('a'), ' ') // the item itself still picks up
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
})

test('a pointer pressed in a text field inside an item selects text; it never drags the item', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0">A <input aria-label="Rank" /></li></ul></div>`
  dragDrop(document.getElementById('board')!, { onDrop: vi.fn(), announce: () => {} })
  const field = document.querySelector('input')!
  field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 }))
  field.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 30, clientY: 0 }))
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
})

test('#1331 review: Escape in a control inside the held item cancels the drag', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0">A <input aria-label="Rank" /></li></ul></div>`
  const onDrop = vi.fn()
  dragDrop(document.getElementById('board')!, { onDrop, announce: () => {} })
  key(item('a'), ' ')
  key(document.querySelector('input')!, 'Escape')
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  document.getElementById('board')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  expect(onDrop).not.toHaveBeenCalled()
})

test('#1331 review: a press in a field clears a press on an item that never released inside the root', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0">A</li><li data-drag="b" tabindex="0">B <input aria-label="Rank" /></li></ul></div>`
  dragDrop(document.getElementById('board')!, { onDrop: vi.fn(), announce: () => {} })
  item('a').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 })) // released outside
  const field = document.querySelector('input')!
  field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 }))
  field.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 30, clientY: 0 }))
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
})

test('#1331 review: an item marked contenteditable="false" still drags; text it makes editable doesn\'t', () => {
  document.body.innerHTML = `<div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0" contenteditable="false">A <span contenteditable="true">note</span></li></ul></div>`
  dragDrop(document.getElementById('board')!, { onDrop: vi.fn(), announce: () => {} })
  document.elementsFromPoint ??= () => [] // happy-dom has none; a drag under way asks what's under the pointer
  const press = (el: Element) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 }))
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 30, clientY: 0 }))
  }
  press(document.querySelector('span')!)
  expect(item('a').hasAttribute('data-grabbed')).toBe(false)
  press(item('a'))
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
})

test('#1331 review: a board inside an editable region: its items still drag (only editable content in an item is excluded)', () => {
  document.body.innerHTML = `<div contenteditable="true"><div id="board"><ul data-drop="list" aria-label="List"><li data-drag="a" tabindex="0" contenteditable="false">A</li></ul></div></div>`
  dragDrop(document.getElementById('board')!, { onDrop: vi.fn(), announce: () => {} })
  document.elementsFromPoint ??= () => []
  item('a').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 }))
  item('a').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 30, clientY: 0 }))
  expect(item('a').hasAttribute('data-grabbed')).toBe(true)
})
