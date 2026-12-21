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
