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

// Items 6 and 7: each handler on the way out runs, whatever the ones further in did.
const outerSrc = `<script>
  let log = state([])
  let rows = state([1, 2])
  let open = state(true)
  const add = (x) => { log = [...log, x] }
  const boom = () => { throw new Error('boom') }
</script>
<div (click)="add('outer')"><button class="throws" (click)="boom()">t</button>@for (r of rows; track r) { <button class="del" (click)="rows = rows.filter((x) => x !== r)">{{ r }}</button> }@if (open) { <button class="close" (click)="open = false">c</button> }<p class="log">{{ log.join(',') }}</p></div>
`
async function attachOuter(name: string) {
  const s = await importCode(compile(outerSrc, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, name + '-s')
  const c = await importCode(compile(outerSrc, { file: 'x.tscl', target: 'client' }).code, name + '-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
}

test('#832 item 6: a handler that throws is reported, and the handlers further out still run', async () => {
  await attachOuter('ev832-6')
  const g = globalThis as { reportError?: (e: unknown) => void }
  const had = g.reportError
  const reported: unknown[] = []
  g.reportError = (e) => { reported.push(e) }
  try { (document.querySelector('.throws') as HTMLElement).click() } finally { g.reportError = had }
  expect((reported[0] as Error)?.message).toBe('boom')
  expect(document.querySelector('.log')!.textContent).toBe('outer')
})

test('#832 item 7: a handler that removes its own element (a @for row, an @if branch) still lets outer handlers run', async () => {
  await attachOuter('ev832-7')
  ;(document.querySelector('.del') as HTMLElement).click()
  expect(document.querySelectorAll('.del')).toHaveLength(1)
  ;(document.querySelector('.close') as HTMLElement).click()
  expect(document.querySelector('.close')).toBe(null)
  expect(document.querySelector('.log')!.textContent).toBe('outer,outer')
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

test('#1017 review: a slot placed twice by a stateless component: both copies of a marked element run the handler, once each', async () => {
  const { on } = await import('../../src/runtime/dom.ts')
  const { scope } = await import('../../src/runtime/signals.ts')
  // As a stateless child placing the parent island's <slot name="x" /> fill twice renders it: one marker, two elements.
  document.body.innerHTML = '<cl-island c="p"><div><button class="a" data-cl-e="0">+</button><button class="b" data-cl-e="0">+</button></div></cl-island>'
  const island = document.querySelector('cl-island')!
  const log: string[] = []
  const dispose = scope(() => on(island, 0, 'click', (_e, el) => log.push(el.className)))
  ;(document.querySelector('.a') as HTMLElement).click()
  ;(document.querySelector('.b') as HTMLElement).click()
  expect(log).toEqual(['a', 'b'])
  dispose()
  ;(document.querySelector('.a') as HTMLElement).click()
  ;(document.querySelector('.b') as HTMLElement).click()
  expect(log).toEqual(['a', 'b'])
})

test('#1017 review: a slot placed twice by a stateless component: both copies of a marked element get its property, attributes and [use]', async () => {
  const { prop, attr, spread, use } = await import('../../src/runtime/dom.ts')
  const { scope, state } = await import('../../src/runtime/signals.ts')
  document.body.innerHTML = '<cl-island c="p"><div><input class="a" type="checkbox" data-cl-a="0"><input class="b" type="checkbox" data-cl-a="0" data-cl-u="0"></div></cl-island>'.replace('<input class="a"', '<input class="a" data-cl-u="0"')
  const island = document.querySelector('cl-island')!
  const on = state(true)
  const used: string[] = []
  const dispose = scope(() => {
    prop(island, 0, 'indeterminate', on.get)
    attr(island, 0, 'title', () => String(on.get()))
    spread(island, 0, () => ({ 'aria-label': String(on.get()) }), [])
    use(island, 0, () => (el: Element) => { used.push(el.className) })
  })
  await Promise.resolve()
  expect(used).toEqual(['a', 'b'])
  expect([...document.querySelectorAll('input')].map((el) => el.getAttribute('aria-label'))).toEqual(['true', 'true'])
  const els = [...document.querySelectorAll('input')]
  expect(els.map((el) => [el.indeterminate, el.title])).toEqual([[true, 'true'], [true, 'true']])
  on.set(false)
  expect(els.map((el) => [el.indeterminate, el.title])).toEqual([[false, 'false'], [false, 'false']])
  dispose()
  on.set(true)
  expect(els.map((el) => [el.indeterminate, el.title])).toEqual([[false, 'false'], [false, 'false']])
})

test('#832 item 2: $event.currentTarget is the handler\'s element (as check types it), then the island\'s again', async () => {
  const src = `<script>
  let log = state([])
  let kept = null
  const add = (x) => { log = [...log, x] }
  const boom = () => { throw new Error('boom') }
</script>
<div class="outer" (click)="add($event.currentTarget.className); kept = $event"><input class="f" (input)="add($event.currentTarget.value.toUpperCase())"><button class="b" (click.once)="add($event.currentTarget.className)" (click)="boom()"><svg><path class="p"/></svg></button><p class="log">{{ log.join(',') }}</p><i class="k">{{ kept ? 'y' : 'n' }}</i></div>
`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev832ct-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev832ct-c')
  document.body.innerHTML = s.render({})
  const island = document.querySelector('cl-island')!
  c.attach(island, {})
  const seen: (EventTarget | null)[] = []
  island.addEventListener('click', (e) => { seen.push(e.currentTarget) }) // a listener of the island's own, after
  const reported: unknown[] = []
  const g = globalThis as { reportError?: (e: unknown) => void }
  const had = g.reportError
  g.reportError = (err) => { reported.push(err) }
  try {
    const f = document.querySelector('.f') as HTMLInputElement
    f.value = 'hi'
    f.dispatchEvent(new Event('input', { bubbles: true }))
    const click = new MouseEvent('click', { bubbles: true })
    document.querySelector('.p')!.dispatchEvent(click) // a throwing handler and a .once one on the button, one outside
    document.querySelector('.p')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect((reported as Error[]).map((err) => err.message)).toEqual(['boom', 'boom'])
    expect(document.querySelector('.log')!.textContent).toBe('HI,b,outer,outer')
    expect(seen).toEqual([island, island])
    expect(click.currentTarget).toBe(null) // after dispatch, as without delegation
  } finally { g.reportError = had }
})

// #832·8: an event that doesn't bubble reaches the island root first, on the way down: a .stop there (or
// stopPropagation()) ended it before the target, so the target's own listeners ([use], a widget) never heard it. Its
// handlers run at the target now, after the target's own listeners.
test('#832·8: (focus.stop) leaves the target\'s own focus listener running', async () => {
  const src = "<script>\n  let log = state([])\n  const add = (x) => { log = [...log, x] }\n  const mine = (el) => { el.addEventListener('focus', () => add('use')) }\n</script>\n<div><input class=\"f\" [use]=\"mine\" (focus.stop)=\"add('focus')\"><p class=\"log\">{{ log.join(',') }}</p></div>\n"
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, 'ev-stop-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, 'ev-stop-c')
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
  await new Promise((r) => setTimeout(r))
  const f = document.querySelector('.f')!
  f.dispatchEvent(new FocusEvent('focus', { bubbles: false }))
  f.dispatchEvent(new FocusEvent('focus', { bubbles: false }))
  expect(document.querySelector('.log')!.textContent).toBe('use,focus,use,focus')
})

test('#1962: a slot placed twice by a stateless component: both copies of a text hole update', async () => {
  const { holes, text } = await import('../../src/runtime/dom.ts')
  const { scope, state } = await import('../../src/runtime/signals.ts')
  // As a stateless child placing the parent island's fill twice renders it: one hole number, two copies.
  document.body.innerHTML = '<cl-island c="p"><div><b><!--[0-->0<!--]--></b><i><!--[0-->0<!--]--></i></div></cl-island>'
  const m = state(0)
  const dispose = scope(() => text(holes(document.querySelector('cl-island')!)[0]!, () => m.get()))
  m.set(2)
  expect([document.querySelector('b')!.textContent, document.querySelector('i')!.textContent]).toEqual(['2', '2'])
  dispose()
})
