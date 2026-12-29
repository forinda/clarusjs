// @vitest-environment happy-dom
// #1905: a static value="a&amp;b" on a bound option, checkbox or radio is compared and written as the browser reads it
// (a&b), not as it's written.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const source = `<script lang="ts">
  let pick = state('a&b')
  let picks = state(['a&b'])
  let one = state('a&b')
</script>
<div>
<select [(value)]="pick"><option value="x">x</option><option value="a&amp;b">ab</option></select>
<input type="checkbox" value="a&amp;b" [(value)]="picks" />
<input type="radio" value="a&amp;b" [(value)]="one" />
<input type="radio" value="c&#38;d" [(value)]="one" />
<output>{{ pick }}|{{ picks.join(',') }}|{{ one }}</output>
</div>`

test('#1905: the server selects and checks by the decoded value', async () => {
  const { render } = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'decoded-s')
  const html = render({}) as string
  expect(html).toMatch(/<option value="a&amp;b"[^>]* selected/)
  expect(html).toMatch(/type="checkbox"[^>]* checked/)
  expect(html).toMatch(/value="a&amp;b"[^>]*checked|checked[^>]*value="a&amp;b"/)
})

test('#1905: picking writes the decoded value', async () => {
  const { render } = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'decoded-s')
  const client = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'decoded-c')
  document.body.innerHTML = render({}) as string
  await attachAll(document, async () => client)
  const [cb, , r2] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  cb!.click() // off
  r2!.checked = true; r2!.dispatchEvent(new Event('change'))
  const sel = document.querySelector('select')!
  const out = () => document.querySelector('output')!.textContent
  expect(out()).toBe('a&b||c&d')
  cb!.click() // on again: writes its value
  sel.value = 'x'; sel.dispatchEvent(new Event('change'))
  expect(out()).toBe('x|a&b|c&d')
  sel.value = 'a&b'; sel.dispatchEvent(new Event('change'))
  expect(out()).toBe('a&b|a&b|c&d')
})
