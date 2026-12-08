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

test('#832: await in a handler: the handler is async (it compiled to a syntax error before)', async () => {
  const src = `<script>
  let n = state(0)
  const later = (v) => Promise.resolve(v)
</script>
<div><button class="a" (click.prevent)="n = await later(n + 1); n++">a</button><p class="n">{{ n }}</p></div>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev832a-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev832a-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  ;(document.querySelector('.a') as HTMLElement).click()
  await new Promise((r) => setTimeout(r))
  expect(document.querySelector('.n')!.textContent).toBe('2')
})

test('#832: an optional member handler (obj?.save) is called with $event when obj is set, and does nothing when it isn\'t', async () => {
  const src = `<script>
  let log = state([])
  const obj = { save(e) { log = [...log, e.type] } }
  const none = undefined
</script>
<div><button class="a" (click)="obj?.save">a</button><button class="b" (click)="none?.save">b</button><p class="log">{{ log.join(',') }}</p></div>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev832o-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev832o-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  ;(document.querySelector('.a') as HTMLElement).click()
  ;(document.querySelector('.b') as HTMLElement).click() // no TypeError
  expect(document.querySelector('.log')!.textContent).toBe('click')
})

test('#832 item 4: an event that doesn\'t bubble (a default CustomEvent, beforetoggle, a media event) reaches its element\'s handler', async () => {
  const src = `<script>
  let log = state([])
  const add = (x) => { log = [...log, x] }
</script>
<div (my-event)="add('outer')"><span class="t" (my-event)="add('custom')" (beforetoggle)="add('beforetoggle')" (playing)="add('playing')">x</span><p class="log">{{ log.join(',') }}</p></div>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev832-4-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev832-4-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  const t = document.querySelector('.t')!
  for (const type of ['my-event', 'beforetoggle', 'playing']) t.dispatchEvent(new CustomEvent(type))
  t.dispatchEvent(new CustomEvent('my-event', { bubbles: true }))
  expect(document.querySelector('.log')!.textContent).toBe('custom,beforetoggle,playing,custom,outer')
})
