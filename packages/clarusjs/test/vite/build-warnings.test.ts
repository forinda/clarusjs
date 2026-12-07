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
