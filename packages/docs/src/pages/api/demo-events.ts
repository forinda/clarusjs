// The Streaming guide's demo (#1617): server-sent events with eventStream(). Five ticks, a little apart, then `done`
// (so the browser's EventSource closes instead of reconnecting). It stops early when the reader goes away.
import { eventStream, type RequestHandler } from 'clarusjs/server'

export const GET: RequestHandler = () =>
  eventStream(async ({ send, signal }) => {
    for (let n = 1; n <= 5 && !signal.aborted; n++) {
      send({ event: 'tick', id: String(n), data: { n, at: new Date().toISOString() } })
      await new Promise((next) => setTimeout(next, 400))
    }
    send({ event: 'done', data: '' })
  })
