// #2225: escape() (a server {{ }} hole) refuses a Promise, which showed as {} (its JSON): an async h() from
// clarusjs/views in a hole, not awaited, gave {} in the HTML.
import { expect, test } from 'vitest'
import { escape } from '../../src/runtime/html.ts'

test('a thenable is an error that says to await it', () => {
  expect(() => escape(Promise.resolve('x'))).toThrow('{{ }} got a Promise, which would show as {}: await it first (in load(), or with @await)')
  expect(() => escape({ then() {} })).toThrow('got a Promise')
  expect(escape({ then: 1 })).toBe('{\n  &quot;then&quot;: 1\n}')
})
