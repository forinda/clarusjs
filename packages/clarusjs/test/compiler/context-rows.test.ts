// @vitest-environment happy-dom
// #864: @for rows and @if branches an island renders inside another island's slot read the context at their place
// (what that island provides), as region() content does (#465).
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const menu = "@input id: string\n<script>\n  let open = state(false)\n  provide('menu', { id })\n</script>\n<div (click)=\"open = !open\"><slot /></div>\n"
const item = '@input l: string\n@context menu: { id: string }\n<p class="item">{{ menu.id }}:{{ l }}</p>\n'
const app = `@import uiMenu from './menu.tscl'
@import uiItem from './item.tscl'
<script>
  let items = state(['a'])
  let show = state(false)
</script>
<div>
<button id="add" (click)="items = [...items, 'b']">add</button>
<button id="tog" (click)="show = !show">tog</button>
<uiMenu id="m1">
  @for (it of items; track it) { <uiItem [l]="it" /> }
  @if (show) { <uiItem l="c" /> }
</uiMenu>
</div>
`

test('#864: rows and branches added in the browser read the context of the island around them', async () => {
  const itemS = compile(item, { file: 'item.tscl', target: 'server', clientUrl: '/item.js' }).code
  const menuS = compile(menu, { file: 'menu.tscl', target: 'server', clientUrl: '/menu.js' }).code
  const menuC = await importCode(compile(menu, { file: 'menu.tscl', target: 'client' }).code, 'cxr-mc')
  const s = await importCode(compile(app, { file: 'app.tscl', target: 'server', clientUrl: '/app.js' }).code, 'cxr-s', { './menu.tscl': menuS, './item.tscl': itemS })
  const c = await importCode(compile(app, { file: 'app.tscl', target: 'client' }).code, 'cxr-c', { './menu.tscl?render': menuS, './item.tscl?render': itemS })
  document.body.innerHTML = s.render({})
  const items = () => [...document.querySelectorAll('.item')].map((p) => p.textContent).join(' ')
  expect(items()).toBe('m1:a')
  const errors: unknown[] = []
  const onError = (e: ErrorEvent) => errors.push(e.error)
  window.addEventListener('error', onError)
  await attachAll(document, async (src) => (src === '/menu.js' ? menuC : c))
  ;(document.querySelector('#add') as HTMLElement).click()
  ;(document.querySelector('#tog') as HTMLElement).click()
  window.removeEventListener('error', onError)
  expect(errors).toEqual([])
  expect(items()).toBe('m1:a m1:b m1:c')
})

test('#864: a branch under @transition reads the context at its place too', async () => {
  const src = app.replace("@if (show) { <uiItem l=\"c\" /> }", "@transition { @if (show) { <uiItem l=\"c\" /> } }")
  const itemS = compile(item, { file: 'item.tscl', target: 'server', clientUrl: '/item.js' }).code
  const menuS = compile(menu, { file: 'menu.tscl', target: 'server', clientUrl: '/menu.js' }).code
  const menuC = await importCode(compile(menu, { file: 'menu.tscl', target: 'client' }).code, 'cxt-mc')
  const s = await importCode(compile(src, { file: 'app.tscl', target: 'server', clientUrl: '/app.js' }).code, 'cxt-s', { './menu.tscl': menuS, './item.tscl': itemS })
  const c = await importCode(compile(src, { file: 'app.tscl', target: 'client' }).code, 'cxt-c', { './menu.tscl?render': menuS, './item.tscl?render': itemS })
  document.body.innerHTML = s.render({})
  ;(document as { getAnimations?: () => Animation[] }).getAnimations ??= () => [] // happy-dom has none
  await attachAll(document, async (url) => (url === '/menu.js' ? menuC : c))
  ;(document.querySelector('#tog') as HTMLElement).click()
  expect([...document.querySelectorAll('.item')].map((p) => p.textContent).join(' ')).toBe('m1:a m1:c')
})

test('#864 review: a row reading $count, added in the browser, gets the count (the 4th argument is the row\'s place)', async () => {
  const src = '<script>\n  let items = state([\'a\'])\n</script>\n<div><button (click)="items = [...items, \'b\']">add</button>@for (it of items; track it) { <p class="row">{{ it }}/{{ $count.toFixed(0) }}</p> }</div>\n'
  const s = await importCode(compile(src, { file: 'list.tscl', target: 'server', clientUrl: '/list.js' }).code, 'cnt-s')
  const c = await importCode(compile(src, { file: 'list.tscl', target: 'client' }).code, 'cnt-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  ;(document.querySelector('button') as HTMLElement).click()
  expect([...document.querySelectorAll('.row')].map((p) => p.textContent)).toEqual(['a/2', 'b/2'])
})
