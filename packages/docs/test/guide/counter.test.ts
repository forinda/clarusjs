// @vitest-environment happy-dom
// The testing guide's island example (/guide/testing): server HTML plus the island's browser code, no browser.
import { expect, test } from 'vitest'
import * as server from './counter.tscl?render'
import * as client from './counter.tscl'
import { mount } from './mount.ts'

test('counts up when clicked', async () => {
  const { host, unmount } = await mount(server, client, { start: 2 })
  const button = host.querySelector('button')!
  expect(button.textContent).toBe('Clicked 2 times')
  button.click()
  expect(button.textContent).toBe('Clicked 3 times')
  unmount()
})
