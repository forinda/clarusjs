// @vitest-environment happy-dom
// The data-cl- attributes authors write on a component's tag (data-cl-step, -field, -message, -swap) reach its root:
// through a component whose root is another component, when interpolated, and, in an island, as state changes.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const serve = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}.js` }).code

test('a mark written on a component whose root is another component reaches that one\'s root', async () => {
  const inner = '<fieldset class="inner"><legend>x</legend></fieldset>\n'
  const outer = "@import inner from './inner.tscl'\n<inner />\n"
  const page = "@import outer from './outer.tscl'\n<form><outer id=\"address\" data-cl-step /></form>\n"
  const { render } = await importCode(serve(page, 'page.tscl'), 'tm-chain', { './outer.tscl': serve(outer, 'outer.tscl'), './inner.tscl': serve(inner, 'inner.tscl') })
  const root = (await render({})).match(/<fieldset[^>]*>/)![0]
  expect(root).toContain('id="address"')
  expect(root).toMatch(/data-cl-step/)
})

test('an interpolated mark (data-cl-message="{{ … }}") lands on the root as its value', async () => {
  const child = '<p class="c">x</p>\n'
  const page = "@import child from './child.tscl'\n<script lang=\"ts\">\n  const props = defProps<{ path: string }>()\n</script>\n<div><child data-cl-message=\"for-{{ props.path }}\" /></div>\n"
  const { render } = await importCode(serve(page, 'page.tscl'), 'tm-interp', { './child.tscl': serve(child, 'child.tscl') })
  expect((await render({ path: 'email' })).match(/<p[^>]*>/)![0]).toContain('data-cl-message="for-email"')
})

test('in an island, a bound mark follows the state it reads, even when it is the tag\'s only state-reading binding', async () => {
  const child = '<section class="c">x</section>\n'
  const parent = `@import child from './child.tscl'
<script>
  let region = state('a')
</script>
<div><button class="go" (click)="region = 'b'">go</button> <child [data-cl-swap]="region" /></div>
`
  const childServer = serve(child, 'child.tscl')
  const deps = { './child.tscl': childServer, './child.tscl?render': childServer }
  const ps = await importCode(serve(parent, 'parent.tscl'), 'tm-ps', deps)
  const pc = await importCode(compile(parent, { file: 'parent.tscl', target: 'client' }).code, 'tm-pc', deps)
  document.body.innerHTML = ps.render({})
  await attachAll(document, async () => pc)
  expect(document.querySelector('section')!.getAttribute('data-cl-swap')).toBe('a')
  ;(document.querySelector('.go') as HTMLElement).click()
  expect(document.querySelector('section')!.getAttribute('data-cl-swap')).toBe('b')
})
