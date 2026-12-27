// #884 P2: in development, an error thrown in a component's script names its own line in the .tscl (it named the
// compiled module's line against the .tscl's path, sending you to the wrong line).
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('dev server: a stack trace through a component script points at its .tscl line', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devmap-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  // the throw is on line 6 of the file
  w('src/components/boom.tscl', '{{-- a component whose script throws --}}\n<script lang="ts">\n  const { n } = defProps<{ n: number }>()\n  function check(v: number) {\n    if (v > 1)\n      throw new Error(\'too big\')\n  }\n  check(n)\n</script>\n\n<p>{{ n }}</p>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  try {
    const mod = (await server.ssrLoadModule('/src/components/boom.tscl')) as { render(p: object): string | Promise<string> }
    expect(await mod.render({ n: 1 })).toContain('</p>')
    let error: Error | undefined
    try { await mod.render({ n: 2 }) } catch (e) { error = e as Error }
    expect(error?.message).toBe('too big')
    server.ssrFixStacktrace(error!)
    expect(error!.stack).toMatch(/boom\.tscl:6:\d+/)
  } finally {
    await server.close()
  }
}, 60_000)

// #884: an error thrown in a template expression names the hole's line and column ({{ is at 4:6 here), not the
// compiled module's.
test('dev server: a stack trace through a {{ }} hole points at the hole in the .tscl', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devmap-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>')
  w('src/components/hole.tscl', '<script lang="ts">\n  const { user } = defProps<{ user?: { name: string } }>()\n</script>\n<p>  {{ user!.name.toUpperCase() }}</p>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  try {
    const mod = (await server.ssrLoadModule('/src/components/hole.tscl')) as { render(p: object): string | Promise<string> }
    let error: Error | undefined
    try { await mod.render({}) } catch (e) { error = e as Error }
    expect(error).toBeInstanceOf(TypeError)
    server.ssrFixStacktrace(error!)
    expect(error!.stack).toMatch(/hole\.tscl:4:6\b/)
  } finally {
    await server.close()
  }
}, 60_000)
