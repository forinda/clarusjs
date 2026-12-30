// #810: a component has exactly one root element. A warning from 0.25, a compile error since 0.38.
import { expect, test } from 'vitest'
import { applyFixes, compile } from '../../src/compiler/index.ts'
import { lint } from '../../src/compiler/lint.ts'

const MSG = 'a component has one root element: wrap these in one (clarusjs migrate does it)'
// the compile error's message, in a list as the warnings were (empty: it compiles)
const roots = (src: string, file = 'src/components/x.tscl') => {
  try { compile(src, { file, target: 'server', clientUrl: '/x.js' }); return [] } catch (e) { return [(e as Error).message] }
}

test('one root: one element, one child component, or an @if … @else of one element each', () => {
  expect(roots('<section><h2>a</h2><p>b</p></section>')).toEqual([])
  expect(roots('@import badge from "./badge.tscl"\n<badge />')).toEqual([])
  expect(roots('@if (a) { <p>x</p> } @else if (b) { <i>y</i> } @else { <div>z</div> }')).toEqual([])
  // Not roots: whitespace, comments, <script>, <style>, <cl-head>
  expect(roots('<!-- c -->\n<cl-head><title>t</title></cl-head>\n<section>x</section>\n<script>\n  let a = 1\n</script>\n<style scoped>p{}</style>\n')).toEqual([])
})

test('several roots: a compile error, at the second root', () => {
  expect(roots('<h2>a</h2>\n<p>b</p>\n<p>c</p>')).toEqual([`src/components/x.tscl:2:1 ${MSG}`])
})

test('also an error: a <fragment> root, @for or @await at the top, a lone <slot />, an @if without @else or with several in a branch, text', () => {
  for (const src of [
    '@for (x of [1]) { <li>{{ x }}</li> }',
    '@await (p) { <p>…</p> } @then (v) { <p>{{ v }}</p> }',
    '@if (a) { <p>x</p><p>y</p> } @else { <p>z</p> }',
    'Hello',
  ]) expect(roots(src), src).toEqual([`src/components/x.tscl:1:1 ${MSG}`])
  // #2099: a <fragment> or a lone <slot /> is one wrapper already: the message says it renders no element
  expect(roots('<fragment><h2>a</h2><p>b</p></fragment>')).toEqual([expect.stringMatching(/^src\/components\/x\.tscl:1:1 .*<fragment> renders no element/)])
  expect(roots('<slot />')).toEqual([expect.stringMatching(/^src\/components\/x\.tscl:1:1 .*<slot \/> renders no element of its own/)])
})

test('one root at most: an @if chain without @else, of one element each', () => {
  expect(roots('@if (a) { <p>x</p> }')).toEqual([])
  expect(roots('@if (a) { <p>x</p> } @else if (b) { <aside>y</aside> }')).toEqual([])
})

test('not roots: what renders no box (head tags, hidden inputs, a static hidden), and @if of only those', () => {
  expect(roots('<meta charset="utf-8" />\n@if (a) { <meta name="d" content="x" /> }\n<title>t</title>\n<link rel="icon" href="/i.png" />\n<script inline>1</script>\n')).toEqual([])
  expect(roots('<button>a</button>\n<input type="file" hidden />\n')).toEqual([])
  expect(roots('@if (a) { <div>x</div>\n@if (n) { <input type="hidden" name="n" /> } } @else { <textarea></textarea><input type="hidden" name="f" /> }')).toEqual([])
  // a [hidden] binding can show it: still a root
  expect(roots('<button>a</button>\n<p [hidden]="h">b</p>\n')).toEqual([`src/components/x.tscl:2:1 ${MSG}`])
})

test('exempt: pages, layouts, whole documents, an empty template', () => {
  expect(roots('<h2>a</h2>\n<p>b</p>', 'src/pages/a.tscl')).toEqual([])
  expect(roots('<h2>a</h2>\n<p>b</p>', 'src/layouts/a.tscl')).toEqual([])
  expect(roots('<html><head></head><body><p>a</p></body></html>')).toEqual([])
  expect(roots('')).toEqual([])
})

const findings = (src: string) => lint(src, 'src/components/two-roots.tscl').filter((m) => m.rule === 'one-root')
const fix = (src: string) => applyFixes(src, findings(src))

test('the one-root lint rule reports the same, for clarusjs check and editors', () => {
  expect(findings('<h2>a</h2>\n<p>b</p>\n').map((m) => `${m.line}:${m.column} ${m.message}`)).toEqual([`2:1 ${MSG}`])
  expect(findings('<fragment><h2>a</h2><p>b</p></fragment>\n')).toHaveLength(1)
})

test('its fix wraps the roots in a <div>, leaving the rest of the file; the result has one root', () => {
  const source = '@input a: string = "A"\n<script>\n  let n = state(0)\n</script>\n\n<h1>{{ a }}</h1>\n<pre>  keep\n  this</pre>\n<button (click)="n++">{{ n }}</button>\n<!-- end -->\n\n<style scoped>\n  h1 { color: red; }\n</style>\n'
  const fixed = fix(source)
  expect(fixed).toBe('@input a: string = "A"\n<script>\n  let n = state(0)\n</script>\n\n<div>\n<h1>{{ a }}</h1>\n<pre>  keep\n  this</pre>\n<button (click)="n++">{{ n }}</button>\n</div>\n<!-- end -->\n\n<style scoped>\n  h1 { color: red; }\n</style>\n')
  expect(findings(fixed)).toEqual([])
})

test('its fix: declarations, <script> and <style> between the roots move above them, in order', () => {
  expect(fix("<p>a</p>\n@import './card.css'\n<script>\n  let n = state(0)\n</script>\n<p>{{ n }}</p>\n")).toBe("@import './card.css'\n<script>\n  let n = state(0)\n</script>\n<div>\n<p>a</p>\n<p>{{ n }}</p>\n</div>\n")
  for (const src of ['a\n@input name: string = "Ada"\n{{ name }}\n', '<a>1</a>\n<script server>\n  const x = 1\n</script>\n<b>{{ x }}</b>\n', '<a>1</a>\n<style scoped>a {}</style>\n<b>2</b>\n']) expect(findings(fix(src)), src).toEqual([])
})

test('its fix: a root <fragment> becomes a <div>; text and CRLF keep their rendering; none for a fragment in an @if branch', () => {
  expect(fix('<fragment>\n  <h2>a</h2>\n  <p>b</p>\n</fragment>\n')).toBe('<div>\n  <h2>a</h2>\n  <p>b</p>\n</div>\n')
  expect(fix('Hi <b>there</b> friend\n')).toBe('<div>\nHi <b>there</b> friend\n</div>\n')
  expect(fix('<b>a</b>\r\n<i>b</i>\r\n')).toBe('<div>\r\n<b>a</b>\r\n<i>b</i>\r\n</div>\r\n')
  expect(findings('@input a: boolean\n@if (a) { <fragment><b>1</b><i>2</i></fragment> } @else { <p>3</p> }\n')[0]!.fix).toBeUndefined()
})

test('#809 review: a root <fragment> closed with whitespace (</fragment >) becomes a <div> too', () => {
  expect(fix('<fragment>\n  <h2>a</h2>\n  <p>b</p>\n</fragment >\n')).toBe('<div>\n  <h2>a</h2>\n  <p>b</p>\n</div>\n')
})

test('#809 review: the <fragment> fix ends at its own closing tag; a comment or declaration after it stays as it is', () => {
  expect(fix('<fragment>\n  <h2>a</h2>\n  <p>b</p>\n</fragment>\n{{-- note --}}\n')).toBe('<div>\n  <h2>a</h2>\n  <p>b</p>\n</div>\n{{-- note --}}\n')
  expect(fix('<fragment><fragment><i>x</i></fragment><p>b</p></fragment>\n@input a: string\n')).toBe('<div><fragment><i>x</i></fragment><p>b</p></div>\n@input a: string\n')
  expect(fix('<fragment><p>x</p></fragment >\n{{-- note --}}\n')).toBe('<div><p>x</p></div>\n{{-- note --}}\n')
  // A </fragment> in a comment isn't the fragment's closing tag: the parser's is.
  expect(fix('<fragment>{{-- </fragment> --}}<p>x</p></fragment>\n')).toBe('<div>{{-- </fragment> --}}<p>x</p></div>\n')
  expect(fix('<fragment><!-- </fragment> --><p>x</p></fragment>\n')).toBe('<div><!-- </fragment> --><p>x</p></div>\n')
  // A self-closing root <fragment /> (it renders nothing): reported, with no fix (it used to become <div /><fragment />).
  expect(findings('<fragment />\n')).toHaveLength(1)
  expect(findings('<fragment />\n')[0]!.fix).toBeUndefined()
  expect(fix('<fragment />\n')).toBe('<fragment />\n')
})
