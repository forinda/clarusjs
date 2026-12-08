// @vitest-environment happy-dom
// #883 S1: the script runs on the server and again in the browser; the browser's run must end where the server's did.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const src = `<script>
  let n = state(0)
  const double = derived(() => n * 2)
  n++
  let items = state([1])
  items = [...items, 2]
  let first = state('a')
  const upper = derived(() => first.toUpperCase())
  first = 'b'
</script>
<div (click)="n = n + 1">{{ n }} {{ double }} {{ items.length }} {{ upper }}</div>`

test('#883: top-level writes apply once, and a derived reads the final state, on the server and after attach', async () => {
  const s = await importCode(compile(src, { file: 'r.tscl', target: 'server', clientUrl: '/r' }).code, 'resume-s')
  const c = await importCode(compile(src, { file: 'r.tscl', target: 'client' }).code, 'resume-c')
  document.body.innerHTML = s.render({})
  const div = () => document.querySelector('div')!.textContent!.trim()
  expect(div()).toBe('1 2 2 B')
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  c.attach(island, {}, parse(island.getAttribute('s')!))
  expect(div()).toBe('1 2 2 B')
  document.querySelector('div')!.click()
  expect(div()).toBe('2 4 2 B')
})

test('#883: a write under `if (browser)` is the browser\'s own, not undone by the server\'s values', async () => {
  const src = `<script>
  import { browser } from 'clarusjs/runtime'
  let can = state(false)
  if (browser) can = true
  let mode = state('server')
  mode = browser ? 'browser' : 'server'
  let n = state(0)
  n++
</script>
<p>{{ can }} {{ mode }} {{ n }}</p>`
  const s = await importCode(compile(src, { file: 'b.tscl', target: 'server', clientUrl: '/b' }).code, 'resume-bs')
  const c = await importCode(compile(src, { file: 'b.tscl', target: 'client' }).code, 'resume-bc')
  document.body.innerHTML = s.render({})
  // What a real server sends (happy-dom makes `browser` true for the server module too).
  c.attach(document.querySelector('cl-island')!, {}, { can: false, mode: 'server', n: 1 })
  expect(document.querySelector('p')!.textContent).toBe('true browser 1')
})
