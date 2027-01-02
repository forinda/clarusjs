// @vitest-environment happy-dom
// #2186: happy-dom has no document.getAnimations, which @transition reads to wait for a branch's animations: render()
// supplies one that finds none, so a transition in a test neither fails the run nor waits out its 5 s cap.
import { afterEach, expect, test } from 'vitest'
import { cleanup, render } from '../../src/testing.ts'

afterEach(cleanup)

test('render() gives happy-dom a getAnimations that finds none, and keeps a real one', async () => {
  delete (document as { getAnimations?: unknown }).getAnimations
  await render({ render: () => '<p>x</p>' } as never, { attach: false })
  expect((document as { getAnimations(): unknown[] }).getAnimations()).toEqual([])
  const own = () => ['a']
  ;(document as { getAnimations?: unknown }).getAnimations = own
  await render({ render: () => '<p>y</p>' } as never, { attach: false })
  expect((document as { getAnimations?: unknown }).getAnimations).toBe(own)
})
