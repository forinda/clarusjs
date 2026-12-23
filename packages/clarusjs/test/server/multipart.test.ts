// #1610: defineHandler({ onFile }) reads a multipart body as it arrives: each file part goes to onFile() as a stream,
// what it returns takes the file's place in the body, and the text fields are checked by the schema as before.
import { expect, test } from 'vitest'
import v8 from 'node:v8'
import vm from 'node:vm'
import { z } from 'zod'
import { createHandler, defineHandler } from '../../src/server/handler.ts'
import { parts } from '../../src/server/multipart.ts'

const B = 'XyZ'
const enc = new TextEncoder()
const multipart = (...fields: ([string, string] | [string, string, string, string | Uint8Array])[]) => {
  const out: (string | Uint8Array)[] = []
  for (const f of fields) {
    out.push(`--${B}\r\n`)
    if (f.length === 2) out.push(`Content-Disposition: form-data; name="${f[0]}"\r\n\r\n${f[1]}\r\n`)
    else out.push(`Content-Disposition: form-data; name="${f[0]}"; filename="${f[1]}"\r\nContent-Type: ${f[2]}\r\n\r\n`, f[3], '\r\n')
  }
  out.push(`--${B}--\r\n`)
  return out.map((x) => (typeof x === 'string' ? enc.encode(x) : x))
}
// A body sent in chunks of `size` bytes: boundaries fall across chunks.
const stream = (chunks: Uint8Array[], size: number) => {
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of chunks) { all.set(c, at); at += c.length }
  let i = 0
  return new ReadableStream<Uint8Array>({ pull(c) { if (i >= all.length) c.close(); else { c.enqueue(all.slice(i, i + size)); i += size } } })
}
const text = async (s: ReadableStream<Uint8Array>) => new TextDecoder().decode(await new Response(s).arrayBuffer())

test('parts(): fields and files, in order, whatever the chunk size', async () => {
  const body = multipart(['title', 'Talk'], ['video', 'my talk.mp4', 'video/mp4', 'line1\r\n--Xy not it\r\nend'], ['tag', 'x'], ['tag', 'y'])
  for (const size of [1, 3, 7, 64, 10_000]) {
    const seen: unknown[] = []
    for await (const p of parts(stream(body, size), B)) seen.push(p.filename === undefined ? [p.name, p.value] : [p.name, p.filename, p.type, await text(p.stream)])
    expect(seen, `chunks of ${size}`).toEqual([['title', 'Talk'], ['video', 'my talk.mp4', 'video/mp4', 'line1\r\n--Xy not it\r\nend'], ['tag', 'x'], ['tag', 'y']])
  }
})

test('parts(): a part not read is skipped; a body without its closing boundary fails', async () => {
  const body = multipart(['f', 'a.bin', 'application/octet-stream', 'skip me'], ['after', 'ok'])
  const names: string[] = []
  for await (const p of parts(stream(body, 5), B)) names.push(p.name)
  expect(names).toEqual(['f', 'after'])
  const cut = enc.encode(`--${B}\r\nContent-Disposition: form-data; name="a"\r\n\r\nno end`)
  await expect((async () => { for await (const p of parts(stream([cut], 4), B)) void p })()).rejects.toThrow(/multipart/)
})

const handlerWith = (onFile: Parameters<typeof defineHandler>[0] extends infer S ? S extends { onFile?: infer F } ? F : never : never, bodyLimit?: number) => createHandler({}, {
  endpoints: {
    '/src/pages/api/up.ts': async () => ({
      POST: defineHandler({
        body: z.object({ title: z.string().min(1), video: z.object({ bytes: z.number(), name: z.string() }).optional() }),
        onFile, bodyLimit,
      }, ({ body }) => body),
    }),
  },
})
const post = (h: ReturnType<typeof createHandler>, chunks: Uint8Array[]) => h.fetch(new Request('http://x/api/up', {
  method: 'POST', body: stream(chunks, 1024), headers: { 'content-type': `multipart/form-data; boundary=${B}`, origin: 'http://x' }, duplex: 'half',
} as RequestInit))

test('onFile gets each file as a stream; what it returns is the field\'s value, checked by the schema', async () => {
  const h = handlerWith(async (part) => {
    let bytes = 0
    for await (const c of part.stream) bytes += c.length
    return { bytes, name: `${part.field}:${part.filename}:${part.type}` }
  })
  const res = await post(h, multipart(['title', 'Talk'], ['video', 'talk.mp4', 'video/mp4', new Uint8Array(5000)]))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ title: 'Talk', video: { bytes: 5000, name: 'video:talk.mp4:video/mp4' } })
  const bad = await post(h, multipart(['title', ''], ['video', 'talk.mp4', 'video/mp4', 'x']))
  expect(bad.status).toBe(400)
})

test('a Response from onFile answers, and the rest of the body is never read', async () => {
  let pulled = 0
  const h = handlerWith((part) => part.type.startsWith('video/') ? undefined : new Response('Upload a video', { status: 415 }))
  const chunks = multipart(['title', 'T'], ['video', 'x.txt', 'text/plain', new Uint8Array(200_000)])
  const all = stream(chunks, 1024)
  const counted = all.pipeThrough(new TransformStream({ transform(c, ctl) { pulled += c.length; ctl.enqueue(c) } }))
  const res = await h.fetch(new Request('http://x/api/up', { method: 'POST', body: counted, headers: { 'content-type': `multipart/form-data; boundary=${B}`, origin: 'http://x' }, duplex: 'half' } as RequestInit))
  expect(res.status).toBe(415)
  expect(pulled).toBeLessThan(100_000)
})

test('an empty file input (no file chosen) is left out; the body limit still counts every byte', async () => {
  let called = false
  const h = handlerWith(() => { called = true }, 2000)
  const res = await post(h, multipart(['title', 'T'], ['video', '', 'application/octet-stream', '']))
  expect(await res.json()).toEqual({ title: 'T' })
  expect(called).toBe(false)
  const big = await post(h, multipart(['title', 'T'], ['video', 'v.mp4', 'video/mp4', new Uint8Array(5000)]))
  expect(big.status).toBe(413)
})

test('a 50 MB upload streams through onFile without the body held in memory', async () => {
  const size = 50 * 1024 * 1024
  const chunk = new Uint8Array(64 * 1024).fill(7)
  const head = enc.encode(`--${B}\r\nContent-Disposition: form-data; name="title"\r\n\r\nBig\r\n--${B}\r\nContent-Disposition: form-data; name="video"; filename="big.bin"\r\nContent-Type: video/mp4\r\n\r\n`)
  const tail = enc.encode(`\r\n--${B}--\r\n`)
  // What stays held, not garbage awaiting collection: collected every 1 MB sent, then measured.
  v8.setFlagsFromString('--expose-gc')
  const gc = vm.runInNewContext('gc') as () => void
  gc()
  const before = process.memoryUsage().arrayBuffers
  let peak = 0
  let sent = -1
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent < 0) { c.enqueue(head); sent = 0 } else if (sent < size) {
        c.enqueue(chunk.slice())
        sent += chunk.length
        if (sent % (1024 * 1024) === 0) { gc(); peak = Math.max(peak, process.memoryUsage().arrayBuffers - before) }
      } else { c.enqueue(tail); c.close() }
    },
  })
  const h = handlerWith(async (part) => {
    let bytes = 0
    for await (const c of part.stream) bytes += c.length
    return { bytes, name: part.filename }
  }, size * 2)
  const res = await h.fetch(new Request('http://x/api/up', { method: 'POST', body, headers: { 'content-type': `multipart/form-data; boundary=${B}`, origin: 'http://x' }, duplex: 'half' } as RequestInit))
  expect(await res.json()).toEqual({ title: 'Big', video: { bytes: size, name: 'big.bin' } })
  expect(peak).toBeLessThan(4 * 1024 * 1024) // a few chunks in flight, never the 50 MB
}, 60_000)
