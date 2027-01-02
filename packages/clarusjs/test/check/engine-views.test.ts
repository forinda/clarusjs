// #2120 P1: clarusjs check types an engine's templates as views: render() takes their names (with loose data, a
// template declares no inputs), and an unknown name stays an error.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { check } from '../../src/cli/check.ts'
import { viewsDeclaration } from '../../src/check/generate.ts'

let root = ''
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }) })

test('viewsDeclaration() names each template, with data of any shape', () => {
  const d = viewsDeclaration([], { templates: ['src/emails/welcome.ejs', 'src/notes/short.hbs'] })
  expect(d).toContain('    "emails/welcome": object')
  expect(d).toContain('    "notes/short": object')
})

test('check writes the engines\' templates into .clarusjs/views.d.ts, beside the .tscl views', () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-engine-views-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/emails/welcome.ejs', '<p>Hi <%= name %></p>')
  w('src/emails/notes.txt', 'not a template')
  check({ root, engineExtensions: ['.ejs'] })
  const d = readFileSync(resolve(root, '.clarusjs/views.d.ts'), 'utf8')
  expect(d).toContain('"emails/welcome": object')
  expect(d).toContain('"pages/index": ')
  expect(d).not.toContain('emails/notes')
})

test('an engine with no templates, and a template in a page folder (not a page), are warned of', async () => {
  const { engineWarnings } = await import('../../src/vite/option-checks.ts')
  root = mkdtempSync(resolve(tmpdir(), 'clarus-engine-warn-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/emails/welcome.ejs', '')
  w('src/pages/hello.ejs', '')
  expect(engineWarnings(root, 'vite.config.ts', ['.ejs', '.hbs'], ['src/pages'])).toEqual([
    { file: 'vite.config.ts', severity: 'warning', message: 'engines: no .hbs templates under src/, so nothing renders through that engine' },
    { file: 'src/pages/hello.ejs', severity: 'warning', message: "a template isn't a page: render('pages/hello') renders it, but no route does (keep templates out of the page folders, in src/emails, …)" },
  ])
})

test('#2229: two views of one name are an error, naming both files; two .tscl views stay allowed', async () => {
  const { engineWarnings } = await import('../../src/vite/option-checks.ts')
  root = mkdtempSync(resolve(tmpdir(), 'clarus-engine-clash-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/emails/welcome.tscl', '<p>hi</p>\n')
  w('src/emails/welcome.ejs', '')
  w('src/notes/a.ejs', '')
  w('src/notes/a.hbs', '')
  expect(engineWarnings(root, 'vite.config.ts', ['.ejs', '.hbs'], ['src/pages']).filter((p) => p.severity === 'error')).toEqual([
    { file: 'src/emails/welcome.ejs', severity: 'error', message: 'two views are named "emails/welcome": src/emails/welcome.tscl and src/emails/welcome.ejs. Rename one' },
    { file: 'src/notes/a.hbs', severity: 'error', message: 'two views are named "notes/a": src/notes/a.ejs and src/notes/a.hbs. Rename one' },
  ])
})
