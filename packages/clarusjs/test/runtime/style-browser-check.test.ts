// #1889: a browser build checks style values as the server does, so a [style.x] in an @if branch or @for row the
// island renders in the browser can't add declarations (an overlay, a tracking url()) from data.
import { resolve } from 'node:path'
import { build } from 'vite'
import { expect, test } from 'vitest'
import { importCode } from '../helpers.ts'

test('styleValue() and attrValue() in a browser build refuse what the server refuses', async () => {
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  let out
  try {
    // As a browser build has it: import.meta.env.SSR replaced with false
    out = await build({ configFile: false, logLevel: 'silent', mode: 'production', build: { write: false, minify: false, lib: { entry: resolve(import.meta.dirname, '../../src/runtime/attrs.ts'), formats: ['es'] } } })
  } finally {
    process.env.NODE_ENV = env
  }
  const code = (out as { output: { type: string; code?: string }[] }[])[0]!.output.find((o) => o.type === 'chunk')!.code!
  expect(code).not.toContain('import.meta.env')
  const { styleValue, attrValue } = await importCode(code, 'attrs-browser')
  const injected = 'red; position: fixed; inset: 0; background-image: url(//evil.example/x)'
  expect(styleValue([{ color: injected }])).toBe('')
  expect(styleValue({ color: 'red', width: '1px' })).toBe('color: red; width: 1px;')
  expect(attrValue('style', 'color: red } body { display: none')).toBe(null)
  expect(attrValue('style', 'background: url(javascript:alert(1))')).toBe(null)
  expect(attrValue('style', 'color: red; width: 1px')).toBe('color: red; width: 1px')
}, 30_000)
