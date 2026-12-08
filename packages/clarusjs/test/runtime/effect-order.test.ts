// @vitest-environment happy-dom
// #885 B1: an effect that re-ran moved behind the effects it created, so a branch's text ran before its @if removed it.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { effect, state } from '../../src/runtime/signals.ts'
import { importCode } from '../helpers.ts'

test('#885: subscribers run in the order they first subscribed, even after one re-runs', () => {
  const a = state(0)
  const b = state(0)
  const log: string[] = []
  effect(() => { a.get(); b.get(); log.push('A') })
  effect(() => { a.get(); log.push('B') })
  b.set(1) // A re-runs
  log.length = 0
  a.set(1)
  expect(log).toEqual(['A', 'B'])
})

test('#885: an @if reading two signals, one changed before: clearing the other removes the branch, no error', async () => {
  const src = `<script>
  let user = state({ name: 'ada' })
  let n = state(1)
</script>
<div>
  <button class="n" (click)="n = n + 1">n</button>
  <button class="u" (click)="user = null">u</button>
  @if (user && n > 0) { <p>{{ user.name }}</p> }
</div>`
  const s = await importCode(compile(src, { file: 'z.tscl', target: 'server', clientUrl: '/z' }).code, 'zombie-s')
  const c = await importCode(compile(src, { file: 'z.tscl', target: 'client' }).code, 'zombie-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  const errors: unknown[] = []
  const click = (sel: string) => { try { (document.querySelector(sel) as HTMLElement).click() } catch (e) { errors.push(e) } }
  window.addEventListener('error', (e) => errors.push(e.error))
  click('.n')
  click('.u')
  expect(errors).toEqual([])
  expect(document.querySelector('p')).toBe(null)
})
