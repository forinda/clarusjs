// Data bound to a style stays in its place when the server renders it: one property's value with a ';', braces, a
// comment, an escape, an unpaired quote or paren, or a url() the URL check refuses is dropped; a declaration list keeps
// its ';' but not the rest. (A browser build keeps only the ';' and braces rule: test/compiler/style-forms.test.ts.)
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attrValue, styleValue } from '../../src/runtime/attrs.ts'
import { importCode } from '../helpers.ts'

const html = async (src: string, props: object = {}) => {
  const { code } = compile(src, { file: 'c.tscl', target: 'server', scope: 's', clientUrl: '/c.js' })
  return ((await importCode(code, 'styv', {}, true)) as { render: (p: object) => string }).render(props).replace(/ class="cl-c-s"/g, '')
}

test('styleValue drops a single property value that could add declarations, and url()s the URL check refuses', () => {
  for (const bad of ['red; position: fixed', '"a;b"', 'red}body{color: red', 'red{', '"red', "red'", 'calc(1px', 'calc(1px))', 'red /* x */', 'r\\65 d', 'url(javascript:alert(1))', 'URL( "JavaScript:x" )']) {
    expect(styleValue({ color: bad, margin: 0 }), JSON.stringify(bad)).toBe('margin: 0;')
  }
  expect(styleValue({ content: '"a"', width: 'calc(100% - (2 * 1em))', '--x': 'url("/a.png")', '--y': "url('https://x.test/a.png'), url(blob:x)" }))
    .toBe('content: "a"; width: calc(100% - (2 * 1em)); --x: url("/a.png"); --y: url(\'https://x.test/a.png\'), url(blob:x);')
  // A declaration list: ';' allowed (a data URL's too), braces, comments and refused url()s not.
  expect(styleValue(['color: red; margin: 0', 'x: y } a { b: c', 'background: url(javascript:x)', 'background: url(data:image/png;base64,AA)', '--split: 40%']))
    .toBe('color: red; margin: 0; background: url(data:image/png;base64,AA); --split: 40%;')
  expect(attrValue('style', 'color: red; margin: 0')).toBe('color: red; margin: 0')
  expect(attrValue('style', 'color: red } p { color: blue')).toBe(null)
  expect(attrValue('style', 'background: url(javascript:x)')).toBe(null)
})

test('[style.prop] and [style] drop such values when rendered on the server', async () => {
  const src = "@input c: string\n<div><p style=\"margin: 0\" [style.color]=\"c\">x</p><i [style]=\"c\">y</i></div>"
  expect(await html(src, { c: 'red; position: fixed' })).toBe('<div><p style="margin: 0;">x</p><i style="red; position: fixed">y</i></div>')
  expect(await html(src, { c: 'x}a{b: c' })).toBe('<div><p style="margin: 0;">x</p><i>y</i></div>')
})
