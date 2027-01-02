// #2187: the names .clarusjs/env.d.ts puts on NodeJS.ProcessEnv are optional and writable, as Node's own are, so the
// code that builds or changes an environment still type-checks: a ProcessEnv object, spawn()'s env option, a test's
// assignment and delete. A required one made each of these an error (0.47.0).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import ts from 'typescript6' // TypeScript 7 has no JavaScript API yet
import { expect, test } from 'vitest'
import { writeEnvTypes } from '../../src/vite/env.ts'

test('ProcessEnv objects, spawn env, assignment and delete type-check with a contract\'s required names', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2187-'))
  try {
    writeEnvTypes(root, {}, { server: { API_KEY: true, OPT: false }, browser: { VITE_SITE: true } })
    writeFileSync(resolve(root, 'use.ts'), `import { spawn } from 'node:child_process'
export const e: NodeJS.ProcessEnv = { PATH: '/bin' }
spawn('node', [], { env: { PATH: process.env.PATH } })
process.env.API_KEY = 'k'
delete process.env.OPT
delete process.env.API_KEY
export const key: string | undefined = process.env.API_KEY
export const site: string = import.meta.env.VITE_SITE
`)
    const options: ts.CompilerOptions = {
      strict: true, exactOptionalPropertyTypes: true, noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler, types: ['node'], typeRoots: [resolve(import.meta.dirname, '../../node_modules/@types')], skipLibCheck: true,
    }
    const program = ts.createProgram([resolve(root, '.clarusjs/env.d.ts'), resolve(root, 'use.ts')], options)
    const out = ts.getPreEmitDiagnostics(program).map((d) => `${d.file?.fileName.split('/').pop()}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 140)}`)
    expect(out).toEqual([])
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 60_000)
