// @vitest-environment happy-dom
// #825: an island whose root is an @if chain, or another component, takes what its parent passes (id, data-*, aria-*)
// on the root it shows, in the browser too: it ships them for the roots it renders there.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2) }).code
let n = 0
async function mount(child: string, deps: Record<string, string> = {}) {
  const page = "@import my-child from './child.tscl'\n<main><my-child id=\"c1\" data-test=\"t\" aria-label=\"Toggle\" /></main>\n"
  const all = { ...deps, './child.tscl': server(child, 'child.tscl') }
  const p = await importCode(server(page, 'page.tscl'), `irf${n++}`, all, true)
  const c = await importCode(compile(child, { file: 'child.tscl', target: 'client', scope: 'ch' }).code, `irf${n++}`, deps)
  document.body.innerHTML = p.render({})
  await attachAll(document, async () => c)
}
const tick = () => new Promise((r) => setTimeout(r, 0))

test('#825: an island\'s @if root: the branch the browser renders keeps the passed attributes', async () => {
  await mount('<script lang="ts">\n  let open = state(false)\n</script>\n@if (open) {\n  <button type="button" class="o" (click)="open = false">open</button>\n} @else {\n  <button type="button" class="c" (click)="open = true">closed</button>\n}\n')
  const b = () => document.querySelector('button')!
  expect(b().className).toContain('c')
  expect([b().id, b().dataset.test, b().getAttribute('aria-label')]).toEqual(['c1', 't', 'Toggle'])
  b().click(); await tick()
  expect(b().className).toContain('o')
  expect([b().id, b().dataset.test, b().getAttribute('aria-label')]).toEqual(['c1', 't', 'Toggle'])
})

test('#825: an island whose root is a component: the passed attributes reach that component\'s root, re-rendered too', async () => {
  const inner = '@input n: number = 0\n<output class="inner">{{ n }}</output>\n'
  const deps = { './inner.tscl': server(inner, 'inner.tscl'), './inner.tscl?render': server(inner, 'inner.tscl') }
  await mount('<script lang="ts">\n  import InnerOut from \'./inner.tscl\'\n  let n = state(0)\n</script>\n<inner-out [n]="n" (click)="n++" />\n', deps)
  const o = () => document.querySelector('output')!
  expect([o().id, o().dataset.test, o().textContent]).toEqual(['c1', 't', '0'])
  o().click(); await tick()
  expect([o().id, o().dataset.test, o().textContent]).toEqual(['c1', 't', '1'])
})
