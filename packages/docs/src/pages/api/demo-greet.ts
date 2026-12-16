// The API routes guide's example (#1631): a defineHandler() endpoint the guide's island calls with api(). POST { name }
// answers { greeting }; a missing or empty name gets a 400 with problem details before the handler runs, and any other
// method a 405 with Allow: POST.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'

// A Standard Schema written by hand, as the site uses no schema library; the guide shows the same with Zod.
const body: StandardSchemaV1<{ name: string }> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const name = (value as { name?: unknown } | undefined)?.name
      if (typeof name !== 'string' || !name.trim()) return { issues: [{ message: 'Enter a name.', path: ['name'] }] }
      if (name.length > 40) return { issues: [{ message: 'Use 40 characters or fewer.', path: ['name'] }] }
      return { value: { name: name.trim() } }
    },
  },
}

export const POST = defineHandler({ body }, ({ body }) => ({ greeting: `Hello, ${body.name}!` }))
