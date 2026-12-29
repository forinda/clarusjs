// @vitest-environment happy-dom
// #2059: "Open in editor" asks Vite's middleware under the base, where Vite answers it.
import { expect, test, vi } from 'vitest'
import type { Bridge } from '../src/bridge.ts'

vi.mock('../src/rpc.ts', () => ({ call: async () => ({}) }))

test('#2059 Open in editor fetches /__open-in-editor under the base', async () => {
  vi.stubEnv('BASE_URL', '/docs/')
  const fetched: string[] = []
  vi.stubGlobal('fetch', async (url: string) => { fetched.push(String(url)); return new Response(null) })
  document.body.innerHTML = '<main></main>'
  const { mount } = await import('../src/ui.ts')
  mount()
  const dt = (globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools!
  dt.openInEditor('src/pages/index.tscl')
  expect(fetched).toEqual(['/docs/__open-in-editor?file=src%2Fpages%2Findex.tscl'])
})
