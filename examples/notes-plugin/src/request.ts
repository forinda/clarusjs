// Request values: useLocals().notes, this visitor's view of the store (the visitor cookie, else 'guest').
import type { RequestMakers } from 'clarusjs/server'

export default {
  notes: ({ cookies, app }) => {
    const visitor = cookies.get('visitor') ?? 'guest'
    return { visitor, mine: () => app.notes.list().filter((n) => n.by === visitor) }
  },
} satisfies RequestMakers

// Its type in every app that uses the plugin (.clarusjs/plugins.d.ts imports this module).
declare module 'clarusjs/server' {
  interface Locals { notes: { visitor: string; mine(): import('./store.ts').Note[] } }
}
