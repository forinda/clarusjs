// @vitest-environment happy-dom
// The testing guide's mount helper (/guide/testing): slots and render options reach the server render, and update
// (typed as callable when attach gives one) passes new props, as a parent re-rendering the island would.
import { expect, test } from 'vitest'
import * as server from './panel.tscl?render'
import * as client from './panel.tscl'
import { mount } from './mount.ts'

test('mount passes slots and render options to render; update gives the island new props', async () => {
  const { host, update, unmount } = await mount(server, client, { title: 'Billing' }, { default: '<p>Due in 3 days</p>' }, { class: 'wide' })
  expect(host.querySelector('section')!.classList.contains('wide')).toBe(true)
  expect(host.querySelector('p')!.textContent).toBe('Due in 3 days')
  update?.({ title: 'Invoices' })
  expect(host.querySelector('h2')!.textContent).toBe('Invoices')
  unmount()
})
