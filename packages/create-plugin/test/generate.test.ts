// The generator: a plugin package in the house shape, which passes its own tests (checkPlugin) from the start.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { generate } from '../src/generate.ts'

const tmp = () => mkdtempSync(resolve(tmpdir(), 'clarus-create-'))

test('writes a plugin package with the house layout', async () => {
  const dir = tmp()
  const written = await generate(dir, { name: 'clarusjs-images', kind: 'hooks', clarusjsVersion: '0.34.0' })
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
  await generate(dir, { name: '@me/image-x', kind: 'adapter', clarusjsVersion: '0.34.2' })
  const index = readFileSync(resolve(dir, 'src/index.ts'), 'utf8')
  expect(index).toContain('ctx.adapter({')
  expect(index).toContain('hostFiles:')
  expect(index).not.toContain('ctx.hook(')
  expect(index).toContain('export default function imageX(')
})

test("refuses a folder that isn't empty, writing nothing", async () => {
  const dir = tmp()
  writeFileSync(resolve(dir, 'notes.txt'), 'mine')
  await expect(generate(dir, { name: 'clarusjs-x', kind: 'hooks', clarusjsVersion: '0.34.0' })).rejects.toThrow(/clarusjs: .* isn't empty: pick a new folder/)
  expect(readdirSync(dir)).toEqual(['notes.txt'])
})

test("refuses a name npm won't take, writing nothing", async () => {
  const dir = resolve(tmp(), 'new')
  await expect(generate(dir, { name: 'My Plugin', kind: 'hooks', clarusjsVersion: '0.34.0' })).rejects.toThrow(/not a valid package name/)
  expect(existsSync(dir)).toBe(false)
})

test('the generated plugin passes its own tests', async () => {
  const dir = resolve(import.meta.dirname, '.tmp/clarusjs-gen')
  rmSync(dir, { recursive: true, force: true })
  await generate(dir, { name: 'clarusjs-gen', kind: 'both', clarusjsVersion: '0.34.0' })
  mkdirSync(resolve(dir, 'node_modules'))
  for (const dep of ['clarusjs', 'vite', 'vitest']) symlinkSync(resolve(import.meta.dirname, '../node_modules', dep), resolve(dir, 'node_modules', dep), 'junction')
  const vitest = resolve(import.meta.dirname, '../node_modules/vitest/vitest.mjs')
  execFileSync(process.execPath, [vitest, 'run', '--root', dir], { stdio: 'pipe', env: { ...process.env, CI: '1' } })
}, 300_000)

test('the generator has no dependencies: pnpm create installs nothing else', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(pkg.dependencies).toBeUndefined()
  expect(pkg.bin['create-plugin']).toBe('./dist/index.js')
})

test("review: a name npm won't take for a new package (~) is refused", async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'cl-gen-'))
  await expect(generate(resolve(dir, 'p'), { name: 'clarusjs-images~', kind: 'hooks', clarusjsVersion: '0.33.0' })).rejects.toThrow("is not a valid package name")
})

test('review: every accepted name gives a valid identifier', async () => {
  const { functionName } = await import('../src/generate.ts')
  expect(functionName('@me/class')).toBe('classPlugin')
  expect(functionName('clarusjs-images-')).toBe('images')
  expect(functionName('clarusjs-')).toBe('plugin')
  expect(functionName('clarusjs-9lives')).toBe('_9lives')
  expect(functionName('@me/clarusjs-image.tools')).toBe('imageTools')
})
