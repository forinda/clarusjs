// A crafted .tscl must not freeze the language server: scan() runs on every keystroke and on every file at startup,
// so unclosed `{{` in attribute values and unclosed `@if (` stay linear (they used to scan to the end of the file each).
import { expect, test } from 'vitest'
import { scan } from '../src/blank.ts'
import { tokensOf } from '../src/tokens.ts'

const timed = (s: string) => { const t = performance.now(); scan(s); return performance.now() - t }

test.each([
  ['unclosed {{ in attribute values', '<a title="{{ x">\n'.repeat(20_000)],
  ['unclosed @if (', '@if (x\n'.repeat(20_000)],
  ['unclosed @transition (', '@transition (x\n'.repeat(20_000)],
  ['an unclosed { in a @context type', '@context a: {\n'.repeat(20_000)],
  ['an unclosed ( in an @input type', '@input a: (\n'.repeat(20_000)],
  ['an unclosed string in an @if condition', '@if ("x\n'.repeat(20_000)],
  ['an unclosed string in an attribute hole', '<a title="{{ \'x">\n'.repeat(20_000)],
])('%s: 20,000 lines scan in well under two seconds', (_, source) => {
  expect(timed(source)).toBeLessThan(2000) // was 4.5–6.8 s
})

test('a multi-line @if condition and an attribute hole still close where they end', () => {
  const s = '@if (a &&\n  b) {\n<p title="{{ t }}">x</p>\n}\n'
  const { blank } = scan(s)
  expect(blank.some(([a, b]) => s.slice(a, b).includes('a &&\n  b'))).toBe(true)
  expect(blank.some(([a, b]) => s.slice(a, b) === '{{ t }}')).toBe(true)
})

// #1590 review: the semantic tokens recover after an unclosed {{ (#880). Many of them must not each rescan the rest
// of the file (8,000 took about 10 s).
test.each([
  ['unclosed {{ in content', '{{ x\n'.repeat(8_000)],
  ['unclosed {{ opening a string', '{{ "x\n'.repeat(8_000)],
  ['unclosed {{ with a brace', '{{ {\n'.repeat(8_000)],
])('tokensOf, %s: 8,000 lines in well under a second', (_, source) => {
  const t = performance.now()
  tokensOf(source, new Set())
  expect(performance.now() - t).toBeLessThan(1000)
})
