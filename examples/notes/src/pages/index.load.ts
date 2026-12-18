// Every value here comes from the plugin: the store (app.notes), this visitor's view (useLocals().notes) and the
// limit, parsed by its env contract.
import { app } from 'clarusjs/server'
import type { LoadContext } from 'clarusjs/server'
import { env } from '../env.ts'

export const load = ({ locals }: LoadContext) => ({
  notes: app.notes.list().map((n) => `${n.by}: ${n.text}`),
  visitor: locals.notes.visitor,
  mine: locals.notes.mine().length,
  limit: env.server.NOTES_LIMIT,
})
