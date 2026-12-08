// @vitest-environment happy-dom
// Event bindings are delegated to the island root: events that don't bubble (focus, blur, mouseenter, …) are caught
// in the capture phase, as browsers dispatch them without bubbling.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

test('(focus), (blur) and (mouseenter) fire though those events don\'t bubble; bubbling events keep their order', async () => {
  const src = "<script>\n  let log = state([])\n  const add = (x) => { log = [...log, x] }\n</script>\n<div (click)=\"add('outer')\"><input class=\"f\" (focus)=\"add('focus')\" (blur)=\"add('blur')\"><span class=\"h\" (mouseenter)=\"add('enter')\" (click)=\"add('inner')\">x</span><p class=\"log\">{{ log.join(',') }}</p></div>\n"
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  const f = document.querySelector('.f')!
  // As a browser dispatches them: not bubbling.
  f.dispatchEvent(new FocusEvent('focus', { bubbles: false }))
  f.dispatchEvent(new FocusEvent('blur', { bubbles: false }))
  const h = document.querySelector('.h') as HTMLElement
  h.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
  h.click()
  expect(document.querySelector('.log')!.textContent).toBe('focus,blur,enter,inner,outer')
})

test('#832: a handler written as a function (a name, a method, an arrow) is called with $event, as in Vue', async () => {
  const src = `<script>
  let log = state([])
  const add = (e) => { log = [...log, e.type] }
  const obj = { tag: 'm:', add(e) { log = [...log, this.tag + e.type] } }
</script>
<div><button class="a" (click)="add">a</button><button class="b" (click)="obj.add;">b</button><button class="c" (click)="(e) => add(e)">c</button><button class="d" (keydown.enter)="(function (e) { add(e) })">d</button><p class="log">{{ log.join(',') }}</p></div>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev832-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev832-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  for (const b of ['a', 'b', 'c']) (document.querySelector(`.${b}`) as HTMLElement).click()
  document.querySelector('.d')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(document.querySelector('.log')!.textContent).toBe('click,m:click,click,keydown')
})

test('#832: a component event handler written as a function is called with $event', () => {
  const code = compile(`@import stepper from './stepper.tscl'\n<script>\n  let n = state(0)\n  const set = (v) => { n = v }\n</script>\n<div><stepper (change)="set" /></div>\n`, { file: 'x.tscl', target: 'client' }).code
  expect(code).toContain('($event, $info) => { (set)($event) }')
})
