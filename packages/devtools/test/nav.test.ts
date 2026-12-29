// @vitest-environment happy-dom
// #2057: the devtools host (<clarusjs-devtools>, appended to <body> by ui.ts mount()) across a fragment navigation
// whose region is the body (no data-cl-swap: the default), with the real swap() from clarusjs/runtime/fragments.ts.
import { expect, test, vi } from 'vitest'

vi.mock('../src/rpc.ts', () => ({ call: async () => ({}) }))

test('#2057 the devtools button and panel survive a fragment navigation that swaps the body', async () => {
  document.body.innerHTML = '<main><h1>A</h1></main>'
  const { mount } = await import('../src/ui.ts')
  mount()
  expect(document.querySelector('clarusjs-devtools')).toBeTruthy()
  const { swap } = await import('../../clarusjs/src/runtime/fragments.ts')
  const page = '<!doctype html><html><head><title>B</title></head><body><main><h1>B</h1></main></body></html>'
  await swap(new URL('/b/', location.href), async () => new Response(page, { headers: { 'content-type': 'text/html' } }), () => true)
  expect(document.querySelector('h1')?.textContent).toBe('B') // the swap happened
  expect(document.querySelector('clarusjs-devtools'), 'the devtools host left with the old body; mount() never runs again').toBeTruthy()
})

test('#2057 with the Vite DevTools dock (hub), the panel still hears page changes after a body-swap navigation', async () => {
  document.body.innerHTML = '<main><h1>A</h1></main>'
  document.querySelector('clarusjs-devtools')?.remove()
  const { mount } = await import('../src/ui.ts')
  mount({ hub: true })
  const { swap } = await import('../../clarusjs/src/runtime/fragments.ts')
  const page = '<!doctype html><html><head><title>B</title></head><body><main><h1>B</h1></main></body></html>'
  let changed = 0
  addEventListener('clarusjs-devtools:changed', () => changed++)
  await swap(new URL('/b/', location.href), async () => new Response(page, { headers: { 'content-type': 'text/html' } }), () => true)
  await new Promise((r) => setTimeout(r, 50))
  changed = 0
  document.querySelector('main')!.append(Object.assign(document.createElement('p'), { textContent: 'an island rendered' }))
  await new Promise((r) => setTimeout(r, 50))
  expect(changed, 'the MutationObserver watches the old, detached <body>').toBeGreaterThan(0)
})
