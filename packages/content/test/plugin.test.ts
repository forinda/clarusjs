// markdown() is also a clarusjs plugin: plugins: [clarusjs(), markdown()] adds it as a page source, like
// clarusjs({ sources: [markdown()] }).
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { checkPlugin } from 'clarusjs/plugin/testing'
import markdown from '../src/index.ts'

const site = () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-content-plugin-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/guide.md', '# Guide\n\nWritten in **Markdown**.\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('markdown() in plugins builds Markdown pages', async () => {
  const root = site()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs(), markdown()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/guide/index.html'), 'utf8')).toMatch(/<p[^>]*>Written in <strong>Markdown<\/strong>\.<\/p>/)
}, 120_000)

test('markdown() in both sources and plugins: the one in sources wins', async () => {
  const root = site()
  const own = markdown({ slugify: () => 'from-sources' })
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ sources: [own] }), markdown()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/guide/index.html'), 'utf8')).toContain('<h1 id="from-sources"')
}, 120_000)

test('markdown() passes checkPlugin', async () => {
  await expect(checkPlugin(markdown(), { site: site() })).resolves.toBeUndefined()
}, 120_000)
