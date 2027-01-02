// #2244: this package ships TypeScript source, so an app's own flags apply to it (skipLibCheck doesn't cover .ts):
// it type-checks under exactOptionalPropertyTypes and noPropertyAccessFromIndexSignature too, not only strict.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const tsc = resolve(import.meta.dirname, '../../clarusjs/node_modules/typescript/bin/tsc')

test('its .ts source checks clean under exactOptionalPropertyTypes and noPropertyAccessFromIndexSignature', () => {
  mkdirSync(resolve(import.meta.dirname, '.tmp'), { recursive: true })
  const root = mkdtempSync(resolve(import.meta.dirname, '.tmp/flags-'))
  writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, exactOptionalPropertyTypes: true, noPropertyAccessFromIndexSignature: true, noEmit: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2023', lib: ['es2023', 'dom', 'dom.iterable'], types: [], allowImportingTsExtensions: true, skipLibCheck: true },
    include: [resolve(import.meta.dirname, '../src/*.ts')],
  }))
  const run = spawnSync(process.execPath, [tsc, '-p', root, '--pretty', 'false'], { encoding: 'utf8' })
  rmSync(root, { recursive: true, force: true })
  // this package's own files: clarusjs is reached as source in this repo, but an app gets its .d.ts
  const own = resolve(import.meta.dirname, '../src').replace(/\\/g, '/')
  const errors = run.stdout.split('\n').filter((l) => l.includes('error TS') && l.replace(/\\/g, '/').includes(own)).map((l) => l.replace(/^.*\/src\//, ''))
  expect(errors).toEqual([])
}, 120_000)
