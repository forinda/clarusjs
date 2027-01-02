// #2070: found by the second audit sweep (#2071).
import { Linter } from 'eslint'
import { expect, test } from 'vitest'
import clarusjs from '../src/index.ts'
import tseslint from 'typescript-eslint'

const filename = 'src/components/x.tscl'
const run = (code: string, rules: Linter.RulesRecord, extra: Partial<Linter.Config> = {}) =>
  new Linter().verify(code, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], rules, ...extra }], filename)
const where = (messages: Linter.LintMessage[]) => messages.map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`)

test('#2070 prefer-const: a state() written by the template, declared with a type annotation, is not pushed to const', () => {
  const src = `<script lang="ts">\n  let open: boolean = state(false)\n</script>\n<button (click)="open = !open">x</button>\n`
  expect(where(run(src, { 'prefer-const': 'error' }, { languageOptions: { parserOptions: { parser: tseslint.parser } } }))).toEqual([])
})

test('#2070 prefer-const: a state() written by the template, its initializer on the next line, is not pushed to const', () => {
  const src = `<script>\n  let open =\n    state(false)\n</script>\n<button (click)="open = !open">x</button>\n`
  expect(where(run(src, { 'prefer-const': 'error' }))).toEqual([])
})

test('#2070 prefer-const: --fix leaves a template-written state() declared with a type as let', () => {
  const src = `<script lang="ts">\n  let open: boolean = state(false)\n</script>\n<button (click)="open = !open">x</button>\n`
  const out = new Linter().verifyAndFix(src, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], languageOptions: { parserOptions: { parser: tseslint.parser } }, rules: { 'prefer-const': 'error' } }], filename)
  expect(out.output).toBe(src)
})

test('#2070 review: only the signal declaration itself is exempt, not another let of the same name or one in a comment', () => {
  const src = `<script>\n  let open = state(false)\n  // let count = state(0)\n  let count = 1\n  function f() { let open = 1; return open }\n  f()\n</script>\n<button (click)="open = !open">{{ count }}</button>\n`
  expect(where(run(src, { 'prefer-const': 'error' }))).toEqual([
    "4:7 prefer-const 'count' is never reassigned. Use 'const' instead.",
    "5:22 prefer-const 'open' is never reassigned. Use 'const' instead.",
  ])
})

// #2245: any let the template writes stays let, not only a state(): a plain `let` is a signal too when the template
// assigns it, and const would throw on input or click
test('#2245 prefer-const: a plain let the template writes, by [(value)] or ++, is not pushed to const', () => {
  const src = `<script lang="ts">\n  let q = ''\n  let n: number = 0\n  let kept = 1\n</script>\n<form><input [(value)]="q"><button (click)="n++">{{ kept }}</button></form>\n`
  const out = new Linter().verifyAndFix(src, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], languageOptions: { parserOptions: { parser: tseslint.parser } }, rules: { 'prefer-const': 'error' } }], filename)
  expect(out.output).toBe(src.replace('let kept', 'const kept'))
})

test('#2245 prefer-const: an assignment, a compound one and a prefix ++ count; a comparison or a property write does not', () => {
  const src = `<script>\n  let a = 0\n  let b = 0\n  let c = 0\n  let d = 0\n  let e = { x: 1 }\n</script>\n<button (click)="a = 1; b += 2; ++c; d === 1; e.x = 2">x</button>\n`
  expect(where(run(src, { 'prefer-const': 'error' }))).toEqual([
    "5:7 prefer-const 'd' is never reassigned. Use 'const' instead.",
    "6:7 prefer-const 'e' is never reassigned. Use 'const' instead.",
  ])
})

// #2255 review: a write inside an @await block (pending, then or catch) counts too
test('#2245 prefer-const: a let written inside @await, in any of its parts, stays let', () => {
  const src = `<script>\n  let a = 0\n  let b = 0\n  let c = 0\n  let kept = 1\n</script>\n<div>@await (Promise.resolve(kept)) {<button (click)="a++">wait</button>} @then (v) {<button (click)="b = v">{{ v }}</button>} @catch (e) {<button (click)="c++">retry</button>}</div>\n`
  expect(where(run(src, { 'prefer-const': 'error' }))).toEqual(["5:7 prefer-const 'kept' is never reassigned. Use 'const' instead."])
})

// #2257 review: text in a string isn't a write, nor is a write to the name an @then or @catch binds; a write in a
// template literal's ${} hole, or in a handler with a regex (read as it is), still counts
test('#2245 prefer-const: a write in a string, or to a name @then binds, is not a write to the script\'s let', () => {
  const src = `<script>\n  let a = 0\n  let b = 0\n  let d = 0\n  let e = 0\n  let f = 0\n</script>\n<div><button (click)="console.log('a++', \`b = 1\`, \`\${e++}\`)">x</button><button (click)="/'/.test('x'); f++">y</button>@await (Promise.resolve(1)) {} @then (d) {<button (click)="d = 2">{{ d }}</button>}</div>\n`
  expect(where(run(src, { 'prefer-const': 'error' }))).toEqual([
    "2:7 prefer-const 'a' is never reassigned. Use 'const' instead.",
    "3:7 prefer-const 'b' is never reassigned. Use 'const' instead.",
    "4:7 prefer-const 'd' is never reassigned. Use 'const' instead.",
  ])
})
