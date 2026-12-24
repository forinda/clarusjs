// free-names.ts (#1788 review): the names code reads from outside it, by scope.
import { Parser } from 'acorn'
import { expect, test } from 'vitest'
import { freeNames } from '../../src/compiler/free-names.ts'

const free = (code: string) => freeNames(Parser.parse(code, { ecmaVersion: 'latest', sourceType: 'module' })).map((x: { name: string }) => x.name)

test('parameters, locals, catch and loop bindings, and a function\'s own name are its own; the rest are free', () => {
  expect(free('(a, b = c) => a + b + d')).toEqual(['c', 'd'])
  expect(free('function f(x = y) { const y = 1; return y + f }')).toEqual(['y']) // a default doesn't see the body
  expect(free('() => { if (a) { const x = 1 } return x }')).toEqual(['a', 'x']) // a block's const stays in its block
  expect(free('() => { for (const i of xs) i; try {} catch (e) { e } return typeof i }')).toEqual(['xs', 'i'])
  expect(free('(function g() { var v; { v = 2 } return g })')).toEqual([])
})

test('property names and member properties aren\'t reads; shorthand values and computed keys are', () => {
  expect(free('({ a: 1, b, [c]: 2, d() { return e } }).f[g]')).toEqual(['b', 'c', 'e', 'g'])
  expect(free('const { [k]: v = w, ...rest } = obj; v + rest')).toEqual(['k', 'w', 'obj'])
  expect(free('[a, b] = [b, a]; x.y = 1')).toEqual(['a', 'b', 'b', 'a', 'x'])
})

test('a module\'s imports and declarations are in scope; a class expression sees its own name', () => {
  expect(free("import { a } from 'm'; const b = 1; class C extends D { m() { return a + b + C } } (class E { n = E })")).toEqual(['D'])
})

test('a static block\'s var is its own; writes are told from reads (#1788 review)', async () => {
  expect(free('() => { class C { static { var limit = 0 } } return limit }')).toEqual(['limit'])
  const { resolve } = await import('../../src/compiler/free-names.ts')
  const w = resolve(Parser.parse('a = b; c++; [d] = e; ({ f } = g); for (h of i); ({ j = (k = 1) } = l); ({ m });', { ecmaVersion: 'latest' })).map((x: { id: { name: string }; write: boolean; shorthand: boolean }) => `${x.id.name}${x.write ? '!' : ''}${x.shorthand ? 's' : ''}`)
  expect(w).toEqual(['a!', 'b', 'c!', 'd!', 'e', 'f!s', 'g', 'h!', 'i', 'j!s', 'k!', 'l', 'ms']) // a shorthand's default isn't shorthand
})
