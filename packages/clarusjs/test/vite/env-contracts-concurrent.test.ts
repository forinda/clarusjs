// Two runs in one project (check beside a dev server) with different contract lists don't load each other's.
import { mkdtempSync, symlinkSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadContracts } from '../../src/vite/env-contracts.ts'

test('concurrent loadContracts calls with different lists each get their own contracts', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-envc-'))
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  writeFileSync(resolve(root, 'a.js'), "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { A: v.string() } })\n")
  writeFileSync(resolve(root, 'b.js'), "import { defineEnv, v } from 'clarusjs/env'\nexport default defineEnv({ server: { B: v.string() } })\n")
  const [one, two] = await Promise.all([
    loadContracts([{ owner: 'x', module: resolve(root, 'a.js') }], root),
    loadContracts([{ owner: 'y', module: resolve(root, 'b.js') }, { owner: 'x', module: resolve(root, 'a.js') }], root),
  ])
  expect(one.map(([o, c]) => [o, Object.keys(c.contract.server)])).toEqual([['x', ['A']]])
  expect(two.map(([o, c]) => [o, Object.keys(c.contract.server)])).toEqual([['y', ['B']], ['x', ['A']]])
}, 60_000)
