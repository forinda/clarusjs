// Server values: app.notes, one store for the process, its size from NOTES_LIMIT (parsed by src/env.ts: a number).
import type { ServerMakers } from 'clarusjs/server'
import { store } from './store.ts'

export default {
  notes: ({ env }) => store(env.NOTES_LIMIT as number),
} satisfies ServerMakers

// Its type in every app that uses the plugin: clarusjs writes .clarusjs/plugins.d.ts, importing this module.
declare module 'clarusjs/server' {
  interface App { notes: import('./store.ts').Store }
}
