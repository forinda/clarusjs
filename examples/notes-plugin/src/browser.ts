// Browser values: app.notes from clarusjs/runtime, a client for the app's POST /api/notes endpoint.
import type { BrowserMakers } from 'clarusjs/runtime'
import type { Note } from './store.ts'

export default {
  notes: () => ({
    async add(text: string): Promise<Note> {
      const response = await fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
      if (!response.ok) throw new Error(`notes: ${response.status}`)
      return response.json() as Promise<Note>
    },
  }),
} satisfies BrowserMakers

// Its type in every app that uses the plugin (.clarusjs/plugins.d.ts imports this module).
declare module 'clarusjs/runtime' {
  interface App { notes: { add(text: string): Promise<Note> } }
}
