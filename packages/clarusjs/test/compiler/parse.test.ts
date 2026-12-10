import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parse } from '../../src/compiler/parse.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

const counter = readFileSync(new URL('../fixtures/counter.tscl', import.meta.url), 'utf8')

function parseError(source: string): ClarusError {
  try { parse(source, 'x.tscl') } catch (e) { return e as ClarusError }
  throw new Error('expected parse to throw')
}

test('parses the counter component', () => {
  const f = parse(counter, 'counter.tscl')
  expect(f.inputs).toMatchObject([{ name: 'start', type: 'number', default: '0' }])
  expect(f.script?.code).toContain('let count = state(start)')
  expect(f.nodes).toHaveLength(1)
  expect(f.nodes[0]).toMatchObject({
    type: 'element',
    tag: 'button',
    attrs: [{ kind: 'event', name: 'click', expr: 'add()' }],
    children: [
      { type: 'text', value: 'Clicked ' },
      { type: 'expr', expr: 'count' },
      { type: 'text', value: ' times (double: ' },
      { type: 'expr', expr: 'double' },
      { type: 'text', value: ')' },
    ],
  })
})

test('script start offset points inside the script block', () => {
  const f = parse(counter, 'counter.tscl')
  expect(counter.slice(f.script!.start, f.script!.start + f.script!.code.length)).toBe(f.script!.code)
})

test('parses @import directives', () => {
  const f = parse(`@import counter from '../components/counter.tscl'\n@import greeting from "./greeting.tscl"\n<p>x</p>`, 'p.tscl')
  expect(f.imports).toMatchObject([
    { name: 'counter', from: '../components/counter.tscl' },
    { name: 'greeting', from: './greeting.tscl' },
  ])
})

test('parses self-closing components with prop bindings', () => {
  const f = parse('<counter [start]="3" />', 'p.tscl')
  expect(f.nodes[0]).toMatchObject({ type: 'element', tag: 'counter', attrs: [{ kind: 'prop', name: 'start', expr: '3' }], children: [] })
})

test('parses static and boolean attributes', () => {
  const f = parse('<a href="/x" hidden>y</a>', 'p.tscl')
  expect(f.nodes[0]).toMatchObject({ attrs: [{ kind: 'static', name: 'href', value: '/x' }, { kind: 'static', name: 'hidden', value: true }] })
})

test('void elements close themselves', () => {
  const f = parse('<input disabled>\n<p>x</p>', 'p.tscl')
  expect(f.nodes.map((n) => n.type === 'element' && n.tag)).toEqual(['input', 'p'])
})

test('unclosed element reports file:line:col', () => {
  const e = parseError('<p>a</p>\n<div>\n  <span>')
  expect(e).toBeInstanceOf(ClarusError)
  expect(e.message.startsWith('x.tscl:3:3 ')).toBe(true)
})

test('mismatched close tag is an error', () => {
  expect(parseError('<div></span>').message).toMatch(/x\.tscl:1:6 .*span/)
})

test('unclosed {{ is an error', () => {
  expect(parseError('<p>{{ x </p>').message).toMatch(/x\.tscl:1:4 /)
})

test('interpolation inside attributes is parsed into parts', () => {
  const f = parse('<a href="/u/{{ id }}/x">x</a>', 'x.tscl')
  expect(f.nodes[0]).toMatchObject({ attrs: [{ kind: 'interp', name: 'href', parts: ['/u/', { expr: 'id', start: 12 }, '/x'] }] })
})

test('an unclosed {{ in an attribute value is a located error', () => {
  expect(parseError('<a href="{{ url">x</a>').message).toMatch(/^x\.tscl:1:10 .*unclosed \{\{ in attribute value/)
})

test('unknown directive is an error', () => {
  expect(parseError('@foo bar\n<p>x</p>').message).toMatch(/x\.tscl:1:1 .*@foo/)
})

test('second script block is an error', () => {
  expect(parseError('<script>a</script>\n<script>b</script>').message).toMatch(/x\.tscl:2:1 /)
})

test('a directive may end with a semicolon, as the same line in TypeScript would', () => {
  const src = [
    "@import card from './card.tscl';",
    "@import './x.css';",
    "@import type { User } from './user.ts';",
    "@import nav from './nav.ts';",
    "@input title: string = 'Hi';",
    '@input count: number;',
    "@input opts: { a: number } = {\n  a: 1,\n};",
    "@model value: string = '' ;",
    '@context theme: string;',
    '@event pick: string;',
    '@event close;',
    '@type Size = "sm" | "lg";',
    '@extends button;',
    '@layout none;',
    '<card />',
  ].join('\n')
  const p = parse(src, 'src/components/semi-card.tscl')
  expect(p.imports.map((x) => x.from)).toEqual(['./card.tscl'])
  expect(p.cssImports.map((x) => x.from)).toEqual(['./x.css'])
  expect(p.typeImports.map((x) => x.from)).toEqual(['./user.ts'])
  expect(p.dataImports.map((x) => x.from)).toEqual(['./nav.ts'])
  expect(p.inputs.map((x) => [x.name, x.type, x.default])).toEqual([['title', 'string', "'Hi'"], ['count', 'number', undefined], ['opts', '{ a: number }', '{\n  a: 1,\n}'], ['value', 'string', "''"]])
  expect(p.contexts.map((x) => [x.name, x.type])).toEqual([['theme', 'string']])
  expect(p.events.map((x) => [x.name, x.type])).toEqual([['pick', 'string'], ['close', 'void']])
  expect(p.types.map((x) => x.type)).toEqual(['"sm" | "lg"'])
  expect(p.extends?.tag).toBe('button')
  expect(p.layout).toBe('none')
})

test('a semicolon inside a directive\'s string or default stays part of it', () => {
  const p = parse("@input sep: string = ';';\n@input css: string = 'a;b'\n<p>{{ sep }}{{ css }}</p>", 'src/components/semi-str.tscl')
  expect(p.inputs.map((x) => x.default)).toEqual(["';'", "'a;b'"])
})

