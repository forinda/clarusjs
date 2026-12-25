// #1812: the Files in a bucket guide (/guide/bucket-files) shows test/storage/s3-files.ts as it is; `pnpm typecheck`
// type-checks it (test/storage/tsconfig.json). Against a real store only on request, outside CI: set S3_TEST_ENDPOINT
// (and S3_TEST_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) to an S3-compatible store such as MinIO.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const guide = readFileSync(resolve(import.meta.dirname, '../../src/pages/guide/bucket-files.md'), 'utf8')

test('the guide shows the module as it is', () => {
  const file = readFileSync(resolve(import.meta.dirname, 's3-files.ts'), 'utf8').trimEnd()
  expect(guide).toContain('```ts\n' + file + '\n```')
})

test('the storage guide links to it', () => {
  expect(readFileSync(resolve(import.meta.dirname, '../../src/pages/guide/storage.md'), 'utf8')).toContain('](/guide/bucket-files')
})

test('maxBytes: put stops reading past it, and signUpload refuses a size over it or not a size, before any request', async () => {
  const { s3Files } = await import('./s3-files.ts')
  const files = s3Files({ bucket: 'none', endpoint: 'http://127.0.0.1:9', maxBytes: 4 }) // nothing listens on port 9
  let pulled = 0
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => { pulled++; c.enqueue(new Uint8Array(3)) } })
  await expect(files.put('a.txt', endless)).rejects.toThrow('a.txt is larger than 4 bytes')
  expect(pulled).toBeLessThan(5) // stopped at the second chunk, not read to the end
  await expect(files.put('a.txt', 'hello')).rejects.toThrow('larger than 4 bytes')
  for (const size of [5, -1, 1.5, Number.NaN]) await expect(files.signUpload('a.pdf', size)).rejects.toThrow('Invalid size')
})

const endpoint = process.env.S3_TEST_ENDPOINT
test.skipIf(!endpoint)('against a store: put, get, ranges, stat, list in pages, respond, delete; missing is null', async () => {
  const { s3Files } = await import('./s3-files.ts')
  const files = s3Files({ bucket: process.env.S3_TEST_BUCKET ?? 'test', endpoint })
  const prefix = `clarusjs-test-${crypto.randomUUID()}/`
  await files.put(`${prefix}a.txt`, 'hello world')
  await files.put(`${prefix}b.txt`, new Blob(['two']))
  expect(new TextDecoder().decode((await files.get(`${prefix}a.txt`))!)).toBe('hello world')
  expect(await new Response(await files.getStream(`${prefix}a.txt`, { start: 6, end: 10 })).text()).toBe('world')
  expect(await files.stat(`${prefix}a.txt`)).toMatchObject({ size: 11, contentType: 'text/plain; charset=utf-8' })
  expect(await files.get(`${prefix}missing.txt`)).toBeNull()
  expect(await files.stat(`${prefix}missing.txt`)).toBeNull()
  const first = await files.list({ prefix, limit: 1 })
  expect(first.files.map((f) => f.key)).toEqual([`${prefix}a.txt`])
  expect((await files.list({ prefix, cursor: first.cursor })).files.map((f) => f.key)).toEqual([`${prefix}b.txt`])
  const answer = await files.respond(`${prefix}a.txt`, new Request('http://x/'))
  expect(answer.status).toBe(302)
  expect(await (await fetch(answer.headers.get('location')!)).text()).toBe('hello world')
  expect((await files.respond(`${prefix}missing.txt`, new Request('http://x/'))).status).toBe(404)
  await files.delete(`${prefix}a.txt`)
  await files.delete(`${prefix}b.txt`)
  expect(await files.exists(`${prefix}a.txt`)).toBe(false)
}, 60_000)
