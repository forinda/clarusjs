// @vitest-environment happy-dom
// #826·4: a component whose root is another component. That root gets the wrapper's scope class, as cl-c-ID-r, and the
// class passed to the wrapper, so the wrapper's scoped CSS reaches that root and stops there (Vue's rule); in an island
// too, when it re-renders it. A page's generated layouts are not such roots: a page's styles never reach its layout.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const serve = (src: string, file: string) => compile(src, { file, target: 'server', scope: file.replace(/\W/g, '').slice(0, 4), clientUrl: `/${file}.js` }).code
const card = '<section class="card"><slot /></section>\n<style scoped>.card { color: blue }</style>\n'
let n = 0

test('the wrapper\'s scope class and the class passed to it land on its root component\'s root', async () => {
  const fancy = "@import card from './card.tscl'\n<card class=\"x\">hi</card>\n<style scoped>.x { color: red }</style>\n"
  const page = "@import fancy from './fancy.tscl'\n<main><fancy class=\"wide\" /><fancy /></main>\n"
  const p = await importCode(serve(page, 'pages/page.tscl'), `rc-${n++}`, { './fancy.tscl': serve(fancy, 'fancy.tscl'), './card.tscl': serve(card, 'card.tscl') }, true)
  const html = await p.render({})
  expect(html).toContain('<section class="card cl-c-card x cl-c-fanc-r wide">hi</section>')
  expect(html).toContain('<section class="card cl-c-card x cl-c-fanc-r">hi</section>')
})

test('in an island whose root is a component, the root keeps both classes', async () => {
  const isl = "@import card from './card.tscl'\n<script>\n  let n = state(0)\n</script>\n<card (click)=\"n++\">{{ n }}</card>\n<style scoped>:scope { color: red }</style>\n"
  const code = serve(isl, 'isla.tscl')
  const p = await importCode(serve("@import isla from './isla.tscl'\n<isla class=\"big\" />\n", 'pages/page.tscl'), `rc-${n++}`, { './isla.tscl': code, './card.tscl': serve(card, 'card.tscl') }, true)
  expect(await p.render({})).toMatch(/<section class="card cl-c-card cl-c-isla-r big">/) // not the page's: it has no scoped styles
  expect(compile(isl, { file: 'isla.tscl', target: 'client', scope: 'isla' }).code).toContain('class: "cl-c-isla-r" + __cl_class')
})

test('without scoped styles, no -r class: the class passed to a wrapper still reaches its root component\'s root', async () => {
  const plain = "@import card from './card.tscl'\n<card />\n"
  const p = await importCode(serve("@import plain from './plain.tscl'\n<plain class=\"wide\" />\n", 'pages/page.tscl'), `rc-${n++}`, { './plain.tscl': serve(plain, 'plain.tscl'), './card.tscl': serve(card, 'card.tscl') }, true)
  expect(await p.render({})).toBe('<section class="card cl-c-card wide"></section>')
})

test('a page\'s layout is not its root component: the page\'s scope class stays off the layout', () => {
  const code = compile('<h1>Hi</h1>\n<style scoped>h1 { color: red }</style>\n', { file: 'src/pages/index.tscl', target: 'server', scope: 'page', clientUrl: '/x.js', layouts: ['/src/layouts/site.tscl'] } as never).code
  expect(code).not.toMatch(/__cl_render___cl_layout_0\([^)]*class:/)
  expect(code).not.toContain('class: "cl-c-page"')
})

test('in a browser, the wrapper\'s scoped rule styles its root component\'s root, not what is inside it', async () => {
  const deep = '<section class="card"><p class="x">inside</p><slot /></section>\n'
  const fancy = "@import card from './card.tscl'\n<card class=\"x\" />\n<style scoped>.x { background-color: red }</style>\n"
  const css = compile(fancy, { file: 'fancy.tscl', target: 'server', scope: 'fanc' }).css
  expect(css).toContain('@scope (:is(.cl-c-fanc, .cl-c-fanc-r)) to (:is([class^="cl-c-"], [class*=" cl-c-"]):not(.cl-c-fanc) > *, :scope:is(.cl-c-fanc-r) > *)')
  const p = await importCode(serve("@import fancy from './fancy.tscl'\n<main><fancy /></main>\n", 'pages/page.tscl'), `rc-${n++}`, { './fancy.tscl': serve(fancy, 'fancy.tscl'), './card.tscl': serve(deep, 'card.tscl') }, true)
  document.head.innerHTML = `<style>${css}</style>`
  document.body.innerHTML = await p.render({})
  // background-color: it isn't inherited, so what's inside shows whether the rule reached it
  expect(getComputedStyle(document.querySelector('section')!).backgroundColor).toMatch(/^(red|rgb\(255, 0, 0\))$/)
  expect(getComputedStyle(document.querySelector('section p.x')!).backgroundColor).not.toMatch(/^(red|rgb\(255, 0, 0\))$/)
})
