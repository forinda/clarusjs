// #350: state changed in place (items.push(x), form.a = 1) doesn't notify, so the page doesn't update: a located
// warning, in scripts and event handlers, saying what to write instead. [(value)] bindings are copy-on-write already.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const warnings = (body: string, template = '<p>{{ items.length }} {{ form.a }}</p>') => {
  const source = `<script>\n  let items = state([])\n  let form = state({ a: 0, b: { c: 1 } })\n  let tags = state(new Set())\n${body}\n</script>\n${template}\n`
  return compile(source, { file: 'a.tscl', target: 'client' }).warnings.map((w) => w.message)
}

test('a mutating method on state: located, with the copy to write instead', () => {
  expect(warnings('  function add() { items.push(1) }')).toEqual([
    "a.tscl:5:20 items.push() changes items in place, so the page won't update: assign a new value instead (items = [...items, …])",
  ])
  expect(warnings('  function f() { items.sort() }')[0]).toContain('(items = items.toSorted(…))')
  expect(warnings('  function f() { items.splice(0, 1) }')[0]).toContain('(items = items.toSpliced(…))')
  expect(warnings('  function f() { tags.add(1) }')[0]).toContain('tags.add() changes tags in place')
})

test('a property written, incremented or deleted, at any depth', () => {
  expect(warnings('  function f() { form.a = 1 }')).toEqual([
    "a.tscl:5:18 form.a = … changes form in place, so the page won't update: assign a new value instead (form = { ...form, a: … })",
  ])
  expect(warnings('  function f() { form.b.c++ }')[0]).toContain('form.b.c++ changes form in place')
  expect(warnings('  function f() { items[0] = 2 }')[0]).toContain('items[…] = … changes items in place')
  expect(warnings('  function f() { delete form.a }')[0]).toContain('delete form.a changes form in place')
})

test('in a template event handler too (only [(value)] is copy-on-write)', () => {
  const found = warnings('', '<div>\n<button type="button" (click)="items.push(1)">Add</button>\n<input [(value)]="form.a" />\n<p>{{ items.length }}</p>\n</div>')
  expect(found).toEqual(["a.tscl:8:32 items.push() changes items in place, so the page won't update: assign a new value instead (items = [...items, …])"])
})

test('no warning for new values, copies, locals, shadowing names, or non-mutating calls', () => {
  expect(warnings([
    '  function a() { items = [...items, 1] }',
    '  function b() { const copy = items.slice(); copy.push(1); items = copy }',
    '  function c(items) { items.push(1) }',
    '  function d() { const sorted = items.toSorted(); items.slice().sort(); return items.map((x) => x).reverse() }',
    '  function e() { form = { ...form, a: 1 } }',
    '  function g() { const local = { a: 1 }; local.a = 2 }',
  ].join('\n'))).toEqual([])
})

test('#839 P1: an indexed write suggests a copy of the array, not an object spread', () => {
  expect(warnings('  function f(i) { items[i].done = true }')[0]).toContain('(items = items.with(i, { ...items[i], done: … }), or items.map(…))')
  expect(warnings('  function f() { items[0] = 2 }')[0]).toContain('(items = items.with(0, …), or items.map(…))')
  expect(warnings('  function f(i) { items[i].tags.push(1) }')[0]).toContain("items[…].tags.push() changes items in place, so the page won't update: assign a new value instead (items = items.with(i, { ...items[i], tags: … }), or items.map(…))")
  // An object's own property, named in brackets or nested: still an object spread.
  expect(warnings("  function f() { form['a'] = 1 }")[0]).toContain('(form = { ...form, … })')
  expect(warnings('  function f() { form.b.c = 1 }')[0]).toContain('(form = { ...form, b: … })')
  expect(warnings('  function f() { form.b.push(1) }')[0]).toContain('(form = { ...form, b: … })')
})

// #839 P1a / #842 P2: a @for row variable written in a handler changes this row's copy, which nothing follows.
const rows = (template: string) => warnings('', `<ul>${template}</ul>`)

test('#839 P1a: a member write or mutating call on a @for row variable in a handler is a located warning', () => {
  expect(rows('@for (t of items; track t.id) {<li><button type="button" (click)="t.done = true; t.tags.push(1)">x</button></li>}')).toEqual([
    "a.tscl:7:71 t.done = … changes the row t in place, so the page won't update: change the list instead (items = items.with($index, { ...t, done: … }))",
    "a.tscl:7:86 t.tags.push() changes the row t in place, so the page won't update: change the list instead (items = items.with($index, { ...t, tags: … }))",
  ])
  // its alias of $index names the row; a list that isn't a state: change the list it comes from
  expect(rows('@for (t of items; track t.id; let i = $index) {<li (click)="delete t.x">x</li>}')[0]).toContain('(items = items.with(i, { ...t, x: … }))')
  expect(rows('@for (t of items.slice(1); track t.id) {<li (click)="t.n++">x</li>}')[0]).toContain("t.n++ changes the row t in place, so the page won't update: change the list it comes from instead, by key or by $index")
  // an outer row in a nested loop: its own index, which it needs an alias for
  expect(rows('@for (g of items; track g.id) {<li><ul>@for (t of g.ts; track t.id) {<li (click)="g.open = true">x</li>}</ul></li>}')[0]).toContain('(items = items.with(i, { ...g, open: … }), with let i = $index on its @for)')
})

test("#839 P1a: no warning for the row's own locals, copies, or reading it", () => {
  expect(rows('@for (t of items; track t.id) {<li (click)="items = items.with($index, { ...t, done: true })">x</li>}')).toEqual([])
  expect(rows('@for (t of items; track t.id) {<li (click)="let t = { a: 1 }; t.a = 2">x</li>}')).toEqual([])
  expect(rows('@for (t of items; track t.id) {<li (click)="console.log(t.tags.slice().sort())">x</li>}')).toEqual([])
})
