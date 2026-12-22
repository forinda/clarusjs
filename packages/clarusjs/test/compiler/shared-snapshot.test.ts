// #1717: on the server shared(x) renders from a copy of x.initial, so a render can't change what the next request sees.
// A store that keeps its actions in its state (Zustand's getState()) holds functions, which structuredClone refuses:
// the copy keeps them by reference, and copies the data around them.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { snapshot } from '../../src/runtime/server.ts'
import { importCode, unscoped } from '../helpers.ts'

test('#1717: shared() over a store whose state holds functions renders on the server', async () => {
  const source = `<script lang="ts">
  const store = { initial: { tasks: [{ id: 'a', title: 'Write' }], add(t: string) { return t } }, get: () => store.initial, set() {}, subscribe: () => () => {} }
  const tasks = shared(store)
</script>
<ul>@for (t of tasks.tasks; track t.id) {<li>{{ t.title }}</li>}</ul>
`
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'shared-snap-s')
  expect(unscoped(await s.render({})).replace(/<!--.*?-->/g, '')).toContain('<li>Write</li>')
})

test('#1717: snapshot() copies data, keeps functions by reference and keeps cycles', () => {
  const add = () => 1
  const tasks = [{ id: 'a', at: new Date(0) }]
  const v: { tasks: typeof tasks; add: typeof add; self?: unknown } = { tasks, add }
  v.self = v
  const c = snapshot(v)
  expect(c).not.toBe(v)
  expect(c.tasks).not.toBe(tasks)
  expect(c.tasks[0]).toEqual({ id: 'a', at: new Date(0) })
  expect(c.tasks[0]!.at).not.toBe(tasks[0]!.at)
  expect(c.add).toBe(add)
  expect(c.self).toBe(c)
  // what structuredClone takes is copied by it, as before
  const m = new Map([['k', { n: 1 }]])
  expect(snapshot(m)).not.toBe(m)
  expect(snapshot(m).get('k')).toEqual({ n: 1 })
})

// #1717 review: nothing mutable is shared between requests. A Map or Set structuredClone refuses (it holds a function)
// is rebuilt around its entries; any other value it refuses is an error naming it, never the store's own object.
test('#1717 review: Maps and Sets holding functions are copied; other uncopyable values are refused, not shared', () => {
  const fn = () => 1
  const m = new Map<string, unknown>([['a', { n: 1, fn }]])
  const s = new Set<unknown>([fn, { n: 2 }])
  const c = snapshot({ m, s })
  expect(c.m).not.toBe(m)
  expect(c.m.get('a')).not.toBe(m.get('a'))
  expect((c.m.get('a') as { fn: unknown }).fn).toBe(fn)
  expect(c.s).not.toBe(s)
  expect([...c.s][0]).toBe(fn)
  expect([...c.s][1]).toEqual({ n: 2 })
  class Store { act = () => 1 }
  expect(() => snapshot({ store: new Store() })).toThrow(/shared\(\).*Store/)
})

// #1730 review: the copy around functions keeps identity, length and own keys as the original has them
test('#1717: snapshot() keeps a repeated Date one value, sparse arrays their length, and an own __proto__ key', () => {
  const key = new Date(0)
  const copy = snapshot({ key, values: new Map([[key, 'found']]), act() {} })
  expect(copy.key).not.toBe(key)
  expect(copy.values.get(copy.key)).toBe('found')
  const slots = snapshot({ slots: new Array(3), tail: [1, , ,], act() {} })
  expect(slots.slots.length).toBe(3)
  expect(slots.tail.length).toBe(3)
  const parsed = JSON.parse('{"__proto__": {"x": 1}, "y": 2}')
  const own = snapshot({ parsed, act() {} })
  expect(Object.getPrototypeOf(own.parsed)).toBe(Object.prototype)
  expect(Object.hasOwn(own.parsed, '__proto__')).toBe(true)
  expect((own.parsed as { x?: number }).x).toBeUndefined()
})

// #1730 review: structuredClone keeps a SharedArrayBuffer's memory shared, so a render could change the next request's
// starting value: shared memory is refused, held directly, in a view, or with no function in the store at all
test('#1717: snapshot() refuses shared memory instead of sharing it between requests', () => {
  const sab = new SharedArrayBuffer(1)
  for (const v of [{ bytes: new Uint8Array(sab), act() {} }, { bytes: new Uint8Array(sab) }, { buf: sab }, { list: [new DataView(sab)] }])
    expect(() => snapshot(v)).toThrow(/SharedArrayBuffer.*can't be copied/)
  expect(snapshot({ bytes: new Uint8Array([1]) }).bytes[0]).toBe(1) // ordinary memory is copied
})
