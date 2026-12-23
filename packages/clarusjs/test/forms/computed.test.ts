// @vitest-environment happy-dom
// #1011: a value computed from the others (an order total) is part of what the schema checks and submit gets, read
// only, and its error lands on a [data-cl-message="total"] element, beside whatever shows it.
import { afterEach, expect, test, vi } from 'vitest'
import { connect, form } from '../../src/forms/index.ts'
import type { FormOptions } from '../../src/forms/types.ts'
import { scope, state } from '../../src/runtime/signals.ts'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

type Order = { qty: number; price: number }
// total ≤ 100, as a schema sees it
const limit = { '~standard': { version: 1, vendor: 'test', validate: (v: unknown) => {
  const { total } = v as { total: number }
  return total <= 100 ? { value: { ...(v as object), checked: true } } : { issues: [{ message: 'Over your limit of 100', path: ['total'] }] }
} } } as FormOptions<Order>['schema']

function mount(options: FormOptions<Order>) {
  document.body.innerHTML = `<form data-cl-form="0">
  <p data-cl-message="form"></p>
  <label>Qty <input type="number" data-cl-path="qty"><small data-cl-message></small></label>
  <output id="total">…</output> <small data-cl-message="total"></small>
  <button>Order</button>
</form>`
  const values = state<Order>({ qty: 3, price: 50 })
  const f = form(values, options)
  scope(() => connect(document.body, 0, () => f))
  return { f, values, box: document.querySelector<HTMLElement>('[data-cl-message="total"]')!, formBox: document.querySelector<HTMLElement>('[data-cl-message="form"]')! }
}

test('the schema checks the computed value; its error shows in its own message element, not the form\'s', async () => {
  const submit = vi.fn()
  const { f, values, box, formBox } = mount({ schema: limit, computed: { total: (v) => v.qty * v.price }, submit })
  expect(box.hidden).toBe(true)
  expect(await f.submit()).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  expect(box.textContent).toBe('Over your limit of 100')
  expect(box.hidden).toBe(false)
  expect(box.getAttribute('role')).toBe('alert')
  expect(document.activeElement).toBe(box)
  expect(formBox.hidden).toBe(true)
  expect(f.error('total' as never)) // a computed path isn't one of the state's: f.errors lists it too
  expect(f.errors.map((e) => e.path)).toEqual(['total'])
  expect(f.error('total' as never)).toBe('Over your limit of 100')
  values.set({ qty: 2, price: 50 })
  expect(await f.submit()).toBe(true)
  expect(box.hidden).toBe(true)
  expect(submit).toHaveBeenCalledWith({ qty: 2, price: 50, total: 100 }, { qty: 2, price: 50, total: 100, checked: true })
})

test('without a schema, submit gets the computed value too; it is read only: dirty and changed ignore it', async () => {
  const submit = vi.fn()
  const { f, values } = mount({ computed: { 'summary.total': (v) => v.qty * v.price }, submit })
  expect(await f.submit()).toBe(true)
  expect(submit).toHaveBeenCalledWith({ qty: 3, price: 50, summary: { total: 150 } }, { qty: 3, price: 50, summary: { total: 150 } })
  expect(values.get()).toEqual({ qty: 3, price: 50 }) // the state is not written
  expect(f.dirty).toBe(false)
  expect(f.changed('summary.total' as never)).toBe(false)
})

test('a server error on the computed path lands on its message element', async () => {
  const { f, box } = mount({ computed: { total: (v) => v.qty * v.price }, submit: () => ({ errors: { total: 'Prices changed: check the total' } }) })
  expect(await f.submit()).toBe(false)
  expect(box.textContent).toBe('Prices changed: check the total')
})
