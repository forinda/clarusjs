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
