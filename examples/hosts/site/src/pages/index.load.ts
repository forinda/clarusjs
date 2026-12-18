import { app } from 'clarusjs/server'
import type { LoadContext } from 'clarusjs/server'

export const load = ({ locals }: LoadContext) => ({ greeting: app.greeting, visitor: locals.visitor })
