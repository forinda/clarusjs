// @vitest-environment happy-dom
// Submit: everything is checked, and with errors the user is taken to the first one (its step, its field), with every
// error listed for a summary; server errors from the submit callback land the same way.
import { afterEach, beforeEach, expect, expectTypeOf, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import type { FormOptions } from '../../src/forms/types.ts'
import { effect, scope, state } from '../../src/runtime/signals.ts'

beforeEach(() => history.replaceState(null, '', '/signup'))
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

const html = `<form data-cl-form="0">
  <fieldset id="details" data-cl-step><label>Name <input required data-cl-path="name"><small data-cl-message></small></label></fieldset>
  <fieldset id="plan" data-cl-step><label>Plan <input required data-cl-path="plan" value="free"><small data-cl-message></small></label></fieldset>
  <fieldset id="confirm" data-cl-step><label>Email <input required data-cl-path="email"><small data-cl-message></small></label><button>Send</button></fieldset>
</form>`

type Values = { name: string; plan: string; email: string }
function mount(options: FormOptions<Values> = {}, values: Values = { name: '', plan: 'free', email: '' }) {
  document.body.innerHTML = html
  const f = form(state(values), options)
  scope(() => connect(document.body, 0, () => f))
  const input = (path: string) => document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement
  return { f, input }
}

test('with errors, submit goes to the first one\'s step and field, and lists every error for a summary', async () => {
  const { f, input } = mount()
  f.go('confirm')
  expect(await f.submit()).toBe(false)
  expect(f.step).toBe('details')
  expect(document.activeElement).toBe(input('name'))
  expect(f.errors.map((e) => [e.path, e.step])).toEqual([['name', 'details'], ['email', 'confirm']])
  for (const e of f.errors) expect(document.getElementById(e.id)?.textContent).toBe(e.message) // links reach the message
})

test('the form\'s own submit runs it (and never reloads the page)', async () => {
  const { f } = mount()
  f.go('confirm') // on the last step: before it, a submit means next() (#858)
  const event = new Event('submit', { bubbles: true, cancelable: true })
  document.querySelector('form')!.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  await vi.waitFor(() => expect(f.errors.length).toBe(2))
})

test('show: "submit" shows nothing until a submit', async () => {
  const { f, input } = mount({ show: 'submit' })
  input('name').dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  expect(f.error('name')).toBe('')
  await f.submit()
  expect(f.error('name')).not.toBe('')
})

test('valid: the submit callback gets the values once; server errors it returns land on their fields and steps', async () => {
  const submit = vi.fn(async (_values: Values) => ({ errors: { email: 'Already registered.' } }))
  const { f, input } = mount({ submit }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  const first = f.submit()
  expect(await f.submit()).toBe(false) // already submitting: ignored
  expect(f.submitting).toBe(true)
  expect(await first).toBe(false) // the server said no
  expect(submit).toHaveBeenCalledTimes(1)
  expect(submit).toHaveBeenCalledWith({ name: 'Ada', plan: 'free', email: 'a@b.c' }, { name: 'Ada', plan: 'free', email: 'a@b.c' }) // no schema: parsed is the values
  expect(f.submitting).toBe(false)
  expect(f.step).toBe('confirm')
  expect(f.error('email')).toBe('Already registered.')
  expect(document.activeElement).toBe(input('email'))
})

test('valid and accepted: submit resolves true', async () => {
  const { f, input } = mount({ submit: () => {} }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  expect(await f.submit()).toBe(true)
})

test('review: a schema error on a path with no field (a whole-object rule) stops submit and is listed', async () => {
  const whole = { '~standard': { version: 1 as const, vendor: 't', validate: (v: unknown) => ({ issues: [{ message: 'Passwords differ.', path: [] }] }) } } as any
  const submit = vi.fn()
  const { f, input } = mount({ schema: whole, submit }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  expect(await f.submit()).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  expect(f.errors).toEqual([{ path: '', message: 'Passwords differ.', id: '', step: null }])
})

test('review: a server error on a path with no field is kept, listed, and submit resolves false', async () => {
  const { f, input } = mount({ submit: () => ({ errors: { '': 'Server down.' } }) }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  expect(await f.submit()).toBe(false)
  expect(f.errors.map((e) => e.message)).toEqual(['Server down.'])
})

test('review: next() and submit() wait for the newest schema check, not a superseded one', async () => {
  vi.useFakeTimers()
  const slow = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => new Promise((resolve) => setTimeout(() => resolve(v.name === 'admin' ? { issues: [{ message: 'Taken.', path: ['name'] }] } : { value: v }), 500)) } } as any
  const values = state({ name: '', plan: 'free', email: '' })
  document.body.innerHTML = html
  const f = form(values, { schema: slow })
  scope(() => connect(document.body, 0, () => f))
  const name = document.querySelector('[data-cl-path="name"]') as HTMLInputElement
  name.value = 'admin'
  values.set({ ...values.get(), name: 'admin' })
  name.dispatchEvent(new Event('input', { bubbles: true }))
  await vi.advanceTimersByTimeAsync(100)
  const moved = f.next()
  await vi.advanceTimersByTimeAsync(2000)
  expect(await moved).toBe(false) // "admin" is taken: stay
  expect(f.error('name')).toBe('Taken.')
  vi.useRealTimers()
})

test('review: a schema that throws doesn\'t leave the form pending', async () => {
  const broken = { '~standard': { version: 1 as const, vendor: 't', validate: () => Promise.reject(new Error('boom')) } } as any
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { f } = mount({ schema: broken })
  await expect(f.submit()).resolves.toBe(false) // required fields are empty anyway
  expect(f.pending).toBe(false)
  error.mockRestore()
})

test('review #233 (2): a schema that throws blocks submit (fields otherwise valid)', async () => {
  const broken = { '~standard': { version: 1 as const, vendor: 't', validate: () => Promise.reject(new Error('boom')) } } as any
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const submit = vi.fn()
  const { f, input } = mount({ schema: broken, submit }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  expect(await f.submit()).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  expect(f.errors.map((e) => e.path)).toEqual([''])
  error.mockRestore()
})


test('a schema whose validate throws synchronously fails like a rejection: on connect, on focusout, on next() and on submit()', async () => {
  const broken = { '~standard': { version: 1 as const, vendor: 't', validate: () => { throw new Error('boom') } } } as any
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const uncaught = vi.fn()
  window.addEventListener('error', uncaught)
  const submit = vi.fn()
  const { f, input } = mount({ schema: broken, submit }, { name: 'Ada', plan: 'free', email: 'a@b.c' }) // connect checks
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) input(path!).value = value!
  input('name').dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  expect(await f.next()).toBe(true) // as with a rejection: the form-level error isn't a step's field
  expect(await f.submit()).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  expect(f.errors).toEqual([expect.objectContaining({ path: '', message: "The form couldn't be checked. Try again." })])
  expect(f.pending).toBe(false)
  expect(uncaught).not.toHaveBeenCalled()
  expect(error).toHaveBeenCalledWith('[clarusjs] the form schema failed', expect.any(Error))
  window.removeEventListener('error', uncaught)
  error.mockRestore()
})
test('review #233 (2): values changed while a check runs are checked again before submit', async () => {
  vi.useFakeTimers()
  let calls = 0
  const slow = { '~standard': { version: 1 as const, vendor: 't', validate: (v: any) => { calls++; return new Promise((r) => setTimeout(() => r(v.name === 'admin' ? { issues: [{ message: 'Taken.', path: ['name'] }] } : { value: v }), 100)) } } } as any
  const values = state({ name: 'ada', plan: 'free', email: 'a@b.c' })
  document.body.innerHTML = html
  const submit = vi.fn()
  const f = form(values, { schema: slow, submit })
  scope(() => connect(document.body, 0, () => f))
  for (const [path, value] of [['name', 'ada'], ['email', 'a@b.c']]) (document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement).value = value!
  await vi.advanceTimersByTimeAsync(200)
  const sent = f.submit()
  await vi.advanceTimersByTimeAsync(50)
  values.set({ ...values.get(), name: 'admin' }) // changed while the check runs
  await vi.advanceTimersByTimeAsync(1000)
  expect(await sent).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  vi.useRealTimers()
})

test('review #233 (2): a server error for a value changed during submit is dropped', async () => {
  let release: (v: { errors: Record<string, string> }) => void = () => {}
  const values = state({ name: 'Ada', plan: 'free', email: 'a@b.c' })
  document.body.innerHTML = html
  const f = form(values, { submit: () => new Promise((r) => { release = r }) })
  scope(() => connect(document.body, 0, () => f))
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) (document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement).value = value!
  const sent = f.submit()
  await new Promise((r) => setTimeout(r, 0))
  values.set({ ...values.get(), email: 'b@c.d' }) // edited while the server answers
  release({ errors: { email: 'Taken.', name: 'Bad.' } })
  await sent
  expect(f.error('email')).toBe('')
  expect(f.error('name')).toBe('Bad.')
})

test('#859: the native submission waits a task, past the browser ignoring requestSubmit() while it fires submit', async () => {
  document.body.innerHTML = `<form data-cl-form="0" action="/subscribe" method="post">
    <input required data-cl-path="email" name="email" value="ada@example.com"><button>Go</button>
  </form>`
  const f = form(state({ email: 'ada@example.com' }))
  scope(() => connect(document.body, 0, () => f))
  const formEl = document.querySelector('form')!
  // Chromium: requestSubmit() does nothing while the form is firing submission events, and microtasks queued by a
  // submit listener run before that ends (happy-dom has no such flag: modelled here, until the next task).
  const real = HTMLFormElement.prototype.requestSubmit
  let firing = false
  const spy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(function (this: HTMLFormElement, by) { if (!firing) real.call(this, by) })
  let posted = 0
  formEl.addEventListener('submit', (e) => { if (!e.defaultPrevented) posted++ })
  firing = true
  formEl.dispatchEvent(new SubmitEvent('submit', { cancelable: true, submitter: document.querySelector('button') }))
  setTimeout(() => (firing = false))
  await vi.waitFor(() => expect(posted).toBe(1))
  spy.mockRestore()
})

test('#859 review: a field emptied between the check and the native submission is checked again, not sent', async () => {
  document.body.innerHTML = `<form data-cl-form="0" action="/subscribe" method="post" novalidate>
    <input required data-cl-path="email" name="email" value="ada@example.com"><button>Go</button>
  </form>`
  const values = state({ email: 'ada@example.com' })
  const f = form(values)
  scope(() => connect(document.body, 0, () => f))
  const formEl = document.querySelector('form')!
  const input = document.querySelector('input')!
  let posted = 0
  formEl.addEventListener('submit', (e) => { if (!e.defaultPrevented) posted++ })
  // The check passed; when it schedules the native send (a task later), the field is emptied before that task runs.
  const later = globalThis.setTimeout
  const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    if (!ms && /requestSubmit/.test(String(fn))) {
      spy.mockRestore()
      input.value = ''
      values.set({ email: '' })
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    return later(fn, ms)
  }) as typeof setTimeout)
  formEl.dispatchEvent(new SubmitEvent('submit', { cancelable: true, submitter: document.querySelector('button') }))
  await new Promise((r) => later(r, 50))
  spy.mockRestore()
  expect(posted).toBe(0)
})

test('#722: without a submit option, a valid form submits natively (its action), with the button that sent it', async () => {
  document.body.innerHTML = `<form data-cl-form="0" action="/subscribe" method="post">
    <label>Email <input required data-cl-path="email" name="email" value="ada@example.com"></label>
    <button name="plan" value="pro">Subscribe</button>
  </form>`
  const f = form(state({ email: 'ada@example.com' }))
  scope(() => connect(document.body, 0, () => f))
  const formEl = document.querySelector('form')!
  const sent: { prevented: boolean; submitter: string | null }[] = []
  // Last in line: what the browser would act on
  formEl.addEventListener('submit', (e) => sent.push({ prevented: e.defaultPrevented, submitter: (e as SubmitEvent).submitter?.getAttribute('value') ?? null }))
  const button = document.querySelector('button')!
  formEl.requestSubmit(button)
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  expect(sent[0]).toEqual({ prevented: true, submitter: 'pro' }) // the engine's check first
  expect(sent[1]).toEqual({ prevented: false, submitter: 'pro' }) // then the real submission
})

test('#722: without a submit option, an invalid form is not submitted', async () => {
  document.body.innerHTML = `<form data-cl-form="0" action="/subscribe"><label>Email <input required data-cl-path="email" name="email"><small data-cl-message></small></label><button>Go</button></form>`
  const f = form(state({ email: '' }))
  scope(() => connect(document.body, 0, () => f))
  const formEl = document.querySelector('form')!
  const sent: boolean[] = []
  formEl.addEventListener('submit', (e) => sent.push(e.defaultPrevented))
  formEl.requestSubmit()
  await new Promise((r) => setTimeout(r, 50))
  expect(sent).toEqual([true])
})

test('#722: with a submit option, the form is never submitted natively', async () => {
  document.body.innerHTML = `<form data-cl-form="0" action="/subscribe"><input data-cl-path="email" name="email" value="a@b.c"><button>Go</button></form>`
  const submit = vi.fn()
  const f = form(state({ email: 'a@b.c' }), { submit })
  scope(() => connect(document.body, 0, () => f))
  const formEl = document.querySelector('form')!
  const sent: boolean[] = []
  formEl.addEventListener('submit', (e) => sent.push(e.defaultPrevented))
  formEl.requestSubmit()
  await vi.waitFor(() => expect(submit).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 20))
  expect(sent).toEqual([true])
})

test('#857·V5: submit gets the schema\'s output too (coerced, defaulted), beside the values as typed', async () => {
  // A schema that lowercases and adds a default: what a validator's .toLowerCase(), coercion or .default() returns
  for (const async of [false, true]) {
    const out = (v: Values) => ({ value: { ...v, email: v.email.toLowerCase(), newsletter: false } })
    const schema = { '~standard': { version: 1 as const, vendor: 'test', validate: (v: unknown) => (async ? Promise.resolve(out(v as Values)) : out(v as Values)) } }
    const got: unknown[] = []
    const { f, input } = mount({ schema, submit: (values, parsed) => { got.push(values, parsed) } }, { name: 'Ada', plan: 'free', email: 'ADA@X.IO' })
    input('name').value = 'Ada'; input('email').value = 'ADA@X.IO' // as the other tests: the DOM as the user filled it
    f.go('confirm')
    expect(await f.submit()).toBe(true)
    expect(got).toEqual([{ name: 'Ada', plan: 'free', email: 'ADA@X.IO' }, { name: 'Ada', plan: 'free', email: 'ada@x.io', newsletter: false }])
  }
  // Without a schema, parsed is the values
  const got: unknown[] = []
  const { f, input } = mount({ submit: (values, parsed) => { got.push(values === parsed) } }, { name: 'Ada', plan: 'free', email: 'a@x.io' })
  input('name').value = 'Ada'; input('email').value = 'a@x.io'
  f.go('confirm')
  expect(await f.submit()).toBe(true)
  expect(got).toEqual([true])
})

test('#857·V5: parsed is typed as the schema\'s output', () => {
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: () => ({ value: { age: 1 } }) } }
  form({ age: '1' }, { schema, submit: (values, parsed) => { expectTypeOf(values).toEqualTypeOf<{ age: string }>(); expectTypeOf(parsed).toEqualTypeOf<{ age: number }>() } })
  form({ age: '1' }, { submit: (_values, parsed) => { expectTypeOf(parsed).toEqualTypeOf<{ age: string }>() } })  // #1713 review: a schema whose output is unknown keeps parsed unknown; only no schema at all gives the values' type
  const opaque = schema as unknown as import('../../src/forms/types.ts').StandardSchema<unknown>
  form({ age: '1' }, { schema: opaque, submit: (_values, parsed) => { expectTypeOf(parsed).toEqualTypeOf<unknown>() } })
})

// #1012: typed values, opt-in. Number and range fields already write numbers, [(checked)] booleans and date fields
// ISO strings; with typed, an empty field reaches the schema and submit as undefined, not '' (the state keeps '').
test('#1012: typed: an empty field is undefined for the schema and submit; the state keeps \'\'', async () => {
  type Order = { qty: number | ''; note: { text: string }; name: string }
  for (const typed of [true, false]) {
    document.body.innerHTML = `<form data-cl-form="0"><input type="number" data-cl-path="qty"><input data-cl-path="note.text"><input required data-cl-path="name" value="Ada"><button>Send</button></form>`
    const seen: unknown[] = []
    const schema = { '~standard': { version: 1 as const, vendor: 'test', validate: (v: unknown) => (seen.push(v), { value: v }) } }
    const got: unknown[] = []
    const values = state<Order>({ qty: '', note: { text: '' }, name: 'Ada' })
    const f = form(values, { typed, schema, submit: (v: unknown, parsed: unknown) => { got.push(v, parsed) } } as FormOptions<Order, Order, boolean>)
    scope(() => connect(document.body, 0, () => f))
    expect(await f.submit()).toBe(true)
    const want = typed ? { qty: undefined, note: { text: undefined }, name: 'Ada' } : { qty: '', note: { text: '' }, name: 'Ada' }
    expect(seen.at(-1)).toEqual(want)
    expect(got).toEqual([want, want])
    expect(values.get()).toEqual({ qty: '', note: { text: '' }, name: 'Ada' })
  }
})

// #1711 review: emptiness is the bound value's, once per path, not each element's: a radio group's options each carry
// its path, and one with value="" mustn't empty the picked one
test('#1711 review: typed: a radio group with an empty option keeps the picked value; an empty group is undefined', async () => {
  type V = { plan: string; size: string; tags: string[] }
  document.body.innerHTML = `<form data-cl-form="0"><input type="radio" value="" data-cl-path="plan"><input type="radio" value="pro" checked data-cl-path="plan"><input type="radio" value="s" data-cl-path="size"><input type="checkbox" value="" data-cl-path="tags"><button>Send</button></form>`
  const got: unknown[] = []
  const f = form(state<V>({ plan: 'pro', size: '', tags: [] }), { typed: true, submit: (v) => { got.push(v) } } as FormOptions<V, V, true>)
  scope(() => connect(document.body, 0, () => f))
  expect(await f.submit()).toBe(true)
  expect(got).toEqual([{ plan: 'pro', size: undefined, tags: [] }])
})

// #1711 review: with typed: true, submit's values say what they are: a text field may be undefined, a number field
// typed number | '' is number | undefined, nested fields and rows too; without typed, the declared type. A schema's
// output stays the schema's.
test('#1711 review: typed: true types submit\'s values with empty fields as undefined', () => {
  type V = { note: string; qty: number | ''; lines: { item: string }[]; when: Date; ok: boolean }
  const values = state<V>({ note: '', qty: '', lines: [], when: new Date(0), ok: false })
  form(values, { typed: true, submit: (v, parsed) => {
    expectTypeOf(v.note).toEqualTypeOf<string | undefined>()
    expectTypeOf(v.qty).toEqualTypeOf<number | undefined>()
    expectTypeOf(v.lines[0]!.item).toEqualTypeOf<string | undefined>()
    expectTypeOf(v.when).toEqualTypeOf<Date>()
    expectTypeOf(v.ok).toEqualTypeOf<boolean>()
    expectTypeOf(parsed).toEqualTypeOf(v)
  } })
  form(values, { submit: (v) => { expectTypeOf(v.note).toEqualTypeOf<string>() } })
  const schema = { '~standard': { version: 1 as const, vendor: 't', validate: () => ({ value: { n: 1 } }) } }
  form(values, { typed: true, schema, submit: (_v, parsed) => { expectTypeOf(parsed).toEqualTypeOf<{ n: number }>() } })
  // a schema whose output also fits the values' type is still the schema's: parsed.id is there
  const note = state({ note: '' })
  const more = { '~standard': { version: 1 as const, vendor: 't', validate: () => ({ value: { note: '', id: 1 } }) } }
  form(note, { typed: true, schema: more, submit: (_v, parsed) => { expectTypeOf(parsed).toEqualTypeOf<{ note: string; id: number }>() } })
  form(note, { schema: more, submit: (_v, parsed) => { expectTypeOf(parsed).toEqualTypeOf<{ note: string; id: number }>() } })
  form(note, { typed: true, submit: (_v, parsed) => { expectTypeOf(parsed).toEqualTypeOf<{ note: string | undefined }>() } })
})

test('#1757: submitted is true from the first submit attempt (valid or not) until reset(); it and submitting are reactive', async () => {
  let answer: (() => void) | undefined
  const submit = () => new Promise<void>((r) => { answer = r })
  const { f } = mount({ submit })
  const seen: [boolean, boolean][] = []
  const stop = effect(() => { seen.push([f.submitted, f.submitting]) })
  expect(seen).toEqual([[false, false]])
  expect(await f.submit()).toBe(false) // with errors: still an attempt
  expect(seen[1]).toEqual([true, true]) // both at once, as the attempt starts
  expect(seen.at(-1)).toEqual([true, false])
  f.reset()
  expect(seen.at(-1)).toEqual([false, false])
  f.reset({ name: 'Ada', plan: 'free', email: 'a@b.c' })
  for (const [path, value] of [['name', 'Ada'], ['email', 'a@b.c']]) (document.querySelector(`[data-cl-path="${path}"]`) as HTMLInputElement).value = value!
  const sending = f.submit()
  await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
  expect(seen.at(-1)).toEqual([true, true])
  answer!()
  expect(await sending).toBe(true)
  expect(seen.at(-1)).toEqual([true, false])
  stop()
})

test('#1756: while a submit runs the form is aria-busy and its submit buttons aria-disabled; both false after', async () => {
  let answer!: () => void
  const { f } = mount({ submit: () => new Promise<void>((r) => { answer = r }) }, { name: 'Ada', plan: 'free', email: 'a@b.c' })
  const formEl = document.querySelector('form')!, button = document.querySelector('button')!
  for (const [p, v] of [['name', 'Ada'], ['email', 'a@b.c']]) document.querySelector<HTMLInputElement>(`[data-cl-path="${p}"]`)!.value = v
  const done = f.submit()
  await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
  expect([formEl.getAttribute('aria-busy'), button.getAttribute('aria-disabled')]).toEqual(['true', 'true'])
  answer()
  expect(await done).toBe(true)
  expect([formEl.getAttribute('aria-busy'), button.getAttribute('aria-disabled')]).toEqual(['false', 'false']) // the same as none
})

test('#1756: a failed submit fills [data-cl-summary] with a link per error and focuses it; a link focuses its field', async () => {
  const { f, input } = mount()
  document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<div data-cl-summary hidden></div>')
  const summary = document.querySelector<HTMLElement>('[data-cl-summary]')!
  f.go('confirm')
  expect(await f.submit()).toBe(false)
  expect(summary.hidden).toBe(false)
  expect(document.activeElement).toBe(summary)
  const links = [...summary.querySelectorAll('a')]
  expect(links.map((a) => a.textContent)).toEqual(f.errors.map((e) => e.message))
  expect(links.map((a) => a.getAttribute('href'))).toEqual(f.errors.map((e) => `#${e.id}`)) // each error's message element
  links[1]!.click()
  expect(document.activeElement).toBe(input('email'))
  // Fixed, submitted again: the summary goes
  input('name').value = 'Ada'; input('email').value = 'a@b.c'
  expect(await f.submit()).toBe(true)
  expect(summary.hidden).toBe(true)
})

test('#1930: reset() hides and empties the summary a failed submit showed', async () => {
  const { f } = mount()
  document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<div data-cl-summary hidden></div>')
  const summary = document.querySelector<HTMLElement>('[data-cl-summary]')!
  f.go('confirm')
  expect(await f.submit()).toBe(false)
  expect(summary.hidden).toBe(false)
  f.reset()
  expect([summary.hidden, summary.childElementCount]).toEqual([true, 0])
})

// #1932: a submit callback that rejects (the network failed, the server answered 500) was an unhandled rejection with
// nothing shown: now a form-level error, messages.submit or the default, and the error goes to the console.
test('#1932: a rejecting submit is a form-level error (messages.submit, else the default) and reported', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const [messages, shown] of [[undefined, "The form couldn't be sent. Try again."], [{ submit: 'Offline?' }, 'Offline?']] as const) {
    const { f, input } = mount({ messages, submit: async () => { throw new Error('502') } }, { name: 'a', plan: 'free', email: 'e' })
    input('name').value = 'a'; input('email').value = 'e'
    expect(await f.submit()).toBe(false)
    expect(f.errors).toEqual([expect.objectContaining({ path: '', message: shown })])
    expect(f.submitting).toBe(false)
  }
  expect(logged).toHaveBeenCalledWith(expect.stringContaining('submit'), expect.objectContaining({ message: '502' }))
  logged.mockRestore()
})
