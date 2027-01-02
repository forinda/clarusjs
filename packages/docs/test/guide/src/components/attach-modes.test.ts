// @vitest-environment happy-dom
// #2197: render(c, { attach: 'modes' }) keeps each island's attach mode, so the page loader's own schedule runs it:
// an attach="interaction" island stays unwired until it's used, then the use is replayed. attach() forces the rest
// (attach="visible": happy-dom never reports an element in view).
import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from 'clarusjs/testing'
import * as lazyCounters from './lazy-counters.tscl?render'

afterEach(cleanup)

test('an interaction island attaches on its first use, the click replayed; visible waits for attach()', async () => {
  const { container, attach } = await render(lazyCounters, { attach: 'modes' })
  const [first, second] = container.querySelectorAll<HTMLButtonElement>('button.counter')
  const islands = container.querySelectorAll('cl-island')
  expect([...islands].map((i) => i.hasAttribute('data-cl-ready'))).toEqual([false, false])
  first!.click()
  await expect.poll(() => first!.textContent).toBe('Clicked 2 times')
  await attach()
  const visible = container.querySelectorAll<HTMLButtonElement>('button.counter')[1]!
  expect(visible).not.toBe(second)
  visible.click()
  expect(visible.textContent).toBe('Clicked 6 times')
})

test('attach: true (the default) still attaches every island at once', async () => {
  const { container } = await render(lazyCounters)
  const buttons = container.querySelectorAll<HTMLButtonElement>('button.counter')
  buttons[1]!.click()
  expect(buttons[1]!.textContent).toBe('Clicked 6 times')
})
