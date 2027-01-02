// The generator: a plugin package in the house shape, which passes its own tests (checkPlugin) from the start.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { cut, envName, generate, parseKinds } from '../src/generate.ts'

const tmp = () => mkdtempSync(resolve(tmpdir(), 'clarus-create-'))

test('writes a plugin package with the house layout', async () => {
  const dir = tmp()
  const written = await generate(dir, { name: 'clarusjs-images', kinds: ['hooks'], clarusjsVersion: '0.34.0' })
  expect(written.sort()).toEqual(['.gitignore', 'README.md', 'package.json', 'src/index.ts', 'test/fixture/src/pages/index.tscl', 'test/plugin.test.ts', 'tsconfig.build.json', 'tsconfig.json', 'vitest.config.ts'])
  const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
  expect(pkg.name).toBe('clarusjs-images')
  expect(pkg.peerDependencies.clarusjs).toBe('^0.34.0')
  expect(pkg.keywords).toContain('clarusjs-plugin')
  const index = readFileSync(resolve(dir, 'src/index.ts'), 'utf8')
  expect(index).toContain("ctx.hook('pages'")
  expect(index).not.toContain('ctx.adapter(')
  expect(index).not.toMatch(/@kind|@end|__[A-Z]+__/)
  expect(index).toContain('export default function images(')
})

test('kind adapter writes ctx.adapter with hostFiles; a scoped name gives a camelCase function', async () => {
  const dir = tmp()
  await generate(dir, { name: '@me/image-x', kinds: ['adapter'], clarusjsVersion: '0.34.2' })
  const index = readFileSync(resolve(dir, 'src/index.ts'), 'utf8')
  expect(index).toContain('ctx.adapter({')
  expect(index).toContain('hostFiles:')
  expect(index).not.toContain('ctx.hook(')
  expect(index).toContain('export default function imageX(')
})

test("refuses a folder that isn't empty, writing nothing", async () => {
  const dir = tmp()
  writeFileSync(resolve(dir, 'notes.txt'), 'mine')
  await expect(generate(dir, { name: 'clarusjs-x', kinds: ['hooks'], clarusjsVersion: '0.34.0' })).rejects.toThrow(/clarusjs: .* isn't empty: pick a new folder/)
  expect(readdirSync(dir)).toEqual(['notes.txt'])
})

test("refuses a name npm won't take, writing nothing", async () => {
  const dir = resolve(tmp(), 'new')
  await expect(generate(dir, { name: 'My Plugin', kinds: ['hooks'], clarusjsVersion: '0.34.0' })).rejects.toThrow(/not a valid package name/)
  expect(existsSync(dir)).toBe(false)
})

test('the generated plugin passes its own tests', async () => {
  const dir = resolve(import.meta.dirname, '.tmp/clarusjs-gen')
  rmSync(dir, { recursive: true, force: true })
  await generate(dir, { name: 'clarusjs-gen', kinds: parseKinds('all'), clarusjsVersion: '0.34.0' })
  mkdirSync(resolve(dir, 'node_modules'))
  mkdirSync(resolve(dir, 'node_modules/@types'))
  for (const dep of ['clarusjs', 'vite', 'vitest', 'typescript', '@types/node']) symlinkSync(resolve(import.meta.dirname, '../node_modules', dep), resolve(dir, 'node_modules', dep), 'junction')
  const vitest = resolve(import.meta.dirname, '../node_modules/vitest/vitest.mjs')
  execFileSync(process.execPath, [vitest, 'run', '--root', dir], { stdio: 'pipe', env: { ...process.env, CI: '1' } })
  // Its types check (the test reads app.gen through the augmentation), and its build ships the augmentation.
  const tsc = resolve(import.meta.dirname, '../node_modules/typescript/bin/tsc')
  const run = (args: string[]) => { try { execFileSync(process.execPath, [tsc, ...args], { cwd: dir, stdio: 'pipe' }) } catch (e) { throw new Error(String((e as { stdout?: Buffer }).stdout ?? e)) } }
  run(['--noEmit'])
  run(['-p', 'tsconfig.build.json'])
  const dts = readFileSync(resolve(dir, 'dist/index.d.ts'), 'utf8')
  expect(dts).not.toContain('declare module')
  expect(readFileSync(resolve(dir, 'dist/server.d.ts'), 'utf8')).toContain("declare module 'clarusjs/server'")
  expect(readFileSync(resolve(dir, 'dist/browser.d.ts'), 'utf8')).toContain("declare module 'clarusjs/runtime'")
  expect(existsSync(resolve(dir, 'dist/env.d.ts'))).toBe(true)
}, 300_000)

test('the generator has no dependencies: pnpm create installs nothing else', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(pkg.dependencies).toBeUndefined()
  expect(pkg.bin['create-plugin']).toBe('./dist/index.js')
})

test("review: a name npm won't take for a new package (~) is refused", async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'cl-gen-'))
  await expect(generate(resolve(dir, 'p'), { name: 'clarusjs-images~', kinds: ['hooks'], clarusjsVersion: '0.33.0' })).rejects.toThrow("is not a valid package name")
})

test('review: every accepted name gives a valid identifier', async () => {
  const { functionName } = await import('../src/generate.ts')
  expect(functionName('@me/class')).toBe('classPlugin')
  expect(functionName('clarusjs-images-')).toBe('images')
  expect(functionName('clarusjs-')).toBe('plugin')
  expect(functionName('clarusjs-9lives')).toBe('_9lives')
  expect(functionName('@me/clarusjs-image.tools')).toBe('imageTools')
})

test('kinds: provide writes typed makers and the augmentation; env a contract exported as ./env', async () => {
  const dir = tmp()
  const written = await generate(dir, { name: 'clarusjs-db', kinds: ['provide', 'env'], clarusjsVersion: '0.34.0' })
  expect(written).toEqual(expect.arrayContaining(['src/server.ts', 'src/request.ts', 'src/browser.ts', 'src/env.ts']))
  const index = readFileSync(resolve(dir, 'src/index.ts'), 'utf8')
  for (const call of ['ctx.provide.server(', 'ctx.provide.request(', 'ctx.provide.browser(', 'ctx.env(']) expect(index).toContain(call)
  expect(index).not.toContain('declare module') // each maker module declares its own value
  expect(readFileSync(resolve(dir, 'src/request.ts'), 'utf8')).toContain("declare module 'clarusjs/server'")
  expect(index).not.toContain('ctx.hook(')
  expect(readFileSync(resolve(dir, 'src/server.ts'), 'utf8')).toContain('satisfies ServerMakers')
  const pluginTest = readFileSync(resolve(dir, 'test/plugin.test.ts'), 'utf8')
  expect(pluginTest).not.toMatch(/writes its files|existsSync/) // nothing of its own to check
  expect(pluginTest.split('{').length).toBe(pluginTest.split('}').length) // a nested block is cut whole
  expect(readFileSync(resolve(dir, 'src/env.ts'), 'utf8')).toContain("name: 'clarusjs-db'")
  expect(JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')).exports['./env']).toEqual({ types: './dist/env.d.ts', default: './dist/env.js' })
})

test('kinds without provide or env write none of their files, and export only the plugin', async () => {
  const dir = tmp()
  const written = await generate(dir, { name: 'clarusjs-x', kinds: ['hooks'], clarusjsVersion: '0.34.0' })
  expect(written.filter((f) => /src\/(server|request|browser|env)\.ts$/.test(f))).toEqual([])
  expect(Object.keys(JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')).exports)).toEqual(['.'])
  expect(readFileSync(resolve(dir, 'src/index.ts'), 'utf8')).not.toContain('declare module')
  const readme = readFileSync(resolve(dir, 'README.md'), 'utf8')
  expect(readme).not.toMatch(/What it provides|## Environment|@kind|@end/)
})

test('parseKinds: a comma list, both (hooks and adapter) and all; an unknown kind is refused', () => {
  expect(parseKinds('hooks,env')).toEqual(['hooks', 'env'])
  expect(parseKinds('both')).toEqual(['hooks', 'adapter'])
  expect(parseKinds('all')).toEqual(['hooks', 'adapter', 'provide', 'env'])
  expect(() => parseKinds('hooks,db')).toThrow("clarusjs: unknown kind 'db': hooks, adapter, provide, env, both or all")
})

test('cut(): @file-kind and @kind blocks in CRLF templates too; an unclosed block or a stray @end is an error', () => {
  const keep = (k: string) => k === 'env'
  expect(cut('// @file-kind provide\r\nx', keep)).toBeUndefined()
  expect(cut('// @file-kind env\r\na\r\n// @kind provide\r\nb\r\n// @end\r\nc', keep)).toBe('a\r\nc')
  expect(() => cut('a\n// @kind provide\nb', keep)).toThrow('unclosed // @kind')
  expect(() => cut('a\n// @end\nb', keep)).toThrow('// @end without // @kind')
})

test('envName(): a valid variable prefix, even for a name starting with a digit', () => {
  expect(envName('clarusjs-notes')).toBe('NOTES')
  expect(envName('@you/image-cdn')).toBe('IMAGE_CDN')
  expect(envName('clarusjs-9lives')).toBe('_9LIVES')
})

// #2247: the generated plugin's peers are bounded and match clarusjs's own: clarusjs at its minor (^), vite as
// clarusjs's peer range, not this repo's dev floor
test("#2247: a generated plugin's peer ranges match clarusjs's", async () => {
  const dir = tmp()
  await generate(dir, { name: 'clarusjs-peers', kinds: ['hooks'], clarusjsVersion: '1.2.3' })
  const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
  const clarusjs = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../clarusjs/package.json'), 'utf8'))
  expect(pkg.peerDependencies).toEqual({ clarusjs: '^1.2.0', vite: clarusjs.peerDependencies.vite })
})

// #2249: --help and --version come first, and a name can't start with - (it wrote a folder named clarusjs---help)
test('#2249: the arguments: help, version, a name and --kind; a flag is never a name', async () => {
  const { parseArgs } = await import('../src/generate.ts')
  expect(parseArgs(['--help', '--kind', 'hooks'])).toEqual({ help: true })
  expect(parseArgs(['-h'])).toEqual({ help: true })
  expect(parseArgs(['--version'])).toEqual({ version: true })
  expect(parseArgs(['images', '--kind', 'hooks'])).toEqual({ name: 'images', kind: 'hooks' })
  expect(parseArgs([])).toEqual({})
  expect(() => parseArgs(['--kinds', 'hooks'])).toThrow("clarusjs: unknown option --kinds. Usage: pnpm create @clarusjs/plugin <name> [--kind hooks,adapter,provide,env | all]")
  expect(() => parseArgs(['images', 'more'])).toThrow('clarusjs: one name, not 2 (images, more)')
})
