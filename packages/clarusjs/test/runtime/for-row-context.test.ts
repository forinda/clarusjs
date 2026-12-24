// @vitest-environment happy-dom
// #1783: a @for row the browser renders holds a component that provides context to its slot content (a menu, and
// the trigger inside it reading "menu"): the content gets the context there too, as on the server, and the row goes
// where its item is.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const menu = `<script lang="ts">
  const props = defProps<{ id: string }>()
  let open = state(false)
  const emit = defEvents<{ select: string }>()
  provide('menu', { id: props.id })
</script>
<div><button class="t" (click)="open = !open">open</button><slot /></div>
`
const trigger = `@context menu: { id: string }
<b class="trig" [id]="menu.id + '-t'"><slot /></b>
`
const list = `@import menu from './menu.tscl'
@import trigger from './trigger.tscl'
<script>
  let files = state([{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 3, name: 'c' }])
  let next = 4
  function dup(f) { const at = files.indexOf(f); files = [...files.slice(0, at + 1), { id: next++, name: f.name + '2' }, ...files.slice(at + 1)] }
</script>
<div>
<ul>
  @for (f of files; track f.id) {
    <li><span>{{ f.name }}</span><menu [id]="'m' + f.id" (select)="dup(f)"><trigger [aria-label]="'Actions for ' + f.name"><i>…</i></trigger></menu></li>
  }
</ul>
<button class="go" (click)="dup(files[1])">go</button>
</div>
`
afterEach(() => { document.body.innerHTML = '' })

test('a row added in the browser gives its menu\'s slot content the menu\'s context, and sits where its item is', async () => {
  const ms = compile(menu, { file: 'menu.tscl', target: 'server', clientUrl: '/menu.js' }).code
  const ts = compile(trigger, { file: 'trigger.tscl', target: 'server' }).code
  const deps = { './menu.tscl': ms, './menu.tscl?render': ms, './trigger.tscl': ts, './trigger.tscl?render': ts }
  const s = await importCode(compile(list, { file: 'list.tscl', target: 'server', clientUrl: '/list.js' }).code, 'rc-s', deps)
  const lc = await importCode(compile(list, { file: 'list.tscl', target: 'client' }).code, 'rc-lc', deps)
  const mc = await importCode(compile(menu, { file: 'menu.tscl', target: 'client' }).code, 'rc-mc')
  document.body.innerHTML = s.render({})
  const errors: unknown[] = []
  const onError = (e: ErrorEvent) => errors.push(e.error)
  window.addEventListener('error', onError)
  await attachAll(document, async (src) => (src === '/list.js' ? lc : mc))
  try {
    ;(document.querySelector('.go') as HTMLElement).click()
  } catch (e) { errors.push(e) }
  await new Promise((r) => setTimeout(r, 0))
  window.removeEventListener('error', onError)
  expect(errors.map((e) => String(e))).toEqual([])
  expect([...document.querySelectorAll('li > span')].map((e) => e.textContent)).toEqual(['a', 'b', 'b2', 'c'])
  expect([...document.querySelectorAll('.trig')].map((e) => e.id)).toEqual(['m1-t', 'm2-t', 'm4-t', 'm3-t'])
})

test("#1783 review: each fill captures the context it renders with on its own; one fill doesn't overwrite another's", () => {
  const src = `@import wrap from './wrap.tscl'
@import trigger from './trigger.tscl'
<script>let n = state(1)</script>
<div><wrap><trigger [x]="n" /> @slot('side') { plain } @slot('more') { <trigger [x]="n + 1" /> }</wrap></div>`
  const code = compile(src, { file: 'fills.tscl', target: 'client' }).code
  // the default fill and "more" each keep their own; "side", with no component in it, keeps none
  expect(code).toContain('"default": (_, __cl_cx) => (__cl_f0_0 = __cl_cx,')
  expect(code).toContain('"more": (_, __cl_cx) => (__cl_f0_2 = __cl_cx,')
  expect(code).toMatch(/"side": \(_, __cl_cx\) => __cl_untrack/)
  // each trigger is wired with its own fill's context
  expect(code).toMatch(/__cl_render_trigger\(\{ x: n\.get\(\) \}[^\n]*, __cl_f0_0 \?\? __cl_cx\);/)
  expect(code).toMatch(/__cl_render_trigger\(\{ x: n\.get\(\) \+ 1 \}[^\n]*, __cl_f0_2 \?\? __cl_cx\);/)
})
