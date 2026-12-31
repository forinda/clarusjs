// @vitest-environment happy-dom
// Multi-step forms: steps are [data-cl-step][id] sections of one form, one shown at a time, the current one in the
// URL hash; next() checks the current step, back() never does.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import { scope, state } from '../../src/runtime/signals.ts'

beforeEach(() => history.replaceState(null, '', '/signup'))
afterEach(() => { document.body.innerHTML = '' })

const html = `<form data-cl-form="0">
  <fieldset id="details" data-cl-step><label>Name <input required data-cl-path="name"><small data-cl-message></small></label></fieldset>
  <fieldset id="plan" data-cl-step><label>Plan <input required data-cl-path="plan"><small data-cl-message></small></label></fieldset>
  <fieldset id="confirm" data-cl-step><button>Send</button></fieldset>
</form>`

function mount(values = { name: '', plan: '' }) {
  document.body.innerHTML = html
  // as the server renders them (or the browser restores them)
  for (const [path, value] of Object.entries(values)) (document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement).value = value
  const f = form(state(values))
  const dispose = scope(() => connect(document.body, 0, () => f))
  const step = (id: string) => document.getElementById(id)!
  const input = (path: string) => document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement
  return { f, dispose, step, input }
}
const fill = (el: HTMLInputElement, value: string) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })) }

test('#2146: a hidden step stays hidden under the page\'s own display rule: the steps add one guard sheet, once', () => {
  const guards = () => document.adoptedStyleSheets.filter((sh) => [...sh.cssRules].some((r) => r.cssText.includes('[data-cl-step][hidden]')))
  mount()
  mount()
  expect(guards()).toHaveLength(1)
  expect(guards()[0]!.cssRules[0]!.cssText).toMatch(/\[data-cl-step\]\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/)
})

test('the first step shows; the others are hidden; the form is marked as having steps', () => {
  const { f, step } = mount()
  expect(step('details').hidden).toBe(false)
  expect(step('details').hasAttribute('data-cl-current')).toBe(true)
  expect(step('plan').hidden).toBe(true)
  expect(step('confirm').hidden).toBe(true)
  expect(document.querySelector('form')!.hasAttribute('data-cl-steps')).toBe(true)
  expect(f.step).toBe('details')
  expect(f.steps.map((s) => [s.id, s.current])).toEqual([['details', true], ['plan', false], ['confirm', false]])
})

test('next() stays on a step with an error (shown, focused), then moves on once it is fixed; back() never checks', async () => {
  const { f, step, input } = mount()
  expect(await f.next()).toBe(false)
  expect(f.step).toBe('details')
  expect(f.error('name')).not.toBe('')
  expect(document.activeElement).toBe(input('name'))
  expect(f.steps[0]!.errors).toBe(1)
  fill(input('name'), 'Ada')
  expect(await f.next()).toBe(true)
  expect(f.step).toBe('plan')
  expect(location.hash).toBe('#plan')
  expect(step('details').hidden).toBe(true)
  expect(step('plan').hidden).toBe(false)
  expect(f.steps[0]!.done).toBe(true)
  f.back()
  expect(f.step).toBe('details')
  expect(location.hash).toBe('#details')
})

test('Back/Forward (popstate, hashchange) land on the step in the hash', () => {
  const { f, step } = mount()
  history.pushState(null, '', '#confirm')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(f.step).toBe('confirm')
  expect(step('confirm').hidden).toBe(false)
  history.pushState(null, '', '#plan')
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  expect(f.step).toBe('plan')
})

test('a reload on a step\'s hash starts there, when the steps before it are filled', async () => {
  history.replaceState(null, '', '/signup#plan')
  const { f, step } = mount({ name: 'Ada', plan: '' })
  expect(f.step).toBe('plan')
  expect(step('details').hidden).toBe(true)
  await new Promise((r) => setTimeout(r, 10))
  expect(f.step).toBe('plan') // its own errors don't send it back
  expect(location.hash).toBe('#plan')
})

test('#1842: a reload (or a link) on a later step opens the first earlier step that isn\'t valid, and replaces the hash', async () => {
  history.replaceState(null, '', '/signup#confirm')
  const length = history.length
  const { f, step } = mount({ name: '', plan: 'pro' })
  await new Promise((r) => setTimeout(r, 10))
  expect(f.step).toBe('details')
  expect(step('details').hidden).toBe(false)
  expect(step('confirm').hidden).toBe(true)
  expect(location.hash).toBe('#details')
  expect(history.length).toBe(length) // replaced: Back doesn't lead to the later step
  expect(f.error('name')).toBe('') // not shown yet: nothing was typed
})

test('#1842: a step moved to before the first check settles is left where the visitor took it', async () => {
  history.replaceState(null, '', '/signup#confirm')
  const { f } = mount()
  f.go('plan')
  await new Promise((r) => setTimeout(r, 10))
  expect(f.step).toBe('plan')
})

test('another hash on the page (a heading anchor) leaves the form alone', () => {
  history.replaceState(null, '', '/signup#some-heading')
  const { f } = mount()
  expect(f.step).toBe('details')
  expect(location.hash).toBe('#some-heading')
  history.pushState(null, '', '#other-heading')
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  expect(f.step).toBe('details')
})

test('focus(path) opens the step holding the field', () => {
  const { f, input } = mount()
  f.focus('plan')
  expect(f.step).toBe('plan')
  expect(document.activeElement).toBe(input('plan'))
})

test('when the island goes, the form stops listening to the URL and keeps no removed fields', () => {
  const { f, dispose } = mount()
  dispose()
  document.body.innerHTML = ''
  history.pushState(null, '', '#plan')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(f.step).toBe('details') // no longer following the hash
  expect(f.errors).toEqual([])
})

test('review: Back to the entry the page loaded on (no hash) returns to the first step', async () => {
  const { f, input } = mount()
  input('name').value = 'Ada'
  expect(await f.next()).toBe(true)
  history.pushState(null, '', '/signup') // as Back to the first entry
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(f.step).toBe('details')
})

test('review #233 (2): next() checks the step\'s fields by their paths after waiting, not before', async () => {
  document.body.innerHTML = `<form data-cl-form="0"><fieldset id="s1" data-cl-step><label><input required data-cl-path="lines.0.item"><small data-cl-message></small></label></fieldset><fieldset id="s2" data-cl-step></fieldset></form>`
  let resolve: () => void = () => {}
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => new Promise((r) => { resolve = () => r({ value: v }) }) } } as any
  const f = form(state({ lines: [{ item: '' }] }), { schema })
  scope(() => connect(document.body, 0, () => f))
  const moved = f.next()
  // A valid row is added above while the check waits: the empty field is now lines.1.item.
  const empty = document.querySelector('input')!
  empty.setAttribute('data-cl-path', 'lines.1.item')
  const filled = document.createElement('input')
  filled.setAttribute('data-cl-path', 'lines.0.item')
  filled.value = 'ok'
  empty.closest('label')!.before(filled)
  resolve()
  expect(await moved).toBe(false)
})

test("where history can't be written (a sandboxed srcdoc frame), next() still moves on, without the hash", async () => {
  const { f, input } = mount()
  const pushState = history.pushState
  history.pushState = () => { throw new DOMException("A history state object with URL '…#plan' cannot be created in a document with origin 'null'", 'SecurityError') }
  try {
    fill(input('name'), 'Ada')
    expect(await f.next()).toBe(true)
    expect(f.step).toBe('plan')
    expect(document.getElementById('plan')!.hidden).toBe(false)
    f.back()
    expect(f.step).toBe('details')
  } finally {
    history.pushState = pushState
  }
})

test('next() after a schema error is fixed moves on (a sync schema, fields bound to state as [(value)] binds them)', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
    <fieldset id="ship" data-cl-step><label>Postal <input required data-cl-path="postal"><small data-cl-message></small></label></fieldset>
    <fieldset id="pay" data-cl-step><button>Send</button></fieldset>
  </form>`
  const values = state({ postal: '' })
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: unknown) => {
    const postal = (v as { postal: string }).postal
    return postal && !/^\d{5}$/.test(postal) ? { issues: [{ message: 'Five digits.', path: ['postal'] }] } : { value: v as { postal: string } }
  } } }
  const f = form(values, { schema })
  const input = document.querySelector('input')!
  // What a compiled [(value)]="order.postal" does: the input writes the state, copy-on-write.
  input.addEventListener('input', () => values.set({ ...values.get(), postal: input.value }))
  const dispose = scope(() => connect(document.body, 0, () => f))
  const within = <T>(p: Promise<T>) => Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 1000))])
  fill(input, '12')
  expect(await within(f.next())).toBe(false)
  expect(document.querySelector('[data-cl-message]')!.textContent).toBe('Five digits.')
  fill(input, '12345')
  expect(await within(f.next())).toBe(true)
  expect(f.step).toBe('pay')
  dispose()
})

test('#722: moving to a step focuses its legend (or heading), so a screen reader says which step it is', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
    <fieldset id="details" data-cl-step><legend>Step 1 of 2: Details</legend><label>Name <input data-cl-path="name"></label></fieldset>
    <section id="plan" data-cl-step><h2>Step 2 of 2: Plan</h2><label>Plan <input data-cl-path="plan"></label></section>
  </form>`
  const f = form(state({ name: '', plan: '' }))
  scope(() => connect(document.body, 0, () => f))
  expect(await f.next()).toBe(true)
  const heading = document.querySelector('#plan h2') as HTMLElement
  expect(document.activeElement).toBe(heading)
  expect(heading.tabIndex).toBe(-1) // focusable from code, not a Tab stop
  f.back()
  expect(document.activeElement).toBe(document.querySelector('#details legend'))
})

test('#722: a step without a legend or heading focuses its first control, as before', async () => {
  const { f, input } = mount()
  fill(input('name'), 'Ada')
  expect(await f.next()).toBe(true)
  expect(document.activeElement).toBe(input('plan'))
})

test('#858: submitting from a step before the last (Enter in a field) means next(): the later steps stay unchecked', async () => {
  const { f, input } = mount()
  const formEl = document.querySelector('form')!
  const submit = () => formEl.dispatchEvent(new SubmitEvent('submit', { cancelable: true, submitter: document.querySelector('button') }))
  fill(input('name'), 'Ada')
  submit()
  await vi.waitFor(() => expect(f.step).toBe('plan'))
  expect(f.error('plan')).toBe('') // a step not seen yet shows no errors
  // On the plan step: its own error, and it stays
  submit()
  await vi.waitFor(() => expect(f.error('plan')).not.toBe(''))
  expect(f.step).toBe('plan')
  expect(document.activeElement).toBe(input('plan'))
})

test('#858: the browser\'s Back from a step with focus in it focuses the step it lands on, as back() does', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
    <fieldset id="details" data-cl-step><legend>Step 1 of 2: Details</legend><label>Name <input data-cl-path="name"></label></fieldset>
    <fieldset id="plan" data-cl-step><legend>Step 2 of 2: Plan</legend><label>Plan <input data-cl-path="plan"></label></fieldset>
  </form>`
  const f = form(state({ name: '', plan: '' }))
  const dispose = scope(() => connect(document.body, 0, () => f))
  expect(await f.next()).toBe(true)
  ;(document.querySelector('[data-cl-path="plan"]') as HTMLElement).focus()
  history.pushState(null, '', '#details') // as the browser's Back
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(f.step).toBe('details')
  expect(document.activeElement).toBe(document.querySelector('#details legend'))
  // Focus already lost to <body>: Forward lands on the step's legend too
  ;(document.activeElement as HTMLElement).blur()
  history.pushState(null, '', '#plan') // as the browser's Forward
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(document.activeElement).toBe(document.querySelector('#plan legend'))
  dispose()
})

test('#858: the browser\'s Back leaves focus alone when it is outside the steps', async () => {
  document.body.innerHTML = `<button id="out">Out</button>` + html
  const f = form(state({ name: '', plan: '' }))
  const dispose = scope(() => connect(document.body, 0, () => f))
  fill(document.querySelector('[data-cl-path="name"]') as HTMLInputElement, 'Ada')
  expect(await f.next()).toBe(true)
  document.getElementById('out')!.focus()
  history.pushState(null, '', '#details')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(f.step).toBe('details')
  expect(document.activeElement).toBe(document.getElementById('out'))
  dispose()
})

test('#1512 review: the browser\'s Back to one form\'s step leaves focus alone in another form\'s steps; a focused step itself moves it', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
    <fieldset id="a1" data-cl-step><legend>A1</legend><input data-cl-path="x"></fieldset>
    <fieldset id="a2" data-cl-step tabindex="-1"><legend>A2</legend><input data-cl-path="y"></fieldset>
  </form><form data-cl-form="1">
    <fieldset id="b1" data-cl-step><legend>B1</legend><input id="b" data-cl-path="x"></fieldset>
    <fieldset id="b2" data-cl-step><legend>B2</legend><input data-cl-path="y"></fieldset>
  </form>`
  const a = form(state({ x: '', y: '' }))
  const b = form(state({ x: '', y: '' }))
  const dispose = scope(() => { connect(document.body, 0, () => a); connect(document.body, 1, () => b) })
  expect(await a.next()).toBe(true)
  document.getElementById('b')!.focus()
  history.pushState(null, '', '#a1') // as the browser's Back
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(a.step).toBe('a1')
  expect(document.activeElement).toBe(document.getElementById('b'))
  history.pushState(null, '', '#a2') // Forward
  window.dispatchEvent(new PopStateEvent('popstate'))
  document.getElementById('a2')!.focus() // the step itself (tabindex="-1") has focus
  history.pushState(null, '', '#a1')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(document.activeElement).toBe(document.querySelector('#a1 legend'))
  dispose()
})

test('after a failed next(), fixing a field hides its message as it is typed, not only once it is left (the button below never moves under a click)', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
    <fieldset id="contact" data-cl-step>
      <div data-cl-field><input id="a" data-cl-path="first"><p id="a-m" data-cl-message hidden></p></div>
      <div data-cl-field><input id="b" data-cl-path="last"><p id="b-m" data-cl-message hidden></p></div>
    </fieldset>
    <fieldset id="ship" data-cl-step hidden><button>Send</button></fieldset>
  </form>`
  const values = state({ first: '', last: '' })
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => {
    const issues = (['first', 'last'] as const).filter((k) => !v[k].trim()).map((k) => ({ message: `Enter ${k}.`, path: [k] }))
    return issues.length ? { issues } : { value: v }
  } } }
  const f = form(values, { schema, show: 'submit' })
  for (const input of document.querySelectorAll<HTMLInputElement>('input')) {
    input.addEventListener('input', () => values.set({ ...values.get(), [input.dataset.clPath!]: input.value }))
  }
  const dispose = scope(() => connect(document.body, 0, () => f))
  expect(await f.next()).toBe(false)
  expect(document.getElementById('b-m')!.hidden).toBe(false)
  fill(document.getElementById('b') as HTMLInputElement, 'Lovelace')
  await new Promise((r) => setTimeout(r, 20))
  expect(document.getElementById('b-m')!.hidden).toBe(true)
  expect(document.getElementById('a-m')!.hidden).toBe(false)
  dispose()
})

test('#1842 review: a submit right after a load on a later step settles once with the load\'s own check, not forever', async () => {
  history.replaceState(null, '', '/signup#plan')
  document.body.innerHTML = html
  for (const [path, value] of Object.entries({ name: 'Ada', plan: 'pro' })) (document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement).value = value
  const schema = { '~standard': { version: 1 as const, vendor: 'test', validate: (v: unknown) => Promise.resolve({ value: v }) } }
  const f = form(state({ name: 'Ada', plan: 'pro' }), { schema, submit: () => {} })
  scope(() => connect(document.body, 0, () => f))
  const done = await Promise.race([f.submit().then(() => 'settled'), new Promise((r) => setTimeout(() => r('stuck'), 500))])
  expect(done).toBe('settled')
})
