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

// #883 review: each case renders on the server and attaches in the browser; `out` is the text after attach.
async function after(script: string, body: string, id: string, sent?: Record<string, unknown>) {
  const src = `<script>\n${script}\n</script>\n<p>${body}</p>`
  const s = await importCode(compile(src, { file: `${id}.tscl`, target: 'server', clientUrl: `/${id}` }).code, `${id}-s`)
  const c = await importCode(compile(src, { file: `${id}.tscl`, target: 'client' }).code, `${id}-c`)
  document.body.innerHTML = s.render({})
  const server = document.querySelector('p')!.textContent!.trim()
  const island = document.querySelector('cl-island')!
  const { parse } = await import('../../src/runtime/serialize.ts')
  // `sent`: what a real server sends, where happy-dom makes `browser` (and window) true for the server module too.
  c.attach(island, {}, sent ?? parse(island.getAttribute('s')!))
  return { server, browser: document.querySelector('p')!.textContent!.trim() }
}

test('#883 review: a property named browser is not the flag: the write applies once', async () => {
  expect(await after("  const settings = { browser: true }\n  let n = state(0)\n  if (settings.browser) n++", '<b (click)="n++">{{ n }}</b>', 'rv1')).toEqual({ server: '1', browser: '1' })
})

test("#883 review: a write under typeof window is the browser's own", async () => {
  expect(await after("  let n = state(0)\n  if (typeof window !== 'undefined') n = 5", '<b (click)="n++">{{ n }}</b>', 'rv2', { n: 0 })).toMatchObject({ browser: '5' })
})

test("#883 review: a browser-only write stays the browser's when the state has another write too", async () => {
  expect(await after("  import { browser } from 'clarusjs/runtime'\n  let n = state(0)\n  n++\n  if (browser) n = 10", '<b (click)="n++">{{ n }}</b>', 'rv3', { n: 1 })).toMatchObject({ browser: '10' })
})

test('#883 review: a derived of a named function uses that function, not the one the name holds later', async () => {
  expect(await after("  let n = state(0)\n  let calculate = () => 1\n  const value = derived(calculate)\n  calculate = null\n  n++", '<b (click)="n++">{{ n }} {{ value }}</b>', 'rv4')).toEqual({ server: '1 1', browser: '1 1' })
})

test('#883 review: a derived that reads no written state keeps its value (and identity)', async () => {
  const src = "<script>\n  let n = state(0)\n  const key = derived(() => ({}))\n  const map = new Map([[key, 'found']])\n  n++\n</script>\n<p (click)=\"n++\">{{ n }} {{ map.get(key) }}</p>"
  const s = await importCode(compile(src, { file: 'rv5.tscl', target: 'server', clientUrl: '/rv5' }).code, 'rv5-s')
  document.body.innerHTML = s.render({})
  expect(document.querySelector('p')!.textContent!.trim()).toBe('1 found')
})

test('#883 review: a derived of a named function that reads written state is recomputed with that function', async () => {
  expect(await after("  let n = state(0)\n  const calculate = () => n * 10\n  const value = derived(calculate)\n  n++", '<b (click)="n++">{{ n }} {{ value }}</b>', 'rv6')).toEqual({ server: '1 10', browser: '1 10' })
})

test('#883 review: a derived whose own local shadows a written name keeps its identity', async () => {
  const src = "<script>\n  let n = state(0)\n  const key = derived(() => { const n = 5; return { n } })\n  const map = new Map([[key, 'found']])\n  n++\n</script>\n<p (click)=\"n++\">{{ n }} {{ map.get(key) }}</p>"
  const s = await importCode(compile(src, { file: 'rv7.tscl', target: 'server', clientUrl: '/rv7' }).code, 'rv7-s')
  document.body.innerHTML = s.render({})
  expect(document.querySelector('p')!.textContent!.trim()).toBe('1 found')
})

test('#883 review: states are restored together, so a derived never reads half of them', async () => {
  const script = "  let items = state(['a'])\n  let index = state(0)\n  items = [...items, 'b']\n  index++\n  const label = derived(() => items[index].toUpperCase())"
  expect(await after(script, '<b (click)="index = 0">{{ label }}</b>', 'rv8', { items: ['a', 'b'], index: 1 })).toEqual({ server: 'B', browser: 'B' })
})

test('#883 review: a plain variable the script changes is not state: a derived of it is not recomputed on the server', async () => {
  expect(await after("  let plain = 0\n  let n = state(0)\n  const value = derived(() => plain)\n  plain++", '<b (click)="n++">{{ value }}</b>', 'rv9')).toEqual({ server: '0', browser: '0' })
})

test("#883 review: a write under switch (typeof window) is the browser's own", async () => {
  expect(await after("  let n = state(0)\n  switch (typeof window) { case 'object': n = 5 }", '<b (click)="n++">{{ n }}</b>', 'rv10', { n: 0 })).toMatchObject({ browser: '5' })
})

test("#883 review: a write in a loop whose condition is the browser's is the browser's own", async () => {
  expect(await after("  let n = state(0)\n  while (typeof document !== 'undefined' && n < 3) n++", '<b (click)="n++">{{ n }}</b>', 'rv11', { n: 0 })).toMatchObject({ browser: '3' })
})

test('#883 review: a written shared() store counts as state: the server recomputes a derived of it', async () => {
  const { rewriteServer } = await import('../../src/compiler/script.ts')
  const out = rewriteServer("let items = shared(store)\nconst count = derived(() => items.length)\nitems = [...items, 'a']\n")
  expect(out).toMatch(/\ncount = \(\(\) => items\.length\)\(\)/)
})

test("#883 review: a for loop's initializer runs on both sides, even when its condition is the browser's", async () => {
  expect(await after("  import { browser } from 'clarusjs/runtime'\n  let n = state(0)\n  for (n++; browser && false;) {}", '<b (click)="n++">{{ n }}</b>', 'rv12', { n: 1 })).toMatchObject({ browser: '1' })
})

test('#883 review: a block-local name that shadows a state is not a write to it (the server keeps its derived as made)', async () => {
  const { rewriteServer } = await import('../../src/compiler/script.ts')
  const out = rewriteServer('let n = state(0)\nconst key = derived(() => ({ n }))\n{ let n = 0; n++ }\nfor (let n = 0; n < 1; n++) {}\ntry {} catch (n) { n = 1 }\n')
  expect(out).not.toMatch(/\nkey = /)
  expect(rewriteServer('let n = state(0)\nconst key = derived(() => n)\n{ let m = 0; m++; n++ }\n')).toMatch(/\nkey = \(\(\) => n\)\(\)/)
})
