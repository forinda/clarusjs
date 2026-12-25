import { defineHandler } from 'clarusjs/server'
import { z } from 'zod'

// The runner's form body: a handler with files (the runner offers a file picker per field), a text field beside them,
// and a small limit, so a larger file answers 413.
export const POST = defineHandler(
  {
    body: z.object({ title: z.string().min(1), note: z.string().min(1).optional(), doc: z.object({ filename: z.string(), size: z.number() }) }),
    bodyLimit: 4096,
    files: {
      async doc({ filename, stream }) {
        let size = 0
        for await (const chunk of stream) size += chunk.length
        return { filename, size }
      },
    },
  },
  ({ body }) => ({ title: body.title, note: body.note ?? null, doc: body.doc }),
)
