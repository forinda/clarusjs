// #39, #279: <style> in .tscl files. <style scoped> is scoped with native @scope; a plain <style> and <style global>
// are global. Every component's top-level elements carry its scope class, so a parent's scope takes in a child
// component's top-level element and stops inside it.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { parse } from '../../src/compiler/parse.ts'
import { importCode } from '../helpers.ts'

const card = '<section class="card"><p>Hi</p><slot /></section>\n<style scoped>\n  :scope { border: 1px solid; }\n  p { color: teal; }\n</style>\n'
const scope = (id: string) => `@scope (.cl-c-${id}) to (:is([class^="cl-c-"], [class*=" cl-c-"]):not(.cl-c-${id}) > *) {`

test('top-level <style> blocks are the component stylesheet: scoped, global or plain; a <style> inside markup stays HTML', () => {
  const f = parse('<head><style>body{}</style></head>\n<style global>\n:root { --x: 1 }\n</style>\n<style scoped>p{}</style>\n<style>a{}</style>', 'x.tscl')
  expect(f.styles.map((s) => ({ css: s.css, mode: s.mode }))).toEqual([
    { css: '\n:root { --x: 1 }\n', mode: 'global' },
    { css: 'p{}', mode: 'scoped' },
    { css: 'a{}', mode: 'plain' },
  ])
  expect(JSON.stringify(f.nodes)).toContain('"tag":"style"') // the one in <head> is still an element
})

test('scoped styles: the CSS is wrapped in @scope on the scope class, which the top-level elements carry', async () => {
  const out = compile(card, { file: 'src/components/card.tscl', target: 'server', scope: 'card-1a2b' })
  expect(out.css).toBe(`${scope('card-1a2b')}\n  :scope { border: 1px solid; }\n  p:where(:scope, :scope *) { color: teal; }\n}\n`)
  expect(out.warnings).toEqual([])
  const { render } = await importCode(out.code, 'styles-card', {}, true)
  expect(render({}, { default: '<b>slot</b>' })).toBe('<section class="card cl-c-card-1a2b"><p>Hi</p><b>slot</b></section>')
})

test('a plain <style> and <style global> are global, without a warning', () => {
  const plain = compile('<p>x</p>\n<style>\nbody { margin: 0 }\n</style>', { file: 'src/g.tscl', target: 'server', scope: 'g-1' })
  expect(plain.css).toBe('\nbody { margin: 0 }\n')
  expect(plain.warnings).toEqual([])
  const g = compile('<p>x</p>\n<style global>\nbody { margin: 0 }\n</style>', { file: 'g.tscl', target: 'server', scope: 'g-1' })
  expect(g.css).toBe('\nbody { margin: 0 }\n')
  expect(g.warnings).toEqual([])
})

test('every component\'s top-level elements carry its scope class, styled or not', async () => {
  const none = compile('<p>x</p>', { file: 'n.tscl', target: 'server', scope: 'n-1' })
  expect(none.css).toBe('')
  expect((await importCode(none.code, 'styles-n', {}, true)).render()).toBe('<p class="cl-c-n-1">x</p>')
})

test('the scope class is merged with the element\'s own class: static, with holes, or bound', async () => {
  const src = '@input b: string = "B"\n<p class="a">1</p><p class="a {{ b }}">2</p><p [class]="b">3</p>'
  const { render } = await importCode(compile(src, { file: 'pages/m.tscl', target: 'server', scope: 'm-1' }).code, 'styles-merge', {}, true)
  expect(render()).toBe('<p class="a cl-c-m-1">1</p><p class="a B cl-c-m-1">2</p><p class="B cl-c-m-1">3</p>')
})

test('top-level elements inside @if and @for are marked too; components, text, <cl-head> and <script> are not (a page: several roots)', async () => {
  const src = '@import badge from "./badge.tscl"\n@input on: boolean = true\n@if (on) { <p>a</p> } @else { <span>b</span> }\n@for (n of [1, 2]) { <i>{{ n }}</i> }\n<badge />text\n<cl-head><title>t</title></cl-head>\n<style scoped>p{}</style>'
  const out = compile(src, { file: 'pages/x.tscl', target: 'server', scope: 's' })
  const { render } = await importCode(out.code, 'styles-blocks', { './badge.tscl': 'export const render = () => "<b>badge</b>"' }, true)
  expect(render()).toBe(' <p class="cl-c-s">a</p>  <i class="cl-c-s">1</i>  <i class="cl-c-s">2</i> <b>badge</b>text\n<cl-head><title>t</title></cl-head>')
})

test('the scope defaults to one derived from the file name', () => {
  const a = compile(card, { file: 'src/components/card.tscl', target: 'server' })
  expect(a.css).toMatch(/^@scope \(\.cl-c-card-[a-z0-9]+\)/)
  expect(compile(card, { file: 'src/components/card.tscl', target: 'server' }).css).toBe(a.css)
})

test('#146: @reference and @import at the start of a scoped style stay outside @scope (they are not valid in it)', () => {
  const src = '<div>x</div>\n<style scoped>\n  @reference "../styles/app.css";\n  @import "./extra.css";\n  :scope { @apply p-4; }\n</style>'
  const { css } = compile(src, { file: '/a/src/components/x.tscl', target: 'client', scope: 'x-1' })
  expect(css).toBe(`@reference "../styles/app.css";\n@import "./extra.css";\n${scope('x-1')}\n  :scope { @apply p-4; }\n}\n`)
})

test('head elements (title, meta, link, base) and the document element aren\'t marked: they\'re never styled by a scope', async () => {
  const src = '<html><head><title>t</title></head><body></body></html>\n<title>x</title>\n<meta name="a" content="b">\n<link rel="icon" href="/i.png">\n<base href="/">\n'
  const { render } = await importCode(compile(src, { file: 'h.tscl', target: 'server', scope: 'h-1' }).code, 'styles-head', {}, true)
  expect(render()).toBe('<html><head><title>t</title></head><body></body></html><title>x</title><meta name="a" content="b"><link rel="icon" href="/i.png"><base href="/">')
})

// #807: in <style scoped>, a selector without :scope or & also matches the top-level element: `.card` styles the root
// as in Vue and Svelte. `:where()` adds no specificity, so `.card` weighs what it says.
const R = ':where(:scope, :scope *)'
const scoped = (css: string) => compile(`<div class="card"><p>x</p></div>\n<style scoped>${css}</style>`, { file: 'c.tscl', target: 'server', scope: 'c-1' }).css.slice(scope('c-1').length, -3)

test('#807: a selector without :scope or & gets :where(:scope, :scope *) in its first compound', () => {
  expect(scoped('.card { a: 1 }')).toBe(`.card${R} { a: 1 }`)
  expect(scoped('.card h2 > a { a: 1 }')).toBe(`.card${R} h2 > a { a: 1 }`)
  expect(scoped('p,.card+.x, ul li{a:1}')).toBe(`p${R},.card${R}+.x, ul${R} li{a:1}`)
  expect(scoped('* { a: 1 }')).toBe(`*${R} { a: 1 }`)
  expect(scoped(':is(.a, .b) p { a: 1 }')).toBe(`:is(.a, .b)${R} p { a: 1 }`)
  expect(scoped('[data-x="a b, c{"] i { a: 1 }')).toBe(`[data-x="a b, c{"]${R} i { a: 1 }`)
  expect(scoped('/* a, b { */ .card { a: 1 }')).toBe(`/* a, b { */ .card${R} { a: 1 }`)
})

test('#807: before a pseudo-element, double or legacy single colon', () => {
  expect(scoped('p::before { a: 1 }')).toBe(`p${R}::before { a: 1 }`)
  expect(scoped('p:hover::after { a: 1 }')).toBe(`p:hover${R}::after { a: 1 }`)
  expect(scoped('p:first-line { a: 1 }')).toBe(`p${R}:first-line { a: 1 }`)
  expect(scoped('::selection { a: 1 }')).toBe(`${R}::selection { a: 1 }`)
})

test('#807: left as written: selectors with :scope or &, relative ones (> p), nested rules, non-style at-rules', () => {
  expect(scoped(':scope.card { a: 1 }')).toBe(':scope.card { a: 1 }')
  expect(scoped('.a + :scope.a, & p, > p { a: 1 }')).toBe('.a + :scope.a, & p, > p { a: 1 }')
  expect(scoped('[href*="&"] { a: 1 }')).toBe(`[href*="&"]${R} { a: 1 }`)
  expect(scoped('.card { a: 1; .x { b: 2 } &:hover { c: 3 } }')).toBe(`.card${R} { a: 1; .x { b: 2 } &:hover { c: 3 } }`)
  expect(scoped('@font-face { font-family: x; } @page :first { margin: 0 }')).toBe('@font-face { font-family: x; } @page :first { margin: 0 }')
})

test('#807: rules inside @media, @supports, @container and @layer are rewritten too', () => {
  expect(scoped('@media (width > 1px) { @supports (display: grid) { .card { a: 1 } } } @layer x { p { a: 1 } } @container (width > 1px) { p { a: 1 } }'))
    .toBe(`@media (width > 1px) { @supports (display: grid) { .card${R} { a: 1 } } } @layer x { p${R} { a: 1 } } @container (width > 1px) { p${R} { a: 1 } }`)
})

test('#807: @keyframes in a scoped block are renamed for the component, with the animations that use them', () => {
  expect(scoped('@keyframes spin { from { a: 0 } to { a: 1 } } .card { animation: spin 1s linear, fade 2s; } p { animation-name: spin; }'))
    .toBe(`@keyframes spin-c-1 { from { a: 0 } to { a: 1 } } .card${R} { animation: spin-c-1 1s linear, fade 2s; } p${R} { animation-name: spin-c-1; }`)
  // A keyframes name defined elsewhere (a global <style>) is left alone
  expect(scoped('p { animation: fade 1s }')).toBe(`p${R} { animation: fade 1s }`)
})

test('#807: escapes, prefixed animations, pseudo-elements inside groups', () => {
  expect(scoped('.md\\:flex p { a: 1 }')).toBe(`.md\\:flex${R} p { a: 1 }`)
  expect(scoped('.a\\ b { a: 1 }')).toBe(`.a\\ b${R} { a: 1 }`)
  expect(scoped('@media (x) { p::before { a: 1 } }')).toBe(`@media (x) { p${R}::before { a: 1 } }`)
  expect(scoped('@keyframes spin { to { a: 1 } } p { -webkit-animation: spin 1s }')).toBe(`@keyframes spin-c-1 { to { a: 1 } } p${R} { -webkit-animation: spin-c-1 1s }`)
})

test('#807 review: a hex escape takes the whitespace after it (.\\31 a is the class 1a)', () => {
  expect(scoped('.\\31 a { a: 1 }')).toBe(`.\\31 a${R} { a: 1 }`)
  expect(scoped('.\\32 xl\\:p-4 .b { a: 1 }')).toBe(`.\\32 xl\\:p-4${R} .b { a: 1 }`)
})

test('#809 review: at-rule names in any case; a form feed ends a compound; a name is matched whole, non-ASCII too', () => {
  expect(scoped('@MEDIA (min-width: 1px) { .a { b: 1 } }')).toBe(`@MEDIA (min-width: 1px) { .a${R} { b: 1 } }`)
  expect(scoped('@KEYFRAMES spin { to { a: 1 } } p { animation: spin 1s }')).toBe(`@KEYFRAMES spin-c-1 { to { a: 1 } } p${R} { animation: spin-c-1 1s }`)
  expect(scoped('.a\f.x { b: 1 }')).toBe(`.a${R}\f.x { b: 1 }`)
  expect(scoped('@keyframes spin { to { a: 1 } } p { animation: spiné 1s, spin 2s }')).toBe(`@keyframes spin-c-1 { to { a: 1 } } p${R} { animation: spiné 1s, spin-c-1 2s }`)
})

test('#809 review: keyframes one scoped block defines are renamed where another scoped block of the component uses them', () => {
  const { css } = compile('<div class="a"></div>\n<style scoped>.a { animation: spin 1s }</style>\n<style scoped>@keyframes spin { to { opacity: 1 } }</style>\n', { file: 'k.tscl', target: 'server', scope: 'k' })
  expect(css).toMatch(/animation: spin-k 1s/)
})

test('#809 review: a quoted animation name is the same name, renamed with its keyframes', () => {
  expect(scoped('@keyframes spin { to { a: 1 } } p { animation-name: "spin"; } i { animation: \'spin\' 1s, "fade" 2s }'))
    .toBe(`@keyframes spin-c-1 { to { a: 1 } } p${R} { animation-name: "spin-c-1"; } i${R} { animation: 'spin-c-1' 1s, "fade" 2s }`)
})

test('#809 review: a custom property an animation reads (var(--x)) is renamed with the keyframes; others are left alone', () => {
  expect(scoped('@keyframes spin { to { a: 1 } } p { --motion: spin; --label: spin; animation: var(--motion, spin) 1s }'))
    .toBe(`@keyframes spin-c-1 { to { a: 1 } } p${R} { --motion: spin-c-1; --label: spin; animation: var(--motion, spin-c-1) 1s }`)
})

test('#809 review: a brace in an unquoted url() is not a block: the rules after it still match the root', () => {
  expect(scoped('.card { background-image: url(/img/{.svg); } p { color: red }'))
    .toBe(`.card${R} { background-image: url(/img/{.svg); } p${R} { color: red }`)
  // An escaped ) doesn't end the url(): the { after it is still inside
  expect(scoped('.card { background-image: url(/img/\\)a{.svg); } p { color: red }'))
    .toBe(`.card${R} { background-image: url(/img/\\)a{.svg); } p${R} { color: red }`)
  // nor does a name written with escapes (u\72l is url, and so is \55 R\l)
  expect(scoped('.card { background-image: u\\72l(/img/{.svg); } p { color: red }'))
    .toBe(`.card${R} { background-image: u\\72l(/img/{.svg); } p${R} { color: red }`)
  expect(scoped('.card { background-image: \\55 R\\l(/img/{.svg); } p { color: red }'))
    .toBe(`.card${R} { background-image: \\55 R\\l(/img/{.svg); } p${R} { color: red }`)
  // CRLF is one newline (CSS preprocesses it so): it ends a hex escape as one character
  expect(scoped('.card { background-image: u\\72\r\nl(/img/{.svg); } p { color: red }'))
    .toBe(`.card${R} { background-image: u\\72\r\nl(/img/{.svg); } p${R} { color: red }`)
})

test('#809 review: a legacy pseudo-element in capitals (p:BEFORE) ends the compound as in lowercase', () => {
  expect(scoped('p:BEFORE { a: 1 } p:First-Letter { b: 2 }')).toBe(`p${R}:BEFORE { a: 1 } p${R}:First-Letter { b: 2 }`)
})

test('#809 review: a custom property set in one scoped block and read by an animation in another names the keyframes too', () => {
  const css = compile('<div><p>x</p></div>\n<style scoped>@keyframes spin { to { a: 1 } } p { --motion: spin }</style>\n<style scoped>p { animation: var(--motion) 1s }</style>', { file: 'c.tscl', target: 'server', scope: 'c-1' }).css
  expect(css).toContain('--motion: spin-c-1')
  const reverse = compile('<div><p>x</p></div>\n<style scoped>p { --motion: spin }</style>\n<style scoped>@keyframes spin { to { a: 1 } } p { animation: var(--motion) 1s }</style>', { file: 'c.tscl', target: 'server', scope: 'c-1' }).css
  expect(reverse).toContain('--motion: spin-c-1')
  // The property set first, read next, the keyframes last: no keyframe name is known while the first pass reads it.
  const last = compile('<div></div>\n<style scoped>div { --motion: spin }</style>\n<style scoped>div { animation: var(--motion) 1s }</style>\n<style scoped>@keyframes spin { to { opacity: 1 } }</style>', { file: 'c.tscl', target: 'server', scope: 'c-1' }).css
  expect(last).toContain('--motion: spin-c-1')
})
