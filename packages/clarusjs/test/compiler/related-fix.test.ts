// #2076 P4: an error that's about two places names the other one (`related`: "first declared here"), and an error
// with one certain fix carries it (`fix`: edits to the source, as a lint finding's). The message is unchanged.
import { expect, test } from 'vitest'
import { compile, ClarusError } from '../../src/compiler/index.ts'

const file = 'src/components/demo-card.tscl'
function thrown(source: string): ClarusError {
  try { compile(source, { file, target: 'server' }) } catch (e) { if (e instanceof ClarusError) return e; throw e }
  throw new Error('compiled')
}
const at = (line: number, column: number, label: string) => ({ file, line, column, label })

test('a name declared or imported twice names its first place', () => {
  expect(thrown('@input title: string\n@input title: string\n<p>{{ title }}</p>\n').related).toEqual([at(1, 8, 'first declared here')])
  expect(thrown('@event saved\n@event saved\n<button (click)="saved()">Save</button>\n').related).toEqual([at(1, 8, 'first declared here')])
  expect(thrown("@import infoCard from './a.tscl'\n@import infoCard from './b.tscl'\n<info-card />\n").related).toEqual([at(1, 1, 'first imported here')])
  expect(thrown('@type Row = { id: number }\n@type Row = { id: string }\n<p>row</p>\n').related).toEqual([at(1, 1, 'first declared here')])
})

test('a second one of what a component has one of names the first', () => {
  expect(thrown('<script>\n  const a = 1\n</script>\n<script>\n  const b = 2\n</script>\n<p>{{ a }}</p>\n').related).toEqual([at(1, 1, 'the first <script>')])
  expect(thrown('<script server>\n  const a = 1\n</script>\n<script server>\n  const b = 2\n</script>\n<p>{{ a }}</p>\n').related).toEqual([at(1, 1, 'the first <script server>')])
  expect(thrown('@extends button\n@extends button\n@if (true) {\n  <button>a</button>\n} @else {\n  <button>b</button>\n}\n').related).toEqual([at(1, 1, 'the first @extends')])
  expect(thrown('@attrs\n@attrs\n<div [...]="$attrs">a</div>\n').related).toEqual([at(1, 1, 'the first @attrs')])
  expect(thrown('<script lang="ts">\n  const p = defProps<{ a: string }>()\n  const q = defProps<{ b: string }>()\n</script>\n<p>{{ p.a }}</p>\n').related).toEqual([at(2, 3, 'the first defProps()')])
})

test('@attrs and defAttrs() name each other', () => {
  const e = thrown('@attrs\n<script lang="ts">\n  const rest = defAttrs()\n</script>\n<div [...]="rest">a</div>\n')
  expect(e.code).toBe('CL0002')
  expect(e.related).toEqual([at(1, 1, '@attrs here')])
})

test('a slot filled twice and a second spread name the first', () => {
  const page = "@import infoCard from './info-card.tscl'\n<div>\n  <info-card>\n    @slot('title') {\n      <b>a</b>\n    }\n    @slot('title') {\n      <b>b</b>\n    }\n  </info-card>\n</div>\n"
  expect(thrown(page).related).toEqual([at(4, 5, 'first filled here')])
  expect(thrown('<div [...]="{ id: \'a\' }" [...]="{ title: \'b\' }">x</div>\n').related).toEqual([at(1, 6, 'the first [...]')])
  expect(thrown("@import infoCard from './info-card.tscl'\n<div><info-card [...]=\"{ a: 1 }\" [...]=\"{ b: 2 }\" /></div>\n").related).toEqual([at(2, 17, 'the first [...]')])
})

test("a closing tag inside a block that's still open names where the block opened", () => {
  const e = thrown('<div>\n  @if (true) {\n    <p>a</p>\n</div>\n')
  expect(e.code).toBe('CL0020')
  expect(e.related).toEqual([at(2, 3, 'the @if block opened here')])
})

test('an error about one place has no related; its message is unchanged', () => {
  const e = thrown('<p>{{ title </p>\n')
  expect(e.related).toBeUndefined()
  expect(e.fix).toBeUndefined()
  expect(thrown('@input title: string\n@input title: string\n<p>{{ title }}</p>\n').message).toBe(`${file}:2:8 "title" is declared twice: also at line 1`)
})

test("a factory's old name has a fix renaming every old call, unless the new name is taken", () => {
  const source = '<script lang="ts">\n  const p = props<{ a: string }>()\n  let m = model<string>(() => "x")\n</script>\n<p>{{ p.a }}</p>\n'
  const e = thrown(source)
  expect(e.code).toBe('CL0050')
  const at2 = source.indexOf('props<'), at3 = source.indexOf('model<')
  expect(e.fix).toEqual([{ start: at2, end: at2 + 5, text: 'defProps' }, { start: at3, end: at3 + 5, text: 'defModel' }])
  const taken = '<script lang="ts">\n  import { defProps } from "./mine.ts"\n  const p = props<{ a: string }>()\n</script>\n<p>{{ p.a }}</p>\n'
  expect(thrown(taken).fix).toBeUndefined()
})

test('an import repeated as written has a fix removing the repeat; a different one has none', () => {
  const source = "@import infoCard from './info-card.tscl'\n@import infoCard from './info-card.tscl'\n<info-card />\n"
  const e = thrown(source)
  const second = source.indexOf('@import', 1)
  expect(e.fix).toEqual([{ start: second, end: second + "@import infoCard from './info-card.tscl'\n".length, text: '' }])
  expect(thrown("@import infoCard from './a.tscl'\n@import infoCard from './b.tscl'\n<info-card />\n").fix).toBeUndefined()
})

test('a factory name written with an escape gets no fix (its token is longer than the name)', () => {
  expect(thrown('<script lang="ts">\n  const p = pr\\u006fps<{ a: string }>()\n</script>\n<p>{{ p.a }}</p>\n').fix).toBeUndefined()
})

// Two script imports of one name are the script parser's error (CL0059) before this check sees them; an import in the
// script and an @import of the same name reach it.
test("an import in the script and an @import of one name get no fix: only a template @import's line is its whole statement", () => {
  const source = "@import infoCard from './c.tscl'\n<script lang=\"ts\">\n  import infoCard from './c.tscl'\n</script>\n<info-card />\n"
  const e = thrown(source)
  expect(e.code).toBe('CL0002')
  expect(e.fix).toBeUndefined()
})
