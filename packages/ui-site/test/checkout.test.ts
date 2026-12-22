// The checkout block's rules: totals in whole cents, and what an order needs before placeOrder is called.
import { expect, test, vi } from 'vitest'
import {
  formatCard,
  formatCvc,
  formatExpiry,
  formatMoney,
  orderSchema,
  placeOrder,
  quantityOf,
  sampleCart,
  stepOf,
  steps,
  totals,
  validateOrder,
  validateStep,
  type Order,
} from '../src/registry/blocks/checkout/data.ts'

test('totals: subtotal, shipping, tax rounded to the cent, total; all whole cents', () => {
  expect(totals(sampleCart, 500, 0.08)).toEqual({ subtotal: 12800, shipping: 500, tax: 1024, total: 14324 })
  expect(totals([{ id: 'a', name: 'A', unitCents: 10, quantity: 3 }], 0, 0.075)).toEqual({
    subtotal: 30,
    shipping: 0,
    tax: 2,
    total: 32,
  })
})

test('totals: an empty cart costs nothing, shipping included', () => {
  expect(totals([], 500, 0.08)).toEqual({ subtotal: 0, shipping: 0, tax: 0, total: 0 })
})

test('quantityOf: a whole number from 0 to 99; anything else counts as 0', () => {
  expect([
    quantityOf(2),
    quantityOf('3'),
    quantityOf(2.7),
    quantityOf(-1),
    quantityOf(Number.NaN),
    quantityOf(''),
    quantityOf('x'),
    quantityOf(1000),
  ]).toEqual([2, 3, 2, 0, 0, 0, 0, 99])
  expect(totals([{ id: 'a', name: 'A', unitCents: 100, quantity: -4 }], 500, 0.08).total).toBe(0)
})

test('formatMoney: cents in the currency', () => {
  expect(formatMoney(14324, 'USD')).toBe('$143.24')
  expect(formatMoney(0, 'USD')).toBe('$0.00')
})

const good: Order = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phone: '+44 20 7946 0958',
  address: '12 St James Sq',
  apartment: '',
  city: 'London',
  region: 'Greater London',
  postal: 'SW1Y 4JH',
  country: 'GB',
  cardName: 'Ada Lovelace',
  card: '4242 4242 4242 4242',
  expiry: '12/30',
  cvc: '123',
}
const now = new Date(2026, 10, 25)

test('validateOrder: a complete order passes', () => {
  expect(validateOrder(good, now)).toEqual({})
})

test('validateOrder: each field says what it needs', () => {
  const empty = Object.fromEntries(Object.keys(good).map((k) => [k, ''])) as Order
  const optional = ['apartment']
  expect(Object.keys(validateOrder(empty, now)).sort()).toEqual(
    Object.keys(good)
      .filter((k) => !optional.includes(k))
      .sort(),
  )
  expect(validateOrder({ ...good, phone: '12 34' }, now).phone).toBe(
    'Enter a phone number, with its country code if abroad.',
  )
  expect(validateOrder({ ...good, phone: '(020) 7946-0958' }, now).phone).toBeUndefined()
  expect(validateOrder({ ...good, apartment: 'Flat 3' }, now)).toEqual({})
  expect(validateOrder({ ...good, card: '4242 4242 4242 4241' }, now).card).toBe('Check the card number.') // Luhn
  expect(validateOrder({ ...good, card: '4242' }, now).card).toBe('Check the card number.')
  expect(validateOrder({ ...good, expiry: '10/26' }, now).expiry).toBe('This card has expired.')
  expect(validateOrder({ ...good, expiry: '11/26' }, now).expiry).toBeUndefined() // valid through the end of its month
  expect(validateOrder({ ...good, expiry: '13/30' }, now).expiry).toBe('Use MM/YY.')
  expect(validateOrder({ ...good, cvc: '12' }, now).cvc).toBe('Use the 3 or 4 digits on the card.')
})

test('placeOrder (the stub to replace): an order id, a declined card on its field, or a failed call; a signal cancels it', async () => {
  expect(await placeOrder({ ...good, lines: sampleCart })).toEqual({ id: expect.stringMatching(/^ord_/) })
  expect(await placeOrder({ ...good, card: '4000 0000 0000 0002', lines: sampleCart })).toEqual({
    errors: { card: 'Your card was declined.' },
  })
  await expect(placeOrder({ ...good, email: 'offline@example.com', lines: sampleCart })).rejects.toThrow()
  const controller = new AbortController()
  const call = placeOrder({ ...good, lines: sampleCart }, { signal: controller.signal })
  controller.abort()
  await expect(call).rejects.toThrow()
  // A signal already aborted rejects at once, without waiting.
  const early = new AbortController()
  early.abort()
  await expect(placeOrder({ ...good, lines: sampleCart }, { signal: early.signal })).rejects.toThrow()
})

test('steps: contact, shipping, payment; each owns its fields, all of them once', () => {
  expect(steps.map((s) => s.title)).toEqual(['Contact', 'Shipping', 'Payment'])
  expect(steps.flatMap((s) => s.fields).sort()).toEqual(Object.keys(good).sort())
  expect(stepOf('card')).toBe(2)
  expect(steps.map((s) => s.fields.length).every((n) => n >= 4)).toBe(true)
  expect(stepOf('email')).toBe(0)
})

test("validateStep: only that step's fields, by its Zod schema", () => {
  const blank = Object.fromEntries(Object.keys(good).map((k) => [k, ''])) as Order
  expect(Object.keys(validateStep(0, blank, now)).sort()).toEqual(['email', 'firstName', 'lastName', 'phone'])
  expect(Object.keys(validateStep(1, blank, now)).sort()).toEqual(['address', 'city', 'country', 'postal', 'region'])
  expect(validateStep(1, { ...blank, ...good, card: '' }, now)).toEqual({})
  expect(validateStep(2, { ...good, cvc: 'x' }, now)).toEqual({ cvc: 'Use the 3 or 4 digits on the card.' })
})

test('card fields format as they are typed: the number in fours, the expiry as MM/YY, the CVC in digits', () => {
  expect(formatCard('4242424242424242')).toBe('4242 4242 4242 4242')
  expect(formatCard('4242 42a4-2')).toBe('4242 4242')
  expect(formatCard('1'.repeat(25))).toBe('1111 1111 1111 1111 111') // 19 digits at most
  expect(formatExpiry('1')).toBe('1')
  expect(formatExpiry('12')).toBe('12/') // the slash comes as the month is done
  expect(formatExpiry('12/', true)).toBe('12') // but not while deleting it
  expect(formatExpiry('1230')).toBe('12/30')
  expect(formatExpiry('12/305')).toBe('12/30')
  expect(formatExpiry('4')).toBe('04/') // no month starts with 4: it's April
  expect(formatCvc('12a34 5')).toBe('1234')
})

test('orderSchema() reads the clock each time it validates: a card that expires while the page is open is refused (#1774 review)', async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 31) })
  try {
    const schema = orderSchema()
    const order = { firstName: 'Ada', lastName: 'L', email: 'a@b.co', phone: '020 7946 0958', address: '1 St', apartment: '', city: 'C', region: 'R', postal: '1', country: 'US', cardName: 'Ada', card: '4242 4242 4242 4242', expiry: '12/26', cvc: '123' }
    expect(await schema['~standard'].validate(order)).not.toHaveProperty('issues')
    vi.setSystemTime(new Date(2027, 0, 2))
    const later = (await schema['~standard'].validate(order)) as { issues?: { message: string }[] }
    expect(later.issues?.map((i) => i.message)).toEqual(['This card has expired.'])
  } finally {
    vi.useRealTimers()
  }
})
