// @vitest-environment happy-dom
// #1909: a <select> bound to a number writes a number (as number inputs do); one bound to text writes text.
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })

test('#1909: a pick is written as the type the bound value has', async () => {
  const src = `<script>let n = state(2); let ns = state([1]); let t = state('2')</script>
<div>
<select class="n" [(value)]="n">@for (v of [1, 2, 3]; track v) {<option [value]="v">{{ v }}</option>}</select>
<select class="ns" multiple [(value)]="ns">@for (v of [1, 2, 3]; track v) {<option [value]="v">{{ v }}</option>}</select>
<select class="t" [(value)]="t"><option value="2">2</option><option value="3">3</option></select>
<p class="out">{{ JSON.stringify([n, ns, t]) }}</p>
</div>`
  const { render } = await importCode(compile(src, { file: 's.tscl', target: 'server', clientUrl: '/s.js' }).code, 'selnum-s')
  const client = await importCode(compile(src, { file: 's.tscl', target: 'client' }).code, 'selnum-c')
  document.body.innerHTML = render({})
  await attachAll(document, async () => client)
  const pick = (c: string, ...vs: string[]) => {
    const s = document.querySelector<HTMLSelectElement>(c)!
    for (const o of s.options) o.selected = vs.includes(o.value)
    s.dispatchEvent(new Event('change', { bubbles: true }))
  }
  pick('.n', '3'); pick('.ns', '2', '3'); pick('.t', '3')
  expect(document.querySelector('.out')!.textContent).toBe('[3,[2,3],"3"]')
})
