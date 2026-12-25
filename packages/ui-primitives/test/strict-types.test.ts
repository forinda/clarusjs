// Every part type-checks in a strict app: TypeScript 7.1 with the clarusjs content mapper (`tsc --runExternalCode`)
// reads a library's .tscl files like the app's own, and strict is TypeScript 7's default. An untyped parameter in a
// part's <script lang="ts"> was an error in every app that used it.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const clarusjs = resolve(import.meta.dirname, '../../clarusjs')

test('every part checks clean under strict TypeScript 7.1 with the content mapper', () => {
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const root = mkdtempSync(resolve(import.meta.dirname, '.tmp/strict-'))
  // A stand-in for the installed clarusjs, running the mapper from source.
  mkdirSync(resolve(root, 'node_modules/clarusjs'), { recursive: true })
  writeFileSync(resolve(root, 'node_modules/clarusjs/package.json'), JSON.stringify({ name: 'clarusjs', typescript: { contentMapper: { exec: [process.execPath, '--experimental-strip-types', resolve(clarusjs, 'src/cli/index.ts'), 'mapper'] } } }))
  writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2023', lib: ['es2023', 'dom'], types: [], allowImportingTsExtensions: true, skipLibCheck: true },
    contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }],
    include: [resolve(import.meta.dirname, '../src/*.tscl')],
  }))
  const run = spawnSync(process.execPath, [resolve(clarusjs, 'node_modules/typescript/bin/tsc'), '-p', root, '--runExternalCode', '--pretty', 'false'], { encoding: 'utf8' })
  rmSync(root, { recursive: true, force: true })
  const errors = run.stdout.split('\n').filter((l) => l.includes('error TS')).map((l) => l.replace(/^.*\/src\//, ''))
  expect(errors).toEqual([])
}, 120_000) // one tsc process over every part, each through the mapper
