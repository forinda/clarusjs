// Semantic tokens for the template syntax, so editors without the TextMate grammar colour it.
import { expect, test } from 'vitest'
import { blankOut, scan } from '../src/blank.ts'
import { tokensOf, TOKEN_TYPES } from '../src/tokens.ts'

/** Tokens as `line:char text type`, for readable assertions. */
const show = (source: string, components: string[] = []) => {
  const lines = source.split('\n')
  return tokensOf(source, new Set(components)).map((t) => `${t.line}:${t.character} ${lines[t.line]!.slice(t.character, t.character + t.length)} ${TOKEN_TYPES[t.type]}`)
}

test('directives, blocks, holes, comments, bindings and component tags', () => {
  const source = "@import card from './card.tscl'\n{{-- a\nnote --}}\n@if (ok) {<card [title]=\"t\" (rate)=\"go()\" [(open)]=\"o\">{{ x }}</card>} @else {<i></i>}\n"
  expect(show(source, ['card'])).toEqual([
    '0:0 @import keyword',
    '1:0 {{-- a comment',
    '2:0 note --}} comment',
    '3:0 @if keyword',
    '3:11 card type',
    '3:16 [ operator',
    '3:17 title variable',
    '3:22 ] operator',
    '3:28 ( operator',
    '3:29 rate variable',
    '3:33 ) operator',
    '3:42 [( operator',
    '3:44 open variable',
    '3:48 )] operator',
    '3:55 {{ macro',
    '3:60 }} macro',
    '3:64 card type',
    '3:71 @else keyword',
  ])
})

test('a file that doesn\'t parse still gets tokens', () => {
  expect(() => tokensOf('<div>\n  @if (x {\n  <p>{{ a.', new Set())).not.toThrow()
  expect(show('<div>\n  @if (x {\n  <p>{{ a.')).toEqual(['1:2 @if keyword', '2:5 {{ macro'])
})

test('#880 @transition, @event, @context, @layout and @extends are keywords', () => {
  const source = "@event change: string\n@context theme: { tone: string }\n@layout none\n@extends button\n@transition ('fade') {\n  @if (ok) {<i></i>}\n}\n"
  expect(show(source)).toEqual(['0:0 @event keyword', '1:0 @context keyword', '2:0 @layout keyword', '3:0 @extends keyword', '4:0 @transition keyword', '5:2 @if keyword'])
})

test('review #1471: @transition{ is a keyword too', () => {
  expect(show('@transition{\n  @if (ok) {<i></i>}\n}\n')).toEqual(['0:0 @transition keyword', '1:2 @if keyword'])
})

test('review #1471: a directive-like line inside an element is no keyword', () => {
  expect(show('<div>\n@context docs\n</div>\n')).toEqual([])
})

// #880 item 15: an unclosed hole (being typed) marks its {{ and the rest of the file still gets its tokens.
test('#880: after an unclosed {{ the rest of the file is still coloured', () => {
  const source = '<p>{{ name </p>\n@if (ok) {<card [title]="t" />}\n'
  expect(show(source, ['card'])).toEqual([
    '0:3 {{ macro',
    '1:0 @if keyword',
    '1:11 card type',
    '1:16 [ operator',
    '1:17 title variable',
    '1:22 ] operator',
  ])
})

// #1590 review: an unclosed {{ before a hole that ends the file (no newline after it) still recovers: the file's last
// }} closes the later hole, not the unclosed one.
test('#880: an unclosed {{ before a hole at the very end of the file', () => {
  expect(show('{{ incomplete\n<card />\n{{ valid }}', ['card'])).toEqual(['0:0 {{ macro', '1:1 card type', '2:0 {{ macro', '2:9 }} macro'])
})

// #1590 review: holes are first searched only up to the next {{ (so many unclosed ones stay linear); a hole holding
// a {{ in a string still closes at its own }}.
test('a hole whose string holds {{ closes at its own }}', () => {
  expect(show('{{ "{{" + a }}\n{{ b }}', [])).toEqual(['0:0 {{ macro', '0:12 }} macro', '1:0 {{ macro', '1:5 }} macro'])
})

// #1590 review: after an unclosed {{ the HTML view still blanks the rest of the file, but a later <script> body is
// still a script (no template tokens in it) and a later directive is still one.
test('#880: after an unclosed {{ a later <script> and directive are still found', () => {
  const source = '<p>{{ name </p>\n@if (ok) {\n<b>x</b>\n}\n@import c from \'./c.tscl\'\n<script>\nconst t = "{{ a }}"\n</script>\n'
  expect(show(source, [])).toEqual(['0:3 {{ macro', '1:0 @if keyword', '4:0 @import keyword'])
  const { scripts, blank } = scan(source)
  expect(scripts.map(([a, b]) => source.slice(a, b))).toEqual(['\nconst t = "{{ a }}"\n'])
  expect(blankOut(source, blank)).toBe(source.slice(0, 3) + source.slice(3).replace(/[^\n]/g, ' '))
})

test('#1766: a component\'s kebab-case tag is coloured too (<info-card> for InfoCard), as hover reads it', () => {
  expect(show('<info-card></info-card>\n<InfoCard />\n<infocard />\n', ['InfoCard'])).toEqual(['0:1 info-card type', '0:13 info-card type', '1:1 InfoCard type'])
})

test('@attrs is a keyword, with or without its type', () => {
  expect(show('@attrs\n@attrs Field\n<div [...]="$attrs"></div>\n').filter((t) => t.endsWith('keyword'))).toEqual(['0:0 @attrs keyword', '1:0 @attrs keyword'])
})
