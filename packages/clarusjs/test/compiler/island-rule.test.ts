// @vitest-environment happy-dom
// #1138: which components are islands. Browser work in the template (an event or two-way binding, [use], [engine], a
// transition) makes one with a <script>, even a script that only declares; without a <script> (or an @model) it is a
// located error saying to add one, never a page that drops the handler.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const error = (source: string) => {
  try { compile(source, { file: 'x.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message }
}

test('#1138: browser work in a template without a <script> or @model is an error at it, not a static page', () => {
  expect(error('<div>\n<p>x</p>\n<button (click)="$event.currentTarget.remove()">go</button>\n</div>')).toMatch(/^x\.tscl:3:9 event bindings need a <script>/)
  expect(error('<div>\n<p>x</p>\n<p [use]="(el) => el.focus()">x</p>\n</div>')).toMatch(/^x\.tscl:3:4 \[use\] needs a <script>/)
  expect(error('<div><p>x</p>\n<form [engine]="f">x</form></div>')).toMatch(/^x\.tscl:2:7 \[engine\] needs a <script>/)
  expect(error('<div>\n<p>x</p>\n<input [(value)]="x">\n</div>')).toMatch(/^x\.tscl:3:8 \[\(value\)\] needs a <script>/)
  expect(error("<div>\n  @transition ('fade') { @if (true) { <p>A</p> } }\n</div>")).toMatch(/^x\.tscl:2:3 @transition runs in the browser/)
})

test('#1138: a <script> that only declares, with a (click) in the template, is an island whose click works', async () => {
  const source = '<script lang="ts">\n  const props = defProps<{ label: string }>()\n</script>\n<button (click)="$event.currentTarget.textContent = props.label + \'!\'">{{ props.label }}</button>\n'
  const client = compile(source, { file: 'b.tscl', target: 'client' }).code
  expect(client).not.toMatch(/^export \{\}/)
  const s = await importCode(compile(source, { file: 'b.tscl', target: 'server', clientUrl: '/b.js' }).code, 'island-rule-s')
  const c = await importCode(client, 'island-rule-c')
  document.body.innerHTML = s.render({ label: 'go' })
  expect(document.body.innerHTML).toMatch(/^<cl-island c="b" src="\/b\.js"/)
  await attachAll(document, async () => c)
  const button = document.querySelector('button')!
  button.click()
  expect(button.textContent).toBe('go!')
})
