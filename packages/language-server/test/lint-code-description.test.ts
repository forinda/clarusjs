// #2076: a built-in lint rule's finding keeps its rule's name as its code (what a project's lint config uses), and
// links to the page of the rule's CL code; its quick fix carries the same diagnostic.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { loadCompiler } from '../src/compiler.ts'
import { diagnosticsFor, quickFixes } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'

async function setup() {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-lint-codes-'))
  mkdirSync(resolve(root, 'src'), { recursive: true })
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { project, file: resolve(root, 'src/a.tscl') }
}

test('a lint finding: its rule as code, linked to its CL page', async () => {
  const { project, file } = await setup()
  const found = diagnosticsFor(project, file, '<img src="/a.png" />\n')
  expect(found.find((d) => d.code === 'img-alt')).toMatchObject({ codeDescription: { href: 'https://clarusjs.com/errors/CL0083' }, severity: 2 })
})

test('a quick fix names the same diagnostic, link included', async () => {
  const { project, file } = await setup()
  const text = '<script>\n  let count = state(0)\n  const double = count * 2\n</script>\n<button (click)="count++">{{ double }}</button>\n'
  const [fix] = quickFixes(project, file, text, { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } })
  expect(fix?.diagnostics?.[0]).toMatchObject({ code: 'state-snapshot', codeDescription: { href: 'https://clarusjs.com/errors/CL0096' } })
})
