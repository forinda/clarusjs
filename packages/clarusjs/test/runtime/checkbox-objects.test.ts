// @vitest-environment happy-dom
// #1906: a checkbox list bound with [(value)] to objects compares them by value, as Vue's looseEqual: state and props
// are decoded apart, so the same option is a different object. The server writes no value="[object Object]".
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })
const flush = () => new Promise((r) => setTimeout(r, 0))

const src = `<script>
const options = [{ id: 1, name: 'a' }, { id: 2, name: 'b' }]
let picked = state([{ id: 1, name: 'a' }])
</script>
<div>
@for (o of options; track o.id) {
<input type="checkbox" [value]="o" [(value)]="picked">
}
<p class="out">{{ picked.map((p) => p.id).join(',') }}</p>
</div>`

test('#1906: object options: checked by value on the server and after attach; toggling adds or removes by value', async () => {
  const server = compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }).code
  const client = await importCode(compile(src, { file: 'f.tscl', target: 'client' }).code, 'cbo-c')
  const { render } = await importCode(compile(`@import f from './f.tscl'\n<f />`, { file: 'pages/page.tscl', target: 'server' }).code, 'cbo-p', { './f.tscl': server })
  const html = render()
  expect(html).not.toContain('[object Object]')
  document.body.innerHTML = html
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input')]
  expect(boxes().map((b) => b.checked)).toEqual([true, false])
  await attachAll(document, async () => client)
  await flush()
  expect(boxes().map((b) => b.checked)).toEqual([true, false]) // not unchecked by the attach
  boxes()[0]!.checked = false
  boxes()[0]!.dispatchEvent(new Event('change', { bubbles: true }))
  boxes()[1]!.checked = true
  boxes()[1]!.dispatchEvent(new Event('change', { bubbles: true }))
  await flush()
  expect(document.querySelector('.out')!.textContent).toBe('2')
})

// #1906 review: values serialize.ts carries compare as data (a BigInt id rendered, not a JSON.stringify throw); an option
// { id: undefined } isn't the picked {}, and two different maps aren't equal
test('#1906 review: BigInt, undefined keys and maps compare as data', async () => {
  const { same } = await import('../../src/runtime/attrs.ts')
  expect([same({ id: 1n }, { id: 1n }), same({ id: undefined }, {}), same(new Map([[1, 'a']]), new Map([[1, 'b']])), same(new Map([[1, 'a']]), new Map([[1, 'a']])), same(new Date(5), new Date(5)), same([1, 2], [1, 2]), same({ a: [1] }, { a: [2] })])
    .toEqual([true, false, false, true, true, true, false])
  const big = src.replace("[{ id: 1, name: 'a' }, { id: 2, name: 'b' }]", '[{ id: 1n }, { id: 2n }]').replace("state([{ id: 1, name: 'a' }])", 'state([{ id: 1n }])').replace("picked.map((p) => p.id).join(',')", "picked.length")
  const server = compile(big, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }).code
  const { render } = await importCode(compile(`@import f from './f.tscl'\n<f />`, { file: 'pages/page.tscl', target: 'server' }).code, 'cbo-big', { './f.tscl': server })
  document.body.innerHTML = render()
  expect([...document.querySelectorAll<HTMLInputElement>('input')].map((b) => b.checked)).toEqual([true, false])
})
