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

test("#1955: a <cl-head> inside an island's @if, @for or @await is a located warning (the browser's render of the block puts it in the body)", () => {
  const warn = (body: string, script = 'let n = state(1)') => compile(`<script>${script}</script>\n<div>${body}<button (click)="n++">{{ n }}</button></div>`, { file: 'x.tscl', target: 'client' }).warnings.map((w) => w.message)
  expect(warn('@if (n > 1) { <cl-head><title>x</title></cl-head> }')).toEqual([expect.stringMatching(/^x\.tscl:2:20 <cl-head> inside an island's @if: .*body.*move it out of the @if/)])
  expect(warn('@for (x of [1]; track x) { <span><cl-head><title>x</title></cl-head></span> }')).toEqual([expect.stringMatching(/^x\.tscl:2:39 <cl-head> inside an island's @for/)])
  expect(warn('@await (Promise.resolve(1)) { <i>…</i> } @then (v) { <cl-head><title>x</title></cl-head> }')).toEqual([expect.stringMatching(/<cl-head> inside an island's @await/)])
  // In a fill that receives data, in the block (#1990 review): the browser renders it with the block too
  const scoped = compile(`@import list from './list.tscl'\n<script>let n = state(1)</script>\n<div>@if (n > 1) { <list>@slot('row', { item }) {<cl-head><title>{{ item }}</title></cl-head>}</list> }<button (click)="n++">{{ n }}</button></div>`, { file: 'x.tscl', target: 'client' })
  expect(scoped.warnings.map((w) => w.message)).toEqual([expect.stringMatching(/<cl-head> inside an island's @if/)])
  // Written in another case (#1990 review): the server moves it all the same
  expect(warn('@if (n > 1) { <Cl-Head><title>x</title></Cl-Head> }')).toEqual([expect.stringMatching(/<cl-head> inside an island's @if/)])
  // At the island's top level, or in a component that isn't an island: nothing to say
  expect(warn('<cl-head><title>x</title></cl-head>')).toEqual([])
  expect(compile('@input n: number = 1\n<div>@if (n > 1) { <cl-head><title>x</title></cl-head> }</div>', { file: 'x.tscl', target: 'client' }).warnings).toEqual([])
})
