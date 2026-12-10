// @vitest-environment happy-dom
// #1299 (#839 P3/C6, #885 B8): what an effect creates while it runs is its own, stopped before its next run and when it
// stops; what a handler creates belongs to the island, branch or row the handler is in.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { effect, onDispose, scope, state } from '../../src/runtime/signals.ts'
import { importCode } from '../helpers.ts'

const g = globalThis as { __runs?: number; __live?: number; reportError?: (e: unknown) => void }
const errors: unknown[] = []
g.reportError = (e) => { errors.push(e) } // happy-dom has none; a handler's error shows in the test
afterEach(() => { document.body.innerHTML = ''; delete g.__runs; delete g.__live; expect(errors.splice(0)).toEqual([]) })

test('an effect created inside another stops when the outer one runs again, and when it stops (no pile-up)', () => {
  const outer = state(0)
  const inner = state(0)
  const runs: string[] = []
  const stop = scope(() => {
    effect(() => {
      const o = outer.get()
      effect(() => { runs.push(`${o}:${inner.get()}`) })
    })
  })
  outer.set(1)
  outer.set(2)
  runs.length = 0
  inner.set(1)
  expect(runs).toEqual(['2:1']) // one inner effect, the latest outer run's; before, one per outer run
  stop()
  inner.set(2)
  expect(runs).toEqual(['2:1'])
})

test('onDispose inside an effect runs before its next run and when it stops', () => {
  const n = state(0)
  const log: string[] = []
  const stop = scope(() => {
    effect(() => {
      const v = n.get()
      onDispose(() => log.push(`gone ${v}`))
    })
  })
  n.set(1)
  expect(log).toEqual(['gone 0'])
  stop()
  expect(log).toEqual(['gone 0', 'gone 1'])
})

const island = `<script>
  import { onDispose } from 'clarusjs/runtime'
  let show = state(true)
  let ticks = state(0)
  let rows = state([1, 2])
  function watch() { effect(() => { const t = ticks; globalThis.__runs = (globalThis.__runs ?? 0) + 1; onDispose(() => { globalThis.__live = 0 }) }) }
  function live() { globalThis.__live = (globalThis.__live ?? 0) + 1; onDispose(() => { globalThis.__live-- }) }
</script>
<div>
  <button type="button" class="watch" (click)="watch()">watch</button>
  <button type="button" class="tick" (click)="ticks++">tick</button>
  <button type="button" class="toggle" (click)="show = !show">toggle</button>
  <button type="button" class="drop" (click)="rows = rows.slice(1)">drop</button>
  @if (show && ticks >= 0) { <button type="button" class="in-branch" (click)="live()">live</button> }
  <ul>@for (r of rows; track r) { <li><button type="button" class="in-row" (click)="live()">{{ r }}</button></li> }</ul>
</div>`

async function mount(name: string) {
  const s = await importCode(compile(island, { file: 'own.tscl', target: 'server', clientUrl: '/own.tscl' }).code, `${name}-s`)
  document.body.innerHTML = s.render({})
  const c = await importCode(compile(island, { file: 'own.tscl', target: 'client' }).code, `${name}-c`)
  await attachAll(document, async () => c)
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()

test('an effect a handler starts belongs to the island: it stops when the island leaves the page', async () => {
  await mount('own1')
  click('.watch')
  click('.tick')
  expect(g.__runs).toBe(2)
  g.__live = 1
  document.querySelector('cl-island')!.remove()
  await attachAll(document) // releases islands no longer in the document
  expect(g.__live).toBe(0) // the effect stopped, and what it held went with it
})

test('what a handler in an @if branch or a @for row creates ends with that branch or row', async () => {
  await mount('own2')
  click('.in-branch')
  click('.in-row')
  expect(g.__live).toBe(2)
  click('.toggle') // the branch goes
  expect(g.__live).toBe(1)
  click('.drop') // the first row goes
  expect(g.__live).toBe(0)
})

test('an @if toggled many times keeps its branch while it shows, and the block keeps working', async () => {
  await mount('own3')
  for (let i = 0; i < 6; i++) click('.toggle')
  click('.tick') // the @if's effect re-ran for nothing else; the branch is still wired
  click('.in-branch')
  expect(g.__live).toBe(1)
})
