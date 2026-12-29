// @vitest-environment happy-dom
// #1911: an @if branch the browser renders inside <math> parses as MathML, within a <math> of its own, as one inside
// <svg> does within an <svg> (#831); inside a text point (<mtext>) its content is HTML. happy-dom has no MathML
// namespace, so the test makes the MathML parents itself and reads what each branch's HTML was parsed in.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

const MATH = 'http://www.w3.org/1998/Math/MathML'
beforeEach(() => { document.body.innerHTML = '' })
afterEach(() => vi.restoreAllMocks())

test('#1911: a branch rendered in <mrow> parses within <math>; in <mtext>, as HTML', async () => {
  const src = `<script lang="ts">let on = state(false)</script>
<div><button (click)="on = !on">t</button><math><mrow>@if (on) {<mi class="x">x</mi>}</mrow><mtext>@if (on) {<b class="b">b</b>}</mtext></math></div>`
  const { render } = await importCode(compile(src, { file: 'm.tscl', target: 'server', clientUrl: '/m.js' }).code, 'math-s')
  const client = await importCode(compile(src, { file: 'm.tscl', target: 'client' }).code, 'math-c')
  document.body.innerHTML = render({})
  // The parents as a browser parses them: MathML elements
  for (const old of [...document.querySelectorAll('mrow, mtext')]) {
    const el = document.createElementNS(MATH, old.localName)
    el.append(...old.childNodes)
    old.replaceWith(el)
  }
  const parsed: string[] = []
  const set = Object.getOwnPropertyDescriptor(HTMLTemplateElement.prototype, 'innerHTML')!.set!
  vi.spyOn(HTMLTemplateElement.prototype, 'innerHTML', 'set').mockImplementation(function (this: HTMLTemplateElement, v: string) { parsed.push(v); set.call(this, v) })
  await attachAll(document, async () => client)
  document.querySelector('button')!.click()
  expect(parsed.map((h) => h.replace(/<!--.*?-->/g, ''))).toEqual(['<math><mi class="x">x</mi>', '<b class="b">b</b>'])
})
