// #2189: clarusjs's copies of the Standard Schema types match the spec exactly, `| undefined` on optional members
// included, so zod (any Standard Schema library) type-checks under exactOptionalPropertyTypes: in defineHandler(),
// form() and defineEnv().
import { resolve } from 'node:path'
import ts from 'typescript6' // TypeScript 7 has no JavaScript API yet
import { expect, test } from 'vitest'

const here = resolve(import.meta.dirname, '__exact-2189.ts').split('\\').join('/')
const source = `import { z } from 'zod'
import { defineHandler } from '../../src/server/endpoint.ts'
import { form } from '../../src/forms/index.ts'
import { defineEnv } from '../../src/env.ts'
export const post = defineHandler({ body: z.object({ name: z.string() }) }, async ({ body }) => {
  const name: string = body.name
  return Response.json({ name })
})
export const f = form({ name: '' }, { schema: z.object({ name: z.string() }) })
export const env = defineEnv({ server: { Z: z.string() } })
`

function diagnostics(exact: boolean): string[] {
  const options: ts.CompilerOptions = {
    strict: true, exactOptionalPropertyTypes: exact, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], types: [],
  }
  const host = ts.createCompilerHost(options)
  const { getSourceFile, fileExists, readFile } = host
  host.getSourceFile = (f, v, ...rest) => (f === here ? ts.createSourceFile(f, source, v) : getSourceFile.call(host, f, v, ...rest))
  host.fileExists = (f) => f === here || fileExists.call(host, f)
  host.readFile = (f) => (f === here ? source : readFile.call(host, f))
  const program = ts.createProgram([here], options, host)
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(here)).map((d) => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 160)}`)
}

test('zod schemas type-check in defineHandler, form and defineEnv, with and without exactOptionalPropertyTypes', () => {
  expect(diagnostics(false)).toEqual([])
  expect(diagnostics(true)).toEqual([])
}, 60_000)
