// The sign-up demo's server side (#1754): the form posts to its own page. A body that fails the schema renders the page
// again at 400 with what was sent and each error by its path; "taken@example.com" fails a check only the server makes.
import { defineHandler, fail, redirect, type LoadContext } from 'clarusjs/server'
import { signupSchema, type Signup } from '~/signup-post.ts'

export const POST = defineHandler({ body: signupSchema }, ({ body }) => {
  if (body.email === 'taken@example.com') return fail(409, { values: body, errors: { email: 'That email already has an account.' } })
  return redirect(`/demos/signup?done=${encodeURIComponent(body.address.city)}`, 303)
})

export function load({ posted, url }: LoadContext) {
  return { posted: posted as { values: Partial<Signup>; errors: Record<string, string> } | undefined, done: url.searchParams.get('done')?.slice(0, 40) ?? '' }
}
