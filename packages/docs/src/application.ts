// The multistep guide's application demo (apply-form): the values' type, their rules (a Standard Schema), and the
// step 1 check that asks the (pretend) server. form() takes the values and the schema, so they live together here,
// imported by the component that calls form() and, in an app, by the endpoint the form posts to.
import type { StandardSchema } from 'clarusjs/forms'

export type Applicant = { name: string; email: string }
/** One of the applicant's addresses; `main` marks the default (exactly one is). */
export type Address = { id: number; street: string; city: string; postcode: string; main: boolean }
export type Application = { applicant: Applicant; addresses: Address[] }

/** At least one address, at most this many. */
export const MAX_ADDRESSES = 5

export const newAddress = (id: number, main = false): Address => ({ id, street: '', city: '', postcode: '', main })

type Issue = { message: string; path: (string | number)[] }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const POSTCODE = /^[A-Za-z0-9 ]{3,10}$/

/**
 * The application's rules, written by hand so the site needs no schema library: in Zod, roughly
 * z.object({ applicant: z.object({ name: z.string().min(2), email: z.email() }), addresses: z.array(…).min(1).max(5) })
 * with a refine for the default. Issue paths are the fields' paths (addresses.1.city): each message lands on its field,
 * inside the step component that shows it. The list's own rules are on `addresses`, which no single field holds.
 */
export const applicationSchema: StandardSchema<Application> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const v = value as Application
      const issues: Issue[] = []
      const need = (ok: boolean, message: string, ...path: (string | number)[]) => { if (!ok) issues.push({ message, path }) }
      need(v.applicant.name.trim().length >= 2, 'Enter your full name.', 'applicant', 'name')
      if (!v.applicant.email) need(false, 'Enter your email.', 'applicant', 'email')
      else need(EMAIL.test(v.applicant.email), 'Enter a valid email.', 'applicant', 'email')
      v.addresses.forEach((a, i) => {
        need(!!a.street.trim(), 'Enter the street.', 'addresses', i, 'street')
        need(!!a.city.trim(), 'Enter the city.', 'addresses', i, 'city')
        if (!a.postcode.trim()) need(false, 'Enter the postcode.', 'addresses', i, 'postcode')
        else need(POSTCODE.test(a.postcode), 'Use 3 to 10 letters, digits or spaces.', 'addresses', i, 'postcode')
      })
      if (!v.addresses.length) need(false, 'Add an address.', 'addresses')
      else if (v.addresses.length > MAX_ADDRESSES) need(false, `Up to ${MAX_ADDRESSES} addresses.`, 'addresses')
      else need(v.addresses.filter((a) => a.main).length === 1, 'Pick one default address.', 'addresses')
      return issues.length ? { issues } : { value: v }
    },
  },
}

export const emptyApplication = (): Application => ({
  applicant: { name: '', email: '' },
  addresses: [newAddress(1, true)],
})

/**
 * The pretend server's check for step 1, run on Next (form()'s steps option): one email has applied already. It
 * stops when the visitor moves on (signal), as a fetch given the signal would.
 */
export async function checkApplicant(values: Application, { signal }: { signal: AbortSignal }): Promise<Record<string, string> | undefined> {
  await new Promise((done, fail) => {
    const timer = setTimeout(done, 300)
    signal.addEventListener('abort', () => { clearTimeout(timer); fail(signal.reason) })
  })
  return values.applicant.email === 'taken@example.com' ? { 'applicant.email': 'An application with this email is already in.' } : undefined
}
