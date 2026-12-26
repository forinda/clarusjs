// The persist() demo's store (guide/stores, #836 P4): kept in a cookie, so the server page /demos/persist renders it.
import { state } from 'clarusjs/runtime'
import { persist } from 'clarusjs/persist'

export const kept = persist(state(0), 'docs-persist-demo', { storage: 'cookie', maxAge: 3600 })
