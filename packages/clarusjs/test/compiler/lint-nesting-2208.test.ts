// #2208, #2218: html-nesting covers more of what the HTML parser rewrites (WHATWG §13.2.6.4.7 "in body", §13.2.6.4.9
// "in table"), checked in Chromium, and reports a cause once: after a <p> (or an <a>, a <button>, a list item, a
// <select>) the parser closes, the rule no longer counts it open.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const nesting = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'html-nesting').map((m) => m.message)

test('text and holes straight in a table part are moved out of the table', () => {
  expect(nesting('<table><tbody><tr>{{ n }}<td>x</td></tr></tbody></table>\n')).toEqual([
    '{{ }} straight inside <tr> (line 1): the browser moves what it writes out of the table, to just before it. Put it in a <td> or <th>',
  ])
  expect(nesting('<table>y<tbody><tr><td>x</td></tr></tbody></table>\n')).toEqual([
    'Text "y" straight inside <table> (line 1): the browser moves it out of the table, to just before it. Put it in a <td>, <th> or <caption>',
  ])
  expect(nesting('<table>\n  <tbody>\n    <tr><td>x</td></tr>\n  </tbody>\n</table>\n')).toEqual([])
})

test('select, option and nobr', () => {
  expect(nesting('<div><select><select><option>a</option></select></select></div>\n')).toEqual([
    '<select> (line 1) inside <select> (line 1): selects can\'t nest, so the browser closes the outer <select> before the inner one. Move the inner one out',
  ])
  expect(nesting('<div><select><input /></select></div>\n')).toEqual([
    '<input> (line 1) inside <select> (line 1): the browser closes the <select> before the <input>, so the <input> ends up after it. Move it out of the <select>',
  ])
  expect(nesting('<select><option>a<option>b</option></option></select>\n')).toEqual([
    '<option> (line 1) inside <option> (line 1): the browser closes the outer <option> before the inner one, so they become siblings. Close the first <option> before the next',
  ])
  expect(nesting('<div><nobr><nobr>x</nobr></nobr></div>\n')).toEqual([
    '<nobr> (line 1) inside <nobr> (line 1): the browser closes the outer <nobr> before the inner one. Move the inner one out',
  ])
})

test('one report for one cause (#2218)', () => {
  expect(nesting('<p><div><div><div>x</div></div></div></p>\n')).toHaveLength(1)
  expect(nesting('<p><ul><li>x</li></ul></p>\n')).toHaveLength(1)
  expect(nesting('<p><div>x</div><div>y</div></p>\n')).toHaveLength(1)
})
