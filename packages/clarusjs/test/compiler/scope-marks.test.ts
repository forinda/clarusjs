// @vitest-environment happy-dom
// Batch 13 (#825, #826): the scope limit's class match, a passed style folded with the root's own, and a root's class without duplicates or stray spaces.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attrValue, classValue, styleWithout } from '../../src/runtime/attrs.ts'
import { importCode } from '../helpers.ts'

const server = (src: string, file: string, scope: string) => compile(src, { file, target: 'server', scope, clientUrl: `/${file}.js` }).code

test('#826-11a: the scope stops at another component\'s element by its class token, not a class that only contains cl-c-', () => {
  const css = compile('<div class="a"></div>\n<style scoped>.a { color: red }</style>\n', { file: 'a.tscl', target: 'server', scope: 'a-1' }).css
  const limit = /to \((.*?)\) \{/.exec(css)![1]!
  const at = (cls: string) => { document.body.innerHTML = `<div class="${cls}"><p></p></div>`; return document.querySelector('p')!.matches(limit) }
  expect(at('cl-c-b-1')).toBe(true)
  expect(at('x cl-c-b-1')).toBe(true)
  expect(at('xcl-c-b-1')).toBe(false)
  expect(at('a-cl-c-b')).toBe(false)
  expect(at('cl-c-a-1')).toBe(false)
  expect(at('x cl-c-a-1 cl-c-b-1')).toBe(false) // this component's own element (slot content in a child)
})

const child = (src: string) => server(src, 'child.tscl', 'c')
async function withChild(childSrc: string, page: string, name: string) {
  const { render } = await importCode(server(page, 'page.tscl', 'p'), name, { './child.tscl': child(childSrc) }, true)
  return render({}) as string
}

test('#825-3: a passed [style] object, array or string merges with the root\'s written style', async () => {
  const root = '<div style="color: blue"><slot /></div>\n'
  const use = (style: string) => withChild(root, `@import child from './child.tscl'\n<child ${style}>x</child>\n`, 'sm3')
  expect(await use(`[style]="{ fontSize: '2em' }"`)).toMatch(/<div style="color: blue; font-size: 2em;"/)
  expect(await use(`[style]="['margin: 0', { padding: 0 }]"`)).toMatch(/<div style="color: blue; margin: 0; padding: 0;"/)
  expect(await use('style="margin: 0"')).toMatch(/<div style="color: blue; margin: 0;"/)
  expect(await use('')).toMatch(/<div style="color: blue"/)
})

test('#825-12/#825-14: the root\'s class has no duplicate of a passed class and no leading space', async () => {
  const page = "@import child from './child.tscl'\n<child class=\"box wide\">x</child>\n"
  expect(await withChild('<div class="box"><slot /></div>\n', page, 'sm4')).toContain('<div class="box cl-c-c wide">')
  expect(await withChild('@input x: string = \'\'\n<div class="{{ x }}"><slot /></div>\n', "@import child from './child.tscl'\n<child>x</child>\n", 'sm5')).toContain('<div class="cl-c-c">')
})

test('#825-4: a passed style reaches a root that binds [style.x], in an island too (which sets only its own properties)', async () => {
  const page = "@import child from './child.tscl'\n<child style=\"padding: 0\">x</child>\n"
  const island = '<script>\n  let c = state(\'red\')\n</script>\n<div style="margin: 0" [style.color]="c" (click)="c = \'blue\'"><slot /></div>\n'
  expect(await withChild(island, page, 'sm6')).toMatch(/<div style="margin: 0; padding: 0; color: red;"/)
  const client = compile(island, { file: 'child.tscl', target: 'client', scope: 'c' }).code
  expect(client).not.toContain('__cl_attrs')
  const stateless = '@input c: string = \'red\'\n<div [style.color]="c"><slot /></div>\n'
  expect(await withChild(stateless, page, 'sm7')).toMatch(/<div style="padding: 0; color: red;"/)
})

test('#825 review: classes split on HTML\'s whitespace only; a written style keeps a trailing non-breaking space', async () => {
  // U+00A0 is part of a class name in HTML (classList splits on space, tab, LF, FF, CR only)
  expect(attrValue('class', ' a b \t c\n a b ')).toBe('a b c')
  expect(classValue(['x y', { 'z ': true }])).toBe('x y z ')
  const html = await withChild('<div style="--gap: a "><slot /></div>\n', "@import child from './child.tscl'\n<child style=\"margin: 0\">x</child>\n", 'sm11')
  expect(html).toContain('style="--gap: a ; margin: 0;"')
})

test('#825-4 review: a property the root binds is the root\'s even when null: the server drops the passed one, as attach does', async () => {
  const page = "@import child from './child.tscl'\n<child [style]=\"{ color: 'red', paddingTop: 0 }\">x</child>\n"
  const island = '<script>\n  let c = state(null)\n</script>\n<div [style.color]="c" (click)="c = \'blue\'"><slot /></div>\n'
  expect(await withChild(island, page, 'sm8')).toMatch(/<div style="padding-top: 0;"/)
  const set = '<script>\n  let c = state(\'green\')\n</script>\n<div [style.color]="c" (click)="c = null"><slot /></div>\n'
  expect(await withChild(set, page, 'sm9')).toMatch(/<div style="padding-top: 0; color: green;"/)
  expect(await withChild(island, "@import child from './child.tscl'\n<child style=\"COLOR: red; margin: 0\">x</child>\n", 'sm10')).toMatch(/<div style="margin: 0;"/)
})

test('#825-4 review: styleWithout drops a bound property from a written style however its declarations are spaced', () => {
  expect(styleWithout('padding:0;color:red', ['color'])).toBe('padding:0;')
  expect(styleWithout('color:red;padding:0', ['color'])).toBe('padding:0;')
  expect(styleWithout('color : red ;\n padding: 0 ;', ['color'])).toBe('padding: 0;')
  expect(styleWithout("background: url('data:image/png;base64,AA');color:red", ['color'])).toBe("background: url('data:image/png;base64,AA');")
  expect(styleWithout(['margin:0;color:red', { padding: 0 }], ['color'])).toBe('margin:0; padding: 0;')
})

// The content marked inside a child (#826-1) is a scope root too, so that the child's insides don't stop the scope: the
// rules written for the component's own root (:scope, &, `> x`, bare declarations) must not apply to it (ui-site's
// forced-colours specs: a demo's `:scope { color }` reached the <b> inside a toggle).
