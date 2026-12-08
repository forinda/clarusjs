// The multistep demo whose steps are components (apply-form): one object, a part per step.
export type Applicant = { name: string; email: string }
/** One of the applicant's addresses; `main` marks the default (exactly one is). */
export type Address = { id: number; street: string; city: string; postcode: string; main: boolean }
export type Application = { applicant: Applicant; addresses: Address[] }

/** At least one address, at most this many. */
export const MAX_ADDRESSES = 5

export const newAddress = (id: number, main = false): Address => ({ id, street: '', city: '', postcode: '', main })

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
