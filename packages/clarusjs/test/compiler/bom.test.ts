// A .tscl saved with a UTF-8 byte order mark (some Windows editors): the mark is not content (#2019)
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { check } from '../../src/cli/check.ts'
import { migrate } from '../../src/cli/migrate.ts'
import { compile, parse } from '../../src/compiler/index.ts'

const SRC = '\uFEFF@input name: string\n<p>{{ name }}</p>\n'
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')

test('#2019: a BOM before a directive on line 1 parses and compiles as without one', () => {
  expect(parse(SRC, 'c.tscl').inputs.map((i) => i.name)).toEqual(['name'])
  expect(compile(SRC, { file: 'c.tscl', target: 'server' }).code).toBe(compile(SRC.slice(1), { file: 'c.tscl', target: 'server' }).code)
})

test('#2019: check and migrate read a BOM file as without one', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-bom-'))
  const file = resolve(root, 'src/components/name-tag.tscl')
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, SRC)
  expect(check({ root, typescript }).diagnostics).toEqual([])
  const { code } = migrate(SRC, 'c.tscl')
  expect(code).toContain('defProps')
  expect(code).not.toContain('<div>')
})
