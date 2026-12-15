// @vitest-environment happy-dom
// #1484: a stateful child inside an island's re-rendered region is rendered in the browser through its server
// render(), which runs its script: its effect() and onDispose() ran inside the region's effect, once per parent
// re-render. Only the real island's attach runs them: once, and its cleanups when the island is released. In the
// browser that render imports clarusjs/runtime as the plugin's render runtime (#833), used here as the browser does.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { resolve } from 'node:path'
import clarusjs from '../../src/vite/plugin.ts'
import { importCode } from '../helpers.ts'

type Counts = { runs: number; cleans: number; gone: number }
const g = globalThis as { __cl_c?: Counts }
afterEach(() => { document.body.innerHTML = ''; delete g.__cl_c })

const child = `<script lang="ts">
  import { onDispose } from 'clarusjs/runtime'
  const { v = '' } = defProps<{ v?: string }>()
  let clicks = state(0)
  effect(() => { globalThis.__cl_c.runs++; return () => { globalThis.__cl_c.cleans++ } })
  onDispose(() => { globalThis.__cl_c.gone++ })
</script>
<p class="child" (click)="clicks++">{{ v }} ({{ clicks }})</p>`
const page = `<script lang="ts">
  let v = state('a')
  let show = state(true)
</script>
<div>
  <button class="set" (click)="v = v + 'a'">set</button>
  <button class="tog" (click)="show = !show">tog</button>
  @if (show) {
  <child-x [v]="v" />
  }
</div>`

const components = { 'child-x': './child.tscl' }
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}` }).code
// The plugin's module for a ?render module's clarusjs/runtime import, re-exporting the real runtime.
const load = (clarusjs().load as { handler(this: object, id: string): string }).handler
const renderRuntime = load.call({}, '\0cl-render-runtime:' + resolve(import.meta.dirname, '../../src/runtime/index.ts'))
const render = server(child, 'child.tscl').replace("from 'clarusjs/runtime'", "from './render-runtime'").replace("from 'clarusjs/runtime'", "from './render-runtime'")
const deps = { './child.tscl': server(child, 'child.tscl'), './child.tscl?render': render, './render-runtime': renderRuntime }
const $ = (s: string) => document.querySelector(s) as HTMLElement
const click = (s: string) => $(s).dispatchEvent(new MouseEvent('click', { bubbles: true }))
const tick = () => new Promise((r) => setTimeout(r, 0))

test("#1484: a child island's effect and onDispose run with its attach, not with each parent re-render", async () => {
  g.__cl_c = { runs: 0, cleans: 0, gone: 0 }
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/page.tscl', components }).code, 'rcs-s', deps)
  document.body.innerHTML = s.render({})
  g.__cl_c = { runs: 0, cleans: 0, gone: 0 } // the server render's own runs don't count
  const pc = await importCode(compile(page, { file: 'page.tscl', target: 'client', components }).code, 'rcs-pc', deps)
  const cc = await importCode(compile(child, { file: 'child.tscl', target: 'client' }).code, 'rcs-cc')
  await attachAll(document, async (src) => (src === '/page.tscl' ? pc : cc))
  await tick()
  expect($('.child').textContent).toBe('a (0)')
  expect(g.__cl_c).toEqual({ runs: 1, cleans: 0, gone: 0 })
  click('.set')
  click('.set')
  await tick()
  expect($('.child').textContent).toBe('aaa (0)')
  expect(g.__cl_c).toEqual({ runs: 1, cleans: 0, gone: 0 })
  click('.tog') // the island is released: its cleanups run once
  await tick()
  expect($('.child')).toBeNull()
  expect(g.__cl_c).toEqual({ runs: 1, cleans: 1, gone: 1 })
  click('.tog') // the branch's HTML renders the child in the browser: only the new island's attach runs its script
  await tick()
  await tick()
  expect($('.child').textContent).toBe('aaa (0)')
  expect(g.__cl_c).toEqual({ runs: 2, cleans: 1, gone: 1 })
})
