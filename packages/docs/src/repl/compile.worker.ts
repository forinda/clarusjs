// The playground's compiler, off the page's main thread (#230): typing stays smooth however big the component. Gets a
// source, answers with the compiled modules (as shown in the Server/Client tabs) and the same prepared for the preview.
import { ClarusError, compile, lint } from 'clarusjs/compiler'
import { prepare } from './prepare.ts'
import { format } from './format.ts'
import { gzipSize, whereLines, type Where } from './where.ts'

/** A warning in the source, as `clarusjs check` reports it: the compiler's, or a lint rule's (`rule`). */
export type Note = { line: number; column: number; message: string; severity: 'warning' | 'error'; rule?: string }

/** What the page asks: compile `source` (the run's number `id`), or format it (#1386). */
export type CompileRequest = { id: number; source: string; format?: true | 'css' }
/** The answer: the outputs, or a located error. */
export type CompileReply =
  | { id: number; server: string; client: string | null; preparedServer: string; preparedClient: string | null; css: string; where: Record<number, Where>; gzip: number; notes: Note[] }
  | { id: number; error: string }
  | { id: number; formatted: string }
  | { id: number; formatError: string }

addEventListener('message', async (event: MessageEvent<CompileRequest>) => {
  const { id, source } = event.data
  if (event.data.format) {
    format(source, event.data.format === 'css').then(
      (formatted) => postMessage({ id, formatted } satisfies CompileReply),
      (err) => postMessage({ id, formatError: err instanceof Error ? err.message : String(err) } satisfies CompileReply),
    )
    return
  }
  let reply: CompileReply
  try {
    // The playground's App is the page (pages may have several top-level elements)
    const s = compile(source, { file: 'src/pages/App.tscl', target: 'server', clientUrl: '/app.js' })
    const server = s.code
    const c = compile(source, { file: 'src/pages/App.tscl', target: 'client' })
    // The compiler's warnings (each target may give the same one: kept once), then the lint rules' findings.
    const seen = new Set<string>()
    const notes: Note[] = [...s.warnings, ...c.warnings].flatMap((w) => {
      const message = w.message.slice(w.message.indexOf(' ') + 1)
      const key = `${w.line}:${w.column} ${message}`
      if (seen.has(key)) return []
      seen.add(key)
      return [{ line: w.line, column: w.column, message, severity: 'warning' as const }]
    })
    try {
      for (const m of lint(source, 'src/pages/App.tscl')) notes.push({ line: m.line, column: m.column, message: m.message, severity: m.severity, rule: m.rule })
    } catch {} // lint throws only for code that doesn't compile, which the compile above already reported
    const client = c.stateful ? c.code : null
    // Where each line runs (#1388), and the browser code's gzipped size: 0 when it has none.
    const where = whereLines(source, client !== null)
    const gzip = client ? await gzipSize(client) : 0
    reply = { id, server, client, preparedServer: prepare(server), preparedClient: client && prepare(client), css: c.css ?? '', where, gzip, notes }
  } catch (err) {
    // A compile error, shown where it is, as line:col.
    const error = err instanceof ClarusError ? `${err.line}:${err.column} ${err.message.slice(err.message.indexOf(' ') + 1)}` : err instanceof Error ? err.message : String(err)
    reply = { id, error }
  }
  postMessage(reply)
})
