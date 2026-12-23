// An island's script runs in the browser, so a server-only global (process, Deno, Bun, require) in it is a compile
// error. The factories' defaults and defModel()'s { get, set } are compiled into the island too: the same check, at
// their place. A component that isn't an island renders only on the server: its defaults may read them.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'

const error = (source: string): ClarusError | undefined => {
  try { compile(source, { file: 'x.tscl', target: 'client' }) } catch (e) { return e as ClarusError }
  return undefined
}
const island = (decl: string) => `<script lang="ts">\n  ${decl}\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n`

test('a server-only global in an island\'s defProps(), defModel() or defContext() default, or in defModel()\'s get and set, is a located error', () => {
  for (const [decl, col] of [
    ["const { a = process.env.SECRET } = defProps<{ a?: string }>()", 15],
    ["const props = defProps<{ a?: string }>(() => ({ a: process.env.SECRET }))", 54],
    ["let v = defModel<string>(() => process.env.SECRET ?? '')", 34],
    ["let v = defModel<string>(() => '', { get: (x) => x || Deno.env.get('SECRET') })", 57],
  ] as const) {
    const e = error(island(decl))
    expect(e?.message, decl).toMatch(/is server-only: an island's script also runs in the browser/)
    expect(e && [e.line, e.column], decl).toEqual([2, col])
  }
})

test('a component that isn\'t an island may read one in a default: it renders on the server only', () => {
  expect(error("<script lang=\"ts\">\n  const { a = process.env.SITE } = defProps<{ a?: string }>()\n</script>\n<p>{{ a }}</p>\n")).toBeUndefined()
  expect(error('@input a: string = process.env.SITE\n<p>{{ a }}</p>\n')).toBeUndefined()
})

test('an island\'s @input default is checked the same way', () => {
  expect(error("@input a: string = process.env.SECRET\n<script>let n = state(0)</script>\n<button (click)=\"n++\">{{ a }}</button>\n")?.message).toMatch(/is server-only/)
})

test('a shorthand property ({ process }) is a read too, in an island\'s script and its defaults; a destructured name is not (#1788 review)', () => {
  for (const [decl, col] of [
    ['const env = { process }', 17],
    ["const props = defProps<{ a?: object }>(() => ({ a: { require } }))", 56],
  ] as const) {
    const e = error(island(decl))
    expect(e?.message, decl).toMatch(/is server-only/)
    expect(e && [e.line, e.column], decl).toEqual([2, col])
  }
  expect(error(island('const { process: p } = { process: 1 }; const { require } = { require: 2 }'))).toBeUndefined()
})

test('a parameter or local named like a server-only global is the code\'s own, not the global (#1788 review, round 2)', () => {
  expect(error(island("let v = defModel<number>(() => 0, { get: (process) => process + 1 })"))).toBeUndefined()
  expect(error(island('const f = (require: (x: string) => number) => require("a")'))).toBeUndefined()
  expect(error(island('function g() { const Bun = 1; return Bun }'))).toBeUndefined()
  // but one outside that scope is still the global
  expect(error(island('function g() { { const Bun = 1 } return Bun.env }'))?.message).toMatch(/`Bun` is server-only/)
})
