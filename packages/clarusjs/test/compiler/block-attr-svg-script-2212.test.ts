// #2212: a block keyword written as an attribute (<p @transition="fade">, as other frameworks spell it) is a located
// error, not HTML written as is. #2221: a <script> inside an <svg> is SVG content (SVG 2 §15.2), written where it stands.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

const server = (source: string) => compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' })

test.each(['@transition="fade"', '@if="open"', '@for="x of xs"', '@transition'])('<p %s> is an error', (attr) => {
  const source = `<script>\n  let open = state(true)\n</script>\n<div>@if (open) {<p ${attr}>hi</p>}</div>\n`
  let error: unknown
  try { server(source) } catch (e) { error = e }
  expect(error).toBeInstanceOf(ClarusError)
  expect((error as ClarusError).code).toBe('CL0001')
  const name = attr.split('=')[0]!
  expect((error as ClarusError).message).toContain(`x.tscl:4:21 ${name} is a block, not an attribute: `)
})

test('the @transition message shows the block form', () => {
  let message = ''
  try { server('<div><p @transition="fade">hi</p></div>\n') } catch (e) { message = (e as Error).message }
  expect(message).toContain("@transition ('fade') { @if (…) { … } }")
})

test('a <script> in an <svg> is written where it stands', () => {
  const { code } = server('<svg viewBox="0 0 1 1"><script href="/x.js"></script><script>let a = 1 < 2</script></svg>\n')
  expect(code).toContain('<script href=\\"/x.js\\"></script>')
  expect(code).toContain('let a = 1 < 2')
})
