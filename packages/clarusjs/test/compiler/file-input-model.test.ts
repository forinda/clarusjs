// #1932: [(value)] on a file input compiled and wrote the browser's fake path ("C:\fakepath\a.png") to state: a located
// compile error now, saying what to write instead.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

test('#1932: [(value)] on <input type="file"> is a located error', () => {
  const src = '<script>let f = state(\'\')</script>\n<form>\n  <input type="file" [(value)]="f">\n</form>\n'
  expect(() => compile(src, { file: 'up.tscl', target: 'client' })).toThrow(/^up\.tscl:3:22 \[\(value\)\] on <input type="file">: .*\(change\)/)
  // [(checked)] and other types still bind
  expect(() => compile(src.replace('type="file"', 'type="text"'), { file: 'up.tscl', target: 'client' })).not.toThrow()
})

test('#1932 review: TYPE="file" and type="f&#105;le" are file fields too', () => {
  for (const t of ['TYPE="file"', 'type="f&#105;le"', 'type=" FILE "']) {
    expect(() => compile(`<script>let f = state('')</script>\n<input ${t} [(value)]="f">\n`, { file: 'up.tscl', target: 'client' })).toThrow(/a file field can't be bound two ways/)
  }
})
