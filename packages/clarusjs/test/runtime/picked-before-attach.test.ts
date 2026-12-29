// @vitest-environment happy-dom
// #1907: a <select> (or a checkbox, a radio) picked while the island loads keeps the pick, and the replayed change
// writes it to state. #1908: a form the browser restored (Back) keeps its select, checkbox and radio values at attach.
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })
const flush = () => new Promise((r) => setTimeout(r, 0))

const src = `<script>let size = state('s'); let on = state(false); let tags = state(['a']); let kind = state('x')</script>
<div>
<select class="size" [(value)]="size"><option value="s">s</option><option value="m">m</option></select>
<input class="on" type="checkbox" [(checked)]="on">
<input class="tag-b" type="checkbox" value="b" [(value)]="tags">
<input class="kind-y" type="radio" value="y" [(value)]="kind"><input class="kind-x" type="radio" value="x" [(value)]="kind">
<p class="out">{{ size }}|{{ on }}|{{ tags.join(',') }}|{{ kind }}</p>
</div>`

async function setup(name: string, attach = '') {
  const server = compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }).code
  const client = await importCode(compile(src, { file: 'f.tscl', target: 'client' }).code, `${name}-c`)
  const { render } = await importCode(compile(`@import f from './f.tscl'\n<f ${attach} />`, { file: 'pages/page.tscl', target: 'server' }).code, `${name}-p`, { './f.tscl': server })
  document.body.innerHTML = render()
  return client
}
const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!
const change = (el: Element) => el.dispatchEvent(new Event('change', { bubbles: true }))

test('#1907: picked while the island loads (interaction): kept, and written to state', async () => {
  const client = await setup('pick', 'attach="interaction"')
  await attachAll(document, async () => client)
  $('.size').dispatchEvent(new FocusEvent('focusin', { bubbles: true })) // a pick starts with focus: the island loads
  $<HTMLSelectElement>('.size').value = 'm'; change($('.size'))
  $<HTMLInputElement>('.on').checked = true; change($('.on'))
  $<HTMLInputElement>('.tag-b').checked = true; change($('.tag-b'))
  $<HTMLInputElement>('.kind-y').checked = true; change($('.kind-y'))
  await flush(); await flush()
  expect([$<HTMLSelectElement>('.size').value, $<HTMLInputElement>('.on').checked, $<HTMLInputElement>('.tag-b').checked, $<HTMLInputElement>('.kind-y').checked]).toEqual(['m', true, true, true])
  expect($('.out').textContent).toBe('m|true|a,b|y')
})

test('#1908: restored by the browser before attach (no event): kept, and written to state', async () => {
  const client = await setup('restored')
  $<HTMLSelectElement>('.size').value = 'm'
  $<HTMLInputElement>('.on').checked = true
  $<HTMLInputElement>('.tag-b').checked = true
  $<HTMLInputElement>('.kind-y').checked = true
  $<HTMLInputElement>('.kind-x').checked = false
  await attachAll(document, async () => client)
  await flush(); await flush()
  expect([$<HTMLSelectElement>('.size').value, $<HTMLInputElement>('.on').checked, $<HTMLInputElement>('.tag-b').checked, $<HTMLInputElement>('.kind-y').checked]).toEqual(['m', true, true, true])
  expect($('.out').textContent).toBe('m|true|a,b|y')
})

test('#1908: an untouched form attaches as the server rendered it, with no change sent', async () => {
  const client = await setup('untouched')
  let changes = 0
  document.addEventListener('change', () => changes++)
  await attachAll(document, async () => client)
  await flush()
  expect($('.out').textContent).toBe('s|false|a|x')
  expect(changes).toBe(0)
})

test('#1908: a select showing its first option because none is selected (state matches none) sends no change', async () => {
  const s = `<script>let size = state('')</script>
<div><select class="size" [(value)]="size"><option value="s">s</option><option value="m">m</option></select><p class="out">[{{ size }}]</p></div>`
  const client = await importCode(compile(s, { file: 'g.tscl', target: 'client' }).code, 'first-c')
  const { render } = await importCode(compile(s, { file: 'g.tscl', target: 'server', clientUrl: '/g.js' }).code, 'first-s')
  document.body.innerHTML = render({})
  let changes = 0
  document.addEventListener('change', () => changes++)
  await attachAll(document, async () => client)
  await flush()
  expect([changes, $('.out').textContent]).toEqual([0, '[]'])
})
