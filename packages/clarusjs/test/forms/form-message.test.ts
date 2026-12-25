// @vitest-environment happy-dom
// #857 V1: errors with no field (a whole-object rule, a parent path, a schema that throws) get a place: the form's
// [data-cl-message="form"] element, shown with the other errors and focused when submit finds nothing else to go to.
import { afterEach, expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import '../../src/forms/steps.ts' // as the compiler imports it with a template that has steps
import type { FormOptions } from '../../src/forms/types.ts'
import { scope, state } from '../../src/runtime/signals.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

type Values = { a: string; b: string }
// A Standard Schema: "give a or b", on the whole object (path [])
const either = (throws = false) => ({ '~standard': { version: 1, vendor: 'test', validate: (v: unknown) => {
  if (throws) throw new Error('boom')
  const { a, b } = v as Values
  return a || b ? { value: v } : { issues: [{ message: 'Give a or b', path: [] }] }
} } }) as FormOptions<Values>['schema']

function mount(options: FormOptions<Values>) {
  document.body.innerHTML = `<form data-cl-form="0">
  <p data-cl-message="form"></p>
  <label>A <input data-cl-path="a"><small data-cl-message></small></label>
  <label>B <input data-cl-path="b"><small data-cl-message></small></label>
  <button>Send</button>
</form>`
  const values = state<Values>({ a: '', b: '' })
  const f = form(values, options)
  scope(() => connect(document.body, 0, () => f))
  return { f, values, box: document.querySelector<HTMLElement>('[data-cl-message="form"]')! }
}

test('a whole-object rule: hidden until submit, then shown, announced and focused; gone once fixed', async () => {
  const { f, values, box } = mount({ schema: either() })
  expect(box.hidden).toBe(true)
  await f.submit()
  expect(box.textContent).toBe('Give a or b')
  expect(box.hidden).toBe(false)
  expect(box.getAttribute('role')).toBe('alert')
  expect(document.activeElement).toBe(box)
  expect(box.tabIndex).toBe(-1)
  // a field message stays empty: the error isn't any field's
  expect([...document.querySelectorAll('small')].every((s) => !s.textContent)).toBe(true)
  values.set({ a: 'x', b: '' })
  expect(await f.submit()).toBe(true)
  expect(box.hidden).toBe(true)
})

test('a field\'s error wins the focus; the form message shows beside it', async () => {
  document.body.innerHTML = ''
  const { f, box } = mount({ schema: either() })
  document.querySelector<HTMLInputElement>('[data-cl-path="a"]')!.required = true
  await f.submit()
  expect(document.activeElement).toBe(document.querySelector('[data-cl-path="a"]'))
  expect(box.textContent).toBe('Give a or b')
})

test('a schema that throws: its notice shows in the form message after submit', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { f, box } = mount({ schema: either(true) })
  await f.submit()
  expect(box.textContent).toBe("The form couldn't be checked. Try again.")
  expect(document.activeElement).toBe(box)
})

test('a server error on a path no field shows (a parent path) lands in the form message', async () => {
  const { f, box } = mount({ submit: () => ({ errors: { lines: 'Add at least one line' } }) })
  await f.submit()
  expect(box.textContent).toBe('Add at least one line')
  expect(box.hidden).toBe(false)
})

// #1346 review: a form message in each step. Submit focuses the one the user can see, not one in a hidden step.
test('with a form message per step, submit focuses the shown step\'s, not a hidden step\'s', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
  <section data-cl-step id="s1"><p data-cl-message="form" id="m1"></p><input data-cl-path="a"></section>
  <section data-cl-step id="s2"><p data-cl-message="form" id="m2"></p><input data-cl-path="b"></section>
  <button>Send</button>
</form>`
  const values = state<Values>({ a: '', b: '' })
  const f = form(values, { schema: either() })
  scope(() => connect(document.body, 0, () => f))
  f.go('s2')
  await f.submit()
  expect(document.activeElement?.id).toBe('m2')
})

test('with the only form message in a hidden step, submit opens that step and focuses it', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
  <section data-cl-step id="s1"><p data-cl-message="form" id="m1"></p><input data-cl-path="a"></section>
  <section data-cl-step id="s2"><input data-cl-path="b"></section>
  <button>Send</button>
</form>`
  const values = state<Values>({ a: '', b: '' })
  const f = form(values, { schema: either() })
  scope(() => connect(document.body, 0, () => f))
  f.go('s2')
  await f.submit()
  expect(f.step).toBe('s1')
  expect(document.activeElement?.id).toBe('m1')
})

// #1346 review: N fields, a refresh with N errors: a path set, not a search of every field per error
test('a refresh with many errors looks fields up by path, not by searching the list', async () => {
  const n = 1000
  document.body.innerHTML = `<form data-cl-form="0"><p data-cl-message="form"></p>${Array.from({ length: n }, (_, i) => `<input data-cl-path="f${i}" required>`).join('')}</form>`
  const values = state<Record<string, string>>(Object.fromEntries(Array.from({ length: n }, (_, i) => [`f${i}`, ''])))
  const f = form(values, {})
  scope(() => connect(document.body, 0, () => f))
  const some = vi.spyOn(Array.prototype, 'some')
  await f.submit()
  // a search per error would be n calls at least
  expect(some.mock.calls.length).toBeLessThan(n)
})

// #1346 review: a step check that returns (or throws into) an error with no field focuses the form message too
for (const [name, check] of [['returns one', () => ({ '': 'Try another combination' })], ['throws', () => { throw new Error('down') }]] as const) {
  test(`a steps check that ${name} for no field: the form message shows and has focus`, async () => {
    document.body.innerHTML = `<form data-cl-form="0">
  <section data-cl-step id="s1"><p data-cl-message="form" id="m1"></p><input data-cl-path="a" value="x"></section>
  <button>Send</button>
</form>`
    const values = state<Values>({ a: 'x', b: '' })
    const f = form(values, { steps: { s1: check as never } })
    scope(() => connect(document.body, 0, () => f))
    expect(await f.submit()).toBe(false)
    const box = document.getElementById('m1')!
    expect(box.hidden).toBe(false)
    expect(box.textContent).not.toBe('')
    expect(document.activeElement).toBe(box)
  })
}

// #1827: a message element may hold an island's {{ error }}: its markers must survive the form writing a message, or
// the island, attaching after the form, finds no hole and fails
test('#1827: writing a message keeps the markers of a {{ }} inside the message element, the text inside them', async () => {
  document.body.innerHTML = `<form data-cl-form="0">
  <p data-cl-message="form"><!--[0-->server says<!--]--></p>
  <label>A <input data-cl-path="a"><small data-cl-message><!-- note --><!--[1--><!--]--></small></label>
  <button>Send</button>
</form>`
  const values = state<Values>({ a: '', b: '' })
  const f = form(values, { schema: either(), submit: () => ({ errors: { a: 'Taken' } }) })
  scope(() => connect(document.body, 0, () => f))
  const markers = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 8).map((n) => (n as Comment).data)
  const formBox = document.querySelector('[data-cl-message="form"]')!
  const fieldBox = document.querySelector('small[data-cl-message]')!
  await f.submit()
  expect(formBox.textContent).toBe('Give a or b')
  expect(markers(formBox)).toEqual(['[0', ']'])
  expect(formBox.childNodes[1]!.nodeType).toBe(3) // between them
  values.set({ a: 'x', b: '' })
  await f.submit()
  expect(fieldBox.textContent).toBe('Taken')
  expect(markers(fieldBox)).toEqual([' note ', '[1', ']']) // an author's comment first: the text still goes inside the {{ }}
  expect(fieldBox.childNodes[2]!.textContent).toBe('Taken')
  values.set({ a: 'y', b: '' }) // fixed: the message goes, the markers stay
  await Promise.resolve()
  expect(fieldBox.textContent).toBe('')
  expect(markers(fieldBox)).toEqual([' note ', '[1', ']'])
})

// #1828: a server error no field has can't be fixed by changing a field: the next submit runs submit again
test('#1828: a submit error at a path no field has doesn\'t block the next submit', async () => {
  let sent = 0
  const { f, values, box } = mount({ submit: () => (++sent === 1 ? { errors: { '': 'We are full. Try again later.' } as Record<string, string> } : sent === 2 ? { errors: { other: 'Nope' } as Record<string, string> } : undefined) })
  values.set({ a: 'x', b: '' })
  expect(await f.submit()).toBe(false)
  expect(box.textContent).toBe('We are full. Try again later.')
  await f.submit() // nothing changed: submit runs again
  expect(sent).toBe(2)
  expect(box.textContent).toBe('Nope')
  expect(await f.submit()).toBe(true)
  expect(sent).toBe(3)
  expect(box.textContent).toBe('')
})
