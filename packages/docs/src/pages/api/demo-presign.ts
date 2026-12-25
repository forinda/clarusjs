// The Storage guide's demo (#1616): signs a short-lived upload URL for a simulated bucket (/api/demo-bucket), as an
// S3 or R2 presigner would. The browser then sends the file straight there; this endpoint never sees it.
import { defineHandler, type StandardSchemaV1 } from 'clarusjs/server'
import { sign } from './demo-bucket/sign.ts'

const body: StandardSchemaV1<{ type: string; size: number }> = {
  '~standard': {
    version: 1,
    vendor: 'clarusjs-docs',
    validate(value) {
      const v = value as { type?: unknown; size?: unknown } | null
      if (typeof v?.type !== 'string' || !Number.isSafeInteger(v.size) || (v.size as number) < 0) return { issues: [{ message: 'Expected { type, size }', path: [] }] }
      if ((v.size as number) > 256 * 1024) return { issues: [{ message: 'Files up to 256 KB in this demo.', path: ['size'] }] }
      return { value: { type: v.type, size: v.size as number } }
    },
  },
}

export const POST = defineHandler({ body }, async ({ body }) => {
  const key = crypto.randomUUID()
  const expires = Date.now() + 60_000
  const sig = await sign('PUT', key, body.type, body.size, expires)
  return { key, url: `/api/demo-bucket/${key}?expires=${expires}&type=${encodeURIComponent(body.type)}&size=${body.size}&sig=${sig}` }
})
