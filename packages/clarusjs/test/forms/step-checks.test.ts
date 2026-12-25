// @vitest-environment happy-dom
// Per-step checks (form(values, { steps: { id: async (values, { signal }) => errors } })): a remote check, such as "is
// this username taken?", run when Next leaves that step (after its own checks pass) and once per step on submit; never
// per keystroke. Its errors land like the server's; a newer move aborts it; a failing one keeps the visitor on the step.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import type { FormOptions } from '../../src/forms/types.ts'
import { scope, state } from '../../src/runtime/signals.ts'

beforeEach(() => history.replaceState(null, '', '/signup'))
afterEach(() => { document.body.innerHTML = '' })

type Signup = { username: string; plan: string }
const html = `<form data-cl-form="0">
  <fieldset id="account" data-cl-step><label>Username <input required data-cl-path="username"><small data-cl-message></small></label></fieldset>
  <fieldset id="plan" data-cl-step><label>Plan <input required data-cl-path="plan"><small data-cl-message></small></label></fieldset>
</form>`

function mount(options: FormOptions<Signup>) {
  document.body.innerHTML = html
  const values = state<Signup>({ username: '', plan: '' })
  const f = form(values, options)
  scope(() => connect(document.body, 0, () => f))
  const input = (path: string) => document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement
  // A field and the values, as a binding would write them.
  const type = (path: keyof Signup, value: string) => {
    input(path).value = value
    values.set({ ...values.get(), [path]: value })
    input(path).dispatchEvent(new Event('input', { bubbles: true }))
  }
  return { f, input, type, message: (path: string) => input(path).closest('label')!.querySelector('[data-cl-message]')!.textContent }
}
const tick = () => new Promise((done) => setTimeout(done, 0))

test('next() runs the step\'s check once its own checks pass: its errors land on the field (focused) and keep the step; a changed value clears them', async () => {
  const taken = vi.fn(async (v: Signup) => (v.username === 'ada' ? { username: 'That username is taken.' } : undefined))
  const { f, type, input, message } = mount({ steps: { account: taken } })
  expect(await f.next()).toBe(false) // empty: the field's own check stops it, the server isn't asked
  expect(taken).not.toHaveBeenCalled()
  type('username', 'ada')
  expect(await f.next()).toBe(false)
  expect(taken).toHaveBeenCalledTimes(1)
  expect(f.step).toBe('account')
  expect(message('username')).toBe('That username is taken.')
  expect(document.activeElement).toBe(input('username'))
  expect(f.errors.map((e) => [e.path, e.message])).toEqual([['username', 'That username is taken.']])
  type('username', 'grace')
  await tick()
  expect(message('username')).toBe('')
  expect(await f.next()).toBe(true)
  expect(f.step).toBe('plan')
})

test('a step check is never run per keystroke or on leaving a field: only by next() and submit()', async () => {
  const check = vi.fn(async () => undefined)
  const { type, input } = mount({ steps: { account: check } })
  for (const value of ['a', 'ad', 'ada']) type('username', value)
  input('username').dispatchEvent(new Event('focusout', { bubbles: true }))
  await new Promise((done) => setTimeout(done, 350)) // past the schema's pause
  expect(check).not.toHaveBeenCalled()
})

test('while it runs f.pending is true; back() aborts it (its signal) and its late answer is ignored', async () => {
  let release!: (errors: Record<string, string>) => void
  let seen!: AbortSignal
  const { f, type, message } = mount({ steps: { plan: (_, { signal }) => { seen = signal; return new Promise((done) => { release = done }) } } })
  type('username', 'ada')
  expect(await f.next()).toBe(true) // account has no check
  type('plan', 'pro')
  const moving = f.next()
  await tick()
  expect(f.pending).toBe(true)
  f.back() // the visitor goes elsewhere: the answer no longer matters
  expect(seen.aborted).toBe(true)
  expect(f.step).toBe('account')
  release({ plan: 'That plan is full.' })
  expect(await moving).toBe(false)
  expect(f.pending).toBe(false)
  expect(f.step).toBe('account') // the late answer doesn't pull the visitor back
  expect(message('plan')).toBe('')
})

test('a check that fails (network down, a thrown error) keeps the step and says so with a form-level error, then a later Next tries again', async () => {
  let down = true
  const { f, type } = mount({ steps: { account: async () => { if (down) throw new Error('offline'); return undefined } } })
  type('username', 'ada')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await f.next()).toBe(false)
  expect(f.step).toBe('account')
  expect(f.errors).toEqual([expect.objectContaining({ path: '', message: "This step couldn't be checked. Try again." })])
  down = false
  expect(await f.next()).toBe(true)
  expect(f.errors).toEqual([])
})

test('submit() runs every step\'s check: an error on an earlier step takes the visitor there, and submit is not called', async () => {
  const send = vi.fn()
  const { f, type, input } = mount({
    steps: { account: async (v) => (v.username === 'ada' ? { username: 'That username is taken.' } : undefined), plan: async () => undefined },
    submit: send,
  })
  type('username', 'ada')
  type('plan', 'pro')
  f.go('plan')
  expect(await f.submit()).toBe(false)
  expect(send).not.toHaveBeenCalled()
  expect(f.step).toBe('account')
  expect(document.activeElement).toBe(input('username'))
  type('username', 'grace')
  expect(await f.submit()).toBe(true)
  expect(send).toHaveBeenCalledWith({ username: 'grace', plan: 'pro' }, { username: 'grace', plan: 'pro' })
})

test('a value changed while its check runs is checked again: the older answer is no pass', async () => {
  let release!: () => void
  const seen: string[] = []
  const check = async (v: Signup) => {
    seen.push(v.username)
    if (seen.length === 1) await new Promise<void>((done) => { release = done })
    return v.username === 'ada' ? { username: 'That username is taken.' } : undefined
  }
  const { f, type, message } = mount({ steps: { account: check } })
  type('username', 'grace')
  const moving = f.next()
  await tick()
  type('username', 'ada') // typed while the server looked at "grace"
  release()
  expect(await moving).toBe(false)
  expect(seen).toEqual(['grace', 'ada'])
  expect(f.step).toBe('account')
  expect(message('username')).toBe('That username is taken.')
})

test('a step check that failed on submit is retried by the next submit, once the server is back', async () => {
  let down = true
  const send = vi.fn()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { f, type } = mount({ steps: { account: async () => { if (down) throw new Error('offline') } }, submit: send })
  type('username', 'ada')
  type('plan', 'pro')
  expect(await f.submit()).toBe(false)
  expect(f.errors.map((e) => e.message)).toEqual(["This step couldn't be checked. Try again."])
  down = false
  expect(await f.submit()).toBe(true)
  expect(send).toHaveBeenCalledTimes(1)
  expect(f.errors).toEqual([])
})

test('a form-level error set after a step check failed is kept: the retry clears only the failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let down = true
  const { f, type } = mount({ steps: { account: async () => { if (down) throw new Error('offline') } } })
  type('username', 'ada')
  expect(await f.next()).toBe(false)
  f.setErrors({ '': 'Your session expired. Sign in again.' }) // replaces the failure
  down = false
  expect(await f.next()).toBe(true)
  expect(f.errors.map((e) => e.message)).toEqual(['Your session expired. Sign in again.'])
})

test('#857·V5: a value changed while a step check runs on submit: parsed is the schema\'s output for the values sent, never the raw values', async () => {
  const upper = (v: Signup) => ({ value: { ...v, username: v.username.toUpperCase() } })
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: (v: unknown) => upper(v as Signup) } }
  const got: [Signup, Signup][] = []
  let typed = false
  const { f, type } = mount({
    schema,
    steps: { plan: async () => { await tick(); if (!typed) { typed = true; type('username', 'grace') } } }, // typed while it runs
    submit: (values, parsed) => { got.push([values, parsed]) },
  })
  type('username', 'ada')
  type('plan', 'pro')
  f.go('plan')
  for (let i = 0; i < 3 && !got.length; i++) await f.submit()
  expect(got).toEqual([[{ username: 'grace', plan: 'pro' }, { username: 'GRACE', plan: 'pro' }]])
})
