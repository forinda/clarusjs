// #923·4: a personal page in the offline demo's scope. It reads a cookie, so clarusjs sends it private, no-store, and
// the demo's worker never keeps it: signed out and offline, it isn't there to show someone else's name.
import type { LoadContext } from 'clarusjs/server'

export function load({ cookies }: LoadContext) {
  return { name: cookies.get('offline-demo-name')?.slice(0, 60) ?? '' }
}
