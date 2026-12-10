// @vitest-environment happy-dom
// #1311 review: what an effect or a @for row owns is released when its setup throws, and every cleanup runs when one
// throws; a model's write and its event are one batch.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { effect, onDispose, scope, state } from '../../src/runtime/signals.ts'
import { importCode } from '../helpers.ts'

const g = globalThis as { __tick?: ReturnType<typeof state<number>>; __seen?: number[]; reportError?: (e: unknown) => void }
const reported: unknown[] = []
g.reportError = (e) => { reported.push(e) }
afterEach(() => { document.body.innerHTML = ''; delete g.__tick; delete g.__seen; reported.length = 0 })

test('a @for whose second row throws while attaching leaves no effect of the first row behind', async () => {
  g.__tick = state(0)
  g.__seen = []
  const src = `<script>let items = state([1, 2])</script>
<ul>@for (item of items; track item) {<li>{{ (globalThis.__seen.push(globalThis.__tick.get()), item === 2 ? (() => { throw Error('row') })() : item) }}</li>}</ul>`
  const s = await importCode(compile(src, { file: 'rowfail.tscl', target: 'server', clientUrl: '/rowfail.tscl' }).code, 'rowfail-s')
  g.__tick = state(0) // the server render read one; the browser's is fresh
  const html = (() => { try { return s.render({}) } catch { return '' } })()
  document.body.innerHTML = html || `<cl-island c="rowfail" src="/rowfail.tscl"><ul><!--[f0--><!--[r--><li><!--[0-->1<!--]--></li><!--]--><!--[r--><li><!--[0-->2<!--]--></li><!--]--><!--]--></ul></cl-island>`
  const c = await importCode(compile(src, { file: 'rowfail.tscl', target: 'client' }).code, 'rowfail-c')
  await attachAll(document, async () => c)
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-error')).toBe(true)
  g.__seen = []
  g.__tick.set(1)
  expect(g.__seen).toEqual([]) // row 1's text effect was stopped with the failed attach
})

test('an effect\'s run cleanups all run when one throws, and the first error comes after', () => {
  const src = state(0)
  const inner: number[] = []
  const log: string[] = []
  const stop = scope(() => {
    effect(() => {
      effect(() => { inner.push(src.get()) })
      onDispose(() => { throw Error('cleanup') })
      return () => { log.push('returned cleanup') }
    })
  })
  expect(() => stop()).toThrow('cleanup')
  expect(log).toEqual(['returned cleanup'])
  inner.length = 0
  src.set(1)
  expect(inner).toEqual([]) // the inner effect stopped too
})

test('an effect whose first run throws releases what that run created', () => {
  const src = state(0)
  const inner: number[] = []
  let released = 0
  expect(() => scope(() => {
    effect(() => {
      effect(() => { inner.push(src.get()) })
      onDispose(() => { released++ })
      throw Error('setup')
    })
  })).toThrow('setup')
  expect(released).toBe(1)
  inner.length = 0
  src.set(1)
  expect(inner).toEqual([])
})

// A child writes its @model after an await (no event batch); the parent clamps the value in an effect. The parent's
// answer must win in the child too.
const counter = `<script lang="ts">
  let n = defModel<number>(() => 0)
  async function bump() { await null; n = 2 }
</script>
<div><button type="button" class="bump" (click)="bump()">+</button><span class="own">{{ n }}</span></div>
`
const clamp = `@import counter from './counter.tscl'
<script>
  let v = state(0)
  effect(() => { if (v > 1) v = 1 })
</script>
<div><counter [(n)]="v" /><p class="parent">{{ v }}</p></div>
`

test('a @model written after an await, which the parent changes as it takes it: the parent\'s value wins in the child', async () => {
  const server = compile(counter, { file: 'counter.tscl', target: 'server', clientUrl: '/counter.js' }).code
  const deps = { './counter.tscl': server, './counter.tscl?render': server }
  const s = await importCode(compile(clamp, { file: 'clamp.tscl', target: 'server', clientUrl: '/clamp.js' }).code, 'rv-m-s', deps)
  const pc = await importCode(compile(clamp, { file: 'clamp.tscl', target: 'client' }).code, 'rv-m-pc', deps)
  const cc = await importCode(compile(counter, { file: 'counter.tscl', target: 'client' }).code, 'rv-m-cc')
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/clamp.js' ? pc : cc))
  ;(document.querySelector('.bump') as HTMLElement).click()
  await new Promise((r) => setTimeout(r, 0))
  expect(document.querySelector('.parent')!.textContent).toBe('1')
  expect(document.querySelector('.own')!.textContent).toBe('1')
})
