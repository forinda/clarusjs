// #2019: found by the second audit sweep (#2071).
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

// ---- a UTF-8 BOM (Windows editors save one) ----
test('#2019 BOM: a component saved with a byte order mark gets no false "one root element" error', async () => {
  const { project, at } = await setup({})
  const text = '\uFEFF@input title: string\n<p>{{ title }}</p>\n'
  expect(diagnosticsFor(project, at('src/a.tscl'), text).map((d) => d.message)).toEqual([])
})

test('#2019 BOM: the first line\'s directive is still coloured as a directive', () => {
  const tokens = tokensOf('\uFEFF@input title: string\n<p>{{ title }}</p>\n', new Set())
  expect(tokens.some((t) => t.line === 0 && t.type === 0)).toBe(true) // keyword
})
