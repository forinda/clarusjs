// #2078: the check's own config keeps the project tsconfig's include (an extends never inherits it once the check sets
// its own), so ambient types outside src/ (types/**/*.d.ts, an old framework's generated ones) are seen as tsc sees them.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-include-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const compilerOptions = { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, lib: ['ES2023', 'DOM'] }
const files = {
  'types/env.d.ts': "declare module 'my-env' { export function getEnv<K extends 'APP_URL'>(key: K): string }\n",
  'src/views.ts': "import { getEnv } from 'my-env'\nexport const url: string = getEnv('APP_URL')\n",
  'src/pages/index.tscl': '<script lang="ts">\nimport { url } from \'../views.ts\'\n</script>\n<p>{{ url }}</p>\n',
}

test('#2078 ambient types the project includes outside src/ are seen, as by tsc', () => {
  const root = project({
    // comments and a trailing comma, as tsconfig files have them; and include from the project, not a base it extends
    'tsconfig.json': `{\n  // the app\n  "compilerOptions": ${JSON.stringify(compilerOptions)},\n  "include": ["src", "types/**/*.d.ts",],\n}\n`,
    ...files,
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
  const config = JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8'))
  expect(config.include).toEqual(expect.arrayContaining(['../src', './virtual']))
  expect(config.files).toEqual(['../types/env.d.ts'])
})

test('#2078 an include the project inherits through extends counts too', () => {
  const root = project({
    'config/base.json': JSON.stringify({ compilerOptions, include: ['../src', '../types/**/*.d.ts'] }),
    'tsconfig.json': JSON.stringify({ extends: './config/base.json' }),
    ...files,
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
})

test('#2078 a project with no include still checks src/ only (not every file in the folder)', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions }),
    'scripts/broken.ts': 'const n: number = "not checked by clarusjs check"\n',
    'src/pages/index.tscl': '<p>hi</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics).toEqual([])
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).include[0]).toBe('../src')
})

test('#2078 only the declaration files: other sources the project includes (tests, fixtures) aren\'t checked, as before', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src', 'types', 'test/**/*'] }),
    ...files,
    // a fixture project of its own: its .tscl isn't one check compiles
    'test/fixture/src/pages/index.test.ts': "import page from './index.tscl'\nexport { page }\n",
    'test/fixture/src/pages/index.tscl': '<p>fixture</p>\n',
    'test/helper.ts': 'export const n: number = "not checked by clarusjs check"\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
})

test('#2082 review: include ["**/*"] (which --showConfig leaves out) still counts; the output folder tsc skips stays out', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions: { ...compilerOptions, outDir: 'dist', declaration: true, noEmit: undefined }, include: ['**/*'] }),
    ...files,
    // an earlier build's output, which the project's own tsc leaves out (its outDir)
    'dist/broken.d.ts': 'export const n: number = "not a declaration tsc reads"\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).files).toEqual(['../types/env.d.ts'])
})
