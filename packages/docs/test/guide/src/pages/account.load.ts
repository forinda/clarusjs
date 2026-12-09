// A server route: it reads the visitor's cookie on each request.
import { redirect, type LoadContext } from 'clarusjs/server'

export function load({ cookies }: LoadContext) {
  const name = cookies.get('user')
  if (!name) return redirect('/login')
  return { name }
}
