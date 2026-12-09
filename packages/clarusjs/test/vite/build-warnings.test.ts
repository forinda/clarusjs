// The compiler's warnings reach the build, once per file, with their place (#810: several root elements).
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('vite build warns once about a component with several root elements, and not about one with one root or a page', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-style-warn-'))
  const files: Record<string, string> = {
    'src/pages/index.tscl': "@import card from '../components/card.tscl'\n@import note from '../components/note.tscl'\n<card /><note />\n",
    'src/components/card.tscl': '<h2>card</h2>\n<p>two roots</p>\n',
    'src/components/note.tscl': '<p>note</p>\n',
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const ours = warnings.filter((w) => w.includes('one root element'))
  expect(ours).toHaveLength(1)
  expect(ours[0]).toContain('src/components/card.tscl:2:1 a component has one root element')
}, 60_000)

test('#1023: vite build warns once per href about a font preload from public/, unless a headers rule caches it; an external one with a public file\'s path is not it', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-font-warn-'))
  const preload = (href: string) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`
  const files: Record<string, string> = {
    'src/pages/index.tscl': `<cl-head>${preload('/fonts/a.woff2')}</cl-head><h1>home</h1>\n`,
    'src/pages/about.tscl': `<cl-head>${preload('/fonts/a.woff2')}${preload('/fonts/cached.woff2')}${preload('https://fonts.example/fonts/ext.woff2')}</cl-head><h1>about</h1>\n`,
    'public/fonts/a.woff2': 'a',
    'public/fonts/ext.woff2': 'e',
    'public/fonts/b.woff2': 'b',
    'public/fonts/cached.woff2': 'c',
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const plugin = clarusjs({
    head: { tags: [['link', { rel: 'preload', href: '/fonts/b.woff2', as: 'font', crossorigin: true }]] },
    headers: { '/fonts/cached.woff2': { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  })
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [plugin] })).buildApp()
  const ours = warnings.filter((w) => w.includes('preload'))
  expect(ours).toHaveLength(2)
  expect(ours[0]).toContain('/fonts/a.woff2')
  expect(ours[0]).toMatch(/revalidat/)
  expect(ours[0]).toMatch(/url\(\) in CSS/)
  expect(ours[0]).toMatch(/headers rule/)
  expect(ours[1]).toContain('/fonts/b.woff2')
}, 60_000)

test('#1023: under a base, a relative font preload resolves from the mounted page; an external one never matches a public file', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-font-base-'))
  const preload = (href: string) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`
  const files: Record<string, string> = {
    'src/pages/index.tscl': `<cl-head>${preload('./fonts/a.woff2')}${preload('https://fonts.example/fonts/b.woff2')}</cl-head><h1>home</h1>\n`,
    'public/fonts/a.woff2': 'a',
    'public/fonts/b.woff2': 'b',
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, base: '/docs/', configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const ours = warnings.filter((w) => w.includes('preload'))
  expect(ours).toHaveLength(1)
  expect(ours[0]).toContain('/docs/fonts/a.woff2')
}, 60_000)
