// #901: a model reassigned in a function compiled for the server to a const destructure, so bundling the function
// failed (Rolldown: ILLEGAL_REASSIGNMENT) and calling it on the server would throw.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { build } from 'vite'
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'

const source = readFileSync(resolve(import.meta.dirname, 'fixtures/model-reassigned/input.tscl'), 'utf8')

test('the server output bundles with the function kept (tree-shaking off, as when the function is used)', async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-901-'))
  const entry = resolve(dir, 'x.js')
  writeFileSync(entry, compile(source, { file: 'src/components/x.tscl', target: 'server', clientUrl: '/x.js' }).code)
  await expect(build({
    configFile: false, logLevel: 'silent', root: dir,
    build: { write: false, lib: { entry, formats: ['es'] }, rollupOptions: { external: [/^clarusjs/], treeshake: false } },
  })).resolves.toBeDefined()
}, 30_000)
