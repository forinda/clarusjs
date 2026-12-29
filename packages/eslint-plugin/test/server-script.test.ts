// #2068: found by the second audit sweep (#2071).
import { Linter } from 'eslint'
import { expect, test } from 'vitest'
import clarusjs from '../src/index.ts'
import tseslint from 'typescript-eslint'

const filename = 'src/components/x.tscl'
const run = (code: string, rules: Linter.RulesRecord, extra: Partial<Linter.Config> = {}) =>
  new Linter().verify(code, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], rules, ...extra }], filename)
const where = (messages: Linter.LintMessage[]) => messages.map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`)

test('#2068 server script: rules run on <script server> too', () => {
  const src = `<script server>\n  let unused = 1\n  const data = await load()\n</script>\n<p>{{ data }}</p>\n`
  // The reports themselves: a parse failure (one fatal message) mustn't pass (#2068 review)
  expect(where(run(src, { 'no-unused-vars': 'error', 'prefer-const': 'error' }))).toEqual([
    "2:7 no-unused-vars 'unused' is assigned a value but never used.",
    "2:7 prefer-const 'unused' is never reassigned. Use 'const' instead.",
  ])
})
