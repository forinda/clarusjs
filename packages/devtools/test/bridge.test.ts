// @vitest-environment happy-dom
// The bridge is plain data and promises (bridge.ts): a panel in another window (a browser extension's) can reach the
// page through messages. These pin that: answers survive structuredClone, and the panel reaches the page only through it.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import type { Bridge } from '../src/bridge.ts'

// The dev server's side (rpc.ts): no Vite here
vi.mock('../src/rpc.ts', () => ({ call: async (method: string) => method === 'components' ? { b2: 'src/components/b.tscl' } : null }))

test("the page's answers are plain data: they survive structuredClone (what postMessage sends)", async () => {
  document.body.innerHTML = '<main class="cl-c-a1"><cl-island c="counter" src="/src/components/counter.tscl" p="{&quot;start&quot;:2}" data-cl-ready><button class="cl-c-b2">2</button></cl-island></main>'
  document.head.innerHTML = '<title>Home</title><meta name="description" content="A page">'
  const { mount } = await import('../src/ui.ts')
  mount()
  const dt = (globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools!
  const page = await dt.page()
  expect(page.nodes.map((n) => [n.kind, n.file, n.depth])).toEqual([['component', undefined, 0], ['island', 'src/components/counter.tscl', 1]])
  expect(structuredClone(page)).toEqual(page)
  const head = await dt.head()
  expect(head?.search.title).toBe('Home')
  expect(structuredClone(head)).toEqual(head)
  // #1857 review: live state holding a function, and Map/Set props, cross as text read in the page's own window
  const island = document.querySelector('cl-island')! as Element & { __cl_hot?: () => Record<string, unknown> }
  island.__cl_hot = () => ({ onPick: () => 1, picked: new Map([['a', 1]]) })
  const live = await dt.page()
  expect(() => structuredClone(live)).not.toThrow()
  expect(live.nodes[1]!.island!.live).toBe('{"picked":{"a":1}}')
  // the selection is named by id, and kept on the page
  dt.choose(1)
  expect((await dt.page()).chosen).toBe(1)
})

test('the panel reaches the page only through the bridge: no parent.document, parent.location or parent listeners', () => {
  const dir = resolve(import.meta.dirname, '../panel/src/components')
  for (const file of readdirSync(dir)) {
    const text = readFileSync(resolve(dir, file), 'utf8')
    expect(text.match(/\bparent\.(?!location\b)\w+|\bparent\.location\b/g), file).toBeNull()
  }
})

test('#1997 navigate() goes only to a path on this site, however the path is written', async () => {
  const { mount } = await import('../src/ui.ts')
  mount()
  const dt = (globalThis as { __clarusjsDevtools?: Bridge }).__clarusjsDevtools!
  const assign = vi.fn()
  const real = location.assign
  Object.defineProperty(location, 'assign', { value: assign, configurable: true })
  try {
    for (const path of ['//evil.example/', '/\\evil.example/', '/\t/evil.example/', '/\n/evil.example/', 'https://evil.example/', 'javascript:alert(1)']) dt.navigate(path)
    expect(assign).not.toHaveBeenCalled()
    dt.navigate('/guide/?x=1#top')
    expect(assign).toHaveBeenCalledWith(new URL('/guide/?x=1#top', location.href).href)
  } finally {
    Object.defineProperty(location, 'assign', { value: real, configurable: true })
  }
})
