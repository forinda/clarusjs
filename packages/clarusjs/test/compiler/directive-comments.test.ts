// #1477: a comment in a directive's type or default is no code: an apostrophe in /* don't */ opens no string,
// a bracket in one opens nothing, and a // comment after the type ends it at the line end.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { parse } from '../../src/compiler/parse.ts'
import { generateTs } from '../../src/check/generate.ts'

const inputs = (src: string) => parse(src, 'x.tscl').inputs.map((i) => [i.name, i.type, i.default])

test("an apostrophe in a /* … */ comment after a type opens no string", () => {
  const src = "@input label: string /* don't */\n@input size: number = 1\n<p>{{ label }}</p>\n"
  expect(inputs(src)).toEqual([['label', "string /* don't */", undefined], ['size', 'number', '1']])
  expect(compile(src, { file: 'x.tscl', target: 'server' }).code).not.toContain("don't")
})

test('a // comment after a type or a default ends it at the line end, and stays out of the type', () => {
  const src = "@input label: string // the label's text\n@input size: number = 1 // in rem\n@type T = 'a' | 'b' // don't\n<p>{{ label }} {{ size }}</p>\n"
  expect(inputs(src)).toEqual([['label', 'string', undefined], ['size', 'number', '1']])
  expect(parse(src, 'x.tscl').types.map((t) => t.type)).toEqual(["'a' | 'b'"])
  expect(compile(src, { file: 'x.tscl', target: 'server' }).code).not.toContain('rem')
  expect(generateTs(src, 'x.tscl').code).not.toMatch(/\/\/ (the label|in rem|don't)/)
})

test('a { or < in a comment inside a generic type opens no bracket', () => {
  const src = "@input items: Array<string /* { or < */>\n@type Rows = Map<string, // keyed by id {\n  number>\n<p>{{ items.length }}</p>\n"
  expect(inputs(src)).toEqual([['items', 'Array<string /* { or < */>', undefined]])
  expect(parse(src, 'x.tscl').types.map((t) => t.type)).toEqual(['Map<string, // keyed by id {\n  number>'])
})

test('a quote or // inside a string literal type is still a string', () => {
  const src = "@input mode: \"don't\" | 'a//b' = 'a//b'\n<p>{{ mode }}</p>\n"
  expect(inputs(src)).toEqual([['mode', "\"don't\" | 'a//b'", "'a//b'"]])
})

// #1480: @event and @import lines skip a trailing comment; the <…> of @type and @interface skips strings and comments.
test('a trailing comment after @event stays out of its type', () => {
  const src = "@event change: string // the new value\n@event close /* no value */\n@event pick: 'a//b'; // note\n<p></p>\n"
  expect(parse(src, 'x.tscl').events.map((e) => [e.name, e.type])).toEqual([['change', 'string'], ['close', 'void'], ['pick', "'a//b'"]])
  expect(generateTs(src, 'x.tscl').code).not.toMatch(/the new value|no value|note/)
})

test('a trailing comment after @import is skipped, and // in a specifier stays', () => {
  const src = "@import card from './card.tscl' // note\n@import type { A } from './t' /* types */\n@import { b } from './a//b.ts' // data\n@import './x.css' // styles\n<p>{{ b }}</p>\n"
  const p = parse(src, 'x.tscl')
  expect(p.imports.map((m) => [m.name, m.from])).toEqual([['card', './card.tscl']])
  expect(p.typeImports.map((m) => [m.clause, m.from])).toEqual([['{ A }', './t']])
  expect(p.dataImports.map((m) => [m.clause, m.from])).toEqual([['{ b }', './a//b.ts']])
  expect(p.cssImports.map((m) => m.from)).toEqual(['./x.css'])
})

test("a > in a comment or string in a @type's type parameters doesn't close them", () => {
  const src = "@type Box<T /* > */> = { v: T }\n@type Pick<K extends 'a>b'> = K\n<p></p>\n"
  expect(parse(src, 'x.tscl').types.map((t) => [t.name, t.params, t.type])).toEqual([['Box', '<T /* > */>', '{ v: T }'], ['Pick', "<K extends 'a>b'>", 'K']])
})

// #1512 review: every comment in a trailing sequence is skipped; regex literals in defaults and escaped quotes in type parameters are no comment or string end.
test('a sequence of trailing comments after @import and @event is skipped', () => {
  const src = "@import card from './card.tscl' /* first */ // second\n@event close /* first */ // second\n<p></p>\n"
  const p = parse(src, 'x.tscl')
  expect(p.imports.map((m) => [m.name, m.from])).toEqual([['card', './card.tscl']])
  expect(p.events.map((e) => [e.name, e.type])).toEqual([['close', 'void']])
})

test('a regex literal default with // or /* in it is the whole default', () => {
  const src = "@input a: RegExp = /https?:\\/\\// // note\n@model b: RegExp = /[/*]/\n@context c: RegExp = /x*/\n<p>{{ a }}</p>\n"
  const p = parse(src, 'x.tscl')
  expect([...p.inputs, ...p.contexts].map((i) => [i.name, i.default])).toEqual([['a', '/https?:\\/\\//'], ['b', '/[/*]/'], ['c', '/x*/']])
  expect(p.nodes.length).toBeGreaterThan(0)
})

test("an escaped quote in a @type's or @interface's type parameters doesn't end the string", () => {
  const src = "@type X<T extends 'a\\'b'> = T\n@interface Y<T extends \"a\\\">\"> { v: T }\n<p></p>\n"
  expect(parse(src, 'x.tscl').types.map((t) => [t.name, t.params])).toEqual([['X', "<T extends 'a\\'b'>"], ['Y', '<T extends "a\\">">']])
})

test('a regex literal after a prefix keyword (typeof, void, …) is a regex, not division (#1512)', () => {
  const src = "@input a: boolean = typeof /[/*]/ === 'object'\n@input b: unknown = void /x\\/\\//\n<p>{{ a }}</p>\n"
  const p = parse(src, 'x.tscl')
  expect(p.inputs.map((i) => [i.name, i.default])).toEqual([['a', "typeof /[/*]/ === 'object'"], ['b', 'void /x\\/\\//']])
})
