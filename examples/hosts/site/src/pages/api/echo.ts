// POST /api/echo: the body back, after a wait (so concurrent requests overlap), with this request's visitor and the
// plugin's greeting. A body over 1,000 bytes answers 413 as problem details.
import { app, defineHandler } from 'clarusjs/server'

// Any body, unchecked: a Standard Schema in five lines (Zod, Valibot or ArkType in a real app)
const any = { '~standard': { version: 1 as const, vendor: 'example', validate: (value: unknown) => ({ value }) } }

export const POST = defineHandler({ body: any, bodyLimit: 1000 }, async ({ body, locals }) => {
  await new Promise((done) => setTimeout(done, 20))
  return { body, visitor: locals.visitor, greeting: app.greeting }
})
