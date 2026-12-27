// @vitest-environment happy-dom
// clarusjs/testing (#893): a component's server HTML in the document, its islands attached by the page's own loader,
// nested ones and [(x)] between them included; what it sends its parent, recorded.
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, strip } from 'clarusjs/testing'
import * as counter from './counter.tscl?render'
import * as panel from './panel.tscl?render'
import * as review from './review.tscl?render'
import * as starRating from './star-rating.tscl?render'

afterEach(cleanup)

test('render() attaches the island; rerender() gives it new props; unmount() stops it', async () => {
  const c = await render(counter, { props: { start: 2 } })
  const button = c.container.querySelector('button')!
  button.click()
  expect(button.textContent).toBe('Clicked 3 times')
  const p = await render(panel, { props: { title: 'Billing' }, slots: { default: '<p>Due</p>' }, options: { class: 'wide' } })
  expect(p.container.querySelector('section')!.classList.contains('wide')).toBe(true)
  await p.rerender({ title: 'Invoices' })
  expect(p.container.querySelector('h2')!.textContent).toBe('Invoices')
  p.unmount()
  expect(p.container.isConnected).toBe(false)
})

test('nested islands are wired as on a page: a child\'s two-way binding reaches its parent', async () => {
  const r = await render(review)
  r.container.querySelectorAll<HTMLButtonElement>('.stars button')[1]!.click()
  expect(r.container.querySelector('.score')!.textContent).toBe('Score: 2')
})

test('emitted() and models(): what the island sent its parent, by name, in order', async () => {
  const r = await render(starRating)
  const [one, , three] = r.container.querySelectorAll<HTMLButtonElement>('button')
  three!.click()
  one!.click()
  expect(r.emitted()).toEqual({ rate: [3, 1] })
  expect(r.models()).toEqual({ value: [3, 1] })
})

test('attach: false leaves the server HTML as it is; strip() takes the markers out, for snapshots', async () => {
  const r = await render(counter, { props: { start: 4 }, attach: false })
  expect(r.container.querySelector('cl-island')!.hasAttribute('data-cl-ready')).toBe(false)
  expect(strip(r.container.innerHTML)).toBe('<button class="counter">Clicked 4 times</button>')
})
