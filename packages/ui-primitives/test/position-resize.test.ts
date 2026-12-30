// @vitest-environment happy-dom
// #2044: position() places the floating element again when it or its anchor changes size (content that grows after
// opening, as Floating UI's autoUpdate does), and stops watching when it stops.
import { afterEach, expect, test } from 'vitest'
import { position } from '../src/index.ts'

afterEach(() => { document.body.innerHTML = '' })

test('#2044 a floating element or anchor that changes size is placed again; stop() disconnects', () => {
  const observed: Element[] = []
  let fire = () => {}, disconnected = false
  const RO = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { constructor(cb: () => void) { fire = cb } observe(el: Element) { observed.push(el) } unobserve() {} disconnect() { disconnected = true } } as unknown as typeof ResizeObserver
  try {
    document.body.innerHTML = '<button id="a">a</button><div id="f">f</div>'
    const a = document.getElementById('a')!, f = document.getElementById('f')!
    let height = 20
    a.getBoundingClientRect = () => ({ top: 300, bottom: 320, left: 10, right: 60, width: 50, height: 20, x: 10, y: 300 }) as DOMRect
    f.getBoundingClientRect = () => ({ top: 0, bottom: height, left: 0, right: 100, width: 100, height, x: 0, y: 0 }) as DOMRect
    const stop = position(f, a, { side: 'top', offset: 0 })
    expect(observed).toEqual(expect.arrayContaining([f, a]))
    expect(f.style.top).toBe('280px')
    height = 120 // its content grew
    fire()
    expect(f.style.top).toBe('180px') // still above the anchor, not over it
    stop()
    expect(disconnected).toBe(true)
  } finally { globalThis.ResizeObserver = RO }
})

test('#2044 a virtual anchor (the caret, any object with getBoundingClientRect) still works: only elements are observed', () => {
  document.body.innerHTML = '<div id="f">f</div>'
  const f = document.getElementById('f')!
  const caret = { getBoundingClientRect: () => ({ top: 100, bottom: 120, left: 10, right: 11, width: 1, height: 20, x: 10, y: 100 }) as DOMRect }
  const stop = position(f, caret as unknown as Element, { side: 'bottom', offset: 0 })
  expect(f.style.top).toBe('120px')
  stop()
})
