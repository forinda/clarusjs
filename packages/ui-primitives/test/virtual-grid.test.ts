// @vitest-environment happy-dom
// #688: a big grid renders only the cells in view (rows and columns); arrow keys, Home/End (Ctrl: the corners) and
// PageUp/PageDown move focus by cell through all of it (WAI-ARIA grid), scrolling the next cell into view.
import { afterEach, expect, test } from 'vitest'
import { virtualGrid, type GridRange } from '../src/virtual-grid.ts'

afterEach(() => { document.body.innerHTML = '' })
const viewport = (w: number, h: number) => {
  document.body.innerHTML = '<div id="g" tabindex="0"></div>'
  const el = document.getElementById('g')!
  Object.defineProperty(el, 'clientWidth', { value: w })
  Object.defineProperty(el, 'clientHeight', { value: h })
  return el
}
const settle = () => new Promise((r) => requestAnimationFrame(r))

test('rows and columns in view, with overscan; columns of their own widths; a scroll moves both', () => {
  const el = viewport(300, 100)
  let r!: GridRange
  virtualGrid(el, { rows: () => 1000, cols: 5, colSize: [100, 200, 100, 100, 100], rowSize: 20, overscan: 1, onRange: (x) => { r = x } })
  expect(r.rows).toEqual({ start: 0, end: 6, before: 0, after: 994 * 20 })
  expect(r.cols).toEqual({ start: 0, end: 3, before: 0, after: 200 })
  el.scrollTop = 200
  el.scrollLeft = 250 // columns 1 (100–300) to 3 (400–500) in view
  el.dispatchEvent(new Event('scroll'))
  expect(r.rows).toEqual({ start: 9, end: 16, before: 180, after: 984 * 20 })
  expect(r.cols).toEqual({ start: 0, end: 5, before: 0, after: 0 })
})

test('keys move focus by cell; Ctrl+End to the last cell, scrolled into view; focus on the grid goes to its cell', async () => {
  const el = viewport(300, 100)
  let r!: GridRange
  const render = () => {
    el.innerHTML = ''
    for (let i = r.rows.start; i < r.rows.end; i++)
      for (let j = r.cols.start; j < r.cols.end; j++) el.insertAdjacentHTML('beforeend', `<div data-row="${i}" data-col="${j}" tabindex="-1"></div>`)
  }
  virtualGrid(el, { rows: () => 1000, cols: 50, rowSize: 20, colSize: 100, onRange: (x) => { r = x; render() } })
  const press = (key: string, ctrlKey = false) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true }))
  el.focus()
  await settle()
  const at = () => { const a = document.activeElement as HTMLElement; return [a.dataset.row, a.dataset.col].join() }
  expect(at()).toBe('0,0')
  press('ArrowRight'); await settle()
  press('ArrowDown'); await settle()
  expect(at()).toBe('1,1')
  press('End', true); await settle()
  expect(at()).toBe('999,49')
  expect(el.scrollTop).toBe(1000 * 20 - 100)
  expect(el.scrollLeft).toBe(50 * 100 - 300)
  press('Home'); await settle()
  expect(at()).toBe('999,0')
  expect(el.scrollLeft).toBe(0)
})

test('#689 right to left: ← is the next column, → the previous; the scroll runs leftward (negative)', async () => {
  const el = viewport(300, 100)
  el.setAttribute('dir', 'rtl')
  let r!: GridRange
  const render = () => {
    el.innerHTML = ''
    for (let i = r.rows.start; i < r.rows.end; i++)
      for (let j = r.cols.start; j < r.cols.end; j++) el.insertAdjacentHTML('beforeend', `<div data-row="${i}" data-col="${j}" tabindex="-1"></div>`)
  }
  virtualGrid(el, { rows: () => 10, cols: 50, rowSize: 20, colSize: 100, onRange: (x) => { r = x; render() } })
  el.focus()
  await settle()
  const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  const col = () => (document.activeElement as HTMLElement).dataset.col
  press('ArrowLeft'); await settle()
  expect(col()).toBe('1')
  press('ArrowRight'); await settle()
  expect(col()).toBe('0')
  press('End'); await settle()
  expect(col()).toBe('49')
  expect(el.scrollLeft).toBe(-(50 * 100 - 300))
  el.scrollLeft = -1000 // columns 10–12 in view
  el.dispatchEvent(new Event('scroll'))
  expect(r.cols.start).toBe(8)
})

test('#843: keys in a field inside a cell are the field\'s; on the cell they move', () => {
  const el = viewport(300, 100)
  let r!: GridRange
  const render = () => {
    el.innerHTML = ''
    for (let i = r.rows.start; i < r.rows.end; i++)
      for (let j = r.cols.start; j < r.cols.end; j++) el.insertAdjacentHTML('beforeend', `<div data-row="${i}" data-col="${j}" tabindex="-1"><input value="${i},${j}"></div>`)
  }
  virtualGrid(el, { rows: () => 1000, cols: 50, rowSize: 20, colSize: 100, onRange: (x) => { r = x; render() } })
  for (const key of ['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'PageUp']) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    el.querySelector('[data-row="1"][data-col="1"] input')!.dispatchEvent(event)
    expect(event.defaultPrevented, key).toBe(false)
  }
  const onCell = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
  el.querySelector('[data-row="1"][data-col="1"]')!.dispatchEvent(onCell)
  expect(onCell.defaultPrevented).toBe(true)
})

test('#912 P6: onRange runs with data-cl-still on the viewport (cells are recycled, not added), and it is gone after', async () => {
  const { virtualGrid } = await import('../src/virtual-grid.ts')
  document.body.innerHTML = '<div id="g" tabindex="0"></div>'
  const el = document.getElementById('g')!
  Object.defineProperty(el, 'clientHeight', { value: 100 })
  Object.defineProperty(el, 'clientWidth', { value: 300 })
  const seen: boolean[] = []
  virtualGrid(el, { rows: () => 100, cols: 10, onRange: () => seen.push(el.hasAttribute('data-cl-still')) })
  expect(seen).toEqual([true])
  await Promise.resolve()
  expect(el.hasAttribute('data-cl-still')).toBe(false)
})

test('#912 P6 review: an app\'s own data-cl-still stays, and onRange throwing doesn\'t leave the list\'s on', async () => {
  const { virtualGrid } = await import('../src/virtual-grid.ts')
  document.body.innerHTML = '<div id="g" tabindex="0" data-cl-still></div><div id="h" tabindex="0"></div>'
  for (const id of ['g', 'h']) {
    const el = document.getElementById(id)!
    Object.defineProperty(el, 'clientHeight', { value: 100 })
    Object.defineProperty(el, 'clientWidth', { value: 300 })
  }
  virtualGrid(document.getElementById('g')!, { rows: () => 100, cols: 10, onRange: () => {} })
  expect(() => virtualGrid(document.getElementById('h')!, { rows: () => 100, cols: 10, onRange: () => { throw new Error('bad') } })).toThrow('bad')
  await Promise.resolve()
  expect(document.getElementById('g')!.hasAttribute('data-cl-still')).toBe(true)
  expect(document.getElementById('h')!.hasAttribute('data-cl-still')).toBe(false)
})
