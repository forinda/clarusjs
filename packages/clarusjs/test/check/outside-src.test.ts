// #2022: a .tscl imported by a relative path from outside src/ (a root components/ folder, a monorepo sibling) is checked
// as Vite builds it, not reported as a missing module.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'
vi.setConfig({ testTimeout: 60_000 })
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-probe-cli-'))
  for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, file)), { recursive: true }); writeFileSync(resolve(root, file), text) }
  return root
}
const S = (props: string, body: string) => `<script lang="ts">\n  const props = defProps<${props}>()\n</script>\n${body}\n`

const BADGE = S('{ n: number }', '<b>{{ props.n }}</b>')

test('#2022: a component in <root>/components, imported relatively from a page, checks clean', () => {
  const root = project({ 'components/ui-badge.tscl': BADGE, 'src/pages/index.tscl': `@import uiBadge from '../../components/ui-badge.tscl'\n<ui-badge [n]="1" />\n` })
  expect(check({ root, typescript }).diagnostics).toEqual([])
})

test('#2022: a wrong prop to such a component is reported as the type error, not as a missing module', () => {
  const root = project({ 'components/ui-badge.tscl': BADGE, 'src/pages/index.tscl': `@import uiBadge from '../../components/ui-badge.tscl'\n<ui-badge [n]="'x'" />\n` })
  expect(check({ root, typescript }).diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['src/pages/index.tscl:2 TS2322'])
})

test('#2022: a monorepo sibling package component imported by a relative path checks clean', () => {
  const root = project({ 'shared/package.json': '{"name":"shared"}', 'shared/ui-badge.tscl': BADGE, 'app/package.json': '{"name":"app"}', 'app/src/pages/index.tscl': `@import uiBadge from '../../../shared/ui-badge.tscl'\n<ui-badge [n]="1" />\n` })
  expect(check({ root: resolve(root, 'app'), typescript }).diagnostics).toEqual([])
})

test('#2022 review: a checked file in a page folder outside src/ keeps its own virtual file, with its imports typed', () => {
  // app/pages is a page folder: its files are checked with their regular virtual files, which an importer must reach
  const root = project({
    'src/components/ui-badge.tscl': BADGE,
    'app/pages/page-part.tscl': S('{ label: string }', "@import uiBadge from '../../src/components/ui-badge.tscl'\n<p>{{ props.label }}<ui-badge [n]=\"'x'\" /></p>"),
    'app/pages/index.tscl': "@import pagePart from './page-part.tscl'\n<page-part [label]=\"1\" />\n",
  })
  const result = check({ root, typescript, folders: [{ dir: 'src/pages', prefix: '' }, { dir: 'app/pages', prefix: '' }] })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual(['app/pages/index.tscl:2 TS2322', 'app/pages/page-part.tscl:5 TS2322'])
  // the importer reaches page-part's regular virtual file (whose imports are typed), not a package copy
  expect(readFileSync(resolve(root, '.clarusjs/virtual/app/pages/index.tscl.ts'), 'utf8')).not.toContain('_pkg')
})
