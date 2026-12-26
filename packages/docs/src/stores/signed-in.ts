// The page data demo's sent store (guide/stores, #836 P2): its key sends the value the server set to the browser.
import { state } from 'clarusjs/runtime'

export const signedIn = state<string | null>(null, { key: 'docs-signed-in' })
