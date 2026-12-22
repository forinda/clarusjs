import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

// #1656: a typed endpoint for the runner: its body schema prefills the form, a bad body answers 400 with issues.
export const POST = defineHandler(
  { body: z.object({ name: z.string().min(1), qty: z.number().int().min(1).default(2), due: z.coerce.date().optional() }) },
  ({ body }) => Response.json({ created: body.name, qty: body.qty }, { status: 201 }),
)

// #1726: a second method in the same file (its own row in the devtools); no schemas, so no schemas object (#1725)
export const GET = defineHandler(() => ({ items: [] as string[] }))
