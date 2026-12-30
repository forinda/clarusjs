// #2076: each built-in lint rule has a code (CL…), given on its findings beside the rule's name, which stays what lint
// levels and ignore comments use. one-root and deprecated-factory enforce the compile errors CL0049's and CL0050's
// rules, so they have those codes. A project's own rules (lintRules) have names only: CL codes are clarusjs's.
import { expect, test } from 'vitest'
import { CODES } from '../../src/compiler/codes.ts'
import { lint, lintRules, ruleCode } from '../../src/compiler/lint.ts'

const REUSED: Record<string, string> = { 'one-root': 'CL0049', 'deprecated-factory': 'CL0050' }
test('every built-in rule has a code from the table, its own but for those a compile error enforces too', () => {
  const codes = lintRules.map((r) => [r.name, ruleCode(r)] as const)
  for (const [name, code] of codes) expect(code && Object.hasOwn(CODES, code), name).toBe(true)
  for (const [name, code] of Object.entries(REUSED)) expect(ruleCode(lintRules.find((r) => r.name === name)!), name).toBe(code)
  const own = codes.filter(([name]) => !REUSED[name]).map(([, code]) => code)
  expect(new Set(own).size).toBe(own.length)
  for (const code of own) expect(CODES[code as keyof typeof CODES].area, code).toBe('lint')
})

test('a finding has its rule\'s code; a project rule\'s finding has none', () => {
  const [img] = lint('<img src="/a.png" />\n', 'src/components/demo-card.tscl')
  expect(img).toMatchObject({ rule: 'img-alt', code: ruleCode(lintRules.find((r) => r.name === 'img-alt')!) })
  const mine = { name: 'no-todo', check: (c: { source: string; report(start: number, message: string): void }) => { const i = c.source.indexOf('TODO'); if (i !== -1) c.report(i, 'a TODO is left') } }
  const [todo] = lint('<p>TODO</p>\n', 'src/components/demo-card.tscl', {}, [mine])
  expect(todo).toMatchObject({ rule: 'no-todo' })
  expect(todo).not.toHaveProperty('code')
})

test('a project rule named like a built-in one still gets no code', () => {
  const mine = { name: 'img-alt', check: (c: { report(start: number, message: string): void }) => c.report(0, 'mine') }
  const found = lint('<p>x</p>\n', 'src/components/demo-card.tscl', {}, [mine])
  expect(found.find((m) => m.message === 'mine')).not.toHaveProperty('code')
})
