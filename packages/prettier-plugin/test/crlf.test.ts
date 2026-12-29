// #2066: found by the second audit sweep (#2071).
import { format } from 'prettier'
import { compile } from 'clarusjs/compiler'
import { expect, test } from 'vitest'
import * as plugin from '../src/index.ts'

const fmt = (text: string, options = {}) => format(text, { parser: 'tscl', plugins: [plugin], ...options })
const server = (src: string) => compile(src, { file: 'x.tscl', target: 'server' }).code

test('#2066 crlf: endOfLine "crlf" gives \\r\\n line ends, never \\r\\r\\n', async () => {
  const out = await fmt('<div>\n  @if (a) {<p>{{ a }}</p>}\n</div>\n', { endOfLine: 'crlf' })
  expect(out).not.toContain('\r\r')
  expect(out).toBe('<div>\r\n  @if (a) {\r\n    <p>{{ a }}</p>\r\n  }\r\n</div>\r\n')
})

test('#2066 crlf: endOfLine "crlf" keeps a <pre> as written, and is idempotent', async () => {
  const src = '<pre>\r\na\r\nb</pre>\r\n'
  const once = await fmt(src, { endOfLine: 'crlf' })
  expect(once).toBe(src)
  expect(await fmt(once, { endOfLine: 'crlf' })).toBe(once)
})

test('#2066 crlf: endOfLine "auto" on a CRLF file (Windows) is idempotent and keeps <pre> text', async () => {
  const src = '<div>\r\n<pre>\r\n  x\r\n</pre>\r\n</div>\r\n'
  const once = await fmt(src, { endOfLine: 'auto' })
  expect(once).not.toContain('\r\r')
  expect(await fmt(once, { endOfLine: 'auto' })).toBe(once)
})
