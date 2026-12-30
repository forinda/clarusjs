// #2086: ambient declarations in a plain .ts file the project includes outside src/ (a generator's `declare global`,
// as @forinda/kickjs writes .kickjs/types/*.ts) are seen as tsc sees them; other .ts files there stay unchecked.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 }) // a whole TypeScript program per test (see cli.test.ts)
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-ambient-ts-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}
const compilerOptions = { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, lib: ['ES2023', 'DOM'] }

test('#2086 a plain .ts with declare global (or declare module) counts; a .ts without one stays out', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src', 'types/**/*.d.ts', 'types/**/*.ts', '.gen/**/*.ts'] }),
    'types/ambient.ts': 'export {}\ndeclare global {\n  interface AppEnv { API_URL: string }\n}\n',
    '.gen/routes.ts': "declare module 'app-routes' {\n  export const home: '/'\n}\n",
    'types/helper.ts': 'export const n: number = "not checked by clarusjs check"\n',
    'src/use-it.ts': "import { home } from 'app-routes'\ndeclare function getEnv<K extends keyof AppEnv>(key: K): AppEnv[K]\nexport const url: string = getEnv('API_URL') + home\n",
    'src/pages/index.tscl': '<p>home</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).files.sort()).toEqual(['../.gen/routes.ts', '../types/ambient.ts'])
})

test('#2088 review: told by its top-level declarations, not by a line start: indented counts, a comment or a string does not', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, include: ['src', 'types/**/*.ts'] }),
    'types/indented.ts': 'export {}\n  declare global {\n    interface AppEnv { API_URL: string }\n  }\n',
    'types/commented.ts': '/*\ndeclare global {}\n*/\nexport const n: number = "not checked by clarusjs check"\n',
    'types/quoted.ts': 'export const doc = `\ndeclare module "x" {}\n`\nexport const n: number = "not checked either"\n',
    'src/use-it.ts': "declare function getEnv<K extends keyof AppEnv>(key: K): AppEnv[K]\nexport const url: string = getEnv('API_URL')\n",
    'src/pages/index.tscl': '<p>home</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line} ${d.code}`)).toEqual([])
  expect(JSON.parse(readFileSync(resolve(root, '.clarusjs/tsconfig.check.json'), 'utf8')).files).toEqual(['../types/indented.ts'])
})

test('#2088 review: a listed .ts that is missing is left to tsc, which reports it, rather than crashing check', () => {
  const root = project({
    'tsconfig.json': JSON.stringify({ compilerOptions, files: ['types/missing.ts'], include: ['src'] }),
    'src/pages/index.tscl': '<p>home</p>\n',
  })
  const result = check({ root, typescript, lint: { 'multi-word-name': 'off' } })
  expect(result.diagnostics.map((d) => d.code)).toContain('TS6053')
})
