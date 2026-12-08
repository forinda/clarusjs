// @vitest-environment happy-dom
// #898: under a strict style-src, a style="" attribute (the server's, or setAttribute's) isn't applied; CSSOM writes
// (el.style.cssText) are. Style bindings are written through CSSOM, once at attach too.
import { expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `<script>
  let color = state('red')
</script>
<p [style.color]="color" (click)="color = 'blue'">x</p>`

test('a style binding is written with style.cssText, including at attach', async () => {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'cssom-s')
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, 'cssom-c')
  document.body.innerHTML = s.render({})
  const p = document.querySelector('p') as HTMLElement
  const css = vi.spyOn(CSSStyleDeclaration.prototype, 'cssText', 'set')
  c.attach(document.querySelector('cl-island')!, {})
  expect(css).toHaveBeenCalledWith('color: red;') // the server's value, applied by script: a blocked attribute isn't
  p.click()
  expect(p.style.color).toBe('blue')
  expect(css).toHaveBeenLastCalledWith('color: blue;')
  css.mockRestore()
})
