// @vitest-environment happy-dom
// #2040: Escape closes a tooltip wherever focus is (WCAG 1.4.13: a hover tooltip, focus elsewhere), and stopping the
// trigger (removed by an @if) hides its open tooltip and leaves its group.
import { afterEach, expect, test, vi } from 'vitest'
import { tooltipTrigger } from '../src/tooltip-trigger.ts'

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
const fakeTip = (id: string) => {
  const tip = document.getElementById(id)! as HTMLElement & { showPopover(): void; hidePopover(): void }
  let open = false
  tip.showPopover = () => { open = true }
  tip.hidePopover = () => { open = false }
  tip.matches = ((s: string) => (s === ':popover-open' ? open : false)) as typeof tip.matches
  return () => open
}

test('#2040 Escape closes a tooltip shown by hover while focus is elsewhere', () => {
  vi.useFakeTimers()
  document.body.innerHTML = '<a href="#" id="t">link</a><div id="tip" popover="hint"></div><input id="other">'
  const isOpen = fakeTip('tip')
  const stop = tooltipTrigger(document.getElementById('t')!, { target: 'tip', delay: 0 })
  ;(document.getElementById('other') as HTMLElement).focus()
  document.getElementById('t')!.dispatchEvent(new PointerEvent('pointerenter'))
  vi.advanceTimersByTime(10)
  expect(isOpen()).toBe(true)
  key(document.activeElement!, 'Escape') // focus in the input, the pointer on the link
  expect(isOpen()).toBe(false)
  stop()
})

test('#2040 after it stops, the document keydown listener it added is removed', () => {
  document.body.innerHTML = '<a href="#" id="t">link</a><div id="tip" popover="hint"></div>'
  fakeTip('tip')
  const added: EventListenerOrEventListenerObject[] = [], removed: EventListenerOrEventListenerObject[] = []
  const add = vi.spyOn(document, 'addEventListener').mockImplementation((type, fn) => { if (type === 'keydown') added.push(fn) })
  const remove = vi.spyOn(document, 'removeEventListener').mockImplementation((type, fn) => { if (type === 'keydown') removed.push(fn) })
  const stop = tooltipTrigger(document.getElementById('t')!, { target: 'tip' })
  stop()
  add.mockRestore(); remove.mockRestore()
  expect(added).toHaveLength(1)
  expect(removed).toEqual(added) // the same callback (#2040 review)
})

test('#2040 review: stopping one trigger does not hide the tooltip another trigger of it reopened', () => {
  document.body.innerHTML = '<a href="#" id="t">t</a><a href="#" id="u">u</a><div id="tip" popover="hint"></div>'
  const isOpen = fakeTip('tip')
  const t = document.getElementById('t')!, u = document.getElementById('u')!
  const stopT = tooltipTrigger(t, { target: 'tip' }), stopU = tooltipTrigger(u, { target: 'tip' })
  t.dispatchEvent(new FocusEvent('focus'))
  t.dispatchEvent(new FocusEvent('blur'))
  u.dispatchEvent(new FocusEvent('focus')) // the other trigger shows it now
  expect(isOpen()).toBe(true)
  stopT()
  expect(isOpen()).toBe(true)
  stopU()
  expect(isOpen()).toBe(false)
})

test('#2040 stopping it while its tooltip is open hides the tooltip', () => {
  document.body.innerHTML = '<div data-tooltip-group><a href="#" id="t">link</a></div><div id="tip" popover="hint"></div><a href="#" id="u">u</a>'
  const isOpen = fakeTip('tip')
  const t = document.getElementById('t')!
  const stop = tooltipTrigger(t, { target: 'tip' })
  t.dispatchEvent(new FocusEvent('focus'))
  expect(isOpen()).toBe(true)
  t.remove(); stop()
  expect(isOpen()).toBe(false)
})
