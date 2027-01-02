// #2248: the editor's built behaviours import ui-primitives' position() and rovingFocus(), which ship as TypeScript
// source: Node refuses to strip types under node_modules, so @clarusjs/editor, /toolbar, /bubble and /suggestion
// couldn't be imported in plain Node (a server, Vitest without the clarusjs plugin). The build compiles the two into
// dist/vendor/ and points dist's imports at them.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
// @ts-expect-error: a build script, plain JavaScript
import { vendorPrimitives } from '../scripts/vendor-primitives.mjs'

test('a built behaviour imports in plain Node, from node_modules', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2248-'))
  const primitives = resolve(root, 'node_modules/@clarusjs/ui-primitives')
  cpSync(resolve(import.meta.dirname, '../../ui-primitives/src'), resolve(primitives, 'src'), { recursive: true })
  writeFileSync(resolve(primitives, 'package.json'), JSON.stringify({ name: '@clarusjs/ui-primitives', type: 'module', exports: { './*.js': './src/*.ts' } }))
  const dist = resolve(root, 'node_modules/@clarusjs/editor/dist')
  mkdirSync(resolve(dist, 'behaviours'), { recursive: true })
  writeFileSync(resolve(dist, '../package.json'), JSON.stringify({ name: '@clarusjs/editor', type: 'module' }))
  writeFileSync(resolve(dist, 'behaviours/toolbar.js'), "import { position } from '@clarusjs/ui-primitives/position.js';\nimport { rovingFocus } from '@clarusjs/ui-primitives/roving-focus.js';\nexport const ok = typeof position + typeof rovingFocus;\n")
  const load = () => spawnSync(process.execPath, ['--input-type=module', '-e', "const m = await import('@clarusjs/editor/dist/behaviours/toolbar.js'); console.log(m.ok)"], { cwd: root, encoding: 'utf8' })
  expect(load().stderr).toContain('ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING')
  vendorPrimitives(dist, resolve(import.meta.dirname, '../../ui-primitives/src'))
  const after = load()
  expect(after.stderr).toBe('')
  expect(after.stdout.trim()).toBe('functionfunction')
}, 60_000)
