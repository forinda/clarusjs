// #1587 review: a client route's shell is told by its route table, a <script id="cl-routes">, not by the text
// cl-routes anywhere in the page (a static page's data-id="cl-routes" is no shell).
import { expect, test } from 'vitest'
import { isClientShell } from '../src/vite/manifest.ts'

test('a shell has the route table script; a page mentioning cl-routes elsewhere is not one', () => {
  expect(isClientShell('<head><script type="application/json" id="cl-routes" data-title="%s">[]</script></head>')).toBe(true)
  expect(isClientShell('<body><div data-id="cl-routes"></div><p>id="cl-routes"</p></body>')).toBe(false)
})
