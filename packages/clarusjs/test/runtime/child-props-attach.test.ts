// @vitest-environment happy-dom
// #1134: an island whose state differs at attach from what the server rendered (seeded in an effect) passes the new
// value to a child island too, not only to a stateless child: the child attaches with the browser's props.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = ''; delete (globalThis as any).__cl_seed })

const islandV = `<script lang="ts">
  const { v = '' } = defProps<{ v?: string }>()
  let clicks = state(0)
</script>
<p class="island" (click)="clicks++">island child: {{ v }} ({{ clicks }})</p>`
const badge = `<script lang="ts">
  const { v = '' } = defProps<{ v?: string }>()
</script>
<p class="badge">stateless child: {{ v }}</p>`
const page = `<script lang="ts">
  let theme = state('server')
  effect(() => { if (globalThis.__cl_seed) theme = 'browser' })
</script>
<div>
  <p class="own">own: {{ theme }}</p>
  <static-badge-v [v]="theme" />
  <island-v [v]="theme" />
  <button class="set" (click)="theme = 'clicked'">set</button>
</div>`

const components = { 'static-badge-v': './badge.tscl', 'island-v': './island-v.tscl' }
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}` }).code
const deps = {
  './badge.tscl': server(badge, 'badge.tscl'), './badge.tscl?render': server(badge, 'badge.tscl'),
  './island-v.tscl': server(islandV, 'island-v.tscl'), './island-v.tscl?render': server(islandV, 'island-v.tscl'),
}
const text = (sel: string) => document.querySelector(sel)!.textContent

async function mount(order: 'parent-first' | 'child-first') {
  const s = await importCode(compile(page, { file: 'page.tscl', target: 'server', clientUrl: '/page.tscl', components }).code, `cpa-s-${order}`, deps)
  document.body.innerHTML = s.render({})
  expect(text('.own')).toBe('own: server')
  expect(text('.island')).toBe('island child: server (0)')
  ;(globalThis as any).__cl_seed = true // what \`browser\` is in a real page (happy-dom renders the server's HTML here too)
  const pc = await importCode(compile(page, { file: 'page.tscl', target: 'client', components }).code, `cpa-pc-${order}`, deps)
  const ic = await importCode(compile(islandV, { file: 'island-v.tscl', target: 'client' }).code, `cpa-ic-${order}`)
  // The child's module arrives before or after the parent's.
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
  await attachAll(document, async (src) => {
    if (src === '/page.tscl') { await delay(order === 'parent-first' ? 0 : 20); return pc }
    await delay(order === 'parent-first' ? 20 : 0)
    return ic
  })
}

for (const order of ['parent-first', 'child-first'] as const) {
  test(`#1134: a child island attaches with the parent's browser value, not the server's (${order})`, async () => {
    await mount(order)
    expect(text('.own')).toBe('own: browser')
    expect(text('.badge')).toBe('stateless child: browser')
    expect(text('.island')).toBe('island child: browser (0)')
    ;(document.querySelector('.island') as HTMLElement).click() // attached and wired, its state its own
    expect(text('.island')).toBe('island child: browser (1)')
    ;(document.querySelector('.set') as HTMLElement).click() // later changes still arrive, state kept
    expect(text('.island')).toBe('island child: clicked (1)')
  })
}
