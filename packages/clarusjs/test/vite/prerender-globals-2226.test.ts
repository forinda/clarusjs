// #2226: the prerender runs as a module with Node's usual globals: `node -e` would add the built-in modules (path, fs,
// url…) as globals, so a page reading an undeclared `path` built fine and failed as a server route.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const root = mkdtempSync(resolve(tmpdir(), 'clarus-prerender-globals-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('a page built once sees no path, fs or url global', async () => {
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<p>{{ [typeof path, typeof fs, typeof url, typeof os, typeof util].join(" ") }}</p>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<p[^>]*>undefined undefined undefined undefined undefined<\/p>/)
}, 120_000)
