// @vitest-environment happy-dom
// #1010: a step the visitor doesn't take is a disabled [data-cl-step] (<fieldset disabled>, [disabled]="!business"):
// the platform already leaves its controls out of constraint validation and of the posted data; the engine leaves it
// out of the steps and its fields' errors (native or schema) out of the form's.
import { afterEach, beforeEach, expect, test } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import { scope, state } from '../../src/runtime/signals.ts'

beforeEach(() => history.replaceState(null, '', '/signup'))
afterEach(() => { document.body.innerHTML = '' })

const html = `<form data-cl-form="0">
  <fieldset id="account" data-cl-step><label>Name <input required data-cl-path="name"><small data-cl-message></small></label></fieldset>
  <fieldset id="company" data-cl-step disabled><label>Company <input required data-cl-path="company"><small data-cl-message></small></label></fieldset>
  <fieldset id="confirm" data-cl-step><button>Send</button></fieldset>
</form>`

function mount(options: Parameters<typeof form>[1] = {}) {
  document.body.innerHTML = html
  const v = state({ name: '', company: '' })
  const f = form(v, { messages: { name: 'Enter your name.', company: 'Enter the company.' }, ...options })
  const dispose = scope(() => connect(document.body, 0, () => f))
  const input = (path: string) => document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement
  return { f, v, dispose, input, step: (id: string) => document.getElementById(id) as HTMLFieldSetElement }
}
const fill = (el: HTMLInputElement, value: string) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })) }

test('a disabled step is no step: not in f.steps, hidden, and next() goes past it', async () => {
  const { f, input, step } = mount()
  expect(f.steps.map((s) => s.id)).toEqual(['account', 'confirm'])
  fill(input('name'), 'Ada')
  expect(await f.next()).toBe(true)
  expect(f.step).toBe('confirm')
  expect(step('company').hidden).toBe(true)
  f.back()
  expect(f.step).toBe('account')
})

test('its required fields don\'t block submit, and the schema checks the values a native post sends: without the skipped step\'s', async () => {
  // As the endpoint's schema sees a post: a disabled fieldset's controls aren't sent (#1777 review: its output, not the raw values)
  const schema = { '~standard': { version: 1, vendor: 't', validate: (v: any) => (v.company === undefined ? { value: { ...v, kind: 'personal' } } : { issues: [{ message: 'Unexpected.', path: ['company'] }] }) } } as any
  let got: unknown
  const { f, v, input } = mount({ schema, submit: (_values: unknown, parsed: unknown) => { got = parsed } })
  v.set({ ...v.get(), name: 'Ada' }) // what its [(value)] binding writes
  fill(input('name'), 'Ada')
  expect(await f.submit()).toBe(true)
  expect(f.errors.map((e) => e.path)).toEqual([])
  expect(got).toMatchObject({ name: 'Ada', kind: 'personal' })
})

test('#1777 review: a schema that still needs a skipped step\'s field blocks submit, with its message the form\'s', async () => {
  const schema = { '~standard': { version: 1, vendor: 't', validate: (v: any) => (v.company ? { value: v } : { issues: [{ message: 'Enter the company.', path: ['company'] }] }) } } as any
  let called = false
  const { f, input } = mount({ schema, submit: () => { called = true } })
  fill(input('name'), 'Ada')
  expect(await f.submit()).toBe(false)
  expect(called).toBe(false) // no schema output to give it
  expect(f.errors.map((e) => [e.path, e.message])).toEqual([['', 'Enter the company.']])
})

test('#1777 review: a step check\'s error on a skipped field doesn\'t block submit', async () => {
  const { f, input } = mount({ steps: { account: async () => ({ company: 'That company is taken.' }) } } as any)
  fill(input('name'), 'Ada')
  expect(await f.submit()).toBe(true)
})

test('#1777 review: the current step disabled hands over to the next step; go() and focus() never open a skipped one', async () => {
  const { f, step, input } = mount()
  step('company').disabled = false
  await Promise.resolve()
  f.go('company')
  expect(f.step).toBe('company')
  step('company').disabled = true
  await Promise.resolve() // the engine sees the attribute change
  expect(f.step).toBe('confirm')
  expect(step('company').hidden).toBe(true)
  expect(step('confirm').hidden).toBe(false)
  f.go('company')
  expect(f.step).toBe('confirm')
  f.focus('company' as never) // its step stays shut (a browser focuses no control of a disabled fieldset)
  expect(f.step).toBe('confirm')
  expect(step('company').hidden).toBe(true)
  f.back()
  expect(f.step).toBe('account')
})

test('enabled again (the condition changed), it is a step once more, with what was typed in it kept', async () => {
  const { f, v, input, step } = mount()
  step('company').disabled = false
  v.set({ ...v.get(), company: 'Acme' }) // what its [(value)] binding writes
  fill(input('company'), 'Acme')
  step('company').disabled = true
  expect(f.steps.map((s) => s.id)).toEqual(['account', 'confirm'])
  step('company').disabled = false
  expect(f.steps.map((s) => s.id)).toEqual(['account', 'company', 'confirm'])
  expect(v.get().company).toBe('Acme')
  expect(input('company').value).toBe('Acme')
})
