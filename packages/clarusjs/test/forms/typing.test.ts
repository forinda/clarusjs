// @vitest-environment happy-dom
// What a keystroke re-checks (#1752's fast path), and the error summary's edges (#1756), from the #1774 review.
import { afterEach, expect, test } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import type { FormOptions } from '../../src/forms/types.ts'
import { scope, state } from '../../src/runtime/signals.ts'

afterEach(() => { document.body.innerHTML = '' })

const tick = () => new Promise((r) => setTimeout(r, 0))
function mount<T extends object>(html: string, values: T, options: FormOptions<T> = {}) {
  document.body.innerHTML = html
  const signal = state(values)
  const f = form(signal, options)
  const dispose = scope(() => connect(document.body, 0, () => f))
  const el = <E extends HTMLElement = HTMLInputElement>(selector: string) => document.querySelector(selector) as E
  return { f, signal, dispose, el }
}

test('a keystroke that swaps one field for another (the same count) re-checks the whole form', async () => {
  const { f, signal, el } = mount(`<form data-cl-form="0">
    <input id="a" data-cl-path="a"><span id="slot"><input id="b" data-cl-path="b"></span>
  </form>`, { a: '', b: '', c: '' }, { messages: { c: 'Enter c.' } }) // (happy-dom gives no validationMessage)
  expect(f.valid).toBe(true)
  // Typing in a shows a required field c in b's place, before the engine's refresh
  const a = el('#a')
  a.value = 'x'
  signal.set({ ...signal.get(), a: 'x' })
  el('#slot').innerHTML = '<input id="c" required data-cl-path="c">'
  a.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(f.valid).toBe(false) // c is required and empty (its error shows once it's left or on submit)
})

test('a keystroke on one of two radios on a path repaints both', async () => {
  const { f, signal, el } = mount(`<form data-cl-form="0">
    <input type="radio" id="p1" name="plan" value="free" data-cl-path="plan"><input type="radio" id="p2" name="plan" value="pro" data-cl-path="plan"><small data-cl-message></small>
  </form>`, { plan: '' })
  f.setErrors({ plan: 'Unavailable' })
  await tick()
  expect(el('#p1').getAttribute('aria-invalid')).toBe('true')
  el('#p2').checked = true
  signal.set({ plan: 'pro' })
  el('#p2').dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(f.error('plan')).toBe('')
  expect(el('#p1').hasAttribute('aria-invalid')).toBe(false)
  expect(el('#p2').hasAttribute('aria-invalid')).toBe(false)
})

test('a field showing an error is re-checked once the value is written, also when the write comes after the engine\'s listener (an island binding)', async () => {
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => v.postal.length === 5 ? { value: v } : { issues: [{ message: 'Five digits.', path: ['postal'] }] } } }
  const { f, signal, el } = mount('<form data-cl-form="0"><input id="p" data-cl-path="postal"><small data-cl-message></small></form>', { postal: '12' }, { schema })
  const input = el('#p')
  // The binding listens above the form, as a compiled island's does at its root: after the engine's listener
  document.body.addEventListener('input', () => signal.set({ postal: input.value }))
  input.dispatchEvent(new Event('focusout', { bubbles: true }))
  await tick()
  expect(f.error('postal')).toBe('Five digits.')
  input.value = '12345'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await tick(); await tick()
  expect(f.error('postal')).toBe('') // not 300 ms later
})

test('the summary lists an error whose field has no message element or id too', async () => {
  const { f, el } = mount(`<form data-cl-form="0"><div data-cl-summary hidden></div>
    <input required data-cl-path="name"><label>Email <input id="email" required data-cl-path="email"><small id="email-m" data-cl-message></small></label>
  </form>`, { name: '', email: '' })
  expect(await f.submit()).toBe(false)
  const links = [...el('[data-cl-summary]').querySelectorAll('a')]
  expect(links).toHaveLength(2)
  links[0]!.click()
  expect(document.activeElement).toBe(el('[data-cl-path="name"]'))
})

test('a summary inside a hidden step is no place for the focus: the first error\'s field takes it', async () => {
  const { f, el } = mount(`<form data-cl-form="0">
    <fieldset id="one" data-cl-step><div data-cl-summary hidden></div></fieldset>
    <fieldset id="two" data-cl-step><label>Name <input id="name" required data-cl-path="name"><small data-cl-message></small></label><button>Send</button></fieldset>
  </form>`, { name: '' })
  f.go('two')
  expect(await f.submit()).toBe(false)
  expect(document.activeElement).toBe(el('#name'))
})
