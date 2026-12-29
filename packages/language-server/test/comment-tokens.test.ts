// #2065: found by the second audit sweep (#2071).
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

// ---- semantic tokens inside an HTML comment (the compiler keeps a comment's text as is) ----
test('#2065 HTML comments: {{ }} and @if inside <!-- --> get no semantic tokens', () => {
  const tokens = tokensOf('<div>\n<!-- {{ x }} @if (a) { -->\n</div>\n', new Set())
  expect(tokens.filter((t) => t.line === 1)).toEqual([])
})
