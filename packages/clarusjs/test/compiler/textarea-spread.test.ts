// @vitest-environment happy-dom
// #1910: a spread's value on a <textarea> is its content on the server and its value in the browser, never a value
// attribute (which means nothing on a textarea).
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })

test('#1910: rendered as the content, then kept in step in the browser', async () => {
  const src = `<script lang="ts">let o = state<{ value?: string; rows: number }>({ value: 'a <b>', rows: 3 })</script>
<div><textarea class="t" [...]="o"></textarea><button (click)="o = { value: 'next', rows: 4 }">go</button></div>`
  const { render } = await importCode(compile(src, { file: 't.tscl', target: 'server', clientUrl: '/t.js' }).code, 'tas-s')
  const html = render({}) as string
  expect(html).toContain('<textarea rows="3" class="t" data-cl-a="0">\na &lt;b&gt;</textarea>')
  expect(html).not.toMatch(/<textarea[^>]* value=/)
  const client = await importCode(compile(src, { file: 't.tscl', target: 'client' }).code, 'tas-c')
  document.body.innerHTML = html
  await attachAll(document, async () => client)
  const t = document.querySelector<HTMLTextAreaElement>('.t')!
  expect(t.value.replace(/^\n/, '')).toBe('a <b>') // happy-dom keeps the line break a browser's parser drops
  document.querySelector('button')!.click()
  expect([t.value, t.getAttribute('rows'), t.hasAttribute('value')]).toEqual(['next', '4', false])
})

test('#1910: a spread without a value keeps the text written in the textarea', async () => {
  const src = `<div><textarea [...]="{ rows: 2 }">hi &amp; bye</textarea></div>`
  const { render } = await importCode(compile(src, { file: 'u.tscl', target: 'server' }).code, 'tas-u')
  expect(render({})).toContain('<textarea rows="2">\nhi &amp; bye</textarea>')
})
