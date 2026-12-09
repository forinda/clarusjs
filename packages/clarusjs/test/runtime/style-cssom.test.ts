// @vitest-environment happy-dom
// #898: under a strict style-src, a style="" attribute (the server's, or setAttribute's) isn't applied; CSSOM writes
// (el.style.cssText, setProperty) are. Style bindings are written through CSSOM, once at attach too.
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
  const set = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty')
  c.attach(document.querySelector('cl-island')!, {})
  expect(css).toHaveBeenCalledWith('color: red;') // the server's value, applied by script: a blocked attribute isn't
  p.click()
  expect(p.style.color).toBe('blue')
  expect(set).toHaveBeenLastCalledWith('color', 'blue', '') // its own property, through CSSOM (#831)
  css.mockRestore()
  set.mockRestore()
})

test('review: a form with a field named style: the binding styles the form, not the field', async () => {
  const src = `<script>let color = state('red')</script><form [style.color]="color" (submit)="color = 'blue'"><input name="style"></form>`
  const s = await importCode(compile(src, { file: 'f.tscl', target: 'server', clientUrl: '/f' }).code, 'cssom-fs')
  const c = await importCode(compile(src, { file: 'f.tscl', target: 'client' }).code, 'cssom-fc')
  document.body.innerHTML = s.render({})
  const form = document.querySelector('form')!
  // As browsers do (verified in Chromium): a control named style shadows form.style. happy-dom doesn't.
  Object.defineProperty(form, 'style', { get: () => document.querySelector('input') })
  c.attach(document.querySelector('cl-island')!, {})
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(form.getAttribute('style')).toContain('blue')
  expect(document.querySelector('input')!.getAttribute('style')).toBe(null)
})
