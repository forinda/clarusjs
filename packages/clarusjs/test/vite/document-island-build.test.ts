// #1642: the build warns, located, about a stateful page that renders the document (<html>): it would never attach.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('a stateful page in a component that renders <html> gets a located warning', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-doc-island-'))
  const w = (file: string, text: string) => { mkdirSync(resolve(root, file, '..'), { recursive: true }); writeFileSync(resolve(root, file), text) }
  w('src/layouts/doc-shell.tscl', '<!doctype html>\n<html lang="en"><head><title>x</title></head><body><slot /></body></html>\n')
  w('src/pages/index.tscl', `@import docShell from '../layouts/doc-shell.tscl'\n<script lang="ts">\n  let clicks = state(0)\n</script>\n<doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n`)
  w('src/pages/404.tscl', '<p>not found</p>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  await (await createBuilder({
    root, configFile: false, plugins: [clarusjs()],
    customLogger: { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false } as never,
  })).buildApp()
  expect(warnings.filter((m) => /renders the document/.test(m))).toEqual([expect.stringMatching(/^clarusjs: src\/pages\/index\.tscl:5:1 this page is an island but renders the document \(<html>\), through <doc-shell>/)])
}, 120_000)
