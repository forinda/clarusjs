// #2069: found by the second audit sweep (#2071).
import { Linter } from 'eslint'
import { expect, test } from 'vitest'
import clarusjs from '../src/index.ts'
import tseslint from 'typescript-eslint'

const filename = 'src/components/x.tscl'
const run = (code: string, rules: Linter.RulesRecord, extra: Partial<Linter.Config> = {}) =>
  new Linter().verify(code, [...clarusjs.configs.recommended, { files: ['**/*.tscl'], rules, ...extra }], filename)
const where = (messages: Linter.LintMessage[]) => messages.map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`)
// A parse failure (ruleId null) would pass a filtered check unseen: none allowed (#2069 review)
const unused = (messages: Linter.LintMessage[]) => { expect(messages.filter((m) => m.fatal)).toEqual([]); return messages.filter((m) => m.ruleId === 'no-unused-vars') }

test('#2069 placeholder: a script name read only in @placeholder is used', () => {
  const src = `<script>\n  const wait = 'Loading'\n  let open = state(false)\n</script>\n@if (open) {\n  <p>x</p>\n} @placeholder {\n  <p>{{ wait }}</p>\n}\n`
  expect(where(unused(run(src, { 'no-unused-vars': 'error' })))).toEqual([])
})

test('#2069 await transition: a script name read only in @transition around @await is used', () => {
  const src = `<script>\n  const fade = { duration: 1 }\n  const p = Promise.resolve(1)\n</script>\n<div>\n@transition (fade) {\n  @await (p) {\n    <p>..</p>\n  } @then (v) {\n    <p>{{ v }}</p>\n  }\n}\n</div>\n`
  expect(where(unused(run(src, { 'no-unused-vars': 'error' })))).toEqual([])
})

test('#2069 slot params: a script name used only as a @slot param default is used', () => {
  const src = `@import itemList from './list.tscl'\n<script>\n  const fallback = 'none'\n  let n = state(0)\n</script>\n<item-list>\n  @slot('row', { item = fallback }) {\n    <li>{{ item }} {{ n }}</li>\n  }\n</item-list>\n`
  expect(where(unused(run(src, { 'no-unused-vars': 'error' })))).toEqual([])
})

test('#2069 spread: a script name the template reads only through a spread (...items) is used', () => {
  const src = `<script>\n  const items = [3, 1, 2]\n  let n = state(0)\n</script>\n<p>{{ [...items].sort().join(', ') }} {{ n }}</p>\n`
  expect(where(run(src, { 'no-unused-vars': 'error' }))).toEqual([])
})

test('#2069 spread: a script function the template calls with spread arguments is used', () => {
  const src = `<script>\n  const args = [1, 2]\n  const sum = (a, b) => a + b\n</script>\n<p>{{ sum(...args) }}</p>\n`
  expect(where(run(src, { 'no-unused-vars': 'error' }))).toEqual([])
})

test('#2069 review: a @slot param is a binding, not a read: a script name it shadows is still unused', () => {
  const src = `@import itemList from './list.tscl'\n<script>\n  const item = 1\n  let n = state(0)\n</script>\n<item-list>\n  @slot('row', { item }) {\n    <li>row {{ n }}</li>\n  }\n</item-list>\n`
  expect(where(unused(run(src, { 'no-unused-vars': 'error' })))).toEqual([expect.stringMatching(/^3:9 no-unused-vars 'item'/)])
})
