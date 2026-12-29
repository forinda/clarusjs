// #1955: an island's <cl-head> goes into <head> once, as the server renders it: its holes and bound attributes render
// once, with no update markers (the island would look for them in its own content, and they'd be in <head>).
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `<script>const { desc } = defProps(); let n = state(1)</script>
<cl-head><meta name="description" [content]="desc + ' ' + n"><meta property="og:description" content="{{ desc }} {{ n }}"></cl-head>
<div><button (click)="n++">{{ n }}</button></div>`

test("an island's <cl-head> renders once: no markers in it, no bindings for it in the browser", async () => {
  const server = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'island-head')
  const html: string = server.render({ desc: 'About' })
  const head = /<cl-head>[\s\S]*<\/cl-head>/.exec(html)![0]
  expect(head).toBe('<cl-head><meta name="description" content="About 1"><meta property="og:description" content="About 1"></cl-head>')
  expect(html).toContain('data-cl-e="0"') // the island's own wiring stays
  const client = compile(source, { file: 'x.tscl', target: 'client' }).code
  expect(client).not.toContain('desc +')
})
