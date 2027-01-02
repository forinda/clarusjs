// #2214: an element with `is` is a customized built-in (WHATWG §4.13.1): its attributes are its class's, as a custom
// element's are, so attribute-name lets them be.
import { expect, test } from 'vitest'
import { lint } from '../../src/compiler/index.ts'

const names = (source: string) => lint(source, 'x.tscl').filter((m) => m.rule === 'attribute-name').map((m) => m.message)

test('attributes of a customized built-in pass', () => {
  expect(names('<div><button is="fancy-button" foo="1">x</button><ul is="x-list" bar><li>a</li></ul></div>\n')).toEqual([])
})

test('the same element without is is still checked', () => {
  expect(names('<div><button foo="1">x</button></div>\n')).toEqual(['<button> has no attribute "foo": did you mean for? for your own data, use data-foo'])
})
