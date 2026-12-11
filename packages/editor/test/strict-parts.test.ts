// #1174: the parts ship as .tscl source, so a consumer's `tsc --runExternalCode` (clarusjs's content mapper) checks
// their scripts under the consumer's settings. Every part type-checks under `strict`, imported as a consumer would.
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'

const pkg = resolve(import.meta.dirname, '..')
const clarus = realpathSync(resolve(pkg, 'node_modules/clarusjs'))

test('every shipped part type-checks in a strict consumer (tsc 7.1 with the clarusjs mapper)', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'cl-editor-strict-'))
  mkdirSync(resolve(dir, 'node_modules/@clarusjs'), { recursive: true })
  mkdirSync(resolve(dir, 'node_modules/clarusjs'))
  mkdirSync(resolve(dir, 'src'))
  symlinkSync(pkg, resolve(dir, 'node_modules/@clarusjs/editor'))
  symlinkSync(realpathSync(resolve(pkg, 'node_modules/@clarusjs/ui-primitives')), resolve(dir, 'node_modules/@clarusjs/ui-primitives'))
  // A stand-in for the installed clarusjs: its mapper and runtime, from source.
  writeFileSync(resolve(dir, 'node_modules/clarusjs/package.json'), JSON.stringify({
    name: 'clarusjs', type: 'module',
    typescript: { contentMapper: { exec: [process.execPath, '--experimental-strip-types', resolve(clarus, 'src/cli/index.ts'), 'mapper'] } },
    exports: { './runtime': resolve(clarus, 'src/runtime/index.ts') },
  }))
  writeFileSync(resolve(dir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2023', lib: ['es2023', 'dom', 'dom.iterable'], types: [], allowImportingTsExtensions: true, skipLibCheck: true },
    contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }],
    include: ['src'],
  }))
  const parts = readdirSync(resolve(pkg, 'src/components')).filter((f) => f.endsWith('.tscl'))
  expect(parts.length).toBeGreaterThan(5)
  writeFileSync(resolve(dir, 'src/page.tscl'), `<script lang="ts">\n${parts.map((f, i) => `  import p${i} from '@clarusjs/editor/components/${f}'`).join('\n')}\n</script>\n<p>parts</p>\n`)
  const out = spawnSync(process.execPath, [resolve(clarus, 'node_modules/typescript-beta/bin/tsc'), '-p', '.', '--runExternalCode', '--pretty', 'false'], { cwd: dir, encoding: 'utf8' })
  expect(out.stdout.trim().split('\n').filter(Boolean).map((l) => l.replace(/.*\/components\//, ''))).toEqual([])
  expect(out.status, out.stderr).toBe(0) // a compiler that never ran prints nothing either
}, 120_000)
