// Fetching recipes (upload): a file read as it arrives (`files`, #1610), answered with its name, size and type. Nothing
// is stored: the bytes are counted and dropped, so memory stays flat whatever the size. Slowed a little, so Cancel has
// time to work.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'

const MAX = 1024 * 1024
type Uploaded = { name: string; size: number; type: string }

// The body once the file's handler has run: `file` is what it returned. (Any Standard Schema works here: Zod, Valibot…)
const body: StandardSchemaV1<unknown, { file: Uploaded }> = {
  '~standard': {
    version: 1,
    vendor: 'docs',
    validate: (v) => {
      const file = (v as { file?: Uploaded } | undefined)?.file
      return file ? { value: { file } } : { issues: [{ message: 'Choose a file.', path: ['file'] }] }
    },
  },
}

export const POST = defineHandler({
  body,
  bodyLimit: MAX + 64 * 1024,
  files: {
    async file({ filename, type, stream }) {
      let size = 0
      for await (const chunk of stream) {
        size += chunk.length
        if (size > MAX) return Response.json({ error: 'Files up to 1 MB.' }, { status: 413 }) // the rest is never read
      }
      return { name: filename, size, type: type || 'unknown' }
    },
  },
}, async ({ body }) => {
  await new Promise((done) => setTimeout(done, 800))
  return body.file
})
