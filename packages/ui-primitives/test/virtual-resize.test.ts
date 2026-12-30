// @vitest-environment happy-dom
// #2043: the virtual list and grid follow their viewport's size (a window resized, a panel opened), the grid's current
// cell follows rows that shrink (Tab into it reaches a cell that exists), and rows the list recycled stop being observed.
import { afterEach, expect, test } from 'vitest'
import { state } from 'clarusjs/runtime'
import { virtualList, type Range } from '../src/virtual-list.ts'
import { virtualGrid, type GridRange } from '../src/virtual-grid.ts'

afterEach(() => { document.body.innerHTML = '' })
const viewport = (height: number) => {
  document.body.innerHTML = '<div id="v" tabindex="0"></div>'
  const el = document.getElementById('v')!
  let h = height
  Object.defineProperty(el, 'clientHeight', { get: () => h, configurable: true })
  Object.defineProperty(el, 'clientWidth', { get: () => 300, configurable: true })
  return { el, resize: (n: number) => { h = n } }
}
const withRO = (fn: (observed: Element[], fire: (target: Element) => void) => void) => {
  const observed: Element[] = []
  const cbs: ((e: unknown[]) => void)[] = []
  const RO = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { constructor(cb: (e: unknown[]) => void) { cbs.push(cb) } observe(el: Element) { observed.push(el) } unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  try { fn(observed, (target) => { if (observed.includes(target)) for (const cb of cbs) cb([{ target }]) }) } finally { globalThis.ResizeObserver = RO }
}

test('#2043 virtualList: the viewport growing (a window resize, a panel opened) renders the rows now in view', () => {
  withRO((_observed, fire) => {
    const { el, resize } = viewport(100)
    const ranges: Range[] = []
    virtualList(el, { count: () => 1000, size: 20, overscan: 0, onRange: (r) => ranges.push(r) })
    expect(ranges.at(-1)!.end).toBe(5)
    resize(400)
    fire(el) // the viewport's ResizeObserver
    expect(ranges.at(-1)!.end).toBe(20)
  })
})

test('#2043 virtualGrid: the viewport growing renders the rows now in view', () => {
  withRO((_observed, fire) => {
    const { el, resize } = viewport(100)
    const ranges: GridRange[] = []
    virtualGrid(el, { rows: () => 1000, cols: 3, rowSize: 20, colSize: 100, overscan: 0, onRange: (r) => ranges.push(r) })
    expect(ranges.at(-1)!.rows.end).toBe(5)
    resize(400)
    fire(el)
    expect(ranges.at(-1)!.rows.end).toBe(20)
  })
})

test('#2043 virtualGrid: after the rows shrink, Tab into the grid goes to a cell that exists', async () => {
  const { el } = viewport(100)
  const n = state(100)
  let range: GridRange | undefined
  const render = () => {
    const r = range!
    el.innerHTML = Array.from({ length: r.rows.end - r.rows.start }, (_, i) => Array.from({ length: r.cols.end - r.cols.start }, (_, j) => `<div data-row="${r.rows.start + i}" data-col="${r.cols.start + j}" tabindex="-1">${r.rows.start + i},${r.cols.start + j}</div>`).join('')).join('')
  }
  virtualGrid(el, { rows: () => n.get(), cols: 2, rowSize: 20, colSize: 100, overscan: 0, onRange: (r) => { range = r; render() } })
  el.focus()
  for (let i = 0; i < 50; i++) (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
  await new Promise((r) => requestAnimationFrame(r))
  n.set(3) // filtered to 3 rows
  el.scrollTop = 0
  el.dispatchEvent(new Event('scroll'))
  ;(document.getElementById('v') as HTMLElement).blur()
  el.focus()
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
  await new Promise((r) => requestAnimationFrame(r))
  expect((document.activeElement as HTMLElement).dataset.row).toBe('2')
})

test('#2043 virtualList: rows recycled out of the range stop being observed', async () => {
  const unobserved: Element[] = []
  const observed = new Set<Element>()
  const RO = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { constructor() {} observe(el: Element) { observed.add(el) } unobserve(el: Element) { observed.delete(el); unobserved.push(el) } disconnect() {} } as unknown as typeof ResizeObserver
  try {
    const { el } = viewport(100)
    let range: Range = { start: 0, end: 0, before: 0, after: 0 }
    const render = () => { el.innerHTML = Array.from({ length: range.end - range.start }, (_, k) => `<div data-index="${range.start + k}">${range.start + k}</div>`).join('') }
    virtualList(el, { count: () => 1000, size: 20, overscan: 0, onRange: (r) => { range = r; render() } })
    for (let top = 0; top <= 2000; top += 200) {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
      await new Promise((r) => requestAnimationFrame(r))
    }
    expect([...observed].filter((row) => !row.isConnected).length).toBe(0)
    // and it did observe rows (#2043 review): the current ones, and the recycled ones were let go
    expect([...observed].filter((row) => (row as HTMLElement).dataset.index !== undefined).length).toBeGreaterThan(0)
    expect(unobserved.length).toBeGreaterThan(0)
  } finally { globalThis.ResizeObserver = RO }
})

test('#2043 review: the viewport shrinking past the focused cell scrolls to keep it, and it keeps focus', async () => {
  document.body.innerHTML = '<div id="v" tabindex="0"></div>'
  const el = document.getElementById('v')!
  let w = 500
  Object.defineProperty(el, 'clientHeight', { get: () => 100, configurable: true })
  Object.defineProperty(el, 'clientWidth', { get: () => w, configurable: true })
  let fire = () => {}
  const RO = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { constructor(cb: () => void) { fire = cb } observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  try {
    let range: GridRange | undefined
    const render = () => {
      const r = range!
      el.innerHTML = Array.from({ length: r.rows.end - r.rows.start }, (_, i) => Array.from({ length: r.cols.end - r.cols.start }, (_, j) => `<div data-row="${r.rows.start + i}" data-col="${r.cols.start + j}" tabindex="-1">${r.rows.start + i},${r.cols.start + j}</div>`).join('')).join('')
    }
    const stop = virtualGrid(el, { rows: () => 10, cols: 10, rowSize: 20, colSize: 100, overscan: 0, onRange: (r) => { range = r; render() } })
    ;(el.querySelector('[data-row="0"][data-col="4"]') as HTMLElement).focus()
    w = 200
    fire()
    expect(range!.cols.start <= 4 && range!.cols.end > 4).toBe(true) // still rendered
    await new Promise((r) => requestAnimationFrame(r))
    expect((document.activeElement as HTMLElement).dataset.col).toBe('4')
    stop()
  } finally { globalThis.ResizeObserver = RO }
})
