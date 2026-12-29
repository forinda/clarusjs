// @vitest-environment happy-dom
// #2058: the page side (src/ui.ts) asks again for a component list it failed to get.
import { expect, test, vi } from 'vitest'
import type { Bridge } from '../src/bridge.ts'

let fail = true
vi.mock('../src/rpc.ts', () => ({
  call: async (method: string) => {
    if (method !== 'components') return null
    if (fail) throw new Error('server restarting')
    return { b2: 'src/components/b.tscl' }
  },
}))

test('#2058 a components call that failed once (dev server restarting) is asked again: the tree names files afterwards', async () => {
  document.body.innerHTML = '<main><section class="cl-c-b2">b</section></main>'
  const { mount } = await import('../src/ui.ts')
  mount()
  const dt = (globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools!
  fail = true
  await dt.page()
  fail = false // the server is back; the panel's Retry (or the next change) asks again
  const again = await dt.page()
  expect(again.nodes.map((n) => n.file)).toEqual(['src/components/b.tscl'])
})
