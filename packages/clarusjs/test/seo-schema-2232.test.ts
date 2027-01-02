// #2232: schema()'s edge cases are errors that name the field: a field named __proto__, a value that refers to itself,
// undefined in a list, a URL with no host, a date that isn't ISO 8601.
import { expect, test } from 'vitest'
import { schema } from '../src/seo.ts'

test('__proto__ is refused, as a field and inside an object', () => {
  expect(() => schema('X').set('__proto__', { a: 1 })).toThrow('clarusjs/seo: X: a field named __proto__ is refused')
  expect(() => schema('X').set('n', JSON.parse('{"__proto__": 1}'))).toThrow('clarusjs/seo: X.n: a field named __proto__ is refused')
})

test('a cycle names the field', () => {
  const a: Record<string, unknown> = {}
  a.self = a
  expect(() => schema('X').set('n', a as never)).toThrow('clarusjs/seo: X.n.self refers to itself: JSON-LD is a tree')
  const list: unknown[] = []
  list.push(list)
  expect(() => schema('X').set('n', list as never)).toThrow('clarusjs/seo: X.n[0] refers to itself')
})

test('undefined in a list says so', () => {
  expect(() => schema('X').set('n', [undefined] as never)).toThrow('clarusjs/seo: X.n[0] is undefined: leave it out of the list')
})

test('a URL needs a host', () => {
  expect(() => schema('X').url('u', 'https://')).toThrow('clarusjs/seo: X.u "https://" is not a URL')
  expect(schema('X').url('u', 'https://example.com/a').build().u).toBe('https://example.com/a')
})

test('a date is ISO 8601', () => {
  expect(() => schema('X').date('d', 'Tuesday 5')).toThrow('clarusjs/seo: X.d "Tuesday 5" is not an ISO 8601 date (2027-02-01, or 2027-02-01T18:00:00Z)')
  for (const d of ['2027-02-01', '2027-02-01T18:00', '2027-02-01T18:00:00Z', '2027-02-01T18:00:00.5+03:00']) expect(schema('X').date('d', d).build().d).toBe(d)
})
