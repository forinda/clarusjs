// @vitest-environment happy-dom
// #1055: happy-dom (the unit tests' DOM) removes an element replaced with itself; a browser leaves it in place (a no-op).
// No runtime path does `el.replaceWith(el)` (fragments.ts, router.ts and hot.ts replace with another node); see the
// note in vitest.config.ts. This pins the difference: when it fails, happy-dom is fixed, so drop the note and this test.
import { expect, test } from 'vitest'

test('#1055: happy-dom removes an element replaced with itself (browsers keep it)', () => {
  document.body.innerHTML = '<p id="a">a</p>'
  const p = document.getElementById('a')!
  p.replaceWith(p)
  expect(p.isConnected).toBe(false) // a browser: true
})
