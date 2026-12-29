// #1611: eventStream() answers server-sent events: the headers, the framing, keep-alive comments, and a signal that
// aborts when the reader goes away.
import { expect, test, vi } from 'vitest'
import { eventStream } from '../../src/server/handler.ts'

// Every stream opens with a comment (#872); the tests read what follows it.
const text = (r: Response) => r.text().then((t) => (expect(t.startsWith(':\n\n')).toBe(true), t.slice(3)))

test('the headers: an event stream nobody caches, compresses or buffers', () => {
  const r = eventStream(() => {})
  expect(r.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
  expect(r.headers.get('cache-control')).toBe('no-cache, no-transform')
  expect(r.headers.get('x-accel-buffering')).toBe('no')
})

test('send() frames each event: data as text or JSON, a line per data line, event, id and retry', async () => {
  const r = eventStream(({ send }) => {
    send({ data: 'hi' })
    send({ event: 'tick', id: '7', data: { n: 1 } })
    send({ data: 'two\nlines', retry: 5000 })
  })
  expect(await text(r)).toBe('data: hi\n\nevent: tick\nid: 7\ndata: {"n":1}\n\nretry: 5000\ndata: two\ndata: lines\n\n')
})

test('a line break in event or id can\'t start another field', async () => {
  const r = eventStream(({ send }) => send({ event: 'a\nid: x', id: 'b\r\nevent: y', data: 'd' }))
  expect(await text(r)).toBe('event: aid: x\nid: bevent: y\ndata: d\n\n')
})

test('the stream ends when the source returns, and send() after that is ignored', async () => {
  let later: ((e: { data: string }) => void) | undefined
  const r = eventStream(async ({ send }) => { send({ data: 'a' }); later = send })
  expect(await text(r)).toBe('data: a\n\n')
  expect(() => later!({ data: 'b' })).not.toThrow()
})

test('cancelling the body aborts the signal', async () => {
  let signal: AbortSignal | undefined
  const r = eventStream(async (s) => { signal = s.signal; s.send({ data: 'a' }); await new Promise(() => {}) })
  const reader = r.body!.getReader()
  await reader.read()
  await reader.cancel()
  expect(signal!.aborted).toBe(true)
})

test('a source that throws errors the stream', async () => {
  const r = eventStream(async ({ send }) => { send({ data: 'a' }); throw new Error('boom') })
  await expect(text(r)).rejects.toThrow('boom')
})

test('keep-alive comments while the source is quiet', async () => {
  vi.useFakeTimers()
  try {
    let done!: () => void
    const r = eventStream(() => new Promise<void>((resolve) => { done = resolve }), { keepAlive: 1000 })
    const reader = r.body!.getReader()
    await reader.read() // the opening comment (#872)
    await vi.advanceTimersByTimeAsync(1000)
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(': ping\n\n')
    done()
  } finally {
    vi.useRealTimers()
  }
})

test('HEAD runs GET\'s handler without a body: the stream it made is cancelled, so its source stops', async () => {
  const { createHandler } = await import('../../src/server/handler.ts')
  let signal: AbortSignal | undefined
  const GET = () => eventStream(async (s) => { signal = s.signal; await new Promise(() => {}) })
  const app = createHandler({}, { endpoints: { '/src/pages/api/events.ts': async () => ({ GET }) } } as never)
  const r = await app.fetch(new Request('https://x.test/api/events', { method: 'HEAD' }))
  expect(r.body).toBeNull()
  await vi.waitFor(() => expect(signal?.aborted).toBe(true))
})

test('#1605 review: send() after the stream stops does nothing, even with data JSON can\'t write', async () => {
  let later: ((e: { data: unknown }) => void) | undefined
  const r = eventStream(({ send }) => { later = send })
  await text(r)
  expect(() => later!({ data: 1n })).not.toThrow()
})

test('#1605 review: a source that throws undefined fails the stream, not ends it', async () => {
  const r = eventStream(async () => { throw undefined })
  const reader = r.body!.getReader()
  // The opening comment (#872) may be read before the failure lands; the failure follows either way
  await expect(reader.read().then(() => reader.read())).rejects.toBeUndefined()
})

test('#1605 review: bad headers throw before the stream starts: the source never runs', () => {
  let ran = false
  expect(() => eventStream(() => { ran = true }, { headers: [['bad name', 'x']] })).toThrow()
  expect(ran).toBe(false)
})

// #872 (1): a server holds the headers until the body's first bytes, so a source that sends nothing for a while left
// the client waiting for the response itself. A comment line goes first, at once.
test('#872: the first bytes are a comment, sent before the source sends anything', async () => {
  const res = eventStream(() => new Promise(() => {}))
  const reader = res.body!.getReader()
  const first = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r('timeout'), 100))])
  expect(first).not.toBe('timeout')
  expect(new TextDecoder().decode((first as ReadableStreamReadResult<Uint8Array>).value)).toBe(':\n\n')
  await reader.cancel()
})

test('#1926: a retry that is not a finite number is left out; undefined data is an empty data line', async () => {
  const r = eventStream(({ send }) => {
    send({ data: 'a', retry: NaN })
    send({ data: 'b', retry: Infinity })
    send({ data: undefined })
  })
  expect(await text(r)).toBe('data: a\n\ndata: b\n\ndata: \n\n')
})
