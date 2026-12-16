// @vitest-environment happy-dom
// #1612: events() and ndjson() read a streamed response as it arrives (async iterables); upload() is request() with
// upload progress (XMLHttpRequest, as fetch can't report it).
import { afterEach, expect, expectTypeOf, test, vi } from 'vitest'
import { events, ndjson, upload, type ServerSentEvent } from '../../src/fetch/index.ts'

afterEach(() => vi.unstubAllGlobals())

/** A body that arrives in these chunks; `cancelled` once the reader gives up. */
function chunked(chunks: string[]) {
  const state = { cancelled: false }
  const enc = new TextEncoder()
  let i = 0
  const body = new ReadableStream<Uint8Array>({
    pull(c) { if (i < chunks.length) c.enqueue(enc.encode(chunks[i++])); else c.close() },
    cancel() { state.cancelled = true },
  })
  return { body, state }
}
const all = async <T>(it: AsyncIterable<T>) => { const out: T[] = []; for await (const x of it) out.push(x); return out }

test('events(): SSE frames as they arrive, split anywhere, with event, id and multi-line data; comments skipped', async () => {
  const { body } = chunked([': ping\n\nevent: tick\nid: 1\ndata: {"n"', ':1}\n\ndata: a\r\ndata: b\r', '\n\r\ndata:no space\n\n', 'data: last'])
  const out = await all(events(body))
  expect(out).toEqual([
    { event: 'tick', id: '1', data: '{"n":1}' },
    { event: 'message', id: '1', data: 'a\nb' },
    { event: 'message', id: '1', data: 'no space' },
  ]) // an unfinished frame at the end is dropped, as EventSource does
  expectTypeOf(out[0]!).toEqualTypeOf<ServerSentEvent>()
})

test('events(url): requests it, throwing on a non-2xx answer; breaking out cancels the body', async () => {
  const { body, state } = chunked(['data: 1\n\n', 'data: 2\n\n', 'data: 3\n\n'])
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, { headers: { 'content-type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', fetch)
  for await (const e of events('/api/feed', { method: 'POST', body: { topic: 'x' } })) if (e.data === '1') break
  expect(state.cancelled).toBe(true)
  expect(fetch.mock.calls[0]![1]).toMatchObject({ method: 'POST', body: '{"topic":"x"}' })
  vi.stubGlobal('fetch', async () => new Response('nope', { status: 401 }))
  await expect(all(events('/api/feed'))).rejects.toMatchObject({ status: 401, data: 'nope' })
})

test('ndjson(): one JSON value per line, split anywhere; blank lines and CRLF are fine; a bad line throws naming it', async () => {
  expect(await all(ndjson(chunked(['{"a":1}\r\n{"a"', ':2}\n\n', '{"a":3}']).body))).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }])
  const typed = ndjson<{ a: number }>(chunked([]).body)
  expectTypeOf(typed).toEqualTypeOf<AsyncIterable<{ a: number }>>()
  await expect(all(ndjson(chunked(['{"a":1}\n', 'oops\n']).body))).rejects.toThrow(/ndjson: line 2/)
})

// A stand-in XMLHttpRequest: sends `answer` after reporting progress in two steps.
function fakeXhr(answer: { status: number; type?: string; body?: string }) {
  const sent: { method?: string; url?: string; headers: Record<string, string>; body?: unknown; aborted: boolean } = { headers: {}, aborted: false }
  class X {
    upload = new EventTarget()
    status = 0
    statusText = ''
    response: unknown = null
    responseType = ''
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    onabort: (() => void) | null = null
    open(method: string, url: string) { sent.method = method; sent.url = url }
    setRequestHeader(k: string, v: string) { sent.headers[k.toLowerCase()] = v }
    getAllResponseHeaders() { return answer.type ? `content-type: ${answer.type}\r\nx-id: 7\r\n` : '' }
    abort() { sent.aborted = true; queueMicrotask(() => this.onabort?.()) }
    send(body: unknown) {
      sent.body = body
      queueMicrotask(() => {
        if (sent.aborted) return
        for (const loaded of [5, 10]) this.upload.dispatchEvent(Object.assign(new Event('progress'), { loaded, total: 10, lengthComputable: true }))
        this.status = answer.status
        this.response = new Blob([answer.body ?? ''])
        this.onload?.()
      })
    }
  }
  vi.stubGlobal('XMLHttpRequest', X)
  return sent
}

test('upload(): reports upload progress, sends headers and a JSON body, reads the answer as request() does', async () => {
  const sent = fakeXhr({ status: 201, type: 'application/json', body: '{"key":"k1"}' })
  const seen: number[][] = []
  const out = await upload('/api/files', { method: 'PUT', body: { a: 1 }, headers: { 'x-t': '1' }, onProgress: ({ loaded, total }) => seen.push([loaded, total]) })
  expect(out).toEqual({ key: 'k1' })
  expect(seen).toEqual([[5, 10], [10, 10]])
  expect(sent).toMatchObject({ method: 'PUT', url: '/api/files', body: '{"a":1}', headers: { 'content-type': 'application/json', 'x-t': '1' } })
})

test('upload(): a non-2xx answer throws with status and data; an aborted signal aborts the request', async () => {
  fakeXhr({ status: 413, type: 'application/problem+json', body: '{"title":"Payload too large"}' })
  await expect(upload('/api/files', { method: 'POST', body: new Blob(['x']) })).rejects.toMatchObject({ status: 413, data: { title: 'Payload too large' } })
  const sent = fakeXhr({ status: 200 })
  const ctl = new AbortController()
  const done = upload('/api/files', { method: 'POST', body: 'x', signal: ctl.signal })
  ctl.abort()
  await expect(done).rejects.toMatchObject({ name: 'AbortError' })
  expect(sent.aborted).toBe(true)
})

test('events(): a frame ended by a lone CR is yielded at once, without waiting for more; a CRLF split across chunks is one line break', async () => {
  // An open stream: the first chunk ends the frame with \r\r and nothing more comes until the reader asks twice.
  const enc = new TextEncoder()
  let push!: (s: string) => void
  const body = new ReadableStream<Uint8Array>({ start(c) { push = (s) => c.enqueue(enc.encode(s)) } })
  push('data: 1\r\r')
  const it = events(body)[Symbol.asyncIterator]()
  expect((await it.next()).value).toMatchObject({ data: '1' })
  push('data: 2\r')
  push('\n\r\n')
  expect((await it.next()).value).toMatchObject({ data: '2' })
  await it.return?.()
})

test('upload(): options XMLHttpRequest cannot honour are refused before anything is sent', async () => {
  const sent = fakeXhr({ status: 200, type: 'text/plain' })
  for (const options of [{ redirect: 'error' }, { redirect: 'manual' }, { credentials: 'omit' }, { mode: 'same-origin' }] as const)
    await expect(upload('https://elsewhere.example/up', { method: 'PUT', body: 'x', ...options })).rejects.toThrow(/upload\(\)/)
  expect(sent.method).toBeUndefined()
  // The defaults, and the options it can honour, are fine.
  await expect(upload('https://elsewhere.example/up', { method: 'PUT', body: 'x', redirect: 'follow', credentials: 'include' })).resolves.toBe('')
})
