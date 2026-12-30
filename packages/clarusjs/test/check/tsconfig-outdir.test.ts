// #2077: a project's tsconfig.json that sets outDir (or declarationDir) gives no TS6059 "not under rootDir" for every
// file: the check's own config (written in .clarusjs/, emitting nothing) doesn't inherit where output goes.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-outdir-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const compilerOptions = { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, lib: ['ES2023', 'DOM'] }

test('#2077 outDir, declarationDir or rootDir in the project tsconfig gives no TS6059; real errors are still found', () => {
  for (const extra of [{ outDir: 'dist' }, { declaration: true, declarationDir: 'types' }, { outDir: 'dist', rootDir: 'src' }]) {
    const root = project({
      'tsconfig.json': JSON.stringify({ compilerOptions: { ...compilerOptions, ...extra }, include: ['src'] }),
      'src/test/setup.ts': 'export const ready: boolean = true\n',
      'src/pages/index.tscl': '<script lang="ts">\nconst n: number = 1\n</script>\n<p>{{ n.nope }}</p>\n',
    })
    const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
    expect(result.diagnostics.map((d) => `${d.file} ${d.code}`), JSON.stringify(extra)).toEqual(['src/pages/index.tscl TS2339'])
    const config = JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8'))
    expect(config.compilerOptions.noEmit).toBe(true)
  }
})
