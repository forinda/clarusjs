// @vitest-environment happy-dom
// The forms engine (clarusjs/forms): fields found by data-cl-path, errors from native constraints, a Standard
// Schema and the server, shown on their fields with ARIA, by the show rule.
import { afterEach, expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import { scope, state } from '../../src/runtime/signals.ts'

afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

/** Mount `html` (with one data-cl-form="0" element) and connect a form over `values`. */
function mount<T extends object>(html: string, values: T, options: Parameters<typeof form<T>>[1] = {}) {
  document.body.innerHTML = html
  const v = state(values)
  const f = form(v, options)
  const dispose = scope(() => connect(document.body, 0, () => f))
  return { f, v, dispose, el: (sel: string) => document.querySelector(sel) as HTMLInputElement }
}
const type = (el: HTMLInputElement, value: string) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })) }
const leave = (el: Element) => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
const tick = () => new Promise((r) => setTimeout(r, 0))

/** A schema (Standard Schema v1) from a function returning issues. */
const schema = (check: (v: any) => { message: string; path: (string | number)[] }[] | Promise<{ message: string; path: (string | number)[] }[]>) => ({
  '~standard': {
    version: 1 as const,
    vendor: 'test',
    validate: (value: unknown) => {
      const out = check(value)
      return out instanceof Promise ? out.then((issues) => (issues.length ? { issues } : { value })) : out.length ? { issues: out } : { value }
    },
  },
}) as any

const emailForm = `<form data-cl-form="0"><label>Email <input required data-cl-path="customer.email"> <small data-cl-message></small></label></form>`

test('a native constraint shows in the field\'s message element once the field is left, with ARIA', async () => {
  const { el, f } = mount(emailForm, { customer: { email: '' } })
  const input = el('input')
  const message = el('[data-cl-message]')
  expect(el('form').hasAttribute('novalidate')).toBe(true)
  expect(f.error('customer.email')).toBe('') // not shown before the field is left
  expect(message.hidden).toBe(true)
  leave(input)
  expect(f.error('customer.email')).toBe('Constraints not satisfied') // the browser's own message
  expect(message.textContent).toBe('Constraints not satisfied')
  expect(message.hidden).toBe(false)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(input.getAttribute('aria-describedby')).toBe(message.id)
  type(input, 'a@b.c')
  await tick() // a keystroke's refresh runs once, on the next microtask (#592)
  expect(f.error('customer.email')).toBe('')
  expect(input.hasAttribute('aria-invalid')).toBe(false)
  expect(message.hidden).toBe(true)
})

test('messages: replacements by path or by constraint', () => {
  const { el, f } = mount(emailForm, { customer: { email: '' } }, { messages: { valueMissing: 'Required.' } })
  leave(el('input'))
  expect(f.error('customer.email')).toBe('Required.')
  const other = mount(emailForm, { customer: { email: '' } }, { messages: { 'customer.email': 'Enter your email.' } })
  leave(other.el('input'))
  expect(other.f.error('customer.email')).toBe('Enter your email.')
})

test('a schema issue lands on its field (and the browser knows it is invalid); server errors win until the value changes', async () => {
  const s = schema((v) => (v.customer.email.includes('@') ? [] : [{ message: 'Not an email.', path: ['customer', 'email'] }]))
  const { el, f, v } = mount(emailForm.replace(' required', ''), { customer: { email: 'x' } }, { schema: s })
  const input = el('input')
  leave(input)
  await tick()
  expect(f.error('customer.email')).toBe('Not an email.')
  expect(input.validity.customError).toBe(true)
  f.setErrors({ 'customer.email': 'Taken.' })
  expect(f.error('customer.email')).toBe('Taken.') // server over schema
  v.set({ customer: { email: 'a@b.c' } })
  await new Promise((r) => setTimeout(r, 350)) // the schema re-checks after a pause (300 ms)
  expect(f.error('customer.email')).toBe('') // the value changed: the server error is gone, the schema is happy
  expect(input.validity.customError).toBe(false)
})

test('show rules: "input" shows on the first keystroke; "blur" waits for the field to be left', async () => {
  const html = `<form data-cl-form="0"><label><input minlength="3" data-cl-path="name"><small data-cl-message></small></label></form>`
  const eager = mount(html, { name: '' }, { show: 'input' })
  type(eager.el('input'), 'a')
  await tick()
  expect(eager.f.error('name')).not.toBe('')
  const lazy = mount(html, { name: '' })
  type(lazy.el('input'), 'a')
  await tick()
  expect(lazy.f.error('name')).toBe('')
  leave(lazy.el('input'))
  expect(lazy.f.touched('name')).toBe(true)
})

test('paths join through components: a field inside [data-cl-path="shipping"] is shipping.street', () => {
  const { el, f } = mount(`<form data-cl-form="0"><cl-island data-cl-path="shipping"><label><input required data-cl-path="street"><small data-cl-message></small></label></cl-island></form>`, { shipping: { street: '' } })
  leave(el('input'))
  expect(f.error('shipping.street')).not.toBe('')
  expect(f.errors.map((e) => e.path)).toEqual(['shipping.street'])
})

test('#465 a field in an island\'s slot content takes its path from the island that wrote it, not the island holding it', () => {
  // tabs (bound two ways, so it carries data-cl-path-value) holds the page's field in its slot range.
  const { el, f } = mount(`<form data-cl-form="0"><cl-island c="tabs" data-cl-path="tab" data-cl-path-value="tab"><div data-cl-path="inner"><!--[s--><label><input required data-cl-path="name"><small data-cl-message></small></label><!--]s--></div></cl-island></form>`, { name: '', tab: 'a' })
  leave(el('input'))
  expect(f.errors.map((e) => e.path)).toEqual(['name'])
})

test('#465 review: a component\'s @value field inside another island\'s slot uses its own component\'s binding, not the holder\'s', () => {
  const { el, f } = mount(`<form data-cl-form="0"><cl-island c="picker" data-cl-path-value="choice"><cl-island c="tabs" data-cl-path-value="tab"><!--[s--><label><input required data-cl-path="@value"><small data-cl-message></small></label><!--]s--></cl-island></cl-island></form>`, { choice: '', tab: '' })
  leave(el('input'))
  expect(f.errors.map((e) => e.path)).toEqual(['choice'])
})

test('#465 review: a component\'s @value field, the component sitting in another island\'s slot, skips the holder\'s paths', () => {
  const { el, f } = mount(`<form data-cl-form="0"><cl-island c="holder"><div data-cl-path="address"><!--[s--><cl-island c="picker" data-cl-path-value="name"><label><input required data-cl-path="@value"><small data-cl-message></small></label></cl-island><!--]s--></div></cl-island></form>`, { name: '', address: {} })
  leave(el('input'))
  expect(f.errors.map((e) => e.path)).toEqual(['name'])
})

test('rows shifting: the error follows the field to its new path', () => {
  const { el, f } = mount(`<form data-cl-form="0"><label><input data-cl-path="lines.0.item" value="ok"></label><label><input required data-cl-path="lines.1.item"><small data-cl-message></small></label></form>`, { lines: [{ item: 'ok' }, { item: '' }] })
  const second = document.querySelectorAll('input')[1]!
  leave(second)
  expect(f.error('lines.1.item')).not.toBe('')
  // The first row is removed: the second row's input is now lines.0.item.
  document.querySelector('label')!.remove()
  second.setAttribute('data-cl-path', 'lines.0.item')
  leave(second)
  expect(f.error('lines.0.item')).not.toBe('')
  expect(f.error('lines.1.item')).toBe('')
})

test('a radio group: one path, every radio marked, one message, focus goes to the checked one else the first', () => {
  const { f } = mount(`<form data-cl-form="0"><fieldset><input type="radio" name="p" value="a" required data-cl-path="plan"><input type="radio" name="p" value="b" data-cl-path="plan"><small data-cl-message></small></fieldset></form>`, { plan: '' })
  const [a, b] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  leave(a!)
  expect(a!.getAttribute('aria-invalid')).toBe('true')
  expect(b!.getAttribute('aria-invalid')).toBe('true')
  expect(f.errors).toHaveLength(1)
  f.focus('plan')
  expect(document.activeElement).toBe(a)
  b!.checked = true
  f.focus('plan')
  expect(document.activeElement).toBe(b)
})

test('async schema results arriving late: the latest check wins', async () => {
  vi.useFakeTimers()
  const answers: ((issues: { message: string; path: string[] }[]) => void)[] = []
  const s = schema(() => new Promise((resolve) => answers.push(resolve)))
  const { el, f } = mount(`<form data-cl-form="0"><label><input data-cl-path="user"><small data-cl-message></small></label></form>`, { user: '' }, { schema: s, show: 'input' })
  type(el('input'), 'a')
  await vi.advanceTimersByTimeAsync(300) // debounced
  type(el('input'), 'ab')
  await vi.advanceTimersByTimeAsync(300)
  expect(answers).toHaveLength(3) // on connect, then after each pause in typing
  expect(f.pending).toBe(true)
  answers[2]!([]) // the newest check: fine
  await vi.advanceTimersByTimeAsync(0)
  answers[1]!([{ message: 'Taken.', path: ['user'] }]) // an older one arrives late
  await vi.advanceTimersByTimeAsync(0)
  expect(f.error('user')).toBe('')
  expect(f.pending).toBe(false)
})

test('touched, changed, valid and reset', async () => {
  const { el, f, v } = mount(emailForm, { customer: { email: '' } })
  expect(f.valid).toBe(false) // required and empty, shown or not
  type(el('input'), 'a@b.c')
  v.set({ customer: { email: 'a@b.c' } })
  await tick()
  expect(f.changed('customer.email')).toBe(true)
  expect(f.valid).toBe(true)
  leave(el('input'))
  f.reset()
  expect(v.get()).toEqual({ customer: { email: '' } })
  expect(f.touched('customer.email')).toBe(false)
  expect(f.changed('customer.email')).toBe(false)
})

test('a form made in a store, connected from two islands: one form covered once; fields of both indexed', () => {
  document.body.innerHTML = `<form><cl-island><fieldset data-cl-form="0"><label><input required data-cl-path="name"><small data-cl-message></small></label></fieldset></cl-island><cl-island id="two"><fieldset data-cl-form="0"><label><input required data-cl-path="email"><small data-cl-message></small></label></fieldset></cl-island></form>`
  const store = state({ name: '', email: '' })
  const f = form(store)
  const islands = document.querySelectorAll('cl-island')
  scope(() => connect(islands[0]!, 0, () => f))
  scope(() => connect(islands[1]!, 0, () => f))
  const listen = vi.spyOn(HTMLFormElement.prototype, 'addEventListener')
  scope(() => connect(islands[1]!, 0, () => f)) // connecting again adds nothing
  expect(listen).not.toHaveBeenCalled()
  expect(document.querySelector('form')!.hasAttribute('novalidate')).toBe(true)
  expect(f.valid).toBe(false)
  for (const input of document.querySelectorAll('input')) leave(input)
  expect(f.errors.map((e) => e.path)).toEqual(['name', 'email'])
})

test('on the server (a plain value, as the compiler passes there) a form shows nothing and touches nothing', () => {
  const f = form({ name: '' })
  expect(f.error('name')).toBe('')
  expect(f.errors).toEqual([])
  expect(f.valid).toBe(true)
  expect([f.submitted, f.submitting]).toEqual([false, false]) // #1757
})

test('the message can sit beside the label (outside it, so it is not part of the field\'s name): the nearest container with one', () => {
  const { el, f } = mount(`<form data-cl-form="0"><div data-cl-field><label>Email <input required data-cl-path="email"></label> <small data-cl-message></small></div></form>`, { email: '' })
  const input = el('input')
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  expect(f.error('email')).not.toBe('')
  const message = el('[data-cl-message]')
  expect(message.textContent).toBe(f.error('email'))
  expect(input.getAttribute('aria-describedby')).toBe(message.id)
  expect(input.closest('label')!.textContent).toBe('Email ') // the label holds the name only
})

test('review: a field without its own message element doesn\'t take over another field\'s', () => {
  const { el, f } = mount(`<form data-cl-form="0"><fieldset data-cl-step id="s"><label>A <input required data-cl-path="a"> <small data-cl-message id="ma"></small></label><label>B <input required data-cl-path="b"></label></fieldset></form>`, { a: '', b: '' })
  for (const input of document.querySelectorAll('input')) leave(input)
  expect(el('#ma').textContent).toBe(f.error('a'))
  expect(el('#ma').hidden).toBe(false)
  expect(document.querySelectorAll('input')[1]!.getAttribute('aria-describedby')).toBeNull()
})

test('review: touched follows the row, not the index: removing a touched row doesn\'t show the next row\'s error', async () => {
  const { f } = mount(`<form data-cl-form="0"><label><input required data-cl-path="lines.0.item"><small data-cl-message></small></label><label><input required data-cl-path="lines.1.item"><small data-cl-message></small></label></form>`, { lines: [{ item: '' }, { item: '' }] })
  const [first, second] = [...document.querySelectorAll('input')] as HTMLInputElement[]
  leave(first!)
  expect(f.error('lines.0.item')).not.toBe('')
  first!.closest('label')!.remove()
  second!.setAttribute('data-cl-path', 'lines.0.item')
  second!.dispatchEvent(new Event('input', { bubbles: true })) // something makes the form look again
  await tick()
  expect(f.error('lines.0.item')).toBe('') // the remaining row was never left
  expect(f.touched('lines.0.item')).toBe(false)
})

test('reset(values): new values become the starting point (data loaded after the form was made)', () => {
  const { el, f, v } = mount(emailForm, { customer: { email: '' } })
  f.reset({ customer: { email: 'ada@example.com' } }) // the record arrived
  expect(v.get()).toEqual({ customer: { email: 'ada@example.com' } })
  expect(f.changed('customer.email')).toBe(false)
  v.set({ customer: { email: 'grace@example.com' } })
  expect(f.changed('customer.email')).toBe(true)
  f.reset() // back to the loaded record, not the first one
  expect(v.get()).toEqual({ customer: { email: 'ada@example.com' } })
  expect(el('[data-cl-message]').hidden).toBe(true)
})

test('connect finds its own element: not one in a nested island, and in a row only that row\'s', () => {
  document.body.innerHTML = `<cl-island id="parent"><cl-island id="child"><div data-cl-form="0"></div></cl-island><form id="own" data-cl-form="0"><input required data-cl-path="a"></form></cl-island>`
  const f = form(state({ a: '' }))
  scope(() => connect(document.getElementById('parent')!, 0, () => f))
  expect(document.getElementById('own')!.hasAttribute('novalidate')).toBe(true)
  // Rows: two copies of the same markup between row markers; the second row connects its own form.
  document.body.innerHTML = `<cl-island id="list"><!--[r--><form id="r1" data-cl-form="0"></form><!--]--><!--[r--><form id="r2" data-cl-form="0"></form><!--]--></cl-island>`
  const list = document.getElementById('list')!
  const [, , start, end] = [...list.childNodes].filter((n) => n.nodeType === 8) as Comment[]
  const g = form(state({}))
  scope(() => connect({ root: list, start: start!, end: end! }, 0, () => g))
  expect(document.getElementById('r2')!.hasAttribute('novalidate')).toBe(true)
  expect(document.getElementById('r1')!.hasAttribute('novalidate')).toBe(false)
})

test('the last disconnect cancels a pending schema check', () => {
  vi.useFakeTimers()
  const validate = vi.fn(() => ({ value: {} }))
  const { el, dispose } = mount(emailForm, { customer: { email: '' } }, { schema: { '~standard': { version: 1, vendor: 't', validate } } as any })
  validate.mockClear()
  type(el('input'), 'a')
  dispose()
  vi.advanceTimersByTime(1000)
  expect(validate).not.toHaveBeenCalled()
})

test('on the server, a form made over a store\'s signal is inert too (no effect kept per process)', async () => {
  vi.resetModules()
  vi.doMock('../../src/runtime/env.ts', () => ({ browser: false }))
  try {
    const { form: serverForm } = await import('../../src/forms/index.ts')
    const { state: serverState } = await import('../../src/runtime/signals.ts')
    const store = serverState({ name: '' })
    const f = serverForm(store)
    f.setErrors({ name: 'x' }) // a live engine would list it
    expect(f.errors).toEqual([])
  } finally {
    vi.doUnmock('../../src/runtime/env.ts')
    vi.resetModules()
  }
})

test('review #233 (2): a field bound to a component\'s model takes that model\'s path from the island', () => {
  const { f, el } = mount(`<form data-cl-form="0"><cl-island data-cl-path-first="name.first" data-cl-path-last="name.last"><label><input required data-cl-path="@first"><small data-cl-message></small></label><label><input required data-cl-path="@last"><small data-cl-message></small></label></cl-island></form>`, { name: { first: '', last: '' } })
  for (const input of document.querySelectorAll('input')) leave(input)
  expect(f.errors.map((e) => e.path)).toEqual(['name.first', 'name.last'])
  void el
})

test('#691: a field component wrapping another (its @model passed on with [(value)]) takes the outer binding\'s path', () => {
  // The site's Field wraps the primitive Field: input @value → inner island's @value → outer island's "email"
  const field = (path: string) => `<cl-island c="field" data-cl-path-value="${path}"><cl-island c="inner" data-cl-path-value="@value"><label><input required data-cl-path="@value"><small data-cl-message></small></label></cl-island></cl-island>`
  const { f } = mount(`<form data-cl-form="0">${field('name')}${field('email')}</form>`, { name: '', email: '' })
  for (const input of document.querySelectorAll('input')) leave(input)
  expect(f.errors.map((e) => e.path)).toEqual(['name', 'email'])
})

test('#443: dirty is the whole form differing from its start, by value: typing then undoing is clean again', () => {
  const { f, v } = mount(emailForm, { customer: { email: '' } })
  expect(f.dirty).toBe(false)
  v.set({ customer: { email: 'a' } })
  expect(f.dirty).toBe(true)
  v.set({ customer: { email: '' } }) // a new object, equal to the start
  expect(f.dirty).toBe(false)
  v.set({ customer: { email: 'b' } })
  f.reset({ customer: { email: 'b' } }) // saved: the new starting point
  expect(f.dirty).toBe(false)
})

test('#443: shown(path) applies the show rule, for a field that shows its own error (a component, a custom control)', async () => {
  const { el, f } = mount(emailForm, { customer: { email: '' } })
  expect(f.shown('customer.email')).toBe(false)
  leave(el('input'))
  expect(f.shown('customer.email')).toBe(true)
  const late = mount(emailForm, { customer: { email: '' } }, { show: 'submit' })
  leave(late.el('input'))
  expect(late.f.shown('customer.email')).toBe(false)
  await late.f.submit()
  expect(late.f.shown('customer.email')).toBe(true) // after a submit, every field
})

test('#443 review: dirty compares arrays by length too (a sparse array and an empty one differ)', () => {
  const { f, v } = mount(emailForm, { customer: { email: '' }, rows: new Array(1) } as any)
  expect(f.dirty).toBe(false)
  v.set({ customer: { email: '' }, rows: [] } as any)
  expect(f.dirty).toBe(true)
  v.set({ customer: { email: '' }, rows: new Array(1) } as any)
  expect(f.dirty).toBe(false)
  v.set({ customer: { email: '' }, rows: { length: 1 } } as any) // an object is not an array
  expect(f.dirty).toBe(true)
})

test('#443 review: dirty tells an array from an object with a length (both one key, length 1)', () => {
  const { f, v } = mount(emailForm, { customer: { email: '' }, rows: [7] } as any)
  v.set({ customer: { email: '' }, rows: { length: 1 } } as any)
  expect(f.dirty).toBe(true)
})

// #1014: every message for a path, not only the first
test('#1014: issues(path) lists every schema message for a field once shown; a server error replaces them; error() is the first', async () => {
  const s = schema((v) => [
    ...(v.customer.email.length < 8 ? [{ message: 'At least 8 characters.', path: ['customer', 'email'] }] : []),
    ...(!/\d/.test(v.customer.email) ? [{ message: 'A digit.', path: ['customer', 'email'] }] : []),
  ])
  const { el, f } = mount(emailForm.replace(' required', ''), { customer: { email: 'x' } }, { schema: s })
  await tick()
  expect(f.issues('customer.email')).toEqual([]) // not shown yet
  leave(el('input'))
  await tick()
  expect(f.issues('customer.email')).toEqual(['At least 8 characters.', 'A digit.'])
  expect(f.error('customer.email')).toBe('At least 8 characters.')
  f.setErrors({ 'customer.email': 'Taken.' })
  expect(f.issues('customer.email')).toEqual(['Taken.'])
})

test('#1014: a native constraint is one message in issues()', async () => {
  const { el, f } = mount(emailForm, { customer: { email: '' } })
  leave(el('input'))
  await tick()
  expect(f.issues('customer.email')).toEqual([f.error('customer.email')])
  expect(f.issues('customer.email')).toHaveLength(1)
})

test('#860: fields named like Object.prototype members (constructor, valueOf, toString) validate like any other', async () => {
  const html = `<form data-cl-form="0"><input data-cl-path="constructor"><input data-cl-path="valueOf"><input data-cl-path="toString"></form>`
  const { f, el } = mount(html, { constructor: 'a', valueOf: 'b', toString: 'c' } as Record<string, string>)
  for (const path of ['constructor', 'valueOf', 'toString']) expect(f.error(path)).toBe('')
  expect(f.valid).toBe(true)
  expect(el('[data-cl-path="constructor"]').validationMessage).toBe('')
  // a real error on one is shown, and clears
  f.setErrors({ constructor: 'Taken' })
  expect(f.error('constructor')).toBe('Taken')
  expect(f.valid).toBe(false)
  f.setErrors({})
  expect(f.valid).toBe(true)
})

test('#857: a native reset button resets the form\'s state (as reset() does), not only the fields the browser knows', () => {
  const { f, v, el } = mount(`<form data-cl-form="0"><input data-cl-path="name"><button type="reset">Reset</button></form>`, { name: 'start' })
  f.setErrors({ name: 'Taken' })
  v.set({ name: 'typed' })
  const event = new Event('reset', { bubbles: true, cancelable: true })
  el('form').dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true) // the fields follow the state, not the HTML's defaults
  expect(v.get()).toEqual({ name: 'start' })
  expect(f.error('name')).toBe('')
})

test('#860: a server error on a row follows the row when rows above it are removed or the rows reorder', async () => {
  const a = { name: 'Ann' }, b = { name: 'Bob' }, c = { name: 'Cy' }
  const { f, v } = mount(`<form data-cl-form="0"></form>`, { rows: [a, b, c] })
  f.setErrors({ 'rows.2.name': 'Taken' })
  expect(f.error('rows.2.name' as never)).toBe('Taken')
  v.set({ rows: [b, c] }) // Ann removed: Cy is row 1 now
  await tick()
  expect(f.error('rows.1.name' as never)).toBe('Taken')
  expect(f.error('rows.0.name' as never)).toBe('')
  v.set({ rows: [c, b] }) // reordered
  await tick()
  expect(f.error('rows.0.name' as never)).toBe('Taken')
  expect(f.error('rows.1.name' as never)).toBe('')
  v.set({ rows: [b] }) // Cy removed: the error goes with it
  await tick()
  expect(f.error('rows.0.name' as never)).toBe('')
  expect(f.valid).toBe(true)
})

test('#860: errors on two rows that swap places both follow their rows', async () => {
  const a = { name: 'Ann' }, b = { name: 'Bob' }
  const { f, v } = mount(`<form data-cl-form="0"></form>`, { rows: [a, b] })
  f.setErrors({ 'rows.0.name': 'First', 'rows.1.name': 'Second' })
  v.set({ rows: [b, a] })
  await tick()
  expect([f.error('rows.0.name' as never), f.error('rows.1.name' as never)]).toEqual(['Second', 'First'])
})

test('review: editing a sibling field copies the row; the untouched field keeps its server error', async () => {
  const { f, v } = mount(`<form data-cl-form="0"></form>`, { rows: [{ name: 'Ann', age: 3 }] })
  f.setErrors({ 'rows.0.name': 'Taken' })
  const row = v.get().rows[0]
  v.set({ rows: [{ ...row, age: 4 }] }) // what [(value)] on rows.0.age does: copies the row and the array
  await tick()
  expect(f.error('rows.0.name' as never)).toBe('Taken')
})

test('review: equal plain values keep their own errors when the array is copied', async () => {
  const { f, v } = mount(`<form data-cl-form="0"></form>`, { rows: ['x', 'x'] })
  f.setErrors({ 'rows.0': 'First', 'rows.1': 'Second' })
  v.set({ rows: [...v.get().rows] })
  await tick()
  expect([f.error('rows.0' as never), f.error('rows.1' as never)]).toEqual(['First', 'Second'])
})

test('review: a native reset still resets the controls the engine doesn\'t bind, to their HTML defaults', () => {
  const { v, el } = mount(`<form data-cl-form="0"><input data-cl-path="name"><input name="note" value="n0"><input type="checkbox" name="ok" checked><select name="s"><option>a</option><option selected>b</option></select><button type="reset">Reset</button></form>`, { name: 'start' })
  const note = el('[name=note]') as HTMLInputElement, ok = el('[name=ok]') as HTMLInputElement, s = el('select') as unknown as HTMLSelectElement
  note.value = 'typed'; ok.checked = false; s.value = 'a'
  v.set({ name: 'typed' })
  el('form').dispatchEvent(new Event('reset', { bubbles: true, cancelable: true }))
  expect(v.get()).toEqual({ name: 'start' })
  expect([note.value, ok.checked, s.value, el('button').getAttribute('value')]).toEqual(['n0', true, 'b', null])
})

test('#1752: a keystroke re-checks only its field, unless another field changed with it (code, a row added)', async () => {
  const { f, v } = mount(`<form data-cl-form="0"><label><input class="a" data-cl-path="a"><small data-cl-message></small></label><label><input class="b" required data-cl-path="b"><small data-cl-message></small></label></form>`, { a: '', b: '' })
  const [a, b] = ['.a', '.b'].map((s) => document.querySelector(s) as HTMLInputElement)
  leave(b!)
  expect(f.error('b')).not.toBe('')
  // b changes with a's keystroke (code filling it in): the refresh sees b too
  a!.value = '1'; b!.value = 'x'
  v.set({ a: '1', b: 'x' })
  a!.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(f.error('b')).toBe('')
  expect(b!.hasAttribute('aria-invalid')).toBe(false)
  // Only a changes: b's error (shown) stays as it is, a's own is checked
  b!.value = ''; v.set({ a: '1', b: '' }); await tick()
  expect(f.error('b')).not.toBe('')
  a!.setAttribute('minlength', '3'); a!.value = '12'; v.set({ a: '12', b: '' })
  a!.dispatchEvent(new Event('input', { bubbles: true }))
  leave(a!)
  await tick()
  expect(f.error('a')).not.toBe('')
  expect(f.error('b')).not.toBe('')
})

test('#1755: an error shown on blur is said once in the page\'s polite status region, not on each keystroke', async () => {
  const { f } = mount(`<form data-cl-form="0"><label><input class="a" required data-cl-path="a"><small data-cl-message></small></label><label><input class="b" data-cl-path="b"></label></form>`, { a: '', b: '' })
  const a = document.querySelector('.a') as HTMLInputElement
  const live = () => document.querySelector('[data-cl-live]')
  expect(live()?.getAttribute('role')).toBe('status') // there before anything is said, so it's heard
  leave(a)
  await tick()
  expect(f.error('a')).not.toBe('')
  expect(live()!.textContent).toBe(f.error('a'))
  // Typing again in the field (still empty here: the same message) says nothing new
  live()!.textContent = ''
  a.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  expect(live()!.textContent).toBe('')
  // Leaving it again with the same message doesn't repeat it
  leave(a)
  await tick()
  expect(live()!.textContent).toBe('')
  expect(document.querySelectorAll('[data-cl-live]').length).toBe(1)
})

test('#1107 rules: checklist(path) lists every rule of a field, met or not, live; the first unmet one is its error', async () => {
  const rules = { password: [['At least 8 characters', (v: string) => v.length >= 8], ['One number', (v: string) => /\d/.test(v)], ['Not your username', (v: string, all: any) => v !== all.username]] as const }
  const { el, f, v } = mount(`<form data-cl-form="0"><input data-cl-path="username"><label>Password <input data-cl-path="password"> <small data-cl-message></small></label></form>`, { username: 'ada', password: '' }, { rules: rules as any })
  const list = () => f.checklist('password').map((r) => `${r.met ? '✓' : '✗'} ${r.message}`)
  expect(list()).toEqual(['✗ At least 8 characters', '✗ One number', '✓ Not your username'])
  const input = el('[data-cl-path="password"]')
  v.set({ username: 'ada', password: 'abcdefgh' }) // as [(value)] does when it's typed
  type(input, 'abcdefgh')
  expect(list()).toEqual(['✓ At least 8 characters', '✗ One number', '✓ Not your username'])
  leave(input)
  await tick()
  expect(f.error('password')).toBe('One number') // the first unmet rule
  expect(el('[data-cl-message]').textContent).toBe('One number')
  v.set({ username: 'abcdefg1', password: 'abcdefg1' })
  await tick()
  expect(list()).toEqual(['✓ At least 8 characters', '✓ One number', '✗ Not your username'])
  expect(f.error('password')).toBe('Not your username')
  expect(f.checklist('username')).toEqual([]) // no rules: an empty list
})

test('#1107 checklist on the server (a plain value): the rules against the starting values, so the list renders without JavaScript', () => {
  const f = form({ password: 'abc1' }, { rules: { password: [['At least 8 characters', (v: string) => v.length >= 8], ['One number', (v: string) => /\d/.test(v)]] } })
  expect(f.checklist('password')).toEqual([{ message: 'At least 8 characters', met: false }, { message: 'One number', met: true }])
})

test("#1927: an async check's answer for values that changed meanwhile is dropped; the field stays pending until its own check answers", async () => {
  const answers: ((issues: { message: string; path: string[] }[]) => void)[] = []
  const { el, f, v } = mount(`<form data-cl-form="0"><input data-cl-path="name"><small data-cl-message></small></form>`, { name: 'admin' }, {
    show: 'input',
    schema: schema(() => new Promise((r) => answers.push(r))),
  })
  const input = el('input')
  leave(input) // checks 'admin'
  const old = answers.length
  expect(old).toBeGreaterThan(0)
  v.set({ name: 'ada' }) // changed while the check of 'admin' runs
  for (const a of answers.slice()) a([{ message: 'Taken.', path: ['name'] }]) // the old value's answers
  await tick()
  expect(f.error('name')).toBe('')
  expect(f.pending).toBe(true)
  await new Promise((r) => setTimeout(r, 350)) // the new value's check
  expect(answers.length).toBe(old + 1)
  answers.at(-1)!([])
  await tick()
  expect([f.error('name'), f.pending]).toEqual(['', false])
})

test('#1928: a rule whose test throws is unmet (its message shows, the form does not submit), logged; the other fields still work', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const rules = { code: [['A valid code', (v: string) => (v as any).nope.length > 0]] } as any
  const { el, f } = mount(`<form data-cl-form="0"><input data-cl-path="code"><small class="c" data-cl-message></small><input required data-cl-path="name"><small class="n" data-cl-message></small></form>`, { code: 'x', name: '' }, { rules })
  leave(el('[data-cl-path="code"]'))
  leave(el('[data-cl-path="name"]'))
  await tick()
  expect([f.error('code'), f.error('name')]).toEqual(['A valid code', 'Constraints not satisfied'])
  expect(f.checklist('code')).toEqual([{ message: 'A valid code', met: false }])
  expect(await f.submit()).toBe(false)
  expect(errors).toHaveBeenCalled()
  errors.mockRestore()
})

test('#1929: an engine that throws while connecting leaves the form a plain one: native checks, its own submit', async () => {
  document.body.innerHTML = `<form data-cl-form="0"><input required data-cl-path="name"></form>`
  const f = form(state({ name: '' }))
  const spy = vi.spyOn(Element.prototype, 'querySelectorAll').mockImplementationOnce(() => { throw new Error('broke') }) // the first refresh
  expect(() => scope(() => connect(document.body, 0, () => f))).toThrow('broke')
  spy.mockRestore()
  const el = document.querySelector('form')!
  expect(el.noValidate).toBe(false)
  const submit = new Event('submit', { cancelable: true })
  el.dispatchEvent(submit)
  expect(submit.defaultPrevented).toBe(false)
})

test('#1930: changed(path) compares as dirty does: a list toggled back to what it was is unchanged', () => {
  const { f, v } = mount(`<form data-cl-form="0"><input data-cl-path="name"></form>`, { name: 'a', tags: [] as string[] })
  v.set({ name: 'a', tags: ['x'] })
  expect([f.changed('tags'), f.dirty]).toEqual([true, true])
  v.set({ name: 'a', tags: [] })
  expect([f.changed('tags'), f.dirty]).toEqual([false, false])
})
