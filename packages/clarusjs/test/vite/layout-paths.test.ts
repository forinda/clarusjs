// #1077: a config layout written './src/…' is the root path '/src/…' in dev and in the build; any other relative path
// is a config error naming the option.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const app = (layout: string) => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-layoutpath-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/layouts/base-layout.tscl', '<div class="base"><slot /></div>\n<style scoped>\n  .base { color: teal; }\n</style>\n')
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/docs/intro.tscl', '<h1>Intro</h1>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return { root, w, plugins: [clarusjs({ layouts: [{ layout, include: ['/*'] }] })] }
}

test('dev: a ./ config layout wraps the page and its scoped style is linked', async () => {
  const { root, plugins } = app('./src/layouts/base-layout.tscl')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins })
  await server.listen()
  try {
    const html = await (await fetch(new URL('/docs/intro', server.resolvedUrls!.local[0]!))).text()
    expect(html).toMatch(/<div class="base[^"]*"><h1[^>]*>Intro<\/h1><\/div>/)
    expect(html).toContain('/src/layouts/base-layout.tscl.css')
  } finally {
    await server.close()
  }
}, 30_000)

test('build: a ./ config layout builds (server and client) and wraps every page', async () => {
  const { root, plugins } = app('./src/layouts/base-layout.tscl')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/docs/intro/index.html'), 'utf8')
  expect(html).toMatch(/<div class="base[^"]*"><h1[^>]*>Intro<\/h1><\/div>/)
}, 60_000)

test('any other relative layout path is a config error naming the option and the root form', () => {
  expect(() => clarusjs({ layouts: [{ layout: '/src/a.tscl' }, { layout: 'src/layouts/base-layout.tscl' }] }))
    .toThrow(/layouts\[1\]\.layout "src\/layouts\/base-layout\.tscl".*'\/src\/layouts\//)
  expect(() => clarusjs({ layouts: [{ layout: '../shared/base.tscl' }] })).toThrow(/layouts\[0\]\.layout/)
})

// #1077, second comment: a config layout that gains a <style> while the dev server runs is linked without a restart.
test('dev: a config layout that gains a <style> is linked on the next request', async () => {
  const { root, w, plugins } = app('/src/layouts/base-layout.tscl')
  w('src/layouts/base-layout.tscl', '<div class="base"><slot /></div>\n')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins })
  await server.listen()
  const get = async () => (await fetch(new URL('/', server.resolvedUrls!.local[0]!))).text()
  try {
    expect(await get()).not.toContain('base-layout.tscl.css')
    w('src/layouts/base-layout.tscl', '<div class="base"><slot /></div>\n<style scoped>\n  .base { color: teal; }\n</style>\n')
    let html = ''
    for (let i = 0; i < 50 && !html.includes('base-layout.tscl.css'); i++) { html = await get(); await new Promise((r) => setTimeout(r, 100)) }
    expect(html).toContain('/src/layouts/base-layout.tscl.css')
  } finally {
    await server.close()
  }
}, 30_000)
