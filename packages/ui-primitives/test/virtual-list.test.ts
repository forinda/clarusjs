// @vitest-environment happy-dom
// #687: a long list renders only the rows in view. virtualList reports the range (and the space above and below it);
// the app's @for renders that slice. Row heights are a fixed estimate until a rendered row is measured.
import { afterEach, expect, test } from 'vitest'
import { state } from 'clarusjs/runtime'
import { virtualList, type Range } from '../src/virtual-list.ts'

afterEach(() => { document.body.innerHTML = '' })
const viewport = (height: number) => {
  document.body.innerHTML = '<div id="v" tabindex="0"></div>'
  const el = document.getElementById('v')!
  Object.defineProperty(el, 'clientHeight', { value: height })
  return el
}

test('the rows in view, plus overscan; the space before and after them; a scroll moves the range', () => {
  const el = viewport(100)
  const ranges: Range[] = []
  virtualList(el, { count: () => 1000, size: 20, overscan: 2, onRange: (r) => ranges.push(r) })
  expect(ranges.at(-1)).toEqual({ start: 0, end: 7, before: 0, after: 993 * 20 })
  el.scrollTop = 400 // rows 20–24 in view
  el.dispatchEvent(new Event('scroll'))
  expect(ranges.at(-1)).toEqual({ start: 18, end: 27, before: 360, after: 973 * 20 })
})

test('a count that changes (a signal) gives a new range', () => {
  const el = viewport(100)
  const n = state(3)
  const ranges: Range[] = []
  virtualList(el, { count: () => n.get(), size: 20, onRange: (r) => ranges.push(r) })
  expect(ranges.at(-1)).toEqual({ start: 0, end: 3, before: 0, after: 0 })
  n.set(50)
  expect(ranges.at(-1)!.end).toBe(9)
})

test('↓ and End move focus by row, scrolling the next row into view; focus lands once it is rendered', async () => {
  const el = viewport(100)
  let range: Range = { start: 0, end: 0, before: 0, after: 0 }
  const render = () => { el.innerHTML = Array.from({ length: range.end - range.start }, (_, k) => `<div data-index="${range.start + k}" tabindex="-1">${range.start + k}</div>`).join('') }
  virtualList(el, { count: () => 1000, size: 20, overscan: 0, onRange: (r) => { range = r; render() } })
  ;(el.querySelector('[data-index="4"]') as HTMLElement).focus()
  el.querySelector('[data-index="4"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  await new Promise((r) => requestAnimationFrame(r))
  expect(el.scrollTop).toBe(20) // row 5 (100–120) is past the 100 px view: scrolled so it's at the bottom
  expect((document.activeElement as HTMLElement).dataset.index).toBe('5')
})

test('#843: keys in a field inside a row are the field\'s (Home moves its caret, ↓ stays in it); on the row they move', () => {
  const el = viewport(100)
  let range: Range = { start: 0, end: 0, before: 0, after: 0 }
  const render = () => { el.innerHTML = Array.from({ length: range.end - range.start }, (_, k) => `<div data-index="${range.start + k}" tabindex="-1"><input value="row ${range.start + k}"></div>`).join('') }
  virtualList(el, { count: () => 1000, size: 20, overscan: 0, onRange: (r) => { range = r; render() } })
  for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp']) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    el.querySelector('[data-index="2"] input')!.dispatchEvent(event)
    expect(event.defaultPrevented, key).toBe(false)
  }
  const onRow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
  el.querySelector('[data-index="2"]')!.dispatchEvent(onRow)
  expect(onRow.defaultPrevented).toBe(true)
})

test('#912 P6: onRange runs with data-cl-still on the viewport (rows are recycled, not added), and it is gone after', () => {
  const el = viewport(100)
  const seen: boolean[] = []
  virtualList(el, { count: () => 1000, size: 20, onRange: () => seen.push(el.hasAttribute('data-cl-still')) })
  el.scrollTop = 400
  el.dispatchEvent(new Event('scroll'))
  expect(seen).toEqual([true, true])
  expect(el.hasAttribute('data-cl-still')).toBe(false)
})
