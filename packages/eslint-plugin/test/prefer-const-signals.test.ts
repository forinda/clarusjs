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
