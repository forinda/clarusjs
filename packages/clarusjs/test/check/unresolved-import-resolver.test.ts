// #2097 review: check's import resolution never rejects what the build resolves: a `.js` path to a `.ts` file, a
// package.json "imports" specifier (#name), and a string alias whose target is a package.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-resolver-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const unresolved = (files: Record<string, string>, viteAliases?: unknown) =>
  check({ root: project(files), typescript, lint: { 'multi-word-name': 'off' }, ...(viteAliases ? { viteAliases } : {}) }).diagnostics
    .filter((d) => d.message.startsWith('cannot resolve'))
    .map((d) => `${d.file}:${d.line}:${d.column} ${d.message}`)

test('a .js path to a .ts file, a #name from package.json "imports" and an alias to a package all resolve', () => {
  expect(unresolved({
    'package.json': '{ "name": "app", "type": "module", "imports": { "#config": { "import": "./src/config.ts" } } }',
    'src/config.ts': 'export const config = 1\n',
    'node_modules/target-package/package.json': '{ "name": "target-package", "type": "module", "exports": { ".": { "import": "./index.js" } } }',
    'node_modules/target-package/index.js': 'export const t = 1\n',
    'src/pages/index.tscl': [
      "@import { config } from '../config.js'",
      "@import { config as c2 } from '#config'",
      "@import { t } from 'source-package'",
      '<p>{{ config }} {{ c2 }} {{ t }}</p>',
    ].join('\n') + '\n',
  }, [{ find: 'source-package', replacement: 'target-package' }])).toEqual([])
})

test('a .js path with no file under any extension is still an error', () => {
  expect(unresolved({ 'src/pages/index.tscl': "@import { a } from '../missing.js'\n<p>{{ a }}</p>\n" }))
    .toEqual(["src/pages/index.tscl:1:1 cannot resolve '../missing.js': no file, package or path alias (~/, tsconfig paths, resolve.alias) matches it"])
})
