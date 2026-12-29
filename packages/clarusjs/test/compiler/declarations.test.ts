// The component's declarations: a name declared twice (#1915) or a __cl_ name (#1916) is a located error, not invalid
// JavaScript; a def* call that isn't a top-level declaration (#1914), and a prop default that reads the script before
// it runs (#1913), too.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

const error = (source: string, target: 'server' | 'client' = 'server'): string => {
  try { compile(source, { file: 'x.tscl', target, clientUrl: '/x.js' }) } catch (e) { if (e instanceof ClarusError) return e.message; throw e }
  throw new Error('expected a compile error')
}

test('#1915: a name declared twice is an error naming both places', () => {
  expect(error('@input a: string\n@input a: number = 3\n<p>{{ a }}</p>\n')).toBe('x.tscl:2:8 "a" is declared twice: also at line 1')
  expect(error('@input a: string\n@model a: string\n<p>{{ a }}</p>\n')).toBe('x.tscl:2:8 "a" is declared twice: also at line 1')
  expect(error("@context t: string = 'x'\n@context t: string = 'y'\n<p>{{ t }}</p>\n")).toBe('x.tscl:2:10 "t" is declared twice: also at line 1')
  expect(error('@input a: string\n<script lang="ts">\n  const { a } = defProps<{ a: string }>()\n</script>\n<p>{{ a }}</p>\n')).toMatch(/"a" is declared twice: also at line 1$/)
  expect(error("@event go: string\n@event go: number\n<script>emit('go', 1)</script>\n<p>x</p>\n")).toBe('x.tscl:2:8 @event "go" is declared twice: also at line 1')
})

test('#1916: a declared name starting with __cl_ is reserved', () => {
  expect(error('@input __cl_props: string\n<p>{{ __cl_props }}</p>\n')).toBe('x.tscl:1:8 "__cl_props": names starting with __cl_ are the compiler\'s: rename it')
  expect(error('<script lang="ts">\n  const { __cl_x } = defProps<{ __cl_x?: string }>()\n</script>\n<p>{{ __cl_x }}</p>\n')).toMatch(/"__cl_x": names starting with __cl_ are the compiler's: rename it$/)
})

test('#1914: a def* call that is not a top-level declaration is an error where it is', () => {
  expect(error('<script lang="ts">\n  function f() { return defProps<{ a: string }>() }\n</script>\n<p>x</p>\n')).toBe("x.tscl:2:25 defProps() is a declaration at the top of the script: const props = defProps<T>(), or const { name } = defProps<T>()")
  expect(error('<script lang="ts">\n  defProps<{ a: string }>()\n</script>\n<p>x</p>\n')).toBe("x.tscl:2:3 defProps() is a declaration at the top of the script: const props = defProps<T>(), or const { name } = defProps<T>()")
  expect(error('<script lang="ts">\n  if (true) { let v = defModel<string>() }\n</script>\n<p>x</p>\n')).toMatch(/x\.tscl:2:23 defModel\(\) is a declaration at the top of the script/)
})

test('#1913: a prop default that reads a script constant (not set yet when props are read) is an error there', () => {
  expect(error("<script lang=\"ts\">\n  const D = 'x'\n  const { a = D } = defProps<{ a?: string }>()\n</script>\n<p>{{ a }}</p>\n")).toBe('x.tscl:3:15 defProps(): a default is read before the script runs: "D" isn\'t set yet (use an import, or a value written in the default)')
  expect(error("<script lang=\"ts\">\n  const D = 'x'\n  const p = defProps<{ a?: string }>(() => ({ a: D }))\n</script>\n<p>{{ p.a }}</p>\n")).toMatch(/x\.tscl:3:50 defProps\(\): a default is read before the script runs: "D"/)
  // an earlier prop, an import and a hoisted function are fine
  expect(() => compile("<script lang=\"ts\">\n  import { X } from './x.ts'\n  function f() { return 'y' }\n  const { a = X, b = a, c = f() } = defProps<{ a?: string; b?: string; c?: string }>()\n</script>\n<p>{{ a }}{{ b }}{{ c }}</p>\n", { file: 'x.tscl', target: 'server', clientUrl: '/x.js' })).not.toThrow()
})
