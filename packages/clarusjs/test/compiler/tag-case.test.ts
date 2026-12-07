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

// Content the browser reads as CSS, or as a page directive, takes no data: escape() makes it safe for HTML, not there.
test.each([
  ['a layout <head>', '<html><head><style>.a { color: {{ props.c }} }</style></head><body></body></html>'],
  ['an <svg>', '<div><svg><style>.a { fill: {{ props.c }} }</style></svg></div>'],
  ['an @if branch', '<div>@if (props.on) { <style>.a { color: {{ props.c }} }</style> }</div>'],
])('a {{ }} hole in a <style> inside %s is refused', (_, source) => {
  expect(() => server(source)).toThrow(/custom property/)
})

test.each(['refresh', 'Refresh', 'set-cookie'])('content on <meta http-equiv="%s"> takes no data', (equiv) => {
  expect(() => server(`<html><head><meta http-equiv="${equiv}" [content]="props.v"></head><body></body></html>`)).toThrow(/static/)
  expect(() => server(`<html><head><meta http-equiv="${equiv}" content="0;url={{ props.v }}"></head><body></body></html>`)).toThrow(/static/)
})

test('content on other <meta> tags still takes data', () => {
  expect(() => server('<html><head><meta name="description" [content]="props.v"></head><body></body></html>')).not.toThrow()
})
