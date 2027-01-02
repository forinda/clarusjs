// #1611: server-sent events from an endpoint. The framing, the headers that keep proxies and compression from holding
// events back, keep-alive comments, and a signal that aborts when the reader goes away (the Node adapter cancels the
// body when the client closes; Workers do the same).

/**
 * One server-sent event. `data` is sent as is when it's a string, otherwise as JSON (`undefined` as empty data).
 * `retry` is left out unless it's a finite number.
 * @stability stable
 * @see https://clarusjs.com/reference/server#eventstream
 */
export type ServerEvent = { data: unknown; event?: string; id?: string; retry?: number }

/**
 * What an event stream's source gets: `send()` writes one event; `signal` aborts when the reader goes away.
 * @stability stable
 * @see https://clarusjs.com/reference/server#eventstream
 */
export type EventStream = { send(event: ServerEvent): void; signal: AbortSignal }

const encoder = new TextEncoder()
// A line break in a field would start another field (an injected `id:` or `data:`): removed.
const field = (value: string) => value.replace(/[\r\n]/g, '')

function frame({ data, event, id, retry }: ServerEvent): string {
  let out = ''
  if (event !== undefined) out += `event: ${field(event)}\n`
  if (id !== undefined) out += `id: ${field(id)}\n`
  // #1926: a retry that isn't a finite number (NaN, Infinity) is left out; data JSON can't hold (undefined) is empty
  if (Number.isFinite(retry)) out += `retry: ${Math.max(0, Math.floor(retry!))}\n`
  const text = typeof data === 'string' ? data : JSON.stringify(data) ?? ''
  for (const line of String(text).split(/\r\n|\r|\n/)) out += `data: ${line}\n`
  return out + '\n'
}

/**
 * A `Response` of server-sent events, for an endpoint to return. `source` sends events until it returns (the
 * stream ends) or throws (the stream fails, reported as an endpoint's failed response is). It stops when the
 * reader goes away: `signal` aborts, and `send()` does nothing after that. A comment goes every `keepAlive` ms
 * (default 15 s) while nothing is sent, so proxies don't close a quiet connection.
 *
 * @example
 * ```ts
 * export const GET: RequestHandler = () => eventStream(async ({ send, signal }) => {
 *   for (let n = 1; n <= 5 && !signal.aborted; n++) {
 *     send({ event: 'tick', id: String(n), data: { n } })
 *     await new Promise((next) => setTimeout(next, 1000))
 *   }
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#eventstream
 */
export function eventStream(source: (stream: EventStream) => void | Promise<void>, options: { keepAlive?: number; headers?: Headers | Record<string, string> | [string, string][] } = {}): Response {
  // Built first: bad headers throw here, before a source runs or a timer starts. A keepAlive that's no interval (0,
  // negative, NaN, Infinity: setInterval runs each of them every millisecond) too (#2007)
  const every = options.keepAlive ?? 15_000
  if (!(every > 0 && every < 2 ** 31)) throw new Error(`eventStream: keepAlive ${every} isn't an interval: a number of milliseconds above 0`)
  const headers = new Headers(options.headers)
  headers.set('content-type', 'text/event-stream; charset=utf-8')
  // no-transform: compression (vite preview's, a CDN's) would hold events back to fill its blocks.
  headers.set('cache-control', 'no-cache, no-transform')
  headers.set('x-accel-buffering', 'no')
  const gone = new AbortController()
  let timer: ReturnType<typeof setInterval> | undefined
  let open = true
  let quiet = true // nothing sent since the last keep-alive tick
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => { if (open && !gone.signal.aborted) controller.enqueue(encoder.encode(text)) }
      // ponytail: send() doesn't wait for the reader; a source faster than a slow reader grows the queue. Add an
      // awaitable send() (resolving once controller.desiredSize > 0) when a source needs backpressure.
      const send = (event: ServerEvent) => { if (!open || gone.signal.aborted) return; quiet = false; write(frame(event)) }
      const end = (failed: boolean, err?: unknown) => {
        if (!open) return
        open = false
        clearInterval(timer)
        if (gone.signal.aborted) return
        if (failed) controller.error(err)
        else controller.close()
      }
      // A comment first (#872): servers hold the headers until the body's first bytes, so a quiet source would leave
      // the client waiting for the response itself.
      write(':\n\n')
      timer = setInterval(() => { if (quiet) write(': ping\n\n'); quiet = true }, every)
      ;(async () => source({ send, signal: gone.signal }))().then(() => end(false), (err) => end(true, err))
    },
    cancel() {
      open = false
      clearInterval(timer)
      gone.abort()
    },
  })
  return new Response(body, { headers })
}
