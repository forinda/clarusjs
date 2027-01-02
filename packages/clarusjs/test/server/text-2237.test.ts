// #2237: htmlToText() decodes Latin-1's and common named entities (case matters: &Eacute; is É), indents nested lists,
// breaks after a <summary> and each <option>, and keeps an image's alt apart from what's beside it.
import { expect, test } from 'vitest'
import { htmlToText } from '../../src/server/text.ts'

test('entities', () => {
  expect(htmlToText('<p>caf&eacute; &Eacute;t&eacute; &frac12; &deg; &laquo;x&raquo; &bull; &rarr; &times; &szlig; &yuml; &unknown;</p>')).toBe('café Été ½ ° «x» • → × ß ÿ &unknown;\n')
})

test('nested lists are indented', () => {
  expect(htmlToText('<ol><li>one<ul><li>a</li><li>b<ul><li>deep</li></ul></li></ul></li><li>two</li></ol>')).toBe('1. one\n  - a\n  - b\n    - deep\n2. two\n')
})

test('summary, options and images stand apart', () => {
  expect(htmlToText('<details><summary>Sum</summary>hidden</details>')).toBe('Sum\nhidden\n')
  expect(htmlToText('<select><option>opt1</option><option>opt2</option></select>')).toBe('opt1\nopt2\n')
  expect(htmlToText('<p><a href="/x">x</a><img alt="logo" src="/l.png">after</p>')).toBe('x (/x) logo after\n')
})
