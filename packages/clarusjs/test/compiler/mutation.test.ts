// #350: state changed in place (items.push(x), form.a = 1) doesn't notify, so the page doesn't update: a located
// warning, in scripts and event handlers, saying what to write instead. Since #1299 the compiler writes the copy itself
// where it can (path-writes.test.ts): the warning is left for what it can't (an optional chain, a @for row's item).
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const warnings = (body: string, template = '<p>{{ items.length }} {{ form.a }}</p>') => {
  const source = `<script>\n  let items = state([])\n  let form = state({ a: 0, b: { c: 1 } })\n  let tags = state(new Set())\n${body}\n</script>\n${template}\n`
  return compile(source, { file: 'a.tscl', target: 'client' }).warnings.map((w) => w.message)
}

test('#1299: a change in place to a state, in a script or a handler, is compiled to a copy: no warning', () => {
  expect(warnings([
    '  function a() { items.push(1); items.sort(); items.splice(0, 1); tags.add(1) }',
    '  function b(i) { form.a = 1; form.b.c++; items[0] = 2; delete form.a; items[i].tags.push(1); form[\'a\'] = 1 }',
  ].join('\n'), '<div>\n<button type="button" (click)="items.push(1); form.b.c = 2">Add</button>\n<p>{{ items.length }} {{ form.a }}</p>\n</div>')).toEqual([])
})

test('an optional chain (nothing to copy when it is missing) keeps the warning, with the copy to write instead', () => {
  expect(warnings('  function add() { items?.push(1) }')).toEqual([
    "a.tscl:5:20 items.push() changes items in place, so the page won't update: assign a new value instead (items = [...items, …])",
  ])
  expect(warnings('  function f() { form?.b.push(1) }')[0]).toContain('(form = { ...form, b: … })')
  expect(warnings('  function f(i) { items[i]?.tags.push(1) }')[0]).toContain("items[…].tags.push() changes items in place, so the page won't update: assign a new value instead (items = items.with(i, { ...items[i], tags: … }), or items.map(…))")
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
