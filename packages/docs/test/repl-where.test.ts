// #1388: where each line runs: the server only, the server and the browser, or updated in the browser.
import { expect, test } from 'vitest'
import { gzipSize, whereLines } from '../src/repl/where.ts'

const source = `<script>
  let count = state(0)
</script>

<div>
  <h1>Static</h1>
  <button type="button" (click)="count++">{{ count }}</button>
  @if (count > 2) {
    <p>Many</p>
  }
</div>
`

test('an island: its script runs in both places, the lines with bindings update in the browser, the rest is HTML', () => {
  const where = whereLines(source, true)
  expect(where[1]).toBe('both') // <script>
  expect(where[2]).toBe('both')
  expect(where[4]).toBeUndefined() // blank
  expect(where[5]).toBe('server') // <div>
  expect(where[6]).toBe('server') // static h1
  expect(where[7]).toBe('live') // (click) and {{ count }}
  expect(where[8]).toBe('live') // @if
  expect(where[9]).toBe('server') // inside it, plain HTML
})

test('no state: everything is rendered on the server, and no line runs in the browser', () => {
  const plain = `<div>\n  <p>{{ 'Hi' }}</p>\n</div>\n`
  expect(Object.values(whereLines(plain, false))).toEqual(['server', 'server', 'server'])
})

test('a <script server> runs on the server only, even in an island', () => {
  const where = whereLines(`<script server>\n  const now = 1\n</script>\n<script>\n  let n = state(now)\n</script>\n<p (click)="n++">{{ n }}</p>\n`, true)
  expect([where[1], where[2], where[4], where[5], where[7]]).toEqual(['server', 'server', 'both', 'both', 'live'])
})

test('a source that does not parse has no tints', () => {
  expect(whereLines('<div>{{ </div>', true)).toEqual({})
})

test('gzipSize measures gzip bytes', async () => {
  const size = await gzipSize('a'.repeat(10_000))
  expect(size).toBeGreaterThan(10)
  expect(size).toBeLessThan(200)
})
