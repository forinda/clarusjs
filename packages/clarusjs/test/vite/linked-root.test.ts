// A project reached through a symlink (macOS's /tmp, a linked folder; on Windows, a short 8.3 path such as RUNNER~1):
// component loaders were named by their path from the root as given, while the build sees files by their real path,
// so the server found no loader for the component and it rendered without its data.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('a component loader runs when the project root is reached through a symlink', async () => {
  const real = mkdtempSync(resolve(tmpdir(), 'clarus-real-'))
  const root = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-link-')), 'app')
  symlinkSync(real, root, 'junction')
  const w = (p: string, t: string) => { mkdirSync(resolve(real, p, '..'), { recursive: true }); writeFileSync(resolve(real, p), t) }
  w('src/pages/index.tscl', "@import greeting from '~/components/greeting.tscl'\n<h1>Home</h1>\n<greeting />\n")
  w('src/components/greeting.load.ts', "export const load = () => ({ from: 'loader' })\n")
  w('src/components/greeting.tscl', '<script lang="ts">\n  const { from = \'\' } = defProps<{ from?: string }>()\n</script>\n<p>Hello from {{ from }}</p>\n')
  mkdirSync(resolve(real, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(real, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ routes: { '/': 'server' } })] })).buildApp()
  const server = await import(pathToFileURL(resolve(real, 'dist/server/index.mjs')).href)
  expect(await (await server.default.fetch(new Request('https://x.test/'))).text()).toContain('Hello from loader')
}, 120_000)
