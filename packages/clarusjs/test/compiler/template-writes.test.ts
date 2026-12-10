// #842 P2, #883 C4/S4: a template expression only reads, and a handler doesn't write a @for row's names. The fixtures
// template-write and row-write pin the messages; these cover the edges.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const island = (template: string) => `<script>let n = state(0); let rows = state(['a']); let ref = state(null)</script>\n<div>${template}<button (click)="n = 0">x</button></div>`
const build = (source: string) => compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' })

test('#842 P2: a write in a hole, a binding, a condition, a list or a component prop is a located error', () => {
  expect(() => build(island('<p>{{ n++ }}</p>'))).toThrow(/^x\.tscl:2:12 this expression writes n: .*event handler or an effect\(\)/)
  expect(() => build(island('<p [title]="n = 2">a</p>'))).toThrow(/this expression writes n/)
  expect(() => build(island('<p title="a {{ n += 1 }}">a</p>'))).toThrow(/this expression writes n/)
  expect(() => build(island('@if ((n = 1)) {<p>a</p>}'))).toThrow(/this expression writes n/)
  expect(() => build(island('<ul>@for (row of (rows = []); track row) {<li>a</li>}</ul>'))).toThrow(/this expression writes rows/)
  expect(() => build(island('<ul>@for (row of rows; track row) {<li>{{ $index++ }}</li>}</ul>'))).toThrow(/this expression writes \$index/)
  // On the server only too: an input written while rendering.
  expect(() => build('@input k: number = 0\n<p>{{ k++ }}</p>')).toThrow(/this expression writes k/)
})

test('#842 P2: a callback in an expression runs later, and a local of its own is its own: not reported', () => {
  expect(() => build(island('<p [use]="(el) => { ref = el }">a</p>'))).not.toThrow()
  expect(() => build(island('<p>{{ rows.map((x) => { let y = 0; y++; return x + y }).join() }}</p>'))).not.toThrow()
  expect(() => build(island('<p>{{ n + 1 }}</p>'))).not.toThrow()
})

test('#883 S4: a handler writing a @for row name or $index is an error, as [(x)] on it is', () => {
  expect(() => build(island('<ul>@for (row of rows; track row) {<li (click)="row = \'b\'">a</li>}</ul>'))).toThrow(/a handler can't write to the row variable "row"/)
  expect(() => build(island('<ul>@for (row of rows; track row; let i = $index) {<li (click)="i++">a</li>}</ul>'))).toThrow(/row variable "i"/)
  // Its own local, and the list itself, are fine.
  expect(() => build(island('<ul>@for (row of rows; track row) {<li (click)="let row = 1; row++">a</li>}</ul>'))).not.toThrow()
  expect(() => build(island('<ul>@for (row of rows; track row) {<li (click)="rows = rows.map((r, i) => (i === $index ? \'b\' : r))">a</li>}</ul>'))).not.toThrow()
})

test('#845 N5: [(x)] on a row variable suggests its path by index, from the loops it is in', () => {
  const groups = (template: string) => `<script>let groups = state([{ items: [{ t: 'a' }] }]); let todos = state([{ t: 'a' }])</script>\n<div>${template}</div>`
  const hint = (template: string) => { try { build(groups(template)) } catch (e) { return (e as Error).message.replace(/^.*?like /, '') } }
  expect(hint('@for (todo of todos; track $index) {<input [(value)]="todo.t">}')).toBe('[(value)]="todos[$index].t"')
  expect(hint('@for (todo of todos; track $index; let n = $index) {<input [(value)]="todo">}')).toBe('[(value)]="todos[n]"')
  // nested: each loop's own index; an outer loop without one is given one
  expect(hint('@for (g of groups; track $index) {@for (it of g.items; track $index) {<input [(value)]="it.t">}}'))
    .toBe('[(value)]="groups[i].items[$index].t", with let i = $index on the outer @for')
  expect(hint('@for (g of groups; track $index; let gi = $index) {@for (it of g.items; track $index) {<input [(value)]="it.t">}}'))
    .toBe('[(value)]="groups[gi].items[$index].t"')
})

test('a function the expression runs as it is read (called at once, or given to map, filter, sort…) is checked; one it holds is not', () => {
  expect(() => build(island('<p>{{ (() => n++)() }}</p>'))).toThrow(/this expression writes n/)
  expect(() => build(island('<p>{{ rows.map(() => (n += 1)).join() }}</p>'))).toThrow(/this expression writes n/)
  expect(() => build(island('<p>{{ rows.filter((r) => r).forEach(function () { ref = 1 }) }}</p>'))).toThrow(/this expression writes ref/)
  // its own parameter or local, and a function it holds (a prop, an unknown method's callback) are fine
  expect(() => build(island('<p>{{ rows.map((n) => n++).join() }}</p>'))).not.toThrow()
  expect(() => build(island('<p [title]="later(() => n++)">a</p>'))).not.toThrow()
})

test('track is checked with the row\'s names in scope: a write to the item or $index is an error', () => {
  expect(() => build(island('<ul>@for (row of rows; track row++) {<li>a</li>}</ul>'))).toThrow(/^x\.tscl:2:35 this expression writes row/)
  expect(() => build(island('<ul>@for (row of rows; track $index++) {<li>a</li>}</ul>'))).toThrow(/this expression writes \$index/)
  expect(() => build(island('<ul>@for (row of rows; track row) {<li>a</li>}</ul>'))).not.toThrow()
})
