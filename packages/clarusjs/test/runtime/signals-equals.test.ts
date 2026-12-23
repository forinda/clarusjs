// #1109: stable(fn, equals) for derived(): readers are notified only when the new value isn't equal to the last one, by
// that function instead of Object.is. A wrapper around the derived's function, so the core runtime pays nothing for it.
import { expect, test } from 'vitest'
import { derived, effect, stable, state } from '../../src/runtime/signals.ts'

const sameIds = (a: { id: number }[], b: { id: number }[]) => a.length == b.length && a.every((x, i) => x.id == b[i]!.id)

test('a derived over stable() keeps its value, and its readers stay still, when the new one is equal', () => {
  const items = state([{ id: 1, done: false }, { id: 2, done: false }])
  const ids = derived(stable(() => items.get().map((x) => ({ id: x.id })), sameIds))
  let runs = 0
  effect(() => { ids.get(); runs++ })
  const first = ids.get()
  items.set([{ id: 1, done: true }, { id: 2, done: false }]) // same ids
  expect(runs).toBe(1)
  expect(ids.get()).toBe(first)
  items.set([...items.get(), { id: 3, done: false }])
  expect(runs).toBe(2)
  expect(ids.get().map((x) => x.id)).toEqual([1, 2, 3])
})

test('equals is first called once there is a value to compare with', () => {
  const calls: number[][] = []
  const n = state(1)
  const d = derived(stable(() => [n.get()], (a, b) => (calls.push(a), a[0] == b[0])))
  expect(d.get()).toEqual([1])
  expect(calls).toEqual([])
  n.set(2)
  expect(d.get()).toEqual([2])
  expect(calls).toEqual([[1]])
})

test('on the server (a request scope is active) stable() keeps nothing: a module\'s derived never hands one request another\'s value', () => {
  const g = globalThis as { __clScope?: unknown }
  g.__clScope = { busy: () => false, get: (_s: unknown, v: unknown) => v, set: () => false }
  try {
    const ids = derived(stable(() => [{ id: 1, owner: Math.random() }], (a, b) => a[0]!.id == b[0]!.id))
    const first = ids.get()
    expect(ids.get()).not.toBe(first) // equal by id, but each read is its own
  } finally { delete g.__clScope }
})

test('#1777 review: on the server, a derived over stable() is computed from the script\'s final state, as a plain derived is', async () => {
  const { compile } = await import('../../src/compiler/index.ts')
  const { importCode } = await import('../helpers.ts')
  const src = `<script lang="ts">\nimport { stable } from 'clarusjs/runtime'\nlet n = state(1)\nconst d = derived(stable(() => [n], (a, b) => a[0] === b[0]))\nn = 2\n</script>\n<p>{{ d[0] }}</p>\n`
  const { render } = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'stable-ssr')
  const html = await render({})
  expect(html).toContain('<p><!--[0-->2<!--]--></p>') // not 1, the value before n = 2
})
