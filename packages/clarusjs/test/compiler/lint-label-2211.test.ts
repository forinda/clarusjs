// #2211: label-field follows what HTML's labelable elements are (WHATWG §4.10.2): button, input (not hidden), meter,
// output, progress, select, textarea, and form-associated custom elements (any hyphenated tag: lint can't tell).
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const labels = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'label-field').length

test('a button or a custom element inside names the label', () => {
  expect(labels('<div><label>B <button type="button">b</button></label><label>C <my-input></my-input></label></div>\n')).toBe(0)
})

test('a hidden input, an empty for, or a field in a <template> doesn\'t', () => {
  expect(labels('<div><label>D <input type="hidden" /></label></div>\n')).toBe(1)
  expect(labels('<div><label for="">E</label></div>\n')).toBe(1)
  expect(labels('<div><label><template><input /></template></label></div>\n')).toBe(1)
  expect(labels('<div><label>F <input type="HIDDEN" /></label></div>\n')).toBe(1)
})

test('what passed still passes', () => {
  expect(labels('<div><label>A <input /></label><label for="x">X</label><label>S <select></select></label></div>\n')).toBe(0)
})
