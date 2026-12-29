// The dev request trace (#1655): what the dev server's handler does with each request's steps (createHandler's
// `trace`). Only the dev server entry imports it (vite/server-entry.ts), so no build carries it.
import type { TraceStep } from './handler.ts'

/** A request's dev trace: its steps in the order they finished, and the one that answered. @internal */
export type TraceRecord = { method: string; path: string; status: number; ms: number; steps: TraceStep[]; answeredBy?: TraceStep }

/** createHandler's `trace`: names who answered and each step's time on the response, and hands the record on. @internal */
export const tracer = (send: (record: TraceRecord) => void) => (request: Request, response: Response, steps: TraceStep[], ms: number): Response => {
  // Nothing answered with a Response: the (last) render's page did
  const by = steps.findLast((s) => s.answered) ?? steps.findLast((s) => s.step === 'render')
  if (by) by.answered = true
  const out = new Response(response.body, response)
  // File names with what a header can't hold (café, 😀: beyond ASCII) %-escaped, and % itself, so decodeURI reads them
  // back; the rest ([id], spaces) as it is (#2010)
  if (steps.length) out.headers.set('server-timing', steps.map((s) => `${s.step};dur=${s.ms};desc=${JSON.stringify(headerSafe(s.file))}`).join(', '))
  if (by) out.headers.set('x-clarusjs-answered-by', `${by.step} ${headerSafe(by.file)}`)
  const url = new URL(request.url)
  // The query's names, not its values (#1996): every client of the dev server is sent the trace, and a value may be a
  // reset token or an OAuth code
  const query = url.search.replace(/=[^&]*/g, '=…')
  send({ method: request.method, path: url.pathname + query, status: response.status, ms, steps, answeredBy: by })
  return out
}

const headerSafe = (s: string) => s.replace(/[^\x20-\x7e]+|%/gu, encodeURIComponent)
