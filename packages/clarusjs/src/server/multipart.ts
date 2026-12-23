// A multipart/form-data body read as it arrives (#1610): defineHandler()'s `onFile` gets each file as a stream, so a
// large upload is never held in memory. Text fields are collected (the body limit bounds them, as it bounds the files).
// ponytail: only what browsers send (form-data parts, quoted or bare name/filename); no filename*= (RFC 5987) or nested
// multipart/mixed. Add them if a client needs them.

/** A part of a multipart body: a text field, or a file to read from `stream` (skipped when it isn't read). @internal */
export type Part =
  | { name: string; value: string; filename?: undefined }
  | { name: string; filename: string; type: string; stream: ReadableStream<Uint8Array> }

/** The error for a body that isn't valid multipart (no boundary, cut short, headers too long). @internal */
export const MALFORMED = Symbol.for('clarusjs.multipart')
const bad = () => Object.assign(new Error('[clarusjs] malformed multipart body'), { [MALFORMED]: true })
const enc = new TextEncoder()
const HEAD_END = enc.encode('\r\n\r\n')
const MAX_HEAD = 16 * 1024

function find(buf: Uint8Array, needle: Uint8Array): number {
  for (let i = buf.indexOf(needle[0]!); i !== -1 && i <= buf.length - needle.length; i = buf.indexOf(needle[0]!, i + 1)) {
    let j = 1
    while (j < needle.length && buf[i + j] === needle[j]) j++
    if (j === needle.length) return i
  }
  return -1
}
const param = (header: string, key: string) => {
  const m = new RegExp(`;\\s*${key}=(?:"((?:[^"\\\\]|\\\\.)*)"|([^;\\s]*))`, 'i').exec(header)
  return m ? (m[1]?.replace(/\\(.)/g, '$1') ?? m[2]!) : undefined
}

/** The parts of a multipart body with this boundary, in order. An unread file is skipped when the next part is asked for. @internal */
export async function* parts(body: ReadableStream<Uint8Array>, boundary: string): AsyncGenerator<Part> {
  const reader = body.getReader()
  const delim = enc.encode(`\r\n--${boundary}`)
  let buf: Uint8Array = enc.encode('\r\n') // the first boundary has no CRLF before it: this makes it a delimiter like the rest
  const more = async () => {
    const { done, value } = await reader.read()
    if (done) throw bad()
    if (!buf.length) { buf = value; return }
    const joined = new Uint8Array(buf.length + value.length)
    joined.set(buf)
    joined.set(value, buf.length)
    buf = joined
  }
  // The next bytes of the current part, or null at its end (the buffer then starts at the delimiter).
  let ended = true
  const next = async (): Promise<Uint8Array | null> => {
    for (;;) {
      if (ended) return null
      const i = find(buf, delim)
      if (i >= 0) {
        const out = buf.subarray(0, i)
        buf = buf.subarray(i)
        ended = true
        return out.length ? out : null
      }
      const keep = delim.length - 1
      if (buf.length > keep) {
        const out = buf.subarray(0, buf.length - keep)
        buf = buf.subarray(buf.length - keep)
        return out
      }
      await more()
    }
  }
  let done = false
  try {
    // Up to the first delimiter (a preamble is ignored)
    for (let i; (i = find(buf, delim)) < 0;) { buf = buf.subarray(Math.max(0, buf.length - delim.length + 1)); await more() }
    buf = buf.subarray(find(buf, delim))
    for (;;) {
      while (buf.length < delim.length + 2) await more()
      const after = buf.subarray(delim.length, delim.length + 2)
      if (after[0] === 45 && after[1] === 45) { done = true; return } // --: the closing delimiter
      if (after[0] !== 13 || after[1] !== 10) throw bad()
      buf = buf.subarray(delim.length + 2)
      let end
      while ((end = find(buf, HEAD_END)) < 0) { if (buf.length > MAX_HEAD) throw bad(); await more() }
      const head = new TextDecoder().decode(buf.subarray(0, end))
      buf = buf.subarray(end + 4)
      const disposition = /^content-disposition:(.*)$/im.exec(head)?.[1] ?? ''
      const name = param(disposition, 'name') ?? ''
      const filename = param(disposition, 'filename')
      ended = false
      if (filename === undefined) {
        const chunks: Uint8Array[] = []
        for (let c; (c = await next());) chunks.push(c)
        yield { name, value: new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer()) }
      } else {
        const type = /^content-type:\s*(.*?)\s*$/im.exec(head)?.[1] || 'application/octet-stream'
        const stream = new ReadableStream<Uint8Array>({ async pull(c) { const x = await next(); if (x) c.enqueue(x); else c.close() } }, { highWaterMark: 0 })
        yield { name, filename, type, stream }
        while (await next()); // what onFile left unread
      }
    }
  } finally {
    if (!done) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
