// The Auth and cookies guide's session store (#1547): who is signed in, for every island on the page. undefined: not
// known yet; null: signed out. Fed by /api/demo-session, refreshed when the tab comes back, and kept in step across
// tabs with a BroadcastChannel. A browser check is for the page's looks only: the endpoints check the cookie.
import { browser, state } from 'clarusjs/runtime'

export type User = { name: string }

export const session = state<User | null | undefined>(undefined)
/** The last check failed (offline, a server error): the session is still unknown, not signed out. */
export const unchecked = state(false)

const channel = browser && 'BroadcastChannel' in globalThis ? new BroadcastChannel('session') : undefined
// Bumped by every change: a check that answers after a newer one (another tab signed out meanwhile) is dropped.
let revision = 0

/** Sets who is signed in here and in the visitor's other tabs. */
export function setSession(user: User | null): void {
  revision++
  session.set(user)
  channel?.postMessage(user)
}

/** Asks the server who is signed in (on load, when the tab comes back, after a 401). */
export async function refresh(): Promise<void> {
  const asked = ++revision
  try {
    const response = await fetch('/api/demo-session')
    if (!response.ok) throw new Error(`${response.status}`)
    const { user } = (await response.json()) as { user: User | null }
    // Only the latest change counts: an older check answering late changes nothing.
    if (asked !== revision) return
    session.set(user)
    unchecked.set(false)
  } catch {
    if (asked === revision) unchecked.set(true)
  }
}

if (browser) {
  channel?.addEventListener('message', (event) => {
    revision++
    session.set(event.data as User | null)
  })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
  refresh()
}
