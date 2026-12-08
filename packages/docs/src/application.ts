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
