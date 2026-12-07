// HTML tag names are case-insensitive: <SCRIPT> is a <script> to the browser, so the compiler's rules for script,
// style and the elements that load things must hold whatever the case the tag is written in.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const server = (source: string) => compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' })

test.each(['SCRIPT', 'Script', 'sCrIpT'])('a hole in <%s> is refused, as in <script>', (tag) => {
  expect(() => server(`<div><${tag}>var a = {{ props.a }}</${tag}></div>`)).toThrow(/lowercase/)
})

test.each(['STYLE', 'Style'])('a hole in <%s> is refused', (tag) => {
  expect(() => server(`<div><${tag}>p { color: {{ props.c }} }</${tag}></div>`)).toThrow(/lowercase/)
})

test.each(['IFRAME', 'Link', 'META', 'Base', 'Object', 'EMBED'])('<%s> is held to the same rules as its lowercase form', (tag) => {
  expect(() => server(`<div><${tag} title="x"></${tag}></div>`)).toThrow(/lowercase/)
})

test('lowercase elements, other mixed-case HTML and components are unchanged', () => {
  expect(server('<div><svg><linearGradient id="g"></linearGradient></svg></div>').code).toContain('<linearGradient id=')
  expect(() => server("@import Script from './script.tscl'\n<div><Script /></div>\n")).not.toThrow()
})
