// Runs per request, after ./+guard.ts: a guarded client route's data is the visitor's.
import type { LoadContext } from 'clarusjs/server'

export function load({ locals }: LoadContext) {
  return { name: locals.user!.name }
}
