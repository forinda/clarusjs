// @vitest-environment happy-dom
// #1010: a step the visitor doesn't take is a disabled [data-cl-step] (<fieldset disabled>, [disabled]="!business"):
// the platform already leaves its controls out of constraint validation and of the posted data; the engine leaves it
// out of the steps and its fields' errors (native or schema) out of the form's.
import { afterEach, beforeEach, expect, test } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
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

test('its required fields and the schema\'s issues on their paths don\'t block submit', async () => {
  const schema = { '~standard': { version: 1, vendor: 't', validate: (v: any) => (v.company ? { value: v } : { issues: [{ message: 'Enter the company.', path: ['company'] }] }) } } as any
  const { f, input } = mount({ schema })
  fill(input('name'), 'Ada')
  expect(await f.submit()).toBe(true)
  expect(f.errors.map((e) => e.path)).toEqual([])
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
