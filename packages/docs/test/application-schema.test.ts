// The multistep guide's application demo: its schema (written by hand, as a Standard Schema; Zod, Valibot or ArkType
// would say the same in a few lines) holds the rules the UI also enforces, so a post that skips the browser meets them.
import { expect, test } from 'vitest'
import { applicationSchema, emptyApplication, newAddress, type Application } from '../src/application.ts'

const valid = (): Application => ({
  applicant: { name: 'Ada Lovelace', email: 'ada@example.com' },
  addresses: [{ ...newAddress(1, true), street: '12 St James Square', city: 'London', postcode: 'SW1Y 4LB' }],
})
async function issues(value: Application) {
  const result = await applicationSchema['~standard'].validate(value)
  return (result.issues ?? []).map((i) => [(i.path ?? []).map((p) => (typeof p === 'object' ? p.key : p)).join('.'), i.message])
}

test('a complete application has no issues; an empty one has one per missing field, by its path', async () => {
  expect(await issues(valid())).toEqual([])
  expect(await issues(emptyApplication())).toEqual([
    ['applicant.name', 'Enter your full name.'],
    ['applicant.email', 'Enter your email.'],
    ['addresses.0.street', 'Enter the street.'],
    ['addresses.0.city', 'Enter the city.'],
    ['addresses.0.postcode', 'Enter the postcode.'],
  ])
})

test('the values\' own rules: a name of two letters or more, an email, a postcode of 3 to 10 letters, digits or spaces', async () => {
  const v = valid()
  v.applicant = { name: 'A', email: 'ada' }
  v.addresses[0]!.postcode = '!!'
  expect(await issues(v)).toEqual([
    ['applicant.name', 'Enter your full name.'],
    ['applicant.email', 'Enter a valid email.'],
    ['addresses.0.postcode', 'Use 3 to 10 letters, digits or spaces.'],
  ])
})

test('the rules a post could skip the UI for: one to five addresses, exactly one default (on addresses: no single field holds it)', async () => {
  const none = valid()
  none.addresses = []
  expect(await issues(none)).toEqual([['addresses', 'Add an address.']])
  const six = valid()
  six.addresses = Array.from({ length: 6 }, (_, i) => ({ ...valid().addresses[0]!, id: i + 1, main: i === 0 }))
  expect(await issues(six)).toEqual([['addresses', 'Up to 5 addresses.']])
  const two = valid()
  two.addresses = [two.addresses[0]!, { ...two.addresses[0]!, id: 2 }]
  expect(await issues(two)).toEqual([['addresses', 'Pick one default address.']])
})
