// The Uploads guide's demo (#1615): a file sent as a form, checked by a schema, answered with what the server would
// store it under. Its own body limit (2 MB) is above the site's (1 MB). Nothing is kept.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'

const MAX = 2 * 1024 * 1024
const TYPES = ['image/png', 'image/jpeg', 'text/plain', 'application/pdf']

// A Standard Schema written by hand, as the site uses no schema library: Zod, Valibot or ArkType work the same.
const body: StandardSchemaV1<{ file: File }> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const file = (value as { file?: unknown } | null)?.file
      if (!(file instanceof File)) return { issues: [{ message: 'Choose a file.', path: ['file'] }] }
      if (!TYPES.includes(file.type)) return { issues: [{ message: 'PNG, JPEG, PDF or text files only.', path: ['file'] }] }
      if (file.size > MAX) return { issues: [{ message: 'Files up to 2 MB.', path: ['file'] }] }
      return { value: { file } }
    },
  },
}

export const POST = defineHandler({ body, bodyLimit: MAX + 64 * 1024 }, ({ body }) => {
  // The server names it: never the visitor's file name as a path or key.
  const key = `uploads/${crypto.randomUUID()}${extension(body.file.type)}`
  return { key, name: body.file.name, size: body.file.size, type: body.file.type }
})

const extension = (type: string) => ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'text/plain': '.txt', 'application/pdf': '.pdf' })[type] ?? ''
