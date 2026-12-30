// @vitest-environment happy-dom
// #465: where the browser has no interest invokers (interestfor), the tooltip trigger island shows and hides its
// tooltip itself: focus and blur at once, hover after a delay, Escape closes (a real keydown bubbles: #2040 listens on the document).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from 'clarusjs/compiler'
import { expect, onTestFinished, test, vi } from 'vitest'

const clarus = (path: string) => pathToFileURL(resolve(import.meta.dirname, '../node_modules/clarusjs/src', path)).href

test('the trigger shows its tooltip on focus and hover, and hides it on blur and Escape', async () => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/tooltip-trigger.tscl'), 'utf8')
  const code = compile(source, { file: 'tooltip-trigger.tscl', target: 'client' }).code.replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`)
    .replaceAll("'./tooltip-trigger.ts'", `'${pathToFileURL(resolve(import.meta.dirname, '../src/tooltip-trigger.ts')).href}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, '.tmp/tip-'))
  writeFileSync(resolve(dir, 'trigger.mjs'), code)
  const { attach } = await import(pathToFileURL(resolve(dir, 'trigger.mjs')).href)
  document.body.innerHTML = '<cl-island c="tooltip-trigger"><button type="button" data-cl-u="0">Copy</button></cl-island><div id="tip" popover="hint" role="tooltip"></div>'
  const tip = document.getElementById('tip')! as HTMLElement & { showPopover(): void; hidePopover(): void }
  let open = false
  tip.showPopover = vi.fn(() => { open = true })
  tip.hidePopover = vi.fn(() => { open = false })
  tip.matches = ((s: string) => (s === ':popover-open' ? open : false)) as typeof tip.matches
  const button = document.querySelector('button')!
  expect('interestForElement' in button).toBe(false)
  attach(document.querySelector('cl-island'), { target: 'tip' })
  button.dispatchEvent(new FocusEvent('focus'))
  expect(open).toBe(true)
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(open).toBe(false)
  vi.useFakeTimers()
  button.dispatchEvent(new PointerEvent('pointerenter'))
  expect(open).toBe(false)
  vi.advanceTimersByTime(300)
  expect(open).toBe(true)
  button.dispatchEvent(new PointerEvent('pointerleave'))
  vi.advanceTimersByTime(100)
  expect(open).toBe(false)
  vi.useRealTimers()
})

test('#465 review: focus keeps the tooltip open when the pointer passes over the trigger and leaves', async () => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/tooltip-trigger.tscl'), 'utf8')
  const code = compile(source, { file: 'tooltip-trigger.tscl', target: 'client' }).code.replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`)
    .replaceAll("'./tooltip-trigger.ts'", `'${pathToFileURL(resolve(import.meta.dirname, '../src/tooltip-trigger.ts')).href}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, '.tmp/tip-'))
  writeFileSync(resolve(dir, 'trigger.mjs'), code)
  const { attach } = await import(pathToFileURL(resolve(dir, 'trigger.mjs')).href)
  document.body.innerHTML = '<cl-island c="tooltip-trigger"><button type="button" data-cl-u="0">Copy</button></cl-island><div id="tip" popover="hint" role="tooltip"></div>'
  const tip = document.getElementById('tip')! as HTMLElement & { showPopover(): void; hidePopover(): void }
  let open = false
  tip.showPopover = vi.fn(() => { open = true })
  tip.hidePopover = vi.fn(() => { open = false })
  tip.matches = ((s: string) => (s === ':popover-open' ? open : false)) as typeof tip.matches
  const button = document.querySelector('button')!
  attach(document.querySelector('cl-island'), { target: 'tip' })
  vi.useFakeTimers()
  button.focus()
  expect(open).toBe(true)
  button.dispatchEvent(new PointerEvent('pointerenter'))
  button.dispatchEvent(new PointerEvent('pointerleave'))
  vi.advanceTimersByTime(500)
  expect(open).toBe(true)
  button.blur()
  expect(open).toBe(false)
  vi.useRealTimers()
})


test('#681 preview card trigger, without interest invokers: opens after its delay, stays while the pointer is on the card, closes after its delay', async () => {
  const source = readFileSync(resolve(import.meta.dirname, '../src/preview-card-trigger.tscl'), 'utf8')
  const code = compile(source, { file: 'preview-card-trigger.tscl', target: 'client' }).code.replaceAll("'clarusjs/runtime'", `'${clarus('runtime/index.ts')}'`)
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const dir = mkdtempSync(resolve(import.meta.dirname, '.tmp/preview-'))
  writeFileSync(resolve(dir, 'trigger.mjs'), code)
  const { attach } = await import(pathToFileURL(resolve(dir, 'trigger.mjs')).href)
  document.body.innerHTML = '<cl-island c="preview-card-trigger"><a href="/x" data-cl-u="0">clarusjs</a></cl-island><div id="card" popover="hint"><a href="/y">More</a></div>'
  const card = document.getElementById('card')! as HTMLElement & { showPopover(): void; hidePopover(): void }
  let open = false
  card.showPopover = vi.fn(() => { open = true })
  card.hidePopover = vi.fn(() => { open = false })
  card.matches = ((s: string) => (s === ':popover-open' ? open : false)) as typeof card.matches
  const link = document.querySelector('a')!
  attach(document.querySelector('cl-island'), { target: 'card', href: '/x', openDelay: 600, closeDelay: 300 })
  vi.useFakeTimers()
  link.dispatchEvent(new PointerEvent('pointerenter'))
  vi.advanceTimersByTime(599)
  expect(open).toBe(false)
  vi.advanceTimersByTime(1)
  expect(open).toBe(true)
  // Onto the card: it stays
  link.dispatchEvent(new PointerEvent('pointerleave'))
  card.dispatchEvent(new PointerEvent('pointerenter'))
  vi.advanceTimersByTime(1000)
  expect(open).toBe(true)
  card.dispatchEvent(new PointerEvent('pointerleave'))
  vi.advanceTimersByTime(300)
  expect(open).toBe(false)
  // Focus opens it at once; Escape closes it
  link.dispatchEvent(new FocusEvent('focus'))
  expect(open).toBe(true)
  link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(open).toBe(false)
  vi.useRealTimers()
})

test('#1256: tooltipTrigger() describes any element: a focusable wrapper around a disabled button shows the tooltip on hover and focus, hides it on Escape and blur', async () => {
  const { tooltipTrigger } = await import('../src/tooltip-trigger.ts')
  document.body.innerHTML = '<span tabindex="0"><button type="submit" disabled>Publish</button></span><div id="why" popover="hint" role="tooltip">Add a title first</div>'
  const tip = document.getElementById('why')! as HTMLElement & { showPopover(): void; hidePopover(): void }
  let open = false
  tip.showPopover = vi.fn(() => { open = true })
  tip.hidePopover = vi.fn(() => { open = false })
  tip.matches = ((s: string) => (s === ':popover-open' ? open : false)) as typeof tip.matches
  const wrap = document.querySelector('span')!
  const stop = tooltipTrigger(wrap, { target: 'why', delay: 50 })
  expect(wrap.getAttribute('aria-describedby')).toBe('why')
  expect(wrap.style.getPropertyValue('anchor-name')).toBe('--why')
  wrap.focus()
  expect(open).toBe(true)
  wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(open).toBe(false)
  wrap.blur()
  vi.useFakeTimers()
  wrap.dispatchEvent(new PointerEvent('pointerenter'))
  vi.advanceTimersByTime(49)
  expect(open).toBe(false)
  vi.advanceTimersByTime(1)
  expect(open).toBe(true)
  wrap.dispatchEvent(new PointerEvent('pointerleave'))
  vi.advanceTimersByTime(100)
  expect(open).toBe(false)
  vi.useRealTimers()
  stop()
  wrap.focus()
  expect(open).toBe(false) // stopped
})

function fakeTip(id: string) {
  const tip = document.getElementById(id)! as HTMLElement & { showPopover(): void; hidePopover(): void; open: boolean }
  tip.open = false
  tip.showPopover = () => { tip.open = true }
  tip.hidePopover = () => { tip.open = false }
  tip.matches = ((s: string) => (s === ':popover-open' ? tip.open : false)) as typeof tip.matches
  return tip
}

test('#1777 review: tooltipTrigger() focused while a close is pending stays open', async () => {
  const { tooltipTrigger } = await import('../src/tooltip-trigger.ts')
  document.body.innerHTML = '<a href="/x">Docs</a><div id="tip" popover="hint" role="tooltip">The guide</div>'
  const tip = fakeTip('tip')
  const link = document.querySelector('a')!
  const stop = tooltipTrigger(link, { target: 'tip', delay: 0 })
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers(); stop() })
  link.dispatchEvent(new PointerEvent('pointerenter'))
  vi.advanceTimersByTime(1)
  link.dispatchEvent(new PointerEvent('pointerleave')) // a close in 100 ms ...
  link.focus() // ... and focus before it
  vi.advanceTimersByTime(200)
  expect(tip.open).toBe(true)
})

test('#1777 review: tooltipTrigger() reads its target when it shows, so a trigger whose target changed shows the new tooltip', async () => {
  const { tooltipTrigger } = await import('../src/tooltip-trigger.ts')
  document.body.innerHTML = '<button>Save</button><div id="a" popover="hint" role="tooltip">A</div><div id="b" popover="hint" role="tooltip">B</div>'
  const [a, b] = [fakeTip('a'), fakeTip('b')]
  const button = document.querySelector('button')!
  let target = 'a'
  const stop = tooltipTrigger(button, { get target() { return target }, delay: 0 })
  onTestFinished(stop)
  target = 'b'
  button.focus()
  expect([a.open, b.open]).toEqual([false, true])
  button.blur()
  expect(b.open).toBe(false)
})

test('#1255: triggers in a data-tooltip-group skip the delay while the group is warm, until skipDelay passes with none open', async () => {
  const { tooltipTrigger } = await import('../src/tooltip-trigger.ts')
  document.body.innerHTML = '<div data-tooltip-group="200"><button id="ba">B</button><button id="bb">I</button></div><button id="bc">U</button>'
    + ['a', 'b', 'c'].map((x) => `<div id="t${x}" popover="hint" role="tooltip">${x}</div>`).join('')
  const [ta, tb, tc] = [fakeTip('ta'), fakeTip('tb'), fakeTip('tc')]
  const [a, b, c] = ['ba', 'bb', 'bc'].map((id) => document.getElementById(id)!)
  vi.useFakeTimers()
  const stops = [tooltipTrigger(a, { target: 'ta' }), tooltipTrigger(b, { target: 'tb' }), tooltipTrigger(c, { target: 'tc' })]
  onTestFinished(() => { vi.useRealTimers(); stops.forEach((s) => s()) })
  const hover = (el: HTMLElement) => el.dispatchEvent(new PointerEvent('pointerenter'))
  const away = (el: HTMLElement) => el.dispatchEvent(new PointerEvent('pointerleave'))
  hover(a)
  vi.advanceTimersByTime(299)
  expect(ta.open).toBe(false) // the first waits the delay
  vi.advanceTimersByTime(1)
  expect(ta.open).toBe(true)
  away(a)
  hover(b) // while a's is still open
  vi.advanceTimersByTime(0)
  expect(tb.open).toBe(true) // at once
  vi.advanceTimersByTime(100)
  expect(ta.open).toBe(false)
  away(b)
  vi.advanceTimersByTime(100) // b's closes
  expect(tb.open).toBe(false)
  vi.advanceTimersByTime(150)
  hover(a) // 150 ms after the last closed: still warm
  vi.advanceTimersByTime(0)
  expect(ta.open).toBe(true)
  away(a)
  vi.advanceTimersByTime(100 + 201) // closed, then cold again
  hover(b)
  vi.advanceTimersByTime(299)
  expect(tb.open).toBe(false)
  vi.advanceTimersByTime(1)
  expect(tb.open).toBe(true)
  // outside the group: its own delay, warm or not
  hover(c)
  vi.advanceTimersByTime(299)
  expect(tc.open).toBe(false)
  vi.advanceTimersByTime(1)
  expect(tc.open).toBe(true)
})
