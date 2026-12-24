// @vitest-environment happy-dom
// #444: (submit.prevent)="…" and the other event modifiers, and $values (a form's fields as an object) in a handler.
// Without JavaScript the form still posts: .prevent is the island's, so it only applies once the handler is wired.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

async function mount(src: string, name: string) {
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, name + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, name + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
  const log = () => document.querySelector('output')!.textContent
  return { log }
}

const submit = (form: HTMLFormElement, submitter?: HTMLElement) => {
  const e = new (globalThis.SubmitEvent ?? Event)('submit', { bubbles: true, cancelable: true, submitter } as SubmitEventInit)
  form.dispatchEvent(e)
  return e
}

test('.prevent stops the submit, and $values has the fields: repeated names as a list, the submitter too', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<div>
<form (submit.prevent)="got = JSON.stringify($values)">
  <input name="email" value="a@b.c">
  <input type="checkbox" name="tag" value="x" checked>
  <input type="checkbox" name="tag" value="y" checked>
  <input type="checkbox" name="tag" value="z">
  <button name="intent" value="save">Save</button>
</form>
<output>{{ got }}</output>
</div>
`, 'prevent')
  const form = document.querySelector('form')!
  const e = submit(form, form.querySelector('button')!)
  expect(e.defaultPrevented).toBe(true)
  expect(JSON.parse(log()!)).toEqual({ email: 'a@b.c', tag: ['x', 'y'], intent: 'save' })
})

test('$values from a field inside a form is that form\'s; without .prevent the default is left alone', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<div>
<form>
  <input name="q" value="cats" (input)="got = $values.q">
</form>
<output>{{ got }}</output>
</div>
`, 'field')
  const input = document.querySelector('input')!
  const e = new Event('input', { bubbles: true, cancelable: true })
  input.dispatchEvent(e)
  expect(e.defaultPrevented).toBe(false)
  expect(log()).toBe('cats')
})

test('.stop, .self and .once', async () => {
  const { log } = await mount(`<script>
  let n = state('')
</script>
<div>
<div class="outer" (click)="n += 'o'">
  <div class="self" (click.self)="n += 's'"><span class="in">in</span></div>
  <button class="stop" (click.stop)="n += 't'">t</button>
  <button class="once" (click.once)="n += '1'">1</button>
</div>
<output>{{ n }}</output>
</div>
`, 'mods')
  const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()
  click('.in') // .self: not from the div itself, so only the outer handler
  expect(log()).toBe('o')
  click('.self')
  expect(log()).toBe('os' + 'o')
  click('.stop') // runs, and the outer handler doesn't
  expect(log()).toBe('oso' + 't')
  click('.once')
  click('.once')
  expect(log()).toBe('osot' + '1o' + 'o')
})

test('keys and system keys: (keydown.enter), (keydown.ctrl.s)', async () => {
  const { log } = await mount(`<script>
  let n = state('')
</script>
<div>
<input (keydown.enter)="n += 'e'" (keydown.ctrl.s.prevent)="n += 's'" (keydown.esc)="n += 'x'">
<output>{{ n }}</output>
</div>
`, 'keys')
  const input = document.querySelector('input')!
  const key = (key: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    input.dispatchEvent(e)
    return e
  }
  key('a')
  key('Enter')
  expect(key('s').defaultPrevented).toBe(false) // without ctrl: neither runs nor prevents
  expect(key('s', { ctrlKey: true }).defaultPrevented).toBe(true)
  key('Escape')
  expect(log()).toBe('esx')
})

test('#832·11: a key modifier skips a keystroke an IME is composing (isComposing, or keyCode 229 as Safari sends the Enter that confirms); a plain (keydown) still gets it', async () => {
  const { log } = await mount(`<script>
  let n = state('')
</script>
<div>
<input (keydown.enter)="n += 'e'" (keydown.ctrl.s)="n += 's'" (keydown)="n += '.'">
<output>{{ n }}</output>
</div>
`, 'ime')
  const input = document.querySelector('input')!
  const key = (key: string, init: KeyboardEventInit = {}) => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
  key('Enter', { isComposing: true })
  key('Enter', { keyCode: 229 })
  key('s', { ctrlKey: true, isComposing: true })
  expect(log()).toBe('...')
  key('Enter')
  expect(log()).toBe('...e.')
})

test('a modifier that isn\'t one, a key on an event without keys, and modifiers on a component, are located errors', () => {
  const at = (s: string) => { try { compile(s, { file: 'x.tscl', target: 'client' }); return '' } catch (e) { return (e as ClarusError).message } }
  const island = (t: string) => `<script>\n  let n = state(0)\n</script>\n${t}\n`
  expect(at(island('<form (submit.prevnt)="n++"></form>'))).toMatch(/^x\.tscl:4:7 .*unknown modifier \.prevnt.*prevent, stop, self, once/)
  expect(at(island('<button (click.enter)="n++"></button>'))).toMatch(/^x\.tscl:4:9 .*\.enter is a key: for \(keydown\), \(keyup\) and \(keypress\)/)
  expect(at("@import c from './c.tscl'\n" + island('<c (rate.prevent)="n++" />'))).toMatch(/^x\.tscl:5:4 .*modifiers are for elements' DOM events/)
})

test('the modifiers stay out of the event type the server marks and the browser listens for', () => {
  const client = compile(island('<form (submit.prevent)="n++"></form>'), { file: 'x.tscl', target: 'client' }).code
  expect(client).toContain('"submit"')
  expect(client).not.toContain('submit.prevent')
  function island(t: string) { return `<script>\n  let n = state(0)\n</script>\n${t}\n` }
})

test('a handler that declares its own $values keeps it', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<div>
<button (click)="const $values = { n: 1 }; got = String($values.n)">b</button>
<output>{{ got }}</output>
</div>
`, 'own')
  document.querySelector('button')!.click()
  expect(log()).toBe('1')
})

test('$values keeps a field named __proto__ as a field, one value or several', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<div>
<form (submit.prevent)="got = JSON.stringify($values) + Object.getPrototypeOf($values).constructor.name">
  <input name="__proto__" value="x"><input name="__proto__" value="y"><input name="a" value="1">
</form>
<output>{{ got }}</output>
</div>
`, 'proto')
  submit(document.querySelector('form')!)
  expect(log()).toBe('{"__proto__":["x","y"],"a":"1"}Object')
})

test('#832 (window:resize) and (document:keydown) listen on the element for an event of that name: a located warning says what to write; (document:keydown.esc) is not a modifier error', () => {
  const src = `<script>\n  let n = state(0)\n</script>\n<div (window:resize)="n++" (document:keydown.esc)="n = 0" (cl:dismiss)="n = 1">{{ n }}</div>\n`
  const { warnings } = compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' })
  expect(warnings.map((w) => w.message)).toEqual([
    "x.tscl:4:6 (window:resize) never fires: it listens on this element. Add the listener to window in the script, see https://clarusjs.com/guide/events#the-window-and-the-document",
    "x.tscl:4:28 (document:keydown) never fires: it listens on this element. Add the listener to document in the script, see https://clarusjs.com/guide/events#the-window-and-the-document",
  ])
})

test('#832 (document:keydown) on a custom element is an event it can dispatch: no warning (a component\'s own is its event channel)', () => {
  const src = `<script>\n  let n = state(0)\n</script>\n<my-widget (document:keydown)="n++" (window:resize)="n++">{{ n }}</my-widget>\n`
  expect(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).warnings).toEqual([])
  const parent = `@import fancyButton from './fancy-button.tscl'\n<script>\n  let n = state(0)\n</script>\n<div><fancy-button (document:keydown)="n++" />{{ n }}</div>\n`
  expect(compile(parent, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).warnings).toEqual([])
})

// #832·10: .passive (touchstart, touchmove, wheel…): the island's listener for it is passive, so a scroll that starts
// in the island doesn't wait for the handler. It can't prevent: .passive with .prevent is an error.
test('#832·10: .passive listens passively; the handler runs; .passive with .prevent is an error', async () => {
  const seen: (boolean | undefined)[] = []
  // the prototype that holds addEventListener for elements (happy-dom's own, below EventTarget's)
  let owner: any = document.createElement('cl-island')
  while (!Object.hasOwn(owner, 'addEventListener')) owner = Object.getPrototypeOf(owner)
  const add = owner.addEventListener
  owner.addEventListener = function (this: EventTarget, type: string, fn: never, o?: AddEventListenerOptions | boolean) {
    if (type === 'wheel' || type === 'touchstart') seen.push(typeof o === 'object' ? !!o.passive : false)
    return add.call(this, type, fn, o)
  }
  try {
    const { log } = await mount(`<script>
  let n = state(0)
</script>
<div class="w" (wheel.passive)="n++" (touchstart)="n++"><output>{{ n }}</output></div>
`, 'passive')
    document.querySelector('.w')!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true }))
    expect(log()).toBe('1')
    expect(seen).toEqual([true, true, false, false]) // wheel: passive (both phases); touchstart: not
  } finally {
    owner.addEventListener = add
  }
  const at = (s: string) => { try { compile(s, { file: 'x.tscl', target: 'client' }); return '' } catch (e) { return (e as ClarusError).message } }
  expect(at('<script>\n  let n = state(0)\n</script>\n<div (wheel.passive.prevent)="n++"></div>\n')).toMatch(/^x\.tscl:4:6 .*\.passive can't \.prevent/)
})

// #1711 review: passive and ordinary handlers of one type in one island share one path: an inner (wheel.passive.stop)
// runs before an outer (wheel) and stops it, as written
test('#1711 review: an inner .passive.stop handler stops an outer ordinary one of the same type', async () => {
  const { log } = await mount(`<script>
  let n = state('')
</script>
<div (wheel)="n += 'outer'"><span class="in" (wheel.passive.stop)="n += 'inner'">x</span><output>{{ n }}</output></div>
`, 'mixed')
  document.querySelector('.in')!.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
  expect(log()).toBe('inner')
})

// #1711 review: an event that doesn't bubble, stopped before its target, leaves at most one listener waiting there; the
// one that waits is passive for a .passive handler
test('#1711 review: target listeners for stopped events don\'t pile up, and keep .passive', async () => {
  await mount(`<script>
  let n = state(0)
</script>
<div><p class="stopper"><input class="f" (focus.passive)="n++"></p><output>{{ n }}</output></div>
`, 'pile')
  const f = document.querySelector('.f')!
  document.querySelector('.stopper')!.addEventListener('focus', (e) => e.stopPropagation(), true)
  const added: boolean[] = [], removed: unknown[] = []
  const add = f.addEventListener.bind(f), rm = f.removeEventListener.bind(f)
  f.addEventListener = ((type: string, fn: never, o?: AddEventListenerOptions) => { added.push(!!o?.passive); add(type, fn, o) }) as never
  f.removeEventListener = ((type: string, fn: never) => { removed.push(fn); rm(type, fn) }) as never
  for (let i = 0; i < 3; i++) f.dispatchEvent(new FocusEvent('focus', { bubbles: false }))
  expect(added).toEqual([true, true, true])
  await new Promise((done) => setTimeout(done))
  expect(removed).toHaveLength(3) // each one that never ran is taken away once its dispatch is over
})

// #1711 review: with ordinary handlers of its type in the island, a .passive one still can't cancel the event (the
// ordinary listener runs both); the ordinary one can. Bubbling or not.
test('#1711 review: a .passive handler can\'t cancel the event next to ordinary ones; an ordinary one can', async () => {
  await mount(`<script>
  let n = state(0)
</script>
<div (x)="n++"><p class="p" (x.passive)="$event.preventDefault()">p</p><p class="o" (x)="$event.preventDefault()">o</p><output>{{ n }}</output></div>
`, 'mixedcancel')
  const fire = (sel: string, bubbles: boolean) => { const e = new Event('x', { bubbles, cancelable: true }); document.querySelector(sel)!.dispatchEvent(e); return e.defaultPrevented }
  expect([fire('.p', true), fire('.p', false), fire('.o', true), fire('.o', false)]).toEqual([false, false, true, true])
})

test('#832·11: .exact runs only with exactly the system keys written; with none, only with none held', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<div>
<input (keydown.ctrl.enter.exact)="got += 'C'" (keydown.enter.exact)="got += 'E'">
<button (click.exact)="got += 'k'">b</button>
<output>{{ got }}</output>
</div>
`, 'exact')
  const input = document.querySelector('input')!
  const key = (init: KeyboardEventInit) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init }))
  key({ ctrlKey: true }) // C only: E wants no system key
  key({ ctrlKey: true, shiftKey: true }) // neither: a key held that isn't written
  key({}) // E
  const button = document.querySelector('button')!
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))
  await Promise.resolve()
  expect(log()).toBe('CEk')
})

test('#832·11: .left, .middle and .right are mouse buttons on mouse events, and system keys work there too', async () => {
  const { log } = await mount(`<script>
  let got = state('')
</script>
<section>
<div (mousedown.middle)="got += 'm'" (mousedown.right)="got += 'r'" (mousedown.left.shift)="got += 'L'"></div>
<input (keydown.left)="got += '←'">
<output>{{ got }}</output>
</section>
`, 'buttons')
  const div = document.querySelector('div')!
  const down = (init: MouseEventInit) => div.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, ...init }))
  down({ button: 1 })
  down({ button: 2 })
  down({ button: 0 }) // no shift: skipped
  down({ button: 0, shiftKey: true })
  // on a key event .left is still the arrow
  document.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  await Promise.resolve()
  expect(log()).toBe('mrL←')
})

test('#832·11: a button on click, or .exact where there are no keys or buttons, is a located error', () => {
  const at = (s: string) => { try { compile(s, { file: 'x.tscl', target: 'client' }); return '' } catch (e) { return (e as ClarusError).message } }
  const island = (t: string) => `<script>\n  let n = state(0)\n</script>\n${t}\n`
  expect(at(island('<button (click.right)="n++"></button>'))).toMatch(/^x\.tscl:4:9 .*\(click\) fires for the main button only: use \(contextmenu\) for \.right, \(auxclick\.middle\) for \.middle/)
  expect(at(island('<input (input.exact)="n++">'))).toMatch(/^x\.tscl:4:8 .*\.exact is for key and mouse events/)
  expect(at(island('<input (input.ctrl)="n++">'))).toMatch(/\.ctrl is a key: for key and mouse events/)
  expect(at(island('<button (click.left)="n++"></button>'))).toBe('')
})

test('#832·11: (auxclick.middle) and (contextmenu.right) are fine; the guards read the button', () => {
  const code = compile('<script>\n  let n = state(0)\n</script>\n<a (auxclick.middle)="n++" (contextmenu.right.exact)="n--">x</a>\n', { file: 'x.tscl', target: 'client' }).code
  expect(code).toContain('$event.button === 1')
  expect(code).toContain('($event.button === 2) && !$event.ctrlKey && !$event.shiftKey && !$event.altKey && !$event.metaKey')
  expect(code).not.toContain('isComposing')
})
