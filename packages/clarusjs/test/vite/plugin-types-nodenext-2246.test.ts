// #2246: .clarusjs/plugins.d.ts imports each provided file by a path with its extension (.js for .js and .ts, .mjs for
// .mjs and .mts), so it type-checks under NodeNext, which needs one on every relative import, as under Bundler.
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import ts from 'typescript6'
import { expect, test } from 'vitest'
import { writePluginTypes } from '../../src/vite/env.ts'

test.each(['NodeNext', 'Bundler'] as const)('plugins.d.ts type-checks under %s', (resolution) => {
  const root = realpathSync.native(mkdtempSync(resolve(tmpdir(), 'clarus-2246-')))
  const put = (path: string, text: string) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), text) }
  put('package.json', '{ "type": "module" }')
  put('node_modules/clarusjs-x/dist/server.js', 'export {}')
  put('node_modules/clarusjs-x/dist/server.d.ts', 'export {}')
  put('plugins/own.ts', 'export {}')
  put('node_modules/clarusjs-x/dist/browser.js', 'export {}')
  put('node_modules/clarusjs-x/dist/browser.d.ts', 'export {}')
  writePluginTypes(root, [
    { module: resolve(root, 'node_modules/clarusjs-x/dist/server.js') },
    { module: resolve(root, 'plugins/own.ts') },
    { module: resolve(root, 'node_modules/clarusjs-x/dist/browser') }, // named without its extension
  ])
  const program = ts.createProgram([resolve(root, '.clarusjs/plugins.d.ts')], {
    module: resolution === 'NodeNext' ? ts.ModuleKind.NodeNext : ts.ModuleKind.ESNext,
    moduleResolution: resolution === 'NodeNext' ? ts.ModuleResolutionKind.NodeNext : ts.ModuleResolutionKind.Bundler,
    strict: true, noEmit: true, types: [],
  })
  const errors = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
  expect(errors).toEqual([])
})
