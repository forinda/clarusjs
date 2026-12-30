// #2076 P4: an error about two places shows the other one (relatedInformation, a link in the problems panel), and a
// compile error's certain fix is a quick fix, as a lint finding's is.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { URI } from 'vscode-uri'
import { expect, test } from 'vitest'
import { loadCompiler } from '../src/compiler.ts'
import { diagnosticsFor, quickFixes } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'

async function setup() {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-related-'))
  mkdirSync(resolve(root, 'src'), { recursive: true })
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { project, file: resolve(root, 'src/a.tscl') }
}
const repeat = "@import infoCard from './info-card.tscl'\n@import infoCard from './info-card.tscl'\n<info-card />\n"

test('a repeated import: the first one as related information', async () => {
  const { project, file } = await setup()
  const [d] = diagnosticsFor(project, file, repeat)
  expect(d).toMatchObject({ code: 'CL0002', range: { start: { line: 1, character: 0 } } })
  expect(d!.relatedInformation).toEqual([{ location: { uri: URI.file(file).toString(), range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } }, message: 'first imported here' }])
})

test('its fix is a quick fix that removes the repeat', async () => {
  const { project, file } = await setup()
  const [fix] = quickFixes(project, file, repeat, { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } })
  expect(fix).toMatchObject({ title: 'Fix CL0002 (clarusjs)', kind: 'quickfix', diagnostics: [{ code: 'CL0002' }] })
  expect(fix!.edit!.changes![URI.file(file).toString()]).toEqual([{ range: { start: { line: 1, character: 0 }, end: { line: 2, character: 0 } }, newText: '' }])
  expect(quickFixes(project, file, repeat, { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } })).toEqual([])
})

test("a compile error's fix is offered when lint runs clean too (its rule ignored): a factory's old name", async () => {
  const { project, file } = await setup()
  // An ignore comment covers its own line and the next
  const text = '{{-- clarusjs-ignore deprecated-factory --}}\n<script lang="ts">const p = props<{ a: string }>()</script>\n<p>{{ p.a }}</p>\n'
  const fixes = quickFixes(project, file, text, { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } })
  expect(fixes.map((f) => f.title)).toEqual(['Fix CL0050 (clarusjs)'])
  expect(fixes[0]!.edit!.changes![URI.file(file).toString()]).toEqual([{ range: { start: { line: 1, character: 28 }, end: { line: 1, character: 33 } }, newText: 'defProps' }])
})
