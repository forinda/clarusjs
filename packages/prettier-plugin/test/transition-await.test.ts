// #2067: found by the second audit sweep (#2071).
import { format } from 'prettier'
import { expect, test } from 'vitest'
import * as plugin from '../src/index.ts'

const fmt = (text: string, options = {}) => format(text, { parser: 'tscl', plugins: [plugin], ...options })

test('#2067 transition: @transition around an @await formats like one around an @if', async () => {
  const src = '<div>@transition (fade) {@await (p) {<p>loading</p>} @then (v) {<p>{{ v }}</p>}}</div>\n'
  await expect(fmt(src)).resolves.toBe('<div>\n  @transition (fade) {\n    @await (p) {\n      <p>loading</p>\n    } @then (v) {\n      <p>{{ v }}</p>\n    }\n  }\n</div>\n')
})

test('#2067 review: an inline @transition that mustn\'t be laid out is kept as written (no whitespace added)', async () => {
  const src = '<script>\n  const p = Promise.resolve("ok")\n</script>\n<span>before@transition { @await (p) {loading} @then (v) {{{ v }}} }after</span>\n'
  // (the script gains its ; as usual; the template line is kept)
  expect(await fmt(src)).toContain('<span>before@transition { @await (p) {loading} @then (v) {{{ v }}} }after</span>\n')
})
