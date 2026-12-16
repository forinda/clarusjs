// The Streaming guide's reader demo: NDJSON, one row a little after another, read in the browser with ndjson(). It
// stops writing when the reader goes away (Stop, or leaving the page).
// It lives in src/endpoints, a folder of endpoints the plugin mounts at /api (api.dirs, see the Routing guide).
import type { RequestHandler } from 'clarusjs/server'

const NAMES = ['Ada', 'Grace', 'Alan', 'Edsger', 'Barbara']

export const GET: RequestHandler = () => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder()
      const next = (i: number) => {
        if (i === NAMES.length) return controller.close()
        controller.enqueue(enc.encode(JSON.stringify({ id: i + 1, name: NAMES[i] }) + '\n'))
        timer = setTimeout(() => next(i + 1), 300)
      }
      next(0)
    },
    cancel: () => clearTimeout(timer),
  })
  return new Response(body, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } })
}
