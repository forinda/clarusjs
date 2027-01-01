// #2153: entries: a job worker or a CLI built beside the page server (dist/server/<name>.mjs), through the plugin (the
// project's aliases, its env, its plugins), with the view registry: renderText() and renderDocument() work in it.
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
const run = (file: string) => execFileSync(process.execPath, [resolve(root, file)], { encoding: 'utf8', cwd: root }).trim()

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-entries-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/emails/invite.tscl', '<script lang="ts">\n  const { name } = defProps<{ name: string }>()\n</script>\n<div>\n  <cl-head><title>Invite</title></cl-head>\n  <p class="hi">Hi {{ name }}, you are invited.</p>\n</div>\n<style>\n  .hi { color: teal; }\n</style>\n')
  w('src/lib/greet.ts', "export const greet = (who: string) => `hello ${who}`\n")
  // the worker imports through the project's alias and renders a view as text and as a document
  w('src/jobs/worker.ts', "import { renderDocument, renderText } from 'clarusjs/views'\nimport { greet } from '@/lib/greet'\n" +
    "console.log(greet('worker'))\nconsole.log((await renderText('emails/invite', { name: 'Ada' })).trim())\n" +
    "const doc = await renderDocument('emails/invite', { name: 'Ada' })\nconsole.log(doc.includes('<title>Invite</title>') && /\\.hi\\s*\\{\\s*color:\\s*teal/.test(doc))\n")
  w('src/cli/main.ts', "export const version = '1'\nconsole.log('cli ' + version)\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await createBuilder({
    root, logLevel: 'silent', configFile: false,
    resolve: { alias: { '@': resolve(root, 'src') } },
    plugins: [clarusjs({ entries: { worker: 'src/jobs/worker.ts', cli: './src/cli/main.ts' } })],
  }).then((b) => b.buildApp())
}, 180_000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('each entry is written beside the page server, and runs with node', () => {
  expect(existsSync(resolve(root, 'dist/server/index.mjs'))).toBe(true)
  expect(run('dist/server/cli.mjs')).toBe('cli 1')
})

test('an entry resolves the project\'s aliases and renders views, as text and as a document', () => {
  expect(run('dist/server/worker.mjs').split('\n')).toEqual(['hello worker', 'Hi Ada, you are invited.', 'true'])
})

test('imported in the page server\'s process, an entry shares its modules: the server answers, the worker renders', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
    const server = (await import(process.argv[1])).default
    await import(process.argv[2])
    const res = await server.fetch(new Request('https://x.test/'))
    console.log(res.status)
  `, pathToFileURL(resolve(root, 'dist/server/index.mjs')).href, pathToFileURL(resolve(root, 'dist/server/worker.mjs')).href], { encoding: 'utf8', cwd: root }).trim()
  expect(out.split('\n')).toEqual(['hello worker', 'Hi Ada, you are invited.', 'true', '200'])
})

test('an entry keeps its own exports', async () => {
  const mod = await import(pathToFileURL(resolve(root, 'dist/server/cli.mjs')).href)
  expect(mod.version).toBe('1')
})

test('a bad name, or a file that isn\'t there, is an error naming it', async () => {
  const at = mkdtempSync(resolve(tmpdir(), 'clarus-entries-bad-'))
  try {
    mkdirSync(resolve(at, 'src/pages'), { recursive: true })
    writeFileSync(resolve(at, 'src/pages/index.tscl'), '<h1>Home</h1>\n')
    const build = (entries: Record<string, string>) => createBuilder({ root: at, logLevel: 'silent', configFile: false, plugins: [clarusjs({ entries })] }).then((b) => b.buildApp())
    await expect(build({ index: 'src/x.ts' })).rejects.toThrow(/entries: "index" isn't a name/)
    await expect(build({ 'a/b': 'src/x.ts' })).rejects.toThrow(/entries: "a\/b" isn't a name/)
    await expect(build({ worker: 'src/jobs/missing.ts' })).rejects.toThrow(/entries: worker's file src\/jobs\/missing.ts doesn't exist/)
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}, 180_000)

test('an entry checks the env contract before it runs, as the page server does when it starts', async () => {
  const at = mkdtempSync(resolve(tmpdir(), 'clarus-entries-env-'))
  try {
    const w = (path: string, t: string) => { mkdirSync(resolve(at, path, '..'), { recursive: true }); writeFileSync(resolve(at, path), t) }
    w('src/pages/index.tscl', '<h1>Home</h1>\n')
    w('src/env.ts', "import { defineEnv, v } from 'clarusjs/env'\nexport const env = defineEnv({ server: { T_2153_PORT: v.number() } })\n")
    w('src/jobs/worker.ts', "console.log('ran')\n")
    mkdirSync(resolve(at, 'node_modules'))
    symlinkSync(resolve(import.meta.dirname, '../..'), resolve(at, 'node_modules/clarusjs'), 'junction')
    // the build checks it too (its prerender starts the page server): set while building only
    process.env.T_2153_PORT = '1'
    try {
      await createBuilder({ root: at, logLevel: 'silent', configFile: false, plugins: [clarusjs({ env: 'src/env.ts', entries: { worker: 'src/jobs/worker.ts' } })] }).then((b) => b.buildApp())
    } finally {
      delete process.env.T_2153_PORT
    }
    const node = (env: Record<string, string>) => {
      try { return execFileSync(process.execPath, [resolve(at, 'dist/server/worker.mjs')], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env }, stdio: 'pipe' }).trim() } catch (e) { return `failed: ${(e as { stderr: string }).stderr}` }
    }
    expect(node({ T_2153_PORT: '8080' })).toBe('ran')
    const bad = node({ T_2153_PORT: 'eighty' })
    expect(bad).toMatch(/^failed: [\s\S]*T_2153_PORT/)
    expect(bad).not.toMatch(/\bran\b/)
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}, 180_000)

test('review: an entry\'s default export is read from its syntax: not from a comment, and past one inside it', async () => {
  const at = mkdtempSync(resolve(tmpdir(), 'clarus-entries-default-'))
  try {
    const w = (path: string, t: string) => { mkdirSync(resolve(at, path, '..'), { recursive: true }); writeFileSync(resolve(at, path), t) }
    w('src/pages/index.tscl', '<h1>Home</h1>\n')
    w('src/cli/a.ts', "// export default is not needed\nexport const version = '1'\n")
    w('src/cli/b.ts', 'export /* seven */ default 7\n')
    mkdirSync(resolve(at, 'node_modules'))
    symlinkSync(resolve(import.meta.dirname, '../..'), resolve(at, 'node_modules/clarusjs'), 'junction')
    await createBuilder({ root: at, logLevel: 'silent', configFile: false, plugins: [clarusjs({ entries: { a: 'src/cli/a.ts', b: 'src/cli/b.ts' } })] }).then((b) => b.buildApp())
    expect((await import(pathToFileURL(resolve(at, 'dist/server/a.mjs')).href)).version).toBe('1')
    expect((await import(pathToFileURL(resolve(at, 'dist/server/b.mjs')).href)).default).toBe(7)
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}, 180_000)

test('review: a name that differs from index or another only in case fails the build', async () => {
  const at = mkdtempSync(resolve(tmpdir(), 'clarus-entries-case-build-'))
  try {
    mkdirSync(resolve(at, 'src/pages'), { recursive: true })
    writeFileSync(resolve(at, 'src/pages/index.tscl'), '<h1>Home</h1>\n')
    writeFileSync(resolve(at, 'src/w.ts'), '')
    const build = (entries: Record<string, string>) => createBuilder({ root: at, logLevel: 'silent', configFile: false, plugins: [clarusjs({ entries })] }).then((b) => b.buildApp())
    await expect(build({ Index: 'src/w.ts' })).rejects.toThrow(/entries: "Index" isn't a name/)
    await expect(build({ worker: 'src/w.ts', Worker: 'src/w.ts' })).rejects.toThrow(/differ only in case/)
    await expect(build({ worker: 'src' })).rejects.toThrow(/worker's file src isn't a file/)
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}, 180_000)
