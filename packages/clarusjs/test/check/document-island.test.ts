// #1642: a stateful page that renders the document (<html>) can't attach: the server wraps <html> in its <cl-island>,
// which the HTML parser drops. check reports it at the page, located.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'

vi.setConfig({ testTimeout: 30_000 })
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
const LAYOUT = '<!doctype html>\n<html lang="en"><head><title>x</title></head><body><slot /></body></html>\n'
const STATE = '<script lang="ts">\n  let clicks = state(0)\n</script>\n'

function run(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-doc-island-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return check({ root, typescript, lint: { 'multi-word-name': 'off' } }).diagnostics.filter((d) => /renders the document/.test(d.message))
}

test('a stateful page whose top-level component renders <html> is reported at that component', () => {
  const found = run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/index.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}<doc-shell>\n  <button (click)="clicks++">{{ clicks }}</button>\n</doc-shell>\n`,
  })
  expect(found).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 5, column: 1, severity: 'warning' })])
  expect(found[0]!.message).toMatch(/<doc-shell> \(src\/layouts\/doc-shell\.tscl\).*Move its state into a component inside <body>/)
})

test('through a layout component that wraps another one that renders <html>', () => {
  const found = run({
    'src/layouts/site-base.tscl': LAYOUT,
    'src/layouts/doc-shell.tscl': `@import siteBase from './site-base.tscl'\n<site-base><main><slot /></main></site-base>\n`,
    'src/pages/index.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}<doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n`,
  })
  expect(found).toHaveLength(1)
})

test('a stateful page that writes <html> itself', () => {
  const found = run({ 'src/pages/index.tscl': `${STATE}<!doctype html>\n<html lang="en"><body><button (click)="clicks++">{{ clicks }}</button></body></html>\n` })
  expect(found).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 5, column: 1 })])
})

test('not reported: a stateless page in a document layout, or state in a component inside <body>', () => {
  expect(run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/components/click-counter.tscl': `${STATE}<button (click)="clicks++">{{ clicks }}</button>\n`,
    'src/pages/index.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n@import clickCounter from '../components/click-counter.tscl'\n<doc-shell><click-counter /></doc-shell>\n`,
  })).toEqual([])
})

test('not reported: a client route, which the router renders whole in the browser, not as an island', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-doc-island-'))
  const files = {
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/app.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}<doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n`,
  }
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  const found = check({ root, typescript, lint: { 'multi-word-name': 'off' }, routes: { '/app': 'client' } }).diagnostics.filter((d) => /renders the document/.test(d.message))
  expect(found).toEqual([])
})

test('#1664 review: a document component under @if is found too', () => {
  const found = run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/index.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}@if (clicks >= 0) {\n  <doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n}\n`,
  })
  expect(found).toEqual([expect.objectContaining({ file: 'src/pages/index.tscl', line: 6, column: 3 })])
})

test('#1664 review: a PascalCase import is named by its tag', () => {
  const found = run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/index.tscl': `@import DocShell from '../layouts/doc-shell.tscl'\n${STATE}<doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n`,
  })
  expect(found).toHaveLength(1)
  expect(found[0]!.message).toContain('through <doc-shell> (')
})

test('#1664 review: not reported: a private file in the pages folder, which is no page', () => {
  const found = run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/_draft.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}<doc-shell><button (click)="clicks++">{{ clicks }}</button></doc-shell>\n`,
  })
  expect(found).toEqual([])
})

test('#1664 review: not reported: <html> or a document component inside a <template>, whose content is inert', () => {
  const found = run({
    'src/layouts/doc-shell.tscl': LAYOUT,
    'src/pages/index.tscl': `@import docShell from '../layouts/doc-shell.tscl'\n${STATE}<main><button (click)="clicks++">{{ clicks }}</button><template><doc-shell><p>x</p></doc-shell></template></main>\n`,
    'src/pages/raw.tscl': `${STATE}<main><button (click)="clicks++">{{ clicks }}</button><template><html><body></body></html></template></main>\n`,
  })
  expect(found).toEqual([])
})
