// #2061: found by the second audit sweep (#2071).
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { URI } from 'vscode-uri'
import { loadCompiler } from '../src/compiler.ts'
import { loadFormatter } from '../src/format.ts'
import { diagnosticsFor } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'
import { references, renameEdits } from '../src/references.ts'
import { tokensOf } from '../src/tokens.ts'

async function setup(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-probe-'))
  for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(resolve(root, p)), { recursive: true }); writeFileSync(resolve(root, p), t) }
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { root, project, at: (p: string) => resolve(root, p) }
}

// ---- verbatim: the LS's lexical scan doesn't know `verbatim` (the compiler shows its content as plain text) ----
const SAMPLE = "@import card from './card.tscl'\n<div>\n  <card />\n  <pre verbatim><code verbatim>\n<card title=\"x\" />\n@if (open) {\n  <p>{{ name }}</p>\n</code></pre>\n</div>\n"

test('#2061 verbatim: renaming a component does not edit a code sample inside a verbatim element', async () => {
  const { project, at } = await setup({ 'src/card.tscl': '<i></i>\n', 'src/page.tscl': SAMPLE })
  const text = project.textOf(at('src/page.tscl'))!
  const edit = renameEdits(project, at('src/page.tscl'), text, text.indexOf('<card') + 2, 'tile')!
  const lines = Object.values(edit.changes!)[0]!.map((e) => e.range.start.line)
  expect(lines).not.toContain(4) // `<card title="x" />` on line 4 is sample text, not a tag
})

test('#2061 verbatim: references of a component leave out a code sample inside a verbatim element', async () => {
  const { project, at } = await setup({ 'src/card.tscl': '<i></i>\n', 'src/page.tscl': SAMPLE })
  const text = project.textOf(at('src/page.tscl'))!
  const lines = references(project, at('src/page.tscl'), text, text.indexOf('<card') + 2).map((l) => l.range.start.line)
  expect(lines).not.toContain(4)
})

test('#2061 verbatim: no semantic tokens (block keywords, holes) inside a verbatim element', () => {
  const tokens = tokensOf(SAMPLE, new Set(['card']))
  expect(tokens.filter((t) => t.line >= 4 && t.line <= 6)).toEqual([])
})

test('#2061 review: a <script verbatim> is still the script, as the compiler reads it: its imports are indexed', async () => {
  const { project, at } = await setup({
    'src/components/card.tscl': '<p>card</p>\n',
    'src/pages/index.tscl': '<script verbatim>import card from "../components/card.tscl"</script>\n<card />\n',
  })
  expect(project.importsOf(at('src/pages/index.tscl')).map((i) => i.target)).toContain(at('src/components/card.tscl'))
})
