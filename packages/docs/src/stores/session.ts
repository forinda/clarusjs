// The Auth and cookies guide's session store (#1547): who is signed in, for every island on the page. undefined: not
// known yet; null: signed out. Fed by /api/demo-session, refreshed when the tab comes back, and kept in step across
// tabs with a BroadcastChannel. A browser check is for the page's looks only: the endpoints check the cookie.
import { browser, state } from 'clarusjs/runtime'

export type User = { name: string }

export const session = state<User | null | undefined>(undefined)

const channel = browser && 'BroadcastChannel' in globalThis ? new BroadcastChannel('session') : undefined

/** Sets who is signed in here and in the visitor's other tabs. */
export function setSession(user: User | null): void {
  session.set(user)
  channel?.postMessage(user)
}

/** Asks the server who is signed in (on load, when the tab comes back, after a 401). */
export async function refresh(): Promise<void> {
  const response = await fetch('/api/demo-session')
  if (response.ok) session.set(((await response.json()) as { user: User | null }).user)
}

if (browser) {
  channel?.addEventListener('message', (event) => session.set(event.data as User | null))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
  refresh()
}
