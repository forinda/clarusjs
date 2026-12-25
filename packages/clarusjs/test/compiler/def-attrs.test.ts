// @vitest-environment happy-dom
// #825 P5: const attrs = defAttrs<'input'>() takes what a parent passes and places it where the component says
// (<input [...]="attrs" />), not on its root. The tag decides which names pass: the element's attributes (as @extends),
// and the usual id, role, data-*, aria-*. defAttrs() without one keeps the usual names.
import { afterEach, expect, test } from 'vitest'
import { compile, ClarusError } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode, unscoped } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2) }).code
const field = `<script lang="ts">
  const { label = '' } = defProps<{ label?: string }>()
  const attrs = defAttrs<'input'>()
</script>
<div class="field"><label for="f">{{ label }}</label><input id="f" [...]="attrs" /></div>
`
let n = 0
async function render(child: string, tag: string) {
  const page = `@import my-field from './field.tscl'\n<main>${tag}</main>\n`
  const { render } = await importCode(server(page, 'page.tscl'), `da${n++}`, { './field.tscl': server(child, 'field.tscl') }, true)
  return unscoped(await render({}))
}

test('#825 P5: the passed attributes land where the component places them, not on its root; the element\'s own names pass', async () => {
  const html = await render(field, '<my-field label="Email" autocomplete="email" maxlength="40" data-test="e" aria-describedby="hint" />')
  expect(html).toContain('<div class="field">')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" autocomplete="email" maxlength="40" data-test="e" aria-describedby="hint">')
  expect(html).not.toMatch(/<div[^>]*data-test/)
})

test('#825 P5: defAttrs() without a tag passes the usual names only; a declared prop is never one', async () => {
  const plain = field.replace("defAttrs<'input'>()", 'defAttrs()')
  const html = await render(plain, '<my-field label="L" autocomplete="email" data-test="e" />')
  expect(html.match(/<input[^>]*>/)![0]).toBe('<input id="f" data-test="e">')
  expect(html).not.toContain('label="L"')
})

test('#825 P5: in an island the passed attributes reach the element in the branches the browser renders', async () => {
  const island = `<script lang="ts">
  const attrs = defAttrs<'input'>()
  let on = state(true)
</script>
<div>@if (on) { <input class="a" [...]="attrs" /> } @else { <input class="b" [...]="attrs" /> }<button type="button" (click)="on = !on">t</button></div>
`
  const page = "@import my-field from './field.tscl'\n<main><my-field placeholder=\"Name\" data-test=\"x\" /></main>\n"
  const p = await importCode(server(page, 'page.tscl'), `da${n++}`, { './field.tscl': server(island, 'field.tscl') }, true)
  const c = await importCode(compile(island, { file: 'field.tscl', target: 'client', scope: 'fi' }).code, `da${n++}`)
  document.body.innerHTML = p.render({})
  await attachAll(document, async () => c)
  expect(document.querySelector('input.a')!.getAttribute('placeholder')).toBe('Name')
  document.querySelector('button')!.click()
  await new Promise((r) => setTimeout(r, 0))
  const b = document.querySelector('input.b')!
  expect([b.getAttribute('placeholder'), b.getAttribute('data-test')]).toEqual(['Name', 'x'])
})

test('#825 P5: defAttrs is one per component, a const, with no arguments, and not beside @extends', () => {
  const err = (src: string) => { try { compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f.js' }) } catch (e) { return e } }
  expect(err('<script lang="ts">\n  let attrs = defAttrs()\n</script>\n<div [...]="attrs"></div>\n')).toBeInstanceOf(ClarusError)
  expect(String(err('<script lang="ts">\n  const attrs = defAttrs(1)\n</script>\n<div [...]="attrs"></div>\n'))).toMatch(/f\.tscl:2:\d+ defAttrs\(\)/)
  expect(String(err('<script lang="ts">\n  const a = defAttrs()\n  const b = defAttrs()\n</script>\n<div [...]="a"></div>\n'))).toMatch(/one defAttrs\(\)/)
  expect(String(err('@extends button\n<script lang="ts">\n  const a = defAttrs<\'button\'>()\n</script>\n<button [...]="a"></button>\n'))).toMatch(/@extends.*defAttrs|defAttrs.*@extends/)
  expect(String(err('<script lang="ts">\n  const a = defAttrs<\'marquee\'>()\n</script>\n<div [...]="a"></div>\n'))).toMatch(/defAttrs<'marquee'>/)
})
