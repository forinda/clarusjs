// #1654: why a component is an island, and where: the first reason isIsland() finds, at its place in the source.
import { expect, test } from 'vitest'
import { islandReason, isIsland } from '../../src/compiler/ir.ts'
import { parse } from '../../src/compiler/parse.ts'

const why = (source: string) => islandReason(parse(source, 'x.tscl'), 'x.tscl', source)

test.each([
  ['a script that runs code', '<script>\n  let n = state(0)\n</script>\n<p>{{ n }}</p>\n', { because: 'script', detail: 'its <script> runs code', at: { line: 2, col: 3 } }],
  ['a script that defines a function', '<script>\n  const go = () => {}\n</script>\n<p>hi</p>\n', { because: 'script', detail: 'its <script> runs code', at: { line: 2, col: 3 } }],
  ['an event it sends', "<script lang=\"ts\">\n  const emit = defEvents<{ pick: string }>()\n</script>\n<p>x</p>\n", { because: 'events', detail: 'defEvents (pick)', at: { line: 2, col: 28 } }],
  ['(click)', '<script lang="ts">\n  import x from "./x.ts"\n</script>\n<p>\n  <button (click)="x()">go</button>\n</p>\n', { because: 'event', detail: '(click)', at: { line: 5, col: 11 } }],
  ['[(value)]', '<script lang="ts">\n  import x from "./x.ts"\n</script>\n<input [(value)]="x.v" />\n', { because: 'bind', detail: '[(value)]', at: { line: 4, col: 8 } }],
  ['[use]', '<script lang="ts">\n  import tip from "./tip.ts"\n</script>\n<b [use]="tip">x</b>\n', { because: 'use', detail: '[use]', at: { line: 4, col: 4 } }],
  ['[engine]', '<script lang="ts">\n  import f from "./f.ts"\n</script>\n<form [engine]="f"></form>\n', { because: 'engine', detail: '[engine]', at: { line: 4, col: 7 } }],
  ['@transition', '<script lang="ts">\n  import x from "./x.ts"\n</script>\n<div>\n  @transition (\'fade\') {\n    @if (x.on) {\n      <p>on</p>\n    }\n  }\n</div>\n', { because: 'transition', detail: '@transition', at: { line: 5, col: 3 } }],
  ['a model', '@model value: string\n<p>{{ value }}</p>\n', { because: 'model', detail: 'model value', at: { line: 1, col: 1 } }],
])('%s', (_, source, expected) => {
  expect(why(source)).toEqual(expected)
})

test('a component that only declares is no island, and isIsland agrees', () => {
  const source = '<script lang="ts">\n  import x from "./x.ts"\n  const { a } = defProps<{ a: string }>()\n</script>\n<p>{{ a }}</p>\n'
  expect(why(source)).toBeUndefined()
  expect(isIsland(parse(source, 'x.tscl'), 'x.tscl', source)).toBe(false)
})
