// #842: @for and its blocks refuse what renders wrong: a stray @else/@empty, a key that doesn't read the row, a block in
// raw text, rows straight in <table>. The fixtures for-* pin each message; these cover the edges.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const island = (template: string) => `<script>let rows = state([{ id: 1 }]); let on = state(true)</script>\n<div>${template}<button (click)="on = !on">x</button></div>`
const build = (source: string) => compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' })

test('#842 P5: @empty after @if, and @else or @empty after nothing, are located errors', () => {
  expect(() => build('<div>@if (true) {a} @empty {b}</div>')).toThrow(/^x\.tscl:1:21 @empty follows @for, not @if/)
  expect(() => build('<div>@await (p) {a} @then (v) {b} @else {c}</div>')).toThrow(/@else without @if before it/)
  expect(() => build('<div>@slot("x") {a} @empty {b}</div>')).toThrow(/@empty without @for before it/)
  // Anywhere but right after a block's closing }, they stay text (prettier-plugin R8).
  for (const text of ['<div>@else {b}</div>', '<div>text @empty {b}</div>', '<p>a@else.com</p>', '<p>{{ n }}@empty</p>', '<p>Count {{ n }} @else text</p>', '<p>@if (a) {x} y @else z</p>']) {
    expect(() => build(`@input n: number = 0\n${text}`), text).not.toThrow()
  }
})

test('#842 P3: track reads the row; a function, or a name that is not the row, is an error', () => {
  for (const ok of ['row.id', 'row', '$index', 'i', 'key(row)', 'row.id + ":" + $index']) {
    expect(() => build(island(`<ul>@for (row of rows; let i = $index; track ${ok}) {<li>a</li>}</ul>`)), ok).not.toThrow()
  }
  expect(() => build(island('<ul>@for (row of rows; track (r) => r.id) {<li>a</li>}</ul>'))).toThrow(/track takes the row's key, not a function/)
  expect(() => build(island('<ul>@for (row of rows; track on) {<li>a</li>}</ul>'))).toThrow(/track on\(row\)/)
  // An inner loop keyed by the outer row only: every inner row has the same key.
  expect(() => build(island('<ul>@for (row of rows; track row.id) {@for (c of row.cs; track row.id) {<li>a</li>}}</ul>'))).toThrow(/track row\.id doesn't read the row \(c or \$index\)/)
  // Rendered on the server only, it's still a mistake.
  expect(() => build('<ul>@for (row of [1]; track id) {<li>a</li>}</ul>')).toThrow(/track id doesn't read the row/)
})

test('#842 P3: a track that reads only a local of its own named like the row is an error', () => {
  expect(() => build(island('<ul>@for (row of rows; track (() => { const row = { id: 0 }; return row.id })()) {<li>a</li>}</ul>'))).toThrow(/doesn't read the row/)
  expect(() => build(island('<ul>@for (row of rows; track ((row) => row.id)({ id: 0 })) {<li>a</li>}</ul>'))).toThrow(/doesn't read the row/)
  expect(() => build(island('<ul>@for (row of rows; track ((r) => r.id)(row)) {<li>a</li>}</ul>'))).not.toThrow()
})

test('#842 P4: @for and @await in raw text in an island are errors; on the server only they render', () => {
  expect(() => build(island('<textarea>@for (row of rows; track row.id) {a}</textarea>'))).toThrow(/@for inside <textarea>/)
  expect(() => build(island('<cl-head><title>@await (Promise.resolve(1)) {a}</title></cl-head>'))).toThrow(/@await inside <title>/)
  expect(build('<title>@if (true) {a} @else {b}</title>').code).toContain('a')
})

test('#842 P1: rows a block renders straight inside <table> are an error in an island only', () => {
  expect(() => build(island('<table>@if (on) {<tr><td>a</td></tr>}</table>'))).toThrow(/^x\.tscl:2:13 .*rows a @if renders straight inside <table>.*<tbody>/)
  expect(() => build(island('<table>@for (row of rows; track row.id) {@if (on) {<tr><td>a</td></tr>}}</table>'))).toThrow(/rows a @for renders/)
  expect(() => build(island('<table><tbody>@for (row of rows; track row.id) {<tr><td>a</td></tr>}</tbody></table>'))).not.toThrow()
  // A static row has no markers to lose; a table rendered on the server only is left as written.
  expect(() => build(island('<table><tr><td>{{ on }}</td></tr></table>'))).not.toThrow()
  expect(() => build('<table>@for (row of [1]; track row) {<tr><td>a</td></tr>}</table>')).not.toThrow()
})

test('#842 P4: a <title> inside <svg> is not raw text: @if and reactive holes in it stay allowed', () => {
  expect(() => build(island('<svg><title>@if (on) {a}{{ on }}</title></svg>'))).not.toThrow()
  expect(() => build(island('<svg><foreignObject><textarea>@if (on) {a}</textarea></foreignObject></svg>'))).toThrow(/@if inside <textarea>/)
})

test('#842 P4: content passed to a component inside <svg> may land in HTML (a <foreignObject> slot): its <title> is raw text', () => {
  const box = (inner: string) => build(`@import htmlBox from './html-box.tscl'\n<script>let on = state(true)</script>\n<div><svg><html-box>${inner}</html-box></svg><button (click)="on = !on">x</button></div>`)
  expect(() => box('<title>{{ on }}</title>')).toThrow(/reactive \{\{ \}\} inside <title>/)
  expect(() => box('<title>@if (on) {a}</title>')).toThrow(/@if inside <title>/)
})

test('#842 P4: an SVG <style> is not raw text (its comments stay Comment nodes): blocks in it are allowed, {{ }} holes are not', () => {
  expect(() => build(island('<svg><style>@if (on) {circle} @else {rect} { fill: red; }</style></svg>'))).not.toThrow()
  expect(() => build(island('<svg><style>{{ on }}</style></svg>'))).toThrow(/\{\{ \}\} holes are not supported in a <style>/)
  expect(() => build(island('<style>@if (on) {circle} { fill: red; }</style>'))).toThrow(/@if inside <style>/)
  expect(() => build(island('<svg><foreignObject><style>@if (on) {circle} { fill: red; }</style></foreignObject></svg>'))).toThrow(/@if inside <style>/)
})
