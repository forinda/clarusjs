// @vitest-environment happy-dom
// A keyed @for whose rows hold a child island with slot content and an event (a menu per row): a row added between
// two others goes there, with and without moveBefore. (ui-site's row-actions demo found a row left at the end: there,
// the row's <menu-trigger> reads the "menu" context, which a row the browser renders doesn't get; still open.)
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const menu = `<script lang="ts">
  const props = defProps<{ id: string }>()
  const emit = defEvents<{ select: string }>()
</script>
<div><button class="t" (click)="emit('select', 'dup')">{{ props.id }}</button><slot /></div>
`
const list = `@import menu from './menu.tscl'
<script>
  let files = state([{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 3, name: 'c' }])
  let next = 4
  function dup(f) { const at = files.indexOf(f); files = [...files.slice(0, at + 1), { id: next++, name: f.name + '2' }, ...files.slice(at + 1)] }
</script>
<ul>
  @for (f of files; track f.id) {
    <li><span>{{ f.name }}</span><menu [id]="'m' + f.id" (select)="dup(f)"><b>{{ f.name }}!</b></menu></li>
  } @empty {
    <li>none</li>
  }
</ul><button class="go" (click)="dup(files[1])">go</button>
`

for (const withMoveBefore of [false, true]) test(`a row added between rows that hold child islands goes between them${withMoveBefore ? ', with moveBefore (Chromium)' : ''}`, async () => {
  const proto = Element.prototype as unknown as { moveBefore?: (this: Element, n: Node, ref: Node | null) => void }
  if (withMoveBefore) proto.moveBefore = function (this: Element, n: Node, ref: Node | null) { this.insertBefore(n, ref) }
  const server = compile(menu, { file: 'menu.tscl', target: 'server', clientUrl: '/menu.js' }).code
  const deps = { './menu.tscl': server, './menu.tscl?render': server }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/list.js' }).code, 'fi-s', deps)
  const lc = await importCode(compile(list, { file: 'list.tscl', target: 'client' }).code, 'fi-lc', deps)
  const mc = await importCode(compile(menu, { file: 'menu.tscl', target: 'client' }).code, 'fi-mc')
  document.body.innerHTML = s.render({})
  await attachAll(document, async (src) => (src === '/list.js' ? lc : mc))
  ;(document.querySelectorAll('.t')[1] as HTMLElement).click()
  await new Promise((r) => setTimeout(r, 0))
  delete proto.moveBefore
  expect([...document.querySelectorAll('li > span')].map((e) => e.textContent)).toEqual(['a', 'b', 'b2', 'c'])
})
